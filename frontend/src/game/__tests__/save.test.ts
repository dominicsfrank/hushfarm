import { beforeEach, describe, expect, it } from "vitest";

// a localStorage for node
const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
});

const { applySave, clearSave, readSave, writeSave } = await import("../save");
const { Crop, useGame } = await import("../store");
const { useProgress } = await import("../progress");
const { useLife } = await import("../life");

describe("saving a farm", () => {
  beforeEach(() => mem.clear());

  it("brings back the season, the field, the levels and the life you bought", () => {
    useGame.setState((s) => ({ season: 3, day: 5, gold: 777, plots: s.plots.map((p, i) => (i === 5 ? { ...p, crop: Crop.Golden, stage: 2, pending: true } : p)) }));
    useProgress.setState({ xp: 320, level: 3, parcels: ["west"], officeOpen: true });
    useLife.setState({ spouse: "anna", ring: true, shopOpen: true });
    writeSave("practice");

    useGame.setState({ season: 1, day: 1, gold: 0 });
    useProgress.setState({ xp: 0, level: 1, parcels: [] });
    useLife.setState({ spouse: null, ring: false });

    applySave(readSave("practice")!);
    const g = useGame.getState();
    expect([g.season, g.day, g.gold]).toEqual([3, 5, 777]);
    expect(g.plots[5]).toMatchObject({ crop: Crop.Golden, stage: 2, pending: false }); // nothing half-planted
    expect(useProgress.getState()).toMatchObject({ xp: 320, level: 3, parcels: ["west"] });
    expect(useLife.getState()).toMatchObject({ spouse: "anna", ring: true });
  });

  it("does not save open windows, and keeps one save per slot", () => {
    useProgress.setState({ officeOpen: true });
    writeSave("onchain:0xabc");
    expect(readSave("onchain:0xabc")!.progress.officeOpen).toBeUndefined();
    expect(readSave("practice")).toBeNull();
    clearSave("onchain:0xabc");
    expect(readSave("onchain:0xabc")).toBeNull();
  });
});
