"use client";
/**
 * The market town and the countryside around it: stone walls with towers and
 * gates, paved streets lined with houses, shops and a chapel, the festival
 * square with its stage; lamps and trees along the roads; a pumpkin fair, the
 * lake with its jetty, sheep pasture, apple orchard, duck pond, community
 * garden, hilltop windmill; the valley's outer wall; villagers on their
 * errands and the four AI neighbours walking their daily routine.
 */
import { useMemo, useRef } from "react";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Crop, useGame } from "@/game/store";
import {
  BACK_WINDMILL, BEEKEEPER_HOUSE, cowStall, BORDER_WALL, buildingHalf, BUILDINGS, FARM_VIDEOTRON, HAMLET_ROADS, KITCHEN_GARDEN, SHIPPING_BIN, type Building, DOCK, FAIRGROUND, FARM_BY_ID, FARMS, type FarmId, FENCES, GARDEN, groundHeight, HILL_WINDMILL, HOUSE_OFFSET, inTown,
  isBlocked, isDirt, LAKE, ORCHARD, PADDOCK, PASTURE, POND, ROADS, type Road, SQUARE_RADIUS, STREETS, TOWN, TOWN_GATES, TOWN_SQUARE, TOWN_WALL, VEG_GARDEN,
  VIDEOTRON, WHEAT, type WallPiece,
} from "@/game/world";
import type { AssetName } from "@/three/assets";
import { barrel, bench, chapel, cottage, dock, lanternPost, memo, planter, rowboat, shippingBin, shop, signboard, signpost, stall } from "@/three/models";
import { glowMaterial, runtime, voxelMaterial } from "@/three/shared";
import { rng } from "@/three/voxel";
import { AnimatedModel, Baked, BakedInstances, type Motion, type Placement, VoxelInstances, Wanderer } from "./Assets3D";
import { Label, TextPanel } from "./Label";
import { SUITORS, useLife } from "@/game/life";
import { cowCount, cropPrice, goalProgress, goalText, useProgress } from "@/game/progress";
import { TextSign } from "./TextSign";
import { Videotron } from "./Videotron";
import { RIVAL_FARM, useChain } from "@/web3/chain";

const [TX, TZ] = TOWN_SQUARE;

export function Village() {
  const [hx, hz] = FARM_BY_ID.player.center;
  return (
    <>
      <TownSquare />
      <Buildings />
      <Walls />
      <BakedInstances name="fence" placements={FENCES} />
      <StreetLife />
      <HamletLife />
      <Fairground />
      <Lakeside />
      <Pasture />
      <Orchard />
      <Garden rect={GARDEN} />
      <KitchenGarden />
      <HomesteadLife />
      <mesh geometry={shippingBin()} material={voxelMaterial} position={[SHIPPING_BIN[0], 0, SHIPPING_BIN[1]]} castShadow receiveShadow />
      <TextSign text="Shipping Bin" height={0.32} position={[SHIPPING_BIN[0], 1.35, SHIPPING_BIN[1] + 0.5]} />
      <Videotron position={[FARM_VIDEOTRON.pos[0], 0, FARM_VIDEOTRON.pos[1]]} rotationY={FARM_VIDEOTRON.rotY} />
      <PondLife />
      <AnimatedModel name="windmill" position={[HILL_WINDMILL[0], 0, HILL_WINDMILL[1]]} rotation-y={0.5} />
      <AnimatedModel name="windmill" position={[BACK_WINDMILL[0], 0, BACK_WINDMILL[1]]} rotation-y={0.35} phase={0.4} />
      <BakedInstances name="hay-bale" placements={[[BACK_WINDMILL[0] + 3.4, BACK_WINDMILL[1] + 1.6, 0.3], [BACK_WINDMILL[0] + 4.2, BACK_WINDMILL[1] + 0.2, -0.4]]} />
      <mesh geometry={signpost()} material={voxelMaterial} position={[hx + 2.6, 0, hz + 12.4]} rotation-y={0.3} castShadow />
      <mesh geometry={signpost()} material={voxelMaterial} position={[-2.6, 0, -36.5]} rotation-y={-0.4} castShadow />
      <mesh geometry={signpost()} material={voxelMaterial} position={[2.6, 0, 80.5]} rotation-y={-0.2} castShadow />
      <mesh geometry={signpost()} material={voxelMaterial} position={[-59.4, 0, -50.5]} rotation-y={0.5} castShadow />
      <Lanterns />
      <Neighbours />
      {STROLLERS.map((r, i) => <Stroller key={i} {...r} seed={i + 3} />)}
    </>
  );
}

/** Villagers running errands along the streets and roads. */
const STROLLERS: { name: AssetName; route: [number, number][] }[] = [
  { name: "farmer-woman", route: [[-12, 22], [-50, 22], [-50, 6], [-30, 6], [-30, 22], [-12, 22]] },
  { name: "beekeeper", route: [[0, 9], [0, -32], [36, -34], [36, -52], [36, -34], [0, -32]] },
  { name: "shepherd", route: [[0, 35], [0, 80], [28, 85.5], [0, 82], [0, 46], [-40, 46], [0, 46]] },
  { name: "gardener", route: [[12, 22], [50, 22], [50, 6], [30, 6], [30, 46], [0, 46], [0, 35]] },
  { name: "shepherd", route: [[-12, 22], [-62, 22], [-62, -50], [-62, 22]] },
];

/* ------------------------------------------------------------ buildings */

/** Voxel model of a procedural building (GLB houses return null; also used by the chimney smoke). */
export function buildingModel(b: Building) {
  if (b.kind === "shop") return shop(b.wall!, b.roof!, b.awning!);
  if (b.kind === "chapel") return { ...chapel(), chimney: undefined };
  if (b.kind === "cottage") return cottage(b.variant ?? 0);
  return null;
}

/** Procedural geometry with its offset baked in, so it can be instanced. */
const bakedVoxel = (key: string, m: { main: THREE.BufferGeometry; glow: THREE.BufferGeometry; offset: THREE.Vector3 }) =>
  memo(`baked-${key}`, () => ({ main: m.main.clone().translate(m.offset.x, m.offset.y, m.offset.z), glow: m.glow.clone().translate(m.offset.x, m.offset.y, m.offset.z) }));

/** (lx, lz) in a building's local frame (front = +z) -> world placement. */
function atLocal(b: Building, lx: number, lz: number, scale = 1, turn = 0): Placement {
  const c = Math.cos(b.rotY), s = Math.sin(b.rotY);
  return [b.pos[0] + lx * c + lz * s, b.pos[1] - lx * s + lz * c, b.rotY + turn, scale];
}

