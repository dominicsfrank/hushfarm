"use client";
/** Ambient life: drifting clouds, a circling flock of birds, butterflies and chimney smoke. */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BUILDINGS, WORLD_HALF, isWild } from "@/game/world";
import { biplane, bird, cloud } from "@/three/models";
import { runtime, voxelMaterial } from "@/three/shared";
import { rng } from "@/three/voxel";
import { buildingModel } from "./Village";

export function Ambient() {
  return (
    <>
      <Clouds />
      <Flock center={[-20, -40]} radius={26} height={14} count={7} seed={1} />
      <Flock center={[30, 30]} radius={20} height={12} count={5} seed={2} />
      <BannerPlane />
      <Butterflies />
      <Smoke />
    </>
  );
}

/* ---------------------------------------------------------------- clouds */

function Clouds() {
  const items = useMemo(() => {
    const r = rng(8);
    return Array.from({ length: 14 }, (_, i) => ({
      seed: i % 5,
      x: (r() * 2 - 1) * 110,
      z: (r() * 2 - 1) * 90,
      y: 30 + r() * 12,
      s: 0.9 + r() * 0.8,
      v: 0.6 + r() * 0.6,
    }));
  }, []);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }), []);
  useFrame((_, dt) => {
    mat.opacity = 0.95 - runtime.night * 0.6;
    items.forEach((c, i) => {
      c.x += c.v * dt;
      if (c.x > 120) c.x = -120;
      refs.current[i]?.position.set(c.x, c.y, c.z);
    });
  });
  return (
    <>
      {items.map((c, i) => (
        <mesh key={i} ref={(m) => { refs.current[i] = m; }} geometry={cloud(c.seed)} material={mat} scale={c.s} />
      ))}
    </>
  );
}

/* ----------------------------------------------------------------- birds */

