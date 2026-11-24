"use client";
/**
 * 3D side of the cutscenes: sets, actors and camera shots. The prologue sails
 * in on a cargo ship (a sea set far beyond the valley) to the harbour, where
 * the mayor waits on the pier, then rides the cart through town to your farm; the
 * festival has the seated crowd, the mayor, trophy and confetti; the wedding
 * puts the couple in front of the chapel with the mayor and the guests.
 * The dialogue box itself is DOM (<CutsceneOverlay/>).
 */
import { type MutableRefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CUTSCENES, type Shot, spouse } from "@/game/cutscenes";
import { OUTFITS, useLife } from "@/game/life";
import { useGame } from "@/game/store";
import { FARMS, type FarmId, groundHeight, SHIPPING_BIN } from "@/game/world";
import type { AssetName } from "@/three/assets";
import { barrel, bench, cloud, dock, PAL, tree, trophy, weddingRing } from "@/three/models";
import { goldMaterial, pixelTexture, runtime, voxelMaterial } from "@/three/shared";
import { rng, VoxelGrid } from "@/three/voxel";
import { AnimatedModel, Baked, type Motion } from "./Assets3D";

const UP = new THREE.Vector3(0, 1, 0);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/* --------------------------------------------------------------- poses */

type Limb = "arm_upper_right" | "arm_lower_right" | "arm_upper_left" | "arm_lower_left" | "leg_upper_right" | "leg_lower_right" | "leg_upper_left" | "leg_lower_left" | "head" | "torso";
type Euler3 = [number, number, number];
/** A pose: target rotation per limb at time t (limbs left out settle to a relaxed stance). */
type Pose = (t: number) => Partial<Record<Limb, Euler3>>;
const LIMBS: Limb[] = ["arm_upper_right", "arm_lower_right", "arm_upper_left", "arm_lower_left", "leg_upper_right", "leg_lower_right", "leg_upper_left", "leg_lower_left", "head", "torso"];
/** Normalise bone names across packs (arm_upper_r_bone, arm_upper_right_bone...). */
const limbOf = (name: string): Limb | null => {
  const n = name.replace(/_bone$/, "").replace(/_r$/, "_right").replace(/_l$/, "_left");
  return (LIMBS as string[]).includes(n) ? (n as Limb) : null;
};

/**
 * Poses are offsets (radians) added on top of the model's bind pose, which for
 * these rigs is standing straight with the arms hanging down. Measured on the
 * rigs: negative x on an upper arm swings it forward and up, negative x on a
 * forearm bends the elbow forward; positive z on the right arm lifts it out to
 * the side. Limbs left out stay at their bind pose.
 */
const breathe = (t: number, seed = 0): Partial<Record<Limb, Euler3>> => ({
  arm_upper_right: [Math.sin(t * 1.3 + seed) * 0.035, 0, 0],
  arm_upper_left: [Math.sin(t * 1.3 + seed + 1) * 0.035, 0, 0],
  head: [Math.sin(t * 0.9 + seed) * 0.03, Math.sin(t * 0.31 + seed) * 0.22, 0],
  torso: [Math.sin(t * 2.1 + seed) * 0.015, 0, 0],
});
const seatedLegs: Partial<Record<Limb, Euler3>> = {
  leg_upper_right: [Math.PI / 2, 0, 0], leg_upper_left: [Math.PI / 2, 0, 0],
  leg_lower_right: [-Math.PI / 2, 0, 0], leg_lower_left: [-Math.PI / 2, 0, 0],
};
/** Sitting with the hands resting on the knees. */
const seated = (t: number, seed = 0): Partial<Record<Limb, Euler3>> => ({
  ...breathe(t, seed),
  ...seatedLegs,
  arm_upper_right: [0.55, 0, 0], arm_upper_left: [0.55, 0, 0],
  arm_lower_right: [0.25, 0, 0], arm_lower_left: [0.25, 0, 0],
});

const POSES = {
  idle: (t: number) => breathe(t),
  /** Empty-handed at the rail: hands relaxed, gazing out over the sea. */
  gazing: (t: number) => ({
    ...breathe(t),
    arm_lower_right: [0.12, 0, 0], arm_lower_left: [0.12, 0, 0],
    head: [-0.04 + Math.sin(t * 0.5) * 0.03, -0.35 + Math.sin(t * 0.25) * 0.25, 0],
  }),
  /*
   * Gestures use the LEFT arm: the mayor carries his map in his right hand,
   * so raising the right one would push the map into his face.
   * Mirror of the right arm: same x (forward), opposite z (out to the side).
   */
  /** The left hand shading the eyes, looking out to the coast. */
  shading: (t: number) => ({
    ...breathe(t),
    arm_upper_left: [2.2, 0, 0], arm_lower_left: [1.2, 0, 0],
    head: [-0.06, Math.sin(t * 0.4) * 0.1, 0],
  }),
  /** The left arm raised, the hand waving from the elbow. */
  waving: (t: number) => ({
    ...breathe(t),
    arm_upper_left: [2.6, 0, -0.12], arm_lower_left: [0.35 + Math.sin(t * 7) * 0.35, 0, 0],
  }),
  /** "Come on over!" — the left arm out in front, beckoning with the forearm. */
  beckoning: (t: number) => ({
    ...breathe(t),
    arm_upper_left: [1.2, 0, 0], arm_lower_left: [0.3 + (Math.sin(t * 4.5) * 0.5 + 0.5) * 0.9, 0, 0],
  }),
  seatedLooking: (t: number) => ({ ...seated(t), head: [0.02, Math.sin(t * 0.3) * 0.5, 0] }),
  /** On the driver's bench, reins in the left hand (the right, with the map, rests on the knee). */
  driving: (t: number) => ({
    ...seated(t, 2),
    arm_upper_left: [0.9, 0, 0], arm_lower_left: [0.5 + Math.sin(t * 6) * 0.07, 0, 0],
  }),
  seated: (t: number) => seated(t, 3),
  /** Both arms up and pumping. */
  cheering: (t: number) => ({
    ...breathe(t),
    arm_upper_right: [2.8, 0, 0.2 + Math.sin(t * 8) * 0.15], arm_upper_left: [2.8, 0, -0.2 - Math.sin(t * 8 + 1) * 0.15],
    arm_lower_right: [0.3, 0, 0], arm_lower_left: [0.3, 0, 0],
  }),
  /** Mayor on stage: the left arm sweeping out over the crowd. */
  speech: (t: number) => ({
    ...breathe(t),
    arm_upper_left: [1.25 + Math.sin(t * 1.6) * 0.2, 0, -0.25 - Math.sin(t * 0.8) * 0.2], arm_lower_left: [0.35, 0, 0],
  }),
} satisfies Record<string, Pose>;