/**
 * Every building in the valley. Houses of the same model are instanced (and
 * tiled, so off-screen ones are culled); only the few shops, the chapel and
 * the signs are individual meshes.
 */
function Buildings() {
  const { glb, cottages, yard, unique, signs } = useMemo(() => {
    const glb = new Map<AssetName, Placement[]>();
    const cottages: Placement[][] = Array.from({ length: 6 }, () => []);
    const yard = { planter: [] as Placement[], mailbox: [] as Placement[], barrel: [] as Placement[], basket: [] as Placement[], bench: [] as Placement[], pumpkin: [] as Placement[], whitePumpkin: [] as Placement[] };
    const unique: Building[] = [];
    const signs: { b: Building; y: number; front: number }[] = [];
    for (const b of BUILDINGS) {
      if (b.kind === "glb") glb.set(b.asset!, [...(glb.get(b.asset!) ?? []), [b.pos[0], b.pos[1], b.rotY]]);
      else if (b.kind === "cottage") {
        const v = (b.variant ?? 0) % 6;
        cottages[v].push([b.pos[0], b.pos[1], b.rotY]);
        // front-yard clutter so no two cottages look alike
        if (v % 3 === 0) {
          yard.planter.push(atLocal(b, -1.9, 2.6));
          yard.mailbox.push(atLocal(b, 2.2, 3.2));
        } else if (v % 3 === 1) {
          yard.barrel.push(atLocal(b, 2.3, 2.5), atLocal(b, 2.9, 2));
          yard.basket.push(atLocal(b, -2, 2.6));
        } else {
          yard.bench.push(atLocal(b, -1.8, 2.5));
          yard.pumpkin.push(atLocal(b, 2, 2.6, 1.4));
          yard.whitePumpkin.push(atLocal(b, 2.6, 2.2, 1.2));
        }
      } else unique.push(b);
      if (b.name) signs.push({ b, y: b.kind === "chapel" ? 3.2 : b.kind === "glb" ? 5.6 : 2.3, front: b.kind === "shop" ? 2.66 : b.kind === "chapel" ? 4.2 : 4.3 });
    }
    return { glb, cottages, yard, unique, signs };
  }, []);
  return (
    <>
      {[...glb].map(([asset, placements]) => <BakedInstances key={asset} name={asset} placements={placements} />)}
      {cottages.map((placements, v) => {
        if (!placements.length) return null;
        const g = bakedVoxel(`cottage-${v}`, cottage(v));
        return (
          <group key={v}>
            <VoxelInstances geometry={g.main} material={voxelMaterial} placements={placements} />
            <VoxelInstances geometry={g.glow} material={glowMaterial} placements={placements} shadows={false} />
          </group>
        );
      })}
      <VoxelInstances geometry={planter(3)} material={voxelMaterial} placements={yard.planter} />
      <VoxelInstances geometry={barrel()} material={voxelMaterial} placements={yard.barrel} />
      <VoxelInstances geometry={bench()} material={voxelMaterial} placements={yard.bench} />
      <BakedInstances name="mailbox" placements={yard.mailbox} />
      <BakedInstances name="apple_basket_red" placements={yard.basket} />
      <BakedInstances name="pumpkin_round" placements={yard.pumpkin} />
      <BakedInstances name="pumpkin_white" placements={yard.whitePumpkin} />
      {unique.map((b, i) => {
        const m = buildingModel(b)!;
        return (
          <group key={i} position={[b.pos[0], 0, b.pos[1]]} rotation-y={b.rotY}>
            <group position={m.offset}>
              <mesh geometry={m.main} material={voxelMaterial} castShadow receiveShadow />
              <mesh geometry={m.glow} material={glowMaterial} />
            </group>
          </group>
        );
      })}
      {signs.map(({ b, y, front }) => (
        <group key={b.name} position={[b.pos[0], 0, b.pos[1]]} rotation-y={b.rotY}>
          <TextSign text={b.name!} height={0.55} position={[0, y, front]} />
        </group>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ walls */

const wallPlacements = (walls: WallPiece[], windows: boolean): Placement[] =>
  walls.filter((_, i) => (i % 3 === 1) === windows).map(({ x, z, rotY, stretch }) => [x, z, rotY, [stretch, 1, 1]]);

/** Town walls with corner towers and four gates, plus the valley's outer wall. */
function Walls() {
  const walls = useMemo(() => [...wallPlacements(TOWN_WALL.walls, false), ...wallPlacements(TOWN_WALL.walls, true)], []);
  const border = useMemo(() => wallPlacements(BORDER_WALL.walls, false).concat(wallPlacements(BORDER_WALL.walls, true)), []);
  const towers = (t: [number, number][]) => t.map(([x, z], i): Placement => [x, z, (i % 4) * (Math.PI / 2)]);
  return (
    <>
      <BakedInstances name="wall-simple-windows" placements={walls} />
      <BakedInstances name="tower-complex" placements={towers(TOWN_WALL.towers)} />
      {/* the valley's rim wall only frames the view: no shadows, one model */}
      <BakedInstances name="wall-simple" placements={border} shadows={false} />
      <BakedInstances name="tower-simple" placements={towers(BORDER_WALL.towers)} shadows={false} />
      {TOWN_GATES.map((g) => (
        <group key={g.label} position={[g.pos[0], 0, g.pos[1]]} rotation-y={g.rotY}>
          <Baked name="wall-entrance" />
          <Baked name="flag-large-red" position={[-5.6, 0, 3.6]} />
          <Baked name="flag-large-blue" position={[5.6, 0, 3.6]} />
          <TextSign text={g.label} height={0.9} board={null} color="#ffe08a" position={[0, 7.4, 3.3]} />
        </group>
      ))}
    </>
  );
}

/* ------------------------------------------------------------ street life */

/** Free spot for decoration: off the roads, outside buildings, walls and fences. */
function clear(x: number, z: number, r: number) {
  if (isDirt(x, z, r) || isBlocked(x, z)) return false;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (isBlocked(x + dx, z + dz)) return false;
  if (FENCES.some(([fx, fz]) => Math.abs(fx - x) < r + 1.4 && Math.abs(fz - z) < r + 1.4)) return false;
  const [x0, z0, x1, z1] = TOWN;
  const nearWall = Math.min(Math.abs(x - x0), Math.abs(x - x1), Math.abs(z - z0), Math.abs(z - z1)) < r + 3.4;
  return !nearWall && Math.hypot(x - VIDEOTRON.pos[0], z - VIDEOTRON.pos[1]) > 3.5;
}

/** Points every `step` units along roads, alternating sides at `offset` from the road edge. */
function alongRoads(step: number, offset: number, phase: number, roads: Road[] = ROADS) {
  const out: [number, number][] = [];
  let k = 0;
  for (const { pts, w } of roads)
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let t = phase; t < len; t += step, k++) {
        const side = k % 2 ? 1 : -1;
        out.push([ax + ((bx - ax) * t) / len + nx * side * (w + offset), az + ((bz - az) * t) / len + nz * side * (w + offset)]);
      }
    }
  return out;
}

/** Avenue trees, street lamps, crates, flower planters, market carts and townsfolk milling about. */
function StreetLife() {
  const { trees, planters, crates, lamps, carts } = useMemo(() => {
    const rand = rng(612);
    // avenue trees are the low-poly apple tree (~400 tris): the autumn trees are ~5,500 each
    const trees: Placement[] = [];
    for (const [x, z] of [...alongRoads(10, 2.6, 3), ...alongRoads(12, 1.6, 4, STREETS)]) {
      if (!clear(x, z, 1.6)) continue;
      trees.push([x, z, rand() * 6.28, inTown(x, z) ? 0.85 + rand() * 0.2 : 1.1 + rand() * 0.4]);
    }
    const planters: [number, number, number][] = [];
    const crates: [number, number][] = [];
    const carts: Placement[] = [];
    for (const [x, z] of alongRoads(6, 0.9, 2, STREETS)) {
      if (!clear(x, z, 0.8)) continue;
      const r = rand();
      if (r < 0.45) planters.push([x, z, Math.floor(rand() * 5)]);
      else if (r < 0.85) crates.push([x, z]);
      else carts.push([x, z, rand() * 6.28]);
    }
    const lamps = alongRoads(11, 0.5, 5, STREETS)
      .filter(([x, z]) => clear(x, z, 0.3) && Math.hypot(x - TX, z - TZ) > SQUARE_RADIUS + 1)
      .map(([x, z]): Placement => [x, z, 0]);
    return { trees, planters, crates, lamps, carts };
  }, []);
  return (
    <>
      <BakedInstances name="lamp-ground-large" placements={lamps} />
      <BakedInstances name="cart-straight" placements={carts} />
      <BakedInstances name="apple-tree" placements={trees} />
      {planters.map(([x, z, v], i) => (
        <mesh key={i} geometry={planter(v)} material={voxelMaterial} position={[x, 0, z]} rotation-y={(i % 2) * (Math.PI / 2)} castShadow receiveShadow />
      ))}
      {crates.map(([x, z], i) => (
        <mesh key={`c${i}`} geometry={barrel()} material={voxelMaterial} position={[x, 0, z]} castShadow />
      ))}
      <Wanderer name="hen" area={[-28, 24.5, -24, 26]} speed={0.7} seed={501} />
      <Wanderer name="sheepdog" area={[14, 20.5, 28, 23.5]} speed={1.4} seed={502} pause={[2, 6]} />
      <Wanderer name="farmer-woman" area={[-1.5, 48, 1.5, 64]} speed={1} seed={503} pause={[3, 7]} />
      <Wanderer name="farmer-woman" area={[-48, 20.5, -32, 23.5]} speed={1} seed={505} pause={[3, 7]} />
      <Wanderer name="beekeeper" area={[32, 4.8, 48, 7.2]} speed={1} seed={506} pause={[3, 7]} />
      <Wanderer name="turkey_cute" area={[-12, 44.8, -4, 47]} speed={0.7} seed={504} />
    </>
  );
}

/** Folk who live out in the country but aren't farmers. */
const RESIDENTS: AssetName[] = ["lumberjack", "baker", "merchant", "cook", "quartermaster", "farmer-woman", "beekeeper", "shepherd"];

/** Hamlets along the country roads: street lamps and a few residents pottering in front of their houses. */
function HamletLife() {
  const { lamps, homes } = useMemo(() => {
    const country = BUILDINGS.filter((b) => !inTown(b.pos[0], b.pos[1], 3));
    const homes = country.filter((_, i) => i % 2 === 0).slice(0, 6).map((b, i) => {
      // a little patch in front of the door (the door faces the road)
      const fx = Math.sin(b.rotY), fz = Math.cos(b.rotY);
      const [hx, hz] = buildingHalf(b);
      const cx = b.pos[0] + fx * (Math.abs(fx) > 0.5 ? hx + 1.2 : 0), cz = b.pos[1] + fz * (Math.abs(fz) > 0.5 ? hz + 1.2 : 0);
      const area: [number, number, number, number] = Math.abs(fx) > 0.5 ? [cx - 0.8, cz - 2.2, cx + 0.8, cz + 2.2] : [cx - 2.2, cz - 0.8, cx + 2.2, cz + 0.8];
      return { area, name: RESIDENTS[i % RESIDENTS.length] };
    });
    const lamps = alongRoads(14, 0.5, 7, HAMLET_ROADS).filter(([x, z]) => clear(x, z, 0.4)).map(([x, z]): Placement => [x, z, 0]);
    return { lamps, homes };
  }, []);
  return (
    <>
      <BakedInstances name="lamp-post" placements={lamps} />
      {homes.map(({ area, name }, i) => <Wanderer key={i} name={name} area={area} speed={0.8} seed={700 + i} pause={[3, 8]} />)}
    </>
  );
}

/** Harvest fair in the south-east of the village: pumpkin rows, hay stacks, scarecrow and corn shocks. */
function Fairground() {
  const [x0, z0, x1, z1] = FAIRGROUND;
  const pumpkins = useMemo(() => {
    const rand = rng(77);
    const out: Placement[][] = [[], [], []];
    for (let x = x0 + 1.6; x < x1 - 7.4; x += 2.2) for (let z = z0 + 5; z < z1 - 1.2; z += 2.6) out[Math.floor(rand() * 3)].push([x + rand() * 0.4, z + rand() * 0.4, rand() * 6.28, 1.2 + rand() * 0.5]);
    return out;
  }, [x0, z0, x1, z1]);
  return (
    <>
      <BakedInstances name="pumpkin_round" placements={pumpkins[0]} />
      <BakedInstances name="pumpkin_tall" placements={pumpkins[1]} />
      <BakedInstances name="pumpkin_white" placements={pumpkins[2]} />
      <Baked name="scarecrow_harvest" position={[(x0 + x1 - 6) / 2, 0, (z0 + 3 + z1) / 2]} rotation-y={0.4} />
      <Baked name="sign_pumpkin_patch" position={[x0 + 3, 0, z0 + 2.4]} rotation-y={-0.3} />
      <BakedInstances name="hay_bale_stack" placements={[[x1 - 4, z0 + 3, 0.3], [x1 - 3.5, z1 - 3, 1.2]]} />
      <BakedInstances name="hay_bale_round" placements={[[x1 - 2.5, z0 + 7, 0.6], [x1 - 4.6, z0 + 9.4, 2], [x1 - 2.4, z1 - 6.5, 1]]} />
      <BakedInstances name="corn_stalk_bundle" placements={[[x0 + 0.8, z0 + 1.2, 0.2], [x1 - 6, z0 + 1, 1.4], [x1 - 1.2, z1 - 1, 2.2]]} />
      <Baked name="wheelbarrow_pumpkins" position={[x1 - 4.4, 0, z0 + 13]} rotation-y={-1.2} />
      <Wanderer name="farmer-woman" area={[x1 - 6, z0 + 2, x1 - 1, z1 - 2]} speed={0.9} seed={520} pause={[3, 7]} />
      <Wanderer name="turkey_wild" area={[x1 - 6, z0 + 2, x1 - 1, z1 - 2]} speed={0.7} seed={521} />
      <Wanderer name="turkey_poult" area={[x1 - 6, z0 + 2, x1 - 1, z1 - 2]} speed={0.6} seed={522} />
    </>
  );
}

const STILL = { current: { speed: 0 } };

/** Seagulls wheeling over the lake. */
function Gulls({ center, radius }: { center: [number, number]; radius: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    g.children.forEach((c, i) => {
      const a = clock.elapsedTime * (0.25 + i * 0.05) + i * 2.1;
      c.position.set(center[0] + Math.cos(a) * (radius - i * 2), 7 + i * 1.5, center[1] + Math.sin(a) * (radius - i * 2));
      c.rotation.y = -a;
    });
  });
  return (
    <group ref={group}>
      {[0, 1].map((i) => <AnimatedModel key={i} name="seagull" phase={i / 2} />)}
    </group>
  );
}

/** The lake: a jetty to walk out on, a rowboat, an angler and ducks. */
function Lakeside() {
  const [dx0, dz0, dx1] = DOCK;
  const [lx, lz, r] = LAKE;
  const boat = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (boat.current) boat.current.rotation.z = Math.sin(clock.elapsedTime * 1.3) * 0.04;
  });
  return (
    <>
      <mesh geometry={dock(dx1 - dx0)} material={voxelMaterial} position={[dx0, 0, dz0]} castShadow receiveShadow />
      <mesh ref={boat} geometry={rowboat()} material={voxelMaterial} position={[dx1 - 2.4, 0.02, dz0 + 3.4]} rotation-y={0.3} castShadow />
      <AnimatedModel name="rowboat" position={[lx + 4, 0.05, lz - 2]} rotation-y={1.1} />
      <AnimatedModel name="navigator" position={[dx1 - 0.8, 0.3, dz0 + 1]} rotation-y={Math.PI / 2} />
      <AnimatedModel name="deckhand" motion={STILL} position={[dx0 + 4, 0.3, dz0 + 1.6]} rotation-y={Math.PI} />
      <Wanderer name="cook" area={[dx0 - 6, dz0 - 4, dx0 - 2, dz0 - 1]} speed={0.8} seed={560} pause={[3, 7]} />
      <Gulls center={[lx, lz]} radius={r * 0.7} />
      {[0, 1, 2, 3, 4, 5].map((i) => <Wanderer key={i} name="duck" area={[lx - r * 0.6, lz - r * 0.2, lx + r * 0.6, lz + r * 0.6]} speed={0.5} seed={540 + i} />)}
      <BakedInstances name="hay-bale" placements={[[dx0 - 2, dz0 - 2.6, 0.4]]} />
      <mesh geometry={bench()} material={voxelMaterial} position={[dx0 - 1.5, 0, dz0 + 4]} rotation-y={-1.2} castShadow />
    </>
  );
}

