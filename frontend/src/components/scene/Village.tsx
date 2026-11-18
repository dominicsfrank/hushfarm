"use client";
/**
 * Village life between the farms: town square market, sheep pasture, apple
 * orchard with bees, duck pond, community garden, hilltop windmill, lanterns
 * and the four AI neighbours walking their daily routine.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { useGame } from "@/game/store";
import { FARM_BY_ID, FARMS, type FarmId, GARDEN, groundHeight, HOUSE_OFFSET, ORCHARD, PADDOCK, PASTURE, POND, SHOPS, TOWN_SQUARE, VEG_GARDEN, VIDEOTRON, WHEAT } from "@/game/world";
import { barrel, bench, lanternPost, planter, shop, signboard, signpost, stall } from "@/three/models";
import { glowMaterial, runtime, voxelMaterial } from "@/three/shared";
import { rng } from "@/three/voxel";
import { AnimatedModel, Baked, BakedInstances, type Motion, type Placement, Wanderer } from "./Assets3D";
import { fenceRect } from "./Farm";
import { Videotron } from "./Videotron";

const [TX, TZ] = TOWN_SQUARE;
const FACE_CAMERA = Math.PI / 4;

export function Village() {
  return (
    <>
      <TownSquare />
      <Pasture />
      <Orchard />
      <Garden />
      <HomesteadLife />
      <PondLife />
      <AnimatedModel name="windmill" position={[-35.5, 0, -37]} rotation-y={0.5} />
      <mesh geometry={signpost()} material={voxelMaterial} position={[2.6, 0, 12.4]} rotation-y={0.3} castShadow />
      <mesh geometry={signpost()} material={voxelMaterial} position={[2.4, 0, -14]} rotation-y={-0.4} castShadow />
      <Lanterns />
      <Neighbours />
      <Stroller name="farmer-woman" seed={3} route={[[24, 17], [7, 6], [1.8, 0.5], [1.8, -14], [1.8, 0.5], [7, 6]]} />
      <Stroller name="beekeeper" seed={4} route={[[25, -27], [25, -2], [17, -1.2], [25, -2]]} />
      <Stroller name="shepherd" seed={5} route={[[-14, -1.5], [-28, -1.5], [-28, 14], [-28, -1.5]]} />
    </>
  );
}

/* --------------------------------------------------------- town square */

function TownSquare() {
  const prices = useGame((s) => s.prices);
  const stalls = useMemo(() => [{ a: -0.2, tone: 0xc0392b }, { a: 1.5, tone: 0x2e7d32 }, { a: 3.3, tone: 0x1f5fa8 }], []);
  return (
    <group>
      <AnimatedModel name="well" position={[TX, 0, TZ]} />
      {stalls.map(({ a, tone }, i) => {
        const x = TX + Math.cos(a) * 7, z = TZ + Math.sin(a) * 7;
        return <mesh key={i} geometry={stall(tone)} material={voxelMaterial} position={[x, 0, z]} rotation-y={Math.atan2(TX - x, TZ - z)} castShadow receiveShadow />;
      })}
      <group position={[TX - 3, 0, TZ + 6.5]} rotation-y={FACE_CAMERA}>
        <mesh geometry={signboard()} material={voxelMaterial} castShadow receiveShadow />
        <Html transform position={[0, 1.8, 0.12]} distanceFactor={5.5} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <div className="price-board">
            <div className="price-board__title">Market Prices</div>
            <div>Golden Crop: <b>{prices.golden ?? "???"}</b></div>
            <div>Pumpkin: <b>{prices.pumpkin}</b></div>
            <div>Carrot: <b>{prices.carrot}</b></div>
            <div className="price-board__foot">from encrypted aggregate supply</div>
          </div>
        </Html>
      </group>
      <BakedInstances name="hay-bale" placements={[[TX + 6, TZ + 5, 0.4], [TX + 7.4, TZ + 4.2, -0.3]]} />
      <Baked name="wheelbarrow" position={[TX + 8.6, 0, TZ - 3]} rotation-y={2.2} />
      <mesh geometry={barrel()} material={voxelMaterial} position={[TX - 6.5, 0, TZ + 2.5]} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[TX - 7.2, 0, TZ + 3.4]} castShadow />
      {SHOPS.map((s) => <Shop key={s.name} {...s} />)}
      <Videotron position={[VIDEOTRON.pos[0], 0, VIDEOTRON.pos[1]]} rotationY={VIDEOTRON.rotY} />
      <HarvestFestival />
      {[[TX - 8.6, TZ + 5.4, 2.2], [TX + 5.6, TZ - 8.4, -0.6], [TX + 9, TZ + 6.6, 3.9]].map(([x, z, r], i) => (
        <mesh key={i} geometry={bench()} material={voxelMaterial} position={[x, 0, z]} rotation-y={r} castShadow receiveShadow />
      ))}
      {[[TX - 4, TZ - 10.2, 0], [TX + 10.2, TZ + 3, Math.PI / 2], [TX - 10, TZ - 4, Math.PI / 2], [TX + 3.5, TZ + 10.2, 0]].map(([x, z, r], i) => (
        <mesh key={`p${i}`} geometry={planter(i)} material={voxelMaterial} position={[x, 0, z]} rotation-y={r} castShadow receiveShadow />
      ))}
      <Bunting from={[TX - 9, 3.4, TZ - 2]} to={[TX + 4, 3.4, TZ + 9.5]} />
      <Bunting from={[TX - 9, 3.4, TZ - 2]} to={[TX + 6, 3.2, TZ - 9]} />
      <Wanderer name="farmer-woman" area={[TX - 6, TZ - 6, TX + 6, TZ + 6]} speed={1.2} seed={41} pause={[2, 6]} />
      <Wanderer name="hen" area={[TX + 3, TZ + 2, TX + 8, TZ + 7]} speed={0.7} seed={42} />
    </group>
  );
}

