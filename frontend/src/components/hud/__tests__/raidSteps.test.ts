/** The raid panel follows tonight's dig only, step by step, and never shows last night's finished raid. */
import { describe, expect, it } from "vitest";
import type { ChainTx } from "@/web3/chain";
import { raidStep } from "../raidSteps";

const tx = (id: number, label: string, state: ChainTx["state"], hash?: string): ChainTx => ({ id, label, fn: "raid(1, 5)", note: "", state, hash });

describe("the raid panel", () => {
  it("walks through queued, sent, in a block, decrypting and done", () => {
    expect(raidStep([], 3)).toBe(0);
    expect(raidStep([tx(4, "Raid · Oma Hilde B2", "encrypting")], 3)).toBe(0);
    expect(raidStep([tx(4, "Raid · Oma Hilde B2", "sending")], 3)).toBe(1);
    expect(raidStep([tx(4, "Raid · Oma Hilde B2", "sending", "0xabc")], 3)).toBe(2);
    expect(raidStep([tx(4, "Raid · Oma Hilde B2", "confirmed", "0xabc")], 3)).toBe(3);
    expect(raidStep([tx(4, "Raid · Oma Hilde B2", "decrypting", "0xabc")], 3)).toBe(3);
    expect(raidStep([tx(4, "Raid · Oma Hilde B2", "done", "0xabc")], 3)).toBe(4);
  });

  it("stays on queued while tonight's dig waits behind other moves, even after last night's raid finished", () => {
    const txs = [tx(9, "Secret seed · A1", "sending"), tx(5, "Raid · Lena C3", "done", "0xold")];
    expect(raidStep(txs, 8)).toBe(0);
  });

  it("follows a versus raid on a real player too", () => {
    expect(raidStep([tx(12, "Raid · Basil B2", "confirmed", "0xdef"), tx(11, "Night · a thief?", "done")], 10)).toBe(3);
  });
});
