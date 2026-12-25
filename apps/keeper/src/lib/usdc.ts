/** Circle's test USDC, bought with free test XLM on Stellar's testnet exchange. */
import { FEE_BID, NETWORKS, REMOTE } from "@overseas/sdk";
import { Asset, Horizon, type Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const net = REMOTE.testnet.stellar;
const usdc = new Asset(...(net.usdcAsset.split(":") as [string, string]));
const horizon = new Horizon.Server(NETWORKS.testnet.horizonUrl);

export async function buyUsdc(payer: Keypair, destination: string, amount: number): Promise<{ hash: string; xlm: number }> {
  const destAmount = amount.toFixed(7);
  const { records } = await horizon.strictReceivePaths([Asset.native()], usdc, destAmount).call();
  const route = records.sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
  if (!route) throw new Error("No test USDC for sale right now");
  const tx = new TransactionBuilder(await horizon.loadAccount(payer.publicKey()), { fee: FEE_BID, networkPassphrase: net.passphrase })
    .addOperation(Operation.changeTrust({ asset: usdc }))
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: (Number(route.source_amount) * 1.02).toFixed(7),
        destination,
        destAsset: usdc,
        destAmount,
        path: route.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))),
      }),
    )
    .setTimeout(60)
    .build();
  tx.sign(payer);
  return { hash: (await horizon.submitTransaction(tx)).hash, xlm: Number(route.source_amount) };
}
