// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {OrbitRouter} from "../src/OrbitRouter.sol";
import {OrbitAccount} from "../src/OrbitAccount.sol";
import {QuoteLens} from "../src/QuoteLens.sol";
import {StellarAddress} from "../src/StellarAddress.sol";
import {IMessageTransmitterV2, ITokenMessengerV2} from "../src/Interfaces.sol";
import {Messages, MockCircle, MockPool, Token} from "./Base.t.sol";

contract OrbitRouterTest is Messages {
    // The key and text form of a real Stellar address (Circle's USDC issuer).
    bytes32 constant OWNER = 0x3b9911380efe988ba0a8900eb1cfe44f366f7dbe946bed077240f7f624df15c5;
    string constant OWNER_G = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
    // Circle's USDC contract on Stellar, used as a "C..." vector.
    bytes32 constant OWNER2 = 0xadefce59aee52968f76061d494c2525b75659fa4296a65f499ef29e56477e496;
    string constant OWNER2_C = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";

    Token usdc = new Token("USDC", 6);
    Token gold = new Token("PAXG", 18);
    MockCircle circle = new MockCircle(usdc);
    MockPool pool = new MockPool(usdc, gold);
    OrbitRouter router;
    address account;
    address treasury = makeAddr("treasury");
    address relayer = makeAddr("relayer");
    /// 4,000 USDC per ounce.
    uint256 constant OZ = 4000e6;

    function setUp() public {
        router = new OrbitRouter(
            IMessageTransmitterV2(address(circle)), ITokenMessengerV2(address(circle)), usdc, FORWARDER, treasury
        );
        account = router.accountOf(OWNER);
        setPool(MockPool.Mode.Honest);
    }

    function setPool(MockPool.Mode mode) internal {
        // token1 per token0
        uint256 p = address(usdc) < address(gold) ? 1e36 / OZ : OZ;
        pool.set(p, mode);
    }

    function buy(uint256 minOut) internal view returns (OrbitRouter.Order memory) {
        return OrbitRouter.Order(
            OrbitRouter.Action.Buy, false, address(gold), address(pool), 0, minOut, block.timestamp + 60, 0.1e6
        );
    }

    function sell(uint256 amount, uint256 minOut) internal view returns (OrbitRouter.Order memory) {
        return OrbitRouter.Order(
            OrbitRouter.Action.Sell, false, address(gold), address(pool), amount, minOut, block.timestamp + 60, 0.1e6
        );
    }

    function message(uint256 amount, bytes memory hook) internal view returns (Msg memory) {
        return
            Msg(
                27,
                b32(address(circle)),
                b32(address(router)),
                bytes32(uint256(1)),
                0,
                b32(account),
                amount,
                OWNER,
                hook
            );
    }

    function run(uint256 amount, OrbitRouter.Order memory o, uint256 relayFee) internal {
        bytes memory m = encode(message(amount, order(o)));
        vm.prank(relayer);
        router.execute(m, "ok", relayFee);
    }

    // ------------------------------------------------------------------ happy paths

    function test_buy_holds_the_asset_in_the_users_account() public {
        run(1000e6, buy(0), 0.05e6);
        uint256 net = 1000e6 - 0.05e6;
        uint256 fee = net * 20 / 10_000;
        assertEq(usdc.balanceOf(relayer), 0.05e6);
        assertEq(usdc.balanceOf(treasury), fee);
        assertApproxEqAbs(gold.balanceOf(account), (net - fee) * 1e18 / OZ, 1);
        assertEq(usdc.balanceOf(account), 0);
        assertEq(circle.burnCount(), 0);
    }

    function test_sell_returns_usdc_to_the_same_stellar_address() public {
        run(1000e6, buy(0), 0);
        uint256 held = gold.balanceOf(account);
        run(1, sell(held, 0), 0.05e6);
        assertEq(gold.balanceOf(account), 0);
        assertEq(usdc.balanceOf(account), 0);
        MockCircle.Burn memory b = circle.lastBurn();
        assertEq(b.from, account);
        assertEq(b.domain, 27);
        assertEq(b.recipient, FORWARDER);
        assertEq(b.caller, FORWARDER);
        assertEq(b.threshold, 1000);
        assertEq(b.hook, homeHook(OWNER_G));
        assertLe(b.maxFee, b.amount * 5 / 10_000 + 1);
        assertApproxEqRel(b.amount, 1000e6, 0.005e18);
    }

    function test_return_sends_everything_home_even_without_a_swap() public {
        usdc.mint(account, 7e6);
        OrbitRouter.Order memory o;
        o.maxRelayFee = 1e6;
        run(1e6, o, 0.5e6);
        assertEq(circle.lastBurn().amount, 7.5e6);
        assertEq(usdc.balanceOf(account), 0);
    }

    function test_contract_owner_is_paid_at_its_contract_address() public {
        account = router.accountOf(OWNER2);
        OrbitRouter.Order memory o;
        o.ownerIsContract = true;
        Msg memory m = message(1e6, order(o));
        m.owner = OWNER2;
        router.execute(encode(m), "ok", 0);
        assertEq(circle.lastBurn().hook, homeHook(OWNER2_C));
    }

    function test_pancake_style_pool_works() public {
        setPool(MockPool.Mode.Pancake);
        run(1000e6, buy(0), 0);
        assertGt(gold.balanceOf(account), 0);
    }

    // ------------------------------------------------------------------ failures

    function assertRefunded(uint256 amount) internal view {
        assertEq(circle.lastBurn().amount, amount);
        assertEq(circle.lastBurn().hook, homeHook(OWNER_G));
        assertEq(gold.balanceOf(account), 0);
        assertEq(usdc.balanceOf(account), 0);
        assertEq(usdc.balanceOf(treasury), 0);
    }

    /// Delivers a buy that cannot fill. It must revert and change nothing, then fill or refund later.
    function cannotFill(bytes memory m) internal {
        vm.expectRevert();
        router.execute(m, "ok", 2e6);
        assertEq(usdc.totalSupply(), 0);
        assertEq(account.code.length, 0);
    }

    function test_buy_below_minimum_reverts_then_refunds_after_the_deadline() public {
        OrbitRouter.Order memory o = buy(1e18);
        bytes memory m = encode(message(1000e6, order(o)));
        cannotFill(m);
        vm.warp(o.deadline + 1);
        vm.prank(relayer);
        router.execute(m, "ok", 0.05e6);
        assertRefunded(1000e6 - 0.05e6);
    }

    function test_buy_fills_later_if_the_price_comes_back() public {
        setPool(MockPool.Mode.TakeAndRun);
        bytes memory m = encode(message(1000e6, order(buy(1))));
        cannotFill(m);
        setPool(MockPool.Mode.Honest);
        router.execute(m, "ok", 0);
        assertGt(gold.balanceOf(account), 0);
    }

    function test_misbehaving_pools_cannot_take_money() public {
        MockPool.Mode[5] memory bad = [
            MockPool.Mode.Overcharge,
            MockPool.Mode.TakeAndRun,
            MockPool.Mode.PartialFill,
            MockPool.Mode.DoubleCharge,
            MockPool.Mode.Lie
        ];
        for (uint256 i = 0; i < bad.length; i++) {
            setPool(bad[i]);
            cannotFill(encode(message(1000e6, order(buy(1)))));
        }
    }

    function test_broken_pool_or_token_cannot_trap_the_refund() public {
        OrbitRouter.Order memory o = buy(1);
        o.pool = address(0xdead);
        o.token = address(0xbeef);
        bytes memory m = encode(message(5e6, order(o)));
        cannotFill(m);
        vm.warp(o.deadline + 1);
        router.execute(m, "ok", 0);
        assertRefunded(5e6);
    }

    function test_usdc_cannot_be_bought_with_usdc() public {
        OrbitRouter.Order memory o = buy(1);
        o.token = address(usdc);
        cannotFill(encode(message(5e6, order(o))));
    }

    function test_unfillable_sell_changes_nothing_and_expires() public {
        run(1000e6, buy(0), 0);
        uint256 held = gold.balanceOf(account);
        OrbitRouter.Order memory o = sell(held, 2000e6);
        bytes memory m = encode(message(1, order(o)));
        vm.expectPartialRevert(OrbitAccount.TooLittleReceived.selector);
        router.execute(m, "ok", 2e6);
        bytes memory tooMuch = encode(message(1, order(sell(held + 1, 0))));
        vm.expectRevert();
        router.execute(tooMuch, "ok", 0);
        vm.warp(o.deadline + 1);
        vm.expectRevert(OrbitRouter.SaleExpired.selector);
        router.execute(m, "ok", 0);
        assertEq(gold.balanceOf(account), held);
        assertEq(circle.burnCount(), 0);
        assertEq(usdc.balanceOf(relayer), 0);
    }

    function test_when_circle_is_paused_nothing_moves_and_the_order_still_works_later() public {
        run(1000e6, buy(0), 0);
        uint256 held = gold.balanceOf(account);
        bytes memory m = encode(message(1, order(sell(held, 0))));
        circle.setPaused(true);
        vm.expectRevert("paused");
        router.execute(m, "ok", 0);
        assertEq(gold.balanceOf(account), held);
        circle.setPaused(false);
        router.execute(m, "ok", 0);
        assertEq(gold.balanceOf(account), 0);
    }

    function test_home_fee_follows_circles_minimum() public {
        OrbitRouter.Order memory o;
        run(1000e6, o, 0);
        assertEq(circle.lastBurn().maxFee, 0.5e6);
        circle.setMinFee(3e6);
        run(1000e6, o, 0);
        assertEq(circle.lastBurn().maxFee, 3e6);
        circle.setMinFee(0);
        run(1, o, 0); // the smallest possible amount still goes home
        assertEq(circle.lastBurn().maxFee, 0);
    }

    function test_unreadable_order_leaves_money_in_the_account() public {
        bytes[4] memory hooks = [bytes(""), hex"01", abi.encodePacked(order(buy(0)), uint8(0)), order(buy(0))];
        hooks[3][1] = 0x03; // no such action
        for (uint256 i = 0; i < 4; i++) {
            router.execute(encode(message(1e6, hooks[i])), "ok", 1e6);
        }
        assertEq(usdc.balanceOf(account), 4e6);
        assertEq(usdc.balanceOf(address(this)), 0);
    }

    function test_blocked_treasury_does_not_block_users() public {
        usdc.setBlocked(treasury, true);
        run(1000e6, buy(0), 0);
        assertGt(gold.balanceOf(account), 0);
        run(1, sell(gold.balanceOf(account), 0), 0);
        assertEq(usdc.balanceOf(account) + usdc.balanceOf(treasury), 0);
        assertApproxEqAbs(circle.lastBurn().amount, 1000e6, 2); // the fee was skipped, not lost
    }

    // ------------------------------------------------------------------ attacks

    function test_message_from_another_chain_is_rejected() public {
        Msg memory m = message(1e6, order(buy(0)));
        m.source = 0;
        bytes memory e = encode(m);
        vm.expectRevert(OrbitRouter.NotFromStellar.selector);
        router.execute(e, "ok", 0);
    }

    /// CCTP carries free-form messages too. One of those can claim any owner in its body.
    function test_free_form_message_with_forged_owner_is_rejected() public {
        Msg memory m = message(0, order(sell(1, 0)));
        m.recipient = b32(address(router));
        bytes memory e = encode(m);
        vm.expectRevert(OrbitRouter.NotATokenTransfer.selector);
        router.execute(e, "ok", 0);
    }

    function test_order_cannot_target_someone_elses_account() public {
        Msg memory m = message(1e6, order(sell(1, 0)));
        m.owner = keccak256("attacker"); // attacker signed, but points at the victim's account
        bytes memory e = encode(m);
        vm.expectRevert(OrbitRouter.WrongAccount.selector);
        router.execute(e, "ok", 0);
    }

    function test_message_cannot_be_replayed() public {
        bytes memory e = encode(message(1000e6, order(buy(0))));
        router.execute(e, "ok", 0);
        vm.expectRevert("Nonce already used");
        router.execute(e, "ok", 0);
    }

    function test_unattested_and_short_messages_are_rejected() public {
        bytes memory e = encode(message(1e6, order(buy(0))));
        vm.expectRevert("not attested");
        router.execute(e, "", 0);
        vm.expectRevert(OrbitRouter.MalformedMessage.selector);
        router.execute(new bytes(375), "ok", 0);
    }

    function test_relayer_gets_at_most_the_signed_fee() public {
        run(1000e6, buy(0), type(uint256).max);
        assertEq(usdc.balanceOf(relayer), 0.1e6);
    }

    /// A tampered website could ask the user to sign an absurd relay fee.
    function test_relay_fee_has_a_hard_ceiling_whatever_was_signed() public {
        OrbitRouter.Order memory o = buy(0);
        o.maxRelayFee = type(uint128).max;
        run(1000e6, o, type(uint256).max);
        assertEq(usdc.balanceOf(relayer), 2e6);
        o = sell(gold.balanceOf(account), 0);
        o.maxRelayFee = type(uint128).max;
        run(1, o, type(uint256).max);
        assertEq(usdc.balanceOf(relayer), 4e6);
        o.action = OrbitRouter.Action.Return;
        run(1000e6, o, type(uint256).max);
        assertEq(usdc.balanceOf(relayer), 6e6);
        assertEq(circle.lastBurn().amount, 998e6);
    }

    function test_too_little_gas_never_leaves_an_order_half_done() public {
        bytes memory e = encode(message(1000e6, order(buy(0))));
        for (uint256 gasLimit = 200_000; gasLimit < 1_300_000; gasLimit += 25_000) {
            uint256 snap = vm.snapshotState();
            try router.execute{gas: gasLimit}(e, "ok", 0) {
                assertGt(gold.balanceOf(account), 0); // if it went through, it was filled
            } catch {
                assertEq(usdc.totalSupply(), 0);
            }
            vm.revertToState(snap);
        }
    }

    function test_only_the_router_controls_an_account() public {
        run(1000e6, buy(0), 0);
        OrbitAccount a = OrbitAccount(account);
        vm.expectRevert(OrbitAccount.OnlyRouter.selector);
        a.pay(address(this), 1);
        vm.expectRevert(OrbitAccount.OnlyRouter.selector);
        a.swap(address(pool), gold, usdc, 1, 0);
        vm.expectRevert(OrbitAccount.OnlyRouter.selector);
        a.sendHome(1, 0, "x");
        vm.expectRevert(OrbitAccount.OnlyActivePool.selector);
        a.uniswapV3SwapCallback(1, 0, "");
        vm.prank(address(pool));
        vm.expectRevert(OrbitAccount.OnlyActivePool.selector);
        a.pancakeV3SwapCallback(1, 0, "");
    }

    /// A hostile pool tries to run a second attested order mid-swap.
    function test_reentrancy_is_refused() public {
        bytes memory first = encode(message(1000e6, order(buy(1))));
        bytes memory second = encode(message(50e6, order(buy(1))));
        setPool(MockPool.Mode.Reenter);
        pool.setReentry(address(router), abi.encodeCall(router.execute, (second, "ok", 0)));
        vm.expectRevert(ReentrancyGuardTransient.ReentrancyGuardReentrantCall.selector);
        router.execute(first, "ok", 0);
        // Both orders are untouched and still work.
        setPool(MockPool.Mode.Honest);
        router.execute(second, "ok", 0);
        router.execute(first, "ok", 0);
        assertGt(gold.balanceOf(account), 0);
    }

    function test_hostile_pool_cannot_pull_from_other_accounts() public {
        address victim = router.accountOf(OWNER2);
        Msg memory setup_ = message(1, order(buy(1)));
        (setup_.owner, setup_.mintRecipient, setup_.hook) = (OWNER2, b32(victim), "not an order");
        router.execute(encode(setup_), "ok", 0);
        assertGt(victim.code.length, 0);
        gold.mint(victim, 5e18);
        usdc.mint(victim, 5e6);
        setPool(MockPool.Mode.Reenter);
        pool.setReentry(victim, abi.encodeCall(OrbitAccount.uniswapV3SwapCallback, (int256(1), int256(0), "")));
        bytes memory m = encode(message(1000e6, order(buy(0))));
        vm.expectRevert(OrbitAccount.OnlyActivePool.selector);
        router.execute(m, "ok", 0);
        assertEq(gold.balanceOf(victim), 5e18);
        assertEq(usdc.balanceOf(victim), 5e6 + 1);
    }

    function test_constructor_rejects_missing_addresses() public {
        vm.expectRevert(OrbitRouter.ZeroAddress.selector);
        new OrbitRouter(IMessageTransmitterV2(address(circle)), ITokenMessengerV2(address(circle)), usdc, 0, treasury);
    }

    // ------------------------------------------------------------------ properties

    function testFuzz_buy_accounts_for_every_unit(uint128 amount, uint128 maxFee, uint256 fee, uint128 minOut) public {
        amount = uint128(bound(amount, 1, 1e15));
        OrbitRouter.Order memory o = buy(minOut);
        o.maxRelayFee = maxFee;
        bytes memory m = encode(message(amount, order(o)));
        vm.prank(relayer);
        try router.execute(m, "ok", fee) {
            assertGe(gold.balanceOf(account), minOut);
            assertGt(gold.balanceOf(account), 0);
            assertEq(usdc.balanceOf(account), 0);
        } catch {
            assertEq(usdc.totalSupply(), 0); // nothing happened at all
            vm.warp(o.deadline + 1);
            vm.prank(relayer);
            router.execute(m, "ok", fee); // the refund always works
            assertEq(circle.lastBurn().amount + usdc.balanceOf(relayer), amount);
        }
        assertLe(usdc.balanceOf(relayer), maxFee);
        assertLe(usdc.balanceOf(relayer), 2e6);
    }

    function testFuzz_garbage_never_moves_a_users_assets_to_others(bytes calldata hook, uint256 fee) public {
        gold.mint(account, 1e18);
        vm.assume(hook.length != 99);
        router.execute(encode(message(1e6, hook)), "ok", fee);
        assertEq(gold.balanceOf(account), 1e18);
        assertEq(usdc.balanceOf(account), 1e6);
    }

    function test_quote_equals_what_a_buy_receives() public {
        QuoteLens lens = new QuoteLens();
        QuoteLens.Query[] memory q = new QuoteLens.Query[](1);
        q[0] = QuoteLens.Query(address(pool), address(usdc), address(gold), 998e6);
        uint256 quoted = lens.quote(q)[0];
        run(1000e6, buy(quoted), 0);
        assertEq(gold.balanceOf(account), quoted);

        setPool(MockPool.Mode.Pancake);
        assertEq(lens.quote(q)[0], quoted);
        setPool(MockPool.Mode.PartialFill);
        assertEq(lens.quote(q)[0], 0);
    }

    function test_strkey_vectors() public pure {
        assertEq(string(StellarAddress.encode(StellarAddress.ACCOUNT, OWNER)), OWNER_G);
        assertEq(string(StellarAddress.encode(StellarAddress.CONTRACT, OWNER2)), OWNER2_C);
    }
}
