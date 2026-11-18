"use client";
/**
 * Ground, dirt paths, pond, forest, a dense wind-swept voxel meadow and
 * wildflowers. Everything repeated is instanced (and chunked so the camera
 * frustum culls what is off-screen).
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { FARMS, ROADS, type Road, SQUARE_RADIUS, STREETS, TOWN, WALKWAYS, TOWN_SQUARE, VEG_GARDEN, WATERS, WHEAT, WORLD_HALF, isBlocked, isDirt, isWild } from "@/game/world";
import { useGame } from "@/game/store";
import { tree } from "@/three/models";
import { VoxelGrid, rng } from "@/three/voxel";
import { DIRT_PALETTE, GRASS_PALETTE, pavingTexture, pixelTexture, voxelMaterial } from "@/three/shared";
import { BakedInstances, type Placement } from "./Assets3D";

const TEX_UNITS = 8; // one 64px texture tile covers 8 world units => 0.125 u/pixel

/** Flat quad whose UVs are world coordinates, so the pixel grid lines up everywhere. */
function worldQuad(c: [number, number][], y: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(c.flatMap(([x, z]) => [x, y, z]), 3));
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
  // same winding as `rect` (up-facing): start on the -normal side
  return worldQuad([[a[0] - nx, a[1] - nz], [b[0] - nx, b[1] - nz], [b[0] + nx, b[1] + nz], [a[0] + nx, a[1] + nz]], y);
}

function disc(cx: number, cz: number, r: number, y = 0.025) {
  const g = new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(cx, y, cz);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TEX_UNITS, -p.getZ(i) / TEX_UNITS);
  return g;
}

/** Strips along every road segment (widened by `grow`), with round joints so corners and ends stay filled. */
function roadStrips(roads: Road[], y = 0.02, grow = 0) {
  const parts: THREE.BufferGeometry[] = [];
  for (const { pts, w } of roads)
    pts.forEach((p, i) => {
      if (i > 0) parts.push(strip(pts[i - 1], p, w + grow, y));
      parts.push(disc(p[0], p[1], w + grow, y + 0.001));
    });
  return parts;
}

export function Terrain() {
  const moveTo = useGame((s) => s.moveTo);
  const grass = useMemo(() => pixelTexture(GRASS_PALETTE, { seed: 7, speckle: ["#9ad45f", 0.03] }), []);
  const dirt = useMemo(() => pixelTexture(DIRT_PALETTE, { seed: 3, speckle: ["#7d5a35", 0.04] }), []);
  const paving = useMemo(pavingTexture, []);

  const groundGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(WORLD_HALF * 2 + 120, WORLD_HALF * 2 + 120).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TEX_UNITS, -p.getZ(i) / TEX_UNITS);
    return g;
  }, []);

  // must stay in sync with `isDirt` in game/world.ts
  const pathGeo = useMemo(() => {
    const parts = [rect(...WHEAT, 0.021), rect(...VEG_GARDEN, 0.021), ...roadStrips(ROADS), ...roadStrips(WALKWAYS, 0.0205)];
    for (const f of FARMS) {
      const [cx, cz] = f.center;
      parts.push(rect(cx - 3.2, cz - 1.6, cx + 6.2, cz + 6.6, 0.022)); // yard around beds
      parts.push(rect(cx - 7.5, cz - 4.6, cx - 3.5, cz - 1.6, 0.022)); // porch
    }
    return mergeGeometries(parts);
  }, []);
  // worn, darker verge under every dirt path: gives the roads a crisp pixel outline
  const vergeGeo = useMemo(() => mergeGeometries([...roadStrips(ROADS, 0.012, 0.4), ...roadStrips(WALKWAYS, 0.012, 0.3)]), []);
  const verge = useMemo(() => pixelTexture([["#7c5a35", 5], ["#6e4f2e", 3], ["#8a6a42", 2], ["#5f8f33", 1]], { seed: 5 }), []);
  const pavingGeo = useMemo(() => mergeGeometries([...roadStrips(STREETS, 0.024), disc(TOWN_SQUARE[0], TOWN_SQUARE[1], SQUARE_RADIUS, 0.026)]), []);

  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6 || useGame.getState().cameraMode !== "iso") return; // tps/fps use the crosshair
    e.stopPropagation();
    moveTo([e.point.x, e.point.z]);
  };

  return (
    <group>
      <mesh geometry={groundGeo} receiveShadow onClick={onGround} userData={{ ground: true }}>
        <meshLambertMaterial map={grass} />
      </mesh>
      <mesh geometry={pathGeo} receiveShadow onClick={onGround}>
        <meshLambertMaterial map={dirt} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <mesh geometry={vergeGeo} receiveShadow onClick={onGround}>
        <meshLambertMaterial map={verge} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh geometry={pavingGeo} receiveShadow onClick={onGround}>
        <meshLambertMaterial map={paving} polygonOffset polygonOffsetFactor={-3} />
      </mesh>
      {WATERS.map(([x, z, r], i) => <Water key={i} x={x} z={z} r={r} seed={i} />)}
      <Forest />
      <AutumnGroves />
      <Meadow />
      <Wheat />
      <Flowers />
    </group>
  );
}

