/**
 * Procedural voxel models for Hushfarm.
 *
 * Each builder returns a VoxelGrid (or a few, for animated / glowing parts).
 * Geometries are memoised by key so every farm reuses the same buffers.
 * These are the fallback art; drop-in GLB packs can replace them later via
 * `src/three/assets.ts` without touching gameplay code.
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

/* ------------------------------------------------------------- buildings */

/** Log-cabin farmhouse with gable roof. Front faces +z. Size 0.25. */
export function farmhouse(wall: number, roof: number) {
  return memo(`house-${wall}-${roof}`, () => {
    const g = new VoxelGrid();
    const glow = new VoxelGrid();
    const W = 30, D = 20, H = 11;
    // stone foundation
    g.box(0, 0, 0, W - 1, 1, D - 1, (x, y, z) => (hash3(x, y, z, 3) > 0.5 ? PAL.stone : PAL.stoneDark));
    // log walls (alternating plank rows)
    for (let y = 2; y <= H; y++)
      for (let x = 0; x < W; x++)
        for (let z = 0; z < D; z++) {
          if (x > 0 && x < W - 1 && z > 0 && z < D - 1) continue;
          const corner = (x === 0 || x === W - 1) && (z === 0 || z === D - 1);
          g.set(x, y, z, corner ? PAL.woodDark : y % 2 ? wall : shade(wall, 0.86));
        }
    // door (front) with frame + step
    g.box(13, 2, D - 1, 16, 8, D - 1, PAL.woodDark);
    g.box(14, 2, D - 1, 15, 7, D - 1, (x, y) => (y === 5 && x === 15 ? PAL.gold : shade(PAL.wood, 0.8)));
    g.box(12, 0, D, 17, 1, D + 1, PAL.stone);
    // windows: frame on house, glass on the glow grid so it can light up at night
    const windowAt = (x0: number, y0: number, z: number, axis: "x" | "z") => {
      for (let a = -1; a <= 4; a++)
        for (let b = -1; b <= 3; b++) {
          const edge = a === -1 || a === 4 || b === -1 || b === 3;
          const x = axis === "x" ? x0 + a : x0;
          const zz = axis === "x" ? z : z + a;
          if (edge) g.set(x, y0 + b, zz, PAL.woodDark);
          else {
            g.remove(x, y0 + b, zz);
            glow.set(x, y0 + b, zz, a === 1 || b === 1 ? shade(PAL.glass, 0.75) : PAL.glass);
          }
        }
    };
    windowAt(4, 5, D - 1, "x");
    windowAt(22, 5, D - 1, "x");
    windowAt(0, 5, 8, "z");
    windowAt(W - 1, 5, 8, "z");
    // flower boxes under the front windows
    for (const x0 of [4, 22]) {
      g.box(x0 - 1, 4, D, x0 + 4, 4, D, PAL.wood);
      for (let x = x0 - 1; x <= x0 + 4; x++) g.set(x, 5, D, [0xe84a5f, 0xffd166, 0xf78fb3, 0xffffff][x % 4]);
    }
    // gable roof running along x, stepping 1 voxel per layer
    const top = Math.ceil(D / 2) + 1;
    for (let k = 0; k <= top; k++) {
      const y = H + 1 + k;
      const z0 = -1 + k, z1 = D - k;
      if (z0 > z1) break;
      const c = k % 2 ? roof : shade(roof, 0.82);
      for (let x = -1; x <= W; x++) {
        g.set(x, y, z0, c);
        g.set(x, y, z1, c);
        if (z1 - z0 <= 1) for (let z = z0; z <= z1; z++) g.set(x, y, z, shade(roof, 0.7));
      }
      // gable end walls
      for (let z = z0 + 1; z < z1; z++) {
        g.set(0, y, z, wall);
        g.set(W - 1, y, z, wall);
      }
    }
    // chimney
    g.box(23, H + 1, 4, 24, H + 12, 5, (x, y, z) => (hash3(x, y, z, 9) > 0.4 ? PAL.stone : PAL.stoneDark));
    return {
      main: g.toGeometry({ size: 0.25, anchor: "none" }),
      glow: glow.toGeometry({ size: 0.25, anchor: "none", jitter: 0 }),
      offset: new THREE.Vector3((-W / 2) * 0.25, 0, (-D / 2) * 0.25),
    };
  });
}

