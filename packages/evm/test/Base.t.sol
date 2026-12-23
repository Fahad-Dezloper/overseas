// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {OrbitRouter} from "../src/OrbitRouter.sol";
import {OrbitAccount} from "../src/OrbitAccount.sol";
import {IMessageTransmitterV2, ITokenMessengerV2} from "../src/Interfaces.sol";

contract Token is ERC20 {
    uint8 private immutable _d;
    mapping(address => bool) public blocked;

    constructor(string memory s, uint8 d) ERC20(s, s) {
        _d = d;
    }

    function decimals() public view override returns (uint8) {
        return _d;
    }

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function burn(address from, uint256 a) external {
        _burn(from, a);
    }

    function setBlocked(address a, bool b) external {
        blocked[a] = b;
    }

    function _update(address from, address to, uint256 v) internal override {
        require(!blocked[from] && !blocked[to], "blocked");
        super._update(from, to, v);
    }
}

/// Stands in for Circle: mints what the message says and refuses replays. Signatures are covered by the fork tests.
contract MockCircle {
    Token public usdc;
    mapping(bytes32 => bool) public used;
    bool public paused;
    uint256 public minFee;

    struct Burn {
        address from;
        uint256 amount;
        uint32 domain;
        bytes32 recipient;
        bytes32 caller;
        uint256 maxFee;
        uint32 threshold;
        bytes hook;
    }

    Burn[] private _burns;

    constructor(Token usdc_) {
        usdc = usdc_;
    }

    function setMinFee(uint256 f) external {
        minFee = f;
    }

    function getMinFeeAmount(uint256) external view returns (uint256) {
        return minFee;
    }

    function setPaused(bool p) external {
        paused = p;
    }

    function receiveMessage(bytes calldata m, bytes calldata attestation) external returns (bool) {
        require(attestation.length > 0, "not attested");
        bytes32 nonce = bytes32(m[12:44]);
        require(!used[nonce], "Nonce already used");
        used[nonce] = true;
        require(bytes32(m[108:140]) == bytes32(uint256(uint160(msg.sender))), "Invalid caller for message");
        usdc.mint(
            address(uint160(uint256(bytes32(m[184:216])))), uint256(bytes32(m[216:248])) - uint256(bytes32(m[312:344]))
        );
        return true;
    }

    function depositForBurnWithHook(
        uint256 amount,
        uint32 domain,
        bytes32 recipient,
        address token,
        bytes32 caller,
        uint256 maxFee,
        uint32 threshold,
        bytes calldata hook
    ) external {
        require(!paused, "paused");
        require(token == address(usdc) && amount > 0 && maxFee < amount && maxFee >= minFee, "bad burn");
        usdc.transferFrom(msg.sender, address(this), amount);
        usdc.burn(address(this), amount);
        _burns.push(Burn(msg.sender, amount, domain, recipient, caller, maxFee, threshold, hook));
    }

    function burnCount() external view returns (uint256) {
        return _burns.length;
    }

    function lastBurn() external view returns (Burn memory) {
        return _burns[_burns.length - 1];
    }
}

interface ICallback {
    function uniswapV3SwapCallback(int256, int256, bytes calldata) external;
    function pancakeV3SwapCallback(int256, int256, bytes calldata) external;
}

/// V3-shaped pool with a fixed price and switchable bad behaviour.
contract MockPool {
    enum Mode {
        Honest,
        Pancake,
        Overcharge,
        TakeAndRun,
        PartialFill,
        Reenter,
        DoubleCharge,
        Lie
    }

    Token public token0;
    Token public token1;
    /// token1 per token0, scaled by 1e18.
    uint256 public price;
    Mode public mode;
    address public target;
    bytes public payload;

    constructor(Token a, Token b) {
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);
    }

    function set(uint256 price_, Mode mode_) external {
        (price, mode) = (price_, mode_);
    }

    function setReentry(address t, bytes calldata p) external {
        (target, payload) = (t, p);
    }

    function swap(address to, bool zeroForOne, int256 amount, uint160, bytes calldata)
        external
        returns (int256, int256)
    {
        uint256 amountIn = uint256(amount);
        uint256 out = zeroForOne ? amountIn * price / 1e18 : amountIn * 1e18 / price;
        if (mode == Mode.PartialFill) (amountIn, out) = (amountIn / 2, out / 2);
        if (mode == Mode.Reenter) {
            (bool ok, bytes memory why) = target.call(payload);
            if (!ok) {
                assembly {
                    revert(add(why, 32), mload(why))
                }
            }
        }
        if (mode != Mode.TakeAndRun && mode != Mode.Lie) (zeroForOne ? token1 : token0).mint(to, out);
        uint256 charge = mode == Mode.Overcharge ? amountIn + 1 : amountIn;
        (int256 a0, int256 a1) = zeroForOne ? (int256(charge), -int256(out)) : (-int256(out), int256(charge));
        if (mode == Mode.Pancake) ICallback(msg.sender).pancakeV3SwapCallback(a0, a1, "");
        else ICallback(msg.sender).uniswapV3SwapCallback(a0, a1, "");
        if (mode == Mode.DoubleCharge) ICallback(msg.sender).uniswapV3SwapCallback(a0, a1, "");
        return (a0, a1);
    }
}

abstract contract Messages is Test {
    bytes32 internal constant FORWARDER = bytes32(uint256(0xF0));
    uint256 internal nonce;

    struct Msg {
        uint32 source;
        bytes32 recipient;
        bytes32 caller;
        bytes32 sender;
        bytes32 burnToken;
        bytes32 mintRecipient;
        uint256 amount;
        bytes32 owner;
        bytes hook;
    }

    function b32(address a) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(a)));
    }

    function encode(Msg memory m) internal returns (bytes memory) {
        bytes memory head = abi.encodePacked(
            uint32(1), m.source, uint32(6), keccak256(abi.encode("nonce", ++nonce)), m.sender, m.recipient, m.caller
        );
        bytes memory body = abi.encodePacked(
            uint32(1), m.burnToken, m.mintRecipient, m.amount, m.owner, uint256(0), uint256(0), uint256(0), m.hook
        );
        return abi.encodePacked(head, uint32(1000), uint32(1000), body);
    }

    function order(OrbitRouter.Order memory o) internal pure returns (bytes memory) {
        return abi.encodePacked(
            uint8(1),
            uint8(o.action),
            o.ownerIsContract ? uint8(1) : uint8(0),
            o.token,
            o.pool,
            uint128(o.amount),
            uint128(o.minOut),
            uint64(o.deadline),
            uint128(o.maxRelayFee)
        );
    }

    function homeHook(string memory strkey) internal pure returns (bytes memory) {
        return abi.encodePacked(bytes24(0), uint32(0), uint32(56), strkey);
    }
}
