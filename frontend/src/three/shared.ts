/**
 * Shared mutable runtime state + materials.
 *
 * Values that change every frame (player position, how "night" it is) live
 * here instead of React state so the render loop never triggers re-renders.
 */
import * as THREE from "three";

export const runtime = {
  player: new THREE.Vector3(-4.2, 0, 1.5),
  /** 0 = full daylight, 1 = deep night. Smoothly animated by <DayNight/>. */
  night: 0,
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

export const GRASS_PALETTE: [string, number][] = [
  ["#62b23b", 5], ["#6fbf43", 4], ["#58a634", 3], ["#4f9a2f", 2], ["#82cc4f", 2],
];
export const DIRT_PALETTE: [string, number][] = [
  ["#a77a4c", 5], ["#b58757", 3], ["#946a40", 3], ["#c49766", 1],
];
