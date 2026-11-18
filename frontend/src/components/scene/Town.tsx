"use client";
/** Town square (market + price board), wandering villagers and lanterns. */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { useGame } from "@/game/store";
import { FARM_BY_ID, FARMS, type FarmId, TOWN_SQUARE } from "@/game/world";
import { barrel, hayBale, lanternPost, signboard, stall, well } from "@/three/models";
import { glowMaterial, runtime, voxelMaterial } from "@/three/shared";
import { rng } from "@/three/voxel";
import { Character, type Motion } from "./Character";

const [TX, TZ] = TOWN_SQUARE;
const FACE_CAMERA = Math.PI / 4;

export function TownSquare() {
  const prices = useGame((s) => s.prices);
  const stalls = useMemo(
    () => [
      { a: -0.2, tone: 0xc0392b },
      { a: 1.5, tone: 0x2e7d32 },
      { a: 3.3, tone: 0x1f5fa8 },
    ],
    [],
  );
  return (
    <group>
      <mesh geometry={well()} material={voxelMaterial} position={[TX, 0, TZ]} castShadow receiveShadow />
      {stalls.map(({ a, tone }, i) => {
        const x = TX + Math.cos(a) * 7, z = TZ + Math.sin(a) * 7;
        return (
          <mesh key={i} geometry={stall(tone)} material={voxelMaterial} position={[x, 0, z]}
            rotation-y={Math.atan2(TX - x, TZ - z)} castShadow receiveShadow />
        );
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
      <mesh geometry={hayBale()} material={voxelMaterial} position={[TX + 6, 0, TZ + 5]} rotation-y={0.4} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[TX - 6.5, 0, TZ + 2.5]} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[TX - 7.2, 0, TZ + 3.4]} castShadow />
    </group>
  );
}

/* ------------------------------------------------------------- lanterns */

const LANTERNS: [number, number][] = [
  ...FARMS.map((f) => [f.center[0] - 2.4, f.center[1] + 10.4] as [number, number]),
  [TX - 9, TZ - 2],
  [TX + 4, TZ + 9.5],
];

export function Lanterns() {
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

/* ------------------------------------------------------------- villagers */

const NPCS: { id: FarmId; name: string }[] = [
  { id: "hilde", name: "Oma Hilde" },
  { id: "max", name: "Farmer Max" },
  { id: "lena", name: "Lena" },
  { id: "gottlieb", name: "Gottlieb" },
];

export function Villagers() {
  return (
    <>
      {NPCS.map((n, i) => (
        <Villager key={n.id} id={n.id} name={n.name} seed={i + 1} />
      ))}
    </>
  );
}

function pickTarget(id: FarmId, rand: () => number): [number, number] {
  const phase = useGame.getState().phase;
  const [cx, cz] = FARM_BY_ID[id].center;
  if (phase === "MORNING") {
    const a = rand() * Math.PI * 2, r = 3 + rand() * 4;
    return [TX + Math.cos(a) * r, TZ + Math.sin(a) * r];
  }
  if (phase === "NIGHT") return [cx - 5.5, cz - 3.6]; // asleep by the front door... or are they?
  return [cx - 2.5 + rand() * 9, cz - 2 + rand() * 9]; // tending their beds
}

function Villager({ id, name, seed }: { id: FarmId; name: string; seed: number }) {
  const rand = useMemo(() => rng(seed * 7919), [seed]);
  const group = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const pos = useRef(new THREE.Vector3(FARM_BY_ID[id].center[0], 0, FARM_BY_ID[id].center[1] + 3));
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
      const v = far ? 7 : 2.4;
      p.x += (dx / d) * Math.min(d, v * dt);
      p.z += (dz / d) * Math.min(d, v * dt);
      motion.current.speed = far ? 1.4 : 0.8;
      const yaw = Math.atan2(dx, dz);
      let diff = yaw - g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      g.rotation.y += diff * Math.min(1, dt * 8);
    }
    g.position.copy(p);
  });

  return (
    <group ref={group}>
      <Character id={id} motion={motion} />
      <Html position={[0, 2.55, 0]} center distanceFactor={12} zIndexRange={[8, 0]} style={{ pointerEvents: "none" }}>
        <div className="npc-tag">
          {phase === "MORNING" && <span className="npc-tag__bubble">psst…</span>}
          {name}
        </div>
      </Html>
    </group>
  );
}
