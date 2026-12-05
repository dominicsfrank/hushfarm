/**
 * Saving a farm. The season, the field, your bag and everything that outlives a season (levels, land, upgrades,
 * the tractor, farmhands, your look, your spouse...) is written to this browser's localStorage, one save per slot:
 * "practice", or "onchain:<wallet>" for onchain play. It saves every few seconds while you play and when the page
 * is hidden or closed.
 *
 * Onchain, the chain stays the source of truth for the season: opening the farm applies the save first (for what
 * the chain doesn't hold), then the season, the day and the planted beds as the contract knows them.
 */
import { useLife } from "./life";
import { useProgress } from "./progress";
import { useGame } from "./store";

const VERSION = 1;
/** The parts of the game state worth keeping; the rest (what you hover, the camera's walk target...) is a moment. */
const GAME_KEYS = [
  "season", "day", "clock", "phase", "cameraMode", "gold", "cusdt", "seeds", "traps", "bag", "shipping", "plots",
  "neighbourSprouts", "neighbourGold", "seasonLog", "milkBag", "milkShipped", "milkedToday", "eggBag", "eggShipped",
  "eggsReady", "water", "prices",
] as const;
/** Open windows and things in motion are not saved. */
const PROGRESS_SKIP = new Set(["levelUp", "driving", "officeOpen", "officeTab"]);
const LIFE_SKIP = new Set(["shopOpen", "riding"]);

export interface Save {
  v: number;
  at: number;
  game: Record<string, unknown>;
  progress: Record<string, unknown>;
  life: Record<string, unknown>;
}

const keyOf = (slot: string) => `hushfarm-save:${slot}`;
const plain = (state: object, skip: Set<string>) => Object.fromEntries(Object.entries(state).filter(([k, v]) => typeof v !== "function" && !skip.has(k)));

export function writeSave(slot: string) {
  const g = useGame.getState() as unknown as Record<string, unknown>;
  const save: Save = {
    v: VERSION,
    at: Date.now(),
    game: Object.fromEntries(GAME_KEYS.map((k) => [k, g[k]])),
    progress: plain(useProgress.getState(), PROGRESS_SKIP),
    life: plain(useLife.getState(), LIFE_SKIP),
  };
  try {
    localStorage.setItem(keyOf(slot), JSON.stringify(save));
  } catch {
    /* private mode or a full disk: the game still plays, it just won't remember */
  }
}

export function readSave(slot: string): Save | null {
  try {
    const raw = localStorage.getItem(keyOf(slot));
    const save = raw ? (JSON.parse(raw) as Save) : null;
    return save?.v === VERSION ? save : null;
  } catch {
    return null;
  }
}

export function clearSave(slot: string) {
  try {
    localStorage.removeItem(keyOf(slot));
  } catch {
    /* nothing to clear */
  }
}

/** Put a save back into the game (nothing half-planted: every bed settles). */
export function applySave(save: Save) {
  const plots = (save.game.plots as { pending?: boolean }[] | undefined)?.map((p) => ({ ...p, pending: false }));
  useGame.setState({ ...save.game, ...(plots ? { plots } : {}) } as never);
  useProgress.setState(save.progress as never);
  useLife.setState(save.life as never);
}

let stop: (() => void) | null = null;
/** Keep `slot` saved while the game runs: every few seconds, and when the page is hidden or closed. */
export function autosave(slot: string) {
  stop?.();
  const tick = () => {
    const g = useGame.getState();
    if (g.started && !g.cutscene) writeSave(slot);
  };
  const id = setInterval(tick, 4000);
  const onHide = () => document.visibilityState === "hidden" && tick();
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", tick);
  stop = () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", tick);
  };
}

/** "3 Dec, 14:05": when a save was last written. */
export const savedWhen = (save: Save) => new Date(save.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
