"use client";
/** Voxel chibi with a procedural walk cycle driven by `motion.current.speed`. */
import { type MutableRefObject, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { character } from "@/three/models";
import { voxelMaterial } from "@/three/shared";

export interface Motion {
  /** 0 = idle, 1 = walking, >1 = running. */
  speed: number;
}

export function Character({ id, motion }: { id: string; motion: MutableRefObject<Motion> }) {
  const parts = character(id);
  const legL = useRef<THREE.Mesh>(null);
  const legR = useRef<THREE.Mesh>(null);
  const armL = useRef<THREE.Mesh>(null);
  const armR = useRef<THREE.Mesh>(null);
  const body = useRef<THREE.Group>(null);
  const phase = useRef(Math.random() * 10);
  const amp = useRef(0);

  useFrame((_, dt) => {
    const sp = motion.current.speed;
    amp.current += (Math.min(sp, 1.4) - amp.current) * Math.min(1, dt * 10);
    phase.current += dt * (6 + sp * 5);
    const s = Math.sin(phase.current) * 0.75 * amp.current;
    if (legL.current) legL.current.rotation.x = s;
    if (legR.current) legR.current.rotation.x = -s;
    if (armL.current) armL.current.rotation.x = -s * 0.9;
    if (armR.current) armR.current.rotation.x = s * 0.9;
    if (body.current) {
      const idle = Math.sin(phase.current * 0.35) * 0.015 * (1 - amp.current);
      body.current.position.y = Math.abs(Math.cos(phase.current)) * 0.06 * amp.current + idle;
    }
  });

  return (
    <group ref={body}>
      <mesh ref={legL} geometry={parts.leg} material={voxelMaterial} position={[-0.15, 0.5, 0]} castShadow />
      <mesh ref={legR} geometry={parts.leg} material={voxelMaterial} position={[0.15, 0.5, 0]} castShadow />
      <mesh geometry={parts.body} material={voxelMaterial} position={[0, 0.5, 0]} castShadow />
      <mesh ref={armL} geometry={parts.arm} material={voxelMaterial} position={[-0.4, 1.1, 0]} castShadow />
      <mesh ref={armR} geometry={parts.arm} material={voxelMaterial} position={[0.4, 1.1, 0]} castShadow />
      <mesh geometry={parts.head} material={voxelMaterial} position={[0, 1.1, 0]} castShadow />
    </group>
  );
}