function Shop({ name, pos, rotY, wall, roof, awning }: (typeof SHOPS)[number]) {
  const m = shop(wall, roof, awning);
  return (
    <group position={[pos[0], 0, pos[1]]} rotation-y={rotY}>
      <group position={m.offset}>
        <mesh geometry={m.main} material={voxelMaterial} castShadow receiveShadow />
        <mesh geometry={m.glow} material={glowMaterial} />
      </group>
      <Html transform position={[0, 2.3, 2.62]} distanceFactor={4.2} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
        <div className="shop-sign">{name}</div>
      </Html>
    </group>
  );
}

const BUNTING = ["#e63946", "#ffd166", "#06d6a0", "#118ab2", "#f78fb3", "#ffffff"];

/** Harvest Festival dressing on the square: feast tables, cider stand, prize pumpkin, corn shocks. */
function HarvestFestival() {
  return (
    <>
      <Baked name="sign_happy_harvest" position={[TX - 7.4, 0, TZ - 7.4]} rotation-y={Math.PI / 4} scale={1.2} />
      <group position={[TX - 3.6, 0, TZ + 3.2]} rotation-y={Math.PI / 4}>
        <Baked name="feast_table_long" scale={1.2} />
        <Baked name="feast_bench" position={[0, 0, 1]} scale={1.2} />
        <Baked name="feast_bench" position={[0, 0, -1]} scale={1.2} />
        <Baked name="lantern_candle" position={[0.6, 0.96, 0]} scale={0.8} />
        <Baked name="apple_basket_red" position={[-0.6, 0.96, 0.1]} />
      </group>
      <Baked name="cider_barrel_stand" position={[TX + 8.4, 0, TZ + 0.6]} rotation-y={-Math.PI / 2} scale={1.2} />
      <Baked name="chalkboard_cider_sign" position={[TX + 8.2, 0, TZ - 1.6]} rotation-y={-Math.PI / 2.4} scale={1.1} />
      <Baked name="pumpkin_giant" position={[TX - 2.5, 0, TZ - 8.6]} rotation-y={0.3} />
      <BakedInstances name="pumpkin_round" placements={[[TX - 4.2, TZ - 8.2, 0.4, 1.6], [TX - 1, TZ - 9, 1, 1.5], [TX - 3.6, TZ - 9.6, 2, 1.4]]} />
      <BakedInstances name="corn_stalk_bundle" placements={[[TX - 8.4, TZ - 1.2, 0.3], [TX + 4.8, TZ + 9, 1.2], [TX + 6.6, TZ - 8.2, 2.2]]} />
      <BakedInstances name="hay_bale_round" placements={[[TX + 9.4, TZ + 6.2, 0.6], [TX - 9.6, TZ + 3.6, 1.8]]} />
      <BakedInstances name="apple_basket_green" placements={[[TX + 6.2, TZ - 2.4, 0.5], [TX - 6, TZ + 5.6, 1.4]]} />
      <Wanderer name="turkey_cute" area={[TX + 2, TZ + 5, TX + 8, TZ + 9]} speed={0.8} seed={301} pause={[2, 5]} />
    </>
  );
}

