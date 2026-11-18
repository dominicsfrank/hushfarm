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

export function pumpkinPatch() {
  return memo("pumpkins", () => {
    const g = new VoxelGrid();
    const pumpkin = (px: number, pz: number, s: number) => {
      for (let x = 0; x < s; x++)
        for (let y = 0; y < s - 1; y++)
          for (let z = 0; z < s; z++) {
            const cx = x - (s - 1) / 2, cz = z - (s - 1) / 2, cy = y - (s - 2) / 2;
            if (cx * cx + cz * cz + cy * cy * 1.6 > (s / 2) * (s / 2) + 0.6) continue;
            g.set(px + x, y, pz + z, x % 2 ? PAL.pumpkin : shade(PAL.pumpkin, 0.82));
          }
      const m = Math.floor(s / 2);
      g.set(px + m, s - 1, pz + m, 0x5a7d2a);
      g.set(px + m, s, pz + m, 0x4a6d1f);
    };
    pumpkin(1, 1, 6);
    pumpkin(9, 8, 7);
    // vines
    for (const [x, z] of [[7, 3], [8, 4], [8, 5], [3, 8], [4, 9], [5, 10], [12, 3], [13, 4]]) g.set(x, 0, z, PAL.leaf[(x + z) % 4]);
    g.box(2, 0, 11, 4, 1, 13, PAL.leaf[2]);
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

export function scarecrow() {
  return memo("scarecrow", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 1, 16, 1, PAL.woodDark);
    g.box(-7, 12, 0, 8, 13, 1, PAL.wood);
    g.box(-3, 6, -1, 4, 13, 2, (x, y) => ((x + y) % 4 < 2 ? 0xc0392b : 0x8e2a20));
    for (const x of [-7, 8]) g.box(x, 10, 0, x, 11, 1, 0xe8c35a);
    g.box(-2, 14, -2, 3, 19, 3, 0xe6cfa0);
    g.set(-1, 17, 3, 0x2b1d14); g.set(2, 17, 3, 0x2b1d14);
    g.box(-1, 15, 3, 2, 15, 3, 0x2b1d14);
    g.box(-4, 20, -4, 5, 20, 5, 0xc9a25a);
    g.box(-2, 21, -2, 3, 22, 3, 0xc9a25a);
    return g.toGeometry({ size: 0.075 });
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
    // gable roof along x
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
        g.set(0, y, z, wall);
        g.set(W - 1, y, z, wall);
      }
    }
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

export type ToolKind = "hoe" | "can" | "hammer" | "lantern" | "basket";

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
