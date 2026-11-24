/**
 * Farm progression that outlives a season: level and XP, the land you bought,
 * the tractor, your farmhands, season goals, the weekly events (Market Day,
 * the travelling peddler, the sealed land auction) and co-op contracts.
 *
 * Gold (later cGOLD, a confidential ERC-7984 token) pays for everything here.
 * Each system is where an FHE operation will live once the contracts land:
 * FHE.ge on a deed purchase, an encrypted tractor bonus, encrypted farmhand
 * assignments, sealed euint64 bids decided with FHE.gt.
 *
 * Kept apart from `useGame`, whose farm state is wiped every new season.
 */
import { create } from "zustand";
import { sfx } from "./audio";
import { Crop, Defense, useGame } from "./store";
import { FARMS, PARCELS, type Parcel } from "./world";
import { farmChain, onchain } from "@/web3/chain";

/* ------------------------------------------------------------------ levels */

export interface LevelDef { level: number; name: string; xp: number; unlocks: string; fhe: string }
export const LEVELS: LevelDef[] = [
  { level: 1, name: "Homestead", xp: 0, unlocks: "Your 4x4 field, the well and three cows.", fhe: "Every bed is an encrypted euint8." },
  { level: 2, name: "Land Deed", xp: 100, unlocks: "Buy the wild parcels around your farm and clear them with the hoe: 12 new beds each.", fhe: "FHE.ge(balance, price) checks you can afford it without revealing your balance." },
  { level: 3, name: "Tractor", xp: 300, unlocks: "Rent or buy the tractor and plough whole rows of wild land. Straight rows give a harvest bonus.", fhe: "The ploughing bonus is an encrypted euint8 added to your yield." },
  { level: 4, name: "Farmhands", xp: 700, unlocks: "Hire farmhands to water and harvest a field each evening. Sowing stays your secret.", fhe: "Who guards which field is encrypted: thieves can't read it from their routines." },
  { level: 5, name: "Co-op", xp: 1200, unlocks: "Co-op contracts and the sealed-bid land auction every 6th day.", fhe: "Bids are sealed euint64s; FHE.gt picks the winner and only the winner is revealed." },
];
export const MAX_LEVEL = LEVELS.length;
export const levelFor = (xp: number) => [...LEVELS].reverse().find((l) => xp >= l.xp)!.level;
export const levelDef = (level: number) => LEVELS[level - 1];

/** XP for what you do on the farm. */
export const XP = { harvest: 10, milk: 8, scare: 25, clear: 4, goal: 40, contract: 60, festival: [150, 100, 75, 50, 50] } as const;

/* ------------------------------------------------------------- season goals */

export type GoalKind = "carrots" | "pumpkins" | "milk" | "earn" | "plant" | "scare";
export interface Goal {
  kind: GoalKind;
  target: number;
  reward: number;
  done: boolean;
  /** Co-op contract: must be signed, counts from then on, and has a deadline day. */
  contract?: boolean;
  deadline?: number;
  /** The season counter when the goal started counting (contracts: when signed). */
  from?: number;
  signed?: boolean;
}
/** How far along a goal is. */
export const goalProgress = (g: Goal, counts: Record<GoalKind, number>) => Math.min(g.target, Math.max(0, counts[g.kind] - (g.from ?? 0)));
const GOAL_TEXT: Record<GoalKind, (n: number) => string> = {
  carrots: (n) => `Ship ${n} carrots`,
  pumpkins: (n) => `Ship ${n} pumpkins`,
  milk: (n) => `Milk ${n} bottles`,
  earn: (n) => `Earn ${n} gold from the bin`,
  plant: (n) => `Plant ${n} beds`,
  scare: (n) => `Scare off ${n} thieves`,
};
export const goalText = (g: Goal) => GOAL_TEXT[g.kind](g.target);