/**
 * A character's posing: captures the bind pose once, then every frame blends
 * each limb smoothly towards bind + the current pose's offsets, so changing
 * pose never snaps and there's always a little life in it.
 * Use with `<AnimatedModel clip={null} afterAnimate={poser.apply} />`.
 */
function makePoser(initial: Pose, speed = 4.5) {
  let pose = initial;
  let last = 0;
  let limbs: { bone: THREE.Object3D; limb: Limb; bind: THREE.Euler; cur: THREE.Vector3 }[] | null = null;
  return {
    set: (p: Pose) => {
      pose = p;
    },
    apply: (model: THREE.Object3D) => {
      const now = performance.now() / 1000;
      const dt = last ? Math.min(0.1, now - last) : 1;
      last = now;
      if (!limbs) {
        limbs = [];
        model.traverse((o) => {
          const limb = limbOf(o.name);
          if (limb) limbs!.push({ bone: o, limb, bind: o.rotation.clone(), cur: new THREE.Vector3() });
        });
      }
      const target = pose(now);
      const k = 1 - Math.exp(-dt * speed);
      for (const l of limbs) {
        const [tx, ty, tz] = target[l.limb] ?? [0, 0, 0];
        l.cur.set(l.cur.x + (tx - l.cur.x) * k, l.cur.y + (ty - l.cur.y) * k, l.cur.z + (tz - l.cur.z) * k);
        l.bone.rotation.set(l.bind.x + l.cur.x, l.bind.y + l.cur.y, l.bind.z + l.cur.z);
      }
    },
  };
}
function usePoser(pose: Pose, speed?: number) {
  const p = useMemo(() => makePoser(pose, speed), []); // eslint-disable-line react-hooks/exhaustive-deps
  p.set(pose);
  return p;
}


/* ------------------------------------------------------------- prologue */

/** Live state of the prologue, advanced by <Cutscene/> and read by the actors and the camera. */
interface ProState { shipZ: number; cartS: number; t: number; shotT: Partial<Record<Shot, number>> }

// I. the sea set, far beyond the valley so nothing of it is in view
const SEA = v(0, 0, 700);
const SHIP_START = SEA.z + 52, SHIP_SPEED = 2.2;
const DECK = 2.6;
const FARMER_DECK = v(0.9, DECK, -0.9); // on the deck between the masts, clear of the rail
const COAST_Z = SEA.z - 45;
// II. the harbour: a pier off the coast, the ship ties up alongside it (starboard)
const PIER_X = SEA.x + 6.2, PIER_LEN = 28;
const DOCK_Z = COAST_Z + 22; // where the ship's centre stops
const MAYOR_PIER = v(SEA.x + 5.2, 0.3, DOCK_Z - 0.6);
const shipPos = (p: ProState, out = new THREE.Vector3()) => out.set(SEA.x, Math.sin(p.t * 0.9) * 0.22 - 0.75, p.shipZ);
const freshPro = (): ProState => ({ shipZ: SHIP_START, cartS: 0, t: 0, shotT: {} });

// III. the cart ride: from the lake road through the south gate, up main street, over the bridge to your gate.
// A centripetal Catmull-Rom curve through these points: no sharp corners anywhere.
const RIDE_CURVE = new THREE.CatmullRomCurve3(
  ([[27, 85.8], [16, 85], [7, 84], [2.2, 81.5], [0.6, 76], [0.4, 66], [0.4, 30], [0.4, -10], [0.4, -38.5]] as const).map(([x, z]) => v(x, 0, z)),
  false,
  "centripetal",
);
RIDE_CURVE.arcLengthDivisions = 600;
const RIDE_LEN = RIDE_CURVE.getLength();
function rideAt(s: number) {
  const u = THREE.MathUtils.clamp(s / RIDE_LEN, 0, 1);
  return { pos: RIDE_CURVE.getPointAt(u), dir: RIDE_CURVE.getTangentAt(u).setY(0).normalize() };
}
/** Distance along the ride where it first reaches `z` (it only ever heads north after the gate). */
const sAtZ = (z: number) => {
  for (let s = 0; s <= RIDE_LEN; s += 0.5) if (rideAt(s).pos.z <= z) return s;
  return RIDE_LEN;
};
/** How far along the ride the cart may get during each shot (it waits there for the reader). */
const RIDE_CAP: Partial<Record<Shot, number>> = { "ride-side": sAtZ(72), "ride-town": sAtZ(26), "ride-bridge": sAtZ(-27), reveal: RIDE_LEN };
/** Villagers near the ride step out of view, so the cart never drives through anyone. */
const RIDE_SAMPLES = Array.from({ length: 200 }, (_, i) => rideAt((i / 199) * RIDE_LEN).pos);
const nearRide = (x: number, z: number) => RIDE_SAMPLES.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 3.2 * 3.2);

const SEA_SHOTS = new Set<Shot>(["sea-wide", "deck-letter", "land-ho", "harbour"]);
const RIDE_SHOTS = new Set<Shot>(["ride-side", "ride-town", "ride-bridge", "reveal"]);