/** Red barn with white trim and big X doors. Size 0.25. */
export function barn() {
  return memo("barn", () => {
    const g = new VoxelGrid();
    const W = 22, D = 18, H = 10;
    const red = 0xb33a2e;
    for (let y = 0; y <= H; y++)
      for (let x = 0; x < W; x++)
        for (let z = 0; z < D; z++) {
          if (x > 0 && x < W - 1 && z > 0 && z < D - 1) continue;
          const trim = x === 0 || x === W - 1 || z === 0 || z === D - 1 ? (x === 0 || x === W - 1) && (z === 0 || z === D - 1) : false;
          g.set(x, y, z, trim || y === 0 ? PAL.white : x % 3 === 0 && (z === 0 || z === D - 1) ? shade(red, 0.85) : red);
        }
    // big door with X
    for (let x = 6; x <= 15; x++)
      for (let y = 0; y <= 8; y++) {
        const lx = x - 6, ly = y;
        const onX = Math.abs(lx - ly * (9 / 8)) < 0.8 || Math.abs(9 - lx - ly * (9 / 8)) < 0.8;
        const frame = x === 6 || x === 15 || y === 8 || x === 10 || x === 11;
        g.set(x, y, D - 1, frame || onX ? PAL.white : shade(red, 0.75));
      }
    // gambrel-ish roof
    const roof = 0x5b5f66;
    for (let k = 0; k <= D / 2 + 1; k++) {
      const y = H + 1 + (k < 4 ? k * 2 : 8 + (k - 4));
      const z0 = -1 + k, z1 = D - k;
      if (z0 > z1) break;
      for (let x = -1; x <= W; x++) {
        const c = x % 2 ? roof : shade(roof, 0.85);
        g.set(x, y, z0, c); g.set(x, y, z1, c);
        if (k < 4) { g.set(x, y - 1, z0, c); g.set(x, y - 1, z1, c); }
        if (z1 - z0 <= 1) g.box(x, y, z0, x, y, z1, shade(roof, 0.7));
      }
      for (let z = z0 + 1; z < z1; z++)
        for (let yy = y - (k < 4 ? 1 : 0); yy <= y; yy++) {
          g.set(0, yy, z, red);
          g.set(W - 1, yy, z, red);
        }
    }
    // hay window
    g.box(9, 13, D - 1, 12, 15, D - 1, PAL.white);
    g.box(10, 13, D - 1, 11, 14, D - 1, 0xe8c35a);
    return g.toGeometry({ size: 0.25 });
  });
}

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