function Flock({ center, radius, height, count, seed }: { center: [number, number]; radius: number; height: number; count: number; seed: number }) {
  const { body, wing } = bird();
  const birds = useMemo(() => {
    const r = rng(seed * 31);
    return Array.from({ length: count }, () => ({ a: r() * 0.9, dr: (r() - 0.5) * 3, dy: (r() - 0.5) * 1.5, flap: r() * 10 }));
  }, [count, seed]);
  const group = useRef<THREE.Group>(null);
  const t = useRef(seed * 10);
  useFrame((_, dt) => {
    t.current += dt;
    const g = group.current;
    if (!g) return;
    g.visible = runtime.night < 0.6; // birds roost at night
    g.children.forEach((child, i) => {
      const b = birds[i];
      const ang = t.current * 0.18 + b.a;
      const rr = radius + b.dr;
      child.position.set(center[0] + Math.cos(ang) * rr, height + b.dy + Math.sin(t.current * 0.7 + i) * 0.4, center[1] + Math.sin(ang) * rr);
      child.rotation.y = -ang; // tangent to the circle
      const flap = Math.sin(t.current * 12 + b.flap) * 0.7;
      (child.children[1] as THREE.Mesh).rotation.z = flap;
      (child.children[2] as THREE.Mesh).rotation.z = -flap;
    });
  });
  return (
    <group ref={group}>
      {birds.map((_, i) => (
        <group key={i} scale={1.6}>
          <mesh geometry={body} material={voxelMaterial} />
          <mesh geometry={wing} material={voxelMaterial} position={[0.05, 0, -0.05]} />
          <mesh geometry={wing} material={voxelMaterial} position={[-0.05, 0, -0.05]} scale={[-1, 1, 1]} />
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------ butterflies */

const BUTTERFLY_COLORS = ["#ffffff", "#ffd166", "#ff8fab", "#9bf6ff", "#ffadad", "#cdb4db"];

function Butterflies() {
  const COUNT = 50;
  const ref = useRef<THREE.InstancedMesh>(null);
  const data = useMemo(() => {
    const r = rng(55);
    const out: { home: [number, number]; ph: number; sp: number }[] = [];
    while (out.length < COUNT) {
      const x = (r() * 2 - 1) * (WORLD_HALF - 10), z = (r() * 2 - 1) * (WORLD_HALF - 10);
      if (isWild(x, z)) out.push({ home: [x, z], ph: r() * 100, sp: 0.5 + r() * 0.6 });
    }
    return out;
  }, []);
  // two wings in one geometry, hinged on the body axis (z)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const w = 0.16, h = 0.12;
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -h, w, 0, -h, w, 0, h, 0, 0, h, 0, 0, -h, -w, 0, -h, -w, 0, h, 0, 0, h], 3));
    g.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]);
    g.computeVertexNormals();
    return g;
  }, []);
  useLayoutEffect(() => {
    const c = new THREE.Color();
    data.forEach((_, i) => ref.current!.setColorAt(i, c.set(BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length])));
    ref.current!.instanceColor!.needsUpdate = true;
  }, [data]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const s = useMemo(() => new THREE.Vector3(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const im = ref.current;
    if (!im) return;
    im.visible = runtime.night < 0.5;
    const t = clock.elapsedTime;
    data.forEach((b, i) => {
      const u = t * b.sp + b.ph;
      p.set(b.home[0] + Math.sin(u * 0.7) * 2.5 + Math.sin(u * 1.9) * 0.6, 0.6 + Math.abs(Math.sin(u * 1.3)) * 0.9, b.home[1] + Math.cos(u * 0.5) * 2.5);
      const heading = Math.atan2(Math.cos(u * 0.7) * 0.7, -Math.sin(u * 0.5) * 0.5);
      const flap = Math.abs(Math.sin(t * 18 + b.ph));
      e.set(0, heading, 0);
      s.set(0.25 + flap * 0.75, 1, 1);
      im.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s));
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[geo, undefined, COUNT]} frustumCulled={false}>
      <meshBasicMaterial side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

/* ----------------------------------------------------------------- smoke */

function Smoke() {
  const PER = 8;
  const sources = useMemo(
    () =>
      BUILDINGS.flatMap((b) => {
        const chimney = buildingModel(b)?.chimney;
        if (!chimney) return [];
        return [new THREE.Vector3(b.pos[0], 0, b.pos[1]).add(chimney.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), b.rotY))];
      }).slice(0, 16), // a handful of smoking chimneys reads as "lived in"; every one would just cost frames
    [],
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const im = ref.current;
    if (!im) return;
    const t = clock.elapsedTime;
    sources.forEach((src, si) => {
      for (let k = 0; k < PER; k++) {
        const life = ((t * 0.25 + k / PER + si * 0.37) % 1);
        v.set(src.x + Math.sin(life * 4 + k) * 0.3 + life * 1.2, src.y + life * 4, src.z + life * 0.6);
        const size = 0.25 + life * 0.6;
        sc.set(size, size, size);
        im.setMatrixAt(si * PER + k, m.compose(v, q.identity(), sc));
      }
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, sources.length * PER]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshLambertMaterial color="#e8e4dc" transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}

/* ------------------------------------------------------------ banner plane */

/** A biplane circling the valley, towing a "Hushfarm · Powered by Zama FHEVM" banner. */
function BannerPlane() {
  const { body, prop } = biplane();
  const plane = useRef<THREE.Group>(null);
  const propRef = useRef<THREE.Mesh>(null);
  const banner = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    // Hushfarm's own colours, and "powered by" rather than a "×" that would read as a partnership
    const paint = () => {
      ctx.fillStyle = "#ffc93d";
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = "#2a1406";
      ctx.fillRect(0, 0, 512, 6);
      ctx.fillRect(0, 122, 512, 6);
      ctx.textAlign = "center";
      ctx.font = `46px ${getComputedStyle(document.body).getPropertyValue("--font-display") || "sans-serif"}`;
      ctx.fillText("HUSHFARM", 256, 62);
      ctx.font = `24px ${getComputedStyle(document.body).getPropertyValue("--font-display") || "sans-serif"}`;
      ctx.fillText("POWERED BY ZAMA FHEVM", 256, 100);
      tex.needsUpdate = true;
    };
    paint();
    document.fonts?.ready.then(paint); // again once the pixel font has loaded
    return tex;
  }, []);
  const RADIUS = 72, HEIGHT = 26;
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime * 0.11;
    const g = plane.current;
    if (!g) return;
    g.position.set(Math.cos(t) * RADIUS, HEIGHT + Math.sin(t * 3) * 1.2, Math.sin(t) * RADIUS);
    g.rotation.set(0, -t, 0); // heading tangent to the circle (nose = +z)
    g.children[0].rotation.z = -0.35; // bank into the turn
    if (propRef.current) propRef.current.rotation.z += dt * 40;
  });
  return (
    <group ref={plane}>
      <group>
        <mesh geometry={body} material={voxelMaterial} castShadow />
        <mesh ref={propRef} geometry={prop} material={voxelMaterial} position={[0, 0.2, 1.15]} />
        {/* tow rope + banner trailing behind */}
        <mesh position={[0, 0, -3.6]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.02, 0.02, 3.4, 4]} />
          <meshBasicMaterial color="#333" />
        </mesh>
        <mesh position={[0, -0.2, -8.6]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[7, 1.75]} />
          <meshBasicMaterial map={banner} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