/** A deckhand pacing the deck between the masts, turning at each end. */
function DeckWalker({ seed = 0 }: { seed?: number }) {
  const g = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 1 });
  const state = useRef({ z: 2.6, dir: -1, wait: 0, yaw: Math.PI });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = state.current;
    if (s.wait > 0) {
      s.wait -= dt;
      motion.current.speed = 0;
    } else {
      s.z += s.dir * dt * 1.1;
      motion.current.speed = 0.9;
      if (s.z < -2.4 || s.z > 3.2) { s.dir *= -1; s.wait = 1.2 + seed; }
    }
    s.yaw += (Math.atan2(0, s.dir) - s.yaw) * Math.min(1, dt * 4); // turn round smoothly
    g.current?.position.set(-1.4, DECK, s.z);
    if (g.current) g.current.rotation.y = s.yaw;
  });
  return (
    <group ref={g}>
      <AnimatedModel name="deckhand" motion={motion} lod={false} />
    </group>
  );
}

/** The cargo ship flies no pirate flag. */
function noFlag(model: THREE.Object3D) {
  if (model.userData.noFlag) return;
  model.traverse((o) => { if (o.name.startsWith("flag_bone")) o.visible = false; });
  model.userData.noFlag = true;
}

/** Pixel sea, rolling ship with its crew, foam wake, gulls, islands and the coast with its lighthouse. */
function SeaSet({ pro, shot }: { pro: MutableRefObject<ProState>; shot: Shot }) {
  const ship = useRef<THREE.Group>(null);
  const farmer = usePoser(shot === "land-ho" ? POSES.shading : shot === "harbour" ? POSES.waving : POSES.gazing);
  const beat = useGame((s) => s.beat);
  const mayor = usePoser(shot === "land-ho" || (shot === "harbour" && CUTSCENES.prologue[beat - 1]?.shot !== "harbour") ? POSES.waving : shot === "harbour" ? POSES.beckoning : POSES.idle);
  const gulls = useRef<THREE.Group>(null);
  const water = useMemo(() => {
    const t = pixelTexture([["#3f8fd2", 6], ["#4a9be0", 4], ["#357fc0", 3], ["#6bb4ec", 1]], { seed: 23, speckle: ["#e8f6ff", 0.03] });
    t.repeat.set(110, 110);
    return t;
  }, []);
  const coast = useMemo(() => {
    const g = new VoxelGrid();
    const rand = rng(515);
    const trees: [number, number, number, number][] = [];
    for (let x = -46; x <= 46; x++)
      for (let z = 0; z < 22; z++) {
        const h = Math.max(1, Math.round(2.2 + 2 * Math.sin(x * 0.18) + 1.4 * Math.sin(x * 0.41 + z * 0.3) + z * 0.55 - (z < 3 ? 3 : 0)));
        g.box(x, 0, -z, x, h, -z, (_x, y) => (y === h ? (z < 3 ? 0xe3cf98 : PAL.leaf[(x + z) & 3]) : y > h - 2 && z >= 3 ? 0x7a5a35 : 0x8a8580));
        if (z > 4 && rand() < 0.07) trees.push([x * 2, h * 2, COAST_Z - z * 2, Math.floor(rand() * 8)]);
      }
    return { geo: g.toGeometry({ size: 2, anchor: "none", jitter: 0.05 }), trees, cliff: Math.round(2.2 + 2 * Math.sin(-9 * 0.18) + 1.4 * Math.sin(-9 * 0.41 + 0.9) + 1.65) * 2 };
  }, []);
  const islands = useMemo(() => [[SEA.x + 42, SEA.z - 10, 7], [SEA.x - 48, SEA.z + 20, 9], [SEA.x + 26, SEA.z - 48, 5]] as const, []);
  // foam wake behind the stern
  const foam = useRef<THREE.InstancedMesh>(null);
  const bits = useMemo(() => Array.from({ length: 90 }, () => ({ p: new THREE.Vector3(), life: Math.random() * 3, s: 0.2 })), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const p = pro.current;
    const at = shipPos(p, tmp);
    const g = ship.current;
    if (g) {
      g.position.copy(at);
      g.rotation.set(Math.sin(p.t * 0.55) * 0.025, 0, Math.sin(p.t * 0.75) * 0.05); // pitch and roll in the swell
    }
    water.offset.y += dt * 0.012;
    water.offset.x += dt * 0.004;
    runtime.player.set(at.x, 0, at.z); // sun + shadow box follow the ship
    const im = foam.current;
    if (im) {
      bits.forEach((b, i) => {
        b.life -= dt;
        if (b.life <= 0) {
          const side = Math.random() < 0.5 ? -1 : 1;
          b.p.set(at.x + side * (1 + Math.random() * 1.6), 0.08, at.z + 7.5 + Math.random() * 1.5);
          b.life = 2.6 + Math.random();
          b.s = 0.25 + Math.random() * 0.3;
        }
        b.p.x += Math.sign(b.p.x - at.x) * dt * 0.6; // the wake spreads out
        const k = Math.min(1, b.life / 2.6);
        im.setMatrixAt(i, m.compose(b.p, q, sc.set(b.s * (1.6 - k), 0.06, b.s * (1.6 - k) * 1.6)));
      });
      im.instanceMatrix.needsUpdate = true;
    }
    gulls.current?.children.forEach((c, i) => {
      const a = clock.elapsedTime * (0.35 + i * 0.07) + i * 2.1;
      const r = 9 + i * 2.5;
      c.position.set(at.x + Math.cos(a) * r, 10 + i * 1.4 + Math.sin(a * 2) * 0.6, at.z + Math.sin(a) * r);
      c.rotation.y = -a;
    });
  });
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[SEA.x, 0, SEA.z]} receiveShadow>
        <planeGeometry args={[900, 900]} />
        <meshLambertMaterial map={water} />
      </mesh>
      <instancedMesh ref={foam} args={[undefined, undefined, bits.length]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#f2fbff" transparent opacity={0.85} />
      </instancedMesh>
      <group ref={ship}>
        {/* the model's bow faces +z; turned round so it sails bow-first towards the coast (-z) */}
        <AnimatedModel name="pirate-ship" afterAnimate={noFlag} lod={false} rotation-y={Math.PI} />
        <AnimatedModel
          name="farmer"
          clip={null}
          afterAnimate={farmer.apply}
          position={FARMER_DECK}
          rotation-y={Math.PI / 2}
          lod={false}
        />
        <AnimatedModel name="navigator" position={[0.2, DECK, -5.2]} rotation-y={Math.PI} lod={false} />
        <DeckWalker />
        <mesh geometry={barrel()} material={voxelMaterial} position={[-1.7, DECK, -1.6]} castShadow />
        <mesh geometry={barrel()} material={voxelMaterial} position={[-1.1, DECK, -2.3]} castShadow />
      </group>
      <group ref={gulls}>
        {[0, 1, 2].map((i) => <AnimatedModel key={i} name="seagull" phase={i / 3} lod={false} />)}
      </group>
      {/* the harbour pier, with the mayor waiting at its end */}
      <mesh geometry={dock(PIER_LEN)} material={voxelMaterial} position={[PIER_X, 0, COAST_Z + 1]} rotation-y={-Math.PI / 2} castShadow receiveShadow />
      <AnimatedModel name="quartermaster" clip={null} afterAnimate={mayor.apply} position={MAYOR_PIER} rotation-y={-Math.PI / 2} lod={false} />
      <mesh geometry={barrel()} material={voxelMaterial} position={[PIER_X - 0.7, 0.3, DOCK_Z - 6]} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[PIER_X - 1.3, 0.3, DOCK_Z - 6.6]} castShadow />
      <Baked name="hay-bale" position={[PIER_X - 1, 0.3, DOCK_Z - 9]} />
      {/* the coast ahead: green hills, a sandy shore, trees and the lighthouse on its point */}
      <mesh geometry={coast.geo} material={voxelMaterial} position={[SEA.x, 0, COAST_Z]} receiveShadow />
      {coast.trees.map(([x, y, z, k], i) => (
        <mesh key={i} geometry={tree(k)} material={voxelMaterial} position={[SEA.x + x, y, z]} scale={2.2} />
      ))}
      <AnimatedModel name="lighthouse" position={[SEA.x - 18, coast.cliff, COAST_Z - 4]} scale={1.3} lod={false} />
      {islands.map(([x, z, r], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position-y={0.05} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[r, 10]} />
            <meshLambertMaterial color="#e3cf98" />
          </mesh>
          <mesh position-y={0.9}>
            <cylinderGeometry args={[r * 0.55, r * 0.8, 1.8, 8]} />
            <meshLambertMaterial color="#5fb246" flatShading />
          </mesh>
          <mesh geometry={tree(i + 2)} material={voxelMaterial} position={[0.6, 1.8, -0.4]} scale={1.8} />
          <mesh geometry={tree(i + 5)} material={voxelMaterial} position={[-r * 0.35, 1.8, r * 0.2]} scale={1.4} />
        </group>
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} geometry={cloud(i % 5)} material={cloudMat} position={[SEA.x - 80 + i * 32, 34 + (i % 3) * 5, SEA.z - 60 + (i % 2) * 70]} scale={1.4} />
      ))}
    </group>
  );
}
const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.92 });