/** A villager you could marry, with their name above; gone from here once they move in with you. */
function Suitor({ id, area, seed }: { id: string; area: [number, number, number, number]; seed: number }) {
  const who = SUITORS.find((x) => x.id === id)!;
  const married = useLife((s) => s.spouse === id);
  const labels = useGame((s) => s.started && !s.cutscene);
  const ring = useLife((s) => s.ring && !s.spouse);
  if (married) return null;
  return (
    <>
      <Wanderer name={who.model} area={area} speed={0.7} seed={seed} pause={[3, 7]} />
      {labels && <Label text={who.name} sub={ring ? "♥ propose in the cUSDT shop" : undefined} style="tag" height={0.42} position={[(area[0] + area[2]) / 2, 2.75, (area[1] + area[3]) / 2]} />}
    </>
  );
}

/** The village board at the north entrance of the square: this season's goals and your festival ribbons. */
function VillageBoard() {
  const goals = useProgress((s) => s.goals);
  const counts = useProgress((s) => s.counts);
  const ribbons = useProgress((s) => s.ribbons);
  const season = useGame((s) => s.season);
  const lines = useMemo(() => {
    const place = ["1st", "2nd", "3rd", "4th", "5th"];
    return [
      { text: `Village Board · Season ${season}`, size: 54, color: "#ffe7a3" },
      ...goals.map((g) => ({ text: `${g.done ? "✓" : "○"} ${goalText(g)} (${goalProgress(g, counts)}/${g.target})`, size: 36, color: g.done ? "#9ad66b" : "#fbefd6" })),
      {
        text: ribbons.length ? `Ribbons: ${ribbons.slice(-4).map((r) => `S${r.season} ${place[r.rank - 1] ?? `${r.rank}th`}`).join(" · ")}` : "No festival ribbons yet",
        size: 30,
        color: "#d8c3a0",
      },
    ];
  }, [goals, counts, ribbons, season]);
  return (
    <group position={[-4.3, 0, 9.6]} rotation-y={Math.PI}>
      <mesh geometry={signboard()} material={voxelMaterial} castShadow receiveShadow />
      <TextPanel lines={lines} width={3.2} height={1.36} position={[0, 1.78, 0.12]} />
    </group>
  );
}

