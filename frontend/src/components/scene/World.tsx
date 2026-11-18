"use client";
import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { FARMS } from "@/game/world";
import { DayNight } from "./DayNight";
import { Farm } from "./Farm";
import { Player } from "./Player";
import { Terrain } from "./Terrain";
import { Lanterns, TownSquare, Villagers } from "./Town";

export default function World() {
  return (
    <Canvas
      className="world"
      shadows={{ type: THREE.PCFSoftShadowMap }}
      dpr={[1, 2]}
      camera={{ fov: 38, near: 0.5, far: 1200, position: [11, 12.5, 15] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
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
        <TownSquare />
        <Lanterns />
        <Villagers />
        <Player />
      </Suspense>
    </Canvas>
  );
}
