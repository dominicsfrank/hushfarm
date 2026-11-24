/**
 * Procedural voxel models for Hushfarm.
 *
 * Each builder returns a VoxelGrid (or a few, for animated / glowing parts).
 * Geometries are memoised by key so every farm reuses the same buffers.
 * Buildings, characters and animals come from the CC0 BlockImagine GLB pack
 * (see `src/three/assets.ts`); these cover crops, defenses and FHE props.
 */
import * as THREE from "three";
import { VoxelGrid, hash3, rng } from "./voxel";

const cache = new Map<string, unknown>();
export function memo<T>(key: string, build: () => T): T {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key) as T;
}

const shade = (hex: number, f: number) => new THREE.Color(hex).multiplyScalar(f).getHex();

/* ---------------------------------------------------------------- palette */
export const PAL = {
  stone: 0x8a8580,
  stoneDark: 0x6c6862,
  woodDark: 0x5a3a1f,
  wood: 0x8b5a2b,
  woodLight: 0xb07a43,
  glass: 0xffd47a,
  soil: 0x4a2e1a,
  soilDark: 0x3a2213,
  soilEdge: 0x6b4426,
  leaf: [0x4f9d3a, 0x5fb246, 0x3f8a32, 0x6cc04f],
  carrot: 0xf07f1d,
  pumpkin: 0xf28c1c,
  gold: 0xffc928,
  white: 0xf3efe6,
};

/** Round leafy tree or pine. Size 0.2. */
export function tree(variant: number) {
  return memo(`tree-${variant}`, () => {
    const g = new VoxelGrid();
    const r = rng(variant * 977 + 13);
    const bark = 0x6b4226;
    const trunkH = 5 + Math.floor(r() * 3);
    g.box(0, 0, 0, 1, trunkH, 1, (x, y, z) => (hash3(x, y, z, variant) > 0.5 ? bark : shade(bark, 0.8)));
    if (variant % 4 === 3) {
      // pine: stacked shrinking squares
      const greens = [0x2f6b3a, 0x3a7d44, 0x285e33];
      let y = 3;
      for (let rad = 5; rad >= 1; rad--) {
        for (let layer = 0; layer < 2; layer++, y++)
          g.box(-rad + 1, y, -rad + 1, rad, y, rad, (x, yy, z) =>
            Math.abs(x - 0.5) + Math.abs(z - 0.5) > rad + 1.5 ? null : greens[Math.floor(hash3(x, yy, z, 5) * 3)]);
      }
      g.box(0, y, 0, 1, y + 1, 1, greens[0]);
    } else {
      const rad = 3.6 + r() * 1.6;
      const cy = trunkH + rad - 1;
      const apples = variant % 4 === 1;
      for (let x = -6; x <= 7; x++)
        for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++)
          for (let z = -6; z <= 7; z++) {
            const dx = x - 0.5, dy = (y - cy) * 1.15, dz = z - 0.5;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d > rad + hash3(x, y, z, variant) * 0.9) continue;
            const h = hash3(x, y, z, variant + 1);
            let c = PAL.leaf[Math.floor(h * 4)];
            if (y > cy + rad * 0.4) c = shade(c, 1.15);
            if (apples && h > 0.93 && d > rad - 1.2) c = 0xd7263d;
            g.set(x, y, z, c);
          }
    }
    return g.toGeometry({ size: 0.2 });
  });
}

/* ----------------------------------------------------------------- farming */

/** Raised soil bed with furrows. Size 0.1, ~1.7 units square. */
export function soilBed() {
  return memo("bed", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 16, 1, 16, (x, y, z) => {
      const edge = x === 0 || x === 16 || z === 0 || z === 16;
      if (edge) return hash3(x, y, z) > 0.5 ? PAL.soilEdge : shade(PAL.soilEdge, 0.85);
      if (y === 1 && z % 4 === 0) return null; // furrows
      return z % 4 === 1 ? PAL.soilDark : PAL.soil;
    });
    return g.toGeometry({ size: 0.1, jitter: 0.12 });
  });
}

const PLANT_SPOTS: [number, number][] = [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]];

export function carrotPatch() {
  return memo("carrots", () => {
    const g = new VoxelGrid();
    for (const [px, pz] of PLANT_SPOTS.slice(0, 4)) {
      g.box(px, 0, pz, px + 1, 0, pz + 1, PAL.carrot);
      const leaves: [number, number, number][] = [[0, 1, 0], [1, 1, 1], [0, 2, 0], [1, 2, 1], [-1, 2, 0], [2, 3, 1], [0, 3, -1], [1, 3, 2], [-1, 3, 1], [1, 4, 0], [0, 4, 1]];
      for (const [dx, dy, dz] of leaves) g.set(px + dx, dy, pz + dz, PAL.leaf[(dx + dy + dz + 4) % 4]);
    }
    return g.toGeometry({ size: 0.1, anchor: "none" });
  });
}

export function goldenPlant() {
  return memo("golden", () => {
    const g = new VoxelGrid();
    g.box(7, 0, 7, 8, 5, 8, 0x8bc34a);
    const leaves: [number, number, number][] = [[5, 3, 7], [4, 4, 7], [10, 3, 8], [11, 4, 8], [7, 4, 5], [7, 5, 4], [8, 3, 10], [8, 4, 11]];
    for (const [x, y, z] of leaves) g.set(x, y, z, 0x9ccc65);
    for (let x = 5; x <= 10; x++)
      for (let y = 6; y <= 10; y++)
        for (let z = 5; z <= 10; z++) {
          const d = (x - 7.5) ** 2 + (y - 8) ** 2 * 1.3 + (z - 7.5) ** 2;
          if (d < 8) g.set(x, y, z, hash3(x, y, z) > 0.3 ? PAL.gold : 0xfff176);
        }
    return g.toGeometry({ size: 0.1, anchor: "none" });
  });
}

/** Generic sprout: what neighbours see on any planted plot. */
export function sprouts() {
  return memo("sprouts", () => {
    const g = new VoxelGrid();
    for (const [px, pz] of PLANT_SPOTS) {
      g.set(px, 0, pz, 0x6aa84f);
      g.set(px, 1, pz, 0x7cc35a);
      g.set(px - 1, 2, pz, 0x8fd16a);
      g.set(px + 1, 2, pz, 0x8fd16a);
    }
    return g.toGeometry({ size: 0.1, anchor: "none" });
  });
}