/* --------------------------------------------------------- town square */

/**
 * The festival square, by quarter: NW the Zama videotron with benches facing
 * it, NE the market stalls and cider stand, SE the feast tables and price
 * board, SW the festival stage. The four streets cross it through the middle.
 */
function TownSquare() {
  const prices = useGame((s) => s.prices);
  const marketDay = useProgress((s) => s.marketDay);
  const boardLines = useMemo(
    () => [
      { text: "Market Prices", size: 64, color: "#ffe7a3" },
      { text: "Golden Crop: 600 gold", size: 46, color: "#fbefd6" },
      { text: `Pumpkin: ${cropPrice(Crop.Pumpkin, prices)} gold`, size: 46, color: marketDay?.crop === Crop.Pumpkin ? "#ffd23f" : "#fbefd6" },
      { text: `Carrot: ${cropPrice(Crop.Carrot, prices)} gold`, size: 46, color: marketDay?.crop === Crop.Carrot ? "#ffd23f" : "#fbefd6" },
      { text: "from the encrypted total supply", size: 26, color: "#d8c3a0" },
    ],
    [prices, marketDay],
  );
  const stalls: [number, number, number][] = [[4.6, 14.6, 0xc0392b], [8.6, 17.6, 0x2e7d32], [11, 14.2, 0x1f5fa8]];
  return (
    <group>
      {stalls.map(([x, z, tone], i) => (
        <mesh key={i} geometry={stall(tone)} material={voxelMaterial} position={[x, 0, z]} rotation-y={Math.atan2(TX - x, TZ - z)} castShadow receiveShadow />
      ))}
      <group position={[10.4, 0, 30.6]} rotation-y={-Math.PI * 0.75}>
        <mesh geometry={signboard()} material={voxelMaterial} castShadow receiveShadow />
        <TextPanel lines={boardLines} width={3.2} height={1.36} position={[0, 1.78, 0.12]} />
      </group>
      <VillageBoard />
      <Videotron position={[VIDEOTRON.pos[0], 0, VIDEOTRON.pos[1]]} rotationY={VIDEOTRON.rotY} />
      {/* audience benches facing the videotron */}
      {[[-5.4, 15.4], [-3.4, 17.6], [-7.6, 17.8]].map(([x, z], i) => (
        <mesh key={i} geometry={bench()} material={voxelMaterial} position={[x, 0, z]} rotation-y={Math.PI * 0.75} castShadow receiveShadow />
      ))}
      {[[-12.6, 19], [-12.6, 25], [4.6, 10], [-4.6, 34]].map(([x, z], i) => (
        <mesh key={`p${i}`} geometry={planter(i)} material={voxelMaterial} position={[x, 0, z]} rotation-y={Math.abs(x) > 10 ? Math.PI / 2 : 0} castShadow receiveShadow />
      ))}
      <HarvestFestival />
      <Bunting from={[-2.8, 3.4, 10.6]} to={[11, 3.4, 19]} />
      <Bunting from={[11, 3.4, 25]} to={[2.8, 3.4, 33.4]} />
      <Bunting from={[-2.8, 3.4, 10.6]} to={[2.8, 3.4, 33.4]} />
      <Wanderer name="farmer-woman" area={[TX - 3, TZ - 5, TX + 5, TZ + 4]} speed={1.2} seed={41} pause={[2, 6]} />
      <Wanderer name="hen" area={[3, 24, 8, 27]} speed={0.7} seed={42} />
    </group>
  );
}

