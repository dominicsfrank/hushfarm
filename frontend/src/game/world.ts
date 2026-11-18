/**
 * Static world layout: where every farm and village landmark sits, how big a
 * plot is, and the helpers that convert a plot index (0–15) into a world
 * position.
 *
 * The village is laid out as a plus: the player's homestead in the middle,
 * one AI neighbour on each compass side, and themed village areas (town
 * square, sheep pasture, orchard, duck pond, community garden) in between.
 */
import type { AssetName } from "@/three/assets";

export type FarmId = "player" | "hilde" | "max" | "lena" | "gottlieb";
export type FarmTheme = "home" | "orchard" | "ranch" | "dairy" | "mill";

export interface FarmDef {
  id: FarmId;
  name: string;
  owner: string;
  /** BlockImagine character used for the owner. */
  avatar: AssetName;
  direction: "Home" | "North" | "East" | "South" | "West";
  theme: FarmTheme;
  /** World-space centre of the farm. */
  center: [number, number];
  /** Mirror the farmhouse so neighbouring farms don't look copy-pasted. */
  mirror: boolean;
}

export const FARMS: FarmDef[] = [
  { id: "player", name: "Your Homestead", owner: "FarmerNeo", avatar: "farmer", direction: "Home", theme: "home", center: [0, 0], mirror: false },
  { id: "hilde", name: "Oma Hilde's Orchard", owner: "Oma Hilde", avatar: "grandma", direction: "North", theme: "orchard", center: [0, -40], mirror: true },
  { id: "max", name: "Farmer Max's Ranch", owner: "Farmer Max", avatar: "rancher", direction: "East", theme: "ranch", center: [40, 0], mirror: false },
  { id: "lena", name: "Lena's Dairy", owner: "Lena", avatar: "milkmaid", direction: "South", theme: "dairy", center: [0, 40], mirror: true },
  { id: "gottlieb", name: "Gottlieb's Mill", owner: "Gottlieb", avatar: "grandpa", direction: "West", theme: "mill", center: [-40, 0], mirror: false },
];

export const FARM_BY_ID = Object.fromEntries(FARMS.map((f) => [f.id, f])) as Record<FarmId, FarmDef>;

/* ------------------------------------------------------------ village */

export const TOWN_SQUARE: [number, number] = [26, 26];
export const POND: [number, number, number] = [-24, -22, 6.5];
export const PASTURE: [number, number, number, number] = [-36, 17, -16, 35];
export const ORCHARD: [number, number, number, number] = [16, -44, 34, -28];
export const GARDEN: [number, number, number, number] = [-34, -42, -18, -34];
/** Around the homestead, so the starting view is as busy as a real farm. */
export const PADDOCK: [number, number, number, number] = [-26, -15, -14, -4.5];
export const WHEAT: [number, number, number, number] = [12.5, -14.5, 22, -4.5];
export const VEG_GARDEN: [number, number, number, number] = [-12, 13, -2.6, 21];

/**
 * The river crosses the whole valley west -> east between the homestead and
 * the northern farms, feeding the duck pond. Bridges carry the main north
 * road (x = 0) and the orchard lane (x = 25).
 */
export const RIVER_HALF_WIDTH = 1.7;
export const riverZ = (x: number) => -20 + 2.5 * Math.sin(x * 0.08) + 0.8 * Math.sin(x * 0.23 + 1);
export const BRIDGES: number[] = [0, 25];
export function inRiver(x: number, z: number, margin = 0) {
  return Math.abs(z - riverZ(x)) < RIVER_HALF_WIDTH + margin;
}
export function onBridge(x: number) {
  return BRIDGES.some((b) => Math.abs(x - b) < 1.5);
}

/** Town LED billboard: faces the square and the default isometric camera. */
export const VIDEOTRON: { pos: [number, number]; rotY: number } = { pos: [14.2, 20.6], rotY: Math.PI / 4 };

/** Walking height: follows the arch of a bridge, 0 everywhere else. */
export function groundHeight(x: number, z: number) {
  if (!onBridge(x)) return 0;
  const span = RIVER_HALF_WIDTH * 2 + 2.6;
  const t = (z - riverZ(x)) / span + 0.5;
  return t > 0 && t < 1 ? Math.sin(t * Math.PI) * 0.6 + 0.12 : 0;
}

/** Shops facing the town square (Harvest Moon style village centre). */
export const SHOPS: { name: string; pos: [number, number]; rotY: number; wall: number; roof: number; awning: number }[] = [
  { name: "General Store", pos: [26, 12.6], rotY: 0, wall: 0xe8d8b0, roof: 0x3d6fb3, awning: 0x3d6fb3 },
  { name: "Inn", pos: [39.6, 26], rotY: -Math.PI / 2, wall: 0xd9b48a, roof: 0x9c3b2e, awning: 0xc0392b },
  { name: "Blacksmith", pos: [26, 39.6], rotY: Math.PI, wall: 0x9c9690, roof: 0x4a4a52, awning: 0x5a5a64 },
];

/** Edge length of one crop bed and the gap between beds. */
export const PLOT_SIZE = 1.7;
export const PLOT_GAP = 0.35;
export const GRID = 4;
export const PLOT_COUNT = GRID * GRID;

/** Offset of the 4x4 grid relative to the farm centre (in front of the house). */
const GRID_OFFSET: [number, number] = [1.5, 2.5];

/** World position (x, z) of the centre of plot `index` on `farm`. */
export function plotPosition(farm: FarmId, index: number): [number, number] {
  const [cx, cz] = FARM_BY_ID[farm].center;
  const row = Math.floor(index / GRID);
  const col = index % GRID;
  const step = PLOT_SIZE + PLOT_GAP;
  const half = ((GRID - 1) * step) / 2;
  return [cx + GRID_OFFSET[0] + col * step - half, cz + GRID_OFFSET[1] + row * step - half];
}

