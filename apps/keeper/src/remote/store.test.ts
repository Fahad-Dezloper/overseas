import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Store } from "./store.js";

describe("order store", () => {
  it("survives a restart, including large numbers, and never queues an order twice", () => {
    const file = join(mkdtempSync(join(tmpdir(), "relay-")), "jobs.json");
    const a = new Store(file);
    expect(a.add("tx1")).toBe(true);
    expect(a.add("tx1")).toBe(false);
    a.data.jobs.tx1!.status = { stage: "returning", execution: { hash: "0x1", account: "0x2", outcome: { kind: "returned", relayFee: 0n }, sentHome: 10n ** 30n } };
    a.save();
    const b = new Store(file);
    expect(b.data.jobs.tx1!.status!.execution!.sentHome).toBe(10n ** 30n);
    expect(b.open()).toHaveLength(1);
  });

  it("skips finished and delayed orders and forgets old finished ones", () => {
    const file = join(mkdtempSync(join(tmpdir(), "relay-")), "jobs.json");
    const s = new Store(file);
    for (const id of ["done", "dropped", "later", "ready"]) s.add(id, 0);
    s.data.jobs.done!.status = { stage: "done" };
    s.data.jobs.dropped!.dropped = "expired";
    s.data.jobs.later!.notBefore = 100;
    expect(s.open(50).map((j) => j.stellarTx)).toEqual(["ready"]);
    s.save(8 * 24 * 3600_000);
    expect(Object.keys(s.data.jobs).sort()).toEqual(["later", "ready"]);
  });
});
