extern crate std;
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke};
use soroban_sdk::token::StellarAssetClient;
use soroban_sdk::{contract, contractimpl, contracttype, vec, IntoVal, String};

/// Stands in for Circle: demands the caller's own authorisation and pulls the USDC through an approval,
/// as the real contract does.
#[contract]
struct MockCctp;

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Burn {
    pub sender: Address,
    pub amount: i128,
    pub domain: u32,
    pub recipient: BytesN<32>,
    pub destination_caller: BytesN<32>,
    pub max_fee: i128,
    pub threshold: u32,
    pub hook: Bytes,
}

#[contractimpl]
impl MockCctp {
    pub fn get_min_fee(env: Env, _burn_token: Address) -> i128 {
        env.storage().instance().get(&1u32).unwrap_or(0)
    }

    pub fn set_min_fee(env: Env, fee: i128) {
        env.storage().instance().set(&1u32, &fee);
    }

    /// Like Circle's, it refuses amounts too small to carry the fee.
    pub fn get_min_fee_amount(env: Env, burn_token: Address, amount: i128) -> i128 {
        let fee = Self::get_min_fee(env, burn_token);
        assert!(fee == 0 || amount >= 1_000, "AmountTooLow");
        fee
    }

    #[allow(clippy::too_many_arguments)]
    pub fn deposit_for_burn_with_hook(
        env: Env,
        caller: Address,
        amount: i128,
        destination_domain: u32,
        mint_recipient: BytesN<32>,
        burn_token: Address,
        destination_caller: BytesN<32>,
        max_fee: i128,
        min_finality_threshold: u32,
        hook_data: Bytes,
    ) {
        caller.require_auth();
        let me = env.current_contract_address();
        TokenClient::new(&env, &burn_token).transfer_from(&me, &caller, &me, &amount);
        let burn = Burn {
            sender: caller,
            amount,
            domain: destination_domain,
            recipient: mint_recipient,
            destination_caller,
            max_fee,
            threshold: min_finality_threshold,
            hook: hook_data,
        };
        env.storage().instance().set(&0u32, &burn);
    }

    pub fn last(env: Env) -> Burn {
        env.storage().instance().get(&0u32).unwrap()
    }
}

const OWNER_G: &str = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OWNER_KEY: [u8; 32] = [
    0x3b, 0x99, 0x11, 0x38, 0x0e, 0xfe, 0x98, 0x8b, 0xa0, 0xa8, 0x90, 0x0e, 0xb1, 0xcf, 0xe4, 0x4f, 0x36, 0x6f, 0x7d, 0xbe, 0x94, 0x6b,
    0xed, 0x07, 0x72, 0x40, 0xf7, 0xf6, 0x24, 0xdf, 0x15, 0xc5,
];
const ONE: i128 = 10_000_000;

struct Setup {
    env: Env,
    gateway: GatewayClient<'static>,
    cctp: MockCctpClient<'static>,
    usdc: TokenClient<'static>,
    user: Address,
    token: BytesN<20>,
    pool: BytesN<20>,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let cctp = env.register(MockCctp, ());
    let remote =
        Remote { domain: 6, router: BytesN::from_array(&env, &[0x11; 20]), account_implementation: BytesN::from_array(&env, &[0x22; 20]) };
    let admin = Address::generate(&env);
    let gateway = GatewayClient::new(&env, &env.register(Gateway, (admin, sac.clone(), cctp.clone(), remote)));
    let user = Address::generate(&env);
    StellarAssetClient::new(&env, &sac).mint(&user, &(1_000 * ONE));
    let (token, pool) = (BytesN::from_array(&env, &[0xaa; 20]), BytesN::from_array(&env, &[0xbb; 20]));
    gateway.set_asset(&token, &vec![&env, pool.clone()], &(500 * ONE));
    Setup { gateway, cctp: MockCctpClient::new(&env, &cctp), usdc: TokenClient::new(&env, &sac), user, token, pool, env }
}

impl Setup {
    fn buy(&self, amount: i128) -> Result<(), soroban_sdk::Error> {
        self.buy_with(amount, &self.token, &self.pool, 7, 1_060)
    }

    fn buy_with(
        &self,
        amount: i128,
        token: &BytesN<20>,
        pool: &BytesN<20>,
        min_out: u128,
        deadline: u64,
    ) -> Result<(), soroban_sdk::Error> {
        match self.gateway.try_buy(&self.user, &amount, token, pool, &min_out, &deadline, &9) {
            Ok(_) => Ok(()),
            Err(e) => Err(e.unwrap()),
        }
    }
}

fn be<const N: usize>(b: &Bytes, at: u32) -> [u8; N] {
    let mut out = [0u8; N];
    b.slice(at..at + N as u32).copy_into_slice(&mut out);
    out
}