const BUNTING = ["#e63946", "#ffd166", "#06d6a0", "#118ab2", "#f78fb3", "#ffffff"];

/** Harvest Festival dressing: feast tables, cider stand, prize pumpkins and corn shocks round the stage. */
function HarvestFestival() {
  return (
    <>
      <group position={[6.6, 0, 27.6]} rotation-y={Math.PI / 4}>
        <Baked name="feast_table_long" scale={1.2} />
        <Baked name="feast_bench" position={[0, 0, 1]} scale={1.2} />
        <Baked name="feast_bench" position={[0, 0, -1]} scale={1.2} />
        <Baked name="lantern_candle" position={[0.6, 0.96, 0]} scale={0.8} />
        <Baked name="apple_basket_red" position={[-0.6, 0.96, 0.1]} />
      </group>
      <Baked name="cider_barrel_stand" position={[12.4, 0, 17.6]} rotation-y={-Math.PI / 2} scale={1.2} />
      <Baked name="chalkboard_cider_sign" position={[12.2, 0, 20]} rotation-y={-Math.PI / 2.4} scale={1.1} />
      <Baked name="sign_happy_harvest" position={[-3.4, 0, 32.4]} rotation-y={Math.PI * 0.85} scale={1.2} />
      <Baked name="pumpkin_giant" position={[-11, 0, 23.6]} rotation-y={0.3} />
      <BakedInstances name="pumpkin_round" placements={[[-12.4, 25.6, 0.4, 1.6], [-9.4, 25.2, 1, 1.5], [-11.8, 27.4, 2, 1.4]]} />
      <BakedInstances name="corn_stalk_bundle" placements={[[-12.6, 30.2, 0.3], [-10.4, 32.2, 1.2], [-1.8, 31, 2.2]]} />
      <BakedInstances name="hay_bale_round" placements={[[9.6, 25.2, 0.6], [11.6, 28, 1.8]]} />
      <BakedInstances name="hay-bale" placements={[[3.6, 30.6, 0.4], [5, 31.6, -0.3]]} />
      <BakedInstances name="apple_basket_green" placements={[[3.4, 25.2, 0.5], [9.4, 22.6, 1.4]]} />
      <mesh geometry={barrel()} material={voxelMaterial} position={[13, 0, 23.6]} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[12.4, 0, 24.6]} castShadow />
      <Baked name="flag-large-green" position={[-9.8, 0, 24.4]} rotation-y={2.36} />
      <Baked name="flag-large-red" position={[-10.6, 0, 33]} rotation-y={2.36} />
      <Wanderer name="turkey_cute" area={[2, 24, 9, 30]} speed={0.8} seed={301} pause={[2, 5]} />
      <AnimatedModel name="carol-singer" position={[-6.6, 0.75, 28.6]} rotation-y={Math.PI * 0.75} />
      <Wanderer name="baker" area={[-1.4, 37, 1.4, 43]} speed={0.9} seed={302} pause={[3, 7]} />
      <Wanderer name="merchant" area={[4, 11.5, 10, 13]} speed={0.9} seed={303} pause={[3, 7]} />
      {/* Anna minds the green dairy stall */}
      <Suitor id="anna" area={[7.2, 18.8, 9.4, 19.6]} seed={304} />
    </>
  );
}

