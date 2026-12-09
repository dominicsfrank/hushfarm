/**
 * What outlives a season: XP and levels, goals and co-op contracts, land, the weekly events and the sealed auction.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Crop, ownsBed, useGame } from "../store";
import { cropPrice, type Goal, minuteMs, progressOvernight, useProgress, WAGE, XP } from "../progress";
import { PARCEL_BEDS, PARCELS, PLOT_COUNT } from "../world";

const fresh = { game: useGame.getState(), progress: useProgress.getState() };
const game = () => useGame.getState();
const prog = () => useProgress.getState();
const goal = (g: Partial<Goal>): Goal => ({ kind: "carrots", target: 2, reward: 150, done: false, ...g });

beforeEach(() => {
  vi.useFakeTimers();
  useGame.setState(fresh.game, true);
  useProgress.setState({ ...fresh.progress, goals: [] }, true);
  useGame.setState({ started: true, day: 1 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("XP and levels", () => {
  it("levels up at the threshold and shows the level-up card once", () => {
    prog().addXp(99, "");
    expect(prog()).toMatchObject({ level: 1, levelUp: null });
    prog().addXp(1, "");
    expect(prog()).toMatchObject({ level: 2, levelUp: 2, xpToday: 100 });
    prog().dismissLevelUp();
    prog().addXp(0, "nothing");
    expect(prog()).toMatchObject({ xp: 100, levelUp: null });
  });
});

describe("season goals and co-op contracts", () => {
  it("pays a goal once, when it is reached", () => {
    useProgress.setState({ goals: [goal({})] });
    prog().count("carrots");
    expect(prog().goals[0].done).toBe(false);
    prog().count("carrots");
    prog().count("carrots");
    vi.runAllTimers();
    expect(prog().goals[0].done).toBe(true);
    expect(game().gold).toBe(300 + 150);
    expect(prog().xp).toBe(XP.goal);
  });

  it("counts a contract only from the moment it is signed, and not after its deadline", () => {
    useProgress.setState({ level: 5, contracts: [goal({ kind: "pumpkins", reward: 700, contract: true, deadline: 6 })] });
    prog().count("pumpkins", 5); // before signing: doesn't count
    expect(prog().contracts[0].done).toBe(false);
    prog().acceptContract(0);
    prog().count("pumpkins");
    expect(prog().contracts[0].done).toBe(false);
    prog().count("pumpkins");
    expect(prog().contracts[0].done).toBe(true);
    expect(game().gold).toBe(300 + 700);

    useProgress.setState({ contracts: [goal({ contract: true, deadline: 6 })] });
    useGame.setState({ day: 7 });
    prog().acceptContract(0);
    expect(prog().contracts[0].signed).toBeUndefined();
  });
});

describe("land", () => {
  it("opens at Level 2 and needs the gold", () => {
    useGame.setState({ gold: 5000 });
    prog().buyParcel("west");
    expect(prog().parcels).toEqual([]);

    useProgress.setState({ level: 2 });
    useGame.setState({ gold: PARCELS[0].price - 1 });
    prog().buyParcel("west");
    expect(prog().parcels).toEqual([]);
    expect(game().gold).toBe(PARCELS[0].price - 1);

    useGame.setState({ gold: 2000 });
    prog().buyParcel("west");
    expect(prog().parcels).toEqual(["west"]);
    expect(game().gold).toBe(2000 - PARCELS[0].price);
    expect(ownsBed(PLOT_COUNT)).toBe(true);
    expect(ownsBed(PLOT_COUNT + PARCEL_BEDS)).toBe(false); // the Back Lot isn't yours
  });
});

describe("the morning after", () => {
  it("pays the farmhands and returns a rented tractor", () => {
    useProgress.setState({ farmhands: [{ name: "Pim", zone: "home" }, { name: "Rosa", zone: "home" }], tractor: 2 });
    progressOvernight(3);
    expect(game().gold).toBe(300 - 2 * WAGE);
    expect(prog().tractor).toBe("none");
  });

  it("brings Market Day on day 4 and the peddler on day 5", () => {
    vi.spyOn(Math, "random").mockReturnValue(0); // carrots are in demand
    progressOvernight(4);
    expect(prog().marketDay).toEqual({ crop: Crop.Carrot, mult: 1.8 });
    expect(cropPrice(Crop.Carrot, { carrot: 80, pumpkin: 140 })).toBe(144);
    expect(cropPrice(Crop.Pumpkin, { carrot: 80, pumpkin: 140 })).toBe(140);

    progressOvernight(5);
    expect(prog()).toMatchObject({ marketDay: null, peddler: true });
  });

  it("closes the sealed land auction: the winner gets the deed, a losing bid is refunded", () => {
    vi.spyOn(Math, "random").mockReturnValue(0); // every rival bids 55% of the price
    const lot = PARCELS[0];
    const open = () => {
      useProgress.setState({ level: 5, auction: { parcel: lot.id, bid: 0, day: 6 } });
      useGame.setState({ day: 6, gold: 3000 });
    };

    open();
    prog().placeBid(400);
    prog().placeBid(300); // lowering a bid hands the difference back
    expect(game().gold).toBe(2700);
    progressOvernight(7);
    expect(prog().parcels).toEqual([]);
    expect(game().gold).toBe(3000);

    open();
    prog().placeBid(lot.price);
    progressOvernight(7);
    expect(prog().parcels).toEqual([lot.id]);
    expect(game().gold).toBe(3000 - lot.price);
  });
});

describe("the shops in the Farm Office", () => {
  it("sells the Big Watering Can once, and checks an upgrade's prerequisite", () => {
    useGame.setState({ gold: 5000 });
    prog().buyFromPeddler("can");
    prog().buyFromPeddler("can");
    expect(game().gold).toBe(5000 - 450);
    expect([prog().canSize, game().water]).toEqual([12, 12]);

    useProgress.setState({ level: 4 });
    prog().buyUpgrade("plough2"); // needs the tractor
    expect(prog().upgrades).toEqual([]);
    prog().buyUpgrade("coop");
    expect(prog().upgrades).toEqual(["coop"]);
    expect(game().eggsReady).toBe(4);
  });
});

describe("the clock", () => {
  it("runs a day in about 2 minutes in a Fast season, 7 otherwise", () => {
    expect(minuteMs()).toBe(400);
    prog().setFastSeason(true);
    expect(minuteMs()).toBe(111);

    useGame.setState({ clock: 8 * 60, phase: "DAY", lastTick: 0 });
    game().tick(111 * 60);
    expect(game().clock).toBe(9 * 60);
  });

  it("stops on the title screen and in a cutscene", () => {
    useGame.setState({ clock: 8 * 60, phase: "DAY", lastTick: 0, started: false });
    game().tick(400 * 60);
    useGame.setState({ started: true, cutscene: "prologue" });
    game().tick(800 * 60);
    expect(game().clock).toBe(8 * 60);
  });

  it("sends you to bed at midnight", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    useGame.setState({ clock: 24 * 60 - 1, phase: "NIGHT", lastTick: 0 });
    game().tick(400 * 5);
    expect(game()).toMatchObject({ day: 2, phase: "MORNING" });
  });
});
