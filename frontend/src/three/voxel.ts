/**
 * Tiny voxel mesher.
 *
 * Models are authored as sparse integer grids of coloured cubes and turned
 * into ONE BufferGeometry each (only exposed faces are emitted), so a whole
 * farmhouse is a single draw call. Per-voxel colour jitter and per-face
 * shading give the hand-painted pixel-art look without any textures.
 */
import * as THREE from "three";

export type ColorFn = (x: number, y: number, z: number) => number | null;

export interface MeshOptions {
  /** World size of one voxel. */
  size?: number;
  /** Brightness noise per voxel (0..1). */
  jitter?: number;
  /**
   * Where the geometry origin sits relative to the model bounds:
   * - "bottom": centred on x/z, resting on y = 0 (props, buildings)
   * - "top": centred on x/z, hanging below y = 0 (limbs that swing from a joint)
   * - "none": raw grid coordinates
   */
  anchor?: "bottom" | "top" | "center" | "none";
}

// Each face: normal, 4 corners (counter-clockwise seen from outside), shade.
const FACES: { n: [number, number, number]; c: number[][]; shade: number }[] = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.88 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.82 },
  { n: [0, 1, 0], c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.6 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.94 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.78 },
];

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** Deterministic 0..1 hash used for colour jitter and procedural details. */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 4.581) * 43758.5453;
  return s - Math.floor(s);
}

/** Seeded PRNG (mulberry32) for repeatable procedural models. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class VoxelGrid {
  private cells = new Map<string, { x: number; y: number; z: number; c: number }>();

  set(x: number, y: number, z: number, c: number) {
    this.cells.set(key(x, y, z), { x, y, z, c });
    return this;
  }

  remove(x: number, y: number, z: number) {
    this.cells.delete(key(x, y, z));
    return this;
  }

  has(x: number, y: number, z: number) {
    return this.cells.has(key(x, y, z));
  }

  /** Fill an inclusive box. `c` may be a function to paint patterns or carve holes (return null). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | ColorFn) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
          const col = typeof c === "function" ? c(x, y, z) : c;
          if (col === null) this.remove(x, y, z);
          else this.set(x, y, z, col);
        }
    return this;
  }

  /** Copy another grid into this one at an offset. */
  merge(other: VoxelGrid, dx = 0, dy = 0, dz = 0) {
    other.cells.forEach(({ x, y, z, c }) => this.set(x + dx, y + dy, z + dz, c));
    return this;
  }

  get size() {
    return this.cells.size;
  }

  toGeometry({ size = 0.1, jitter = 0.07, anchor = "bottom" }: MeshOptions = {}): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    this.cells.forEach(({ x, y, z }) => {
      minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x + 1); maxY = Math.max(maxY, y + 1); maxZ = Math.max(maxZ, z + 1);
    });

    let ox = 0, oy = 0, oz = 0;
    if (anchor !== "none") {
      ox = (minX + maxX) / 2;
      oz = (minZ + maxZ) / 2;
      oy = anchor === "bottom" ? minY : anchor === "top" ? maxY : (minY + maxY) / 2;
    }

    const tmp = new THREE.Color();
    this.cells.forEach(({ x, y, z, c }) => {
      const n = 1 + (hash3(x, y, z) - 0.5) * 2 * jitter;
      for (const face of FACES) {
        if (this.has(x + face.n[0], y + face.n[1], z + face.n[2])) continue;
        const base = positions.length / 3;
        tmp.setHex(c, THREE.SRGBColorSpace).multiplyScalar(n * face.shade);
        for (const [cx, cy, cz] of face.c) {
          positions.push((x + cx - ox) * size, (y + cy - oy) * size, (z + cz - oz) * size);
          normals.push(...face.n);
          colors.push(tmp.r, tmp.g, tmp.b);
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }
}
