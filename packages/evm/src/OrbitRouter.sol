// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IMessageTransmitterV2, ITokenMessengerV2} from "./Interfaces.sol";
import {OrbitAccount} from "./OrbitAccount.sol";
import {StellarAddress} from "./StellarAddress.sol";

/// Executes orders that arrive from Stellar inside Circle CCTP messages.
///
/// The user burns USDC on Stellar with an order attached. Circle attests the burn, including the Stellar
/// address that authorised it. Anyone may deliver the message here; they can change nothing in it and
/// earn at most the relay fee the user signed.
///
/// An order fills as signed or the whole delivery reverts, which also undoes Circle's mint, so the message can
/// simply be delivered again. A purchase that is still unfilled at its deadline sends the USDC back to Stellar.
/// A sale that is unfilled at its deadline is void and the asset stays in the account.
contract OrbitRouter is ReentrancyGuardTransient {
    enum Action {
        Return, // send the account's whole USDC balance to Stellar
        Buy, // spend the USDC that arrived with this message
        Sell // sell `amount` of `token`, send the USDC to Stellar
    }

    struct Order {
        Action action;
        bool ownerIsContract; // the Stellar address is a contract ("C...") instead of an account ("G...")
        address token;
        address pool;
        uint256 amount;
        uint256 minOut;
        uint256 deadline;
        uint256 maxRelayFee;
    }

    error NotFromStellar();
    error NotATokenTransfer();
    error WrongAccount();
    error MalformedMessage();
    error MintFailed();
    error SaleExpired();
    error ZeroAddress();

    event AccountCreated(bytes32 indexed owner, address account);
    event Bought(
        bytes32 indexed owner,
        bytes32 indexed nonce,
        address token,
        uint256 spent,
        uint256 received,
        uint256 relayFee,
        uint256 fee
    );
    event Sold(
        bytes32 indexed owner,
        bytes32 indexed nonce,
        address token,
        uint256 sold,
        uint256 received,
        uint256 relayFee,
        uint256 fee
    );
    /// The purchase was not filled before its deadline.
    event Refunded(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount, uint256 relayFee);
    event Returned(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount, uint256 relayFee);
    /// USDC burned towards Stellar. Follows Sold, Refunded and Returned.
    event SentHome(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount);
    /// The attached data was not an order. The USDC waits in the account for a Return order.
    event OrderUnreadable(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount);

    uint32 private constant STELLAR_DOMAIN = 27;
    uint256 private constant BPS = 10_000;
    /// Platform fee on the USDC side of a filled order. Unfilled orders pay nothing.
    uint256 public constant FEE_BPS = 20;
    /// Most a relayer can ever earn per order, 2 USDC, whatever the order says. A tampered website could
    /// otherwise have a user sign away the whole order as a fee.
    uint256 public constant MAX_RELAY_FEE = 2e6;
    /// What we offer Circle for a fast transfer. It charges its published rate, 1.3 bps when written, and
    /// falls back to a slower free transfer if the offer is too low.
    uint256 private constant HOME_FEE_BPS = 5;

    // CCTP V2 message layout: 148-byte header, then the burn message body.
    uint256 private constant BODY = 148;
    uint256 private constant HOOK = BODY + 228;
    uint256 private constant ORDER_LENGTH = 99;
    uint8 private constant ORDER_VERSION = 1;

    IMessageTransmitterV2 public immutable messageTransmitter;
    address public immutable tokenMessenger;
    IERC20 public immutable usdc;
    address public immutable treasury;
    address public immutable accountImplementation;

    constructor(
        IMessageTransmitterV2 messageTransmitter_,
        ITokenMessengerV2 tokenMessenger_,
        IERC20 usdc_,
        bytes32 stellarForwarder_,
        address treasury_
    ) {
        if (
            address(messageTransmitter_) == address(0) || address(tokenMessenger_) == address(0)
                || address(usdc_) == address(0) || stellarForwarder_ == 0 || treasury_ == address(0)
        ) revert ZeroAddress();
        messageTransmitter = messageTransmitter_;
        tokenMessenger = address(tokenMessenger_);
        usdc = usdc_;
        treasury = treasury_;
        accountImplementation = address(new OrbitAccount(usdc_, tokenMessenger_, stellarForwarder_));
    }

    /// The account of a Stellar address, known before it is deployed. `owner` is its 32-byte key.
    function accountOf(bytes32 owner) public view returns (address) {
        return Clones.predictDeterministicAddress(accountImplementation, owner);
    }

    /// Delivers one attested message and runs its order. `relayFee` is paid to the caller in USDC, capped by
    /// what the user signed.
    function execute(bytes calldata message, bytes calldata attestation, uint256 relayFee) external nonReentrant {
        if (message.length < HOOK) revert MalformedMessage();
        if (uint32(bytes4(message[4:8])) != STELLAR_DOMAIN) revert NotFromStellar();
        // CCTP also carries free-form messages whose body the sender controls. Only the token messenger checks
        // that the body was written by Circle's own contract on Stellar.
        if (address(uint160(uint256(bytes32(message[76:108])))) != tokenMessenger) revert NotATokenTransfer();

        bytes32 nonce = bytes32(message[12:44]);
        bytes32 owner = bytes32(message[BODY + 100:BODY + 132]);
        address account = accountOf(owner);
        if (bytes32(message[BODY + 36:BODY + 68]) != bytes32(uint256(uint160(account)))) revert WrongAccount();

        uint256 before = usdc.balanceOf(account);
        if (!messageTransmitter.receiveMessage(message, attestation)) revert MintFailed();
        uint256 minted = usdc.balanceOf(account) - before;

        if (account.code.length == 0) {
            Clones.cloneDeterministic(accountImplementation, owner);
            emit AccountCreated(owner, account);
        }
        (bool readable, Order memory order) = _decode(message[HOOK:]);
        if (readable) _run(OrbitAccount(account), owner, nonce, minted, order, relayFee);
        else emit OrderUnreadable(owner, nonce, minted);
    }

    function _run(OrbitAccount account, bytes32 owner, bytes32 nonce, uint256 minted, Order memory o, uint256 relayFee)
        private
    {
        if (relayFee > o.maxRelayFee) relayFee = o.maxRelayFee;
        if (relayFee > MAX_RELAY_FEE) relayFee = MAX_RELAY_FEE;
        bool expired = block.timestamp > o.deadline;
        uint256 home;

        if (o.action == Action.Buy && !expired) {
            relayFee = _payRelayer(account, relayFee, minted);
            uint256 fee = _payFee(account, (minted - relayFee) * FEE_BPS / BPS);
            uint256 spent = minted - relayFee - fee;
            uint256 received = account.swap(o.pool, usdc, IERC20(o.token), spent, o.minOut);
            emit Bought(owner, nonce, o.token, spent, received, relayFee, fee);
            return;
        }
        if (o.action == Action.Buy) {
            relayFee = _payRelayer(account, relayFee, minted);
            home = minted - relayFee;
            emit Refunded(owner, nonce, home, relayFee);
        } else if (o.action == Action.Sell) {
            if (expired) revert SaleExpired();
            uint256 received = account.swap(o.pool, IERC20(o.token), usdc, o.amount, o.minOut);
            uint256 fee = _payFee(account, received * FEE_BPS / BPS);
            relayFee = _payRelayer(account, relayFee, received - fee);
            home = received - fee - relayFee + minted;
            emit Sold(owner, nonce, o.token, o.amount, received, relayFee, fee);
        } else {
            uint256 balance = usdc.balanceOf(address(account));
            relayFee = _payRelayer(account, relayFee, balance);
            home = balance - relayFee;
            emit Returned(owner, nonce, home, relayFee);
        }
        _sendHome(account, owner, o.ownerIsContract, home);
        emit SentHome(owner, nonce, home);
    }

    /// Never more than half of the money at hand, so there is always something left to deliver or return.
    function _payRelayer(OrbitAccount account, uint256 fee, uint256 available) private returns (uint256) {
        if (fee > available / 2) fee = available / 2;
        if (fee > 0) account.pay(msg.sender, fee);
        return fee;
    }

    /// A blocked treasury must not block users, so a failed fee payment is skipped.
    function _payFee(OrbitAccount account, uint256 fee) private returns (uint256) {
        if (fee == 0) return 0;
        try account.pay(treasury, fee) {
            return fee;
        } catch {
            return 0;
        }
    }

    function _sendHome(OrbitAccount account, bytes32 owner, bool ownerIsContract, uint256 amount) private {
        bytes memory recipient =
            StellarAddress.encode(ownerIsContract ? StellarAddress.CONTRACT : StellarAddress.ACCOUNT, owner);
        // Circle's forwarder hook: 24 zero bytes, version 0, recipient length, recipient as text.
        bytes memory hook = abi.encodePacked(bytes24(0), uint32(0), uint32(recipient.length), recipient);
        account.sendHome(amount, _homeFee(amount), hook);
    }

    /// Circle requires the offer to be below the amount, and can set a minimum on newer versions of its
    /// contract. Older versions do not have that function.
    function _homeFee(uint256 amount) private view returns (uint256 fee) {
        fee = (amount * HOME_FEE_BPS + BPS - 1) / BPS;
        try ITokenMessengerV2(tokenMessenger).getMinFeeAmount(amount) returns (uint256 minimum) {
            if (minimum > fee) fee = minimum;
        } catch {}
        if (fee >= amount) fee = amount - 1;
    }

    /// Order layout, packed big endian: version 1, action 1, ownerIsContract 1, token 20, pool 20, amount 16,
    /// minOut 16, deadline 8, maxRelayFee 16.
    function _decode(bytes calldata h) private pure returns (bool readable, Order memory o) {
        if (h.length != ORDER_LENGTH || uint8(h[0]) != ORDER_VERSION || uint8(h[1]) > uint8(type(Action).max)) {
            return (false, o);
        }
        readable = true;
        o.action = Action(uint8(h[1]));
        o.ownerIsContract = h[2] != 0;
        o.token = address(bytes20(h[3:23]));
        o.pool = address(bytes20(h[23:43]));
        o.amount = uint128(bytes16(h[43:59]));
        o.minOut = uint128(bytes16(h[59:75]));
        o.deadline = uint64(bytes8(h[75:83]));
        o.maxRelayFee = uint128(bytes16(h[83:99]));
    }
}
