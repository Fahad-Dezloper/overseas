// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {OrbitRouter} from "../../src/OrbitRouter.sol";
import {IMessageTransmitterV2, ITokenMessengerV2} from "../../src/Interfaces.sol";
import {Messages} from "../Base.t.sol";

interface ICircleAdmin {
    function attesterManager() external view returns (address);
    function enableAttester(address) external;
    function setSignatureThreshold(uint256) external;
    function remoteTokenMessengers(uint32) external view returns (bytes32);
}

/// Runs against a local copy of Base with Circle's live contracts and the real pools. The only thing
/// replaced is Circle's signing key, because a test cannot sign as Circle.
contract BaseMainnetForkTest is Messages {
    address constant TRANSMITTER = 0x81D40F21F12A8F0E3252Bccb954D722d4c464B64;
    address constant MESSENGER = 0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d;
    IERC20 constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    bytes32 constant STELLAR_USDC = 0xadefce59aee52968f76061d494c2525b75659fa4296a65f499ef29e56477e496;
    bytes32 constant OWNER = 0x3b9911380efe988ba0a8900eb1cfe44f366f7dbe946bed077240f7f624df15c5;

    OrbitRouter router;
    address account;
    uint256 attesterKey = 0xA11CE;

    function setUp() public {
        vm.createSelectFork("base");
        ICircleAdmin t = ICircleAdmin(TRANSMITTER);
        vm.startPrank(t.attesterManager());
        t.enableAttester(vm.addr(attesterKey));
        t.setSignatureThreshold(1);
        vm.stopPrank();
        router = new OrbitRouter(
            IMessageTransmitterV2(TRANSMITTER), ITokenMessengerV2(MESSENGER), USDC, FORWARDER, makeAddr("treasury")
        );
        account = router.accountOf(OWNER);
    }

    function deliver(uint256 amount, OrbitRouter.Order memory o) internal returns (uint256 gasUsed) {
        bytes memory m = encode(
            Msg(
                27,
                b32(MESSENGER),
                b32(address(router)),
                ICircleAdmin(MESSENGER).remoteTokenMessengers(27),
                STELLAR_USDC,
                b32(account),
                amount,
                OWNER,
                order(o)
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(attesterKey, keccak256(m));
        uint256 before = gasleft();
        router.execute(m, abi.encodePacked(r, s, v), 0);
        gasUsed = before - gasleft();
    }

    function roundTrip(string memory name, address token, address pool) internal {
        uint256 amount = 100e6;
        uint256 buyGas = deliver(
            amount, OrbitRouter.Order(OrbitRouter.Action.Buy, false, token, pool, 0, 1, block.timestamp + 60, 0)
        );
        uint256 held = IERC20(token).balanceOf(account);
        assertGt(held, 0, "bought nothing");
        assertEq(USDC.balanceOf(account), 0);

        uint256 supply = USDC.totalSupply();
        uint256 sellGas = deliver(
            1, OrbitRouter.Order(OrbitRouter.Action.Sell, false, token, pool, held, 1, block.timestamp + 60, 0)
        );
        assertEq(IERC20(token).balanceOf(account), 0);
        assertEq(USDC.balanceOf(account), 0, "money did not leave for Stellar");
        uint256 burned = supply + 1 - USDC.totalSupply();
        emit log_named_string("asset", name);
        emit log_named_uint("  USDC sent back from 100", burned);
        emit log_named_uint("  gas: first buy", buyGas);
        emit log_named_uint("  gas: sell", sellGas);
        assertGt(burned, amount * 985 / 1000, "round trip lost over 1.5%");
    }

    function test_gold_aerodrome() public {
        roundTrip(
            "PAXG aerodrome", 0xe904AEA5E1b110c9174728fA2efFc8aeD19E98Ef, 0x108c5c97155D35847c61683F1a254D9c0470A591
        );
    }

    function test_gold_pancake() public {
        roundTrip(
            "PAXG pancake", 0xe904AEA5E1b110c9174728fA2efFc8aeD19E98Ef, 0x57Db0333fD91E67ebE9B8B21919024f3a297cc2c
        );
    }

    function test_swiss_franc() public {
        roundTrip("ZCHF", 0xD4dD9e2F021BB459D5A5f6c24C12fE09c5D45553, 0x80891885537e20E240987385490017Fc03D9d7Ed);
    }

    function test_singapore_dollar() public {
        roundTrip("XSGD", 0x0A4C9cb2778aB3302996A34BeFCF9a8Bc288C33b, 0x08537Fb017485dAb8bdd9AF3fb7d9Cd56e98CB61);
    }

    function test_british_pound() public {
        roundTrip("tGBP", 0x27f6c8289550fCE67f6B50BeD1F519966aFE5287, 0xe530b3f533193d00BA65D16F19FE227779fAb2fc);
    }

    function test_circle_refuses_a_forged_attestation() public {
        attesterKey = 0xBAD;
        vm.expectRevert();
        this.deliverExternal();
        assertEq(account.code.length, 0);
    }

    function deliverExternal() external {
        OrbitRouter.Order memory o;
        deliver(1e6, o);
    }
}
