/**
 * A practice season, move by move: the rules the browser plays when there is no chain (and the same moves the
 * onchain game mirrors to HushfarmGame.sol). Dice are pinned with Math.random, timers run on a fake clock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Crop, Defense, PRIZE_CUSDT, useGame } from "../store";
import { useLife } from "../life";
import { useProgress, XP } from "../progress";
import { type FarmId, PLOT_COUNT } from "../world";

const fresh = { game: useGame.getState(), progress: useProgress.getState(), life: useLife.getState() };
const game = () => useGame.getState();
const lastWhisper = () => game().whispers[0].text;
const dice = (roll: number) => vi.spyOn(Math, "random").mockReturnValue(roll);
const setBed = (i: number, patch: object) => useGame.setState((s) => ({ plots: s.plots.map((p, k) => (k === i ? { ...p, ...patch } : p)) }));

/** Click a bed with the current tool and let the animation finish. */
function click(index: number, farm: FarmId = "player") {
  game().performAction({ farm, index });
  vi.runAllTimers();
}
/** Go to bed (a full bin is collected by the cart first) and wake up the next morning. */
function sleep() {
  game().sleep();
  if (game().cutscene === "cart") game().endCutscene();
}

beforeEach(() => {
  vi.useFakeTimers();
  useGame.setState(fresh.game, true);
  useProgress.setState({ ...fresh.progress, goals: [] }, true);
  useLife.setState(fresh.life, true);
  useGame.setState({ started: true, phase: "DAY", tool: "farm", day: 1 });
  dice(0.99); // a quiet night: no thief comes
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a bed through the season", () => {
  it("plants, waters, grows only on watered nights, and harvests into the rucksack", () => {
    game().setSeed(Crop.Carrot);
    click(0);
    expect(game().plots[0]).toMatchObject({ crop: Crop.Carrot, stage: 0, watered: false, pending: false });
    expect(game().seeds[Crop.Carrot]).toBe(5);

    click(0);
    expect(game().plots[0].watered).toBe(true);
    expect(game().water).toBe(7);
    click(0); // a second click the same day changes nothing
    expect(game().water).toBe(7);

    sleep();
    expect(game().plots[0]).toMatchObject({ stage: 1, watered: false });
    sleep(); // a dry night: no growth
    expect(game().plots[0].stage).toBe(1);

    for (let n = 0; n < 2; n++) {
      click(0);
      sleep();
    }
    expect(game().plots[0].stage).toBe(3); // a carrot is ripe after 3 watered nights
    click(0);
    expect(game().bag[Crop.Carrot]).toBe(1);
    expect(game().plots[0].crop).toBe(Crop.Empty);
    expect(useProgress.getState().xp).toBe(XP.harvest);
  });

  it("gives one Golden Seed a season and goes back to carrots after it", () => {
    game().setSeed(Crop.Golden);
    click(0);
    expect(game().plots[0].crop).toBe(Crop.Golden);
    expect(game().seed).toBe(Crop.Carrot);
    game().setSeed(Crop.Golden);
    click(1);
    expect(game().plots[1].crop).toBe(Crop.Empty);
    expect(lastWhisper()).toContain("1 Golden Seed");
    game().buySeed(Crop.Golden); // not for sale
    expect(game().seeds[Crop.Golden]).toBe(0);
  });

  it("can't water from an empty can, or plant without seeds", () => {
    setBed(0, { crop: Crop.Carrot });
    useGame.setState({ water: 0 });
    click(0);
    expect(game().plots[0].watered).toBe(false);
    expect(lastWhisper()).toContain("empty");

    useGame.setState((s) => ({ seeds: { ...s.seeds, [Crop.Pumpkin]: 0 } }));
    game().setSeed(Crop.Pumpkin);
    click(1);
    expect(game().plots[1].crop).toBe(Crop.Empty);
  });

  it("only lets you farm beds you own, and clears a bought parcel's wild beds with the hoe", () => {
    const wild = PLOT_COUNT; // the first West Field bed
    click(wild);
    expect(game().plots[wild].wild).toBe(true);
    useProgress.setState({ parcels: ["west"] });
    click(wild);
    expect(game().plots[wild].wild).toBe(false);
    expect(useProgress.getState().xp).toBe(XP.clear);
  });
});

