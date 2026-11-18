"use client";
/** React components on top of `three/assets.ts`: static, instanced and animated GLB models. */
import { type MutableRefObject, type ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal, type ThreeElements, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { type AssetName, CLIPS, useAnimatedModel, useBaked } from "@/three/assets";
import { runtime } from "@/three/shared";
import { rng } from "@/three/voxel";

type GroupProps = ThreeElements["group"];

/** A static GLB prop flattened to 1–2 draw calls. */
export function Baked({ name, ...props }: { name: AssetName } & GroupProps) {
  const parts = useBaked(name);
  return (
    <group {...props}>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={p.material} castShadow receiveShadow />
      ))}
    </group>
  );
}

/** Scale may be per-axis (in the model's own frame) to stretch wall pieces. */
export type Placement = [x: number, z: number, rotY: number, scale?: number | [number, number, number]];

const CHUNK = 32;

/**
 * Split placements into CHUNK x CHUNK tiles, so each tile is its own instanced
 * mesh and the camera (and the shadow camera) can cull what it doesn't see.
 */
export function chunked(placements: Placement[]): Placement[][] {
  const tiles = new Map<string, Placement[]>();
  for (const p of placements) {
    const k = `${Math.floor(p[0] / CHUNK)},${Math.floor(p[1] / CHUNK)}`;
    const list = tiles.get(k) ?? [];
    list.push(p);
    tiles.set(k, list);
  }
  return [...tiles.values()];
}

/** Many copies of one static GLB (fences, trees, hay bales...): one draw call per material per tile. */
export function BakedInstances({ name, placements, shadows = true }: { name: AssetName; placements: Placement[]; shadows?: boolean }) {
  const parts = useBaked(name);
  const tiles = useMemo(() => chunked(placements), [placements]);
  return (
    <>
      {tiles.map((tile, t) =>
        parts.map((p, i) => <InstancedPart key={`${t}-${i}`} geometry={p.geometry} material={p.material} placements={tile} shadows={shadows} />),
      )}
    </>
  );
}

/** A voxel geometry instanced at many placements, tiled like BakedInstances. */
export function VoxelInstances({ geometry, material, placements, shadows = true }: { geometry: THREE.BufferGeometry; material: THREE.Material; placements: Placement[]; shadows?: boolean }) {
  const tiles = useMemo(() => chunked(placements), [placements]);
  return <>{tiles.map((tile, t) => <InstancedPart key={t} geometry={geometry} material={material} placements={tile} shadows={shadows} />)}</>;
}

/** One geometry + material instanced at many placements (also used for voxel props). */
export function InstancedPart({ geometry, material, placements, shadows }: { geometry: THREE.BufferGeometry; material: THREE.Material; placements: Placement[]; shadows: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    placements.forEach(([x, z, r, s = 1], i) => {
      const scale = typeof s === "number" ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
      ref.current!.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, r), scale));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [placements]);
  return <instancedMesh ref={ref} args={[geometry, material, placements.length]} castShadow={shadows} receiveShadow />;
}

export interface Motion {
  /** 0 = idle (clip frozen on its first frame), 1 = normal walk, >1 = faster. */
  speed: number;
}

/**
 * Animated GLB. With `motion`, the clip only plays while moving (walk cycles);
 * without it the clip loops forever (windmill, beehive, gardener digging...).
 */
