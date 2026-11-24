/**
 * Static world layout: where every farm, road and village building sits, how
 * big a plot is, colliders, and the helpers that convert a plot index (0–15)
 * into a world position.
 *
 * Inspired by the classic farming-sim valley: your homestead north of the
 * river, a big walled market town in the middle (paved streets, rows of
 * houses, the festival square), a lake down south, and the four neighbours'
 * farms far out along their own roads. The whole valley is walled in, so every
 * road ends at a gate, a farm or the lake — never at empty land.
 */
import type { AssetName } from "@/three/assets";
import { rng } from "@/three/voxel";

export type FarmId = "player" | "hilde" | "max" | "lena" | "gottlieb";
export type FarmTheme = "home" | "orchard" | "ranch" | "dairy" | "mill";

export interface FarmDef {
  id: FarmId;
  name: string;
  owner: string;
  /** BlockImagine character used for the owner. */
  avatar: AssetName;
  direction: string;
  theme: FarmTheme;
  /** World-space centre of the farm. */
  center: [number, number];
  /** Mirror the farmhouse so neighbouring farms don't look copy-pasted. */
  mirror: boolean;
  /** Waypoints from the farm gate to the edge of the town square (the roads neighbours walk). */
  route: [number, number][];
}

export const FARMS: FarmDef[] = [
  { id: "player", name: "Your Homestead", owner: "FarmerNeo", avatar: "farmer", direction: "Home", theme: "home", center: [0, -52], mirror: false, route: [[0, -42], [0, 10]] },
  { id: "hilde", name: "Oma Hilde's Orchard", owner: "Oma Hilde", avatar: "grandma", direction: "North", theme: "orchard", center: [0, -89], mirror: true, route: [[0, -79], [0, -74], [36, -74], [36, -34], [0, -34], [0, 10]] },
  { id: "max", name: "Farmer Max's Ranch", owner: "Farmer Max", avatar: "rancher", direction: "East", theme: "ranch", center: [80, 10], mirror: false, route: [[69, 9], [64, 9], [62, 22], [12, 22]] },
  { id: "lena", name: "Lena's Dairy", owner: "Lena", avatar: "milkmaid", direction: "South-West", theme: "dairy", center: [-62, 84], mirror: true, route: [[-51, 83], [0, 83], [0, 34]] },
  { id: "gottlieb", name: "Gottlieb's Mill", owner: "Gottlieb", avatar: "grandpa", direction: "West", theme: "mill", center: [-80, 10], mirror: false, route: [[-69, 9], [-64, 9], [-62, 22], [-12, 22]] },
];

export const FARM_BY_ID = Object.fromEntries(FARMS.map((f) => [f.id, f])) as Record<FarmId, FarmDef>;

/** Just outside a farm's south gate (teleport / arrival point). */
export const farmArrival = (id: FarmId): [number, number] => {
  const [cx, cz] = FARM_BY_ID[id].center;
  return [cx, cz + 11.5];
};

/* ------------------------------------------------------------ landmarks */

const [PX, PZ] = FARM_BY_ID.player.center;

export const WORLD_HALF = 105;
export const TOWN_SQUARE: [number, number] = [0, 22];
export const SQUARE_RADIUS = 12;
/** The market town, enclosed by stone walls: x0, z0, x1, z1 (wall centre lines). */
export const TOWN: [number, number, number, number] = [-56, -8, 56, 68];
/** Half thickness of the medieval wall pieces. */
export const WALL_HALF = 2.4;
export const POND: [number, number, number] = [-36, -40, 6];
export const LAKE: [number, number, number] = [44, 88, 14];
/** Walkable jetty reaching into the lake. */
export const DOCK: [number, number, number, number] = [29, 85, 38.5, 87];
export const onDock = (x: number, z: number) => x > DOCK[0] && x < DOCK[2] && z > DOCK[1] && z < DOCK[3];
export const PASTURE: [number, number, number, number] = [70, 28, 96, 46];
export const ORCHARD: [number, number, number, number] = [23, -99, 37, -82];
export const GARDEN: [number, number, number, number] = [14, -48, 28, -40];
/** Kitchen garden across the back lane, between the lane and Hilde's apple orchard. */
export const KITCHEN_GARDEN: [number, number, number, number] = [23, -81.2, 35, -76.2];
/** Pumpkin fair in the south-east corner of the town. */
export const FAIRGROUND: [number, number, number, number] = [34, 50, 51, 63];
export const HILL_WINDMILL: [number, number] = [-84, 42];
/** A second big windmill right behind your house, between your back fence and the back lane. */
export const BACK_WINDMILL: [number, number] = [-7.5, -69];
/** Around the homestead, so the starting view is as busy as a real farm. */
export const PADDOCK: [number, number, number, number] = [PX - 26, PZ - 15, PX - 14, PZ - 4.5];
/**
 * Milking stalls: your cows keep to a neat row along the north fence of the
 * paddock, each ambling around her own stall and facing the yard (+z). Five
 * stalls: three cows use every other one until the bigger barn fills the row.
 */