describe("the General Store", () => {
  it("sells seeds and traps for gold, and nothing on credit", () => {
    game().buySeed(Crop.Pumpkin);
    game().buyTrap(Defense.GuardDog);
    expect(game().gold).toBe(300 - 50 - 80);
    expect(game().seeds[Crop.Pumpkin]).toBe(3);
    expect(game().traps[Defense.GuardDog]).toBe(1);

    useGame.setState({ gold: 10 });
    game().buySeed(Crop.Carrot);
    game().buyTrap(Defense.Decoy);
    expect(game().gold).toBe(10);
    expect(game().seeds[Crop.Carrot]).toBe(6);
  });
});

describe("traps", () => {
  it("hides a trap from your stock, and a second click picks it back up", () => {
    game().setDefense(Defense.Scarecrow);
    click(2);
    expect(game().plots[2].defense).toBe(Defense.Scarecrow);
    expect(game().traps[Defense.Scarecrow]).toBe(0);
    click(2);
    expect(game().plots[2].defense).toBe(Defense.None);
    expect(game().traps[Defense.Scarecrow]).toBe(1);
  });

  it("needs one in stock, and can't be set at night", () => {
    game().setDefense(Defense.GuardDog);
    click(3);
    expect(game().plots[3].defense).toBe(Defense.None);
    expect(lastWhisper()).toContain("No Guard Dog left");

    game().setDefense(Defense.Decoy);
    useGame.setState({ phase: "NIGHT" });
    click(3);
    expect(game().plots[3].defense).toBe(Defense.None);
  });
});

describe("a night raid on a neighbour", () => {
  // the practice draw: < 0.15 a Golden Crop, < 0.4 a guard dog, < 0.8 a pumpkin, else a decoy
  it.each([
    [0.1, "golden"],
    [0.3, "caught"],
    [0.5, "pumpkin"],
    [0.9, "decoy"],
  ])("resolves every outcome the contract can give (roll %s: %s)", (roll, outcome) => {
    useGame.setState({ phase: "NIGHT", tool: "steal" });
    dice(roll);
    click(4, "hilde");
    const g = game();
    expect(g.raidWaiting).toBe(false);
    expect(g.bag[Crop.Golden]).toBe(outcome === "golden" ? 1 : 0);
    expect(g.bag[Crop.Pumpkin]).toBe(outcome === "pumpkin" ? 1 : 0);
    expect(g.gold).toBe(outcome === "caught" ? 240 : 300); // a guard dog costs you $60
  });

  it("allows one dig a night, and none by day", () => {
    useGame.setState({ tool: "steal" });
    click(4, "max");
    expect(game().raidUsed).toBe(false);

    useGame.setState({ phase: "NIGHT" });
    click(4, "max");
    const after = game().bag;
    click(5, "max");
    expect(game().bag).toEqual(after);
    expect(lastWhisper()).toContain("already sneaked");

    sleep();
    expect(game().raidUsed).toBe(false);
  });
});

describe("a thief at your farm overnight", () => {
  it("is scared off by a guard dog (and you earn XP), but takes an unguarded crop", () => {
    dice(0); // a thief comes, and digs your first bed
    setBed(0, { crop: Crop.Pumpkin, defense: Defense.GuardDog });
    sleep();
    expect(game().plots[0].crop).toBe(Crop.Pumpkin);
    expect(useProgress.getState().xp).toBe(XP.scare);
    expect(useProgress.getState().counts.scare).toBe(1);

    setBed(0, { defense: Defense.None });
    sleep();
    expect(game().plots[0].crop).toBe(Crop.Empty);
    expect(game().seasonLog.at(-1)).toContain("stole a **Pumpkin**");
  });
});