/** Three goals for the season, a little harder at higher levels. */
function rollGoals(level: number): Goal[] {
  const k = 1 + (level - 1) * 0.35;
  const pool: Goal[] = [
    { kind: "carrots", target: Math.round(8 * k), reward: 150, done: false },
    { kind: "pumpkins", target: Math.round(4 * k), reward: 200, done: false },
    { kind: "milk", target: Math.round(6 * k), reward: 150, done: false },
    { kind: "earn", target: Math.round(800 * k / 50) * 50, reward: 250, done: false },
    { kind: "plant", target: Math.round(14 * k), reward: 120, done: false },
    { kind: "scare", target: Math.min(3, Math.round(1 * k)), reward: 200, done: false },
  ];
  return pool.sort(() => Math.random() - 0.5).slice(0, 3);
}

/** Co-op contracts (Lv5): bigger deliveries against a deadline. */
function rollContracts(): Goal[] {
  return [
    { kind: "pumpkins", target: 10, reward: 700, done: false, contract: true, deadline: 6 },
    { kind: "carrots", target: 18, reward: 600, done: false, contract: true, deadline: 5 },
  ];
}

/* ----------------------------------------------------------- tractor, help */

export const TRACTOR = { rent: 80, buy: 2000 } as const;
export const WAGE = 40;
export const MAX_FARMHANDS = 3;
export const FARMHAND_NAMES = ["Pim", "Rosa", "Jules"];
/** A field a farmhand looks after: the home field or one of your parcels. */
export type Zone = "home" | string;
export interface Farmhand { name: string; zone: Zone }

/** The travelling peddler (day 5): a few useful things for gold. */
export const PEDDLER = [
  { id: "can", name: "Big Watering Can", note: "Holds 12 beds of water instead of 8", price: 450, once: true },
  { id: "seeds", name: "Seed Bundle", note: "6 carrot + 2 pumpkin seeds, cheap", price: 160, once: false },
  { id: "dog", name: "Guard Dog Puppy", note: "A guard dog at half the store price", price: 40, once: false },
] as const;
export type PeddlerItem = (typeof PEDDLER)[number]["id"];

/* ---------------------------------------------------------------- upgrades */

export type UpgradeId = "barn" | "coop" | "kitchen" | "merchant" | "plough2";
export interface Upgrade { id: UpgradeId; name: string; note: string; price: number; level: number; needs?: (s: ProgressState) => string | null }
/** One-off improvements bought with gold in the Farm Office. */
export const UPGRADES: Upgrade[] = [
  { id: "coop", name: "Hen House", note: "Your hens lay 4 eggs every morning. Collect them at the coop and ship them ($45 each).", price: 900, level: 2 },
  { id: "barn", name: "Bigger Barn", note: "Room for 5 cows instead of 3: two more bottles of milk a day.", price: 1800, level: 3 },
  { id: "kitchen", name: "Farmhouse Kitchen", note: "Fill the watering can at your porch tap, and turn milk and eggs into cheese and pies: dairy sells for 30% more.", price: 3000, level: 3 },
  { id: "merchant", name: "Town Merchant", note: "A bigger buyer collects your bin at midnight and pays 15% more for everything.", price: 1200, level: 3 },
  { id: "plough2", name: "Double Plough", note: "The tractor ploughs two rows at a time.", price: 900, level: 4, needs: (s) => (s.tractor === "owned" ? null : "Buy the tractor first") },
];
export const hasUpgrade = (id: UpgradeId) => useProgress.getState().upgrades.includes(id);
/** Your herd: 3 cows, 5 with the bigger barn. */
export const cowCount = (upgrades: string[]) => (upgrades.includes("barn") ? 5 : 3);
export const EGG_PRICE = 45;
export const EGGS_PER_DAY = 4;

/** A festival result kept forever: the ribbon on the village board. */
export interface Ribbon { season: number; rank: number }

/* ------------------------------------------------------------------- state */

export interface Auction { parcel: string | null; bid: number; day: number }
export interface Delta { xp: number; reason: string }