export function decoySign() {
  return memo("decoy", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 1, 8, 1, PAL.woodDark);
    g.box(-4, 8, 0, 5, 15, 1, PAL.woodLight);
    const q = ["..XXX..", ".X...X.", ".....X.", "...XX..", "...X...", ".......", "...X..."];
    q.forEach((row, i) => [...row].forEach((ch, j) => ch === "X" && g.set(-3 + j, 15 - i, 2, 0x2b1d14)));
    return g.toGeometry({ size: 0.075 });
  });
}

/** Floating FHE padlock. Size 0.06. */
export function padlock() {
  return memo("padlock", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 8, 6, 3, (x, y) => (y === 6 || x === 0 ? 0xffe082 : y === 0 || x === 8 ? 0xd99a1c : PAL.gold));
    for (const z of [-1, 4]) { g.box(4, 3, z, 4, 4, z, 0x4a2c00); g.set(4, 2, z, 0x4a2c00); }
    for (const x of [1, 2, 6, 7]) g.box(x, 7, 1, x, 9, 2, 0xe9edf2);
    g.box(1, 10, 1, 7, 11, 2, 0xe9edf2);
    g.box(3, 10, 1, 5, 10, 2, () => null); // round the arch
    return g.toGeometry({ size: 0.055, anchor: "center", jitter: 0.03 });
  });
}

export function lanternPost() {
  return memo("lantern", () => {
    const post = new VoxelGrid();
    const glass = new VoxelGrid();
    post.box(0, 0, 0, 1, 22, 1, PAL.woodDark);
    post.box(-1, 23, -1, 2, 23, 2, 0x3a3a3a);
    post.box(-1, 28, -1, 2, 28, 2, 0x3a3a3a);
    post.box(0, 29, 0, 1, 29, 1, 0x3a3a3a);
    for (const [x, z] of [[-1, -1], [2, -1], [-1, 2], [2, 2]]) post.box(x, 24, z, x, 27, z, 0x3a3a3a);
    glass.box(0, 24, -1, 1, 27, 2, PAL.glass);
    glass.box(-1, 24, 0, 2, 27, 1, PAL.glass);
    return {
      post: post.toGeometry({ size: 0.1, anchor: "none" }),
      glass: glass.toGeometry({ size: 0.1, anchor: "none", jitter: 0 }),
    };
  });
}

/** Market stall with striped awning; `tone` picks the awning colour. */
export function stall(tone: number) {
  return memo(`stall-${tone}`, () => {
    const g = new VoxelGrid();
    g.box(0, 0, 8, 23, 8, 13, (x, y, z) => (y === 8 ? PAL.woodLight : hash3(x, y, z) > 0.5 ? PAL.wood : shade(PAL.wood, 0.85)));
    for (const [x, z] of [[0, 0], [23, 0], [0, 13], [23, 13]]) g.box(x, 0, z, x, 22, z, PAL.woodDark);
    for (let k = 0; k < 16; k++) {
      const y = 25 - Math.floor(k / 3);
      g.box(-1, y, -1 + k, 24, y, -1 + k, (x) => (Math.floor((x + 1) / 3) % 2 ? tone : PAL.white));
    }
    // produce crates on the counter
    const goods = [PAL.pumpkin, PAL.carrot, 0x7cb342, 0xd7263d];
    goods.forEach((c, i) => {
      const x0 = 1 + i * 6;
      g.box(x0, 9, 9, x0 + 4, 10, 12, PAL.wood);
      g.box(x0 + 1, 11, 10, x0 + 3, 11, 11, c);
      g.set(x0 + 2, 12, 10, c);
    });
    return g.toGeometry({ size: 0.1 });
  });
}

export function signboard() {
  return memo("signboard", () => {
    const g = new VoxelGrid();
    for (const x of [0, 33]) g.box(x, 0, 0, x + 1, 26, 1, PAL.woodDark);
    g.box(0, 10, 0, 35, 25, 0, (x, y) => (y % 3 === 0 ? shade(PAL.wood, 0.8) : hash3(x, y, 0) > 0.5 ? PAL.wood : shade(PAL.wood, 0.92)));
    g.box(-1, 26, -1, 36, 26, 1, PAL.woodDark);
    return g.toGeometry({ size: 0.1 });
  });
}

export function barrel() {
  return memo("barrel", () => {
    const g = new VoxelGrid();
    for (let x = -3; x <= 3; x++)
      for (let z = -3; z <= 3; z++)
        if (x * x + z * z <= 10) g.box(x, 0, z, x, 8, z, (_x, y) => (y === 1 || y === 7 ? 0x4a4a4a : PAL.wood));
    return g.toGeometry({ size: 0.1 });
  });
}


/* --------------------------------------------------------- village extras */

/**
 * Timber-framed village shop with a striped awning over the front (+z).
 * Size 0.25 => 6 x 4.75 units. Windows go on the glow grid so they light up at night.
 */
export function shop(wall: number, roof: number, awning: number) {
  return memo(`shop-${wall}-${roof}-${awning}`, () => {
    const g = new VoxelGrid();
    const glow = new VoxelGrid();
    const W = 24, D = 19, H = 11;
    g.box(0, 0, 0, W - 1, 1, D - 1, (x, y, z) => (hash3(x, y, z, 2) > 0.5 ? PAL.stone : PAL.stoneDark));
    for (let y = 2; y <= H; y++)
      for (let x = 0; x < W; x++)
        for (let z = 0; z < D; z++) {
          if (x > 0 && x < W - 1 && z > 0 && z < D - 1) continue;
          const beam = x % 6 === 0 || z % 6 === 0 || y === 7 || y === H || x === W - 1 || z === D - 1;
          g.set(x, y, z, beam ? PAL.woodDark : shade(wall, 0.94 + hash3(x, y, z) * 0.08));
        }
    // door + shop windows (front)
    g.box(10, 2, D - 1, 13, 7, D - 1, (x, y) => (x === 13 && y === 5 ? PAL.gold : shade(PAL.wood, 0.85)));
    for (const x0 of [2, 15]) {
      g.box(x0, 3, D - 1, x0 + 6, 6, D - 1, PAL.woodDark);
      glow.box(x0 + 1, 4, D - 1, x0 + 5, 6, D - 1, (x) => (x === x0 + 3 ? shade(PAL.glass, 0.8) : PAL.glass));
      for (let x = x0 + 1; x <= x0 + 5; x++) for (let y = 4; y <= 6; y++) g.remove(x, y, D - 1);
    }
    // upper windows on the sides
    for (const x of [0, W - 1]) {
      glow.box(x, 8, 7, x, 9, 10, PAL.glass);
      for (let z = 7; z <= 10; z++) for (let y = 8; y <= 9; y++) g.remove(x, y, z);
    }
    // striped awning sloping out over the shop front
    for (let k = 0; k < 4; k++)
      g.box(1, 9 - k, D + k, W - 2, 9 - k, D + k, (x) => (Math.floor(x / 2) % 2 ? awning : PAL.white));
    // sign board above the door
    g.box(8, 8, D, 15, 9, D, PAL.wood);
    gableRoof(g, W, D, H, roof, wall);
    g.box(18, H + 1, 4, 19, H + 11, 5, (x, y, z) => (hash3(x, y, z, 6) > 0.4 ? PAL.stone : PAL.stoneDark));
    const offset = new THREE.Vector3((-W / 2) * 0.25, 0, (-D / 2) * 0.25);
    return {
      main: g.toGeometry({ size: 0.25, anchor: "none" }),
      glow: glow.toGeometry({ size: 0.25, anchor: "none", jitter: 0 }),
      offset,
      /** Chimney top in local coordinates (for smoke). */
      chimney: new THREE.Vector3(18.5 * 0.25, (H + 12) * 0.25, 4.5 * 0.25).add(offset),
    };
  });
}

