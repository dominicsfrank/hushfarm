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
import { FARM_BY_ID, FARMS, type FarmId, GARDEN, HOUSE_OFFSET, ORCHARD, PASTURE, POND, TOWN_SQUARE } from "@/game/world";
import { barrel, lanternPost, signboard, stall } from "@/three/models";
import { glowMaterial, runtime, voxelMaterial } from "@/three/shared";
import { rng } from "@/three/voxel";
import { AnimatedModel, Baked, BakedInstances, type Motion, type Placement, Wanderer } from "./Assets3D";
import { fenceRect } from "./Farm";

const [TX, TZ] = TOWN_SQUARE;
const FACE_CAMERA = Math.PI / 4;

export function Village() {
  return (
    <>
      <TownSquare />
      <Pasture />
      <Orchard />
      <Garden />
      <PondLife />
      <AnimatedModel name="windmill" position={[-35.5, 0, -37]} rotation-y={0.5} />
      <Lanterns />
      <Neighbours />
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
      <Wanderer name="farmer-woman" area={[TX - 6, TZ - 6, TX + 6, TZ + 6]} speed={1.2} seed={41} pause={[2, 6]} />
      <Wanderer name="hen" area={[TX + 3, TZ + 2, TX + 8, TZ + 7]} speed={0.7} seed={42} />
    </group>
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
      target.current = pickTarget(id, rand);
      wait.current = rand() * 1.5;
    }
    const dx = target.current[0] - p.x, dz = target.current[1] - p.z;
    const d = Math.hypot(dx, dz);
    if (wait.current > 0) {
      wait.current -= dt;
      motion.current.speed = 0;
    } else if (d < 0.2) {
      wait.current = 1 + rand() * 3;
      target.current = pickTarget(id, rand);
      motion.current.speed = 0;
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
