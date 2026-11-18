"use client";
import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { FARMS } from "@/game/world";
import { preloadAssets } from "@/three/assets";
import { DayNight } from "./DayNight";
import { Farm } from "./Farm";
import { Player } from "./Player";
import { Terrain } from "./Terrain";
import { Ambient } from "./Ambient";
import { River } from "./River";
import { Village } from "./Village";

preloadAssets();

export default function World() {
  return (
    <Canvas
      className="world"
      shadows={{ type: THREE.PCFSoftShadowMap }}
      dpr={[1, 1.5]}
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
      </Suspense>
    </Canvas>
  );
}