/** Gable roof along x over a W x D box whose walls end at height H (shared by shops and cottages). */
function gableRoof(g: VoxelGrid, W: number, D: number, H: number, roof: number, gable: number) {
  for (let k = 0; k <= Math.ceil(D / 2) + 1; k++) {
    const y = H + 1 + k, z0 = -1 + k, z1 = D - k;
    if (z0 > z1) break;
    for (let x = -1; x <= W; x++) {
      const c = (x + k) % 3 === 0 ? shade(roof, 0.8) : roof;
      g.set(x, y, z0, c);
      g.set(x, y, z1, c);
      if (z1 - z0 <= 1) for (let z = z0; z <= z1; z++) g.set(x, y, z, shade(roof, 0.7));
    }
    for (let z = z0 + 1; z < z1; z++) {
      g.set(0, y, z, gable);
      g.set(W - 1, y, z, gable);
    }
  }
}

export const COTTAGE_LOOKS = [
  { wall: 0xf3e9d2, roof: 0xb5452f, timber: true },
  { wall: 0xe8c9a0, roof: 0x3d6fb3, timber: false },
  { wall: 0xd8e8c8, roof: 0x8c4a2f, timber: true },
  { wall: 0xf2d0d0, roof: 0x5a5a64, timber: false },
  { wall: 0xcfd8e3, roof: 0x4f7a3a, timber: true },
  { wall: 0xf6e3b4, roof: 0x7a4a8c, timber: false },
];

/** Villager cottage (5 x 4 units): door and flower boxes on the +z front, smoking chimney. Size 0.25. */
export function cottage(variant: number) {
  return memo(`cottage-${variant}`, () => {
    const { wall, roof, timber } = COTTAGE_LOOKS[variant % COTTAGE_LOOKS.length];
    const g = new VoxelGrid();
    const glow = new VoxelGrid();
    const W = 20, D = 16, H = 9;
    g.box(0, 0, 0, W - 1, 1, D - 1, (x, y, z) => (hash3(x, y, z, 3) > 0.5 ? PAL.stone : PAL.stoneDark));
    for (let y = 2; y <= H; y++)
      for (let x = 0; x < W; x++)
        for (let z = 0; z < D; z++) {
          if (x > 0 && x < W - 1 && z > 0 && z < D - 1) continue;
          const corner = (x === 0 || x === W - 1) && (z === 0 || z === D - 1);
          const beam = timber && (x % 5 === 0 || z % 5 === 0 || y === 6 || y === H);
          g.set(x, y, z, corner || beam ? PAL.woodDark : shade(wall, 0.94 + hash3(x, y, z) * 0.08));
        }
    // door with a little step and a porch light
    g.box(9, 2, D - 1, 10, 6, D - 1, (x, y) => (x === 10 && y === 4 ? PAL.gold : shade(PAL.wood, 0.85)));
    g.box(8, 1, D, 11, 1, D, PAL.stone);
    glow.box(12, 6, D, 12, 6, D, PAL.glass);
    // windows with flower boxes
    const flowers = [0xff5d8f, 0xffd166, 0xffffff, 0xc77dff];
    for (const x0 of [3, 14]) {
      for (let x = x0; x <= x0 + 2; x++) for (let y = 4; y <= 5; y++) g.remove(x, y, D - 1);
      glow.box(x0, 4, D - 1, x0 + 2, 5, D - 1, PAL.glass);
      g.box(x0 - 1, 3, D, x0 + 3, 3, D, PAL.wood);
      for (let x = x0 - 1; x <= x0 + 3; x++) g.set(x, 4, D, hash3(x, variant, 1) > 0.4 ? flowers[(x + variant) % 4] : PAL.leaf[x % 4]);
    }
    for (const x of [0, W - 1]) {
      for (let z = 6; z <= 9; z++) for (let y = 4; y <= 5; y++) g.remove(x, y, z);
      glow.box(x, 4, 6, x, 5, 9, PAL.glass);
    }
    gableRoof(g, W, D, H, roof, wall);
    g.box(4, H + 1, 3, 5, H + 9, 4, (x, y, z) => (hash3(x, y, z, 6) > 0.4 ? PAL.stone : PAL.stoneDark));
    const offset = new THREE.Vector3((-W / 2) * 0.25, 0, (-D / 2) * 0.25);
    return {
      main: g.toGeometry({ size: 0.25, anchor: "none" }),
      glow: glow.toGeometry({ size: 0.25, anchor: "none", jitter: 0 }),
      offset,
      chimney: new THREE.Vector3(4.5 * 0.25, (H + 10) * 0.25, 3.5 * 0.25).add(offset),
    };
  });
}