/** Horse and cart along the ride, up and over the bridge arch. */
function RideSet({ pro }: { pro: MutableRefObject<ProState> }) {
  useEffect(() => {
    runtime.keepClear = nearRide;
    return () => {
      runtime.keepClear = null;
    };
  }, []);
  const group = useRef<THREE.Group>(null);
  const horseRef = useRef<THREE.Group>(null);
  const cartRef = useRef<THREE.Group>(null);
  const horse = useRef<Motion>({ speed: 1 });
  const last = useRef(0);
  const mayor = usePoser(POSES.driving);
  const farmer = usePoser(POSES.idle); // stands in the cart bed, hands relaxed
  useFrame(({ clock }) => {
    const p = pro.current;
    const { pos, dir } = rideAt(p.cartS);
    const g = group.current;
    if (!g) return;
    // the cart body points along the curve; the horse 2.6 ahead turns into the bend first
    const head = rideAt(p.cartS + 2.6);
    g.position.copy(pos);
    g.rotation.y = Math.atan2(dir.x, dir.z);
    if (horseRef.current) horseRef.current.rotation.y = Math.atan2(head.dir.x, head.dir.z) - g.rotation.y;
    const h = head.pos, c = pos.clone().addScaledVector(dir, -0.6);
    if (horseRef.current) {
      const local = h.clone().sub(pos).applyAxisAngle(UP, -g.rotation.y);
      horseRef.current.position.set(local.x, groundHeight(h.x, h.z), local.z);
    }
    const moving = p.cartS > last.current + 1e-4;
    if (cartRef.current) {
      cartRef.current.position.set(0, groundHeight(c.x, c.z) + (moving ? Math.abs(Math.sin(clock.elapsedTime * 9)) * 0.035 : 0), 0); // wheels on cobbles
      const a = c.clone().addScaledVector(dir, 1.5), b = c.clone().addScaledVector(dir, -1.5);
      cartRef.current.rotation.x = Math.atan2(groundHeight(b.x, b.z) - groundHeight(a.x, a.z), 3); // tilt with the slope
    }
    horse.current.speed = moving ? 1.2 : 0; // trot while moving, stand when waiting
    last.current = p.cartS;
    runtime.player.set(pos.x, 0, pos.z);
  });
  return (
    <group ref={group}>
      <group ref={horseRef}>
        <AnimatedModel name="horse" motion={horse} lod={false} />
      </group>
      <group ref={cartRef}>
        <Baked name="cart-straight" position={[0, 0, -0.6]} rotation-y={Math.PI} />
        <AnimatedModel name="quartermaster" clip={null} afterAnimate={mayor.apply} position={[0, 0.55, 0.5]} lod={false} />
        <AnimatedModel name="farmer" clip={null} afterAnimate={farmer.apply} position={[0, 0.5, -1.6]} lod={false} />
      </group>
    </group>
  );
}

