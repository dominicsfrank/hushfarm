"use client";
/**
 * Wayfinding to the pinned place: a pulsing trail of lights along the roads
 * (A* over the road graph) and a light column with a bobbing arrow at the
 * destination. Arriving clears the pin.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { route } from "@/game/nav";
import { useGame } from "@/game/store";
import { groundHeight, PLACE_BY_ID } from "@/game/world";
import { runtime } from "@/three/shared";

const MAX_DOTS = 110;
const DOT_SPACING = 1.6;
const ARRIVE = 3.5;

export function Guide() {
  const pinned = useGame((s) => s.pinned);
  const dots = useRef<THREE.InstancedMesh>(null);
  const beacon = useRef<THREE.Group>(null);
  const arrow = useRef<THREE.Mesh>(null);
  const state = useRef({ next: 0, from: new THREE.Vector3(Infinity, 0, 0), pin: "" });
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0)), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  const beamMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffd75e", transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), []);

  useFrame(({ clock }) => {
    const s = useGame.getState();
    const place = s.pinned ? PLACE_BY_ID[s.pinned] : null;
    const im = dots.current;
    if (!im || !beacon.current) return;
    const show = !!place && !s.cutscene;
    im.visible = beacon.current.visible = show;
    if (!show || !place) {
      runtime.route = [];
      return;
    }
    const t = clock.elapsedTime;
    const st = state.current;
    const me = runtime.player;

    if (Math.hypot(me.x - place.pos[0], me.z - place.pos[1]) < ARRIVE) {
      s.whisper(`You arrived at **${place.name}**.`, "system");
      s.setPin(null);
      return;
    }
    // re-plan now and then, or when we've wandered off
    if (t > st.next || st.pin !== place.id || st.from.distanceTo(me) > 4) {
      runtime.route = route([me.x, me.z], place.pos);
      st.next = t + 0.8;
      st.pin = place.id;
      st.from.copy(me);
    }

    // lights every DOT_SPACING along the route, starting just ahead of the farmer
    const path = runtime.route;
    let n = 0, carry = 1.2;
    for (let i = 1; i < path.length && n < MAX_DOTS; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i];
      const len = Math.hypot(bx - ax, bz - az);
      let d = carry;
      for (; d < len && n < MAX_DOTS; d += DOT_SPACING, n++) {
        const x = ax + ((bx - ax) * d) / len, z = az + ((bz - az) * d) / len;
        const pulse = 0.55 + 0.45 * Math.max(0, Math.sin(n * 0.55 - t * 6)); // a wave rolling towards the pin
        im.setMatrixAt(n, m.compose(p.set(x, groundHeight(x, z) + 0.09, z), q, sc.setScalar(pulse)));
      }
      carry = d - len;
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;

    beacon.current.position.set(place.pos[0], groundHeight(...place.pos), place.pos[1]);
    if (arrow.current) {
      arrow.current.position.y = 3.6 + Math.sin(t * 3) * 0.35;
      arrow.current.rotation.y = t * 1.5;
    }
    beamMat.opacity = 0.2 + Math.sin(t * 2) * 0.06;
  });

  return (
    <>
      <instancedMesh ref={dots} args={[undefined, undefined, MAX_DOTS]} frustumCulled={false} visible={!!pinned}>
        <boxGeometry args={[0.26, 0.06, 0.26]} />
        <meshBasicMaterial color="#ffe27a" toneMapped={false} />
      </instancedMesh>
      <group ref={beacon} visible={false}>
        <mesh material={beamMat} position={[0, 14, 0]}>
          <cylinderGeometry args={[0.7, 0.7, 28, 16, 1, true]} />
        </mesh>
        <mesh ref={arrow} rotation-x={Math.PI}>
          <coneGeometry args={[0.55, 1.1, 4]} />
          <meshBasicMaterial color="#ffd23f" toneMapped={false} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={0.06}>
          <ringGeometry args={[1.1, 1.5, 24]} />
          <meshBasicMaterial color="#ffe27a" toneMapped={false} transparent opacity={0.8} />
        </mesh>
      </group>
    </>
  );
}
