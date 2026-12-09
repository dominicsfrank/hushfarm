/**
 * Life in the valley, paid in cUSDT (practice keeps a local balance): the faucet, the shop, the wedding, money sent
 * home and what happens overnight.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Crop, Defense, type Plot, useGame } from "../store";
import { FAUCET, lifeOvernight, OUTFITS, RING_PRICE, useLife } from "../life";

const fresh = { game: useGame.getState(), life: useLife.getState() };
const game = () => useGame.getState();
const life = () => useLife.getState();
const bed = (crop: Crop, watered = false): Plot => ({ crop, stage: 1, watered, defense: Defense.None, pending: false, wild: false, bonus: 0 });

beforeEach(() => {
  useGame.setState(fresh.game, true);
  useLife.setState(fresh.life, true);
  useGame.setState({ started: true, season: 1, day: 1, cusdt: 0 });
});
afterEach(() => vi.restoreAllMocks());

describe("the cUSDT faucet", () => {
  it("pays once a day", () => {
    life().claimFaucet();
    life().claimFaucet();
    expect(game().cusdt).toBe(FAUCET);
    useGame.setState({ day: 2 });
    life().claimFaucet();
    expect(game().cusdt).toBe(2 * FAUCET);
  });
});

describe("the cUSDT shop", () => {
  const rancher = OUTFITS.find((o) => o.id === "rancher")!;

  it("sells an outfit once; changing back and forth is free", () => {
    life().buyOutfit("rancher");
    expect(life().outfit).toBe("farmer"); // no cUSDT yet

    useGame.setState({ cusdt: 100 });
    life().buyOutfit("rancher");
    life().buyOutfit("farmer");
    life().buyOutfit("rancher");
    expect(life().outfit).toBe("rancher");
    expect(game().cusdt).toBe(100 - rancher.price);
  });

  it("needs a ring before a proposal, and the yes starts the wedding", () => {
    life().propose("anna");
    expect(life().spouse).toBeNull();

    useGame.setState({ cusdt: 300 });
    life().buyRing();
    life().buyRing();
    expect(game().cusdt).toBe(300 - RING_PRICE);
    life().propose("anna");
    expect(life().spouse).toBe("anna");
    expect(game().cutscene).toBe("wedding");
  });
});

describe("overnight", () => {
  it("your spouse waters up to four dry beds", () => {
    useLife.setState({ spouse: "theo" });
    const plots = [...Array.from({ length: 6 }, () => bed(Crop.Carrot)), bed(Crop.Empty), bed(Crop.Pumpkin, true)];
    const out = lifeOvernight(plots, 2).plots;
    expect(out.filter((p) => p.crop !== Crop.Empty && p.watered)).toHaveLength(5); // 4 by the spouse + 1 already watered
    expect(out[6].watered).toBe(false); // an empty bed is left alone
  });

  it("your parents thank you, and send a gift when you covered what they asked for", () => {
    useGame.setState({ cusdt: 100 });
    const asked = life().need!;
    life().sendHome(asked.amount - 1);
    lifeOvernight([], 2);
    expect(life().need).toBe(asked); // still waiting
    expect(life().letters[0].text).toContain("Every little bit helps");
    const seeds = game().seeds[Crop.Carrot];

    life().sendHome(asked.amount);
    expect(game().cusdt).toBe(100 - 2 * asked.amount + 1);
    lifeOvernight([], 3);
    expect(life().need).toBeNull();
    expect(game().seeds[Crop.Carrot]).toBe(seeds + 5); // "5 carrot seeds wrapped in newspaper"
    expect(life().sentTotal).toBe(2 * asked.amount - 1);
  });
});