/** Village chapel with a bell tower over the +z front door. 5 x 8 units, size 0.25. */
export function chapel() {
  return memo("chapel", () => {
    const g = new VoxelGrid();
    const glow = new VoxelGrid();
    const W = 20, D = 32, H = 14;
    const wall = 0xefe8dc, roof = 0x8c3b2e;
    g.box(0, 0, 0, W - 1, 1, D - 1, (x, y, z) => (hash3(x, y, z, 4) > 0.5 ? PAL.stone : PAL.stoneDark));
    g.box(0, 2, 0, W - 1, H, D - 1, (x, y, z) => {
      if (x > 0 && x < W - 1 && z > 0 && z < D - 1) return null;
      return (x === 0 || x === W - 1) && (z === 0 || z === D - 1) ? PAL.stone : shade(wall, 0.94 + hash3(x, y, z) * 0.08);
    });
    // roof ridge along z
    for (let k = 0; k <= W / 2; k++) {
      const y = H + 1 + k, x0 = -1 + k, x1 = W - k;
      if (x0 > x1) break;
      for (let z = -1; z <= D; z++) {
        const c = (z + k) % 3 === 0 ? shade(roof, 0.8) : roof;
        g.set(x0, y, z, c);
        g.set(x1, y, z, c);
      }
      for (let x = x0 + 1; x < x1; x++) g.set(x, y, 0, wall);
    }
    // tall stained-glass windows along both sides
    const stained = [0xff6b6b, 0xffd166, 0x6bc5ff, 0x9b7bff];
    for (const x of [0, W - 1])
      for (let z0 = 4; z0 < D - 10; z0 += 6) {
        for (let z = z0; z <= z0 + 1; z++) for (let y = 5; y <= 11; y++) g.remove(x, y, z);
        glow.box(x, 5, z0, x, 11, z0 + 1, (_x, y, z) => stained[(y + z) % 4]);
      }
    // bell tower over the entrance
    const tz0 = D - 8, tz1 = D - 1;
    g.box(6, 2, tz0, 13, 30, tz1, (x, y, z) => {
      if (x > 6 && x < 13 && z > tz0 && z < tz1) return null;
      if (y >= 24 && y <= 28 && ((x > 7 && x < 12) || (z > tz0 + 1 && z < tz1 - 1))) return null; // belfry openings
      return y === 23 || y === 29 ? PAL.stoneDark : shade(wall, 0.92 + hash3(x, y, z) * 0.1);
    });
    g.box(9, 25, tz0 + 3, 10, 27, tz0 + 4, PAL.gold); // the bell
    for (let k = 0; k < 9; k++) g.box(6 + Math.ceil(k / 2), 31 + k, tz0 + Math.ceil(k / 2), 13 - Math.ceil(k / 2), 31 + k, tz1 - Math.ceil(k / 2), roof);
    g.box(9, 40, tz0 + 3, 10, 42, tz0 + 4, PAL.gold);
    // big double door + rose window
    g.box(8, 2, D - 1, 11, 9, D - 1, (x, y) => (y === 9 && (x === 8 || x === 11) ? null : (x === 9 || x === 10) && y === 6 ? PAL.gold : shade(PAL.wood, 0.8)));
    for (let x = 8; x <= 11; x++) for (let y = 15; y <= 18; y++) g.remove(x, y, D - 1);
    glow.box(8, 15, D - 1, 11, 18, D - 1, (x, y) => stained[(x + y) % 4]);
    g.box(7, 1, D, 12, 1, D + 1, PAL.stone);
    const offset = new THREE.Vector3((-W / 2) * 0.25, 0, (-D / 2) * 0.25);
    return {
      main: g.toGeometry({ size: 0.25, anchor: "none" }),
      glow: glow.toGeometry({ size: 0.25, anchor: "none", jitter: 0 }),
      offset,
    };
  });
}

/** 2.5-unit clipped hedge segment (village wall), centred like a fence piece. Size 0.1. */
export function hedge() {
  return memo("hedge", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 24, 11, 8, (x, y, z) => {
      if (y === 11 && hash3(x, y, z, 9) > 0.7) return null;
      const h = hash3(x, y, z, 2);
      if (h > 0.97 && y > 4) return [0xff5d8f, 0xffffff, 0xffd166][Math.floor(hash3(z, x, y) * 3)];
      return PAL.leaf[Math.floor(h * 4)];
    });
    return g.toGeometry({ size: 0.1 });
  });
}

/** Village gate: stone pillars with lanterns and a timber beam carrying a sign. Spans x, size 0.1. */
export function gateArch() {
  return memo("gate-arch", () => {
    const g = new VoxelGrid();
    const glow = new VoxelGrid();
    for (const x0 of [-24, 19]) {
      g.box(x0, 0, -2, x0 + 4, 30, 2, (x, y, z) => (y % 6 === 0 ? PAL.stoneDark : hash3(x, y, z, 5) > 0.5 ? PAL.stone : 0x9e9a93));
      g.box(x0 - 1, 31, -3, x0 + 5, 31, 3, PAL.stoneDark);
      glow.box(x0 + 1, 32, -1, x0 + 3, 34, 1, PAL.glass);
      g.box(x0 + 1, 35, -1, x0 + 3, 35, 1, 0x3a3a3a);
    }
    g.box(-26, 27, -1, 26, 29, 1, PAL.woodDark);
    g.box(-13, 30, 0, 13, 38, 0, (x, y) => (y === 30 || y === 38 || x === -13 || x === 13 ? PAL.woodDark : hash3(x, y, 0) > 0.5 ? PAL.wood : PAL.woodLight));
    return {
      main: g.toGeometry({ size: 0.1, anchor: "none" }),
      glow: glow.toGeometry({ size: 0.1, anchor: "none", jitter: 0 }),
    };
  });
}

/** Plank jetty on posts, `length` units along +x and 2 units wide, deck at y = 0.3. Size 0.1. */
export function dock(length: number) {
  return memo(`dock-${length}`, () => {
    const g = new VoxelGrid();
    const L = Math.round(length * 10);
    g.box(0, 2, 0, L - 1, 2, 19, (x, _y, z) => (x % 5 === 4 ? null : hash3(x, 2, z) > 0.5 ? PAL.woodLight : PAL.wood));
    for (let x = 0; x < L; x += 16) for (const z of [0, 18]) g.box(x, -4, z, x + 1, 6, z + 1, PAL.woodDark);
    g.box(L - 4, 3, 2, L - 2, 5, 4, PAL.woodDark); // mooring bollard
    return g.toGeometry({ size: 0.1, anchor: "none" });
  });
}

