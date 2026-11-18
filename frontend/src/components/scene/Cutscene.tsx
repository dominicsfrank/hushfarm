"use client";
/**
 * 3D side of the cutscenes: actors (the horse cart in the prologue; the seated
 * crowd, the mayor, trophy and confetti at the festival) and the camera shots.
 * The dialogue box itself is DOM (<CutsceneOverlay/>).
 */
import { type MutableRefObject, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CUTSCENES, type Shot } from "@/game/cutscenes";
import { useGame } from "@/game/store";
import { FARMS, type FarmId, groundHeight } from "@/game/world";
import type { AssetName } from "@/three/assets";
import { bench, trophy } from "@/three/models";
import { goldMaterial, runtime, voxelMaterial } from "@/three/shared";
import { AnimatedModel, Baked, type Motion } from "./Assets3D";

const UP = new THREE.Vector3(0, 1, 0);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/* --------------------------------------------------------------- poses */

const bones = (o: THREE.Object3D, re: RegExp) => {
  const out: THREE.Object3D[] = [];
  o.traverse((c) => re.test(c.name) && out.push(c));
  return out;
};
/** Bend hips and knees 90 degrees: sitting on a bench. */
function sit(model: THREE.Object3D) {
  for (const b of bones(model, /leg_upper/)) b.rotation.x = -Math.PI / 2;
  for (const b of bones(model, /leg_lower/)) b.rotation.x = Math.PI / 2;
}
/** Both arms thrown up. */
function cheer(model: THREE.Object3D) {
  for (const b of bones(model, /arm_upper/)) b.rotation.x = -Math.PI * 0.9;
}

const STILL: MutableRefObject<Motion> = { current: { speed: 0 } };

/* ------------------------------------------------------------- prologue */

/** The cart rolls from the town's north gate up the main road to your farm gate. */
const CART_FROM = -11, CART_TO = -38.5;

const CART_X = 0.4;

function Prologue({ progress }: { progress: MutableRefObject<number> }) {
  const group = useRef<THREE.Group>(null);
  const horseRef = useRef<THREE.Group>(null);
  const cartRef = useRef<THREE.Group>(null);
  const horse = useRef<Motion>({ speed: 1 });
  useFrame(() => {
    const z = THREE.MathUtils.lerp(CART_FROM, CART_TO, progress.current);
    group.current?.position.set(CART_X, 0, z);
    // up and over the bridge arch: the horse leads (it's 2.6 ahead, i.e. further north), the cart follows
    const hz = z - 2.6, cz = z + 0.6;
    const hy = groundHeight(CART_X, hz), cy = groundHeight(CART_X, cz);
    horseRef.current?.position.set(0, hy, 2.6);
    if (cartRef.current) {
      cartRef.current.position.set(0, cy, 0);
      cartRef.current.rotation.x = Math.atan2(groundHeight(CART_X, cz - 1.5) - groundHeight(CART_X, cz + 1.5), 3); // tilt with the slope
    }
    horse.current.speed = progress.current < 1 ? 1 : 0;
    runtime.player.set(CART_X, 0, z); // shadows and lamp lights follow the cart
  });
  return (
    <group ref={group} rotation-y={Math.PI}>
      <group ref={horseRef}>
        <AnimatedModel name="horse" motion={horse} />
      </group>
      <group ref={cartRef}>
        <Baked name="cart-straight" position={[0, 0, -0.6]} />
        <AnimatedModel name="quartermaster" motion={STILL} afterAnimate={sit} position={[0, 0.55, 0.5]} />
        <AnimatedModel name="farmer" motion={STILL} afterAnimate={sit} position={[0, 0.55, -1.4]} />
      </group>
    </group>
  );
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

function Festival({ cheering }: { cheering: boolean }) {
  const winner = useGame((s) => s.festival?.winner.id);
  const rotY = Math.atan2(-FACING.x, -FACING.z); // seated folk face the stage
  const cup = useRef<THREE.Mesh>(null);
  const hops = useRef<(THREE.Group | null)[]>([]);
  const mayorArm = (m: THREE.Object3D) => {
    const arm = bones(m, /arm_upper_right/)[0];
    if (arm) arm.rotation.x = -1.3 + Math.sin(performance.now() / 300) * 0.25; // gesturing to the crowd
  };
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
        const standing = cheering && s.id === winner;
        return (
          <group key={i} ref={(g) => { hops.current[i] = g; }}>
            <AnimatedModel
              name={s.who}
              motion={STILL}
              afterAnimate={standing ? cheer : sit}
              position={[s.pos.x, standing ? 0 : 0.02, s.pos.z]}
              rotation-y={rotY}
            />
          </group>
        );
      })}
      <AnimatedModel name="quartermaster" motion={STILL} afterAnimate={mayorArm} position={MAYOR} rotation-y={Math.atan2(FACING.x, FACING.z)} />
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

/* --------------------------------------------------------------- camera */

function shot(name: Shot, t: number, cart: number, winner?: FarmId): { pos: THREE.Vector3; look: THREE.Vector3 } {
  const k = Math.min(1, t / 8);
  const cartZ = THREE.MathUtils.lerp(CART_FROM, CART_TO, cart);
  const crowd = STAGE.clone().addScaledVector(FACING, 7.5);
  switch (name) {
    case "valley":
      return { pos: v(46, 52, 78).lerp(v(24, 30, 16), k), look: v(0, 0, 34).lerp(v(0, 0, -16), k) };
    case "cart":
      return { pos: v(-7, 3.6, cartZ - 2.5), look: v(0.6, 1.3, cartZ - 3.5) };
    case "arrive":
      return { pos: v(9.5, 8.5, -27.5), look: v(1, 1.5, -46) };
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
  }
}

/** Runs the current cutscene: beat timing, actors, camera. */
export function Cutscene() {
  const id = useGame((s) => s.cutscene);
  const beat = useGame((s) => s.beat);
  const camera = useThree((s) => s.camera);
  const clock = useRef({ beat: -1, at: 0, cart: 0, first: true });
  const cartProgress = useRef(0);
  const look = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = useGame.getState();
    if (!s.cutscene) {
      clock.current.first = true;
      cartProgress.current = 0;
      return;
    }
    const beats = CUTSCENES[s.cutscene];
    if (s.beat >= beats.length) return s.endCutscene();
    const c = clock.current;
    if (c.beat !== s.beat) {
      c.beat = s.beat;
      c.at = state.clock.elapsedTime;
    }
    const t = state.clock.elapsedTime - c.at;
    const b = beats[s.beat];
    if (b.dur && t >= b.dur) s.nextBeat();

    // the cart keeps rolling through the dialogue and pulls up at the gate on the "arrive" shot
    if (s.cutscene === "prologue" && s.beat >= 1) {
      const target = b.shot === "arrive" ? 1 : 0.9;
      const speed = b.shot === "arrive" ? 0.35 : 0.045;
      cartProgress.current = Math.min(target, cartProgress.current + speed * dt);
    }

    const { pos, look: lk } = shot(b.shot, t, cartProgress.current, s.festival?.winner.id);
    if (c.first) {
      camera.position.copy(pos);
      look.copy(lk);
      c.first = false;
    } else {
      const k = 1 - Math.exp(-Math.min(rawDt, 0.5) * 2.2); // real time, so slow frames still catch up
      camera.position.lerp(pos, k);
      look.lerp(lk, k);
    }
    camera.lookAt(look);
    camera.up.copy(UP);
  });

  if (id === "prologue") return <Prologue progress={cartProgress} />;
  if (id === "festival") return <Festival cheering={!!CUTSCENES.festival[beat]?.cheer} />;
  return null;
}
