// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IV3Pool} from "./Interfaces.sol";

/// Asks V3-style pools what a swap would return, by starting the swap and reverting in the payment
/// callback. Never deployed: clients run it inside an eth_call.
contract QuoteLens {
    error Quoted(uint256 amountOut, uint256 amountIn);

    uint160 private constant MIN_SQRT_PRICE = 4295128740;
    uint160 private constant MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970341;

    struct Query {
        address pool;
        address tokenIn;
        address tokenOut;
        uint256 amountIn;
    }

    /// Zero means the pool cannot fill the whole amount.
    function quote(Query[] calldata queries) external returns (uint256[] memory out) {
        out = new uint256[](queries.length);
        for (uint256 i = 0; i < queries.length; i++) {
            Query calldata q = queries[i];
            if (q.pool.code.length == 0 || q.amountIn == 0) continue;
            bool zeroForOne = q.tokenIn < q.tokenOut;
            // forge-lint: disable-next-line(unsafe-typecast)
            int256 amount = int256(q.amountIn);
            try IV3Pool(q.pool)
                .swap(address(this), zeroForOne, amount, zeroForOne ? MIN_SQRT_PRICE : MAX_SQRT_PRICE, "") {}
            catch (bytes memory reason) {
                if (reason.length != 68 || bytes4(reason) != Quoted.selector) continue;
                uint256 amountOut;
                uint256 spent;
                assembly ("memory-safe") {
                    amountOut := mload(add(reason, 36))
                    spent := mload(add(reason, 68))
                }
                if (spent == q.amountIn) out[i] = amountOut;
            }
        }
    }

    function uniswapV3SwapCallback(int256 amount0, int256 amount1, bytes calldata) external pure {
        _report(amount0, amount1);
    }

    function pancakeV3SwapCallback(int256 amount0, int256 amount1, bytes calldata) external pure {
        _report(amount0, amount1);
    }

    function _report(int256 amount0, int256 amount1) private pure {
        // One amount is what the pool is owed (positive), the other what it pays out (negative).
        // forge-lint: disable-next-line(unsafe-typecast)
        if (amount0 > 0) revert Quoted(uint256(-amount1), uint256(amount0));
        // forge-lint: disable-next-line(unsafe-typecast)
        revert Quoted(uint256(-amount0), uint256(amount1));
    }
}