/** Little wooden rowboat with oars, bow towards +x. Size 0.1. */
export function rowboat() {
  return memo("rowboat", () => {
    const g = new VoxelGrid();
    for (let x = 0; x < 28; x++) {
      const half = Math.round(6 * Math.sin((Math.min(x, 27) / 27) * Math.PI * 0.9 + 0.15));
      for (let z = -half; z <= half; z++) {
        g.set(x, 0, z, PAL.woodDark);
        if (Math.abs(z) === half) g.box(x, 1, z, x, 4, z, x % 6 === 0 ? PAL.woodDark : 0x2f6fa8);
      }
    }
    g.box(8, 3, -5, 9, 3, 5, PAL.woodLight);
    g.box(17, 3, -4, 18, 3, 4, PAL.woodLight);
    for (const z of [-9, 9]) g.box(4, 4, z, 20, 4, z, PAL.wood);
    return g.toGeometry({ size: 0.1 });
  });
}

/** Lidded wooden shipping bin with a gold coin sign (crops dropped here sell overnight). Size 0.1. */
export function shippingBin() {
  return memo("shipping-bin", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 11, 7, 8, (x, y, z) => (x === 0 || x === 11 || z === 0 || z === 8 || y === 0 ? (y % 3 === 0 ? PAL.woodDark : hash3(x, y, z) > 0.5 ? PAL.wood : PAL.woodLight) : null));
    g.box(-1, 8, -1, 12, 8, 9, (x) => (x % 3 === 0 ? PAL.woodDark : PAL.woodLight)); // lid
    g.box(4, 3, 9, 7, 6, 9, PAL.gold); // coin sign on the front
    g.box(5, 4, 10, 6, 5, 10, shade(PAL.gold, 0.7));
    return g.toGeometry({ size: 0.1 });
  });
}

/** Grandpa's letter: folded paper with a red wax seal, held at its bottom edge. Size 0.03. */
export function letter() {
  return memo("letter", () => {
    const g = new VoxelGrid();
    g.box(-5, 0, 0, 5, 13, 0, (x, y) => (y === 13 || Math.abs(x) === 5 ? 0xe6dcc4 : y % 3 === 1 && Math.abs(x) < 4 && y > 2 && y < 12 ? 0x8a7a62 : 0xf6f0e0));
    g.box(-1, 5, 1, 1, 7, 1, 0xb3261e); // the seal
    g.set(0, 6, 2, 0xd8433a);
    return g.toGeometry({ size: 0.03, anchor: "none" });
  });
}

/** Golden festival trophy cup on a plinth. Size 0.06. */
export function trophy() {
  return memo("trophy", () => {
    const g = new VoxelGrid();
    g.box(-4, 0, -4, 4, 2, 4, PAL.woodDark);
    g.box(-1, 3, -1, 1, 7, 1, PAL.gold);
    for (let y = 8; y <= 15; y++) {
      const r = y < 10 ? 3 : y < 14 ? 4 : 5;
      for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) if (x * x + z * z <= r * r && (y === 8 || x * x + z * z >= (r - 1) * (r - 1))) g.set(x, y, z, y % 4 === 0 ? shade(PAL.gold, 1.15) : PAL.gold);
    }
    for (const x of [-7, 7]) g.box(x, 10, 0, x, 14, 0, PAL.gold); // handles
    g.box(-6, 14, 0, -5, 14, 0, PAL.gold);
    g.box(5, 14, 0, 6, 14, 0, PAL.gold);
    g.box(-6, 10, 0, -5, 10, 0, PAL.gold);
    g.box(5, 10, 0, 6, 10, 0, PAL.gold);
    return g.toGeometry({ size: 0.06 });
  });
}

/** Arched plank bridge spanning `length` units along x, 3 units wide. Size 0.1. */
export function bridge(length: number) {
  return memo(`bridge-${length}`, () => {
    const g = new VoxelGrid();
    const L = Math.round(length * 10);
    for (let x = 0; x < L; x++) {
      const t = x / (L - 1);
      const y = Math.round(Math.sin(t * Math.PI) * 6);
      g.box(x, y, 0, x, y + 1, 29, (_x, _y, z) => (x % 4 === 0 ? PAL.woodDark : hash3(x, 0, z) > 0.5 ? PAL.woodLight : PAL.wood));
      for (const z of [0, 29]) {
        if (x % 8 === 0) g.box(x, y + 2, z, x, y + 9, z, PAL.woodDark);
        g.set(x, y + 9, z, PAL.wood);
        g.set(x, y + 5, z, PAL.woodLight);
      }
    }
    return g.toGeometry({ size: 0.1 });
  });
}

export function bench() {
  return memo("bench", () => {
    const g = new VoxelGrid();
    g.box(0, 4, 0, 17, 4, 5, (x) => (x % 3 ? PAL.woodLight : PAL.wood));
    g.box(0, 5, 0, 17, 9, 0, (x, y) => (y === 7 ? PAL.wood : y % 2 ? PAL.woodLight : null));
    for (const x of [1, 16]) { g.box(x, 0, 1, x, 3, 1, PAL.woodDark); g.box(x, 0, 4, x, 3, 4, PAL.woodDark); g.box(x, 4, 0, x, 9, 0, PAL.woodDark); }
    return g.toGeometry({ size: 0.1 });
  });
}

export function planter(seed: number) {
  return memo(`planter-${seed}`, () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 13, 3, 5, (x, y, z) => (x === 0 || x === 13 || z === 0 || z === 5 ? (y === 3 ? PAL.woodLight : PAL.wood) : y === 3 ? PAL.soil : null));
    const colors = [0xff5d8f, 0xffd166, 0xffffff, 0xc77dff, 0xff8c42];
    for (let x = 1; x <= 12; x++)
      for (let z = 1; z <= 4; z++) {
        const h = hash3(x, seed, z);
        g.set(x, 4, z, PAL.leaf[Math.floor(h * 4)]);
        if (h > 0.55) g.set(x, 5, z, colors[Math.floor(hash3(z, x, seed) * colors.length)]);
      }
    return g.toGeometry({ size: 0.1 });
  });
}

/** Crossroads signpost with three arrow boards. */
export function signpost() {
  return memo("signpost", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 1, 24, 1, PAL.woodDark);
    g.box(-6, 20, 0, 7, 22, 1, PAL.woodLight); g.box(8, 21, 0, 8, 21, 1, PAL.woodLight);
    g.box(0, 15, -6, 1, 17, 7, PAL.wood); g.box(0, 16, 8, 1, 16, 8, PAL.wood);
    g.box(-5, 10, 0, 6, 12, 1, PAL.woodLight); g.box(-6, 11, 0, -6, 11, 1, PAL.woodLight);
    return g.toGeometry({ size: 0.1 });
  });
}