/** String of little pennant flags sagging between two lantern posts. */
function Bunting({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  // all pennants in one vertex-coloured geometry: one draw call per string
  const geometry = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const n = Math.floor(a.distanceTo(b) / 0.7);
    const side = new THREE.Vector3(to[2] - from[2], 0, -(to[0] - from[0])).normalize().multiplyScalar(0.22);
    const pos: number[] = [], col: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * 0.9;
      pos.push(p.x - side.x, p.y, p.z - side.z, p.x + side.x, p.y, p.z + side.z, p.x, p.y - 0.42, p.z);
      c.set(BUNTING[i % BUNTING.length]);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [from, to]);
  return (
    <mesh geometry={geometry}>
      <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
    </mesh>
  );
}

/** Villager walking a fixed loop of waypoints along the village roads. */
function Stroller({ name, route, seed }: { name: AssetName; route: [number, number][]; seed: number }) {
  const group = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 1 });
  const state = useRef({ i: seed % route.length, x: route[seed % route.length][0], z: route[seed % route.length][1], wait: 0 });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const s = state.current;
    if (s.wait > 0) {
      s.wait -= dt;
      motion.current.speed = 0;
      return;
    }
    const [tx, tz] = route[s.i];
    const dx = tx - s.x, dz = tz - s.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.1) {
      s.i = (s.i + 1) % route.length;
      if (s.i === 0) s.wait = 3;
      return;
    }
    const step = Math.min(d, 1.6 * dt);
    s.x += (dx / d) * step;
    s.z += (dz / d) * step;
    motion.current.speed = 1;
    g.position.set(s.x, groundHeight(s.x, s.z), s.z);
    g.visible = !runtime.keepClear?.(s.x, s.z);
    let diff = Math.atan2(dx, dz) - g.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    g.rotation.y += diff * Math.min(1, dt * 8);
  });
  return (
    <group ref={group}>
      <AnimatedModel name={name} motion={motion} />
    </group>
  );
}

/* ------------------------------------------------- busy homestead edges */

/**
 * One of your milk cows: grazes around the paddock, stands still while you walk
 * over or milk her, and is clickable (or aimable with the crosshair) to start.
 */
function MilkCow({ index }: { index: number }) {
  const g = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const milked = useGame((s) => s.milkedToday.includes(index));
  const herd = useProgress((s) => cowCount(s.upgrades));
  const [sx, sz] = cowStall(index, herd);
  const rand = useMemo(() => rng(4100 + index * 77), [index]);
  // each cow ambles around her own stall (so the row stays tidy), mostly facing the yard
  const st = useRef({ x: sx, z: sz, yaw: 0, tx: sx, tz: sz, wait: 1 + index * 1.5 });
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = useGame.getState();
    const c = st.current;
    const held = s.pendingMilk === index || s.milking?.cow === index;
    let turnTo = c.yaw;
    if (held) {
      motion.current.speed = 0;
    } else if (c.wait > 0) {
      c.wait -= dt;
      motion.current.speed = 0;
      turnTo = 0; // idle: face the yard
      if (c.wait <= 0) {
        c.tx = sx + (rand() * 2 - 1) * 0.5;
        c.tz = sz + (rand() * 2 - 1) * 0.8;
      }
    } else {
      const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
      if (d < 0.08) c.wait = 2.5 + rand() * 5;
      else {
        c.x += (dx / d) * Math.min(d, 0.4 * dt);
        c.z += (dz / d) * Math.min(d, 0.4 * dt);
        turnTo = Math.atan2(dx, dz);
        motion.current.speed = 0.5;
      }
    }
    let diff = turnTo - c.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    c.yaw += diff * Math.min(1, dt * 2.5);
    runtime.cows[index] = { x: c.x, z: c.z, yaw: c.yaw };
    const gr = g.current;
    if (!gr) return;
    const t = clock.elapsedTime + index * 1.7;
    gr.position.set(c.x, motion.current.speed ? 0 : Math.sin(t * 1.6) * 0.012, c.z); // breathing while she stands
    gr.rotation.set(0, c.yaw, motion.current.speed ? 0 : Math.sin(t * 0.8) * 0.012);
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6 || useGame.getState().cameraMode !== "iso") return;
    e.stopPropagation();
    useGame.getState().goMilk(index);
  };
  return (
    <>
      <group
        ref={g}
        userData={{ cow: index }}
        onClick={click}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <AnimatedModel name="cow" motion={motion} />
        {!milked && <Label text="🥛 Milk me" style="tag" height={0.36} position={[0, 2.25, 0]} />}
      </group>
      <Baked name="hay-bale" position={[sx, 0, sz + 2.7]} rotation-y={Math.PI / 2} scale={0.9} />
    </>
  );
}

