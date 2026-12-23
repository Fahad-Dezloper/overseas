// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Deploy} from "../../script/Deploy.s.sol";
import {DemoMarkets} from "../../script/DemoMarkets.s.sol";
import {OrbitRouter} from "../../src/OrbitRouter.sol";
import {QuoteLens} from "../../src/QuoteLens.sol";

/// Rehearses the testnet deployment on a local copy of Base Sepolia, and checks quotes against live pools.
contract ScriptsForkTest is Test {
    function test_deployment_scripts_run() public {
        vm.createSelectFork("base_sepolia");
        vm.setEnv("TREASURY", vm.toString(address(0xFEE)));
        OrbitRouter router = new Deploy().run();
        assertEq(router.treasury(), address(0xFEE));
        assertGt(router.accountImplementation().code.length, 0);

        vm.setEnv("SYMBOL", "PAXG");
        vm.setEnv("DECIMALS", "18");
        vm.setEnv("PRICE", "3588600000");
        vm.setEnv("DEPTH", "200000000");
        // Circle keeps balances in storage slot 9. Writing it directly avoids a slow search over the network.
        vm.store(
            0x036CbD53842c5426634e7929541eC2318f3dCF7e,
            keccak256(abi.encode(DEFAULT_SENDER, 9)),
            bytes32(uint256(200e6))
        );
        new DemoMarkets().run();
        assertLt(IERC20(0x036CbD53842c5426634e7929541eC2318f3dCF7e).balanceOf(DEFAULT_SENDER), 5e6);
    }

    function test_quotes_from_live_pools() public {
        vm.createSelectFork("base");
        address usdc = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
        address paxg = 0xe904AEA5E1b110c9174728fA2efFc8aeD19E98Ef;
        QuoteLens.Query[] memory q = new QuoteLens.Query[](4);
        q[0] = QuoteLens.Query(0x108c5c97155D35847c61683F1a254D9c0470A591, usdc, paxg, 1000e6);
        q[1] = QuoteLens.Query(0x57Db0333fD91E67ebE9B8B21919024f3a297cc2c, usdc, paxg, 1000e6);
        q[2] = QuoteLens.Query(0x108c5c97155D35847c61683F1a254D9c0470A591, usdc, paxg, 1e18); // a trillion dollars
        q[3] = QuoteLens.Query(address(0xdead), usdc, paxg, 1);
        uint256[] memory out = new QuoteLens().quote(q);
        assertApproxEqRel(out[0], out[1], 0.01e18);
        assertGt(out[0], 0.05e18);
        assertLt(out[2], 1000e18); // filled at an absurd price, which is why orders carry a minimum
        assertEq(out[3], 0);
    }
}
