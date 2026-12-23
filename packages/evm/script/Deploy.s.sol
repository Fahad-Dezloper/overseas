// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {OrbitRouter} from "../src/OrbitRouter.sol";
import {IMessageTransmitterV2, ITokenMessengerV2} from "../src/Interfaces.sol";

/// Deploys the router. TREASURY receives the 0.20% order fee and cannot be changed later.
/// Mainnet needs ALLOW_MAINNET=true, because the contracts have not been audited.
contract Deploy is Script {
    // Circle's CctpForwarder on Stellar, as the 32 bytes behind its "C..." address.
    bytes32 constant FORWARDER_MAINNET = 0x72bd20ff2f8281801bb05b7c29179026933256fabafeb13e94efd8ddbcfcf291;
    bytes32 constant FORWARDER_TESTNET = 0x3de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e;

    function run() external returns (OrbitRouter router) {
        address treasury = vm.envAddress("TREASURY");
        vm.startBroadcast();
        if (block.chainid == 84532) {
            router = new OrbitRouter(
                IMessageTransmitterV2(0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275),
                ITokenMessengerV2(0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA),
                IERC20(0x036CbD53842c5426634e7929541eC2318f3dCF7e),
                FORWARDER_TESTNET,
                treasury
            );
        } else {
            require(block.chainid == 8453, "unsupported chain");
            require(vm.envOr("ALLOW_MAINNET", false), "mainnet is switched off");
            router = new OrbitRouter(
                IMessageTransmitterV2(0x81D40F21F12A8F0E3252Bccb954D722d4c464B64),
                ITokenMessengerV2(0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d),
                IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913),
                FORWARDER_MAINNET,
                treasury
            );
        }
        vm.stopBroadcast();
        console.log("router", address(router));
        console.log("account_implementation", router.accountImplementation());
    }
}