function Prologue({ pro }: { pro: MutableRefObject<ProState> }) {
  const beat = useGame((s) => s.beat);
  const shot = CUTSCENES.prologue[beat]?.shot;
  if (!shot) return null;
  if (SEA_SHOTS.has(shot)) return <SeaSet pro={pro} shot={shot} />;
  if (RIDE_SHOTS.has(shot)) return <RideSet pro={pro} />;
  return null;
}

/* ------------------------------------------------------------- festival */

/** Stage centre and the direction it faces (towards the middle of the square). */
const STAGE = v(-6.6, 0, 28.6);
const FACING = v(Math.SQRT1_2, 0, -Math.SQRT1_2);
const SIDE = v(Math.SQRT1_2, 0, Math.SQRT1_2);
const MAYOR = STAGE.clone().addScaledVector(FACING, 1.4).setY(0.72);

const VILLAGERS: AssetName[] = ["baker", "cook", "lumberjack", "merchant", "farmer-woman", "beekeeper", "gardener"];

interface Seat { pos: THREE.Vector3; who: AssetName; id?: FarmId }

function seats(): { benches: THREE.Vector3[]; seated: Seat[] } {
  const benches: THREE.Vector3[] = [];
  const spots: THREE.Vector3[] = [];
  for (const d of [6.5, 8.6])
    for (const l of [-2.6, 0, 2.6]) {
      const b = STAGE.clone().addScaledVector(FACING, d).addScaledVector(SIDE, l);
      benches.push(b);
      spots.push(b.clone().addScaledVector(SIDE, -0.5), b.clone().addScaledVector(SIDE, 0.5));
    }
  const crowd: { who: AssetName; id?: FarmId }[] = [
    { who: "farmer", id: "player" },
    ...FARMS.filter((f) => f.id !== "player").map((f) => ({ who: f.avatar, id: f.id })),
    ...VILLAGERS.map((who) => ({ who })),
  ];
  return { benches, seated: crowd.map((c, i) => ({ ...c, pos: spots[i] })) };
}
const SEATS = seats();
const winnerSeat = (id?: FarmId) => SEATS.seated.find((s) => s.id === id) ?? SEATS.seated[0];

/** One festival-goer on the benches; the winner stands up and cheers. */
function Spectator({ seat, standing, rotY }: { seat: Seat; standing: boolean; rotY: number }) {
  const poser = usePoser(standing ? POSES.cheering : POSES.seated);
  const look = useLife((s) => OUTFITS.find((o) => o.id === s.outfit)?.model ?? "farmer");
  return <AnimatedModel key={seat.id === "player" ? look : seat.who} name={seat.id === "player" ? look : seat.who} clip={null} afterAnimate={poser.apply} position={[seat.pos.x, standing ? 0 : 0.02, seat.pos.z]} rotation-y={rotY} />;
}

function Festival({ cheering }: { cheering: boolean }) {
  const winner = useGame((s) => s.festival?.winner.id);
  const mayor = usePoser(POSES.speech);
  const rotY = Math.atan2(-FACING.x, -FACING.z); // seated folk face the stage
  const cup = useRef<THREE.Mesh>(null);
  const hops = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    SEATS.seated.forEach((s, i) => {
      const g = hops.current[i];
      if (!g) return;
      const isWinner = cheering && s.id === winner;
      const crowdCheer = cheering && !isWinner;
      g.position.y = isWinner ? Math.abs(Math.sin(t * 7)) * 0.45 : crowdCheer ? Math.abs(Math.sin(t * 6 + i)) * 0.06 : 0;
    });
    if (cup.current) {
      const w = winnerSeat(winner).pos;
      cup.current.visible = cheering;
      cup.current.position.set(w.x, 2.55 + Math.abs(Math.sin(t * 7)) * 0.45, w.z);
      cup.current.rotation.y = t * 1.5;
    }
    runtime.player.copy(STAGE).addScaledVector(FACING, 6); // light + shadows on the square
  });
  return (
    <>
      {SEATS.benches.map((b, i) => (
        <mesh key={i} geometry={bench()} material={voxelMaterial} position={b.clone().addScaledVector(FACING, -0.15)} rotation-y={rotY} castShadow />
      ))}
      {SEATS.seated.map((s, i) => {
        return (
          <group key={i} ref={(g) => { hops.current[i] = g; }}>
            <Spectator seat={s} standing={cheering && s.id === winner} rotY={rotY} />
          </group>
        );
      })}
      <AnimatedModel name="quartermaster" clip={null} afterAnimate={mayor.apply} position={MAYOR} rotation-y={Math.atan2(FACING.x, FACING.z)} />
      <mesh ref={cup} geometry={trophy()} material={goldMaterial} visible={false} />
      <Confetti active={cheering} at={winnerSeat(winner).pos} />
    </>
  );
}

const CONFETTI = ["#ff5d8f", "#ffd166", "#06d6a0", "#118ab2", "#ffffff", "#ff8c42"];