#[test]
fn remote_account_matches_the_solidity_router() {
    let s = setup();
    let owner = Address::from_string(&String::from_str(&s.env, OWNER_G));
    // `cast create2` with router 0x11.., implementation 0x22.. and this key as salt.
    let expected = [0xEA, 0xe5, 0xc2, 0x17, 0xE8, 0x2e, 0x34, 0xb2, 0x88, 0x49, 0xA1, 0x02, 0x23, 0x52, 0x35, 0x69, 0xd8, 0x7C, 0x3D, 0x9b];
    assert_eq!(s.gateway.remote_account(&owner).to_array(), expected);
    assert_eq!(owner_key(&s.env, &owner), (BytesN::from_array(&s.env, &OWNER_KEY), false));
    assert_ne!(s.gateway.remote_account(&s.user).to_array(), expected);
}

#[test]
fn buy_burns_in_the_users_name_with_the_exact_order() {
    let s = setup();
    s.buy(100 * ONE).unwrap();
    let b = s.cctp.last();
    assert_eq!((b.sender.clone(), b.amount, b.domain, b.max_fee, b.threshold), (s.user.clone(), 100 * ONE, 6, 0, 2000));
    assert_eq!(b.recipient, pad(&s.env, &s.gateway.remote_account(&s.user)));
    assert_eq!(b.destination_caller, pad(&s.env, &BytesN::from_array(&s.env, &[0x11; 20])));
    // 99 bytes, as OrbitRouter expects. Generated test addresses are contracts, so the third byte is 1.
    assert_eq!(b.hook.len(), 99);
    assert_eq!(be::<3>(&b.hook, 0), [1, 1, 1]);
    assert_eq!(be::<20>(&b.hook, 3), [0xaa; 20]);
    assert_eq!(be::<20>(&b.hook, 23), [0xbb; 20]);
    assert_eq!(u128::from_be_bytes(be(&b.hook, 43)), 0);
    assert_eq!(u128::from_be_bytes(be(&b.hook, 59)), 7);
    assert_eq!(u64::from_be_bytes(be(&b.hook, 75)), 1_060);
    assert_eq!(u128::from_be_bytes(be(&b.hook, 83)), 9);
}

#[test]
fn nothing_stays_behind() {
    let s = setup();
    s.buy(100 * ONE).unwrap();
    assert_eq!(s.usdc.balance(&s.user), 900 * ONE);
    assert_eq!(s.usdc.balance(&s.gateway.address), 0);
    assert_eq!(s.usdc.allowance(&s.user, &s.cctp.address), 0);
    assert_eq!(s.usdc.allowance(&s.user, &s.gateway.address), 0);
}

/// The whole point of the gateway: one signature covers the approval and the burn. Only the exact calls
/// below are authorised here, nothing is mocked wholesale.
#[test]
fn one_signature_covers_the_whole_order() {
    let s = setup();
    let hook = {
        s.buy(100 * ONE).unwrap();
        s.cctp.last().hook
    };
    let amount = 100 * ONE;
    let recipient = pad(&s.env, &s.gateway.remote_account(&s.user));
    let router = pad(&s.env, &BytesN::from_array(&s.env, &[0x11; 20]));
    let auth = MockAuth {
        address: &s.user,
        invoke: &MockAuthInvoke {
            contract: &s.gateway.address,
            fn_name: "buy",
            args: (&s.user, amount, &s.token, &s.pool, 7u128, 1_060u64, 9u128).into_val(&s.env),
            sub_invokes: &[
                MockAuthInvoke {
                    contract: &s.usdc.address,
                    fn_name: "approve",
                    args: (&s.user, &s.cctp.address, amount, 2 * 17_280u32).into_val(&s.env),
                    sub_invokes: &[],
                },
                MockAuthInvoke {
                    contract: &s.cctp.address,
                    fn_name: "deposit_for_burn_with_hook",
                    args: (&s.user, amount, 6u32, &recipient, &s.usdc.address, &router, 0i128, 2000u32, &hook).into_val(&s.env),
                    sub_invokes: &[],
                },
            ],
        },
    };
    // The transaction lands some ledgers after it was signed.
    s.env.ledger().set_sequence_number(500);
    s.gateway.mock_auths(&[auth]).buy(&s.user, &amount, &s.token, &s.pool, &7, &1_060, &9);
    assert_eq!(s.usdc.balance(&s.user), 800 * ONE);
}

#[test]
fn sell_and_recall_move_only_the_smallest_burn() {
    let s = setup();
    s.gateway.sell(&s.user, &s.token, &s.pool, &12_345, &7, &1_060, &9);
    let b = s.cctp.last();
    assert_eq!(b.amount, 10);
    assert_eq!(be::<2>(&b.hook, 0), [1, 2]);
    assert_eq!(u128::from_be_bytes(be(&b.hook, 43)), 12_345);

    s.gateway.recall(&s.user, &9);
    let b = s.cctp.last();
    assert_eq!(b.amount, 10);
    assert_eq!(b.hook.len(), 99);
    assert_eq!(be::<2>(&b.hook, 0), [1, 0]);
    assert_eq!(s.usdc.balance(&s.user), 1_000 * ONE - 20);
}

