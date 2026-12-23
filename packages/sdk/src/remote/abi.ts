import { parseAbi } from "viem";

export const routerAbi = parseAbi([
  "function execute(bytes message, bytes attestation, uint256 relayFee)",
  "function accountOf(bytes32 owner) view returns (address)",
  "function accountImplementation() view returns (address)",
  "event Bought(bytes32 indexed owner, bytes32 indexed nonce, address token, uint256 spent, uint256 received, uint256 relayFee, uint256 fee)",
  "event Sold(bytes32 indexed owner, bytes32 indexed nonce, address token, uint256 sold, uint256 received, uint256 relayFee, uint256 fee)",
  "event Refunded(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount, uint256 relayFee)",
  "event Returned(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount, uint256 relayFee)",
  "event OrderUnreadable(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount)",
  "event SentHome(bytes32 indexed owner, bytes32 indexed nonce, uint256 amount)",
  "error SaleExpired()",
  "error WrongAccount()",
  "error NotFromStellar()",
  "error NotATokenTransfer()",
  "error MalformedMessage()",
  "error MintFailed()",
]);

export const lensAbi = parseAbi([
  "struct Query { address pool; address tokenIn; address tokenOut; uint256 amountIn; }",
  "function quote(Query[] queries) returns (uint256[] out)",
]);

export const transmitterAbi = parseAbi(["function usedNonces(bytes32 nonce) view returns (uint256)"]);
