/**
 * Client game state (zustand).
 *
 * UI-FIRST MILESTONE: everything that will later come from the FHEVM contract
 * (encrypted boards, raid outcomes, aggregate prices, rumours) is simulated
 * locally in `mock*` helpers so the 3D world and HUD can be built and judged
 * independently. Those helpers are the seam where the Relayer SDK calls go.
 */
import { create } from "zustand";
import { FARMS, type FarmId, PLOT_COUNT, plotLabel } from "./world";

export type Phase = "DAY" | "DUSK" | "NIGHT" | "MORNING";
export const PHASES: Phase[] = ["DAY", "DUSK", "NIGHT", "MORNING"];

export const PHASE_INFO: Record<Phase, { title: string; hint: string }> = {
  DAY: { title: "DAY - Secret Planting", hint: "Walk to your beds and plant encrypted seeds." },
  DUSK: { title: "DUSK - Secret Defenses Phase", hint: "Hide scarecrows, guard dogs and decoys." },
  NIGHT: { title: "NIGHT - Stealth Raid", hint: "Sneak onto a neighbour's farm and pick one plot." },
  MORNING: { title: "MORNING - Market & Rumors", hint: "Prices update from the encrypted aggregate supply." },
};

/** Demo pacing: 4 phases x 20 s x 4 days ~= one 5-minute season. */
export const PHASE_SECONDS = 20;
export const DAYS_PER_SEASON = 4;

export enum Crop { Empty = 0, Carrot = 1, Pumpkin = 2, Golden = 3 }
export enum Defense { None = 0, Scarecrow = 1, GuardDog = 2, Decoy = 3 }

export interface Plot {
  crop: Crop;
  defense: Defense;
  /** True while the ciphertext is being produced / the tx is in flight. */
  pending: boolean;
}

export type Tool = "plant" | "trap" | "steal";
export type CameraMode = "iso" | "tps" | "fps";
export const CAMERA_MODES: CameraMode[] = ["iso", "tps", "fps"];

export interface Whisper {
  id: number;
  /** `**text**` is highlighted gold, `__text__` is highlighted as a name. */
  text: string;
  kind: "rumor" | "raid" | "alert" | "system";
}

export interface PendingAction {
  farm: FarmId;
  index: number;
}

interface GameState {
  /** False while the title screen is up (camera orbits, clock stopped). */
  started: boolean;
  start: () => void;
  season: number;
  day: number;
  phase: Phase;
  phaseEndsAt: number;
  paused: boolean;

  cameraMode: CameraMode;
  tool: Tool | null;
  seed: Crop;
  defense: Defense;

  /** The player's own board (plaintext only on this client). */
  plots: Plot[];
  goldenPlanted: boolean;
  /** Which neighbour plots already show a sprout (public, carries no info). */
  neighbourSprouts: Record<FarmId, boolean[]>;
  raidUsed: boolean;
  raidTarget: PendingAction | null;

  hovered: PendingAction | null;
  /** Timestamp of the last plant / trap / raid (drives the tool swing animation). */
  lastActionAt: number;
  /** Click on a plot = walk there, then run the tool action on arrival. */
  pendingAction: PendingAction | null;
  moveTarget: [number, number] | null;
  teleportTo: [number, number] | null;

  prices: { golden: number | null; pumpkin: number; carrot: number };
  score: number;
  whispers: Whisper[];

  tick: (now: number) => void;
  skipPhase: () => void;
  togglePause: () => void;
  setCameraMode: (m: CameraMode) => void;
  cycleCamera: () => void;
  setTool: (t: Tool | null) => void;
  setSeed: (c: Crop) => void;
  setDefense: (d: Defense) => void;
  setHovered: (h: PendingAction | null) => void;
  clickPlot: (farm: FarmId, index: number, position: [number, number]) => void;
  performAction: (a: PendingAction) => void;
  moveTo: (p: [number, number] | null) => void;
  teleport: (p: [number, number]) => void;
  consumeTeleport: () => void;
  whisper: (text: string, kind?: Whisper["kind"]) => void;
}

const emptyBoard = (): Plot[] =>
  Array.from({ length: PLOT_COUNT }, () => ({ crop: Crop.Empty, defense: Defense.None, pending: false }));

