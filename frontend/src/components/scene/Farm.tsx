"use client";
/**
 * A homestead: farmhouse, the 4x4 encrypted board (the fence ring is in FENCES) and the
 * themed props / animals that make every neighbour's farm recognisable.
 */
import { useGame } from "@/game/store";
import { type FarmDef, farmWell, HOUSE_OFFSET, HOUSE_SCALE, PLOT_COUNT } from "@/game/world";
import type { ThreeEvent } from "@react-three/fiber";
import { AnimatedModel, Baked, BakedInstances, Wanderer } from "./Assets3D";
import { Label } from "./Label";
import { Plot } from "./Plot";

export function Farm({ def }: { def: FarmDef }) {
  const [cx, cz] = def.center;
  const isPlayer = def.id === "player";
  // DOM labels only in play (not over the title screen or cutscenes)
  const labels = useGame((s) => s.started && !s.cutscene);
  // pen in front of the house (left of the beds) and the back-right corner
  const pen: [number, number, number, number] = [cx - 10, cz + 1, cx - 4.4, cz + 8.6];
  const back: [number, number, number, number] = [cx + 3.4, cz - 10.6, cx + 10, cz - 4.6];

  return (
    <group>
      <Baked name="farmhouse" position={[cx + HOUSE_OFFSET[0], 0, cz + HOUSE_OFFSET[1]]} scale={[def.mirror ? -HOUSE_SCALE : HOUSE_SCALE, HOUSE_SCALE, HOUSE_SCALE]} />

      {Array.from({ length: PLOT_COUNT }, (_, i) => (
        <Plot key={i} farm={def.id} index={i} />
      ))}

      <Theme def={def} pen={pen} back={back} />
      <FarmWell def={def} />

      {labels && (
        <Label text={def.name} sub={isPlayer ? undefined : def.direction} style={isPlayer ? "home" : "sign"} height={isPlayer ? 0.55 : 0.8} position={[cx, 2.4, cz + 10.6]} />
      )}
    </group>
  );
}

/** The farm's well. Yours is clickable: the farmer walks over and fills the watering can. */
function FarmWell({ def }: { def: FarmDef }) {
  const [wx, wz] = farmWell(def);
  const own = def.id === "player";
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!own || e.delta > 6 || useGame.getState().cameraMode !== "iso") return;
    e.stopPropagation();
    useGame.getState().goRefill();
  };
  return (
    <group
      position={[wx, 0, wz]}
      onClick={onClick}
      onPointerOver={() => own && (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
      userData={own ? { well: true } : undefined}
    >
      <AnimatedModel name="well" rotation-y={Math.PI / 2} />
      {own && <Label text="Well" sub="fill your can" style="sign" height={0.5} position={[0, 3.1, 0]} />}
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
          <BakedInstances name="hay-bale" placements={[[cx + 9.8, cz - 3.9, 0.3], [cx + 9.7, cz - 2.5, -0.2]]} />
          {/* parked right in front of the barn doors */}
          <AnimatedModel name="tractor" position={[cx + 6.6, 0, cz - 2.7]} rotation-y={-0.45} />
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
