"use client";
/**
 * Little voxel particles for farm work: seeds scattered from the hand, a stream
 * of water from the can's spout, leaves and crop bits flying at harvest, dust
 * when a trap is hammered in.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { type ActionKind, useGame } from "@/game/store";
import { runtime } from "@/three/shared";

const N = 160;
const GRAVITY = 9;

interface Bit { p: THREE.Vector3; v: THREE.Vector3; life: number; delay: number; size: number; color: THREE.Color }

const PALETTE: Record<ActionKind, string[]> = {
  plant: ["#e8c26a", "#c99a3e", "#8a5a2a"],
  water: ["#6bb4ec", "#9fd3f7", "#3f8fd2", "#e8f6ff"],
  harvest: ["#5fb246", "#3f8a32", "#8fd16a", "#f28c1c"],
  trap: ["#8a6a42", "#a98a5a", "#6e4f2e"],
  steal: ["#8a6a42", "#5fb246"],
  ship: ["#ffd23f", "#fff3c4"],
  refill: ["#6bb4ec", "#9fd3f7", "#e8f6ff"],
  milk: ["#ffffff", "#f6f1e4", "#fffaf0"],
  clear: ["#6b4426", "#8b5a2b", "#5fb246", "#8a8580"],
};

export function ActionFx() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const bits = useMemo<Bit[]>(() => [], []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  const hidden = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), []);

  // give the mesh its colour buffer up front, so the first action doesn't trigger a shader recompile
  useLayoutEffect(() => {
    const white = new THREE.Color("#fff");
    for (let i = 0; i < N; i++) {
      ref.current!.setMatrixAt(i, hidden);
      ref.current!.setColorAt(i, white);
    }
  }, [hidden]);

  useEffect(() => {
    let last = useGame.getState().lastAction;
    return useGame.subscribe((s) => {
      const a = s.lastAction;
      if (!a || a === last) return;
      last = a;
      const me = runtime.player;
      const bed = new THREE.Vector3(a.pos[0], 0.3, a.pos[1]);
      const toBed = bed.clone().sub(me).setY(0).normalize();
      const hand = me.clone().addScaledVector(toBed, 0.55).setY(me.y + 1.05);
      const colors = PALETTE[a.kind].map((c) => new THREE.Color(c));
      const add = (p: THREE.Vector3, v: THREE.Vector3, delay: number, life: number, size: number) => {
        if (bits.length >= N) bits.shift();
        bits.push({ p, v, delay, life, size, color: colors[Math.floor(Math.random() * colors.length)] });
      };
      const r = (s: number) => (Math.random() - 0.5) * s;
      switch (a.kind) {
        case "milk": { // a squirt from the udder down into the pail
          const cow = runtime.cows[s.milking?.cow ?? 0];
          if (!cow) break;
          const fx = Math.sin(cow.yaw), fz = Math.cos(cow.yaw), sx = Math.cos(cow.yaw), sz = -Math.sin(cow.yaw);
          const udder = new THREE.Vector3(cow.x - fx * 0.15 + sx * 0.25, 0.72, cow.z - fz * 0.15 + sz * 0.25);
          for (let i = 0; i < 10; i++) add(udder.clone().add(new THREE.Vector3(r(0.04), 0, r(0.04))), new THREE.Vector3(sx * 0.6 + r(0.15), -1.2, sz * 0.6 + r(0.15)), i * 0.02, 0.35, 0.05);
          break;
        }
        case "plant": // three little tosses of seeds
          for (let i = 0; i < 18; i++)
            add(hand.clone().add(new THREE.Vector3(r(0.2), 0, r(0.2))), toBed.clone().multiplyScalar(0.9 + Math.random()).add(new THREE.Vector3(r(1.2), 1 + Math.random(), r(1.2))), 0.15 + Math.floor(i / 6) * 0.25, 0.9, 0.06);
          break;
        case "water": { // a stream from the spout down onto the bed
          const spout = me.clone().addScaledVector(toBed, 1.05).setY(me.y + 0.95);
          for (let i = 0; i < 46; i++)
            add(spout.clone().add(new THREE.Vector3(r(0.08), 0, r(0.08))), toBed.clone().multiplyScalar(0.9 + r(0.3)).add(new THREE.Vector3(r(0.3), -0.2, r(0.3))), 0.25 + i * 0.018, 0.7, 0.07);
          break;
        }
        case "harvest": // leaves and a bit of the crop burst up from the bed
          for (let i = 0; i < 22; i++)
            add(bed.clone().add(new THREE.Vector3(r(0.8), 0.1, r(0.8))), new THREE.Vector3(r(3), 2.5 + Math.random() * 2, r(3)), 0.3, 1, i < 4 ? 0.14 : 0.09);
          break;
        case "trap":
          for (let i = 0; i < 14; i++)
            add(bed.clone().add(new THREE.Vector3(r(0.6), 0, r(0.6))), new THREE.Vector3(r(2), 1 + Math.random(), r(2)), i < 7 ? 0.2 : 0.65, 0.6, 0.1);
          break;
        default:
          for (let i = 0; i < 10; i++)
            add(bed.clone().add(new THREE.Vector3(r(0.6), 0.2, r(0.6))), new THREE.Vector3(r(2), 1.5 + Math.random(), r(2)), 0.2, 0.7, 0.08);
      }
    });
  }, [bits]);

  useFrame((_, rawDt) => {
    const im = ref.current;
    if (!im) return;
    const dt = Math.min(rawDt, 0.05);
    for (let i = 0; i < N; i++) {
      const b = bits[i];
      if (!b) {
        im.setMatrixAt(i, hidden);
        continue;
      }
      if (b.delay > 0) {
        b.delay -= dt;
        im.setMatrixAt(i, hidden);
        continue;
      }
      b.life -= dt;
      b.v.y -= GRAVITY * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.25) {
        // landed in the soil
        b.p.y = 0.25;
        b.v.set(0, 0, 0);
      }
      const s = b.life > 0 ? b.size * Math.min(1, b.life * 4) : 0;
      im.setMatrixAt(i, m.compose(b.p, q, sc.setScalar(s)));
      im.setColorAt(i, b.color);
    }
    for (let i = bits.length - 1; i >= 0; i--) if (bits[i].life <= 0) bits.splice(i, 1);
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshLambertMaterial color="#ffffff" />
    </instancedMesh>
  );
}