/** Flat, blocky cloud slab (like the Cozy Farm trailer sky). Size 1. */
export function cloud(seed: number) {
  return memo(`cloud-${seed}`, () => {
    const g = new VoxelGrid();
    const r = rng(seed + 3);
    const parts = 2 + Math.floor(r() * 3);
    let x = 0;
    for (let p = 0; p < parts; p++) {
      const w = 4 + Math.floor(r() * 6), d = 3 + Math.floor(r() * 4), z = Math.floor(r() * 3) - 1;
      g.box(x, 0, z, x + w, 1, z + d, (_x, y) => (y === 0 ? 0xe6edf5 : 0xffffff));
      x += Math.floor(w * (0.5 + r() * 0.4));
    }
    return g.toGeometry({ size: 1, jitter: 0.01 });
  });
}

/** Little bird: body + one wing (mirrored at render time). Size 0.06. */
export function bird() {
  return memo("bird", () => {
    const body = new VoxelGrid();
    body.box(0, 0, 0, 1, 1, 4, 0x3b4252);
    body.set(0, 1, 5, 0x3b4252).set(1, 1, 5, 0x3b4252).set(0, 1, 6, 0xf2a03d).set(1, 1, 6, 0xf2a03d);
    body.box(0, 0, -2, 1, 0, -1, 0x2e3440);
    const wing = new VoxelGrid();
    wing.box(0, 0, 0, 4, 0, 2, 0x4c566a);
    wing.box(5, 0, 0, 6, 0, 1, 0x434c5e);
    return {
      body: body.toGeometry({ size: 0.06, anchor: "center" }),
      wing: wing.toGeometry({ size: 0.06, anchor: "none" }),
    };
  });
}

/* ------------------------------------------------------------ hand tools */

export type ToolKind = "hoe" | "can" | "hammer" | "lantern" | "basket" | "seeds" | "sickle";

/**
 * Hand-held tools, modelled with the grip at the origin and the business end
 * pointing along +z (forward). Size 0.05.
 */
export function handTool(kind: ToolKind) {
  return memo(`tool-${kind}`, () => {
    const g = new VoxelGrid();
    const glow = new VoxelGrid();
    const handle = (len: number) => g.box(0, 0, -2, 0, 0, len, (_x, _y, z) => (z % 5 === 0 ? PAL.woodDark : PAL.woodLight));
    switch (kind) {
      case "hoe":
        handle(22);
        g.box(-1, -4, 22, 1, 0, 23, 0x9aa3ad);
        g.box(-1, -4, 22, 1, -4, 23, 0xd8dee6);
        break;
      case "hammer":
        handle(12);
        g.box(-1, -3, 12, 1, 2, 15, 0x6f7780);
        g.box(-1, -3, 12, 1, -3, 15, 0xa7b0ba);
        break;
      case "can":
        g.box(-2, -6, 0, 2, -1, 6, 0x3d8fc6);
        g.box(-2, -1, 0, 2, -1, 6, 0x5aa9dd);
        g.box(0, 0, 1, 0, 1, 5, 0x2f6f9c); // handle loop
        for (let k = 0; k < 5; k++) g.set(0, -4 + k, 7 + k, 0x2f6f9c); // spout
        g.box(-1, 1, 11, 1, 2, 12, 0x2f6f9c);
        break;
      case "lantern":
        g.box(0, -1, 0, 0, 1, 0, 0x3a3a3a);
        g.box(-2, -7, -2, 2, -7, 2, 0x3a3a3a);
        g.box(-2, -2, -2, 2, -2, 2, 0x3a3a3a);
        for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) g.box(x, -6, z, x, -3, z, 0x3a3a3a);
        glow.box(-1, -6, -1, 1, -3, 1, PAL.glass);
        break;
      case "seeds": {
        // burlap seed pouch hanging from its tied neck, a few seeds peeking out
        const burlap = (x: number, y: number, z: number) => (hash3(x, y, z, 4) > 0.5 ? 0xc9a46a : 0xb48d55);
        g.box(-3, -9, -3, 3, -3, 3, (x, y, z) => (Math.abs(x) === 3 && Math.abs(z) === 3 ? null : burlap(x, y, z)));
        g.box(-2, -2, -2, 2, -2, 2, burlap);
        g.box(-1, -1, -1, 1, 0, 1, 0x7a4a24); // the tie
        g.box(-2, -7, 4, 2, -5, 4, 0x8a6a3e); // stitched label
        g.set(-1, -2, 0, 0xf0d26a);
        g.set(1, -2, 1, 0x7cb342);
        break;
      }
      case "sickle": {
        handle(6);
        const metal = 0xc9d1da, edge = 0xf1f5f9;
        for (let a = -Math.PI / 2; a < Math.PI * 0.85; a += 0.1) {
          const y = Math.round(4 + 4 * Math.sin(a)), z = Math.round(9 + 4 * Math.cos(a));
          g.set(0, y, z, metal);
          g.set(0, Math.round(4 + 3 * Math.sin(a)), Math.round(9 + 3 * Math.cos(a)), edge); // the sharp inner edge
        }
        g.box(0, -1, 6, 0, 0, 8, 0x6f7780); // ferrule
        break;
      }
      case "basket":
        g.box(-4, -9, -1, 4, -5, 5, (x, y, z) => ((x + y + z) % 2 ? 0xc8964f : 0xa8773a));
        g.box(-3, -5, 0, 3, -5, 4, () => null);
        g.box(-3, -4, 0, -1, -4, 2, PAL.carrot);
        g.box(1, -4, 1, 3, -3, 3, PAL.pumpkin);
        g.box(-2, -4, 3, 0, -4, 4, 0x7cb342);
        g.box(0, -4, -1, 0, 0, -1, 0xa8773a);
        g.box(0, -4, 5, 0, 0, 5, 0xa8773a);
        g.box(0, 0, -1, 0, 0, 5, 0xa8773a);
        break;
    }
    return {
      main: g.toGeometry({ size: 0.05, anchor: "none" }),
      glow: glow.size ? glow.toGeometry({ size: 0.05, anchor: "none", jitter: 0 }) : null,
    };
  });
}

