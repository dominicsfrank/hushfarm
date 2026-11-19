/**
 * Shared mutable runtime state + materials.
 *
 * Values that change every frame (player position, how "night" it is) live
 * here instead of React state so the render loop never triggers re-renders.
 */
import * as THREE from "three";
import { FARM_BY_ID } from "@/game/world";

export const runtime = {
  player: new THREE.Vector3(FARM_BY_ID.player.center[0] - 4.2, 0, FARM_BY_ID.player.center[1] + 1.5),
  /** 0 = full daylight, 1 = deep night. Smoothly animated by <DayNight/>. */
  night: 0,
  /** Camera heading (radians, like the player's yaw) so the HUD compass can point at the pin. */
  camYaw: Math.PI / 4,
  /** Where each of your milk cows is right now (x, z, heading), kept up to date by <MilkCow/>. */
  cows: [] as { x: number; z: number; yaw: number }[],
  /** Set during the prologue cart ride: villagers standing where this returns true step out of view. */
  keepClear: null as ((x: number, z: number) => boolean) | null,
  /** Current guide route to the pinned place (world x, z), maintained by <Guide/>. */
  route: [] as [number, number][],
};

export const voxelMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Windows and lantern glass: emissive strength follows `runtime.night`. */
export const glowMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  emissive: new THREE.Color(0xffb347),
  emissiveIntensity: 0.1,
});

/** Golden crop + FHE padlocks: always slightly glowing. */
export const goldMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  emissive: new THREE.Color(0xffb300),
  emissiveIntensity: 0.45,
});

/** Crisp pixel-art canvas texture from a weighted palette. */
export function pixelTexture(
  palette: [string, number][],
  opts: { size?: number; repeat?: number; seed?: number; speckle?: [string, number] } = {},
) {
  const { size = 64, repeat = 1, seed = 1, speckle } = opts;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const total = palette.reduce((a, [, w]) => a + w, 0);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let r = rand() * total;
      let color = palette[0][0];
      for (const [c, w] of palette) {
        if ((r -= w) <= 0) {
          color = c;
          break;
        }
      }
      if (speckle && rand() < speckle[1]) color = speckle[0];
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Cobblestone paving: staggered 8x6 px stones (1 x 0.75 units) with mortar joints, each stone its own shade. */
export function pavingTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const stones = ["#b9ab95", "#a89a84", "#c7baa3", "#9d917d", "#b3a28a", "#c2b49c"];
  let s = 5;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = "#6f6558"; // mortar
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < size / 6 + 1; row++) {
    const y = row * 6, shift = row % 2 ? 4 : 0;
    for (let x = -8 + shift; x < size; x += 8) {
      ctx.fillStyle = stones[Math.floor(rand() * stones.length)];
      ctx.fillRect(x + 1, y + 1, 7, 5);
      ctx.fillStyle = "rgba(255,255,255,0.12)"; // worn highlight on the top edge
      ctx.fillRect(x + 1, y + 1, 7, 1);
      if (rand() < 0.25) {
        ctx.fillStyle = "rgba(60,50,40,0.25)";
        ctx.fillRect(x + 2 + Math.floor(rand() * 5), y + 2 + Math.floor(rand() * 3), 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const GRASS_PALETTE: [string, number][] = [
  ["#62b23b", 5], ["#6fbf43", 4], ["#58a634", 3], ["#4f9a2f", 2], ["#82cc4f", 2],
];
export const DIRT_PALETTE: [string, number][] = [
  ["#a77a4c", 5], ["#b58757", 3], ["#946a40", 3], ["#c49766", 1],
];
