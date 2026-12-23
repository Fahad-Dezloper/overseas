// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Circle CCTP V2.
interface IMessageTransmitterV2 {
    function receiveMessage(bytes calldata message, bytes calldata attestation) external returns (bool);
}

interface ITokenMessengerV2 {
    function depositForBurnWithHook(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold,
        bytes calldata hookData
    ) external;

    function getMinFeeAmount(uint256 amount) external view returns (uint256);
}

/// The swap entry point shared by Uniswap V3, Aerodrome Slipstream and PancakeSwap V3 pools.
interface IV3Pool {
    function swap(
        address recipient,
        bool zeroForOne,
        int256 amountSpecified,
        uint160 sqrtPriceLimitX96,
        bytes calldata
    ) external returns (int256 amount0, int256 amount1);
}