export interface ProgressState {
  xp: number;
  level: number;
  /** A level just reached, shown in the level-up card until dismissed. */
  levelUp: number | null;
  /** XP earned since the morning (shown in the Gazette). */
  xpToday: number;

  parcels: string[];
  tractor: "none" | "owned" | number; // number = the day it's rented for
  driving: boolean;
  farmhands: Farmhand[];
  canSize: number;
  bought: string[];
  upgrades: UpgradeId[];
  ribbons: Ribbon[];

  goals: Goal[];
  contracts: Goal[];
  /** Season counters the goals read from. */
  counts: Record<GoalKind, number>;
  /** Your gold when the season began: the festival ranks this season's earnings. */
  seasonStartGold: number;

  /** Day 4: one crop sells for more. */
  marketDay: { crop: Crop.Carrot | Crop.Pumpkin; mult: number } | null;
  peddler: boolean;
  auction: Auction | null;

  fastSeason: boolean;
  officeOpen: boolean;
  officeTab: OfficeTab;

  addXp: (amount: number, reason: string) => void;
  dismissLevelUp: () => void;
  count: (kind: GoalKind, n?: number) => void;
  buyParcel: (id: string) => void;
  rentTractor: () => void;
  buyTractor: () => void;
  toggleDrive: () => void;
  hire: (zone: Zone) => void;
  assign: (name: string, zone: Zone) => void;
  fire: (name: string) => void;
  buyFromPeddler: (id: PeddlerItem) => void;
  acceptContract: (i: number) => void;
  placeBid: (amount: number) => void;
  setFastSeason: (on: boolean) => void;
  openOffice: (open?: boolean, tab?: OfficeTab) => void;
  buyUpgrade: (id: UpgradeId) => void;
}
export type OfficeTab = "goals" | "land" | "upgrades" | "tractor" | "farmhands" | "coop";

const zeroCounts = (): Record<GoalKind, number> => ({ carrots: 0, pumpkins: 0, milk: 0, earn: 0, plant: 0, scare: 0 });

/** Takes gold for a purchase; FHE.ge(balance, price) in the contract, so a failed check reveals nothing. */
function spend(amount: number, what: string): boolean {
  const g = useGame.getState();
  if (g.gold < amount) {
    sfx("not-enough-money");
    g.whisper(`Not enough gold for ${what}. The balance check ran on your **encrypted** balance: nobody saw it.`, "alert");
    return false;
  }
  useGame.setState({ gold: g.gold - amount });
  sfx("buy");
  return true;
}

