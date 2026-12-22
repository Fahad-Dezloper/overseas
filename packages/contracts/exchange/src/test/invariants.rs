//! Deterministic randomised runs over every user action, checking after each step that:
//! - USDC held == vault assets + collateral + escrow + protocol fees (nothing created or lost),
//! - vault assets ≥ reserved max profit ≥ 0 (the vault can always pay every capped profit),
//! - market sides, collateral, reserve and escrow equal the sums over live orders and positions,
//! - no call ever fails with an arithmetic overflow or a host panic.
use super::*;
use crate::{Error, OpenResult, Position};
use core::ops::Not;
use fx_math::RATE_SCALE;
use soroban_sdk::InvokeError;
use std::vec::Vec;

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        // xorshift64*
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn range(&mut self, lo: i128, hi: i128) -> i128 {
        lo + (self.next() % (hi - lo + 1) as u64) as i128
    }
}

/// Accept business errors; fail on overflow or anything that is not a contract error.
fn expect_clean<T: core::fmt::Debug>(res: Result<T, Result<Error, InvokeError>>) -> Option<T> {
    match res {
        Ok(v) => Some(v),
        Err(Ok(Error::Overflow)) => panic!("arithmetic overflow"),
        Err(Ok(_)) | Err(Err(InvokeError::Contract(_))) => None,
        Err(Err(e)) => panic!("host failure: {e:?}"),
    }
}

trait Flatten<T> {
    fn flat(self) -> Result<T, Result<Error, InvokeError>>;
}

impl<T, C> Flatten<T> for Result<Result<T, C>, Result<Error, InvokeError>> {
    fn flat(self) -> Result<T, Result<Error, InvokeError>> {
        match self {
            Ok(Ok(v)) => Ok(v),
            Ok(Err(_)) => panic!("return value conversion failed"),
            Err(e) => Err(e),
        }
    }
}

struct World {
    t: T,
    rng: Rng,
    prices: [i128; 3],
    markets: [Symbol; 3],
    lps: Vec<Address>,
    traders: Vec<Address>,
    orders: Vec<u64>,
    positions: Vec<u64>,
    minted: i128,
    /// opened, refunded, closed, liquidated, triggered
    stats: [u32; 5],
}

impl World {
    fn new(seed: u64) -> Self {
        let t = setup();
        // turn on borrow and funding everywhere so every fee path runs
        for (m, lev) in [(eur(), 25), (xau(), 20), (xlm(), 10)] {
            let mut c = market_cfg(lev);
            c.max_oi_long = 60_000 * USDC;
            c.max_oi_short = 60_000 * USDC;
            c.borrow_rate = RATE_SCALE / 5 / crate::market::YEAR;
            c.funding_factor = RATE_SCALE / crate::market::YEAR;
            t.ex.set_market(&m, &c);
        }
        let prices = [108 * P14 / 100, 2_000 * P14, P14 / 4];
        let mut w = World {
            t,
            rng: Rng(seed),
            prices,
            markets: [eur(), xau(), xlm()],
            lps: Vec::new(),
            traders: Vec::new(),
            orders: Vec::new(),
            positions: Vec::new(),
            minted: 0,
            stats: [0; 5],
        };
        w.publish();
        for _ in 0..3 {
            let a = w.funded(200_000 * USDC);
            w.lps.push(a);
        }
        for _ in 0..6 {
            let a = w.funded(50_000 * USDC);
            w.traders.push(a);
        }
        let first = w.lps[0].clone();
        w.t.ex.deposit(&first, &(50_000 * USDC));
        w
    }

    fn funded(&mut self, amount: i128) -> Address {
        self.minted += amount;
        self.t.user(amount)
    }

    /// Publish the current prices as a round at the ledger time (once per timestamp).
    fn publish(&self) {
        let ts = self.t.now();
        if self.t.oracle.lastprice(&fx_math::sep40::Asset::Other(eur())).is_some_and(|p| p.timestamp >= ts) {
            return;
        }
        for (m, p) in self.markets.iter().zip(self.prices) {
            self.t.price(m, p);
        }
    }

    /// Random walk to the next oracle round.
    fn move_prices(&mut self) {
        let next = (self.t.now() / ROUND + 1) * ROUND;
        self.t.set_time(next);
        let vol = [300i128, 400, 1_000]; // max bps move per round
        for (price, v) in self.prices.iter_mut().zip(vol) {
            let bps = self.rng.range(-v, v);
            *price = (*price * (10_000 + bps) / 10_000).max(1);
        }
        self.publish();
    }