function Confetti({ active, at }: { active: boolean; at: THREE.Vector3 }) {
  const N = 220;
  const ref = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(() => Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: Math.random() * 6, life: Math.random() * 3 })), []);
  useLayoutEffect(() => {
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) ref.current!.setColorAt(i, c.set(CONFETTI[i % CONFETTI.length]));
    ref.current!.instanceColor!.needsUpdate = true;
  }, []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const one = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  useFrame((_, dt) => {
    const im = ref.current;
    if (!im) return;
    im.visible = active;
    if (!active) return;
    parts.forEach((pt, i) => {
      pt.life -= dt;
      if (pt.life <= 0) {
        // burst again from above the winner
        pt.p.set(at.x + (Math.random() - 0.5) * 2, 4 + Math.random() * 2, at.z + (Math.random() - 0.5) * 2);
        pt.v.set((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6);
        pt.life = 2.5 + Math.random() * 1.5;
      }
      pt.v.y -= 6 * dt;
      pt.v.multiplyScalar(1 - dt * 1.5);
      pt.p.addScaledVector(pt.v, dt);
      pt.spin += dt * 8;
      im.setMatrixAt(i, m.compose(pt.p, q.setFromEuler(e.set(pt.spin, pt.spin * 0.7, 0)), one));
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false}>
      <planeGeometry args={[0.14, 0.09]} />
      <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
    </instancedMesh>
  );
}


/* -------------------------------------------------------------- wedding */

/** Between the couple, just in front of the chapel door (the chapel faces -z). */
const ALTAR = v(-14, 0, 47);
const WEDDING_GUESTS: AssetName[] = ["baker", "cook", "lumberjack", "merchant", "gardener", "carol-singer", "grandma", "grandpa"];

function Wedding({ shot: current, cheering }: { shot: Shot; cheering: boolean }) {
  const look = useLife((s) => OUTFITS.find((o) => o.id === s.outfit)?.model ?? "farmer");
  const partner = spouse();
  const facing = current === "vows" || current === "ring";
  const you = usePoser(cheering ? POSES.cheering : POSES.idle);
  const them = usePoser(cheering ? POSES.waving : POSES.idle);
  const mayor = usePoser(cheering ? POSES.waving : POSES.speech);
  const ring = useRef<THREE.Mesh>(null);
  const guests = useMemo(
    () => WEDDING_GUESTS.map((who, i) => ({ who, pos: ALTAR.clone().add(v((i % 4 < 2 ? -1 : 1) * (1.3 + (i % 2) * 1.0), 0.02, -4.6 - Math.floor(i / 4) * 1.8)) })),
    [],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) {
      ring.current.visible = current === "ring";
      ring.current.position.set(ALTAR.x, 1.15 + Math.sin(t * 2) * 0.05, ALTAR.z - 0.05);
      ring.current.rotation.y = t * 1.4;
    }
    runtime.player.copy(ALTAR).add(v(0, 0, -4)); // light + shadows on the chapel steps
  });
  return (
    <>
      {[0, 1].map((row) =>
        [-1, 1].map((side) => (
          <mesh key={`${row}${side}`} geometry={bench()} material={voxelMaterial} position={ALTAR.clone().add(v(side * 1.8, 0, -4.75 - row * 1.8))} castShadow />
        )),
      )}
      {guests.map((g, i) => (
        <Guest key={i} who={g.who} pos={g.pos} cheering={cheering} />
      ))}
      <AnimatedModel key={look} name={look} clip={null} afterAnimate={you.apply} position={ALTAR.clone().add(v(-0.65, 0, 0))} rotation-y={cheering ? Math.PI : facing ? Math.PI / 2 : 0} />
      <AnimatedModel key={partner.model} name={partner.model} clip={null} afterAnimate={them.apply} position={ALTAR.clone().add(v(0.65, 0, 0))} rotation-y={cheering ? Math.PI : facing ? -Math.PI / 2 : 0} />
      <AnimatedModel name="quartermaster" clip={null} afterAnimate={mayor.apply} position={ALTAR.clone().add(v(0, 0, 1.3))} rotation-y={Math.PI} />
      <mesh ref={ring} geometry={weddingRing()} material={voxelMaterial} scale={1.6} visible={false} />
      <Confetti active={cheering} at={ALTAR} />
    </>
  );
}

/** A wedding guest on the benches, up on their feet to cheer at the end. */
function Guest({ who, pos, cheering }: { who: AssetName; pos: THREE.Vector3; cheering: boolean }) {
  const poser = usePoser(cheering ? POSES.cheering : POSES.seated);
  return <AnimatedModel name={who} clip={null} afterAnimate={poser.apply} position={[pos.x, cheering ? 0 : pos.y, pos.z]} />;
}


/* ---------------------------------------------------------- midnight cart */

/** The buyer's cart comes up the farm road to your gate, and the buyer loads the shipping bin. */
const CART_ROAD = { from: -24, to: -41.6 };
const BIN = v(SHIPPING_BIN[0], 0, SHIPPING_BIN[1]);
/** Where the cart is on the road at a given moment of each shot. */
function cartAt(shot: Shot, t: number): { z: number; dir: 1 | -1 } {
  if (shot === "cart-road") return { z: CART_ROAD.from + (CART_ROAD.to - CART_ROAD.from) * THREE.MathUtils.smootherstep(t, 0, 5), dir: -1 };
  if (shot === "cart-leave") return { z: CART_ROAD.to + (CART_ROAD.from - CART_ROAD.to) * THREE.MathUtils.smootherstep(t, 0.4, 4.4), dir: 1 };
  return { z: CART_ROAD.to, dir: -1 };
}

