/**
 * Static world layout: where every farm sits, how big a plot is, and the
 * helpers that convert a plot index (0–15) into a world position.
 *
 * The village is laid out as a plus: the player's homestead in the middle,
 * one AI neighbour on each compass side, and the town square on the
 * south-east diagonal.
 */

export type FarmId = "player" | "hilde" | "max" | "lena" | "gottlieb";

export interface FarmDef {
  id: FarmId;
  name: string;
  owner: string;
  direction: "Home" | "North" | "East" | "South" | "West";
  /** World-space centre of the farm. */
  center: [number, number];
  /** Roof colour of the farmhouse, so farms are recognisable from afar. */
  roof: number;
  wall: number;
}

export const FARMS: FarmDef[] = [
  { id: "player", name: "Your Homestead", owner: "FarmerNeo", direction: "Home", center: [0, 0], roof: 0xb4532a, wall: 0x9a6a3c },
  { id: "hilde", name: "Oma Hilde's Farm", owner: "Oma Hilde", direction: "North", center: [0, -40], roof: 0x7d4f9e, wall: 0xa77a4c },
  { id: "max", name: "Farmer Max's Farm", owner: "Farmer Max", direction: "East", center: [40, 0], roof: 0x3f7f4f, wall: 0x8f5f36 },
  { id: "lena", name: "Lena's Farm", owner: "Lena", direction: "South", center: [0, 40], roof: 0xc0392b, wall: 0xb08050 },
  { id: "gottlieb", name: "Gottlieb's Farm", owner: "Gottlieb", direction: "West", center: [-40, 0], roof: 0x3d5a80, wall: 0x7e5634 },
];

export const FARM_BY_ID = Object.fromEntries(FARMS.map((f) => [f.id, f])) as Record<FarmId, FarmDef>;

export const TOWN_SQUARE: [number, number] = [26, 26];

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

/** Axis-aligned solid boxes the avatar cannot walk through (x0, z0, x1, z1). */
export type Collider = [number, number, number, number];

export function farmColliders(farm: FarmDef): Collider[] {
  const [cx, cz] = farm.center;
  const boxes: Collider[] = [[cx - 9.6, cz - 10.4, cx - 1.4, cz - 4.4]]; // farmhouse
  if (farm.id === "player") boxes.push([cx + 3.6, cz - 10.2, cx + 9.4, cz - 5]); // barn
  return boxes;
}

export const WORLD_HALF = 70;
