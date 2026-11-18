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

/** Felix Strefter "Medieval Voxel Assets" (CC0): town walls, towers, gates, houses, stalls, lamps, flags. */
export const MEDIEVAL_ASSETS = [
  "house-1", "house-2", "house-3", "shop-simple", "shop-closed", "kiosk", "tower-simple", "tower-complex", "wall-simple",
  "wall-simple-windows", "wall-entrance", "wall-stairs", "lamp-ground-large", "cart-straight", "sing-post",
  "flag-large-red", "flag-large-blue", "flag-large-green", "base-banner-red", "base-banner-blue",
] as const;
/** The medieval pack is modelled smaller than the farm pack; this brings doors up to farmer height. */
export const MEDIEVAL_SCALE = 1.35;

/** BlockImagine "Cozy Winter" (CC0): townsfolk who aren't farmers, and a street lamp. */
export const WINTER_ASSETS = ["lumberjack", "baker", "carol-singer", "lamp-post"] as const;
/** BlockImagine "Pirate Cove" (CC0): harbour folk, the timber tavern used as country houses, lake props. */
export const PIRATE_ASSETS = [
  "tavern", "merchant", "cook", "navigator", "quartermaster", "deckhand", "lantern-post", "barrels", "rowboat", "seagull",
] as const;

export type AssetName =
  | (typeof ASSETS)[number] | (typeof HARVEST_ASSETS)[number] | (typeof MEDIEVAL_ASSETS)[number]
  | (typeof WINTER_ASSETS)[number] | (typeof PIRATE_ASSETS)[number];

const PACKS: [readonly string[], string][] = [
  [HARVEST_ASSETS, "harvest"], [MEDIEVAL_ASSETS, "medieval"], [WINTER_ASSETS, "winter"], [PIRATE_ASSETS, "pirate"],
];
const PACK_OF = new Map<string, string>(PACKS.flatMap(([names, dir]) => names.map((n) => [n, dir] as [string, string])));
const MEDIEVAL_SET = new Set<string>(MEDIEVAL_ASSETS);
export const assetUrl = (name: AssetName) => `/models/${PACK_OF.get(name) ?? "blockimagine"}/glb/${name}.glb`;
export const previewUrl = (name: AssetName) => `/models/blockimagine/previews/${name}.png`;

/** Main looping clip of each animated asset. */
export const CLIPS: Partial<Record<AssetName, string>> = {
  "apple-tree": "sway_loop", beehive: "fly_loop", beekeeper: "walk_loop", cow: "walk_loop", duck: "walk_loop",
  "farmer-woman": "walk_loop", farmer: "walk_loop", gardener: "dig_loop", grandma: "walk_loop", grandpa: "walk_loop",
  hen: "walk_peck_loop", horse: "walk_loop", mailbox: "flag_swing_loop", milkmaid: "walk_loop", pig: "trot_loop",
  rancher: "walk_loop", sheep: "walk_loop", sheepdog: "trot_loop", shepherd: "walk_loop", tractor: "idle_loop",
  "vegetable-bed": "sway_loop", well: "crank_loop", windmill: "spin_loop",
  lumberjack: "walk_loop", baker: "walk_loop", "carol-singer": "sing_loop", "lamp-post": "swing_loop", tavern: "sign_swing_loop",
  merchant: "walk_loop", cook: "walk_loop", navigator: "spyglass_look_loop", quartermaster: "walk_loop", deckhand: "walk_loop",
  "lantern-post": "swing_loop", rowboat: "rock_loop", seagull: "fly_loop",
};

export function preloadAssets() {
  [...ASSETS, ...HARVEST_ASSETS, ...MEDIEVAL_ASSETS, ...WINTER_ASSETS, ...PIRATE_ASSETS].forEach((a) => useGLTF.preload(assetUrl(a)));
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
    if (MEDIEVAL_SET.has(name)) {
      // these were exported off-origin: centre on x/z, stand on y = 0, and scale up
      const box = new THREE.Box3();
      parts.forEach((p) => {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox!);
      });
      const c = box.getCenter(new THREE.Vector3());
      parts.forEach((p) => p.geometry.translate(-c.x, -box.min.y, -c.z).scale(MEDIEVAL_SCALE, MEDIEVAL_SCALE, MEDIEVAL_SCALE));
    }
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
