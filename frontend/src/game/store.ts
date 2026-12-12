/**
 * Client game state (zustand).
 *
 * The flow is a cozy farming day that ends when you go to bed:
 *  - an in-game clock runs from 06:00 to midnight (MORNING, DAY, DUSK, NIGHT);
 *  - by day you plant, water, harvest and ship; seeds and traps come from the
 *    General Store in town; traps can be hidden any time before night;
 *  - at night you may sneak onto one neighbour's farm;
 *  - sleeping ends the day: crops that were watered grow, the shipping bin is
 *    sold, someone may have raided you, and the Hushfarm Gazette reports it;
 *  - after DAYS_PER_SEASON days the Harvest Festival decrypts everything;
 *  - level, land, tractor and farmhands carry over between seasons (./progress.ts).
 *
 * Practice mode plays these rules locally in the `mock*` / `overnight` helpers.
 * Onchain, the home field's secrets (crops, traps, raids, nights, harvests and
 * the festival) also go through HushfarmGame on Sepolia (../web3/chain.ts) and
 * the chain's answers replace the local ones; market prices, extra parcels and
 * farmhands stay in the browser.
 */
import { create } from "zustand";
import { runtime } from "@/three/shared";
import { farmChain, farmerName, NEIGHBOUR_INDEX, onchain, RIVAL_FARM, useChain } from "@/web3/chain";
import { sfx } from "./audio";
import { lifeOvernight, syncCusdt, useLife } from "./life";
import { cropPrice, EGG_PRICE, EGGS_PER_DAY, goalText, hasUpgrade, minuteMs, progressNewSeason, progressOvernight, useProgress, XP } from "./progress";
import { FARMS, type FarmId, HOME_DOOR, HOME_WELL, parcelBeds, parcelOf, PARCELS, PLAYER_BEDS, PLOT_COUNT, plotLabel, plotPosition, SHIPPING_BIN } from "./world";

export type Phase = "MORNING" | "DAY" | "DUSK" | "NIGHT";
export const PHASES: Phase[] = ["MORNING", "DAY", "DUSK", "NIGHT"];

export const PHASE_INFO: Record<Phase, { title: string; hint: string }> = {
  MORNING: { title: "Morning", hint: "Read the Gazette, water your beds, check the market." },
  DAY: { title: "Day", hint: "Plant, water and harvest. Ship crops in the bin by your house." },
  DUSK: { title: "Dusk", hint: "Last light: hide scarecrows, guard dogs and decoys." },
  NIGHT: { title: "Night", hint: "Sneak onto one neighbour's farm... or go home to bed." },
};

/** Real milliseconds per in-game minute: 06:00 -> 24:00 takes about 7 minutes. */
export const MINUTE_MS = 400;
export const WAKE = 6 * 60;
export const DUSK_AT = 18 * 60;
export const NIGHT_AT = 20 * 60;
export const MIDNIGHT = 24 * 60;
export const DAYS_PER_SEASON = 7;
/** The festival champion's prize, paid in cUSDT (a confidential ERC-7984 token: balances stay encrypted). */
export const PRIZE_CUSDT = 1_000;
/** The prize as shown in dialogue and on boards, e.g. "10,000". */
export const PRIZE_LABEL = PRIZE_CUSDT.toLocaleString("en-US");

