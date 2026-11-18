"use client";
/**
 * Ground, dirt paths, pond, scattered trees, grass tufts and flowers.
 * Everything repeated is instanced so the whole landscape costs a handful of
 * draw calls.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ThreeEvent } from "@react-three/fiber";
import { FARMS, TOWN_SQUARE, WORLD_HALF } from "@/game/world";
import { useGame } from "@/game/store";
import { tree } from "@/three/models";
import { VoxelGrid, rng } from "@/three/voxel";
import { DIRT_PALETTE, GRASS_PALETTE, pixelTexture, voxelMaterial } from "@/three/shared";

const TEX_UNITS = 8; // one 64px texture tile covers 8 world units => 0.125 u/pixel
const POND: [number, number, number] = [-22, -22, 6];

/** Flat quad whose UVs are world coordinates, so the pixel grid lines up everywhere. */
function worldQuad(c: [number, number][], y: number) {
  const g = new THREE.BufferGeometry();
  const pos = c.flatMap(([x, z]) => [x, y, z]);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(c.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(c.flatMap(([x, z]) => [x / TEX_UNITS, -z / TEX_UNITS]), 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}
const rect = (x0: number, z0: number, x1: number, z1: number, y = 0.02) =>
  worldQuad([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y);

function strip(a: [number, number], b: [number, number], w: number, y = 0.02) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const nx = (-dz / len) * w, nz = (dx / len) * w;
  return worldQuad([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], y);
}

function disc(cx: number, cz: number, r: number, y = 0.025) {
  const g = new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(cx, y, cz);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TEX_UNITS, -p.getZ(i) / TEX_UNITS);
  return g;
}

/** Is this spot free for decoration (not a farm, path, town or pond)? */
function isWild(x: number, z: number, margin = 0) {
  if (Math.abs(x) > WORLD_HALF || Math.abs(z) > WORLD_HALF) return false;
  for (const f of FARMS) {
    if (Math.abs(x - f.center[0]) < 12 + margin && Math.abs(z - (f.center[1] - 1)) < 12 + margin) return false;
  }
  if (Math.abs(x) < 2 + margin || Math.abs(z + 1) < 2 + margin) return false;
  if (Math.hypot(x - TOWN_SQUARE[0], z - TOWN_SQUARE[1]) < 12 + margin) return false;
  if (Math.hypot(x - POND[0], z - POND[1]) < POND[2] + 1 + margin) return false;
  // diagonal path home -> town
  const t = (x + z) / 2;
  if (t > 6 && t < 24 && Math.abs(x - z) / Math.SQRT2 < 2 + margin) return false;
  return true;
}

export function Terrain() {
  const moveTo = useGame((s) => s.moveTo);
  const grass = useMemo(() => pixelTexture(GRASS_PALETTE, { seed: 7, speckle: ["#86cf5c", 0.02] }), []);
  const dirt = useMemo(() => pixelTexture(DIRT_PALETTE, { seed: 3, speckle: ["#7d5a35", 0.04] }), []);

  const groundGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TEX_UNITS, -p.getZ(i) / TEX_UNITS);
    return g;
  }, []);

  const pathGeo = useMemo(() => {
    const parts = [
      rect(-WORLD_HALF, -2.3, WORLD_HALF, 0.3),
      rect(-1.3, -WORLD_HALF, 1.3, WORLD_HALF),
      strip([6, 6], [24, 24], 1.6),
      disc(TOWN_SQUARE[0], TOWN_SQUARE[1], 10),
    ];
    for (const f of FARMS) {
      const [cx, cz] = f.center;
      parts.push(rect(cx - 3.2, cz - 1.6, cx + 6.2, cz + 6.6, 0.022)); // yard around beds
      parts.push(rect(cx - 7.5, cz - 4.6, cx - 3.5, cz - 1.6, 0.022)); // porch
    }
    return mergeGeometries(parts);
  }, []);

  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    moveTo([e.point.x, e.point.z]);
  };

  return (
    <group>
      <mesh geometry={groundGeo} receiveShadow onClick={onGround}>
        <meshLambertMaterial map={grass} />
      </mesh>
      <mesh geometry={pathGeo} receiveShadow onClick={onGround}>
        <meshLambertMaterial map={dirt} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <Pond />
      <Forest />
      <GrassTufts />
      <Flowers />
    </group>
  );
}

function Pond() {
  const [x, z, r] = POND;
  const stones = useMemo(() => {
    const g = new VoxelGrid();
    const rand = rng(42);
    for (let a = 0; a < Math.PI * 2; a += 0.12) {
      const rr = (r + 0.3) * 10;
      const sx = Math.round(Math.cos(a) * rr), sz = Math.round(Math.sin(a) * rr);
      const h = rand() > 0.6 ? 2 : 1;
      g.box(sx, 0, sz, sx + 2, h, sz + 2, rand() > 0.5 ? 0x8a8580 : 0x9e9a93);
    }
    return g.toGeometry({ size: 0.1, anchor: "none" });
  }, [r]);
  return (
    <group position={[x, 0, z]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.04} receiveShadow>
        <circleGeometry args={[r + 0.4, 32]} />
        <meshLambertMaterial color="#3f86c9" transparent opacity={0.92} />
      </mesh>
      <mesh geometry={stones} material={voxelMaterial} castShadow receiveShadow />
      {[[-2, 1.5], [1.8, -2.2], [2.6, 2]].map(([px, pz], i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[px, 0.06, pz]}>
          <circleGeometry args={[0.45, 6]} />
          <meshLambertMaterial color="#4f9d3a" />
        </mesh>
      ))}
    </group>
  );
}

