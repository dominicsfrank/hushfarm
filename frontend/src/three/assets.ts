/**
 * BlockImagine "Cozy Farm" GLB pack (CC0) — loading helpers.
 *
 * - `useBaked(name)`: static props are flattened into one geometry per
 *   material, so a farmhouse made of 80 nodes becomes 1–2 draw calls and can
 *   be instanced (fences, hay bales, apple trees...).
 * - `useAnimatedModel(name)`: characters / animals keep their node hierarchy
 *   and baked animation clips (walk_loop, trot_loop, ...).
 *
 * All models share one scale (1 unit ~ 1 m; the farmer is 2.06 units tall).
 */
import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

export const ASSETS = [
  "apple-tree", "barn", "beehive", "beekeeper", "cow", "duck", "farmer-woman", "farmer", "farmhouse",
  "fence", "gardener", "grandma", "grandpa", "hay-bale", "hen", "horse", "mailbox", "milkmaid", "pig",
  "rancher", "sheep", "sheepdog", "shepherd", "tractor", "vegetable-bed", "water-trough", "well",
  "wheelbarrow", "windmill",
] as const;
/** ZaddyFi "Voxel Thanksgiving & Autumn Harvest" (CC0) — static props at real-world scale. */
export const HARVEST_ASSETS = [
  "autumn_tree_orange", "autumn_tree_red", "autumn_tree_yellow", "autumn_bush_red", "scarecrow_harvest",
  "pumpkin_round", "pumpkin_tall", "pumpkin_white", "pumpkin_giant", "corn_stalk_bundle", "corn_stalk_single",
  "wheat_sheaf", "hay_bale_round", "hay_bale_stack", "cider_barrel_stand", "chalkboard_cider_sign",
  "sign_happy_harvest", "sign_pumpkin_patch", "feast_table_long", "feast_bench", "turkey_cute", "turkey_wild",
  "turkey_poult", "lantern_candle", "leaf_pile_mixed", "wheelbarrow_pumpkins", "apple_basket_red", "apple_basket_green",
] as const;

export type AssetName = (typeof ASSETS)[number] | (typeof HARVEST_ASSETS)[number];

const HARVEST_SET = new Set<string>(HARVEST_ASSETS);
export const assetUrl = (name: AssetName) =>
  HARVEST_SET.has(name) ? `/models/harvest/glb/${name}.glb` : `/models/blockimagine/glb/${name}.glb`;
export const previewUrl = (name: AssetName) => `/models/blockimagine/previews/${name}.png`;

/** Main looping clip of each animated asset. */
export const CLIPS: Partial<Record<AssetName, string>> = {
  "apple-tree": "sway_loop", beehive: "fly_loop", beekeeper: "walk_loop", cow: "walk_loop", duck: "walk_loop",
  "farmer-woman": "walk_loop", farmer: "walk_loop", gardener: "dig_loop", grandma: "walk_loop", grandpa: "walk_loop",
  hen: "walk_peck_loop", horse: "walk_loop", mailbox: "flag_swing_loop", milkmaid: "walk_loop", pig: "trot_loop",
  rancher: "walk_loop", sheep: "walk_loop", sheepdog: "trot_loop", shepherd: "walk_loop", tractor: "idle_loop",
  "vegetable-bed": "sway_loop", well: "crank_loop", windmill: "spin_loop",
};

export function preloadAssets() {
  [...ASSETS, ...HARVEST_ASSETS].forEach((a) => useGLTF.preload(assetUrl(a)));
}

/** Keep the pixel-art textures crisp and the surfaces matte. */
function pixelate(material: THREE.Material) {
  const m = material as THREE.MeshStandardMaterial;
  if (m.map) {
    m.map.magFilter = THREE.NearestFilter;
    m.map.minFilter = THREE.NearestMipmapNearestFilter;
    m.map.anisotropy = 4;
    m.map.needsUpdate = true;
  }
  m.roughness = 1;
  m.metalness = 0;
  if (m.transparent && m.opacity >= 0.99) m.transparent = false;
  return m;
}

export interface BakedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

const bakedCache = new Map<string, BakedPart[]>();

/** Flatten a static GLB into one merged geometry per material (world transforms applied). */
export function useBaked(name: AssetName): BakedPart[] {
  const gltf = useGLTF(assetUrl(name));
  return useMemo(() => {
    const cached = bakedCache.get(name);
    if (cached) return cached;
    const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      // keep only the attributes every part has, so merging never fails
      for (const key of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(key)) g.deleteAttribute(key);
      const indexed = g.index ? g.toNonIndexed() : g;
      const list = groups.get(mats[0]) ?? [];
      list.push(indexed);
      groups.set(mats[0], list);
    });
    const parts: BakedPart[] = [];
    groups.forEach((geos, material) => {
      const geometry = mergeGeometries(geos);
      if (geometry) parts.push({ geometry, material: pixelate(material) });
    });
    bakedCache.set(name, parts);
    return parts;
  }, [gltf, name]);
}

/** Independent copy of an animated model plus its clips. */
export function useAnimatedModel(name: AssetName) {
  const gltf = useGLTF(assetUrl(name));
  return useMemo(() => {
    const scene = cloneSkinned(gltf.scene);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(pixelate);
    });
    return { scene, animations: gltf.animations };
  }, [gltf]);
}