/** Round pond / lake: water disc, sandy shore, stone rim and lily pads. */
function Water({ x, z, r, seed }: { x: number; z: number; r: number; seed: number }) {
  const stones = useMemo(() => {
    const g = new VoxelGrid();
    const rand = rng(42 + seed);
    for (let a = 0; a < Math.PI * 2; a += 0.6 / r) {
      if (rand() < 0.3) continue;
      const rr = (r + 0.3) * 10;
      const sx = Math.round(Math.cos(a) * rr), sz = Math.round(Math.sin(a) * rr);
      g.box(sx, 0, sz, sx + 2, rand() > 0.6 ? 2 : 1, sz + 2, rand() > 0.5 ? 0x8a8580 : 0x9e9a93);
    }
    return g.toGeometry({ size: 0.1, anchor: "none" });
  }, [r, seed]);
  const pads = useMemo(() => {
    const rand = rng(9 + seed);
    return Array.from({ length: Math.round(r * 0.8) }, () => {
      const a = rand() * Math.PI * 2, d = r * (0.35 + rand() * 0.5);
      return [Math.cos(a) * d, Math.sin(a) * d] as const;
    });
  }, [r, seed]);
  return (
    <group position={[x, 0, z]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} receiveShadow>
        <circleGeometry args={[r + 1.6, 48]} />
        <meshLambertMaterial color="#e3cf98" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.05} receiveShadow>
        <circleGeometry args={[r + 0.4, 48]} />
        <meshLambertMaterial color="#3f8fd2" transparent opacity={0.9} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.055}>
        <circleGeometry args={[r * 0.6, 40]} />
        <meshLambertMaterial color="#2f78bb" transparent opacity={0.6} />
      </mesh>
      <mesh geometry={stones} material={voxelMaterial} castShadow receiveShadow />
      {pads.map(([px, pz], i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[px, 0.07, pz]}>
          <circleGeometry args={[0.45, 6]} />
          <meshLambertMaterial color="#4f9d3a" />
        </mesh>
      ))}
    </group>
  );
}

/* ---------------------------------------------------------------- forest */

const TREE_VARIANTS = 8;

function Forest() {
  const placements = useMemo(() => {
    const rand = rng(1234);
    // one instanced mesh per (variant, 32 x 32 tile) so off-screen tiles are culled, also from the shadow pass
    const tiles = new Map<string, { v: number; mats: THREE.Matrix4[] }>();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const place = (x: number, z: number) => {
      const v = Math.floor(rand() * TREE_VARIANTS);
      const s = 0.85 + rand() * 0.45;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.floor(rand() * 4) * (Math.PI / 2));
      const k = `${v}:${Math.floor(x / 32)},${Math.floor(z / 32)}`;
      const tile = tiles.get(k) ?? { v, mats: [] };
      tile.mats.push(m.clone().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s)));
      tiles.set(k, tile);
    };
    let count = 0;
    for (let i = 0; i < 6000 && count < 380; i++) {
      const x = (rand() * 2 - 1) * WORLD_HALF, z = (rand() * 2 - 1) * WORLD_HALF;
      const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD_HALF;
      if (rand() > 0.12 + edge * edge * 1.1) continue; // dense at the rim (a wooded valley), airy inside
      if (isWild(x, z, 1.5)) {
        place(x, z);
        count++;
      }
    }
    return [...tiles.values()];
  }, []);
  return <>{placements.map(({ v, mats }, i) => <TreeInstances key={i} variant={v} matrices={mats} />)}</>;
}