    fn pick<'a>(&mut self, v: &'a [Address]) -> &'a Address {
        &v[self.rng.below(v.len() as u64) as usize]
    }

    fn step(&mut self) {
        let ex = ExchangeClient::new(&self.t.env, &self.t.ex.address);
        let keeper = self.t.keeper();
        match self.rng.below(11) {
            0 => {
                let lps = self.lps.clone();
                let lp = self.pick(&lps).clone();
                let amount = self.rng.range(10, 20_000) * USDC;
                expect_clean(ex.try_deposit(&lp, &amount).flat());
            }
            1 => {
                let lps = self.lps.clone();
                let lp = self.pick(&lps).clone();
                let held = ex.shares(&lp);
                if held > 0 {
                    let part = self.rng.range(1, held);
                    expect_clean(ex.try_request_withdraw(&lp, &part).flat());
                }
            }
            2 => {
                let lps = self.lps.clone();
                let lp = self.pick(&lps).clone();
                expect_clean(ex.try_withdraw(&lp).flat());
            }
            3 | 4 => {
                let traders = self.traders.clone();
                let trader = self.pick(&traders).clone();
                let i = self.rng.below(3) as usize;
                let lev = [25, 20, 10][i];
                let is_long = self.rng.below(2) == 0;
                let collateral = self.rng.range(15, 1_500) * USDC;
                let size = collateral * if self.rng.below(2) == 0 { lev - 2 } else { self.rng.range(1, lev - 2) };
                let p = self.prices[i];
                let (tp, sl) = match self.rng.below(3) {
                    0 => (0, 0),
                    1 if is_long => (p * 103 / 100, p * 97 / 100),
                    1 => (p * 97 / 100, p * 103 / 100),
                    _ => (0, if is_long { p * 98 / 100 } else { p * 102 / 100 }),
                };
                let acceptable = if self.rng.below(4) == 0 {
                    p
                } else if is_long {
                    i128::MAX
                } else {
                    1
                };
                let m = self.markets[i].clone();
                let res = ex.try_request_open(&trader, &m, &is_long, &collateral, &size, &acceptable, &tp, &sl).flat();
                if let Some(id) = expect_clean(res) {
                    self.orders.push(id);
                }
            }
            5 => {
                self.move_prices();
                for id in core::mem::take(&mut self.orders) {
                    match expect_clean(ex.try_execute_open(&keeper, &id).flat()) {
                        Some(OpenResult::Opened(pid)) => {
                            self.positions.push(pid);
                            self.stats[0] += 1;
                        }
                        Some(OpenResult::Refunded(_)) => self.stats[1] += 1,
                        None => {
                            // not fillable yet; the trader may cancel once it expires
                            if expect_clean(ex.try_cancel_order(&id).flat()).is_none() {
                                self.orders.push(id);
                            }
                        }
                    }
                }
            }
            6 => {
                if !self.positions.is_empty() {
                    let id = self.positions[self.rng.below(self.positions.len() as u64) as usize];
                    let limit = if self.rng.below(3) == 0 { self.t.ex.position(&id).entry_price } else { 0 };
                    expect_clean(ex.try_request_close(&id, &limit).flat());
                }
            }
            7 => {
                for id in self.positions.clone() {
                    if ex.position(&id).close_at != 0 {
                        if let Some(crate::CloseResult::Closed(_)) = expect_clean(ex.try_execute_close(&keeper, &id).flat()) {
                            self.stats[2] += 1;
                        }
                    }
                }
            }
            8 => {
                for id in self.positions.clone() {
                    if let Some(h) = expect_clean(ex.try_health(&id).flat()) {
                        let res = expect_clean(ex.try_liquidate(&keeper, &id).flat());
                        assert_eq!(res.is_some(), h.liquidatable, "liquidation must match health: {h:?}");
                        self.stats[3] += res.is_some() as u32;
                    }
                }
            }
            9 => {
                for id in self.positions.clone() {
                    self.stats[4] += expect_clean(ex.try_execute_trigger(&keeper, &id).flat()).is_some() as u32;
                }
            }
            _ => {
                self.t.advance(self.rng.range(1, 3_600) as u64);
                self.publish();
            }
        }
        self.positions.retain(|id| self.t.ex.try_position(id).is_ok());
        self.check();
    }

    fn check(&self) {
        self.t.assert_conserved();
        let ex = &self.t.ex;
        let b = ex.balances();
        let live: Vec<Position> = self.positions.iter().map(|id| ex.position(id)).collect();
        let mut escrow = 0;
        for id in &self.orders {
            if let Ok(Ok(o)) = ex.try_order(id) {
                escrow += o.collateral + o.exec_fee + o.trigger_fee;
            }
        }
        escrow += live.iter().map(|p| p.close_exec_fee + p.trigger_fee).sum::<i128>();
        assert_eq!(b.escrow, escrow, "escrow");
        assert_eq!(b.collateral, live.iter().map(|p| p.collateral).sum::<i128>(), "collateral");
        assert_eq!(b.reserved, live.iter().map(|p| p.max_profit).sum::<i128>(), "reserved");
        for m in &self.markets {
            let st = ex.market_state(m);
            for (is_long, side) in [(true, &st.long), (false, &st.short)] {
                let ps = live.iter().filter(|p| &p.market == m && p.is_long == is_long);
                let (mut size, mut units, mut coll) = (0, 0, 0);
                for p in ps {
                    size += p.size;
                    units += p.units;
                    coll += p.collateral;
                }
                assert_eq!((side.size, side.units, side.collateral), (size, units, coll), "side {m:?} long={is_long}");
            }
        }
    }

    /// Close everything, let every LP exit, and check that all USDC is accounted for.
    fn wind_down(&mut self) {
        while !self.t.adapter.is_open(&eur()) {
            self.t.advance(3_600);
        }
        self.publish();
        let keeper = self.t.keeper();
        for id in core::mem::take(&mut self.orders) {
            if self.t.ex.try_order(&id).is_ok() {
                self.t.advance(crate::DEFAULT_ORDER_EXPIRY);
                self.publish();
                // either it fills/refunds now or the trader can cancel it
                match expect_clean(self.t.ex.try_execute_open(&keeper, &id).flat()) {
                    Some(OpenResult::Opened(pid)) => self.positions.push(pid),
                    Some(OpenResult::Refunded(_)) => {}
                    None => self.t.ex.cancel_order(&id),
                }
            }
        }
        self.positions.retain(|id| self.t.ex.try_position(id).is_ok());
        // pending closes whose fill round went stale: the trader cancels after expiry
        self.t.advance(crate::DEFAULT_ORDER_EXPIRY);
        self.publish();
        for id in self.positions.clone() {
            if self.t.ex.position(&id).close_at != 0 && expect_clean(self.t.ex.try_execute_close(&keeper, &id).flat()).is_none() {
                self.t.ex.cancel_close(&id);
            }
        }
        self.positions.retain(|id| self.t.ex.try_position(id).is_ok());
        for id in self.positions.clone() {
            let p = self.t.ex.position(&id);
            if p.close_at == 0 {
                self.t.ex.request_close(&id, &0);
            }
        }
        self.move_prices();
        for id in core::mem::take(&mut self.positions) {
            if self.t.ex.try_position(&id).is_ok() {
                if self.t.ex.health(&id).liquidatable {
                    self.t.ex.liquidate(&keeper, &id);
                } else {
                    self.t.ex.execute_close(&keeper, &id);
                }
            }
        }
        let b = self.t.ex.balances();
        assert_eq!((b.collateral, b.escrow, b.reserved), (0, 0, 0), "{b:?}");
        for lp in self.lps.clone() {
            if self.t.ex.pending_withdrawal(&lp).is_empty().not() {
                self.t.ex.cancel_withdraw(&lp);
            }
            let s = self.t.ex.shares(&lp);
            if s > 0 {
                self.t.ex.request_withdraw(&lp, &s);
            }
        }
        self.t.advance(crate::DEFAULT_WITHDRAW_COOLDOWN);
        for lp in self.lps.clone() {
            if self.t.ex.pending_withdrawal(&lp).is_empty().not() {
                self.t.ex.withdraw(&lp);
            }
        }
        self.t.ex.claim_protocol_fees();
        let b = self.t.ex.balances();
        assert_eq!(b.total_shares, 0);
        // only rounding dust (in the vault's favour) may remain
        assert!(b.vault_assets >= 0 && b.vault_assets < USDC, "left in vault: {}", b.vault_assets);
        self.t.assert_conserved();

        let mut everyone: Vec<Address> = self.lps.clone();
        everyone.extend(self.traders.iter().cloned());
        let held: i128 = everyone.iter().map(|a| self.t.usdc.balance(a)).sum::<i128>()
            + self.t.usdc.balance(&self.t.ex.address)
            + self.t.usdc.balance(&keeper);
        assert_eq!(held, self.minted, "USDC created or destroyed");
    }
}

#[test]
fn randomized_actions_preserve_invariants() {
    for seed in [1u64, 7, 42, 1_234, 99_991] {
        let mut w = World::new(seed);
        for _ in 0..250 {
            w.step();
        }
        std::println!("seed {seed}: opened/refunded/closed/liquidated/triggered = {:?}", w.stats);
        w.wind_down();
    }
}