function CartSet({ pro }: { pro: MutableRefObject<ProState> }) {
  const group = useRef<THREE.Group>(null);
  const driverSeat = useRef<THREE.Group>(null);
  const atBin = useRef<THREE.Group>(null);
  const horse = useRef<Motion>({ speed: 0 });
  const driving = usePoser(POSES.driving);
  const loading = usePoser((t: number) => ({ ...breathe(t), arm_upper_right: [1.25 + Math.sin(t * 3) * 0.25, 0, 0], arm_upper_left: [1.25 + Math.sin(t * 3) * 0.25, 0, 0], arm_lower_right: [0.4, 0, 0], arm_lower_left: [0.4, 0, 0] }));
  useFrame(() => {
    const shot = (CUTSCENES.cart[useGame.getState().beat]?.shot ?? "cart-road") as Shot;
    const t = pro.current.shotT[shot] ?? 0;
    const { z, dir } = cartAt(shot, t);
    const g = group.current;
    if (g) {
      g.position.set(0.2, 0, z);
      g.rotation.y = dir === -1 ? Math.PI : 0;
    }
    const moving = (shot === "cart-road" && t < 5) || (shot === "cart-leave" && t > 0.4 && t < 4.4);
    horse.current.speed = moving ? 1.1 : 0;
    // the buyer drives, then hops down to load the bin
    if (driverSeat.current) driverSeat.current.visible = shot !== "cart-bin";
    if (atBin.current) atBin.current.visible = shot === "cart-bin";
    runtime.player.set(0, 0, z); // light + shadows follow the cart
  });
  return (
    <>
      <group ref={group}>
        <group position={[0, 0, 2.6]}>
          <AnimatedModel name="horse" motion={horse} lod={false} />
        </group>
        <Baked name="cart-straight" position={[0, 0, -0.6]} rotation-y={Math.PI} />
        <group ref={driverSeat}>
          <AnimatedModel name="merchant" clip={null} afterAnimate={driving.apply} position={[0, 0.55, 0.5]} lod={false} />
        </group>
        {/* the buyer's lantern on its pole */}
        <mesh position={[0.6, 2.1, 0.9]}>
          <boxGeometry args={[0.22, 0.3, 0.22]} />
          <meshBasicMaterial color="#ffd27a" toneMapped={false} />
        </mesh>
        <pointLight position={[0.6, 2.1, 0.9]} color="#ffb04a" intensity={3.2} distance={8} decay={1.8} />
      </group>
      <group ref={atBin} visible={false} position={[BIN.x - 0.4, 0, BIN.z + 1.1]} rotation-y={Math.PI * 0.9}>
        <AnimatedModel name="merchant" clip={null} afterAnimate={loading.apply} lod={false} />
        <pointLight position={[0.4, 1.8, 0.4]} color="#ffb04a" intensity={2.6} distance={6} decay={1.8} />
      </group>
    </>
  );
}

/* --------------------------------------------------------------- camera */

function shot(name: Shot, t: number, pro: ProState, winner?: FarmId): { pos: THREE.Vector3; look: THREE.Vector3 } {
  const k = Math.min(1, t / 8);
  const crowd = STAGE.clone().addScaledVector(FACING, 7.5);
  switch (name) {
    case "sea-wide": { // a slow crane around the ship, rising out of the swell
      const at = shipPos(pro);
      const a = 2.35 - t * 0.12, r = 34 - Math.min(t, 9) * 1.3;
      return { pos: at.clone().add(v(Math.sin(a) * r, 2.5 + Math.min(t, 9) * 1.1, Math.cos(a) * r)), look: at.clone().add(v(0, 6, -2)) };
    }
    case "deck-letter": { // just outside the rail, pushing in slowly on the farmer reading
      const at = shipPos(pro);
      const push = Math.min(t, 8) * 0.18;
      return { pos: at.clone().add(v(7.4 - push, DECK + 2.1, -2.6)), look: at.clone().add(FARMER_DECK).add(v(0, 1.3, 0)) };
    }
    case "land-ho": { // from off the bow, past the navigator, to the coast and its lighthouse
      const at = shipPos(pro);
      return { pos: at.clone().add(v(4.8, DECK + 3, -6.5)), look: v(SEA.x - 6, 7, COAST_Z) }; // off the bow, clear of the sails
    }
    case "harbour": // on the pier behind the mayor, the ship sliding in alongside
      return { pos: v(PIER_X + 3.2, 3.7, DOCK_Z + 8.5), look: v(SEA.x + 3, 2.6, DOCK_Z - 1.5) };
    case "black":
      return { pos: v(0, 60, 0), look: v(0, 0, -1) };
    case "ride-side": {
      const { pos, dir } = rideAt(pro.cartS);
      const n = v(dir.z, 0, -dir.x); // the open (lake) side of the road
      return { pos: pos.clone().addScaledVector(n, 6.5).addScaledVector(dir, 2.5).add(v(0, 2.4, 0)), look: pos.clone().addScaledVector(dir, 1.5).add(v(0, 1.3, 0)) };
    }
    case "ride-town": { // high above the street, well over the rooftops and trees
      const { pos } = rideAt(pro.cartS);
      return { pos: pos.clone().add(v(4.5, 17, 7)), look: pos.clone().add(v(0, 1, -2)) };
    }
    case "ride-bridge": { // low and ahead of the cart, as it rolls up and over the arch
      const { pos, dir } = rideAt(pro.cartS);
      const n = v(-dir.z, 0, dir.x);
      return { pos: pos.clone().addScaledVector(dir, 8).addScaledVector(n, 3.2).add(v(0, 1.1, 0)), look: pos.clone().add(v(0, 1.4, 0)) };
    }
    case "reveal": { // crane up over the farmhouse as the cart pulls up at the gate
      const e = THREE.MathUtils.smootherstep(Math.min(1, t / 9), 0, 1);
      return { pos: v(0.4, 6.5, -28.5).lerp(v(14, 21, -25), e), look: v(0.4, 1.6, -40).lerp(v(0, 2, -53), e) };
    }
    case "square":
      return { pos: v(20, 13, 44).lerp(v(15, 10, 38), k), look: v(-4, 1.5, 24) };
    case "stage":
      return { pos: MAYOR.clone().addScaledVector(FACING, 5.5).add(v(0, 1.3, 0)), look: MAYOR.clone().add(v(0, 1.6, 0)) };
    case "crowd":
      return { pos: STAGE.clone().addScaledVector(FACING, 1.5).add(v(0, 3.4, 0)), look: crowd.clone().add(v(0, 0.6, 0)) };
    case "board":
      return { pos: crowd.clone().addScaledVector(FACING, 7).addScaledVector(SIDE, 3).add(v(0, 4.5, 0)), look: STAGE.clone().add(v(0, 1.8, 0)) };
    case "winner": {
      const w = winnerSeat(winner).pos;
      return { pos: w.clone().addScaledVector(FACING, -6.5).addScaledVector(SIDE, 1.5).add(v(0, 2.8, 0)), look: w.clone().add(v(0, 1.7, 0)) };
    }
    case "finale":
      return { pos: v(18, 16, 46).lerp(v(10, 22, 52), k), look: crowd.clone().add(v(0, 1, 0)) };
    case "chapel": // down the street to the chapel, drifting in over the guests
      return { pos: v(-4, 8.5, 33).lerp(v(-8, 5.5, 38), k), look: v(-14, 3, 50) };
    case "altar": // from the back of the benches, up the aisle
      return { pos: ALTAR.clone().add(v(0, 3.6, -8.4 + k * 0.8)), look: ALTAR.clone().add(v(0, 1.5, 0.6)) };
    case "vows": // side on, the couple facing each other
      return { pos: ALTAR.clone().add(v(3.4, 1.85, -2.2)), look: ALTAR.clone().add(v(0, 1.5, 0.1)) };
    case "ring": // close on their hands and the ring
      return { pos: ALTAR.clone().add(v(1.7, 1.75, -2.6)), look: ALTAR.clone().add(v(0, 1.25, 0)) };
    case "cart-road": { // following the lantern up the road towards your gate
      const { z } = cartAt("cart-road", t);
      return { pos: v(1.6, 3.4, z + 7.5), look: v(0.2, 1.2, z - 3) };
    }
    case "cart-bin": // over the shoulder of the buyer at the bin
      return { pos: BIN.clone().add(v(2.8, 2.1, 3.6)), look: BIN.clone().add(v(-0.3, 0.9, 0.6)) };
    case "cart-leave": { // high over the gate, watching the lantern roll back to town
      const { z } = cartAt("cart-leave", t);
      return { pos: v(-3.5, 7.5, -48), look: v(0.2, 0.5, z) };
    }
    case "married": // pulling back over the guests as they cheer
      return { pos: ALTAR.clone().add(v(0, 4.2 + k * 2.4, -9 - k * 3)), look: ALTAR.clone().add(v(0, 1.4, 0.5)) };
  }
}

