"use client";
/**
 * The player's farmer: WASD / click-to-move, simple AABB collisions, and the
 * follow camera (isometric or third-person free roam).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useGame } from "@/game/store";
import { FARMS, type Collider, farmColliders, VILLAGE_COLLIDERS, WORLD_HALF } from "@/game/world";
import { runtime } from "@/three/shared";
import { AnimatedModel, type Motion } from "./Assets3D";

const WALK = 5.2;
const RUN = 8.5;
const RADIUS = 0.45;
const ISO_OFFSET = new THREE.Vector3(12.5, 11, 12.5);

const COLLIDERS: Collider[] = [...FARMS.flatMap(farmColliders), ...VILLAGE_COLLIDERS];

function collide(p: THREE.Vector3) {
  for (const [x0, z0, x1, z1] of COLLIDERS) {
    const cx = THREE.MathUtils.clamp(p.x, x0, x1);
    const cz = THREE.MathUtils.clamp(p.z, z0, z1);
    const dx = p.x - cx, dz = p.z - cz;
    const d = Math.hypot(dx, dz);
    if (d < RADIUS) {
      if (d > 1e-4) {
        p.x = cx + (dx / d) * RADIUS;
        p.z = cz + (dz / d) * RADIUS;
      } else {
        p.z = z1 + RADIUS; // inside: pop out the front
      }
    }
  }
  p.x = THREE.MathUtils.clamp(p.x, -WORLD_HALF, WORLD_HALF);
  p.z = THREE.MathUtils.clamp(p.z, -WORLD_HALF, WORLD_HALF);
}

export function Player() {
  const group = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const keys = useRef(new Set<string>());
  const yaw = useRef(Math.PI / 4); // free-roam camera yaw
  const zoom = useRef(1);
  const heading = useRef(0);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const marker = useRef<THREE.Mesh>(null);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const wheel = (e: WheelEvent) => {
      zoom.current = THREE.MathUtils.clamp(zoom.current * (1 + e.deltaY * 0.001), 0.45, 1.8);
    };
    let dragging = false;
    let lastX = 0;
    const pd = (e: PointerEvent) => {
      if (e.button === 2) { dragging = true; lastX = e.clientX; }
    };
    const pm = (e: PointerEvent) => {
      if (!dragging) return;
      yaw.current -= (e.clientX - lastX) * 0.008;
      lastX = e.clientX;
    };
    const pu = () => (dragging = false);
    const ctx = (e: Event) => e.preventDefault();
    const blur = () => keys.current.clear();
    const el = gl.domElement;
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    el.addEventListener("wheel", wheel, { passive: true });
    el.addEventListener("pointerdown", pd);
    window.addEventListener("pointermove", pm);
    window.addEventListener("pointerup", pu);
    el.addEventListener("contextmenu", ctx);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", pd);
      window.removeEventListener("pointermove", pm);
      window.removeEventListener("pointerup", pu);
      el.removeEventListener("contextmenu", ctx);
    };
  }, [gl]);

  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), desired: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  const lookAt = useRef(new THREE.Vector3().copy(runtime.player));

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const s = useGame.getState();
    const pos = runtime.player;

    if (s.teleportTo) {
      pos.set(s.teleportTo[0], 0, s.teleportTo[1]);
      s.consumeTeleport();
    }

    // camera-relative input
    const k = keys.current;
    const ix = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
    const iz = (k.has("s") || k.has("arrowdown") ? 1 : 0) - (k.has("w") || k.has("arrowup") ? 1 : 0);
    if (k.has("q")) yaw.current += dt * 1.8;
    if (k.has("e")) yaw.current -= dt * 1.8;
    const camYaw = s.cameraMode === "iso" ? Math.PI / 4 : yaw.current;
    const dir = tmp.dir.set(0, 0, 0);
    if (ix || iz) {
      dir.set(ix, 0, iz).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), camYaw);
      if (s.moveTarget) useGame.setState({ moveTarget: null, pendingAction: null });
    } else if (s.moveTarget) {
      dir.set(s.moveTarget[0] - pos.x, 0, s.moveTarget[1] - pos.z);
      const dist = dir.length();
      const arrive = s.pendingAction ? 1.15 : 0.12;
      if (dist < arrive) {
        dir.set(0, 0, 0);
        const action = s.pendingAction;
        useGame.setState({ moveTarget: null });
        if (action) s.performAction(action);
      } else dir.divideScalar(dist);
    }

    const running = k.has("shift") || (s.moveTarget && Math.hypot(s.moveTarget[0] - pos.x, s.moveTarget[1] - pos.z) > 12);
    const speed = dir.lengthSq() > 0 ? (running ? RUN : WALK) : 0;
    pos.addScaledVector(dir, speed * dt);
    collide(pos);
    motion.current.speed = speed === 0 ? 0 : running ? 1.7 : 1.1;

    if (speed > 0) {
      const target = Math.atan2(dir.x, dir.z);
      let diff = target - heading.current;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      heading.current += diff * Math.min(1, dt * 12);
    }
    g.position.copy(pos);
    g.rotation.y = heading.current;

    // click marker
    if (marker.current) {
      marker.current.visible = !!s.moveTarget;
      if (s.moveTarget) {
        marker.current.position.set(s.moveTarget[0], 0.06, s.moveTarget[1]);
        marker.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 6) * 0.15);
      }
    }

    // camera follow
    const desired = tmp.desired;
    if (s.cameraMode === "iso") {
      desired.copy(pos).addScaledVector(ISO_OFFSET, zoom.current);
    } else {
      const dist = 7.5 * zoom.current;
      desired.set(pos.x + Math.sin(camYaw) * dist, pos.y + 3.6 * zoom.current + 0.6, pos.z + Math.cos(camYaw) * dist);
    }
    const ck = 1 - Math.exp(-dt * 5);
    camera.position.lerp(desired, ck);
    if (s.cameraMode === "iso") tmp.look.set(pos.x + 1.4 * zoom.current, pos.y, pos.z + 1.4 * zoom.current);
    else tmp.look.set(pos.x, pos.y + 1.5, pos.z);
    lookAt.current.lerp(tmp.look, ck);
    camera.lookAt(lookAt.current);
  });

  return (
    <>
      <group ref={group}>
        <AnimatedModel name="farmer" motion={motion} />
      </group>
      <mesh ref={marker} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.28, 0.4, 20]} />
        <meshBasicMaterial color="#ffe08a" toneMapped={false} transparent opacity={0.9} />
      </mesh>
    </>
  );
}
