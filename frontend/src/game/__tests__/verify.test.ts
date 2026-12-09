/**
 * The Verify panel's checks must be HushfarmGame.sol's rules, or a ✓ means nothing. The codes are read from the
 * contract source; every crop and trap combination is checked against the festival rules.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NIGHT_DECOY, NIGHT_SCARED, NIGHT_STOLEN, nightMatches, nightReport, RAID_CAUGHT, RAID_DECOY, RAID_SCARED, raidMatches, raidOutcome, sealedRaidMatches, trapChangedAfter } from "../verify";

const sol = readFileSync(join(__dirname, "../../../../contracts/contracts/HushfarmGame.sol"), "utf8");
const constant = (name: string) => Number(sol.match(new RegExp(`constant ${name} = (\\d+);`))![1]);
const [EMPTY, CARROT, PUMPKIN, GOLDEN] = [0, 1, 2, 3];
const [NONE, SCARECROW, DOG, DECOY] = [0, 1, 2, 3];

describe("the Verify panel's rules match HushfarmGame.sol", () => {
  it("uses the contract's outcome and report codes", () => {
    expect([RAID_CAUGHT, RAID_SCARED, RAID_DECOY]).toEqual([constant("RAID_CAUGHT"), constant("RAID_SCARED"), constant("RAID_DECOY")]);
    expect([NIGHT_SCARED, NIGHT_DECOY, NIGHT_STOLEN]).toEqual([constant("NIGHT_SCARED"), constant("NIGHT_DECOY"), constant("NIGHT_STOLEN")]);
  });

  it("resolves every crop and trap of a raid as the contract does", () => {
    for (const crop of [EMPTY, CARROT, PUMPKIN, GOLDEN]) {
      expect(raidOutcome(crop, DOG)).toBe(RAID_CAUGHT);
      expect(raidOutcome(crop, SCARECROW)).toBe(RAID_SCARED);
      expect(raidOutcome(crop, DECOY)).toBe(RAID_DECOY);
      expect(raidOutcome(crop, NONE)).toBe(crop);
    }
  });

  it("flags a raid whose recorded outcome doesn't follow from the sealed bed", () => {
    expect(raidMatches({ crop: GOLDEN, trap: DOG, outcome: RAID_CAUGHT })).toBe(true);
    expect(raidMatches({ crop: PUMPKIN, trap: NONE, outcome: PUMPKIN })).toBe(true);
    // an unguarded pumpkin recorded as a stolen Golden Crop, or as an empty bed, is caught
    expect(raidMatches({ crop: PUMPKIN, trap: NONE, outcome: GOLDEN })).toBe(false);
    expect(raidMatches({ crop: PUMPKIN, trap: NONE, outcome: EMPTY })).toBe(false);
    // a guarded bed recorded as a theft
    expect(raidMatches({ crop: CARROT, trap: SCARECROW, outcome: CARROT })).toBe(false);
  });

  it("checks a raid on a sealed neighbour against the bed as it is after the raid (a theft leaves it empty)", () => {
    // HushfarmGame.raid(): p.crop = FHE.select(stolen, 0, p.crop), and raidReplay returns p.crop
    expect(sol).toMatch(/p\.crop = FHE\.select\(stolen, FHE\.asEuint8\(0\), p\.crop\)/);
    expect(sealedRaidMatches({ cropAfter: EMPTY, trap: NONE, outcome: CARROT })).toBe(true); // a carrot stolen
    expect(sealedRaidMatches({ cropAfter: EMPTY, trap: NONE, outcome: EMPTY })).toBe(true); // nothing there
    expect(sealedRaidMatches({ cropAfter: PUMPKIN, trap: NONE, outcome: PUMPKIN })).toBe(false); // a theft leaves no crop behind
    expect(sealedRaidMatches({ cropAfter: PUMPKIN, trap: NONE, outcome: EMPTY })).toBe(false); // an unguarded crop is always taken
    expect(sealedRaidMatches({ cropAfter: GOLDEN, trap: DOG, outcome: RAID_CAUGHT })).toBe(true); // a trap leaves the crop
    expect(sealedRaidMatches({ cropAfter: GOLDEN, trap: DOG, outcome: GOLDEN })).toBe(false);
  });

  it("reports every night as the contract does", () => {
    for (const crop of [EMPTY, CARROT, PUMPKIN, GOLDEN]) {
      expect(nightReport(crop, SCARECROW)).toBe(NIGHT_SCARED);
      expect(nightReport(crop, DOG)).toBe(NIGHT_SCARED);
      expect(nightReport(crop, DECOY)).toBe(NIGHT_DECOY);
      expect(nightReport(crop, NONE)).toBe(crop ? NIGHT_STOLEN + crop : 0);
    }
  });

  it("checks a night against the trap on that bed", () => {
    expect(nightMatches(DOG, NIGHT_SCARED)).toBe(true);
    expect(nightMatches(DECOY, NIGHT_DECOY)).toBe(true);
    expect(nightMatches(NONE, NIGHT_STOLEN + PUMPKIN)).toBe(true);
    expect(nightMatches(NONE, 0)).toBe(true);
    expect(nightMatches(DOG, NIGHT_STOLEN + CARROT)).toBe(false); // a dog that let the thief through
    expect(nightMatches(NONE, NIGHT_SCARED)).toBe(false); // scared off by a trap that wasn't there
    expect(nightMatches(NONE, NIGHT_STOLEN + 7)).toBe(false); // not a crop
  });

  it("tells which nights' traps were set again before the festival, so they are not checked against the later trap", () => {
    const at = (block: number, logIndex = 0) => ({ block, logIndex });
    const nights = [
      { ...at(10), bed: 255 }, // nobody came
      { ...at(20), bed: 4 }, // a thief at B2...
      { ...at(30), bed: 6 }, // ...and at C2
    ];
    const traps = [
      { ...at(5), bed: 4 }, // set before the night: still the trap that met the thief
      { ...at(25, 1), bed: 6 }, // C2's trap set before its night
      { ...at(40), bed: 4 }, // B2's trap changed after its night
      { ...at(60), bed: 6 }, // after the festival: not counted
    ];
    expect(trapChangedAfter(nights, traps, at(50))).toEqual([false, true, false]);
    // the same block: a trap set later in that block, after the night's event, counts as after
    expect(trapChangedAfter([{ ...at(20, 2), bed: 4 }], [{ ...at(20, 5), bed: 4 }], at(50))).toEqual([true]);
    expect(trapChangedAfter([{ ...at(20, 5), bed: 4 }], [{ ...at(20, 2), bed: 4 }], at(50))).toEqual([false]);
  });
});