const randomSprouts = () => Array.from({ length: PLOT_COUNT }, () => Math.random() < 0.7);

const neighbours = FARMS.filter((f) => f.id !== "player");

const RUMORS = [
  "__Oma Hilde__ whispers: \"The **golden seeds** thrive in the cool earth, invisible to many eyes...\"",
  "__Gottlieb__ mutters: \"Someone is hiding a **golden crop** up north...\"",
  "__Lena__ giggles: \"I heard a **guard dog** barking near the eastern fields last night.\"",
  "__Farmer Max__ grumbles: \"Pumpkins are getting **scarce** around here. Prices will climb.\"",
  "__Oma Hilde__ whispers: \"Not every sprout is what it seems. Beware the **decoy plots**.\"",
];

let whisperId = 0;
const mkWhisper = (text: string, kind: Whisper["kind"] = "system"): Whisper => ({ id: ++whisperId, text, kind });

export const useGame = create<GameState>((set, get) => ({
  started: false,
  start: () => set({ started: true, phaseEndsAt: Date.now() + PHASE_SECONDS * 1000 }),
  season: 7,
  day: 1,
  phase: "DAY",
  phaseEndsAt: 0, // set on mount (keeps SSR and client markup identical)
  paused: false,

  cameraMode: "iso",
  tool: "plant",
  seed: Crop.Carrot,
  defense: Defense.Scarecrow,

  plots: emptyBoard(),
  goldenPlanted: false,
  neighbourSprouts: Object.fromEntries(FARMS.map((f) => [f.id, randomSprouts()])) as Record<FarmId, boolean[]>,
  raidUsed: false,
  raidTarget: null,

  hovered: null,
  lastActionAt: 0,
  pendingAction: null,
  moveTarget: null,
  teleportTo: null,

  prices: { golden: null, pumpkin: 120, carrot: 80 },
  score: 0,
  whispers: [
    mkWhisper(RUMORS[0], "rumor"),
    mkWhisper("Welcome to **Hushfarm**. Your board is encrypted onchain — only you can see what grows here.", "system"),
  ],

  tick: (now) => {
    const s = get();
    if (!s.started) return;
    if (s.paused) {
      set({ phaseEndsAt: s.phaseEndsAt + 250 });
      return;
    }
    if (now >= s.phaseEndsAt) get().skipPhase();
  },

  skipPhase: () => {
    const s = get();
    const next = PHASES[(PHASES.indexOf(s.phase) + 1) % PHASES.length];
    const newDay = next === "DAY";
    let day = s.day;
    let season = s.season;
    if (newDay) {
      day += 1;
      if (day > DAYS_PER_SEASON) {
        day = 1;
        season += 1;
      }
    }
    const tool: Tool | null = next === "DAY" ? "plant" : next === "DUSK" ? "trap" : next === "NIGHT" ? "steal" : null;
    set({
      phase: next,
      day,
      season,
      tool,
      pendingAction: null,
      raidUsed: next === "NIGHT" ? false : s.raidUsed,
      phaseEndsAt: Date.now() + PHASE_SECONDS * 1000,
    });
    onPhaseStart(next);
  },

  togglePause: () => set((s) => ({ paused: !s.paused })),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleCamera: () => set((s) => ({ cameraMode: CAMERA_MODES[(CAMERA_MODES.indexOf(s.cameraMode) + 1) % CAMERA_MODES.length] })),
  setTool: (tool) => set({ tool }),
  setSeed: (seed) => set({ seed, tool: "plant" }),
  setDefense: (defense) => set({ defense, tool: "trap" }),
  setHovered: (hovered) => set({ hovered }),

  clickPlot: (farm, index, position) => {
    set({ pendingAction: { farm, index }, moveTarget: position });
  },

  performAction: ({ farm, index }) => {
    const s = get();
    set({ pendingAction: null, lastActionAt: Date.now() });
    if (s.tool === "plant" && s.phase === "DAY" && farm === "player") return mockPlant(index);
    if (s.tool === "trap" && s.phase === "DUSK" && farm === "player") return mockDefend(index);
    if (s.tool === "steal" && s.phase === "NIGHT" && farm !== "player") return mockRaid(farm, index);
  },

  moveTo: (moveTarget) => set({ moveTarget, pendingAction: null }),
  teleport: (p) => set({ teleportTo: p, moveTarget: null, pendingAction: null }),
  consumeTeleport: () => set({ teleportTo: null }),
  whisper: (text, kind = "system") => set((s) => ({ whispers: [mkWhisper(text, kind), ...s.whispers].slice(0, 30) })),
}));

