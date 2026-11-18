"use client";
import { Suspense, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { FARMS } from "@/game/world";
import { preloadAssets } from "@/three/assets";
import { runtime } from "@/three/shared";
import { DayNight } from "./DayNight";
import { Farm } from "./Farm";
import { Cutscene } from "./Cutscene";
import { Guide } from "./Guide";
import { Player } from "./Player";
import { Terrain } from "./Terrain";
import { Ambient } from "./Ambient";
import { River } from "./River";
import { Village } from "./Village";

preloadAssets();

/**
 * Compile every shader once, up front: briefly show everything (hidden LODs,
 * night-only stars, unused tools...) with culling off, compile, and render one
 * frame so the shadow-depth variants are built too. Without this the first
 * dusk / night / first look at a new area stalls while the GPU driver compiles.
 */
function ShaderWarmup() {
  const { gl, scene, camera } = useThree();
  const frame = useRef(0);
  useFrame(() => {
    if (++frame.current !== 3) return;
    const saved: [THREE.Object3D, boolean, boolean][] = [];
    scene.traverse((o) => {
      saved.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    gl.compile(scene, camera);
    gl.shadowMap.needsUpdate = true;
    gl.render(scene, camera);
    for (const [o, v, f] of saved) {
      o.visible = v;
      o.frustumCulled = f;
    }
  });
  return null;
}

/**
 * The shadow pass is the heaviest part of a frame. While the farmer moves (the sun's shadow box
 * follows them) it is redrawn every frame so nothing stutters; standing still, every other frame.
 */
function ShadowThrottle() {
  const gl = useThree((s) => s.gl);
  const frame = useRef(0);
  const last = useRef(new THREE.Vector3());
  useFrame(() => {
    gl.shadowMap.autoUpdate = false;
    const moved = last.current.distanceToSquared(runtime.player) > 1e-6;
    last.current.copy(runtime.player);
    if (moved || ++frame.current % 2 === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}

export default function World() {
  return (
    <Canvas
      className="world"
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={[1, 1.25]}
      camera={{ fov: 38, near: 0.5, far: 1200, position: [11, 12.5, 15] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={(state) => {
        const { gl } = state;
        if (process.env.NODE_ENV !== "production") Object.assign(window, { __r3f: state });
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <Suspense fallback={null}>
        <DayNight />
        <Terrain />
        {FARMS.map((f) => (
          <Farm key={f.id} def={f} />
        ))}
        <River />
        <Village />
        <Ambient />
        <Player />
        <Cutscene />
        <Guide />
        <ShaderWarmup />
        <ShadowThrottle />
      </Suspense>
    </Canvas>
  );
}