export const phaseAt = (minute: number): Phase => (minute < 8 * 60 ? "MORNING" : minute < DUSK_AT ? "DAY" : minute < NIGHT_AT ? "DUSK" : "NIGHT");
export const formatClock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(Math.floor(minute % 60)).padStart(2, "0")}`;

export enum Crop { Empty = 0, Carrot = 1, Pumpkin = 2, Golden = 3 }
export enum Defense { None = 0, Scarecrow = 1, GuardDog = 2, Decoy = 3 }

export const CROPS: Record<Exclude<Crop, Crop.Empty>, { name: string; seedCost: number; days: number }> = {
  [Crop.Carrot]: { name: "Carrot", seedCost: 20, days: 3 },
  [Crop.Pumpkin]: { name: "Pumpkin", seedCost: 50, days: 4 },
  [Crop.Golden]: { name: "Golden Crop", seedCost: 0, days: 5 },
};
export const DEFENSES: Record<Exclude<Defense, Defense.None>, { name: string; cost: number }> = {
  [Defense.Scarecrow]: { name: "Scarecrow", cost: 30 },
  [Defense.GuardDog]: { name: "Guard Dog", cost: 80 },
  [Defense.Decoy]: { name: "Decoy", cost: 15 },
};

export interface Plot {
  crop: Crop;
  /** Nights grown so far; ripe when it reaches the crop's `days`. */
  stage: number;
  watered: boolean;
  defense: Defense;
  /** True while the ciphertext is being produced / the tx is in flight. */
  pending: boolean;
  /** Wild ground on a parcel: clear it with the hoe or plough it before planting. */
  wild: boolean;
  /** Ploughing quality (0..2): straight tractor rows give a bigger harvest. */
  bonus: number;
}
export const isRipe = (p: Plot) => p.crop !== Crop.Empty && p.stage >= CROPS[p.crop as Exclude<Crop, Crop.Empty>].days;

/** farm = plant / water / harvest (whatever the bed needs), trap = hide a defense, steal = night raid. */
export type Tool = "farm" | "trap" | "steal";
export type CameraMode = "iso" | "tps" | "fps";
export const CAMERA_MODES: CameraMode[] = ["iso", "tps", "fps"];
export type CutsceneId = "prologue" | "festival" | "wedding" | "cart";

export interface Whisper {
  id: number;
  /** `**text**` is highlighted gold, `__text__` is highlighted as a name. */
  text: string;
  kind: "rumor" | "raid" | "alert" | "system";
}

/** What the farmer just did (drives the tool animation, particles and sound). */
export type ActionKind = "plant" | "water" | "harvest" | "trap" | "steal" | "ship" | "refill" | "milk" | "clear";

/** Milking: hit the green zone this many times to fill the pail; this many misses and the cow walks off. */
export const MILK_SQUEEZES = 5;
export const MILK_MAX_MISSES = 3;
/** Price of a bottle by how cleanly it was milked (misses: 0, 1, 2). */
export const MILK_GRADES = [
  { name: "Golden Milk", price: 180 },
  { name: "Fresh Milk", price: 130 },
  { name: "Milk", price: 90 },
] as const;
/** Cows in the base herd (the bigger barn upgrade makes it 5: see progress.cowCount). */
export const COWS = 3;
export interface Milking { cow: number; squeezes: number; misses: number; at: number }
/** How many beds a full watering can waters. */
export const CAN_SIZE = 8;
export interface LastAction { kind: ActionKind; at: number; pos: [number, number] }

export interface PendingAction {
  farm: FarmId;
  index: number;
}

export interface Gazette {
  season: number;
  day: number;
  lines: string[];
  rumor: string;
}

export interface Standing { id: FarmId; name: string; gold: number }
export interface FestivalResult { season: number; standings: Standing[]; reveals: string[]; winner: Standing }

type Counts = Record<Crop, number>;
const counts = (c = 0, p = 0, g = 0): Counts => ({ [Crop.Empty]: 0, [Crop.Carrot]: c, [Crop.Pumpkin]: p, [Crop.Golden]: g });

export interface GameState {
  /** False while the title screen is up (camera orbits, clock stopped). */
  started: boolean;
  start: () => void;
  season: number;
  day: number;
  /** In-game minutes since midnight (WAKE .. MIDNIGHT). */
  clock: number;
  phase: Phase;
  paused: boolean;
  lastTick: number;

  cameraMode: CameraMode;
  tool: Tool | null;
  seed: Crop;
  defense: Defense;

  gold: number;
  /** Confidential cUSDT balance (only ever shown after a user decryption). */
  cusdt: number;
  seeds: Counts;
  traps: Record<Defense, number>;
  /** Harvested (or stolen) crops in your rucksack. */
  bag: Counts;
  /** Crops dropped in the shipping bin: sold overnight at that day's prices. */
  shipping: Counts;

  /** The player's own board (plaintext only on this client). */
  plots: Plot[];
  /** Which neighbour plots already show a sprout (public, carries no info). */
  neighbourSprouts: Record<FarmId, boolean[]>;
  neighbourGold: Record<FarmId, number>;
  raidUsed: boolean;
  raidTarget: PendingAction | null;
  /** Tonight's dig is still being resolved (onchain: computed on ciphertext, then decrypted for you alone). */
  raidWaiting: boolean;
  /** Everything that gets decrypted at the festival. */
  seasonLog: string[];

  hovered: PendingAction | null;
  lastAction: LastAction | null;
  /** Click on a plot = walk there, then run the tool action on arrival. */
  pendingAction: PendingAction | null;
  /** Bottles of milk in the rucksack / in the shipping bin (each is its sale price). */
  milkBag: number[];
  milkShipped: number[];
  /** Cows already milked today (one bottle per cow per day). */
  milkedToday: number[];
  /** The cow the farmer is walking over to milk. */
  pendingMilk: number | null;
  milking: Milking | null;
  /** Eggs in your rucksack / in the shipping bin, and the ones waiting in the coop. */
  eggBag: number;
  eggShipped: number;
  eggsReady: number;
  collectEggs: () => void;
  goMilk: (cow: number) => void;
  startMilking: (cow: number) => void;
  squeeze: (good: boolean) => void;
  stopMilking: () => void;
  /** Water left in the can (0..CAN_SIZE). */
  water: number;
  /** Walking to the well to fill the can. */
  pendingRefill: boolean;
  goRefill: () => void;
  refillCan: () => void;
  moveTarget: [number, number] | null;
  teleportTo: [number, number] | null;

  prices: { golden: number | null; pumpkin: number; carrot: number };
  whispers: Whisper[];
  gazette: Gazette | null;

  /** Place id pinned on the map: a trail along the roads leads there. */
  pinned: string | null;
  mapOpen: boolean;
  setPin: (id: string | null) => void;
  toggleMap: (open?: boolean) => void;

  cutscene: CutsceneId | null;
  beat: number;
  festival: FestivalResult | null;

  tick: (now: number) => void;
  togglePause: () => void;
  /** Demo helper: jump the clock forward one hour. */
  skipHour: () => void;
  sleep: () => void;
  /** Sleep through the rest of the week to the Harvest Festival: every night is still its own move (onchain, a real
   *  endDay transaction), the home field is tended each morning, and the morning papers are folded into one note. */
  skipToFestival: () => void;
  closeGazette: () => void;
  setCameraMode: (m: CameraMode) => void;
  cycleCamera: () => void;
  setTool: (t: Tool | null) => void;
  setSeed: (c: Crop) => void;
  setDefense: (d: Defense) => void;
  buySeed: (c: Crop) => void;
  buyTrap: (d: Defense) => void;
  shipBag: () => void;
  setHovered: (h: PendingAction | null) => void;
  clickPlot: (farm: FarmId, index: number, position: [number, number]) => void;
  performAction: (a: PendingAction) => void;
  moveTo: (p: [number, number] | null) => void;
  teleport: (p: [number, number]) => void;
  consumeTeleport: () => void;
  whisper: (text: string, kind?: Whisper["kind"]) => void;
  playCutscene: (id: CutsceneId) => void;
  nextBeat: () => void;
  endCutscene: () => void;
}

const emptyPlot = (wild = false, bonus = 0): Plot => ({ crop: Crop.Empty, stage: 0, watered: false, defense: Defense.None, pending: false, wild, bonus });
/** The home field plus every parcel's beds (wild until cleared; only parcels you own are shown). */
const emptyBoard = (): Plot[] => Array.from({ length: PLAYER_BEDS }, (_, i) => emptyPlot(i >= PLOT_COUNT));
/** Beds you can actually use: the home field and the parcels you own. */
export const ownsBed = (index: number) => {
  const parcel = parcelOf(index);
  return !parcel || useProgress.getState().parcels.includes(parcel.id);
};
const randomSprouts = () => Array.from({ length: PLOT_COUNT }, () => Math.random() < 0.7);

const neighbours = FARMS.filter((f) => f.id !== "player");
const OWNER = Object.fromEntries(FARMS.map((f) => [f.id, f.owner])) as Record<FarmId, string>;
const FROM = Object.fromEntries(FARMS.map((f) => [f.id, f.direction.toLowerCase()])) as Record<FarmId, string>;

const RUMORS = [
  "__Oma Hilde__ whispers: \"The **golden seeds** thrive in the cool earth, invisible to many eyes...\"",
  "__Gottlieb__ mutters: \"Someone is hiding a **golden crop** up north...\"",
  "__Lena__ giggles: \"I heard a **guard dog** barking near the eastern fields last night.\"",
  "__Farmer Max__ grumbles: \"Pumpkins are getting **scarce** around here. Prices will climb.\"",
  "__Oma Hilde__ whispers: \"Not every sprout is what it seems. Beware the **decoy plots**.\"",
  "__Lena__ says: \"Everyone's planting **carrots** this week. Bet the price drops.\"",
];

let whisperId = 0;
const mkWhisper = (text: string, kind: Whisper["kind"] = "system"): Whisper => ({ id: ++whisperId, text, kind });

const STARTING = () => ({
  gold: 300,
  seeds: counts(6, 2, 1),
  traps: { [Defense.None]: 0, [Defense.Scarecrow]: 1, [Defense.GuardDog]: 0, [Defense.Decoy]: 2 } as Record<Defense, number>,
  bag: counts(),
  shipping: counts(),
  plots: emptyBoard(),
  neighbourSprouts: Object.fromEntries(FARMS.map((f) => [f.id, randomSprouts()])) as Record<FarmId, boolean[]>,
  neighbourGold: Object.fromEntries(FARMS.map((f) => [f.id, 300])) as Record<FarmId, number>,
  seasonLog: [] as string[],
});

export const useGame = create<GameState>((set, get) => ({
  started: false,
  start: () => {
    set({ started: true, lastTick: Date.now() });
    get().playCutscene("prologue");
  },
  season: 7,
  day: 1,
  clock: WAKE,
  phase: "MORNING",
  paused: false,
  lastTick: 0,

  cameraMode: "iso",
  tool: "farm",
  seed: Crop.Carrot,
  defense: Defense.Scarecrow,

  ...STARTING(),
  cusdt: 0,
  raidUsed: false,
  raidTarget: null,
  raidWaiting: false,

  hovered: null,
  lastAction: null,
  pendingAction: null,
  water: CAN_SIZE,
  pendingRefill: false,
  milkBag: [],
  milkShipped: [],
  milkedToday: [],
  pendingMilk: null,
  milking: null,
  eggBag: 0,
  eggShipped: 0,
  eggsReady: 0,
  collectEggs: () => {
    const s = get();
    if (!s.eggsReady) return s.whisper("No eggs yet. The hens lay again tomorrow morning.", "system");
    sfx("pickup-item");
    set({ eggBag: s.eggBag + s.eggsReady, eggsReady: 0 });
    s.whisper(`Collected **${s.eggsReady} eggs** from the hen house. Ship them in the bin ($${EGG_PRICE} each).`, "system");
  },
  goMilk: (cow) => {
    const s = get();
    if (s.milking) return;
    if (s.phase === "NIGHT") return s.whisper("The cows are asleep. Milk them in the daytime.", "system");
    if (s.milkedToday.includes(cow)) return s.whisper("You already milked this cow today. Come back tomorrow!", "system");
    set({ pendingMilk: cow, pendingAction: null, pendingRefill: false });
  },
  startMilking: (cow) => set({ pendingMilk: null, moveTarget: null, milking: { cow, squeezes: 0, misses: 0, at: Date.now() } }),
  squeeze: (good) => {
    const s = get();
    const m = s.milking;
    if (!m) return;
    const next = { ...m, squeezes: m.squeezes + (good ? 1 : 0), misses: m.misses + (good ? 0 : 1) };
    set({ milking: next, lastAction: { kind: "milk", at: Date.now(), pos: [0, 0] } });
    sfx(good ? "pickup-item" : "ui-error", { volume: good ? 0.7 : 0.6 });
    if (next.squeezes >= MILK_SQUEEZES) {
      const grade = MILK_GRADES[Math.min(next.misses, MILK_GRADES.length - 1)];
      set({ milking: null, milkBag: [...s.milkBag, grade.price], milkedToday: [...s.milkedToday, m.cow] });
      sfx("jingle-quest-complete", { jitter: 0 });
      s.whisper(`You got a bottle of **${grade.name}** ($${grade.price})! Ship it in the bin to sell it. +${XP.milk} XP`, "system");
      useProgress.getState().addXp(XP.milk, "");
      useProgress.getState().count("milk");
    } else if (next.misses >= MILK_MAX_MISSES) {
      set({ milking: null, milkedToday: [...s.milkedToday, m.cow] });
      sfx("jingle-fail", { jitter: 0 });
      s.whisper("The cow got fed up and wandered off. Be gentler tomorrow!", "alert");
    }
  },
  stopMilking: () => set({ milking: null, pendingMilk: null }),
  goRefill: () => {
    // with the kitchen there's a tap at the porch: use whichever is closer
    const p = runtime.player;
    const tap: [number, number] = [HOME_DOOR[0] + 1.2, HOME_DOOR[1] + 1.4];
    const well: [number, number] = [HOME_WELL[0] + 1.6, HOME_WELL[1]];
    const to = hasUpgrade("kitchen") && Math.hypot(p.x - tap[0], p.z - tap[1]) < Math.hypot(p.x - well[0], p.z - well[1]) ? tap : well;
    set({ pendingRefill: true, pendingAction: null, moveTarget: to });
  },
  refillCan: () => {
    const size = useProgress.getState().canSize;
    set({ pendingRefill: false, water: size, lastAction: { kind: "refill", at: Date.now(), pos: HOME_WELL } });
    get().whisper(`Watering can filled at the well. **${size} beds** worth of water.`, "system");
  },
  moveTarget: null,
  teleportTo: null,

  prices: { golden: null, pumpkin: 140, carrot: 80 },
  whispers: [
    mkWhisper(RUMORS[0], "rumor"),
    mkWhisper("Welcome to **Hushfarm**. Your board is encrypted onchain — only you can see what grows here.", "system"),
  ],
  gazette: null,

  pinned: null,
  mapOpen: false,
  setPin: (pinned) => set({ pinned, mapOpen: false }),
  toggleMap: (open) => set((s) => ({ mapOpen: open ?? !s.mapOpen })),

  cutscene: null,
  beat: 0,
  festival: null,

  tick: (now) => {
    const s = get();
    const dt = now - s.lastTick;
    set({ lastTick: now });
    // the clock stands still on the title screen, in cutscenes, while reading the Gazette and when paused
    if (!s.started || s.cutscene || s.gazette || s.paused) return;
    const clock = Math.min(MIDNIGHT, s.clock + dt / minuteMs());
    if (clock >= MIDNIGHT) {
      s.whisper("You collapsed from exhaustion at midnight and woke up at home...", "alert");
      return get().sleep();
    }
    const phase = phaseAt(clock);
    set({ clock, phase });
    if (phase !== s.phase) onPhaseStart(phase);
  },

  togglePause: () => set((s) => ({ paused: !s.paused })),
  skipHour: () => set((s) => ({ clock: Math.min(MIDNIGHT - 1, s.clock + 60) })),

  sleep: () => {
    const s = get();
    if (!s.started || s.cutscene) return;
    useProgress.setState({ driving: false });
    const binned = s.shipping[Crop.Carrot] + s.shipping[Crop.Pumpkin] + s.shipping[Crop.Golden] + s.milkShipped.length + s.eggShipped;
    if (binned) {
      // the midnight buyer collects the bin, then the night passes
      set({ clock: 23 * 60 + 40, phase: "NIGHT" });
      return get().playCutscene("cart");
    }
    overnight();
  },

  skipToFestival: () => {
    const s = get();
    if (!s.started || s.cutscene || s.festival || s.day > DAYS_PER_SEASON) return;
    useProgress.setState({ driving: false });
    const nights = DAYS_PER_SEASON - s.day + 1;
    set({ gazette: null, paused: false, milking: null, pendingMilk: null });
    s.whisper(`⏩ You sleep through the rest of the week: **${nights} night${nights > 1 ? "s" : ""}** pass, thieves try their luck against your hidden traps, then the **Harvest Festival** opens.${onchain() ? " Every night is still a real transaction." : ""}`, "system");
    for (let k = 0; k < nights; k++) {
      tendHomeField();
      overnight();
      if (get().festival) break;
      // the morning paper is folded into one line: who came at night
      const paper = get().gazette;
      const news = paper?.lines.find((l) => /thief|scared off|decoy|Footsteps|quiet night|computed onchain/.test(l));
      // (onchain, the decrypted night report follows each endDay on its own)
      if (news && !onchain()) s.whisper(`Day ${paper!.day}: ${news}`, "system");
      set({ gazette: null });
    }
  },
  closeGazette: () => set({ gazette: null, lastTick: Date.now() }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleCamera: () => set((s) => ({ cameraMode: CAMERA_MODES[(CAMERA_MODES.indexOf(s.cameraMode) + 1) % CAMERA_MODES.length] })),
  setTool: (tool) => set({ tool }),
  setSeed: (seed) => set({ seed, tool: "farm" }),
  setDefense: (defense) => set({ defense, tool: "trap" }),

  buySeed: (c) => {
    const s = get();
    if (c === Crop.Empty || c === Crop.Golden) return;
    const cost = CROPS[c].seedCost;
    if (s.gold < cost) {
      sfx("not-enough-money");
      return s.whisper("Not enough gold for that.", "system");
    }
    sfx("buy");
    set({ gold: s.gold - cost, seeds: { ...s.seeds, [c]: s.seeds[c] + 1 } });
  },
  buyTrap: (d) => {
    const s = get();
    if (d === Defense.None) return;
    const cost = DEFENSES[d].cost;
    if (s.gold < cost) {
      sfx("not-enough-money");
      return s.whisper("Not enough gold for that.", "system");
    }
    sfx("buy");
    set({ gold: s.gold - cost, traps: { ...s.traps, [d]: s.traps[d] + 1 } });
  },
  shipBag: () => {
    const s = get();
    const n = s.bag[Crop.Carrot] + s.bag[Crop.Pumpkin] + s.bag[Crop.Golden] + s.milkBag.length + s.eggBag;
    if (!n) return s.whisper("Your rucksack is empty. Harvest something first!", "system");
    set({
      shipping: counts(s.shipping[Crop.Carrot] + s.bag[Crop.Carrot], s.shipping[Crop.Pumpkin] + s.bag[Crop.Pumpkin], s.shipping[Crop.Golden] + s.bag[Crop.Golden]),
      bag: counts(),
      milkShipped: [...s.milkShipped, ...s.milkBag],
      milkBag: [],
      eggShipped: s.eggShipped + s.eggBag,
      eggBag: 0,
      lastAction: { kind: "ship", at: Date.now(), pos: SHIPPING_BIN },
    });
    sfx("sell-coins");
    s.whisper(`Dropped **${n} crop${n > 1 ? "s" : ""}** in the shipping bin. They sell overnight.`, "system");
  },

  setHovered: (hovered) => set({ hovered }),
  clickPlot: (farm, index, position) => set({ pendingAction: { farm, index }, pendingRefill: false, pendingMilk: null, moveTarget: position }),

  performAction: ({ farm, index }) => {
    const s = get();
    set({ pendingAction: null });
    if (farm === "player" && s.tool === "farm" && s.phase !== "NIGHT") return farmPlot(index);
    if (farm === "player" && s.tool === "trap" && s.phase !== "NIGHT") return mockDefend(index);
    if (farm !== "player" && s.tool === "steal" && s.phase === "NIGHT") return mockRaid(farm, index);
  },

  moveTo: (moveTarget) => set({ moveTarget, pendingAction: null, pendingRefill: false, pendingMilk: null }),
  teleport: (p) => set({ teleportTo: p, moveTarget: null, pendingAction: null }),
  consumeTeleport: () => set({ teleportTo: null }),
  whisper: (text, kind = "system") => set((s) => ({ whispers: [mkWhisper(text, kind), ...s.whispers].slice(0, 30) })),

  playCutscene: (cutscene) => set({ cutscene, beat: 0, moveTarget: null, pendingAction: null }),
  nextBeat: () => set((s) => ({ beat: s.beat + 1 })),
  endCutscene: () => {
    const s = get();
    set({ cutscene: null, beat: 0, lastTick: Date.now() });
    if (s.cutscene === "festival") newSeason();
    if (s.cutscene === "cart") overnight();
    if (s.cutscene === "wedding") {
      set({ teleportTo: [0, -48] }); // the newlyweds walk home together
      useLife.getState().marry();
    }
    if (s.cutscene === "prologue") set({ teleportTo: [0, -44.5] }); // hop off the cart at your gate
    if (s.cutscene === "prologue") s.whisper("Tip: click a bed to **plant**, click again to **water**. Ripe crops go in the **shipping bin** by your house.", "system");
    if (s.cutscene === "prologue") s.whisper(`📋 This season's goals are in the **Farm Office**: ${useProgress.getState().goals.map(goalText).join(" · ")}. Harvests and goals earn **XP** to level up your farm.`, "system");
  },
}));