/** Fence ring around a farm with 3-unit gaps centred on each side. Size 0.1. */
export function fenceRing(width: number, depth: number) {
  return memo(`fence-${width}-${depth}`, () => {
    const g = new VoxelGrid();
    const W = Math.round(width * 10), D = Math.round(depth * 10);
    const gap = 16;
    const post = (x: number, z: number) => g.box(x, 0, z, x + 1, 9, z + 1, PAL.woodDark);
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      for (const y of [4, 7]) g.box(x0, y, z0, x1, y + 1, z1, (x, yy, z) => (hash3(x, yy, z) > 0.5 ? PAL.wood : PAL.woodLight));
    };
    const side = (horizontal: boolean, fixed: number, len: number) => {
      const mid = len / 2;
      for (let a = 0; a < len; a += 12) {
        const b = Math.min(a + 12, len);
        if (b > mid - gap && a < mid + gap) continue; // gate gap
        if (horizontal) { post(a, fixed); rail(a, fixed, b, fixed); post(b, fixed); }
        else { post(fixed, a); rail(fixed, a, fixed, b); post(fixed, b); }
      }
    };
    side(true, 0, W); side(true, D, W); side(false, 0, D); side(false, W, D);
    return g.toGeometry({ size: 0.1, anchor: "bottom" });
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

/* ------------------------------------------------------------ characters */

export interface Look {
  skin: number;
  hair: number;
  hairStyle: "curly" | "short" | "bun" | "long";
  shirt: number;
  pants: number;
  overalls?: number;
  dress?: number;
  apron?: number;
  beard?: number;
  hat?: { kind: "cap" | "straw" | "felt"; color: number };
}

export const LOOKS: Record<string, Look> = {
  player: { skin: 0xf1c29b, hair: 0x6b3a1e, hairStyle: "curly", shirt: 0x3f7fd0, pants: 0x3b8f4a, overalls: 0x3b8f4a },
  hilde: { skin: 0xf3cfb3, hair: 0xd7d7d7, hairStyle: "bun", shirt: 0x8e5aa8, pants: 0x6d4285, dress: 0x8e5aa8, apron: 0xf3efe6 },
  max: { skin: 0xe2a77f, hair: 0x4a3020, hairStyle: "short", shirt: 0xd9a441, pants: 0x50683a, overalls: 0x50683a, hat: { kind: "cap", color: 0x2e6b3a } },
  lena: { skin: 0xf6d2b8, hair: 0xf1c75b, hairStyle: "long", shirt: 0xd9534f, pants: 0x34495e },
  gottlieb: { skin: 0xd99c7a, hair: 0x9e9e9e, hairStyle: "short", shirt: 0x7a5236, pants: 0x3d3d3d, beard: 0xbdbdbd, hat: { kind: "felt", color: 0x5d4030 } },
};

function head(look: Look) {
  const g = new VoxelGrid();
  const S = 8;
  g.box(0, 0, 0, S - 1, S - 1, S - 1, look.skin);
  // face (front = +z)
  const f = S - 1;
  for (const x of [2, 5]) { g.set(x, 3, f, 0x2b1d14); g.set(x, 4, f, 0x2b1d14); }
  g.set(1, 2, f, shade(0xff8f8f, 0.95)); g.set(6, 2, f, shade(0xff8f8f, 0.95));
  g.set(3, 1, f, shade(look.skin, 0.7)); g.set(4, 1, f, shade(look.skin, 0.7));
  const hairC = (x: number, y: number, z: number) => (hash3(x, y, z, 4) > 0.5 ? look.hair : shade(look.hair, 0.82));
  const hair = (x: number, y: number, z: number) => g.set(x, y, z, hairC(x, y, z));
  for (let x = 0; x < S; x++) for (let z = 0; z < S; z++) hair(x, S - 1, z);
  for (let x = 0; x < S; x++) for (let y = 2; y < S; y++) hair(x, y, 0);
  const sideLow = look.hairStyle === "long" ? 0 : look.hairStyle === "curly" ? 3 : 4;
  for (let y = sideLow; y < S; y++) for (let z = 0; z < 6; z++) { hair(0, y, z); hair(S - 1, y, z); }
  if (look.hairStyle === "long") for (let y = -2; y < 2; y++) for (let x = 0; x < S; x++) hair(x, y, 0);
  for (let x = 0; x < S; x++) if (look.hairStyle !== "bun" || x % 3) hair(x, S - 1, f);
  if (look.hairStyle === "curly") {
    for (let x = -1; x <= S; x++)
      for (let z = -1; z <= S - 1; z++)
        for (let y = 4; y <= S; y++) {
          const outside = x < 0 || x >= S || z < 0 || y >= S;
          if (outside && hash3(x, y, z, 11) > 0.45) hair(x, y, z);
        }
    for (let x = 0; x < S; x++) if (hash3(x, 6, f) > 0.35) hair(x, 6, f);
  }
  if (look.hairStyle === "bun") g.box(2, S, 1, 5, S + 2, 4, look.hair);
  if (look.beard) {
    for (let x = 1; x < S - 1; x++) for (let y = 0; y < 3; y++) if (!(y === 1 && (x === 3 || x === 4))) g.set(x, y, f, look.beard);
    g.box(1, -1, 3, S - 2, -1, f, look.beard);
  }
  if (look.hat) {
    const c = look.hat.color;
    if (look.hat.kind === "cap") {
      g.box(0, S, 0, S - 1, S, S - 1, c);
      g.box(1, S - 1, S, S - 2, S - 1, S + 2, shade(c, 0.85));
    } else {
      const brim = look.hat.kind === "straw" ? 2 : 1;
      g.box(-brim, S, -brim, S - 1 + brim, S, S - 1 + brim, c);
      g.box(1, S + 1, 1, S - 2, S + 3, S - 2, c);
      g.box(1, S + 1, 1, S - 2, S + 1, S - 2, shade(c, 0.6));
    }
  }
  return g;
}

export interface CharacterParts {
  head: THREE.BufferGeometry;
  body: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

/** Chibi farmer split into joint-anchored parts for a walk cycle. Size 0.1. */
export function character(id: string): CharacterParts {
  return memo(`char-${id}`, () => {
    const look = LOOKS[id];
    const body = new VoxelGrid();
    const bodyColor = look.dress ?? look.shirt;
    body.box(0, 0, 0, 5, 5, 3, bodyColor);
    if (look.overalls) {
      body.box(0, 0, 0, 5, 2, 3, look.overalls);
      body.box(1, 3, 3, 4, 4, 3, look.overalls);
      for (const x of [1, 4]) { body.set(x, 5, 3, look.overalls); body.set(x, 5, 0, look.overalls); body.box(x, 3, 0, x, 4, 0, look.overalls); }
      body.set(1, 4, 3, PAL.gold); body.set(4, 4, 3, PAL.gold);
    }
    if (look.apron) body.box(1, 0, 3, 4, 4, 3, look.apron);
    if (look.dress) body.box(-1, 0, -1, 6, 1, 4, look.dress);

    const arm = new VoxelGrid();
    arm.box(0, 0, 0, 1, 1, 1, look.skin);
    arm.box(0, 2, 0, 1, 5, 1, look.shirt);

    const leg = new VoxelGrid();
    leg.box(0, 0, 0, 2, 0, 2, 0x3b2a20);
    leg.box(0, 1, 0, 2, 4, 2, look.dress ? shade(look.skin, 0.9) : look.overalls ?? look.pants);

    return {
      head: head(look).toGeometry({ size: 0.1, anchor: "bottom" }),
      body: body.toGeometry({ size: 0.1, anchor: "bottom" }),
      arm: arm.toGeometry({ size: 0.1, anchor: "top" }),
      leg: leg.toGeometry({ size: 0.1, anchor: "top" }),
    };
  });
}

/* --------------------------------------------------------------- animals */

export function cat() {
  return memo("cat", () => {
    const g = new VoxelGrid();
    const o = 0xf0a050, d = 0xc97a30;
    g.box(0, 2, 0, 4, 4, 6, (_x, _y, z) => (z % 2 ? o : d));
    for (const [x, z] of [[0, 0], [4, 0], [0, 6], [4, 6]]) g.box(x, 0, z, x, 1, z, o);
    g.box(0, 3, 7, 4, 7, 10, o);
    g.set(0, 8, 9, d); g.set(4, 8, 9, d);
    g.set(1, 5, 10, 0x2f8f3f); g.set(3, 5, 10, 0x2f8f3f);
    g.set(2, 4, 10, 0xff9aa2);
    g.box(1, 3, 10, 3, 3, 10, PAL.white);
    g.box(2, 5, -1, 2, 8, -1, d);
    return g.toGeometry({ size: 0.075 });
  });
}

export function dog() {
  return memo("dog", () => {
    const g = new VoxelGrid();
    const b = 0x8d5a2b, l = 0xd9b07a;
    g.box(0, 3, 0, 5, 6, 9, b);
    g.box(1, 3, 2, 4, 3, 8, l);
    for (const [x, z] of [[0, 1], [4, 1], [0, 8], [4, 8]]) g.box(x, 0, z, x + 1, 2, z, b);
    g.box(0, 5, 10, 5, 10, 14, b);
    g.box(1, 5, 15, 4, 7, 16, l);
    g.set(2, 7, 17, 0x1b1b1b); g.set(3, 7, 17, 0x1b1b1b);
    g.set(1, 8, 15, 0x1b1b1b); g.set(4, 8, 15, 0x1b1b1b);
    g.box(-1, 6, 11, -1, 9, 12, shade(b, 0.7)); g.box(6, 6, 11, 6, 9, 12, shade(b, 0.7));
    g.box(2, 7, -1, 3, 9, -1, b); g.box(2, 9, -2, 3, 10, -2, b);
    g.box(0, 6, 9, 5, 6, 9, 0xd7263d);
    return g.toGeometry({ size: 0.075 });
  });
}

/* ----------------------------------------------------------------- props */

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

export function well() {
  return memo("well", () => {
    const g = new VoxelGrid();
    for (let x = -6; x <= 6; x++)
      for (let z = -6; z <= 6; z++) {
        const d = Math.sqrt(x * x + z * z);
        if (d > 6.4) continue;
        if (d > 4.6) g.box(x, 0, z, x, 6, z, (xx, y, zz) => (hash3(xx, y, zz) > 0.5 ? PAL.stone : PAL.stoneDark));
        else g.set(x, 3, z, 0x3d7fc4);
      }
    for (const x of [-6, 6]) g.box(x, 7, 0, x, 16, 0, PAL.woodDark);
    g.box(-6, 14, 0, 6, 14, 0, PAL.wood);
    for (let k = 0; k <= 4; k++) {
      g.box(-8, 16 + k, -4 + k, 8, 16 + k, -4 + k, 0x9c4a2a);
      g.box(-8, 16 + k, 4 - k, 8, 16 + k, 4 - k, 0x9c4a2a);
    }
    g.box(-1, 9, -1, 1, 11, 1, PAL.wood);
    return g.toGeometry({ size: 0.12 });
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

export function hayBale() {
  return memo("hay", () => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 9, 6, 6, (x, y, z) => (x === 2 || x === 7 ? 0xb8872e : hash3(x, y, z) > 0.4 ? 0xe8c35a : 0xd4ad45));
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

/** Little arched bridge for the stream crossing. Size 0.1. */
export function bridge(length: number) {
  return memo(`bridge-${length}`, () => {
    const g = new VoxelGrid();
    const L = Math.round(length * 10);
    for (let x = 0; x < L; x++) {
      const t = x / (L - 1);
      const y = Math.round(Math.sin(t * Math.PI) * 4);
      g.box(x, y, 0, x, y + 1, 19, x % 3 ? PAL.woodLight : PAL.wood);
      if (x % 6 === 0) { g.box(x, y + 2, 0, x, y + 7, 0, PAL.woodDark); g.box(x, y + 2, 19, x, y + 7, 19, PAL.woodDark); }
      g.set(x, y + 7, 0, PAL.wood); g.set(x, y + 7, 19, PAL.wood);
    }
    return g.toGeometry({ size: 0.1 });
  });
}
