// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";

/// The same vector is asserted in packages/contracts/gateway/src/test.rs. If the two sides ever disagree,
/// money would be sent to an address nobody controls.
contract VectorTest is Test {
    function test_account_address_matches_the_stellar_gateway() public pure {
        address account = Clones.predictDeterministicAddress(
            0x2222222222222222222222222222222222222222,
            0x3b9911380efe988ba0a8900eb1cfe44f366f7dbe946bed077240f7f624df15c5,
            0x1111111111111111111111111111111111111111
        );
        assertEq(account, 0xEAe5c217E82e34b28849A10223523569d87C3D9b);
    }
}