/** Shots that cut instead of gliding from the previous one (new location or a hard cut). */
const CUTS = new Set<Shot>(["sea-wide", "deck-letter", "harbour", "ride-side", "ride-town", "ride-bridge", "reveal", "black", "chapel", "cart-road", "cart-bin", "cart-leave"]);

/** Runs the current cutscene: beat timing, actors, camera. */
export function Cutscene() {
  const id = useGame((s) => s.cutscene);
  const beat = useGame((s) => s.beat);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const clock = useRef({ beat: -1, at: 0, first: true, shot: "" as Shot | "" });
  const pro = useRef<ProState>(freshPro());
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") Object.assign(window, { __pro: pro }); // dev: lets screenshot scripts scrub the prologue
  const look = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = useGame.getState();
    if (!s.cutscene) {
      if (!clock.current.first) {
        clock.current = { beat: -1, at: 0, first: true, shot: "" };
        pro.current = freshPro();
        camera.far = 1200; // back from the sea set's short view distance
        camera.updateProjectionMatrix();
      }
      return;
    }
    const beats = CUTSCENES[s.cutscene];
    if (s.beat >= beats.length) return s.endCutscene();
    const c = clock.current;
    const b = beats[s.beat];
    let cut = false;
    if (c.beat !== s.beat) {
      cut = c.first || (CUTS.has(b.shot) && b.shot !== c.shot);
      c.beat = s.beat;
      c.at = state.clock.elapsedTime;
      c.shot = b.shot;
    }
    const t = state.clock.elapsedTime - c.at;
    if (b.dur && t >= b.dur) s.nextBeat();

    // advance the prologue's moving parts
    const p = pro.current;
    p.t += dt;
    // a shot's camera move continues across consecutive beats that share it (e.g. two lines on the same crane)
    const shotT = (p.shotT[b.shot] = (p.shotT[b.shot] ?? 0) + dt);
    // the ship sails in, slowing as it nears the pier, and ties up alongside it at the harbour
    if (b.shot === "harbour") p.shipZ += (DOCK_Z - p.shipZ) * Math.min(1, dt * 0.7);
    else if (SEA_SHOTS.has(b.shot)) p.shipZ -= SHIP_SPEED * THREE.MathUtils.clamp((p.shipZ - DOCK_Z - 3) / 24, 0.12, 1) * dt;
    const cap = RIDE_CAP[b.shot];
    if (cap !== undefined) p.cartS = Math.min(cap, p.cartS + (b.shot === "reveal" ? 9 : 4.6) * dt);
    // the sea set is far away: a short view distance keeps the whole valley out of the render
    const far = SEA_SHOTS.has(b.shot) || b.shot === "black" ? 320 : 1200;
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }

    const { pos, look: lk } = shot(b.shot, shotT, p, s.festival?.winner.id);
    if (cut) {
      camera.position.copy(pos);
      look.copy(lk);
      c.first = false;
    } else {
      const k = 1 - Math.exp(-Math.min(rawDt, 0.5) * 2.6); // real time, so slow frames still catch up
      camera.position.lerp(pos, k);
      look.lerp(lk, k);
    }
    camera.lookAt(look);
    camera.up.copy(UP);
  });

  if (id === "prologue") return <Prologue pro={pro} />;
  if (id === "festival") return <Festival cheering={!!CUTSCENES.festival[beat]?.cheer} />;
  if (id === "cart") return <CartSet pro={pro} />;
  if (id === "wedding") return <Wedding shot={CUTSCENES.wedding[beat]?.shot ?? "chapel"} cheering={!!CUTSCENES.wedding[beat]?.cheer} />;
  return null;
}
