"use client";
/** The valley river: animated pixel water ribbon, stony banks and two plank bridges. */
import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BRIDGES, RIVER_HALF_WIDTH, WORLD_HALF, riverZ } from "@/game/world";
import { bridge } from "@/three/models";
import { pixelTexture, voxelMaterial } from "@/three/shared";
import { VoxelGrid, rng } from "@/three/voxel";

const X0 = -WORLD_HALF - 4, X1 = WORLD_HALF + 4;

export function River() {
  const water = useMemo(
    () => pixelTexture([["#3f8fd2", 6], ["#4a9be0", 4], ["#357fc0", 3], ["#6bb4ec", 1]], { seed: 11, speckle: ["#cfe9ff", 0.025] }),
    [],
  );

  const ribbon = useMemo(() => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const w = RIVER_HALF_WIDTH + 0.35;
    let i = 0;
    for (let x = X0; x <= X1; x += 0.5, i++) {
      const z = riverZ(x);
      pos.push(x, 0.06, z - w, x, 0.06, z + w);
      uv.push(x / 8, (z - w) / 8, x / 8, (z + w) / 8);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  const banks = useMemo(() => {
    const g = new VoxelGrid();
    const rand = rng(21);
    for (let x = X0; x <= X1; x += 0.3) {
      if (BRIDGES.some((b) => Math.abs(x - b) < 2.2)) continue;
      for (const side of [-1, 1]) {
        if (rand() < 0.35) continue;
        const z = riverZ(x) + side * (RIVER_HALF_WIDTH + 0.25 + rand() * 0.25);
        const gx = Math.round(x * 10), gz = Math.round(z * 10);
        const h = rand() > 0.7 ? 2 : 1;
        g.box(gx, 0, gz, gx + 2, h, gz + 2, rand() > 0.5 ? 0x8a8580 : 0x9e9a93);
        if (rand() > 0.8) g.box(gx, h + 1, gz, gx + 1, h + 1, gz + 1, 0x6aa84f); // moss
      }
    }
    return g.toGeometry({ size: 0.1, anchor: "none" });
  }, []);

  useFrame((_, dt) => {
    water.offset.x -= dt * 0.12; // the river flows east -> west
  });

  const span = RIVER_HALF_WIDTH * 2 + 2.6;
  return (
    <group>
      <mesh geometry={ribbon} receiveShadow>
        <meshLambertMaterial map={water} transparent opacity={0.93} />
      </mesh>
      <mesh geometry={banks} material={voxelMaterial} castShadow receiveShadow />
      {BRIDGES.map((bx) => (
        <mesh key={bx} geometry={bridge(span)} material={voxelMaterial} position={[bx, 0, riverZ(bx)]} rotation-y={Math.PI / 2} castShadow receiveShadow />
      ))}
    </group>
  );
}