/** Little red biplane (nose along +z). Propeller is separate so it can spin. Size 0.12. */
export function biplane() {
  return memo("biplane", () => {
    const g = new VoxelGrid();
    const red = 0xc0392b, cream = 0xf3e6c8, dark = 0x3a2a20;
    g.box(-2, 0, -14, 2, 3, 8, (_x, y, z) => (z > 4 ? cream : y === 3 && z > -2 && z < 2 ? dark : red)); // fuselage + cockpit
    g.box(-1, 1, -18, 1, 2, -15, red); // tail boom
    g.box(-14, -1, 1, 14, -1, 5, (x) => (Math.abs(x) > 12 ? cream : red)); // lower wing
    g.box(-15, 6, 0, 15, 6, 5, (x) => (Math.abs(x) > 13 ? cream : red)); // upper wing
    for (const x of [-10, 10]) for (const z of [1, 4]) g.box(x, 0, z, x, 5, z, dark); // struts
    g.box(-6, 2, -18, 6, 2, -16, red); // tailplane
    g.box(0, 3, -18, 0, 7, -15, cream); // fin
    for (const x of [-4, 4]) {
      g.box(x, -4, 4, x, -1, 4, dark); // landing gear
      g.box(x - 1, -6, 3, x, -5, 5, 0x222222); // wheel
    }
    const prop = new VoxelGrid();
    prop.box(-7, 0, 0, 7, 0, 0, 0x5a3a1f).box(0, -1, 0, 0, 1, 0, 0x444444);
    return {
      body: g.toGeometry({ size: 0.12, anchor: "center" }),
      prop: prop.toGeometry({ size: 0.12, anchor: "center", jitter: 0 }),
    };
  });
}

/* -------------------------------------------------------------- vehicles */

const hex = (c: string | number) => (typeof c === "number" ? c : new THREE.Color(c).getHex());
/** A wheel in the y/z plane: tyre ring, spokes or a solid hub. */
function wheel(g: VoxelGrid, cz: number, cy: number, r: number, w: number, spokes: boolean) {
  for (let y = -r; y <= r; y++)
    for (let z = -r; z <= r; z++) {
      const d = Math.hypot(y, z);
      if (d > r + 0.4) continue;
      const tyre = d > r - 1.1;
      const hub = d < 1.2;
      const spoke = spokes && (y === 0 || z === 0 || Math.abs(y) === Math.abs(z));
      if (!tyre && !hub && !spoke && spokes) continue;
      for (let x = -w; x <= w; x++) g.set(x, cy + y, cz + z, tyre ? 0x262626 : hub ? 0xd8dee6 : spokes ? 0xb8c0c8 : 0x9aa3ad);
    }
}
/** A straight tube of voxels between two (y, z) points at x. */
function tube(g: VoxelGrid, y0: number, z0: number, y1: number, z1: number, color: number, x0 = 0, x1 = 0) {
  const n = Math.ceil(Math.max(Math.abs(y1 - y0), Math.abs(z1 - z0)) * 1.5) + 1;
  for (let i = 0; i <= n; i++) {
    const y = Math.round(y0 + ((y1 - y0) * i) / n), z = Math.round(z0 + ((z1 - z0) * i) / n);
    for (let x = x0; x <= x1; x++) g.set(x, y, z, color);
  }
}

/**
 * Vintage scooter, front along +z, in the chosen paint: round rear cowl,
 * leg shield, chrome trim, a cream seat. Size 0.06 (seat top ~0.72, bars ~1.1).
 */
export function scooter(paint: string) {
  return memo(`scooter-${paint}`, () => {
    const g = new VoxelGrid();
    const body = hex(paint), dark = shade(body, 0.72), chrome = 0xd8dee6, seat = 0x6b3f22, deck = 0x3a3a3a;
    wheel(g, -10, 4, 4, 1, false);
    wheel(g, 11, 4, 4, 1, false);
    // rear cowl: a fat rounded body over the engine and back wheel
    for (let z = -15; z <= -2; z++)
      for (let y = 3; y <= 10; y++)
        for (let x = -5; x <= 5; x++) {
          const e = ((z + 8.5) / 6.8) ** 2 + ((y - 6.5) / 3.8) ** 2 + (x / 5.4) ** 2;
          if (e <= 1) g.set(x, y, z, y === 3 ? dark : body);
        }
    g.box(-4, 4, -16, 4, 4, -14, chrome); // rear bumper
    g.box(-1, 7, -16, 1, 8, -16, 0xd23b3b); // tail light
    g.box(-3, 11, -11, 3, 12, -2, seat); // saddle
    g.box(-3, 12, -11, 3, 12, -10, shade(seat, 1.2));
    g.box(-3, 3, -2, 3, 3, 7, deck); // floorboard
    for (let y = 3; y <= 15; y++) g.box(-4 + (y > 12 ? 1 : 0), y, 7 + Math.floor((y - 3) / 6), 4 - (y > 12 ? 1 : 0), y, 8 + Math.floor((y - 3) / 6), body); // leg shield
    g.box(-2, 6, 8, 2, 7, 15, body); // front fender
    g.box(-2, 7, 8, 2, 7, 15, shade(body, 1.12));
    g.box(-1, 8, 10, 1, 18, 11, dark); // steering column
    g.box(-7, 18, 9, 7, 19, 11, body); // handlebar housing
    g.box(-8, 18, 10, -7, 18, 10, 0x2a2a2a).box(7, 18, 10, 8, 18, 10, 0x2a2a2a); // grips
    g.box(-1, 16, 12, 1, 17, 12, 0xfff3b0); // headlamp
    g.box(-2, 15, 12, 2, 18, 12, (x, y) => (Math.abs(x) === 2 || y === 15 || y === 18 ? chrome : null));
    g.box(-6, 20, 10, -6, 22, 10, chrome).box(6, 20, 10, 6, 22, 10, chrome); // mirrors
    g.box(-6, 23, 10, -5, 23, 10, chrome).box(5, 23, 10, 6, 23, 10, chrome);
    g.box(-5, 7, -12, -5, 8, -5, chrome).box(5, 7, -12, 5, 8, -5, chrome); // side trim
    return g.toGeometry({ size: 0.06 });
  });
}

