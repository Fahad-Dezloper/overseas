// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ITokenMessengerV2, IV3Pool} from "./Interfaces.sol";

/// Holds one Stellar user's assets on this chain. Deployed as a minimal proxy, one per user.
///
/// It obeys only the router, and the router acts only on orders that Circle attests were authorised by
/// the user's Stellar address. There is no owner key, admin or upgrade.
contract OrbitAccount {
    using SafeERC20 for IERC20;

    error OnlyRouter();
    error OnlyActivePool();
    error TooLittleReceived(uint256 received, uint256 minimum);
    error InputNotSpent();
    error BadSwap();

    uint32 private constant STELLAR_DOMAIN = 27;
    /// Circle attests at this threshold in seconds, for a small fee.
    uint32 private constant FAST = 1000;
    uint160 private constant MIN_SQRT_PRICE = 4295128740;
    uint160 private constant MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970341;

    address public immutable router;
    IERC20 public immutable usdc;
    ITokenMessengerV2 public immutable tokenMessenger;
    /// Circle's forwarder on Stellar. It must be both recipient and caller, or the funds are lost.
    bytes32 public immutable stellarForwarder;

    // Set only while a swap runs, so nobody can call the payment callback at any other time.
    address private transient _pool;
    IERC20 private transient _tokenIn;
    uint256 private transient _owed;

    modifier onlyRouter() {
        if (msg.sender != router) revert OnlyRouter();
        _;
    }

    constructor(IERC20 usdc_, ITokenMessengerV2 tokenMessenger_, bytes32 stellarForwarder_) {
        router = msg.sender;
        usdc = usdc_;
        tokenMessenger = tokenMessenger_;
        stellarForwarder = stellarForwarder_;
    }

    /// Sells exactly `amountIn` in one pool. The result is measured from this account's balances, never
    /// taken from what the pool reports.
    function swap(address pool, IERC20 tokenIn, IERC20 tokenOut, uint256 amountIn, uint256 minOut)
        external
        onlyRouter
        returns (uint256 out)
    {
        if (tokenIn == tokenOut || amountIn == 0 || amountIn > uint256(type(int256).max)) revert BadSwap();
        uint256 inBefore = tokenIn.balanceOf(address(this));
        uint256 outBefore = tokenOut.balanceOf(address(this));

        (_pool, _tokenIn, _owed) = (pool, tokenIn, amountIn);
        // V3 pools order their tokens by address.
        bool zeroForOne = address(tokenIn) < address(tokenOut);
        IV3Pool(pool)
            .swap(address(this), zeroForOne, int256(amountIn), zeroForOne ? MIN_SQRT_PRICE : MAX_SQRT_PRICE, "");
        (_pool, _tokenIn, _owed) = (address(0), IERC20(address(0)), 0);

        if (tokenIn.balanceOf(address(this)) + amountIn != inBefore) revert InputNotSpent();
        out = tokenOut.balanceOf(address(this)) - outBefore;
        if (out == 0 || out < minOut) revert TooLittleReceived(out, minOut);
    }

    function uniswapV3SwapCallback(int256 amount0, int256 amount1, bytes calldata) external {
        _payPool(amount0, amount1);
    }

    function pancakeV3SwapCallback(int256 amount0, int256 amount1, bytes calldata) external {
        _payPool(amount0, amount1);
    }

    function _payPool(int256 amount0, int256 amount1) private {
        if (msg.sender != _pool) revert OnlyActivePool();
        int256 due = amount0 > 0 ? amount0 : amount1;
        if (due <= 0) revert BadSwap();
        _owed -= uint256(due); // reverts when a pool asks for more than the order
        _tokenIn.safeTransfer(msg.sender, uint256(due));
    }

    /// Pays a relay or protocol fee in USDC.
    function pay(address to, uint256 amount) external onlyRouter {
        usdc.safeTransfer(to, amount);
    }

    /// Burns USDC through CCTP to the Stellar address inside `hookData`, which the router builds.
    function sendHome(uint256 amount, uint256 maxFee, bytes calldata hookData) external onlyRouter {
        usdc.forceApprove(address(tokenMessenger), amount);
        tokenMessenger.depositForBurnWithHook(
            amount, STELLAR_DOMAIN, stellarForwarder, address(usdc), stellarForwarder, maxFee, FAST, hookData
        );
    }
}
