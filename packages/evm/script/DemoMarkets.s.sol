// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console} from "forge-std/Script.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// Stands in for a real asset on the test network. Worth nothing.
contract DemoToken is ERC20 {
    address public immutable issuer = msg.sender;
    uint8 private immutable _decimals;

    constructor(string memory symbol_, uint8 decimals_)
        ERC20(string.concat("Demo ", symbol_, " (test token, no value)"), symbol_)
    {
        _decimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    function mint(address to, uint256 amount) external {
        require(msg.sender == issuer, "only issuer");
        _mint(to, amount);
    }
}

interface IPositionManager {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    function createAndInitializePoolIfNecessary(address token0, address token1, uint24 fee, uint160 sqrtPriceX96)
        external
        payable
        returns (address pool);
    function mint(MintParams calldata) external payable returns (uint256, uint128, uint256, uint256);
}

interface IPoolState {
    function slot0() external view returns (uint160, int24 tick, uint16, uint16, uint16, uint8, bool);
}

/// Issues one demo token and opens a Uniswap V3 pool for it against Circle's test USDC, on Base Sepolia.
/// Environment: SYMBOL, DECIMALS, PRICE (USDC per whole token, 6 decimals), DEPTH (USDC on one side).
contract DemoMarkets is Script {
    IPositionManager constant POSITIONS = IPositionManager(0x27F971cb582BF9E50F397e4d29a5C7A34f11faA2);
    IERC20 constant USDC = IERC20(0x036CbD53842c5426634e7929541eC2318f3dCF7e);
    uint24 constant FEE = 500;

    function run() external {
        require(block.chainid == 84532, "Base Sepolia only");
        uint256 price = vm.envUint("PRICE");
        uint256 depth = vm.envUint("DEPTH");
        uint8 decimals = uint8(vm.envUint("DECIMALS"));

        vm.startBroadcast();
        (, address me,) = vm.readCallers();
        DemoToken token = new DemoToken(vm.envString("SYMBOL"), decimals);
        uint256 tokens = depth * 10 ** decimals / price;
        token.mint(me, tokens * 2);

        address pool = _openPool(token, me, tokens, price, depth);
        vm.stopBroadcast();
        console.log("token", address(token));
        console.log("pool", pool);
    }

    function _openPool(DemoToken token, address me, uint256 tokens, uint256 price, uint256 depth)
        private
        returns (address pool)
    {
        IPositionManager.MintParams memory p;
        bool tokenFirst = address(token) < address(USDC);
        (p.token0, p.token1) = tokenFirst ? (address(token), address(USDC)) : (address(USDC), address(token));
        (p.amount0Desired, p.amount1Desired) = tokenFirst ? (tokens * 2, depth) : (depth, tokens * 2);
        {
            uint256 whole = 10 ** token.decimals();
            (uint256 a0, uint256 a1) = tokenFirst ? (whole, price) : (price, whole);
            // forge-lint: disable-next-line(unsafe-typecast)
            uint160 sqrtPrice = uint160(Math.sqrt(Math.mulDiv(a1, 1 << 192, a0)));
            pool = POSITIONS.createAndInitializePoolIfNecessary(p.token0, p.token1, FEE, sqrtPrice);
        }
        // About 5% either side of the starting price.
        (, int24 tick,,,,,) = IPoolState(pool).slot0();
        int24 middle = tick / 10 * 10;
        (p.fee, p.tickLower, p.tickUpper) = (FEE, middle - 500, middle + 500);
        (p.recipient, p.deadline) = (me, block.timestamp + 600);
        token.approve(address(POSITIONS), type(uint256).max);
        USDC.approve(address(POSITIONS), depth);
        POSITIONS.mint(p);
    }
}