/** String of little pennant flags sagging between two lantern posts. */
function Bunting({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const flags = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const n = Math.floor(a.distanceTo(b) / 0.7);
    return Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5) / n;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * 0.9;
      return { p, c: BUNTING[i % BUNTING.length] };
    });
  }, [from, to]);
  const rotY = Math.atan2(to[0] - from[0], to[2] - from[2]) + Math.PI / 2;
  const tri = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.42, 0], 3));
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <group>
      {flags.map(({ p, c }, i) => (
        <mesh key={i} geometry={tri} position={p} rotation-y={rotY}>
          <meshLambertMaterial color={c} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/** Villager walking a fixed loop of waypoints along the village roads. */
function Stroller({ name, route, seed }: { name: "farmer-woman" | "beekeeper" | "shepherd"; route: [number, number][]; seed: number }) {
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

/** Livestock paddock, wheat field and kitchen garden around the player's farm, with farmhands at work. */
function HomesteadLife() {
  const [px0, pz0, px1, pz1] = PADDOCK;
  const paddockFence = useMemo(() => fenceRect(px0, pz0, px1, pz1, 1.6), [px0, pz0, px1, pz1]);
  const inner: [number, number, number, number] = [px0 + 1.2, pz0 + 1.2, px1 - 1.2, pz1 - 1.2];
  const [vx0, vz0, vx1, vz1] = VEG_GARDEN;
  const beds = useMemo(() => {
    const out: Placement[] = [];
    for (let x = vx0 + 1.6; x < vx1 - 1; x += 3) for (let z = vz0 + 1.2; z < vz1 - 1; z += 2.2) out.push([x, z, 0]);
    return out;
  }, [vx0, vz0, vx1, vz1]);
  const [wx0, wz0, wx1, wz1] = WHEAT;
  return (
    <>
      <BakedInstances name="fence" placements={paddockFence} />
      <Wanderer name="cow" area={inner} speed={0.6} seed={201} />
      <Wanderer name="cow" area={inner} speed={0.6} seed={202} />
      <Wanderer name="pig" area={inner} speed={0.8} seed={203} />
      <Wanderer name="pig" area={inner} speed={0.8} seed={204} />
      <Wanderer name="horse" area={inner} speed={1} seed={205} />
      <Wanderer name="sheep" area={inner} speed={0.6} seed={206} />
      <Baked name="water-trough" position={[px0 + 2.6, 0, pz1 - 1.6]} />
      <BakedInstances name="hay-bale" placements={[[px1 - 2, pz0 + 1.8, 0.2], [px1 - 3.4, pz0 + 1.6, -0.3], [px1 - 2.6, pz0 + 2.9, 1.2]]} />

      <BakedInstances name="vegetable-bed" placements={beds} />
      <AnimatedModel name="gardener" position={[vx1 - 0.6, 0, vz0 + 2.2]} rotation-y={-Math.PI / 2} phase={0.4} />
      <Wanderer name="farmer-woman" area={[vx0, vz0 - 1.4, vx1, vz0]} speed={0.9} seed={207} pause={[2, 5]} />
      <Wanderer name="hen" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.7} seed={208} />
      <Wanderer name="hen" area={[vx0, vz1, vx1, vz1 + 2]} speed={0.7} seed={209} />

      <AnimatedModel name="tractor" position={[(wx0 + wx1) / 2, 0, wz0 - 1.1]} rotation-y={Math.PI / 2} />
      <BakedInstances name="wheat_sheaf" placements={[[wx0 + 0.6, wz1 + 0.6, 0.2], [wx0 + 4, wz1 + 0.7, 1], [wx1 - 0.6, wz1 + 0.6, 2.1], [wx1 - 3.4, wz1 + 0.8, 0.7]]} />
      <BakedInstances name="hay_bale_round" placements={[[px0 + 2, pz0 + 2, 0.4], [px1 - 5, pz1 - 1.6, 1.3]]} />
      <Baked name="sign_pumpkin_patch" position={[-4.2, 0, 11.4]} rotation-y={0.25} />
      <Baked name="wheelbarrow_pumpkins" position={[4.6, 0, 11.6]} rotation-y={-0.5} />
      <BakedInstances name="corn_stalk_bundle" placements={[[-10.6, 9.6, 0.4], [10.6, 9.6, 1.1], [10.6, -11.6, 2.4]]} />
      <BakedInstances name="pumpkin_round" placements={[[-3.2, -3.6, 0.3, 1.5], [-2.4, -3.2, 1.4, 1.3], [-9.6, -4.2, 2, 1.6]]} />
      <Wanderer name="turkey_wild" area={inner} speed={0.7} seed={211} />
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
  const fences = useMemo(() => fenceRect(x0, z0, x1, z1), [x0, z0, x1, z1]);
  const inner: [number, number, number, number] = [x0 + 1.5, z0 + 1.5, x1 - 1.5, z1 - 1.5];
  return (
    <>
      <BakedInstances name="fence" placements={fences} />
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

function Garden() {
  const [x0, z0, x1, z1] = GARDEN;
  const beds = useMemo(() => {
    const out: Placement[] = [];
    for (let x = x0 + 2.5; x < x1 - 1; x += 3.6) for (let z = z0 + 2; z < z1 - 1; z += 2.4) out.push([x, z, 0]);
    return out;
  }, [x0, z0, x1, z1]);
  const fences = useMemo(() => fenceRect(x0, z0, x1, z1, 2), [x0, z0, x1, z1]);
  return (
    <>
      <BakedInstances name="vegetable-bed" placements={beds} />
      <BakedInstances name="fence" placements={fences} />
      <AnimatedModel name="gardener" position={[x1 - 2, 0, z0 + 3.3]} rotation-y={-Math.PI / 2} />
      <Baked name="wheelbarrow" position={[x1 - 1.6, 0, z1 - 1.8]} rotation-y={0.4} />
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

const LANTERNS: [number, number][] = [
  ...FARMS.map((f) => [f.center[0] - 2.6, f.center[1] + 10.6] as [number, number]),
  [TX - 9, TZ - 2],
  [TX + 4, TZ + 9.5],
  [-17, 26],
];

function Lanterns() {
  const { post, glass } = lanternPost();
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  useFrame(() => {
    for (const l of lights.current) if (l) l.intensity = runtime.night * 14;
  });
  return (
    <>
      {LANTERNS.map(([x, z], i) => (
        <group key={i} position={[x - 0.1, 0, z - 0.1]}>
          <mesh geometry={post} material={voxelMaterial} castShadow />
          <mesh geometry={glass} material={glowMaterial} />
          <pointLight ref={(l) => { lights.current[i] = l; }} position={[0.1, 2.6, 0.1]} color="#ffb04a" distance={11} decay={1.6} intensity={0} />
        </group>
      ))}
    </>
  );
}

/* ----------------------------------------------------------- neighbours */

function Neighbours() {
  return (
    <>
      {FARMS.filter((f) => f.id !== "player").map((f, i) => (
        <Neighbour key={f.id} id={f.id} seed={i + 1} />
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

function Neighbour({ id, seed }: { id: FarmId; seed: number }) {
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

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const p = pos.current;
    const current = useGame.getState().phase;
    if (current !== lastPhase.current) {
      lastPhase.current = current;
      const dest = pickTarget(id, rand);
      // long trips follow the roads: farm gate -> crossroads -> destination
      const [cx, cz] = def.center;
      const far = Math.hypot(dest[0] - p.x, dest[1] - p.z) > 20;
      const gate: [number, number] = [cx, cz + 11.5];
      const viaCrossroads = id === "hilde" || id === "gottlieb"; // north/west of the river: use the main bridge
      const goingHome = Math.hypot(dest[0] - cx, dest[1] - cz) < 15;
      const road: [number, number][] = viaCrossroads ? [gate, [1.5, -0.5]] : [gate];
      queue.current = !far ? [dest] : goingHome ? [...road.reverse(), dest] : [...road, dest];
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
      const far = d > 15;
      const v = far ? 7 : 2.2;
      p.x += (dx / d) * Math.min(d, v * dt);
      p.z += (dz / d) * Math.min(d, v * dt);
      motion.current.speed = far ? 1.8 : 1;
      let diff = Math.atan2(dx, dz) - g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      g.rotation.y += diff * Math.min(1, dt * 8);
    }
    p.y = groundHeight(p.x, p.z);
    g.position.copy(p);
  });

  return (
    <group ref={group}>
      <AnimatedModel name={def.avatar} motion={motion} />
      <Html position={[0, 2.75, 0]} center distanceFactor={12} zIndexRange={[8, 0]} style={{ pointerEvents: "none" }}>
        <div className="npc-tag">
          {phase === "MORNING" && <span className="npc-tag__bubble">psst…</span>}
          {def.owner}
        </div>
      </Html>
    </group>
  );
}