const TREE_VARIANTS = 8;

function Forest() {
  const placements = useMemo(() => {
    const rand = rng(1234);
    const byVariant: THREE.Matrix4[][] = Array.from({ length: TREE_VARIANTS }, () => []);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const place = (x: number, z: number) => {
      const v = Math.floor(rand() * TREE_VARIANTS);
      const s = 0.85 + rand() * 0.45;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.floor(rand() * 4) * (Math.PI / 2));
      byVariant[v].push(m.clone().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s)));
    };
    for (let i = 0; i < 700 && byVariant.flat().length < 150; i++) {
      const x = (rand() * 2 - 1) * WORLD_HALF, z = (rand() * 2 - 1) * WORLD_HALF;
      // denser towards the edge of the world, sparse in the middle
      const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD_HALF;
      if (rand() > 0.25 + edge * 0.9) continue;
      if (isWild(x, z, 1.5)) place(x, z);
    }
    // farm-side shade trees, like in the reference shot
    for (const f of FARMS) {
      place(f.center[0] - 13.5, f.center[1] - 9);
      place(f.center[0] + 13.5, f.center[1] - 11);
    }
    return byVariant;
  }, []);

  return (
    <>
      {placements.map((mats, v) => (mats.length ? <TreeInstances key={v} variant={v} matrices={mats} /> : null))}
    </>
  );
}

function TreeInstances({ variant, matrices }: { variant: number; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => tree(variant), [variant]);
  useLayoutEffect(() => {
    matrices.forEach((m, i) => ref.current!.setMatrixAt(i, m));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geo, voxelMaterial, matrices.length]} castShadow receiveShadow />;
}

function useScatter(count: number, seed: number, margin: number) {
  return useMemo(() => {
    const rand = rng(seed);
    const pts: [number, number, number][] = [];
    for (let i = 0; i < count * 4 && pts.length < count; i++) {
      const x = (rand() * 2 - 1) * WORLD_HALF, z = (rand() * 2 - 1) * WORLD_HALF;
      if (isWild(x, z, margin)) pts.push([x, z, rand()]);
    }
    return pts;
  }, [count, seed, margin]);
}

function GrassTufts() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    const g = new VoxelGrid();
    g.box(0, 0, 0, 0, 3, 0, 0x5aa83b).box(2, 0, 1, 2, 2, 1, 0x67b444).box(1, 0, 2, 1, 4, 2, 0x4c9230).box(3, 0, 3, 3, 1, 3, 0x74c04e);
    return g.toGeometry({ size: 0.07 });
  }, []);
  const pts = useScatter(3500, 99, -0.5);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    pts.forEach(([x, z, r], i) => {
      const s = 0.8 + r * 0.8;
      m.makeRotationY(r * 6.28).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z);
      ref.current!.setMatrixAt(i, m);
      ref.current!.setColorAt(i, c.setHSL(0.28 + r * 0.04, 0.5, 0.55 + r * 0.15));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [pts]);
  return <instancedMesh ref={ref} args={[geo, voxelMaterial, pts.length]} receiveShadow />;
}

const FLOWER_COLORS = ["#ff5d8f", "#ffd166", "#ffffff", "#c77dff", "#ff8c42", "#7bdff2"];

function Flowers() {
  const stems = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const pts = useScatter(900, 7, -1);
  const stemGeo = useMemo(() => new THREE.BoxGeometry(0.05, 0.22, 0.05).translate(0, 0.11, 0), []);
  const headGeo = useMemo(() => new THREE.BoxGeometry(0.16, 0.1, 0.16).translate(0, 0.25, 0), []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    pts.forEach(([x, z, r], i) => {
      m.makeRotationY(r * 6.28).setPosition(x, 0, z);
      stems.current!.setMatrixAt(i, m);
      heads.current!.setMatrixAt(i, m);
      heads.current!.setColorAt(i, c.set(FLOWER_COLORS[Math.floor(r * FLOWER_COLORS.length)]));
    });
    for (const im of [stems.current!, heads.current!]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }, [pts]);
  return (
    <>
      <instancedMesh ref={stems} args={[stemGeo, undefined, pts.length]}>
        <meshLambertMaterial color="#3f8a32" />
      </instancedMesh>
      <instancedMesh ref={heads} args={[headGeo, undefined, pts.length]}>
        <meshLambertMaterial />
      </instancedMesh>
    </>
  );
}