/** Human readable coordinate, e.g. "B3". */
export function plotLabel(index: number): string {
  return `${"ABCD"[index % GRID]}${Math.floor(index / GRID) + 1}`;
}

/** Fence ring of every farm: 22 x 22 centred one unit behind the farm centre. */
export const FARM_RING = { half: 11, dz: -1 };

/** Farmhouse placement relative to the farm centre (the GLB is 7.9 x 12 x 6.6 at scale 1). */
export const HOUSE_OFFSET: [number, number] = [-5.6, -7.8];
export const HOUSE_SCALE = 0.8;

/** Axis-aligned solid boxes the avatar cannot walk through (x0, z0, x1, z1). */
export type Collider = [number, number, number, number];

export function farmColliders(farm: FarmDef): Collider[] {
  const [cx, cz] = farm.center;
  const hx = cx + HOUSE_OFFSET[0], hz = cz + HOUSE_OFFSET[1];
  const boxes: Collider[] = [[hx - 3.2, hz - 2.4, hx + 3.2, hz + 3.1]];
  if (farm.theme === "home") boxes.push([cx + 3.2, cz - 10.4, cx + 9.6, cz - 4.8]); // barn
  if (farm.theme === "mill") boxes.push([cx + 4.4, cz - 9.6, cx + 8.6, cz - 5.6]); // windmill base
  if (farm.theme === "ranch") boxes.push([cx + 5.2, cz - 9.6, cx + 7.8, cz - 5.6]); // tractor
  return boxes;
}

export const VILLAGE_COLLIDERS: Collider[] = [
  [TOWN_SQUARE[0] - 1.1, TOWN_SQUARE[1] - 0.9, TOWN_SQUARE[0] + 1.1, TOWN_SQUARE[1] + 0.9], // well
  [-37.8, -38.2, -33.2, -35.8], // hill windmill
  [VIDEOTRON.pos[0] - 2.4, VIDEOTRON.pos[1] - 2.4, VIDEOTRON.pos[0] + 2.4, VIDEOTRON.pos[1] + 2.4], // videotron
  ...SHOPS.map(({ pos: [x, z], rotY }): Collider => {
    const along = Math.abs(Math.sin(rotY)) > 0.5; // shop rotated 90 deg
    const hw = along ? 2.4 : 3.1, hd = along ? 3.1 : 2.4;
    return [x - hw, z - hd, x + hw, z + hd];
  }),
];

export const WORLD_HALF = 70;

/** Is (x, z) on a dirt surface (paths, yards, town plaza)? Grass is not grown there. */
export function isDirt(x: number, z: number, margin = 0): boolean {
  if (Math.abs(x) < 1.3 + margin || (z > -2.3 - margin && z < 0.3 + margin)) return true;
  const t = (x + z) / 2;
  if (t > 5 && t < 25 && Math.abs(x - z) / Math.SQRT2 < 1.6 + margin) return true; // home -> town
  if (Math.hypot(x - TOWN_SQUARE[0], z - TOWN_SQUARE[1]) < 10 + margin) return true;
  if (Math.abs(x - 25) < 1.1 + margin && z > -30 - margin && z < 0 + margin) return true; // orchard lane
  for (const [x0, z0, x1, z1] of [WHEAT, VEG_GARDEN]) if (x > x0 - margin && x < x1 + margin && z > z0 - margin && z < z1 + margin) return true; // tilled fields
  for (const f of FARMS) {
    const [cx, cz] = f.center;
    if (x > cx - 3.2 - margin && x < cx + 6.2 + margin && z > cz - 1.6 - margin && z < cz + 6.6 + margin) return true;
    if (x > cx - 7.5 - margin && x < cx - 3.5 + margin && z > cz - 4.6 - margin && z < cz - 1.6 + margin) return true;
  }
  return false;
}

/** Can a tree go here (outside every farm, landmark and path)? */
export function isWild(x: number, z: number, margin = 0): boolean {
  if (Math.abs(x) > WORLD_HALF || Math.abs(z) > WORLD_HALF) return false;
  if (isDirt(x, z, 1 + margin)) return false;
  for (const f of FARMS) {
    if (Math.abs(x - f.center[0]) < 12 + margin && Math.abs(z - (f.center[1] + FARM_RING.dz)) < 12 + margin) return false;
  }
  if (Math.hypot(x - TOWN_SQUARE[0], z - TOWN_SQUARE[1]) < 12 + margin) return false;
  if (Math.hypot(x - POND[0], z - POND[1]) < POND[2] + 2 + margin) return false;
  for (const [x0, z0, x1, z1] of [PASTURE, ORCHARD, GARDEN, PADDOCK])
    if (x > x0 - 1 - margin && x < x1 + 1 + margin && z > z0 - 1 - margin && z < z1 + 1 + margin) return false;
  if (Math.hypot(x + 35.5, z + 37) < 5 + margin) return false; // hill windmill
  if (inRiver(x, z, 1.2 + margin)) return false;
  if (Math.hypot(x - VIDEOTRON.pos[0], z - VIDEOTRON.pos[1]) < 7 + margin) return false;
  if (SHOPS.some(({ pos }) => Math.hypot(x - pos[0], z - pos[1]) < 5 + margin)) return false;
  return true;
}

/** Ground footprints where grass must not poke through (buildings, water). */
export function isBlocked(x: number, z: number): boolean {
  if (Math.hypot(x - POND[0], z - POND[1]) < POND[2] + 0.6) return true;
  if (inRiver(x, z, 0.3)) return true;
  const solid = [...FARMS.flatMap(farmColliders), ...VILLAGE_COLLIDERS];
  return solid.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
}