/** Village bicycle with a wicker basket of vegetables, front along +z. Size 0.05 (saddle ~0.95). */
export function bicycle(paint: string) {
  return memo(`bicycle-${paint}`, () => {
    const g = new VoxelGrid();
    const frame = hex(paint);
    const R = 7, AY = 7, REAR = -11, FRONT = 11;
    wheel(g, REAR, AY, R, 0, true);
    wheel(g, FRONT, AY, R, 0, true);
    const crank = { y: 6, z: -1 }, seatTop = { y: 17, z: -5 }, head = { y: 17, z: 8 };
    tube(g, AY, REAR, crank.y, crank.z, frame); // chain stay
    tube(g, AY, REAR, seatTop.y - 1, seatTop.z, frame); // seat stay
    tube(g, crank.y, crank.z, seatTop.y, seatTop.z, frame); // seat tube
    tube(g, crank.y, crank.z, head.y - 2, head.z, frame); // down tube
    tube(g, seatTop.y - 1, seatTop.z, head.y, head.z, frame); // top tube
    tube(g, head.y + 3, head.z, AY, FRONT, frame); // fork
    g.box(-1, 19, -7, 1, 19, -3, 0x5a3a1f); // saddle
    g.box(-1, 18, -5, 1, 18, -5, 0x3a3a3a);
    g.box(0, 20, 8, 0, 21, 8, 0x3a3a3a); // stem
    g.box(-5, 21, 7, 5, 21, 7, 0x3a3a3a); // handlebar
    g.box(-5, 21, 6, -4, 21, 6, 0x6b3f22).box(4, 21, 6, 5, 21, 6, 0x6b3f22);
    g.box(-2, 4, -3, 2, 4, 1, 0x555555); // pedals and crank
    g.box(-2, 8, -1, -2, 8, 1, 0x555555).box(2, 4, -3, 2, 4, -1, 0x555555);
    // wicker basket over the front wheel, full of the harvest
    g.box(-3, 17, 9, 3, 21, 14, (x, y, z) => (Math.abs(x) === 3 || z === 9 || z === 14 || y === 17 ? ((x + y + z) % 2 ? 0xc8964f : 0xa8773a) : null));
    g.box(-2, 21, 10, -1, 22, 11, PAL.carrot).box(1, 21, 11, 2, 22, 13, PAL.pumpkin).box(-1, 22, 12, 0, 23, 13, 0x7cb342);
    return g.toGeometry({ size: 0.05 });
  });
}

/** Gold ring with a little gem, standing upright (for the wedding). Size 0.025. */
export function weddingRing() {
  return memo("wedding-ring", () => {
    const g = new VoxelGrid();
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      const x = Math.round(Math.cos(a) * 6), y = Math.round(Math.sin(a) * 6) + 6;
      g.box(x, y, -1, x, y, 1, hash3(x, y, 0) > 0.5 ? PAL.gold : shade(PAL.gold, 1.15));
    }
    g.box(-1, 12, -1, 1, 14, 1, 0xbfe9ff);
    g.box(0, 15, 0, 0, 15, 0, 0xffffff);
    g.box(-2, 13, 0, 2, 13, 0, 0x9fd8f5);
    return g.toGeometry({ size: 0.025, jitter: 0 });
  });
}

/** A bed of wild ground on a parcel you haven't cleared: turf, tall grass and a few stones. Size 0.1 (same footprint as soilBed). */
export function wildBed(variant: number) {
  return memo(`wild-bed-${variant}`, () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 16, 0, 16, (x, y, z) => (hash3(x, y, z, variant) > 0.5 ? PAL.leaf[0] : PAL.leaf[2]));
    const r = rng(variant * 31 + 7);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(r() * 16), z = Math.floor(r() * 16);
      const h = 1 + Math.floor(r() * 4);
      g.box(x, 1, z, x, h, z, PAL.leaf[1 + (i % 3)]); // grass tufts
    }
    for (let i = 0; i < 3; i++) {
      const x = 2 + Math.floor(r() * 12), z = 2 + Math.floor(r() * 12);
      g.box(x, 1, z, x + 1 + (i % 2), 1 + (i % 2), z + 1, i === 0 ? PAL.stoneDark : PAL.stone); // stones
    }
    return g.toGeometry({ size: 0.1, jitter: 0.1 });
  });
}

/** "For Sale" sign for a land parcel: a post with a hanging board. Size 0.08. */
export function forSaleSign() {
  return memo("for-sale-sign", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 1, 24, 1, PAL.woodDark);
    g.box(2, 22, 0, 18, 23, 1, PAL.woodDark);
    for (const x of [4, 15]) g.box(x, 17, 0, x, 21, 0, 0x3a3a3a); // chains
    g.box(2, 8, 0, 18, 16, 1, (x, y) => (y === 8 || y === 16 || x === 2 || x === 18 ? 0x8b2f24 : 0xf3e6c8));
    g.box(5, 11, -1, 15, 13, -1, 0xc0392b); // the red "SOLD?" stripe
    return g.toGeometry({ size: 0.08 });
  });
}

/** A little hen house on stilts with a ramp and a nest box, door facing +z. Size 0.08. */
export function henHouse() {
  return memo("hen-house", () => {
    const g = new VoxelGrid();
    for (const [x, z] of [[0, 0], [18, 0], [0, 14], [18, 14]]) g.box(x, 0, z, x + 1, 6, z + 1, PAL.woodDark); // stilts
    g.box(0, 7, 0, 19, 7, 15, PAL.woodDark); // floor
    g.box(0, 8, 0, 19, 18, 15, (x, y, z) => (x === 0 || x === 19 || z === 0 || z === 15 ? (y % 3 === 0 ? shade(0xb8483a, 0.8) : 0xb8483a) : null)); // red planks
    g.box(7, 8, 15, 12, 14, 15, () => null); // door hole
    g.box(7, 8, 15, 12, 8, 15, PAL.woodDark);
    for (let k = 0; k < 11; k++) g.box(-1, 19 + k, -1 + k, 20, 19 + k, -1 + k, k === 10 ? PAL.woodDark : PAL.woodLight).box(-1, 19 + k, 16 - k, 20, 19 + k, 16 - k, k === 10 ? PAL.woodDark : PAL.woodLight); // roof
    for (let z = 0; z < 10; z++) g.box(8, 7 - Math.floor(z * 0.7), 16 + z, 11, 7 - Math.floor(z * 0.7), 16 + z, z % 2 ? PAL.wood : PAL.woodLight); // ramp
    g.box(20, 9, 4, 25, 13, 11, PAL.wood); // nest box
    g.box(21, 14, 4, 25, 14, 11, PAL.woodDark);
    g.box(21, 11, 6, 21, 12, 7, 0xfff6e0).box(21, 11, 9, 21, 12, 9, 0xf3e2c0); // eggs peeking out
    return g.toGeometry({ size: 0.08 });
  });
}