#[test]
fn unsafe_buys_are_refused() {
    let s = setup();
    let other = BytesN::from_array(&s.env, &[0xcc; 20]);
    assert_eq!(s.buy(500 * ONE + 10), Err(GatewayError::AboveLimit.into()));
    assert_eq!(s.buy(0), Err(GatewayError::BadAmount.into()));
    assert_eq!(s.buy(-10), Err(GatewayError::BadAmount.into()));
    assert_eq!(s.buy(ONE + 1), Err(GatewayError::BadAmount.into())); // Circle would drop the last digit
    assert_eq!(s.buy_with(ONE, &other, &s.pool, 7, 1_060), Err(GatewayError::AssetNotListed.into()));
    assert_eq!(s.buy_with(ONE, &s.token, &other, 7, 1_060), Err(GatewayError::PoolNotListed.into()));
    assert_eq!(s.buy_with(ONE, &s.token, &s.pool, 0, 1_060), Err(GatewayError::MinimumMissing.into()));
    assert_eq!(s.buy_with(ONE, &s.token, &s.pool, 7, 1_000), Err(GatewayError::Expired.into()));
    assert_eq!(s.usdc.balance(&s.user), 1_000 * ONE);
}

#[test]
fn unsafe_sells_are_refused() {
    let s = setup();
    let other = BytesN::from_array(&s.env, &[0xcc; 20]);
    let sell = |pool: &BytesN<20>, amount: u128, min: u128, deadline: u64| {
        s.gateway.try_sell(&s.user, &s.token, pool, &amount, &min, &deadline, &9).err().map(|e| e.unwrap())
    };
    assert_eq!(sell(&other, 1, 7, 1_060), Some(GatewayError::PoolNotListed.into()));
    assert_eq!(sell(&s.pool, 0, 7, 1_060), Some(GatewayError::BadAmount.into()));
    assert_eq!(sell(&s.pool, 1, 0, 1_060), Some(GatewayError::MinimumMissing.into()));
    assert_eq!(sell(&s.pool, 1, 7, 999), Some(GatewayError::Expired.into()));
}

#[test]
fn pausing_and_delisting_never_trap_users() {
    let s = setup();
    s.gateway.pause_buys(&true);
    assert_eq!(s.buy(ONE), Err(GatewayError::BuysPaused.into()));
    s.gateway.sell(&s.user, &s.token, &s.pool, &1, &7, &1_060, &9);
    s.gateway.recall(&s.user, &9);

    s.gateway.pause_buys(&false);
    s.gateway.set_asset(&s.token, &vec![&s.env], &0);
    assert_eq!(s.gateway.asset(&s.token), None);
    assert_eq!(s.buy(ONE), Err(GatewayError::AssetNotListed.into()));
    // Delisted: any pool works, so the user can use whatever market is left.
    s.gateway.sell(&s.user, &s.token, &BytesN::from_array(&s.env, &[0xcc; 20]), &1, &7, &1_060, &9);
}

#[test]
fn every_call_needs_the_right_signature() {
    let s = setup();
    s.env.set_auths(&[]);
    assert!(s.gateway.try_buy(&s.user, &ONE, &s.token, &s.pool, &7, &1_060, &9).is_err());
    assert!(s.gateway.try_sell(&s.user, &s.token, &s.pool, &1, &7, &1_060, &9).is_err());
    assert!(s.gateway.try_recall(&s.user, &9).is_err());
    assert!(s.gateway.try_set_asset(&s.token, &vec![&s.env], &0).is_err());
    assert!(s.gateway.try_pause_buys(&true).is_err());
    assert_eq!(s.usdc.balance(&s.user), 1_000 * ONE);
}

#[test]
fn an_absurd_relay_fee_cannot_be_signed() {
    let s = setup();
    let high = 2_000_001u128;
    let code = Some(GatewayError::RelayFeeTooHigh.into());
    assert_eq!(s.gateway.try_recall(&s.user, &high).err().map(|e| e.unwrap()), code);
    assert_eq!(s.gateway.try_buy(&s.user, &ONE, &s.token, &s.pool, &7, &1_060, &high).err().map(|e| e.unwrap()), code);
    assert_eq!(s.gateway.try_sell(&s.user, &s.token, &s.pool, &1, &7, &1_060, &high).err().map(|e| e.unwrap()), code);
    s.gateway.recall(&s.user, &2_000_000);
}

#[test]
fn selling_and_returning_survive_a_new_circle_fee() {
    let s = setup();
    s.cctp.set_min_fee(&20);
    s.gateway.sell(&s.user, &s.token, &s.pool, &1, &7, &1_060, &9);
    let b = s.cctp.last();
    assert_eq!((b.amount, b.max_fee), (PAID_CARRIER, 20));
    s.gateway.recall(&s.user, &9);
    assert_eq!(s.cctp.last().amount, PAID_CARRIER);
}