/** Livestock paddock, wheat field and kitchen garden around the player's farm, with farmhands at work. */
function HomesteadLife() {
  const [hx, hz] = FARM_BY_ID.player.center;
  const [px0, pz0, px1, pz1] = PADDOCK;
  const [vx0, vz0, vx1, vz1] = VEG_GARDEN;
  const beds = useMemo(() => {
    const out: Placement[] = [];
    for (let x = vx0 + 1.6; x < vx1 - 1; x += 3) for (let z = vz0 + 1.2; z < vz1 - 1; z += 2.2) out.push([x, z, 0]);
    return out;
  }, [vx0, vz0, vx1, vz1]);
  const [wx0, wz0, wx1, wz1] = WHEAT;
  const herd = useProgress((s) => cowCount(s.upgrades));
  return (
    <>
      {Array.from({ length: herd }, (_, i) => <MilkCow key={i} index={i} />)}
      {/* the other animals each graze their own patch of the yard south of the cow row, so they never bump into each other */}
      <Wanderer name="pig" area={[px0 + 1.4, pz0 + 7, px0 + 3.4, pz1 - 1.4]} speed={0.8} seed={203} />
      <Wanderer name="pig" area={[px0 + 4.4, pz0 + 7, px0 + 6.2, pz1 - 1.4]} speed={0.8} seed={204} />
      <Wanderer name="horse" area={[px0 + 7.6, pz0 + 7.2, px0 + 8.6, pz1 - 1.6]} speed={1} seed={205} />
      <Wanderer name="sheep" area={[px1 - 2.4, pz0 + 7, px1 - 1.3, pz1 - 2.8]} speed={0.6} seed={206} />
      <Baked name="water-trough" position={[px1 - 1.6, 0, pz1 - 1.2]} />

      <BakedInstances name="vegetable-bed" placements={beds} />
      <AnimatedModel name="gardener" position={[vx1 - 0.6, 0, vz0 + 2.2]} rotation-y={-Math.PI / 2} phase={0.4} />
      <Wanderer name="farmer-woman" area={[vx0, vz0 - 1.4, vx1, vz0]} speed={0.9} seed={207} pause={[2, 5]} />
      <Wanderer name="hen" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.7} seed={208} />
      <Wanderer name="hen" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.7} seed={209} />

      <BakedInstances name="wheat_sheaf" placements={[[wx0 + 0.6, wz1 + 0.6, 0.2], [wx0 + 4, wz1 + 0.7, 1], [wx1 - 0.6, wz1 + 0.6, 2.1], [wx1 - 3.4, wz1 + 0.8, 0.7]]} />
      <Baked name="sign_pumpkin_patch" position={[hx - 4.2, 0, hz + 11.4]} rotation-y={0.25} />
      <Baked name="wheelbarrow_pumpkins" position={[hx + 4.6, 0, hz + 11.6]} rotation-y={-0.5} />
      <BakedInstances name="corn_stalk_bundle" placements={[[hx - 10.6, hz + 9.6, 0.4], [hx + 10.6, hz + 9.6, 1.1], [hx + 10.6, hz - 11.6, 2.4]]} />
      <BakedInstances name="pumpkin_round" placements={[[hx - 3.2, hz - 3.6, 0.3, 1.5], [hx - 2.4, hz - 3.2, 1.4, 1.3], [hx - 9.6, hz - 4.2, 2, 1.6]]} />
      <Wanderer name="turkey_wild" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.7} seed={211} />
      <Wanderer name="turkey_poult" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.6} seed={212} />
      <Wanderer name="turkey_poult" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.6} seed={213} />
      <Wanderer name="grandpa" area={[wx0, wz1, wx1, wz1 + 1.5]} speed={0.8} seed={210} pause={[2, 6]} />
      <BakedInstances name="hay-bale" placements={[[wx0 + 1, wz1 + 1.4, 0.1], [wx0 + 2.6, wz1 + 1.5, -0.2]]} />
      <Baked name="wheelbarrow" position={[wx0 - 0.8, 0, wz0 + 2]} rotation-y={0.5} />
    </>
  );
}

/* ------------------------------------------------------- village areas */

function Pasture() {
  const [x0, z0, x1, z1] = PASTURE;
  const inner: [number, number, number, number] = [x0 + 1.5, z0 + 1.5, x1 - 1.5, z1 - 1.5];
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((i) => <Wanderer key={i} name="sheep" area={inner} speed={0.6} seed={100 + i} pause={[2, 7]} />)}
      <Wanderer name="shepherd" area={inner} speed={0.9} seed={110} pause={[3, 8]} />
      <Wanderer name="sheepdog" area={inner} speed={2} seed={111} pause={[1, 4]} />
      <Baked name="water-trough" position={[x0 + 3, 0, z1 - 2.5]} />
      <BakedInstances name="hay-bale" placements={[[x1 - 3, z0 + 2.5, 0.3], [x1 - 4.6, z0 + 2.2, -0.2]]} />
    </>
  );
}

function Orchard() {
  const [x0, z0, x1, z1] = ORCHARD;
  const trees = useMemo(() => {
    const rand = rng(77);
    const out: Placement[] = [];
    for (let x = x0 + 2; x <= x1 - 2; x += 4.6)
      for (let z = z0 + 2; z <= z1 - 5; z += 4.6) out.push([x + (rand() - 0.5), z + (rand() - 0.5), rand() * 6.28, 0.9 + rand() * 0.25]);
    return out;
  }, [x0, z0, x1, z1]);
  return (
    <>
      <BakedInstances name="apple-tree" placements={trees} />
      {[0, 1, 2, 3].map((i) => <AnimatedModel key={i} name="beehive" position={[x0 + 3 + i * 3.4, 0, z1 - 1.5]} phase={i / 4} />)}
      <Wanderer name="beekeeper" area={[x0 + 1, z1 - 4, x1 - 1, z1 - 2.5]} speed={0.9} seed={120} pause={[3, 7]} />
    </>
  );
}

/** A fenced vegetable garden (the fence itself is in FENCES) with a gardener at work. */
function Garden({ rect }: { rect: [number, number, number, number] }) {
  const [x0, z0, x1, z1] = rect;
  const beds = useMemo(() => {
    const out: Placement[] = [];
    for (let x = x0 + 2.5; x < x1 - 1; x += 3.6) for (let z = z0 + 2; z < z1 - 1; z += 2.4) out.push([x, z, 0]);
    return out;
  }, [x0, z0, x1, z1]);
  return (
    <>
      <BakedInstances name="vegetable-bed" placements={beds} />
      <AnimatedModel name="gardener" position={[x1 - 2, 0, z0 + 3.3]} rotation-y={-Math.PI / 2} />
      <Baked name="wheelbarrow" position={[x1 - 1.6, 0, z1 - 1.8]} rotation-y={0.4} />
    </>
  );
}

/** Across the back lane, beside Hilde's orchard: a kitchen garden with beehives and a scarecrow. */
function KitchenGarden() {
  const [x0, z0, x1, z1] = KITCHEN_GARDEN;
  return (
    <>
      <Garden rect={KITCHEN_GARDEN} />
      <Baked name="scarecrow_harvest" position={[x0 + 1.4, 0, z0 + 2.8]} rotation-y={0.5} />
      {[0, 1].map((i) => <AnimatedModel key={i} name="beehive" position={[x0 + 4 + i * 2.6, 0, z1 - 1.1]} phase={i / 2} />)}
      <BakedInstances name="pumpkin_round" placements={[[x1 - 4.5, z1 - 1.2, 0.4, 1.3], [x1 - 6, z1 - 1, 1.6, 1.2]]} />
      <Wanderer name="farmer-woman" area={[x0 + 5, z1 - 1.6, x1 - 4, z1 - 0.8]} speed={0.8} seed={880} pause={[3, 7]} />
      {/* Theo, the beekeeper who lives next to Oma Hilde, pottering by the door (until he marries you) */}
      <Suitor id="theo" area={[BEEKEEPER_HOUSE.pos[0] - 1.6, BEEKEEPER_HOUSE.pos[1] + 3.2, BEEKEEPER_HOUSE.pos[0] + 1.6, BEEKEEPER_HOUSE.pos[1] + 4.4]} seed={881} />
    </>
  );
}