function TreeInstances({ variant, matrices }: { variant: number; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => tree(variant), [variant]);
  useLayoutEffect(() => {
    matrices.forEach((m, i) => ref.current!.setMatrixAt(i, m));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh name="forest" ref={ref} args={[geo, voxelMaterial, matrices.length]} castShadow receiveShadow />;
}

/** Patches of orange / red / yellow autumn trees with red bushes and leaf piles (ZaddyFi harvest pack). */
function AutumnGroves() {
  const sets = useMemo(() => {
    const rand = rng(4242);
    const trees: Placement[][] = [[], [], []];
    const bushes: Placement[] = [];
    const leaves: Placement[] = [];
    for (let g = 0; g < 14; g++) { // autumn trees are ~5,500 triangles each: a few groves for colour, no more
      const cx = (rand() * 2 - 1) * (WORLD_HALF - 6), cz = (rand() * 2 - 1) * (WORLD_HALF - 6);
      const kind = Math.floor(rand() * 3);
      for (let i = 0; i < 4; i++) {
        const x = cx + (rand() - 0.5) * 7, z = cz + (rand() - 0.5) * 7;
        if (!isWild(x, z, 1.5)) continue;
        const r = rand();
        if (r < 0.55) trees[(kind + (r < 0.12 ? 1 : 0)) % 3].push([x, z, rand() * 6.28, 1.1 + rand() * 0.6]);
        else if (r < 0.85) bushes.push([x, z, rand() * 6.28, 0.8 + rand() * 0.5]);
        else leaves.push([x, z, rand() * 6.28, 0.8 + rand() * 0.4]);
      }
    }
    return { trees, bushes, leaves };
  }, []);
  return (
    <>
      <BakedInstances name="autumn_tree_orange" placements={sets.trees[0]} />
      <BakedInstances name="autumn_tree_red" placements={sets.trees[1]} />
      <BakedInstances name="autumn_tree_yellow" placements={sets.trees[2]} />
      <BakedInstances name="autumn_bush_red" placements={sets.bushes} />
      <BakedInstances name="leaf_pile_mixed" placements={sets.leaves} shadows={false} />
    </>
  );
}

/* ---------------------------------------------------------------- meadow */

const CHUNK = 20;
const windTime = { value: 0 };

/** One clump = 4 short, thin blades, dark at the root and sun-bleached at the tip. */
function bladeClump() {
  const rand = rng(5);
  const base = new THREE.Color("#2f7a2a"), tip = new THREE.Color("#a6dc63");
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const h = 0.05 + rand() * 0.11;
    const w = 0.03 + rand() * 0.02;
    const g = new THREE.BoxGeometry(w, h, w).translate((rand() - 0.5) * 0.5, h / 2, (rand() - 0.5) * 0.5);
    const pos = g.attributes.position;
    const colors: number[] = [];
    const c = new THREE.Color();
    for (let v = 0; v < pos.count; v++) {
      c.copy(base).lerp(tip, Math.min(1, pos.getY(v) / 0.16));
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geos.push(g);
  }
  return mergeGeometries(geos)!;
}

export function useMeadowMaterial() {
  return useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windTime;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float bend = max(position.y, 0.0);
        vec4 root = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float gust = sin(uTime * 1.5 + root.x * 0.27 + root.z * 0.19) * 0.6 + sin(uTime * 3.1 + root.x * 0.9) * 0.25;
        transformed.x += gust * 0.22 * bend;
        transformed.z += gust * 0.1 * bend;`,
      );
    };
    return m;
  }, []);
}

function Meadow() {
  const geometry = useMemo(bladeClump, []);
  const material = useMeadowMaterial();
  const chunks = useMemo(() => {
    const rand = rng(99);
    const map = new Map<string, [number, number, number][]>();
    const add = (x: number, z: number) => {
      if (isDirt(x, z, 0.2) || isBlocked(x, z)) return;
      const k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
      const list = map.get(k) ?? [];
      list.push([x, z, rand()]);
      map.set(k, list);
    };
    for (let x = -WORLD_HALF; x < WORLD_HALF; x += 0.9)
      for (let z = -WORLD_HALF; z < WORLD_HALF; z += 0.9) {
        const busy = (x > TOWN[0] - 6 && x < TOWN[2] + 6 && z > TOWN[1] - 6 && z < TOWN[3] + 6) || FARMS.some((f) => Math.abs(x - f.center[0]) < 26 && Math.abs(z - f.center[1]) < 26);
        if (!busy && rand() < 0.82) continue; // thinner in the wilds between places
        add(x + (rand() - 0.5) * 0.7, z + (rand() - 0.5) * 0.7);
      }
    return [...map.values()];
  }, []);
  useFrame(({ clock }) => {
    windTime.value = clock.elapsedTime;
  });
  return <>{chunks.map((pts, i) => <MeadowChunk key={i} geometry={geometry} material={material} pts={pts} />)}</>;
}

function MeadowChunk({ geometry, material, pts }: { geometry: THREE.BufferGeometry; material: THREE.Material; pts: [number, number, number][] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const s = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    pts.forEach(([x, z, r], i) => {
      const k = 0.9 + r * 0.4;
      ref.current!.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, r * 6.28), s.set(k, 0.8 + r * 0.4, k)));
      ref.current!.setColorAt(i, c.setRGB(0.85 + r * 0.3, 0.95 + r * 0.1, 0.8 + r * 0.25));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [pts]);
  return <instancedMesh name="meadow" ref={ref} args={[geometry, material, pts.length]} receiveShadow />;
}

/* --------------------------------------------------------------- flowers */

const FLOWER_COLORS = ["#ff5d8f", "#ffd166", "#ffffff", "#c77dff", "#ff8c42", "#7bdff2", "#ff3b3b"];

function Flowers() {
  const stems = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const pts = useMemo(() => {
    const rand = rng(7);
    const out: [number, number, number][] = [];
    // flowers grow in little patches, like a real meadow
    for (let p = 0; p < 180; p++) {
      const cx = (rand() * 2 - 1) * WORLD_HALF, cz = (rand() * 2 - 1) * WORLD_HALF;
      const hue = rand();
      for (let i = 0; i < 12; i++) {
        const x = cx + (rand() - 0.5) * 4, z = cz + (rand() - 0.5) * 4;
        if (!isDirt(x, z, 0.3) && !isBlocked(x, z) && Math.abs(x) < WORLD_HALF && Math.abs(z) < WORLD_HALF) out.push([x, z, (hue + rand() * 0.15) % 1]);
      }
    }
    return out;
  }, []);
  const stemGeo = useMemo(() => new THREE.BoxGeometry(0.05, 0.42, 0.05).translate(0, 0.21, 0), []);
  const headGeo = useMemo(() => new THREE.BoxGeometry(0.18, 0.12, 0.18).translate(0, 0.46, 0), []);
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

/* ----------------------------------------------------------------- wheat */

/** Golden wheat: three stalks with grain heads per clump, swaying with the meadow wind. */
function Wheat() {
  const material = useMeadowMaterial();
  const geometry = useMemo(() => {
    const rand = rng(17);
    const stalk = new THREE.Color("#c9a13b"), head = new THREE.Color("#f2cf63");
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const h = 0.75 + rand() * 0.3, ox = (rand() - 0.5) * 0.3, oz = (rand() - 0.5) * 0.3;
      for (const [w, hh, y, c] of [[0.05, h, h / 2, stalk], [0.11, 0.24, h + 0.08, head]] as const) {
        const g = new THREE.BoxGeometry(w, hh, w).translate(ox, y, oz);
        const colors: number[] = [];
        for (let v = 0; v < g.attributes.position.count; v++) colors.push(c.r, c.g, c.b);
        g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geos.push(g);
      }
    }
    return mergeGeometries(geos)!;
  }, []);
  const pts = useMemo(() => {
    const rand = rng(23);
    const [x0, z0, x1, z1] = WHEAT;
    const out: [number, number, number][] = [];
    for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.42) for (let z = z0 + 0.3; z < z1 - 0.2; z += 0.5) if (Math.round((z - z0) / 0.5) % 4 !== 3) out.push([x + (rand() - 0.5) * 0.2, z, rand()]);
    return out;
  }, []);
  return <MeadowChunk geometry={geometry} material={material} pts={pts} />;
}