export function AnimatedModel({ name, motion, phase = 0, hold, afterAnimate, lod = true, clip: clipName, ...props }: {
  name: AssetName;
  /** Which clip to loop; `null` plays none, leaving the rig in its bind pose (for hand-posed actors). */
  clip?: string | null;
  /** Distance-based detail (off for the player, who must never pop). */
  lod?: boolean;
  motion?: MutableRefObject<Motion>;
  phase?: number;
  /** Something to put in the character's right hand (rendered inside the forearm bone). */
  hold?: ReactNode;
  /** Runs after the clip is applied each frame — for procedural overrides (e.g. a tool swing). */
  afterAnimate?: (scene: THREE.Object3D) => void;
} & GroupProps) {
  const { scene, animations } = useAnimatedModel(name);
  const hand = useMemo(() => scene.getObjectByName("arm_lower_right_bone") ?? null, [scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const action = useMemo(() => {
    if (clipName === null) return null;
    const clip = THREE.AnimationClip.findByName(animations, clipName ?? CLIPS[name] ?? "") ?? animations[0];
    if (!clip) return null;
    const a = mixer.clipAction(clip);
    a.play();
    a.time = phase * clip.duration;
    return a;
  }, [animations, mixer, name, phase, clipName]);

  const root = useRef<THREE.Group>(null);
  const lodState = useRef({ acc: 0, frame: Math.floor(Math.random() * 4), level: -1 });
  const wp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    // LOD: a character is 10-20 meshes, so distance decides how much of it we pay for.
    // near: animated + shadow | mid: no shadow (characters every 2nd frame) | far: hidden
    const l = lodState.current;
    l.acc += dt;
    l.frame++;
    const d = lod && root.current ? root.current.getWorldPosition(wp).distanceTo(camera.position) : 0;
    // hysteresis: a character hovering around a threshold must not flip every frame
    const near = l.level <= 0 ? 32 : 26;
    const far = l.level === 2 ? 100 : 110;
    const level = d < near ? 0 : d < far ? 1 : 2;
    if (level !== l.level && root.current) {
      l.level = level;
      root.current.visible = level < 2;
      scene.traverse((o) => { o.castShadow = level === 0 && (o as THREE.Mesh).isMesh; });
    }
    // ambient loops (windmills, beehives, wells...) are one or two bones: always smooth.
    // Walking characters in the middle distance step every other frame.
    if (level === 2 || (motion && level === 1 && l.frame % 2 !== 0)) return;
    const step = Math.min(l.acc, 0.15);
    l.acc = 0;
    if (action && motion) {
      const sp = motion.current.speed;
      if (sp < 0.01) {
        action.time = 0;
        action.paused = true;
      } else {
        action.paused = false;
        action.timeScale = sp;
      }
    }
    mixer.update(step);
    afterAnimate?.(scene);
  });

  return (
    <group ref={root} {...props}>
      <primitive object={scene} />
      {/* bone space is in Blockbench pixels (1/16 unit): scale back to world units at the fist */}
      {hand && hold && createPortal(<group position={[0, -4.5, 0]} scale={16}>{hold}</group>, hand)}
    </group>
  );
}

/**
 * Animal / villager that ambles between random points inside `area`
 * ([x0, z0, x1, z1]), pausing now and then.
 */
export function Wanderer({ name, area, speed = 1, seed = 1, scale = 1, pause = [1.5, 5] }: {
  name: AssetName;
  area: [number, number, number, number];
  speed?: number;
  seed?: number;
  scale?: number;
  pause?: [number, number];
}) {
  const rand = useMemo(() => rng(seed * 9301 + 17), [seed]);
  const pick = (): [number, number] => [area[0] + rand() * (area[2] - area[0]), area[1] + rand() * (area[3] - area[1])];
  const group = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const pos = useRef<[number, number]>(pick());
  const target = useRef<[number, number]>(pick());
  const wait = useRef(rand() * pause[1]);
  const yaw = useRef(rand() * Math.PI * 2);
  const clipPhase = useMemo(() => rand(), [rand]);

  const hops = !CLIPS[name]; // models without a walk clip hop instead
  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const p = pos.current;
    if (wait.current > 0) {
      wait.current -= dt;
      motion.current.speed = 0;
    } else {
      const dx = target.current[0] - p[0], dz = target.current[1] - p[1];
      const d = Math.hypot(dx, dz);
      if (d < 0.15) {
        wait.current = pause[0] + rand() * (pause[1] - pause[0]);
        target.current = pick();
      } else {
        const step = Math.min(d, speed * dt);
        p[0] += (dx / d) * step;
        p[1] += (dz / d) * step;
        motion.current.speed = Math.max(0.6, speed * 0.9);
        let diff = Math.atan2(dx, dz) - yaw.current;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        yaw.current += diff * Math.min(1, dt * 6);
      }
    }
    const hop = hops && motion.current.speed > 0 ? Math.abs(Math.sin(state.clock.elapsedTime * 11 + clipPhase * 9)) * 0.09 : 0;
    g.position.set(p[0], hop, p[1]);
    g.visible = !runtime.keepClear?.(p[0], p[1]); // out of the way of the prologue cart
    g.rotation.y = yaw.current;
  });

  return (
    <group ref={group} scale={scale}>
      <AnimatedModel name={name} motion={motion} phase={clipPhase} />
    </group>
  );
}