function PondLife() {
  const [px, pz, r] = POND;
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => <Wanderer key={i} name="duck" area={[px - r + 1, pz - r + 1, px + r - 1, pz + r - 1]} speed={0.5} seed={130 + i} />)}
    </>
  );
}

/* ------------------------------------------------------------- lanterns */

/** Lanterns at the farm gates and round the square. */
const LIT: [number, number][] = [
  ...FARMS.map((f) => [f.center[0] - 2.6, f.center[1] + 10.6] as [number, number]),
  [-2.8, 10.6],
  [11, 19],
  [11, 25],
  [2.8, 33.4],
];
/** Real point lights are expensive (every material loops over them): a few follow the player between lamps. */
const LIGHT_POOL = 4;

function Lanterns() {
  const { post, glass } = lanternPost();
  const posts = useMemo(() => {
    const road = alongRoads(12, 0.6, 5).filter(([x, z]) => clear(x, z, 0.4) && Math.hypot(x - TX, z - TZ) > SQUARE_RADIUS + 1);
    return [...LIT, ...road].map(([x, z]): Placement => [x - 0.1, z - 0.1, 0]);
  }, []);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const pool = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffb04a", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  const poolGeo = useMemo(() => new THREE.CircleGeometry(2.6, 20).rotateX(-Math.PI / 2).translate(0.1, 0.04, 0.1), []);
  const next = useRef(0);
  useFrame(({ clock, camera }) => {
    pool.opacity = runtime.night * 0.22; // fake light pools under every lamp
    if (clock.elapsedTime > next.current) {
      next.current = clock.elapsedTime + 0.5;
      // light the lamps nearest to what the camera looks at (works for cutscenes too)
      const p = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(18).add(camera.position);
      const nearest = [...posts].sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z)).slice(0, LIGHT_POOL);
      nearest.forEach(([x, z], i) => lights.current[i]?.position.set(x + 0.1, 2.6, z + 0.1));
    }
    for (const l of lights.current) if (l) l.intensity = runtime.night * 14;
  });
  return (
    <>
      <VoxelInstances geometry={post} material={voxelMaterial} placements={posts} />
      <VoxelInstances geometry={glass} material={glowMaterial} placements={posts} shadows={false} />
      <VoxelInstances geometry={poolGeo} material={pool} placements={posts} shadows={false} />
      {Array.from({ length: LIGHT_POOL }, (_, i) => (
        <pointLight key={i} ref={(l) => { lights.current[i] = l; }} color="#ffb04a" distance={11} decay={1.6} intensity={0} />
      ))}
    </>
  );
}

/* ----------------------------------------------------------- neighbours */

function Neighbours() {
  const hasRival = useChain((s) => !!s.rival);
  return (
    <>
      {FARMS.filter((f) => f.id !== "player").map((f, i) => (
        <Neighbour key={f.id} id={f.id} seed={i + 1} away={f.id === RIVAL_FARM && hasRival} />
      ))}
    </>
  );
}

/** Daily routine: tend the beds (DAY/DUSK), gather at the market (MORNING), "sleep" by the door (NIGHT). */
function pickTarget(id: FarmId, rand: () => number): [number, number] {
  const phase = useGame.getState().phase;
  const [cx, cz] = FARM_BY_ID[id].center;
  if (phase === "MORNING") {
    const a = rand() * Math.PI * 2, r = 3 + rand() * 4;
    return [TX + Math.cos(a) * r, TZ + Math.sin(a) * r];
  }
  if (phase === "NIGHT") return [cx + HOUSE_OFFSET[0] + 1.5, cz - 3.4];
  return [cx - 2.5 + rand() * 9, cz - 2 + rand() * 9];
}

function Neighbour({ id, seed, away = false }: { id: FarmId; seed: number; away?: boolean }) {
  const def = FARM_BY_ID[id];
  const rand = useMemo(() => rng(seed * 7919), [seed]);
  const group = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const pos = useRef(new THREE.Vector3(def.center[0], 0, def.center[1] + 3));
  const target = useRef<[number, number]>(pickTarget(id, rand));
  const queue = useRef<[number, number][]>([]);
  const wait = useRef(0);
  const lastPhase = useRef(useGame.getState().phase);
  const phase = useGame((s) => s.phase);
  const labels = useGame((s) => s.started && !s.cutscene);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const p = pos.current;
    g.visible = useGame.getState().cutscene !== "festival" && !runtime.keepClear?.(p.x, p.z); // on the festival benches / out of the cart's way
    const current = useGame.getState().phase;
    if (current !== lastPhase.current) {
      lastPhase.current = current;
      const dest = pickTarget(id, rand);
      // trips between the farm and the square follow the farm's road
      const atSquare = Math.hypot(p.x - TX, p.z - TZ) < 20;
      const toSquare = Math.hypot(dest[0] - TX, dest[1] - TZ) < 20;
      if (toSquare && !atSquare) queue.current = [...def.route, dest];
      else if (atSquare && !toSquare) queue.current = [...[...def.route].reverse(), dest];
      else queue.current = [dest];
      target.current = queue.current.shift()!;
      wait.current = rand() * 1.5;
    }
    const dx = target.current[0] - p.x, dz = target.current[1] - p.z;
    const d = Math.hypot(dx, dz);
    if (wait.current > 0) {
      wait.current -= dt;
      motion.current.speed = 0;
    } else if (d < 0.2) {
      if (queue.current.length) {
        target.current = queue.current.shift()!;
      } else {
        wait.current = 1 + rand() * 3;
        target.current = pickTarget(id, rand);
        motion.current.speed = 0;
      }
    } else {
      const travelling = queue.current.length > 0 || d > 15;
      const v = travelling ? 8 : 2.2;
      p.x += (dx / d) * Math.min(d, v * dt);
      p.z += (dz / d) * Math.min(d, v * dt);
      motion.current.speed = travelling ? 1.8 : 1;
      let diff = Math.atan2(dx, dz) - g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      g.rotation.y += diff * Math.min(1, dt * 8);
    }
    p.y = groundHeight(p.x, p.z);
    g.position.copy(p);
  });

  if (away) return null; // gone to town: a rival farms here tonight
  return (
    <group ref={group}>
      <AnimatedModel name={def.avatar} motion={motion} />
      {labels && (
        <Label text={def.owner} sub={phase === "MORNING" ? "psst…" : undefined} style="tag" height={phase === "MORNING" ? 0.75 : 0.45} overlay position={[0, 2.75, 0]} />
      )}
    </group>
  );
}