export const useProgress = create<ProgressState>((set, get) => ({
  xp: 0,
  level: 1,
  levelUp: null,
  xpToday: 0,
  parcels: [],
  tractor: "none",
  driving: false,
  farmhands: [],
  canSize: 8,
  bought: [],
  upgrades: [],
  ribbons: [],
  goals: rollGoals(1),
  contracts: [],
  counts: zeroCounts(),
  seasonStartGold: 300,
  marketDay: null,
  peddler: false,
  auction: null,
  fastSeason: false,
  officeOpen: false,
  officeTab: "goals",

  addXp: (amount, reason) => {
    if (amount <= 0) return;
    const s = get();
    const xp = s.xp + amount;
    const level = levelFor(xp);
    set({ xp, level, xpToday: s.xpToday + amount, levelUp: level > s.level ? level : s.levelUp });
    if (level > s.level) {
      sfx("jingle-quest-complete", { jitter: 0 });
      useGame.getState().whisper(`**Level ${level} · ${levelDef(level).name}!** ${levelDef(level).unlocks}`, "system");
    } else if (reason) useGame.getState().whisper(`+${amount} XP · ${reason}`, "system");
  },
  dismissLevelUp: () => set({ levelUp: null }),

  count: (kind, n = 1) => {
    const s = get();
    const counts = { ...s.counts, [kind]: s.counts[kind] + n };
    const day = useGame.getState().day;
    const check = (list: Goal[]) =>
      list.map((g) => {
        if (g.done || g.kind !== kind || (g.contract && !g.signed)) return g;
        if (goalProgress(g, counts) < g.target) return g;
        if (g.contract && (g.deadline ?? 99) < day) return g;
        // goal reached: pay out once
        useGame.setState((st) => ({ gold: st.gold + g.reward }));
        sfx("jingle-quest-complete", { jitter: 0 });
        useGame.getState().whisper(`${g.contract ? "Contract" : "Season goal"} done: **${goalText(g)}**! +$${g.reward}`, "system");
        setTimeout(() => get().addXp(g.contract ? XP.contract : XP.goal, ""), 0);
        return { ...g, done: true };
      });
    set({ counts, goals: check(s.goals), contracts: check(s.contracts) });
  },

  buyParcel: (id) => {
    const s = get();
    const p = PARCELS.find((x) => x.id === id);
    if (!p || s.parcels.includes(id)) return;
    if (s.level < 2) return useGame.getState().whisper("Land deeds open at **Level 2**.", "system");
    const chain = onchain() ? farmChain() : null;
    if (chain) {
      // onchain the deed is paid from your encrypted purse: FHE.ge decides, and only you learn the answer
      useGame.getState().whisper(`⛓ Checking your encrypted purse against the **${p.name}** ($${p.price})…`, "system");
      chain
        .buyParcel(PARCELS.indexOf(p))
        .then((owned) => {
          if (!owned) return useGame.getState().whisper(`🔓 Your encrypted purse couldn't cover the **${p.name}** yet. Nothing was taken, and nobody else can tell.`, "alert");
          useProgress.setState((st) => ({ parcels: st.parcels.includes(id) ? st.parcels : [...st.parcels, id] }));
          sfx("buy");
          useGame.getState().whisper(`🔓 You own the **${p.name}**, paid from your encrypted purse. Clear the beds with the hoe.`, "system");
        })
        .catch((e) => useGame.getState().whisper(`⛓ Onchain purchase failed: ${(e as Error).message?.slice(0, 120)}`, "alert"));
      return;
    }
    if (!spend(p.price, `the ${p.name}`)) return;
    set({ parcels: [...s.parcels, id] });
    useGame.getState().whisper(`You own the **${p.name}**! It's wild: clear the beds with the hoe${s.level >= 3 ? " or plough it with the tractor" : ""}.`, "system");
  },

  rentTractor: () => {
    const s = get();
    const day = useGame.getState().day;
    if (s.level < 3 || s.tractor === "owned" || s.tractor === day) return;
    if (!spend(TRACTOR.rent, "a day with the tractor")) return;
    set({ tractor: day });
    useGame.getState().whisper("The tractor is yours for today. Click it (or press **T** next to it) to climb on.", "system");
  },
  buyTractor: () => {
    const s = get();
    if (s.level < 3 || s.tractor === "owned") return;
    if (!spend(TRACTOR.buy, "the tractor")) return;
    set({ tractor: "owned" });
    useGame.getState().whisper("The tractor is **yours**. Press **T** next to it to drive.", "system");
  },
  toggleDrive: () => {
    const s = get();
    const g = useGame.getState();
    if (s.driving) return set({ driving: false });
    if (s.level < 3) return g.whisper("The tractor opens at **Level 3**.", "system");
    if (s.tractor !== "owned" && s.tractor !== g.day) return g.whisper("Rent the tractor first (Farm Office · Tractor).", "system");
    if (g.milking || g.cutscene || g.phase === "NIGHT") return g.whisper("Too dark to plough. Try again in the morning.", "system");
    set({ driving: true });
    sfx("ui-click");
  },

  hire: (zone) => {
    const s = get();
    if (s.level < 4 || s.farmhands.length >= MAX_FARMHANDS) return;
    const name = FARMHAND_NAMES.find((n) => !s.farmhands.some((f) => f.name === n))!;
    set({ farmhands: [...s.farmhands, { name, zone }] });
    sfx("ui-confirm");
    useGame.getState().whisper(`__${name}__ joins your farm for **$${WAGE}** a day. Their field assignment is **encrypted**.`, "system");
  },
  assign: (name, zone) => set((s) => ({ farmhands: s.farmhands.map((f) => (f.name === name ? { ...f, zone } : f)) })),
  fire: (name) => set((s) => ({ farmhands: s.farmhands.filter((f) => f.name !== name) })),

  buyFromPeddler: (id) => {
    const s = get();
    const item = PEDDLER.find((x) => x.id === id)!;
    if (item.once && s.bought.includes(id)) return;
    if (!spend(item.price, item.name)) return;
    set({ bought: [...s.bought, id] });
    if (id === "can") {
      set({ canSize: 12 });
      useGame.setState({ water: 12 });
    }
    if (id === "seeds") useGame.setState((g) => ({ seeds: { ...g.seeds, [Crop.Carrot]: g.seeds[Crop.Carrot] + 6, [Crop.Pumpkin]: g.seeds[Crop.Pumpkin] + 2 } }));
    if (id === "dog") useGame.setState((g) => ({ traps: { ...g.traps, [Defense.GuardDog]: g.traps[Defense.GuardDog] + 1 } }));
    useGame.getState().whisper(`The peddler wraps up your **${item.name}**.`, "system");
  },

  acceptContract: (i) => {
    const s = get();
    if (s.level < 5) return;
    const c = s.contracts[i];
    if (!c || c.done || (c.deadline ?? 99) < useGame.getState().day) return;
    if (c.signed) return;
    // contracts count from the moment you sign them
    set({ contracts: s.contracts.map((x, k) => (k === i ? { ...x, signed: true, from: s.counts[x.kind] } : x)) });
    useGame.getState().whisper(`Contract signed: **${goalText(c)}** by day ${c.deadline}.`, "system");
  },

  placeBid: (amount) => {
    const s = get();
    const g = useGame.getState();
    if (s.level < 5 || !s.auction || s.auction.day !== g.day) return;
    const add = amount - s.auction.bid;
    if (add > 0 && !spend(add, "your bid")) return;
    if (add < 0) useGame.setState({ gold: g.gold - add });
    set({ auction: { ...s.auction, bid: amount } });
    g.whisper(`Sealed bid placed. It's an **encrypted euint64**: the other bidders can't see it, and you can't see theirs.`, "system");
  },

  setFastSeason: (fastSeason) => set({ fastSeason }),
  openOffice: (open, tab) => set((s) => ({ officeOpen: open ?? !s.officeOpen, officeTab: tab ?? s.officeTab })),
  buyUpgrade: (id) => {
    const s = get();
    const u = UPGRADES.find((x) => x.id === id)!;
    if (s.upgrades.includes(id) || s.level < u.level) return;
    const blocked = u.needs?.(s);
    if (blocked) return useGame.getState().whisper(`${u.name}: ${blocked}.`, "system");
    if (!spend(u.price, u.name)) return;
    set({ upgrades: [...s.upgrades, id] });
    if (id === "coop") useGame.setState({ eggsReady: EGGS_PER_DAY });
    useGame.getState().whisper(`**${u.name}** done! ${u.note}`, "system");
  },
}));

