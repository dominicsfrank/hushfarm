/**
 * Practice mode plays the season in the browser; onchain, HushfarmGame.sol plays it on ciphertext. These tests
 * keep the two rulebooks in step by reading the numbers straight out of the contract source.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CROPS, Crop, Defense, DUSK_AT, isRipe, NIGHT_AT, phaseAt, WAKE } from "../store";
import { levelFor, LEVELS } from "../progress";
import { PARCELS, plotLabel } from "../world";

const sol = readFileSync(join(__dirname, "../../../../contracts/contracts/HushfarmGame.sol"), "utf8");
// the same source on one line, so formatting never hides a rule from the patterns below
const flat = sol.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/, \)/g, ")");
const constant = (name: string) => Number(sol.match(new RegExp(`constant ${name} = (\\d+);`))![1]);

describe("practice rules match HushfarmGame.sol", () => {
  it("uses the same crop and trap codes", () => {
    expect([Crop.Carrot, Crop.Pumpkin, Crop.Golden]).toEqual([constant("CARROT"), constant("PUMPKIN"), constant("GOLDEN")]);
    expect([Defense.Scarecrow, Defense.GuardDog, Defense.Decoy]).toEqual([constant("SCARECROW"), constant("GUARD_DOG"), constant("DECOY")]);
  });

  it("ripens crops after the same number of nights", () => {
    // harvest(): select(eq(c, CARROT), 3, select(eq(c, PUMPKIN), 4, 5))
    const grow = flat.match(/FHE\.select\(FHE\.eq\(c, CARROT\), FHE\.asEuint8\((\d+)\), FHE\.select\(FHE\.eq\(c, PUMPKIN\), FHE\.asEuint8\((\d+)\), FHE\.asEuint8\((\d+)\)\)/)!;
    expect([CROPS[Crop.Carrot].days, CROPS[Crop.Pumpkin].days, CROPS[Crop.Golden].days]).toEqual(grow.slice(1, 4).map(Number));
  });

  it("sells land at the same three prices", () => {
    const prices = flat.match(/parcel == 0 \? (\d+) : parcel == 1 \? (\d+) : (\d+)/)!;
    expect(PARCELS.map((p) => p.price)).toEqual(prices.slice(1, 4).map(Number));
  });

  it("plays the same seven-day season with three neighbours' worth of fines", () => {
    expect(constant("DAYS")).toBe(7);
    expect(constant("CAUGHT_FINE")).toBe(60);
    expect(constant("START_GOLD")).toBe(300);
  });
});

describe("the season clock", () => {
  it("runs morning, day, dusk and night in order", () => {
    expect(phaseAt(WAKE)).toBe("MORNING");
    expect(phaseAt(8 * 60)).toBe("DAY");
    expect(phaseAt(DUSK_AT)).toBe("DUSK");
    expect(phaseAt(NIGHT_AT)).toBe("NIGHT");
    expect(phaseAt(NIGHT_AT - 1)).toBe("DUSK");
  });
});

describe("the field", () => {
  const plot = (crop: Crop, stage: number) => ({ crop, stage, watered: false, defense: Defense.None, pending: false, wild: false, bonus: 0 });

  it("is ripe only after enough watered nights", () => {
    expect(isRipe(plot(Crop.Carrot, 2))).toBe(false);
    expect(isRipe(plot(Crop.Carrot, 3))).toBe(true);
    expect(isRipe(plot(Crop.Golden, 4))).toBe(false);
    expect(isRipe(plot(Crop.Golden, 5))).toBe(true);
    expect(isRipe(plot(Crop.Empty, 9))).toBe(false);
  });

  it("names beds the way the onchain panel does", () => {
    expect(plotLabel(0)).toBe("A1");
    expect(plotLabel(5)).toBe("B2");
    expect(plotLabel(15)).toBe("D4");
  });
});

describe("levels", () => {
  it("climbs from Homestead to Co-op at the documented thresholds", () => {
    expect(LEVELS.map((l) => l.level)).toEqual([1, 2, 3, 4, 5]);
    expect(levelFor(0)).toBe(1);
    expect(levelFor(99)).toBe(1);
    expect(levelFor(100)).toBe(2);
    expect(levelFor(300)).toBe(3);
    expect(levelFor(1200)).toBe(5);
    expect(levelFor(99999)).toBe(5);
  });
});