export const COW_STALLS: [number, number][] = [0, 1, 2, 3, 4].map((i) => [PADDOCK[0] + 1.8 + i * 2.1, PADDOCK[1] + 3.3]);
/** Which stall each cow stands in, for a herd of 3 or 5. */
export const cowStall = (index: number, herd: number) => COW_STALLS[herd >= 5 ? index : index * 2];
/** The hen house in the corner of your yard (bought in the Farm Office). */
export const HEN_HOUSE: [number, number] = [PX - 9.2, PZ + 7.9];
export const WHEAT: [number, number, number, number] = [PX + 12.5, PZ - 14.5, PX + 22, PZ - 4.5];
export const VEG_GARDEN: [number, number, number, number] = [PX - 12, PZ + 13, PX - 2.6, PZ + 21];

/* ---------------------------------------------------------------- roads */

/** A road: polyline + half width. */
export interface Road { pts: [number, number][]; w: number }

/** Country roads (dirt) — each one runs from a farmyard to a town gate, a junction or the lake. */
export const ROADS: Road[] = [
  { pts: [[0, -45.4], [0, -8]], w: 1.4 }, // homestead yard -> main bridge -> north gate
  { pts: [[0, 68], [0, 83], [29.5, 86]], w: 1.4 }, // south gate -> lake jetty
  { pts: [[0, 83], [-56, 83]], w: 1.2 }, // Lena's lane
  { pts: [[56, 22], [62, 22], [64, 9], [76.8, 9]], w: 1.3 }, // east gate -> Max's yard
  { pts: [[-56, 22], [-62, 22], [-64, 9], [-73.8, 9]], w: 1.3 }, // west gate -> Gottlieb's yard
  { pts: [[0, -34], [36, -34], [36, -74]], w: 1.2 }, // Hilde's lane
  { pts: [[-3.2, -53], [-62, -53], [-62, 22]], w: 1.2 }, // homestead west gate -> west bridge -> mill road
  // spurs to the places in between, so no field or pond is cut off
  { pts: [[17.5, -74], [17.5, -84.4]], w: 0.9 }, // -> the beekeeper's house beside Oma Hilde
  { pts: [[62, 22], [66, 26], [66, 37], [70, 37]], w: 0.9 }, // -> sheep pasture gate
  { pts: [[1.4, -38.5], [21, -38.5], [21, -40]], w: 0.9 }, // -> community garden gate (outside your fence)
  // Back Lane: from your back gate past Oma Hilde's farm, looping round to Hilde's lane and the west lane
  { pts: [[0, -54], [0, -82.4]], w: 1.1 },
  { pts: [[-62, -53], [-62, -74], [36, -74]], w: 1.2 },
  { pts: [[-36, -53], [-36, -46.5]], w: 0.9 }, // -> duck pond
  { pts: [[-20, -53], [-20, -56.5]], w: 0.9 }, // -> paddock gate
  { pts: [[-62, 22], [-70, 30], [-80, 38]], w: 0.9 }, // -> hilltop windmill
];

/** Town streets (cobblestone paving). */
export const STREETS: Road[] = [
  { pts: [[0, -10], [0, 70]], w: 2 },
  { pts: [[-58, 22], [58, 22]], w: 2 },
  { pts: [[-50, 6], [50, 6]], w: 1.4 },
  { pts: [[-50, 46], [50, 46]], w: 1.4 },
  { pts: [[-30, 6], [-30, 46]], w: 1.4 },
  { pts: [[30, 6], [30, 46]], w: 1.4 },
];