/** Minutes of in-game time per real millisecond: 0.4 s a minute, or a 2-minute day in Fast Season. */
export const minuteMs = () => (useProgress.getState().fastSeason ? 111 : 400);

/** Today's price for a crop, Market Day boost included. */
export function cropPrice(crop: Crop, base: { carrot: number; pumpkin: number }): number {
  const m = useProgress.getState().marketDay;
  const p = crop === Crop.Carrot ? base.carrot : crop === Crop.Pumpkin ? base.pumpkin : 600;
  return m && m.crop === crop ? Math.round(p * m.mult) : p;
}

/** The parcel on auction (the cheapest one you don't own yet). */
const auctionLot = (owned: string[]): Parcel | null => PARCELS.find((p) => !owned.includes(p.id)) ?? null;

/**
 * The morning after: wages, the auction result, and what the new day brings
 * (Market Day on day 4, the peddler on day 5, the auction on day 6).
 */
export function progressOvernight(newDay: number): string[] {
  const s = useProgress.getState();
  const g = useGame.getState();
  const lines: string[] = [];

  if (s.farmhands.length) {
    const wages = s.farmhands.length * WAGE;
    useGame.setState({ gold: Math.max(0, g.gold - wages) });
    lines.push(`Paid **$${wages}** in wages to ${s.farmhands.map((f) => `__${f.name}__`).join(", ")}.`);
  }

  // the sealed auction closes overnight: decrypt only the winner
  if (s.auction && s.auction.parcel) {
    const lot = PARCELS.find((p) => p.id === s.auction!.parcel)!;
    const rivals = FARMS.filter((f) => f.id !== "player").map((f) => ({ who: f.owner, bid: Math.round(lot.price * (0.55 + Math.random() * 0.6)) }));
    const best = rivals.sort((a, b) => b.bid - a.bid)[0];
    if (s.auction.bid > 0 && s.auction.bid > best.bid) {
      useProgress.setState({ parcels: [...s.parcels, lot.id] });
      lines.push(`🔓 Land auction: you won the **${lot.name}** for **$${s.auction.bid}**! Only the winning bid was decrypted.`);
    } else {
      if (s.auction.bid > 0) useGame.setState((st) => ({ gold: st.gold + s.auction!.bid }));
      lines.push(`🔓 Land auction: __${best.who}__ won the **${lot.name}**. ${s.auction.bid > 0 ? "Your sealed bid was refunded, unopened." : ""}`.trim());
    }
  }

  const patch: Partial<ProgressState> = { xpToday: 0, auction: null, peddler: false, marketDay: null, driving: false };
  if (typeof s.tractor === "number" && s.tractor < newDay) patch.tractor = "none";
  if (newDay === 4) {
    const crop = Math.random() < 0.5 ? Crop.Carrot : Crop.Pumpkin;
    patch.marketDay = { crop, mult: 1.8 };
    lines.push(`📣 **Market Day!** ${crop === Crop.Carrot ? "Carrots" : "Pumpkins"} sell for **1.8×** today.`);
  }
  if (newDay === 5) {
    patch.peddler = true;
    lines.push("🧳 A **travelling peddler** set up by your gate. Rare tools today only.");
  }
  if (newDay === 6 && s.level >= 5) {
    const lot = auctionLot([...s.parcels, ...(patch.parcels ?? [])]);
    patch.auction = { parcel: lot?.id ?? null, bid: 0, day: newDay };
    if (lot) lines.push(`🔨 **Sealed land auction** for the **${lot.name}** today. Bid in the Farm Office before bed.`);
  }
  if (s.xpToday) lines.unshift(`You earned **${s.xpToday} XP** yesterday.`);
  useProgress.setState(patch);
  return lines;
}

/** A new season: fresh goals (and co-op contracts at Lv5), counters reset; level, land, tractor and farmhands stay. */
export function progressNewSeason(gold: number, ribbon: Ribbon | null) {
  const s = useProgress.getState();
  useProgress.setState({
    ribbons: ribbon ? [...s.ribbons, ribbon] : s.ribbons,
    goals: rollGoals(s.level),
    contracts: s.level >= 5 ? rollContracts() : [],
    counts: zeroCounts(),
    seasonStartGold: gold,
    marketDay: null,
    peddler: false,
    auction: null,
    driving: false,
    tractor: s.tractor === "owned" ? "owned" : "none",
  });
}

/** Level 5 reached mid-season: the co-op hands out its first contracts. */
useProgress.subscribe((s, prev) => {
  if (s.level >= 5 && prev.level < 5 && !s.contracts.length) useProgress.setState({ contracts: rollContracts() });
});