/* ------------------------------------------------------------------------- */
/* Mock "chain" — replaced by HushfarmGame.sol + Relayer SDK in a later step. */
/* ------------------------------------------------------------------------- */

const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

function updatePlot(index: number, patch: Partial<Plot>) {
  useGame.setState((s) => ({ plots: s.plots.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));
}

function mockPlant(index: number) {
  const s = useGame.getState();
  const plot = s.plots[index];
  if (plot.crop !== Crop.Empty || plot.pending) return;
  const crop = s.seed;
  if (crop === Crop.Golden && s.goldenPlanted) {
    s.whisper("You only get **1 Golden Seed** per season.", "system");
    return;
  }
  if (crop === Crop.Golden) {
    useGame.setState({ goldenPlanted: true, seed: Crop.Carrot });
  }
  updatePlot(index, { crop, pending: true });
  later(1100, () => updatePlot(index, { pending: false }));
}

function mockDefend(index: number) {
  const s = useGame.getState();
  const plot = s.plots[index];
  if (plot.pending) return;
  updatePlot(index, { defense: s.defense === plot.defense ? Defense.None : s.defense, pending: true });
  later(900, () => updatePlot(index, { pending: false }));
}

function mockRaid(farm: FarmId, index: number) {
  const s = useGame.getState();
  if (s.raidUsed) {
    s.whisper("You already sneaked once tonight. Get home before sunrise!", "system");
    return;
  }
  const owner = FARMS.find((f) => f.id === farm)!.owner;
  useGame.setState({ raidUsed: true, raidTarget: { farm, index } });
  s.whisper(`Encrypted raid on __${owner}__ submitted. Decrypting your private outcome...`, "raid");
  later(2200, () => {
    const roll = Math.random();
    const g = useGame.getState();
    if (roll < 0.15) {
      g.whisper(`You successfully decrypted the result of your steal attempt: Stole **1 Golden Crop** from __${owner}__'s Encrypted Plot ${plotLabel(index)}!`, "raid");
      useGame.setState({ score: g.score + 500 });
    } else if (roll < 0.4) {
      g.whisper(`Caught! A hidden **Guard Dog** chased you off __${owner}__'s farm. -60 points.`, "raid");
      useGame.setState({ score: g.score - 60 });
    } else if (roll < 0.8) {
      g.whisper(`You successfully decrypted the result of your steal attempt: Stole **1 Pumpkin** from __${owner}__'s Encrypted Plot!`, "raid");
      useGame.setState({ score: g.score + 120 });
    } else {
      g.whisper(`Plot ${plotLabel(index)} on __${owner}__'s farm was empty. Nothing but dirt.`, "raid");
    }
  });
}

function onPhaseStart(phase: Phase) {
  const s = useGame.getState();
  if (phase === "MORNING") {
    if (Math.random() < 0.5) s.whisper("Someone sneaked onto your farm last night!", "alert");
    const rumor = RUMORS[Math.floor(Math.random() * RUMORS.length)];
    later(600, () => useGame.getState().whisper(rumor, "rumor"));
    const jitter = (v: number) => Math.max(20, Math.round(v * (0.85 + Math.random() * 0.35)));
    useGame.setState((st) => ({ prices: { golden: null, pumpkin: jitter(st.prices.pumpkin), carrot: jitter(st.prices.carrot) } }));
    later(1200, () => useGame.getState().whisper("Market reopened: aggregate supply decrypted, prices updated.", "system"));
  }
  if (phase === "NIGHT") {
    useGame.setState({ raidTarget: null });
    s.whisper(`Night falls. ${neighbours.length} neighbours are asleep... or are they?`, "system");
  }
  if (phase === "DAY") {
    s.whisper("A new day begins. Your encrypted crops keep growing.", "system");
  }
}
