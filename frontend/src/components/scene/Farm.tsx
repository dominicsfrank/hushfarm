"use client";
/**
 * A homestead: farmhouse, fence ring, the 4x4 encrypted board and the
 * themed props / animals that make every neighbour's farm recognisable.
 */
import { useMemo } from "react";
import { Html } from "@react-three/drei";
import { FARM_RING, type FarmDef, HOUSE_OFFSET, HOUSE_SCALE, PLOT_COUNT } from "@/game/world";
import { AnimatedModel, Baked, BakedInstances, type Placement, Wanderer } from "./Assets3D";
import { Plot } from "./Plot";

/** Fence segments (2.5 units each) around a rectangle, with a gate gap centred on every side. */
export function fenceRect(x0: number, z0: number, x1: number, z1: number, gate = 2.5): Placement[] {
  const L = 2.5;
  const out: Placement[] = [];
  const side = (from: number, to: number, fixed: number, alongX: boolean) => {
    const n = Math.floor((to - from) / L);
    const start = from + (to - from - n * L) / 2 + L / 2;
    const mid = (from + to) / 2;
    for (let i = 0; i < n; i++) {
      const t = start + i * L;
      if (Math.abs(t - mid) < gate) continue;
      out.push(alongX ? [t, fixed, 0] : [fixed, t, Math.PI / 2]);
    }
  };
  side(x0, x1, z0, true);
  side(x0, x1, z1, true);
  side(z0, z1, x0, false);
  side(z0, z1, x1, false);
  return out;
}

export function Farm({ def }: { def: FarmDef }) {
  const [cx, cz] = def.center;
  const isPlayer = def.id === "player";
  const fences = useMemo(
    () => fenceRect(cx - FARM_RING.half, cz + FARM_RING.dz - FARM_RING.half, cx + FARM_RING.half, cz + FARM_RING.dz + FARM_RING.half),
    [cx, cz],
  );
  // pen in front of the house (left of the beds) and the back-right corner
  const pen: [number, number, number, number] = [cx - 10, cz + 1, cx - 4.4, cz + 8.6];
  const back: [number, number, number, number] = [cx + 3.4, cz - 10.6, cx + 10, cz - 4.6];

  return (
    <group>
      <Baked name="farmhouse" position={[cx + HOUSE_OFFSET[0], 0, cz + HOUSE_OFFSET[1]]} scale={[def.mirror ? -HOUSE_SCALE : HOUSE_SCALE, HOUSE_SCALE, HOUSE_SCALE]} />
      <BakedInstances name="fence" placements={fences} />

      {Array.from({ length: PLOT_COUNT }, (_, i) => (
        <Plot key={i} farm={def.id} index={i} />
      ))}

      <Theme def={def} pen={pen} back={back} />

      <Html position={[cx, 2.4, cz + 10.6]} center distanceFactor={11} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
        <div className={`farm-sign ${isPlayer ? "farm-sign--home" : ""}`}>
          {def.name}
          {!isPlayer && <span>{def.direction}</span>}
        </div>
      </Html>
    </group>
  );
}

type Rect = [number, number, number, number];

function Theme({ def, pen, back }: { def: FarmDef; pen: Rect; back: Rect }) {
  const [cx, cz] = def.center;
  const seed = cx * 3 + cz * 7;
  switch (def.theme) {
    case "home":
      return (
        <>
          <Baked name="barn" position={[cx + 6.4, 0, cz - 7.6]} scale={0.55} />
          <AnimatedModel name="mailbox" position={[cx + 3.1, 0, cz + 11]} />
          <Baked name="wheelbarrow" position={[cx - 9, 0, cz - 2.8]} rotation-y={0.7} />
          <BakedInstances name="hay-bale" placements={[[cx + 9.6, cz - 3.2, 0.3], [cx + 8.2, cz - 3, -0.2], [cx + 9, cz - 3.1, 0.1, 0.9]]} />
          {[0, 1, 2].map((i) => <Wanderer key={i} name="hen" area={pen} speed={0.7} seed={seed + i} />)}
          <Wanderer name="sheepdog" area={pen} speed={1.6} seed={seed + 9} pause={[3, 8]} />
        </>
      );
    case "orchard":
      return (
        <>
          <AnimatedModel name="apple-tree" position={[cx + 5.2, 0, cz - 5.8]} phase={0.2} />
          <AnimatedModel name="apple-tree" position={[cx + 9, 0, cz - 6.4]} phase={0.6} />
          {[4.6, 7, 9.4].map((x, i) => <AnimatedModel key={i} name="beehive" position={[cx + x, 0, cz - 10.2]} phase={i / 3} />)}
          {[0, 1, 2, 3].map((i) => <Wanderer key={i} name="hen" area={pen} speed={0.7} seed={seed + i} />)}
          {[0, 1].map((i) => <Wanderer key={`d${i}`} name="duck" area={pen} speed={0.6} seed={seed + 20 + i} />)}
        </>
      );
    case "ranch":
      return (
        <>
          <AnimatedModel name="tractor" position={[cx + 6.5, 0, cz - 7.6]} rotation-y={-0.5} />
          <Baked name="water-trough" position={[cx - 9, 0, cz + 7.6]} rotation-y={Math.PI / 2} />
          <BakedInstances name="hay-bale" placements={[[cx - 9, cz - 2.6, 0.2], [cx + 9.6, cz - 3, 1.4]]} />
          <Wanderer name="horse" area={pen} speed={1.1} seed={seed} />
          <Wanderer name="horse" area={pen} speed={1.1} seed={seed + 1} />
          <Wanderer name="pig" area={back} speed={0.8} seed={seed + 2} />
        </>
      );
    case "dairy":
      return (
        <>
          <AnimatedModel name="well" position={[cx - 8.6, 0, cz + 4.4]} rotation-y={Math.PI / 2} />
          <Baked name="water-trough" position={[cx + 6.6, 0, cz - 10.4]} />
          <Wanderer name="cow" area={back} speed={0.7} seed={seed} />
          <Wanderer name="cow" area={back} speed={0.7} seed={seed + 1} />
          <Wanderer name="cow" area={[pen[0], pen[1] + 3, pen[2], pen[3]]} speed={0.7} seed={seed + 2} />
          {[0, 1].map((i) => <Wanderer key={i} name="hen" area={[pen[0], pen[1], pen[2], pen[1] + 3]} speed={0.7} seed={seed + 5 + i} />)}
        </>
      );
    case "mill":
      return (
        <>
          <AnimatedModel name="windmill" position={[cx + 6.5, 0, cz - 7.6]} scale={0.62} />
          <BakedInstances name="hay-bale" placements={[[cx + 3.8, cz - 4.6, 0.2], [cx + 9.6, cz - 4.2, -0.3], [cx - 9, cz - 2.6, 0.5]]} />
          {[0, 1, 2].map((i) => <Wanderer key={i} name="pig" area={pen} speed={0.9} seed={seed + i} />)}
          <Baked name="wheelbarrow" position={[cx + 9.2, 0, cz - 10]} rotation-y={-0.6} />
        </>
      );
  }
}