describe("the shipping bin", () => {
  it("is sold overnight at that day's prices, milk and eggs included", () => {
    useGame.setState({ bag: { 0: 0, 1: 2, 2: 1, 3: 0 }, milkBag: [180], eggBag: 2 });
    game().shipBag();
    expect(game().bag[Crop.Carrot]).toBe(0);
    expect(game().shipping[Crop.Carrot]).toBe(2);

    game().sleep();
    expect(game().cutscene).toBe("cart"); // the midnight buyer comes for the bin first
    game().endCutscene();
    expect(game().gold).toBe(300 + 2 * 80 + 140 + 180 + 2 * 45);
    expect(game().shipping[Crop.Carrot]).toBe(0);
    expect(useProgress.getState().counts.carrots).toBe(2);
  });

  it("pays 15% more with the Town Merchant", () => {
    useProgress.setState({ upgrades: ["merchant"] });
    useGame.setState({ shipping: { 0: 0, 1: 0, 2: 1, 3: 0 } });
    sleep();
    expect(game().gold).toBe(300 + Math.round(140 * 1.15));
  });

  it("won't take an empty rucksack", () => {
    game().shipBag();
    expect(lastWhisper()).toContain("rucksack is empty");
  });
});

describe("the Harvest Festival", () => {
  it("ends the seventh night, ranks this season's earnings, and starts a new season", () => {
    useGame.setState({ day: 7, gold: 1000, season: 3 });
    useGame.setState((s) => ({ seeds: { ...s.seeds, [Crop.Golden]: 0 } }));
    setBed(5, { crop: Crop.Carrot, stage: 2, defense: Defense.Decoy });
    sleep();
    const fest = game().festival!;
    expect(game().cutscene).toBe("festival");
    expect(fest.winner).toMatchObject({ id: "player", gold: 1000 - 300 }); // only what you earned this season

    game().endCutscene();
    const g = game();
    expect([g.season, g.day, g.phase]).toEqual([4, 1, "MORNING"]);
    expect(g.gold).toBe(1000); // gold carries over
    expect(g.seeds[Crop.Golden]).toBe(1); // the Golden Seed is back
    expect(g.plots[5]).toMatchObject({ crop: Crop.Empty, defense: Defense.None });
    expect(g.cusdt).toBe(PRIZE_CUSDT);
    expect(useProgress.getState()).toMatchObject({ xp: XP.festival[0], seasonStartGold: 1000, ribbons: [{ season: 3, rank: 1 }] });
  });
});

describe("skip to the festival", () => {
  it("sleeps through the rest of the week in one go: the field is tended, the papers folded, the festival opens", () => {
    game().setSeed(Crop.Carrot);
    click(0); // plant on day 1, not watered yet
    game().skipToFestival();
    vi.runAllTimers();
    expect(game().day).toBe(7); // the 7th night ends at the festival, not on an 8th morning
    expect(game().festival).not.toBeNull();
    expect(game().cutscene).toBe("festival");
    expect(game().gazette).toBeNull();
    // watered every morning, the carrot ripened after 3 nights and was harvested on the way
    expect(game().bag[Crop.Carrot]).toBe(1);
    expect(game().plots[0].crop).toBe(Crop.Empty);
    expect(game().whispers.some((w) => /sleep through the rest of the week/.test(w.text))).toBe(true);
  });

  it("does nothing once the festival has opened, or in a cutscene", () => {
    useGame.setState({ day: 8, festival: { season: 1, standings: [], reveals: [], winner: { id: "player", name: "FarmerNeo", gold: 0 } } });
    game().skipToFestival();
    expect(game().day).toBe(8);
    useGame.setState({ day: 3, festival: null, cutscene: "cart" });
    game().skipToFestival();
    expect(game().day).toBe(3);
  });
});