/** Distance from (x, z) to the segment a-b. */
export function segDist(x: number, z: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
function near(roads: Road[], x: number, z: number, margin: number) {
  for (const { pts, w } of roads) for (let i = 1; i < pts.length; i++) if (segDist(x, z, pts[i - 1], pts[i]) < w + margin) return true;
  return false;
}
export const onRoad = (x: number, z: number, margin = 0) => near(ROADS, x, z, margin);
/** Roads plus the little walkways to the country houses. */
const onAnyPath = (x: number, z: number, margin = 0) => onRoad(x, z, margin) || near(WALKWAYS, x, z, margin);
/** Paved: town streets and the square. */
export const onPaving = (x: number, z: number, margin = 0) =>
  near(STREETS, x, z, margin) || Math.hypot(x - TOWN_SQUARE[0], z - TOWN_SQUARE[1]) < SQUARE_RADIUS + margin;

/**
 * The river crosses the whole valley west -> east between the homestead and
 * the town. Bridges carry the main road (x = 0) and the west lane (x = -62).
 */
export const RIVER_HALF_WIDTH = 1.7;
export const riverZ = (x: number) => -22 + 3 * Math.sin(x * 0.05) + Math.sin(x * 0.15 + 1);
export const BRIDGES: number[] = [0, -62];
export function inRiver(x: number, z: number, margin = 0) {
  return Math.abs(z - riverZ(x)) < RIVER_HALF_WIDTH + margin;
}
export function onBridge(x: number) {
  return BRIDGES.some((b) => Math.abs(x - b) < 1.5);
}

/** Walking height: jetty planks, the arch of a bridge, 0 everywhere else. */
export function groundHeight(x: number, z: number) {
  if (onDock(x, z)) return 0.3;
  if (!onBridge(x)) return 0;
  const span = RIVER_HALF_WIDTH * 2 + 2.6;
  const t = (z - riverZ(x)) / span + 0.5;
  return t > 0 && t < 1 ? Math.sin(t * Math.PI) * 0.6 + 0.12 : 0;
}

/* ---------------------------------------------------------------- plots */

/** Edge length of one crop bed and the gap between beds. */
export const PLOT_SIZE = 1.7;
export const PLOT_GAP = 0.35;
export const GRID = 4;
export const PLOT_COUNT = GRID * GRID;

/** Offset of the 4x4 grid relative to the farm centre (in front of the house). */
const GRID_OFFSET: [number, number] = [1.5, 2.5];

/**
 * Land you can buy from Level 2: three fenced parcels of wild ground around the
 * homestead, 4 x 3 beds each. Their beds follow the 16 home beds in the
 * player's board (index 16.., 12 per parcel, in this order).
 */
export interface Parcel { id: string; name: string; rect: [number, number, number, number]; price: number; gate: "n" | "s" | "e" | "w" }
export const PARCEL_COLS = 4;
export const PARCEL_ROWS = 3;
export const PARCEL_BEDS = PARCEL_COLS * PARCEL_ROWS;
export const PARCELS: Parcel[] = [
  { id: "west", name: "West Field", rect: [-27, -51.6, -15, -42.6], price: 1500, gate: "n" },
  { id: "back", name: "Back Lot", rect: [2.6, -72.4, 12.6, -64.8], price: 2500, gate: "w" },
  { id: "meadow", name: "North Meadow", rect: [-26, -85, -14, -76], price: 4000, gate: "s" },
];
/** Every bed of the player's board: the 16 home beds, then each parcel's. */
export const PLAYER_BEDS = PLOT_COUNT + PARCELS.length * PARCEL_BEDS;
/** Which parcel a player bed belongs to (null: the home field). */
export const parcelOf = (index: number): Parcel | null => (index < PLOT_COUNT ? null : PARCELS[Math.floor((index - PLOT_COUNT) / PARCEL_BEDS)] ?? null);
export const parcelBeds = (parcel: Parcel): number[] => {
  const k = PARCELS.indexOf(parcel);
  return Array.from({ length: PARCEL_BEDS }, (_, i) => PLOT_COUNT + k * PARCEL_BEDS + i);
};
export const parcelCenter = ({ rect: [x0, z0, x1, z1] }: Parcel): [number, number] => [(x0 + x1) / 2, (z0 + z1) / 2];

/** World position (x, z) of the centre of plot `index` on `farm`. */
export function plotPosition(farm: FarmId, index: number): [number, number] {
  const parcel = farm === "player" ? parcelOf(index) : null;
  if (parcel) {
    const i = (index - PLOT_COUNT) % PARCEL_BEDS;
    const [cx, cz] = parcelCenter(parcel);
    const step = PLOT_SIZE + PLOT_GAP;
    return [cx + ((i % PARCEL_COLS) - (PARCEL_COLS - 1) / 2) * step, cz + (Math.floor(i / PARCEL_COLS) - (PARCEL_ROWS - 1) / 2) * step];
  }
  const [cx, cz] = FARM_BY_ID[farm].center;
  const row = Math.floor(index / GRID);
  const col = index % GRID;
  const step = PLOT_SIZE + PLOT_GAP;
  const half = ((GRID - 1) * step) / 2;
  return [cx + GRID_OFFSET[0] + col * step - half, cz + GRID_OFFSET[1] + row * step - half];
}

/** Human readable coordinate, e.g. "B3" (or "West Field B2" on a parcel). */
export function plotLabel(index: number): string {
  const parcel = index >= PLOT_COUNT && index < PLAYER_BEDS ? parcelOf(index) : null;
  if (parcel) {
    const i = (index - PLOT_COUNT) % PARCEL_BEDS;
    return `${parcel.name} ${"ABCD"[i % PARCEL_COLS]}${Math.floor(i / PARCEL_COLS) + 1}`;
  }
  return `${"ABCD"[index % GRID]}${Math.floor(index / GRID) + 1}`;
}

/** Where you sleep (your front door), ship crops (the bin by the porch) and buy seeds (the General Store counter). */
export const HOME_DOOR: [number, number] = [PX - 5.6, PZ - 4.4];
export const SHIPPING_BIN: [number, number] = [PX + 2.2, PZ - 3.4];
export const STORE_COUNTER: [number, number] = [18, 20.4];

/** Every farm has a well inside its fence (front left, beside the pen): watering cans are filled there. */
export const farmWell = (farm: FarmDef): [number, number] => [farm.center[0] - 8.6, farm.center[1] + 4.4];
export const HOME_WELL = farmWell(FARM_BY_ID.player);

/** Fence ring of every farm: 22 x 22 centred one unit behind the farm centre. */
export const FARM_RING = { half: 11, dz: -1 };

/** Farmhouse placement relative to the farm centre (the GLB is 7.9 x 12 x 6.6 at scale 1). */
export const HOUSE_OFFSET: [number, number] = [-5.6, -7.8];
export const HOUSE_SCALE = 0.8;

/* --------------------------------------------------------------- fences */

/** x, z, rotY (a 2.5-unit fence piece; rotY = π/2 runs along z). */
export type Spot = [number, number, number];

/** Fence pieces around a rectangle, with a gate gap centred on every side. */
export function fenceRect(x0: number, z0: number, x1: number, z1: number, gate = 2.5): Spot[] {
  const L = 2.5;
  const out: Spot[] = [];
  const side = (from: number, to: number, fixed: number, alongX: boolean) => {
    const n = Math.floor((to - from) / L);
    const start = from + (to - from - n * L) / 2 + L / 2;
    const mid = (from + to) / 2;
    for (let i = 0; i < n; i++) {
      const t = start + i * L;
      if (Math.abs(t - mid) < gate) continue;
      out.push(alongX ? [t, fixed, 0] : [fixed, t, Math.PI / 2]);
    }
  };
  side(x0, x1, z0, true);
  side(x0, x1, z1, true);
  side(z0, z1, x0, false);
  side(z0, z1, x1, false);
  return out;
}

/** Every wooden fence in the valley (rendered as one instanced batch, and solid). */
export const FENCES: Spot[] = [
  ...FARMS.flatMap(({ center: [cx, cz] }) => fenceRect(cx - FARM_RING.half, cz + FARM_RING.dz - FARM_RING.half, cx + FARM_RING.half, cz + FARM_RING.dz + FARM_RING.half)),
  ...fenceRect(...PADDOCK, 1.6),
  ...fenceRect(...PASTURE),
  ...fenceRect(...GARDEN, 2),
  ...fenceRect(...KITCHEN_GARDEN, 2),
  ...fenceRect(FAIRGROUND[0], FAIRGROUND[1] + 3, FAIRGROUND[2] - 6, FAIRGROUND[3]),
  ...PARCELS.flatMap((p) => fenceRect(...p.rect, 1.8)),
];

/** Thin solid boxes along every fence piece. */
export const FENCE_COLLIDERS: Collider[] = FENCES.map(([x, z, r]): Collider => (r === 0 ? [x - 1.25, z - 0.15, x + 1.25, z + 0.15] : [x - 0.15, z - 1.25, x + 0.15, z + 1.25]));

/* ---------------------------------------------------------- town walls */

/** One wall run: centre, rotation and stretch so whole pieces exactly fill the gap between towers / gates. */
export interface WallPiece { x: number; z: number; rotY: number; stretch: number }
const WALL_LEN = 8.1; // wall-simple at MEDIEVAL_SCALE
const TOWER = 8.1;
export const GATE_WIDTH = 16.2;
/** Opening of the gate arch you can walk through. */
const GATE_OPENING = 3.2;

function wallSide(a: [number, number], b: [number, number], gates: number[]): WallPiece[] {
  const alongX = a[1] === b[1];
  const from = (alongX ? a[0] : a[1]) + TOWER / 2, to = (alongX ? b[0] : b[1]) - TOWER / 2;
  const cuts = [from, ...gates.flatMap((g) => [g - GATE_WIDTH / 2, g + GATE_WIDTH / 2]), to];
  const out: WallPiece[] = [];
  for (let i = 0; i < cuts.length; i += 2) {
    const len = cuts[i + 1] - cuts[i];
    const n = Math.max(1, Math.round(len / WALL_LEN));
    for (let k = 0; k < n; k++) {
      const t = cuts[i] + (len / n) * (k + 0.5);
      out.push(alongX ? { x: t, z: a[1], rotY: 0, stretch: len / n / WALL_LEN } : { x: a[0], z: t, rotY: Math.PI / 2, stretch: len / n / WALL_LEN });
    }
  }
  return out;
}

function ring([x0, z0, x1, z1]: readonly number[], gates: { n?: number; s?: number; w?: number; e?: number }) {
  const opt = (g?: number) => (g === undefined ? [] : [g]);
  return {
    walls: [
      ...wallSide([x0, z0], [x1, z0], opt(gates.n)),
      ...wallSide([x0, z1], [x1, z1], opt(gates.s)),
      ...wallSide([x0, z0], [x0, z1], opt(gates.w)),
      ...wallSide([x1, z0], [x1, z1], opt(gates.e)),
    ],
    towers: [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as [number, number][],
  };
}

/** Gates of the town: position, rotation and the name painted over the arch. */
export const TOWN_GATES: { pos: [number, number]; rotY: number; label: string }[] = [
  { pos: [0, TOWN[1]], rotY: 0, label: "Hushfarm Town" },
  { pos: [0, TOWN[3]], rotY: Math.PI, label: "Lakeside Gate" },
  { pos: [TOWN[0], 22], rotY: -Math.PI / 2, label: "Mill Road" },
  { pos: [TOWN[2], 22], rotY: Math.PI / 2, label: "Ranch Road" },
];
export const TOWN_WALL = ring(TOWN, { n: 0, s: 0, w: 22, e: 22 });
/** The valley's outer wall (no gates: nothing lies beyond). */
export const BORDER_WALL = ring([-WORLD_HALF, -WORLD_HALF, WORLD_HALF, WORLD_HALF], {});

/* ------------------------------------------------------------ buildings */

/** Town LED billboard: north-west corner of the square, facing the square and the isometric camera. */
export const VIDEOTRON: { pos: [number, number]; rotY: number } = { pos: [-10.5, 11.5], rotY: Math.PI / 4 };
/** Second screen behind the homestead, facing the farm (and the title-screen camera sweeping over it). */
export const FARM_VIDEOTRON: { pos: [number, number]; rotY: number } = { pos: [PX + 17.5, PZ + 0.5], rotY: -0.2 };

export type BuildingKind = "shop" | "cottage" | "chapel" | "glb";
export interface Building {
  kind: BuildingKind;
  name?: string;
  pos: [number, number];
  /** Which way the front door faces: 0 = +z, π = -z, π/2 = +x, -π/2 = -x. */
  rotY: number;
  /** Shop colours, cottage variant or GLB model. */
  wall?: number; roof?: number; awning?: number; variant?: number; asset?: AssetName;
}

/** Unrotated footprint (width along x, depth along z) and the yard kept clear in front. */
function footprint(b: Pick<Building, "kind" | "asset">): { w: number; d: number; yard: number } {
  switch (b.kind) {
    case "shop": return { w: 6.2, d: 5.8, yard: 0.6 };
    case "chapel": return { w: 5.2, d: 8.2, yard: 1 };
    case "cottage": return { w: 5.2, d: 4.2, yard: 1.4 };
    default: {
      const size: Partial<Record<AssetName, [number, number]>> = {
        "house-3": [5.5, 5.4], "shop-closed": [3.8, 3.2], kiosk: [5.7, 8.1],
      };
      const [w, d] = size[b.asset!] ?? [4, 4];
      return { w, d, yard: 0.6 };
    }
  }
}

/** Footprint half extents (x, z) of a building in world space. */
export function buildingHalf(b: Building): [number, number] {
  const { w, d } = footprint(b);
  return Math.abs(Math.sin(b.rotY)) > 0.5 ? [d / 2, w / 2] : [w / 2, d / 2];
}

const S = 0, N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;

/** Hand-placed landmarks around the square; the rest of the town is filled street by street. */
const LANDMARKS: Building[] = [
  { kind: "glb", name: "Festival Stage", asset: "kiosk", pos: [-6.6, 28.6], rotY: Math.PI * 0.75 }, // faces the middle of the square
  { kind: "shop", name: "General Store", pos: [18, 16.4], rotY: S, wall: 0xe8d8b0, roof: 0x3d6fb3, awning: 0x3d6fb3 },
  { kind: "shop", name: "Inn", pos: [18, 27.6], rotY: N, wall: 0xd9b48a, roof: 0x9c3b2e, awning: 0xc0392b },
  { kind: "shop", name: "Blacksmith", pos: [-18, 27.6], rotY: N, wall: 0x9c9690, roof: 0x4a4a52, awning: 0x5a5a64 },
  { kind: "shop", name: "Clinic", pos: [-18, 16.4], rotY: S, wall: 0xf4f1ea, roof: 0x5aa6a0, awning: 0xd94b4b },
  { kind: "shop", name: "Bakery", pos: [5.6, 40], rotY: W, wall: 0xf2dfc0, roof: 0xc0702a, awning: 0xe8a33d },
  { kind: "shop", name: "Library", pos: [-5.6, 40], rotY: E, wall: 0xcfd8e3, roof: 0x7a4a8c, awning: 0x7a4a8c },
  { kind: "chapel", name: "Chapel", pos: [-14, 53], rotY: N },
];

type Kind = Pick<Building, "kind" | "asset">;

/**
 * Line roads with buildings: walk both sides of every segment and drop the next
 * building from `pool` wherever `fits` accepts its footprint. Returns the door ->
 * road walkway of every building placed.
 */
function lineRoads(segments: Road[], pool: Kind[], placed: Building[], fits: (c: Collider) => boolean, seed: number, spacing: [number, number]) {
  const rand = rng(seed);
  const walks: Road[] = [];
  let variant = seed;
  for (const { pts, w } of segments)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
      for (const side of [1, -1]) {
        const nx = -uz * side, nz = ux * side; // from the road towards the house
        const rotY = Math.atan2(-nx, -nz); // front door faces the road
        for (let t = 2; t < len - 2; ) {
          const type = pool[Math.floor(rand() * pool.length)];
          const { w: bw, d: bd, yard } = footprint(type);
          const off = w + yard + bd / 2 + 0.3;
          const along = t + bw / 2;
          const cand: Building = { ...type, pos: [a[0] + ux * along + nx * off, a[1] + uz * along + nz * off], rotY, variant: variant % 6 };
          const bb = box(cand);
          const door: [number, number] = [cand.pos[0] - nx * (bd / 2), cand.pos[1] - nz * (bd / 2)];
          const kerb: [number, number] = [a[0] + ux * along + nx * w * 0.5, a[1] + uz * along + nz * w * 0.5];
          const walkClear = (c: Collider) => ![0.25, 0.5, 0.75].some((k) => {
            const x = door[0] + (kerb[0] - door[0]) * k, z = door[1] + (kerb[1] - door[1]) * k;
            return x > c[0] - 0.6 && x < c[2] + 0.6 && z > c[1] - 0.6 && z < c[3] + 0.6;
          });
          if (fits(bb) && !placed.some((p) => overlaps(box(p), bb, 0.9) || !walkClear(box(p))) && FENCE_COLLIDERS.every(walkClear)) {
            placed.push(cand);
            variant++;
            walks.push({ pts: [door, kerb], w: 0.55 });
            t += bw + spacing[0] + rand() * (spacing[1] - spacing[0]);
          } else t += 1.5;
        }
      }
    }
  return walks;
}

const overlaps = ([ax0, az0, ax1, az1]: Collider, [bx0, bz0, bx1, bz1]: Collider, m: number) => bx0 < ax1 + m && bx1 > ax0 - m && bz0 < az1 + m && bz1 > az0 - m;

/** Small houses only: cottages, the little stone house and the odd market booth. */
const TOWN_POOL: Kind[] = [
  { kind: "cottage" }, { kind: "cottage" }, { kind: "glb", asset: "house-3" }, { kind: "cottage" }, { kind: "glb", asset: "shop-closed" },
];
const HAMLET_POOL: Kind[] = [{ kind: "cottage" }, { kind: "cottage" }, { kind: "glb", asset: "house-3" }];

/** Country roads that get a hamlet of villagers' houses along them. */
export const HAMLET_ROADS: Road[] = [
  { pts: [[36, -72], [36, -36]], w: 1.2 }, // along Hilde's lane
  { pts: [[-30, -53], [-62, -53]], w: 1.2 }, // Millbrook, along the west lane
  { pts: [[0, 72], [0, 83], [-44, 83]], w: 1.2 }, // Lakeside
];

/** The tall stone house next to Oma Hilde's farm, at the end of the path from the back lane. */
export const BEEKEEPER_HOUSE: Building = { kind: "glb", asset: "house-3", pos: [17.5, -87.1], rotY: S };

function layout() {
  const placed: Building[] = [...LANDMARKS];
  const [x0, z0, x1, z1] = TOWN;
  const inner = WALL_HALF + 1;
  const clearOf = (bb: Collider, x: number, z: number, r: number) =>
    Math.hypot(Math.max(bb[0] - x, 0, x - bb[2]), Math.max(bb[1] - z, 0, z - bb[3])) < r;
  const offRoads = ([bx0, bz0, bx1, bz1]: Collider, roads: (x: number, z: number, m: number) => boolean) => {
    for (let x = bx0; x <= bx1; x += 0.8) for (let z = bz0; z <= bz1; z += 0.8) if (roads(x, z, 0.4)) return false;
    return true;
  };
  const inTownFit = (bb: Collider) => {
    if (bb[0] < x0 + inner || bb[2] > x1 - inner || bb[1] < z0 + inner || bb[3] > z1 - inner) return false;
    if (overlaps(FAIRGROUND, bb, 1) || clearOf(bb, ...VIDEOTRON.pos, 4)) return false;
    return offRoads(bb, onPaving);
  };
  lineRoads(STREETS, TOWN_POOL, placed, inTownFit, 2026, [1.5, 3.5]);

  const edge = WORLD_HALF - WALL_HALF - 2;
  const countryFit = (bb: Collider) => {
    if (bb[0] < -edge || bb[2] > edge || bb[1] < -edge || bb[3] > edge) return false;
    if (overlaps(TOWN, bb, WALL_HALF + 3)) return false;
    for (const f of FARMS) if (overlaps([f.center[0] - 12.5, f.center[1] - 13.5, f.center[0] + 12.5, f.center[1] + 11.5], bb, 0.5)) return false;
    for (const r of [PASTURE, ORCHARD, GARDEN, KITCHEN_GARDEN, PADDOCK, WHEAT, VEG_GARDEN, ...PARCELS.map((p) => p.rect)]) if (overlaps(r, bb, 1.5)) return false;
    for (const [wx, wz, r] of [POND, LAKE]) if (clearOf(bb, wx, wz, r + 2.5)) return false;
    if (clearOf(bb, ...FARM_VIDEOTRON.pos, 4) || clearOf(bb, ...HILL_WINDMILL, 5) || clearOf(bb, ...BACK_WINDMILL, 5)) return false;
    for (let x = bb[0]; x <= bb[2]; x += 1) if (Math.abs(riverZ(x) - (bb[1] + bb[3]) / 2) < RIVER_HALF_WIDTH + 2 + (bb[3] - bb[1]) / 2) return false;
    return offRoads(bb, onRoad);
  };
  placed.push(BEEKEEPER_HOUSE); // its path is the spur road from the back lane
  const walks = lineRoads(HAMLET_ROADS, HAMLET_POOL, placed, countryFit, 77, [4, 8]);
  return { placed, walks };
}

const LAYOUT = layout();
export const BUILDINGS: Building[] = LAYOUT.placed;
/** Little dirt paths from every country house door to its road. */
export const WALKWAYS: Road[] = LAYOUT.walks;

function box(b: Building): Collider {
  const [hx, hz] = buildingHalf(b);
  return [b.pos[0] - hx, b.pos[1] - hz, b.pos[0] + hx, b.pos[1] + hz];
}

export const SHOPS = BUILDINGS.filter((b) => b.kind === "shop");

/* ------------------------------------------------------------ colliders */

/** Axis-aligned solid boxes the avatar cannot walk through (x0, z0, x1, z1). */
export type Collider = [number, number, number, number];

export function farmColliders(farm: FarmDef): Collider[] {
  const [cx, cz] = farm.center;
  const hx = cx + HOUSE_OFFSET[0], hz = cz + HOUSE_OFFSET[1];
  const [wx, wz] = farmWell(farm);
  const boxes: Collider[] = [[hx - 3.2, hz - 2.4, hx + 3.2, hz + 3.1], [wx - 1, wz - 0.8, wx + 1, wz + 0.8]];
  if (farm.theme === "home") boxes.push([cx + 3.2, cz - 10.4, cx + 9.6, cz - 4.8], [cx + 5.4, cz - 4.4, cx + 7.8, cz - 1]); // barn, tractor
  if (farm.theme === "mill") boxes.push([cx + 4.4, cz - 9.6, cx + 8.6, cz - 5.6]); // windmill base
  if (farm.theme === "ranch") boxes.push([cx + 5.2, cz - 9.6, cx + 7.8, cz - 5.6]); // tractor
  return boxes;
}

function wallColliders({ walls, towers }: ReturnType<typeof ring>): Collider[] {
  return [
    ...walls.map(({ x, z, rotY, stretch }): Collider => {
      const h = (WALL_LEN * stretch) / 2;
      return rotY === 0 ? [x - h, z - WALL_HALF, x + h, z + WALL_HALF] : [x - WALL_HALF, z - h, x + WALL_HALF, z + h];
    }),
    ...towers.map(([x, z]): Collider => [x - TOWER / 2, z - TOWER / 2, x + TOWER / 2, z + TOWER / 2]),
  ];
}

/** The gate arch is solid except for the opening in the middle. */
function gateColliders(): Collider[] {
  return TOWN_GATES.flatMap(({ pos: [x, z], rotY }) => {
    const alongX = Math.abs(Math.sin(rotY)) < 0.5;
    return [-1, 1].map((s): Collider => {
      const a = s * (GATE_OPENING + GATE_WIDTH / 2) / 2, h = (GATE_WIDTH / 2 - GATE_OPENING) / 2;
      return alongX ? [x + a - h, z - WALL_HALF - 0.8, x + a + h, z + WALL_HALF + 0.8] : [x - WALL_HALF - 0.8, z + a - h, x + WALL_HALF + 0.8, z + a + h];
    });
  });
}


export const VILLAGE_COLLIDERS: Collider[] = [
  [HILL_WINDMILL[0] - 2.3, HILL_WINDMILL[1] - 1.2, HILL_WINDMILL[0] + 2.3, HILL_WINDMILL[1] + 1.2],
  [BACK_WINDMILL[0] - 2.2, BACK_WINDMILL[1] - 2.2, BACK_WINDMILL[0] + 2.2, BACK_WINDMILL[1] + 2.2],
  [SHIPPING_BIN[0] - 0.6, SHIPPING_BIN[1] - 0.45, SHIPPING_BIN[0] + 0.6, SHIPPING_BIN[1] + 0.45],
  ...[VIDEOTRON, FARM_VIDEOTRON].map(({ pos: [x, z] }): Collider => [x - 3.2, z - 3.2, x + 3.2, z + 3.2]),
  ...BUILDINGS.map(box),
  ...wallColliders(TOWN_WALL),
  ...gateColliders(),
  ...wallColliders(BORDER_WALL),
];

/** Ponds and the lake: circles you cannot walk into (the jetty is the exception). */
export const WATERS: [number, number, number][] = [POND, LAKE];

const SOLIDS: Collider[] = [...FARMS.flatMap(farmColliders), ...VILLAGE_COLLIDERS];

/* ---------------------------------------------------------------- zones */

const inRect = (x: number, z: number, [x0, z0, x1, z1]: readonly number[], m: number) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
export const inTown = (x: number, z: number, margin = 0) => inRect(x, z, TOWN, margin);

/** Is (x, z) on a bare surface (roads, paving, yards)? Grass is not grown there. */
export function isDirt(x: number, z: number, margin = 0): boolean {
  if (onAnyPath(x, z, margin) || onPaving(x, z, margin)) return true;
  if (inRect(x, z, WHEAT, margin) || inRect(x, z, VEG_GARDEN, margin)) return true; // tilled fields
  for (const p of PARCELS) if (inRect(x, z, p.rect, margin - 0.6)) return true; // parcel beds: no grass or flowers poking through
  for (const f of FARMS) {
    const [cx, cz] = f.center;
    if (inRect(x, z, [cx - 3.2, cz - 1.6, cx + 6.2, cz + 6.6], margin)) return true;
    if (inRect(x, z, [cx - 7.5, cz - 4.6, cx - 3.5, cz - 1.6], margin)) return true;
  }
  return false;
}

/** Can a tree go here (outside every farm, the town, landmarks and paths)? */
export function isWild(x: number, z: number, margin = 0): boolean {
  const edge = WORLD_HALF - WALL_HALF - 1;
  if (Math.abs(x) > edge || Math.abs(z) > edge) return false;
  if (isDirt(x, z, 1 + margin)) return false;
  for (const f of FARMS) {
    if (Math.abs(x - f.center[0]) < 12 + margin && Math.abs(z - (f.center[1] + FARM_RING.dz)) < 12 + margin) return false;
  }
  if (inTown(x, z, WALL_HALF + 2 + margin)) return false;
  for (const [wx, wz, r] of WATERS) if (Math.hypot(x - wx, z - wz) < r + 2 + margin) return false;
  for (const r of [PASTURE, ORCHARD, PADDOCK, GARDEN, KITCHEN_GARDEN, ...PARCELS.map((p) => p.rect)]) if (inRect(x, z, r, 1 + margin)) return false;
  if (Math.hypot(x - HILL_WINDMILL[0], z - HILL_WINDMILL[1]) < 5 + margin) return false;
  if (Math.hypot(x - BACK_WINDMILL[0], z - BACK_WINDMILL[1]) < 5 + margin) return false;
  if (inRiver(x, z, 1.2 + margin)) return false;
  const m = 1.5 + margin;
  return !SOLIDS.some(([x0, z0, x1, z1]) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m);
}

/** Ground footprints where grass must not poke through (buildings, walls, water). */
export function isBlocked(x: number, z: number): boolean {
  for (const [wx, wz, r] of WATERS) if (Math.hypot(x - wx, z - wz) < r + 0.6) return true;
  if (inRiver(x, z, 0.3)) return true;
  return SOLIDS.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
}

/* --------------------------------------------------------------- places */

/** Destinations you can pin on the map (positions are where the road meets them). */
export interface Place { id: string; name: string; icon: string; pos: [number, number] }
export const PLACES: Place[] = [
  { id: "home", name: "Your Homestead", icon: "🏡", pos: [0, -42] },
  { id: "bin", name: "Shipping Bin", icon: "📦", pos: [SHIPPING_BIN[0], SHIPPING_BIN[1] + 1.4] },
  ...FARMS.filter((f) => f.id !== "player").map((f): Place => ({ id: f.id, name: f.name, icon: "🌾", pos: f.route[0] })),
  { id: "square", name: "Festival Square", icon: "🎪", pos: [4, 22] },
  { id: "store", name: "General Store", icon: "🛒", pos: STORE_COUNTER },
  { id: "inn", name: "Inn", icon: "🍺", pos: [18, 24] },
  { id: "smith", name: "Blacksmith", icon: "⚒️", pos: [-18, 24] },
  { id: "clinic", name: "Clinic", icon: "🩺", pos: [-18, 20] },
  { id: "bakery", name: "Bakery", icon: "🥖", pos: [2.2, 40] },
  { id: "library", name: "Library", icon: "📚", pos: [-2.2, 40] },
  { id: "chapel", name: "Chapel", icon: "⛪", pos: [-14, 47.4] },
  { id: "fair", name: "Pumpkin Fair", icon: "🎃", pos: [32.5, 58] },
  { id: "lake", name: "Lake Jetty", icon: "🎣", pos: [29.5, 86] },
  { id: "pond", name: "Duck Pond", icon: "🦆", pos: [-36, -46.5] },
  { id: "windmill", name: "Windmill Hill", icon: "🌬️", pos: [-80, 38] },
  { id: "pasture", name: "Sheep Pasture", icon: "🐑", pos: [70, 37] },
  { id: "beekeeper", name: "Beekeeper's House", icon: "🐝", pos: [17.5, -84] },
  ...PARCELS.map((p): Place => ({ id: `parcel-${p.id}`, name: p.name, icon: "🪧", pos: parcelGate(p) })),
];

/** Where the travelling peddler parks his cart on day 5: just outside your front gate. */
export const PEDDLER_SPOT: [number, number] = [4.4, -39.6];

/** Middle of the gap left in a parcel's fence on its gate side. */
export function parcelGate({ rect: [x0, z0, x1, z1], gate }: Parcel): [number, number] {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  return gate === "n" ? [cx, z0 - 0.8] : gate === "s" ? [cx, z1 + 0.8] : gate === "w" ? [x0 - 0.8, cz] : [x1 + 0.8, cz];
}
export const PLACE_BY_ID = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<string, Place>;
