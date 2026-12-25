import { REMOTE } from "@overseas/sdk";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assetOf, assetsOf, matchStellar, routesOf, searchAssets, USDC } from "./assets";

const EURC = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";

describe("asset list", () => {
  it("uses the tokens, decimals and limits of the Base route", () => {
    for (const n of ["mainnet", "testnet"] as const) {
      const listed = assetsOf(n).filter((a) => a.base);
      expect(listed.map((a) => a.id).sort()).toEqual(REMOTE[n].assets.map((t) => t.symbol).sort());
      for (const a of listed) {
        const t = REMOTE[n].assets.find((x) => x.symbol === a.id)!;
        expect([a.base!.address.toLowerCase(), a.base!.decimals], a.id).toEqual([t.token.toLowerCase(), t.decimals]);
        // An asset that also trades on Stellar takes its Base limit from the quote.
        if (a.route === "base") expect(a.limitUsdc, a.id).toBe(t.maxBuy);
      }
    }
  });

  it("uses Circle's USDC on both networks", () => {
    for (const n of ["mainnet", "testnet"] as const) {
      const { code, issuer } = USDC[n].stellar!;
      expect(`${code}:${issuer}`).toBe(REMOTE[n].stellar.usdcAsset);
    }
  });

  it("has a unique id and a bundled logo for every asset", () => {
    for (const n of ["mainnet", "testnet"] as const) {
      const list = assetsOf(n);
      expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
      for (const a of list) {
        expect(existsSync(`public${a.logo}`), a.logo).toBe(true);
        expect(a.route === "base" ? a.base : a.stellar?.issuer, a.id).toBeTruthy();
      }
    }
  });

  it("does not accept a copy of a token from another issuer", () => {
    expect(matchStellar("mainnet", "EURC", EURC)?.id).toBe("EURC");
    expect(matchStellar("mainnet", "EURC", "GAJXGKLU3WR5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWCFAKEFAKEFA")).toBeUndefined();
    expect(matchStellar("testnet", "EURC", EURC)).toBeUndefined();
    expect(matchStellar("mainnet", undefined, undefined)?.id).toBe("XLM");
  });

  it("knows which assets trade on both chains", () => {
    for (const n of ["mainnet", "testnet"] as const) expect(assetsOf(n).filter((a) => routesOf(a).length > 1).map((a) => a.id)).toEqual(["EURC"]);
    expect(routesOf(assetOf("mainnet", "PAXG")!)).toEqual(["base"]);
    expect(routesOf(assetOf("mainnet", "CETES")!)).toEqual(["stellar"]);
  });

  it("searches by ticker, name and category", () => {
    const list = assetsOf("mainnet");
    expect(searchAssets(list, "franc").map((a) => a.id)).toEqual(["ZCHF"]);
    expect(searchAssets(list, "GOLD").map((a) => a.id)).toEqual(["PAXG"]);
    expect(searchAssets(list, "", "bond").map((a) => a.id)).toEqual(["USTRY", "CETES", "TESOURO"]);
    expect(assetOf("mainnet", "tgbp")?.id).toBe("tGBP");
  });
});
