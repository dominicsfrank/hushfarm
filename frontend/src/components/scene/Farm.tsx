"use client";
/** A homestead: farmhouse, fence ring, 4x4 encrypted board, props and a name sign. */
import { Html } from "@react-three/drei";
import { type FarmDef, PLOT_COUNT } from "@/game/world";
import { barn, barrel, cat, dog, farmhouse, fenceRing, hayBale } from "@/three/models";
import { glowMaterial, voxelMaterial } from "@/three/shared";
import { Plot } from "./Plot";

export function Farm({ def }: { def: FarmDef }) {
  const [cx, cz] = def.center;
  const house = farmhouse(def.wall, def.roof);
  const isPlayer = def.id === "player";

  return (
    <group>
      <group position={[cx - 5.5, 0, cz - 7.4]}>
        <group position={house.offset}>
          <mesh geometry={house.main} material={voxelMaterial} castShadow receiveShadow />
          <mesh geometry={house.glow} material={glowMaterial} />
        </group>
      </group>
      {isPlayer && <mesh geometry={barn()} material={voxelMaterial} position={[cx + 6.5, 0, cz - 7.6]} castShadow receiveShadow />}
      <mesh geometry={fenceRing(22, 22)} material={voxelMaterial} position={[cx, 0, cz - 1]} castShadow receiveShadow />

      {Array.from({ length: PLOT_COUNT }, (_, i) => (
        <Plot key={i} farm={def.id} index={i} />
      ))}

      <mesh geometry={hayBale()} material={voxelMaterial} position={[cx - 8.6, 0, cz - 2.6]} rotation-y={0.3} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[cx - 1, 0, cz - 3.9]} castShadow />
      <mesh geometry={barrel()} material={voxelMaterial} position={[cx - 0.2, 0, cz - 4.3]} scale={0.85} castShadow />
      {isPlayer && (
        <>
          <mesh geometry={cat()} material={voxelMaterial} position={[cx - 4.6, 0, cz - 2.2]} rotation-y={0.6} castShadow />
          <mesh geometry={dog()} material={voxelMaterial} position={[cx + 6.8, 0, cz - 3.6]} rotation-y={-0.8} castShadow />
          <mesh geometry={hayBale()} material={voxelMaterial} position={[cx + 9.2, 0, cz - 3.2]} rotation-y={1.2} castShadow />
        </>
      )}

      <Html position={[cx, 2.6, cz + 10.4]} center distanceFactor={11} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
        <div className={`farm-sign ${isPlayer ? "farm-sign--home" : ""}`}>
          {def.name}
          {!isPlayer && <span>{def.direction}</span>}
        </div>
      </Html>
    </group>
  );
}