/* ------------------------------------------------------------------------- */
/* Mock "chain" — replaced by HushfarmGame.sol + Relayer SDK in a later step. */
/* ------------------------------------------------------------------------- */

const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

/** Onchain play: mirror a move to HushfarmGame.sol without making the game wait (only the 16 home beds live onchain). */
function chainMove<T>(label: string, move: (() => Promise<T>) | null, then?: (v: T) => void) {
  if (!move) return;
  move()
    .then((v) => then?.(v))
    .catch((e) => useGame.getState().whisper(`⛓ Onchain ${label} failed: ${(e as Error).message?.slice(0, 120) ?? e}`, "alert"));
}
const homeBed = (index: number) => onchain() && index < PLOT_COUNT;

function updatePlot(index: number, patch: Partial<Plot>) {
  useGame.setState((s) => ({ plots: s.plots.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));
}

/** One click does what the bed needs next: plant -> water -> (grow overnight) -> harvest. */
function farmPlot(index: number) {
  const s = useGame.getState();
  const plot = s.plots[index];
  if (plot.pending || !ownsBed(index)) return;
  const act = (kind: ActionKind) => useGame.setState({ lastAction: { kind, at: Date.now(), pos: plotPosition("player", index) } });
  if (plot.wild) {
    // a parcel bed still under grass and stones: the hoe clears it (the tractor does whole rows)
    act("clear");
    updatePlot(index, { pending: true });
    useProgress.getState().addXp(XP.clear, "");
    return later(1200, () => updatePlot(index, { wild: false, pending: false }));
  }
  if (plot.crop === Crop.Empty) {
    const crop = s.seed;
    if (crop === Crop.Empty || s.seeds[crop] <= 0) {
      return s.whisper(crop === Crop.Golden ? "You only get **1 Golden Seed** per season." : "Out of seeds! Buy more at the **General Store** in town.", "system");
    }
    useGame.setState({ seeds: { ...s.seeds, [crop]: s.seeds[crop] - 1 }, seed: crop === Crop.Golden ? Crop.Carrot : crop });
    act("plant");
    useProgress.getState().count("plant");
    if (homeBed(index)) chainMove("plant", () => farmChain()!.plant(index, crop));
    updatePlot(index, { crop, stage: 0, watered: false, pending: true });
    return later(1100, () => updatePlot(index, { pending: false }));
  }
  if (isRipe(plot)) {
    act("harvest");
    // straight tractor rows (an encrypted euint8 bonus onchain) sometimes give an extra crop
    const extra = plot.bonus > 0 && Math.random() < plot.bonus * 0.25 ? 1 : 0;
    useGame.setState({ bag: { ...s.bag, [plot.crop]: s.bag[plot.crop] + 1 + extra } });
    updatePlot(index, { crop: Crop.Empty, stage: 0, watered: false });
    useProgress.getState().addXp(XP.harvest, "");
    if (homeBed(index)) chainMove("harvest", () => farmChain()!.harvest(index), (v) => useGame.getState().whisper(`🔓 Onchain: **+$${v}** went into your encrypted purse.`, "system"));
    const name = CROPS[plot.crop as Exclude<Crop, Crop.Empty>].name;
    return s.whisper(`Harvested ${extra ? `**2 ${name}s** (straight rows pay off!)` : `a **${name}**`}! Drop it in the shipping bin to sell it. +${XP.harvest} XP`, "system");
  }
  if (!plot.watered) {
    if (s.water <= 0) {
      sfx("ui-error");
      return s.whisper("Your watering can is **empty**. Fill it at the **well** by your house.", "alert");
    }
    act("water");
    useGame.setState({ water: s.water - 1 });
    updatePlot(index, { watered: true });
  } else s.whisper("Already watered today. It will grow overnight.", "system");
}

function mockDefend(index: number) {
  const s = useGame.getState();
  const plot = s.plots[index];
  if (plot.pending || !ownsBed(index)) return;
  if (plot.wild) return s.whisper("Clear this bed first: a trap needs tilled soil.", "system");
  useGame.setState({ lastAction: { kind: "trap", at: Date.now(), pos: plotPosition("player", index) } });
  if (plot.defense !== Defense.None) {
    // pick it back up
    useGame.setState({ traps: { ...s.traps, [plot.defense]: s.traps[plot.defense] + 1 } });
    if (homeBed(index)) chainMove("trap", () => farmChain()!.hideTrap(index, Defense.None));
    return updatePlot(index, { defense: Defense.None });
  }
  if (s.traps[s.defense] <= 0) return s.whisper(`No ${DEFENSES[s.defense as Exclude<Defense, Defense.None>].name} left. The **General Store** sells more.`, "system");
  useGame.setState({ traps: { ...s.traps, [s.defense]: s.traps[s.defense] - 1 } });
  if (homeBed(index)) chainMove("trap", () => farmChain()!.hideTrap(index, s.defense));
  updatePlot(index, { defense: s.defense, pending: true });
  later(900, () => updatePlot(index, { pending: false }));
}

function mockRaid(farm: FarmId, index: number) {
  const s = useGame.getState();
  if (s.raidUsed) return s.whisper("You already sneaked once tonight. Get home before sunrise!", "system");
  // versus: tonight this farm belongs to a real player
  const rival = onchain() && farm === RIVAL_FARM ? useChain.getState().rival : null;
  if (rival && !rival.planted[index]) return s.whisper(`Nothing grows in that bed. __${rival.name}__ only planted the beds with a sprout.`, "system");
  const owner = rival ? rival.name : OWNER[farm];
  useGame.setState({ raidUsed: true, raidWaiting: true, raidTarget: { farm, index }, lastAction: { kind: "steal", at: Date.now(), pos: plotPosition(farm, index) } });
  s.whisper(`You dig into __${owner}__'s bed ${plotLabel(index)} in the dark... A crop? A guard dog? Only you will ever know.`, "raid");
  const chain = onchain() ? farmChain() : null;
  const settle = <T,>(p: Promise<T>) => p.finally(() => useGame.setState({ raidWaiting: false }));
  if (chain && rival)
    chainMove("raid", () => settle(chain.raidPlayer(rival, index)), (code) => raidOutcome(farm, index, code, rival.name, true));
  else if (chain)
    chainMove("raid", () => settle(chain.raid(NEIGHBOUR_INDEX[farm], index)), (code) => raidOutcome(farm, index, code));
  else
    later(2200, () => {
      // practice: the same outcomes as the contract, drawn locally
      const roll = Math.random();
      raidOutcome(farm, index, roll < 0.15 ? Crop.Golden : roll < 0.4 ? RAID_CAUGHT : roll < 0.8 ? Crop.Pumpkin : RAID_DECOY);
    });
}

/** Raid outcome codes, as in HushfarmGame.sol: 1-3 stole that crop, 4 caught by a dog, 5 scared off, 6 a decoy, 0 empty. */
const RAID_CAUGHT = 4, RAID_SCARED = 5, RAID_DECOY = 6;
function raidOutcome(farm: FarmId, index: number, code: number, name?: string, realPlayer = false) {
  useGame.setState({ raidWaiting: false });
  const g = useGame.getState();
  const owner = name ?? OWNER[farm];
  const log = (line: string) => useGame.setState((st) => ({ seasonLog: [...st.seasonLog, line] }));
  if (code >= Crop.Carrot && code <= Crop.Golden) {
    const name = CROPS[code as Exclude<Crop, Crop.Empty>].name;
    g.whisper(`Stole **1 ${name}** from __${owner}__'s plot ${plotLabel(index)}! It's in your rucksack.`, "raid");
    useGame.setState({ bag: { ...g.bag, [code]: g.bag[code as Crop] + 1 } });
    log(`__FarmerNeo__ stole a **${name}** from __${owner}__`);
  } else if (code === RAID_CAUGHT) {
    g.whisper(`Caught! A hidden **Guard Dog** chased you off __${owner}__'s farm. You dropped $60${realPlayer ? `, paid to ${owner}` : ""}.`, "raid");
    useGame.setState({ gold: Math.max(0, g.gold - 60) });
    log(`__FarmerNeo__ was chased off __${owner}__'s farm by a guard dog`);
  } else if (code === RAID_SCARED) {
    g.whisper(`A **scarecrow** on __${owner}__'s plot ${plotLabel(index)} sent you running. Nothing taken.`, "raid");
  } else if (code === RAID_DECOY) {
    g.whisper(`Plot ${plotLabel(index)} on __${owner}__'s farm was a **decoy**. Nothing but dirt.`, "raid");
  } else g.whisper(`Plot ${plotLabel(index)} on __${owner}__'s farm was empty.`, "raid");
}

function onPhaseStart(phase: Phase) {
  const s = useGame.getState();
  if (phase === "DAY") s.whisper("The market is open. Seeds and traps at the **General Store**.", "system");
  if (phase === "DUSK") s.whisper("The sun is setting. Last chance to hide **traps** before dark.", "alert");
  if (phase === "NIGHT") {
    useGame.setState({ raidTarget: null, raidUsed: false, raidWaiting: false, tool: "steal" });
    if (versus()) refreshRivals();
    s.whisper(`Night falls. ${neighbours.length} neighbours are asleep... or are they?`, "system");
  }
}

const versus = () => onchain() && useChain.getState().play === "versus";

/** Versus: who is growing a season right now, to raid tonight (the farm you picked keeps its latest sprouts). */
export function refreshRivals() {
  const chain = farmChain();
  if (!chain) return;
  chain
    .rivals()
    .then((rivals) => {
      const picked = useChain.getState().rival;
      useChain.setState({ rivals, rival: picked ? rivals.find((r) => r.address === picked.address) ?? null : null });
    })
    .catch(() => undefined);
}

/** Versus: rivals who raided your farm, told the morning after (or when you come back). */
export function reportVisitors() {
  const chain = farmChain();
  if (!chain || !versus()) return;
  chain
    .newVisits()
    .then((visits) => {
      for (const v of visits) {
        const who = `__${farmerName(v.raider)}__ (${v.raider.slice(0, 6)})`;
        const where = `your ${plotLabel(v.bed)}`;
        const g = useGame.getState();
        if (v.outcome === RAID_CAUGHT) g.whisper(`🔓 ${who} dug up ${where}: your **guard dog** caught them. +$60 into your purse!`, "system");
        else if (v.outcome === RAID_SCARED) g.whisper(`🔓 ${who} dug up ${where}: your **scarecrow** sent them running.`, "system");
        else if (v.outcome === RAID_DECOY) g.whisper(`🔓 ${who} dug up ${where}: they found your **decoy**. Ha!`, "system");
        else if (v.outcome >= Crop.Carrot && v.outcome <= Crop.Golden) {
          useGame.setState((st) => ({ plots: st.plots.map((p, i) => (i === v.bed ? emptyPlot(false, p.bonus) : p)) }));
          g.whisper(`🔓 ${who} stole your **${CROPS[v.outcome as Exclude<Crop, Crop.Empty>].name}** from ${where}. It had no trap.`, "alert");
        } else g.whisper(`🔓 ${who} dug up ${where}, but found nothing.`, "system");
      }
    })
    .catch(() => undefined);
}

/** The onchain night report (practice mode rolls its thief in overnight()). */
function nightReport({ bed, report }: { bed: number; report: number }) {
  const g = useGame.getState();
  if (bed === 255) return g.whisper("🔓 Night report: nobody came near your fields.", "system");
  const where = `plot ${plotLabel(bed)}`;
  if (report === 1) {
    useProgress.getState().count("scare");
    useProgress.getState().addXp(XP.scare, "");
    return g.whisper(`🔓 Night report: your hidden trap scared off a thief at ${where}! +${XP.scare} XP`, "system");
  }
  if (report === 2) return g.whisper(`🔓 Night report: a thief dug up your **decoy** at ${where}. Ha!`, "system");
  if (report >= 10) {
    const name = CROPS[(report - 10) as Exclude<Crop, Crop.Empty>]?.name ?? "crop";
    useGame.setState((st) => ({ plots: st.plots.map((p, i) => (i === bed ? emptyPlot(false, p.bonus) : p)) }));
    return g.whisper(`🔓 Night report: a thief took your **${name}** from ${where}.`, "alert");
  }
  g.whisper(`🔓 Night report: footsteps crossed ${where}. Nothing was taken.`, "system");
}

/** Going to bed: growth, sales, a neighbour's raid, new prices, then the Gazette (or the festival). */
/** While you sleep through the week: ripe beds are harvested (onchain, a real harvest) and the rest are watered. */
function tendHomeField() {
  const s = useGame.getState();
  s.plots.forEach((p, i) => {
    if (ownsBed(i) && !p.wild && !p.pending && isRipe(p)) farmPlot(i);
  });
  useGame.setState((st) => ({ plots: st.plots.map((p, i) => (ownsBed(i) && p.crop !== Crop.Empty && !p.wild ? { ...p, watered: true } : p)) }));
}

function overnight() {
  const s = useGame.getState();
  const lines: string[] = [];
  const price = { [Crop.Carrot]: cropPrice(Crop.Carrot, s.prices), [Crop.Pumpkin]: cropPrice(Crop.Pumpkin, s.prices), [Crop.Golden]: 600 } as Record<Crop, number>;

  // the shipping bin is emptied at dawn
  // the kitchen turns milk and eggs into cheese and pies (+30%); the town merchant pays 15% more for everything
  const dairy = (s.milkShipped.reduce((a, b) => a + b, 0) + s.eggShipped * EGG_PRICE) * (hasUpgrade("kitchen") ? 1.3 : 1);
  const crops = s.shipping[Crop.Carrot] * price[Crop.Carrot] + s.shipping[Crop.Pumpkin] * price[Crop.Pumpkin] + s.shipping[Crop.Golden] * price[Crop.Golden];
  const sold = Math.round((crops + dairy) * (hasUpgrade("merchant") ? 1.15 : 1));
  if (sold) lines.push(`The ${hasUpgrade("merchant") ? "town merchant" : "midnight buyer"} paid **$${sold}** for your shipping bin${hasUpgrade("kitchen") && dairy ? " (cheese and pies included)" : ""}.`);
  const prog = useProgress.getState();
  if (s.shipping[Crop.Carrot]) prog.count("carrots", s.shipping[Crop.Carrot]);
  if (s.shipping[Crop.Pumpkin]) prog.count("pumpkins", s.shipping[Crop.Pumpkin]);
  if (sold) prog.count("earn", sold);

  // your spouse waters a few dry beds; letters from home arrive
  const life = lifeOvernight(s.plots, s.day + 1);
  // farmhands water every planted bed of their (encrypted) field before bed
  const hands = prog.farmhands;
  const zoneBeds = (zone: string) => (zone === "home" ? Array.from({ length: PLOT_COUNT }, (_, i) => i) : prog.parcels.includes(zone) ? parcelBeds(PARCELS.find((p) => p.id === zone)!) : []);
  for (const h of hands) {
    let n = 0;
    const beds = new Set(zoneBeds(h.zone));
    life.plots = life.plots.map((p, i) => (beds.has(i) && p.crop !== Crop.Empty && !p.watered && !p.wild ? (n++, { ...p, watered: true }) : p));
    if (n) lines.push(`__${h.name}__ watered **${n} bed${n > 1 ? "s" : ""}** in ${h.zone === "home" ? "the home field" : PARCELS.find((p) => p.id === h.zone)!.name}.`);
  }

  // watered beds grow one stage
  let grew = 0, dry = 0;
  let plots = life.plots.map((p) => {
    if (p.crop === Crop.Empty) return p;
    if (!p.watered) {
      dry++;
      return p;
    }
    grew++;
    return { ...p, stage: p.stage + 1, watered: false };
  });
  lines.push(...life.lines);
  if (grew) lines.push(`${grew} watered bed${grew > 1 ? "s" : ""} grew overnight.`);
  if (dry) lines.push(`${dry} bed${dry > 1 ? "s were" : " was"} too dry to grow — remember to water!`);

  // a neighbour may have come sneaking (resolved under FHE: you only learn the outcome)
  const log: string[] = [];
  if (onchain()) {
    lines.push("🔒 A thief's luck against your hidden traps is being computed onchain. The report arrives in a moment.");
  } else if (Math.random() < 0.55) {
    const thief = neighbours[Math.floor(Math.random() * neighbours.length)];
    const usable = plots.map((_, k) => k).filter((k) => ownsBed(k) && !plots[k].wild);
    const i = usable[Math.floor(Math.random() * usable.length)];
    const target = plots[i];
    if (target.defense === Defense.GuardDog || target.defense === Defense.Scarecrow) {
      lines.push(`Your **${DEFENSES[target.defense].name}** scared off a thief at plot ${plotLabel(i)}! Muddy boot prints lead **${FROM[thief.id]}**... +${XP.scare} XP`);
      prog.count("scare");
      prog.addXp(XP.scare, "");
      log.push(`__${thief.owner}__ tried to raid __FarmerNeo__ and was scared off`);
    } else if (target.defense === Defense.Decoy) {
      lines.push(`Someone dug up your **decoy** at plot ${plotLabel(i)}. Ha! Nothing there.`);
      log.push(`__${thief.owner}__ fell for one of __FarmerNeo__'s decoys`);
    } else if (target.crop !== Crop.Empty) {
      const name = CROPS[target.crop as Exclude<Crop, Crop.Empty>].name;
      lines.push(`A thief took your **${name}** from plot ${plotLabel(i)}! A torn sleeve was found... it smelled of the **${FROM[thief.id]}** fields.`);
      log.push(`__${thief.owner}__ stole a **${name}** from __FarmerNeo__`);
      plots = plots.map((p, k) => (k === i ? emptyPlot(false, p.bonus) : p));
    } else {
      lines.push("Footsteps crossed your empty beds last night. Nothing was taken.");
    }
  } else lines.push("A quiet night. Nobody came near your fields.");

  // neighbours farm too (their totals stay encrypted until the festival)
  const neighbourGold = { ...s.neighbourGold };
  for (const n of neighbours) neighbourGold[n.id] += 60 + Math.round(Math.random() * 180);

  // the week's supply moves the prices (simulated in the browser, in both modes)
  const jitter = (v: number) => Math.max(30, Math.round(v * (0.85 + Math.random() * 0.35)));
  const prices = { golden: null, pumpkin: jitter(s.prices.pumpkin), carrot: jitter(s.prices.carrot) };
  lines.push(`Market this week: Carrot **$${prices.carrot}**, Pumpkin **$${prices.pumpkin}**.`);

  // farmhands bring in whatever ripened in their field: it goes in the bin for tomorrow night
  const shipping = counts();
  for (const h of hands) {
    const beds = new Set(zoneBeds(h.zone));
    let n = 0;
    plots = plots.map((p, i) => {
      if (!beds.has(i) || !isRipe(p)) return p;
      shipping[p.crop] += 1;
      n++;
      return { ...p, crop: Crop.Empty, stage: 0, watered: false };
    });
    if (n) lines.push(`__${h.name}__ harvested **${n} crop${n > 1 ? "s" : ""}** into the shipping bin.`);
  }

  const day = s.day + 1;
  lines.push(...progressOvernight(day));
  const chain = onchain() ? farmChain() : null;
  if (chain) {
    chainMove("night", () => chain.endDay(), (r) => {
      nightReport(r);
      reportVisitors();
    });
    if (day > DAYS_PER_SEASON)
      chainMove("festival", () => chain.festival(), (r) =>
        useGame.getState().whisper(`🔓 Festival verified onchain: you earned **$${r.earnings}** this season${r.golden ? " and grew the **Golden Crop**" : ""}. The KMS signatures checked out.`, "system"),
      );
  }
  useGame.setState({
    gold: useGame.getState().gold + sold, // wages may have been paid in the meantime
    shipping,
    plots,
    neighbourGold,
    prices,
    seasonLog: [...s.seasonLog, ...log],
    raidUsed: false,
    raidTarget: null,
    moveTarget: null,
    pendingAction: null,
    pendingRefill: false,
    milkShipped: [],
    eggShipped: 0,
    eggsReady: hasUpgrade("coop") ? EGGS_PER_DAY : 0,
    milkedToday: [],
    milking: null,
    pendingMilk: null,
    teleportTo: [0, -48], // wake up in front of your house
    tool: "farm",
  });

  if (day > DAYS_PER_SEASON) {
    // the last evening: everyone heads to the square
    useGame.setState({ clock: 19 * 60, phase: "DUSK", festival: festivalResult() });
    useGame.getState().playCutscene("festival");
    return;
  }
  useGame.setState({
    day,
    clock: WAKE,
    phase: "MORNING",
    gazette: { season: s.season, day, lines, rumor: RUMORS[Math.floor(Math.random() * RUMORS.length)] },
  });
}

function festivalResult(): FestivalResult {
  const s = useGame.getState();
  const value = (c: Counts) => c[Crop.Carrot] * s.prices.carrot + c[Crop.Pumpkin] * s.prices.pumpkin + c[Crop.Golden] * 600;
  const standings: Standing[] = [
    {
      id: "player" as FarmId,
      name: "FarmerNeo",
      gold: Math.max(0, s.gold - useProgress.getState().seasonStartGold) + value(s.bag) + value(s.shipping) + [...s.milkBag, ...s.milkShipped].reduce((a, b) => a + b, 0),
    },
    ...neighbours.map((n) => ({ id: n.id, name: n.owner, gold: s.neighbourGold[n.id] - 300 })),
  ].sort((a, b) => b.gold - a.gold);
  const golden = neighbours[Math.floor(Math.random() * neighbours.length)];
  const reveals = [
    ...(s.plots.some((p) => p.crop === Crop.Golden) ? ["__FarmerNeo__ grew a **Golden Crop**"] : []),
    `__${golden.owner}__ hid a **Golden Crop** among ${2 + Math.floor(Math.random() * 3)} decoys`,
    ...s.seasonLog,
  ].slice(0, 7);
  return { season: s.season, standings, reveals, winner: standings[0] };
}

function newSeason() {
  const s = useGame.getState();
  const prog = useProgress.getState();
  // festival XP by rank (this season's earnings, decrypted at the festival)
  const rank = s.festival ? s.festival.standings.findIndex((x) => x.id === "player") : -1;
  if (rank >= 0) prog.addXp(XP.festival[Math.min(rank, XP.festival.length - 1)], `festival rank #${rank + 1}`);
  const fresh = STARTING();
  useGame.setState({
    ...fresh,
    // everything you built up carries over; only the fields are cleared and the Golden Seed comes back
    gold: s.gold,
    seeds: { ...s.seeds, [Crop.Golden]: 1 },
    traps: s.traps,
    bag: s.bag,
    shipping: s.shipping,
    plots: s.plots.map((p) => emptyPlot(p.wild, p.bonus)),
    season: s.season + 1,
    cusdt: s.cusdt + (s.festival?.winner.id === "player" ? PRIZE_CUSDT : 0),
    day: 1,
    clock: WAKE,
    phase: "MORNING",
    festival: null,
    water: prog.canSize,
    gazette: {
      season: s.season + 1,
      day: 1,
      lines: [
        ...(s.festival?.winner.id === "player" ? [`**${PRIZE_LABEL} cUSDT** prize money arrived in your wallet as a confidential transfer.`] : []),
        "A brand-new season! Fields are cleared and the Golden Seed is back in your bag.",
        "Your gold, level, land, tractor and farmhands carry over. The festival ranks only what you earn **this** season.",
      ],
      rumor: RUMORS[0],
    },
  });
  progressNewSeason(s.gold, rank >= 0 ? { season: s.season, rank: rank + 1 } : null);
  if (onchain()) chainMove("new season", () => farmChain()!.startSeason());
  // onchain the prize is real test cUSDT: minted from Zama's test USDT and wrapped into your confidential balance
  if (onchain() && s.festival?.winner.id === "player") syncCusdt("festival prize", () => farmChain()!.claimCusdt(PRIZE_CUSDT, "Festival prize"));
  const goals = useProgress.getState().goals.map(goalText).join(" · ");
  useGame.setState((st) => ({ gazette: st.gazette && { ...st.gazette, lines: [...st.gazette.lines, `📋 New season goals: **${goals}**.`] } }));
}
