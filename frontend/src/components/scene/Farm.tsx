"use client";
/**
 * A homestead: farmhouse, the 4x4 encrypted board (the fence ring is in FENCES) and the
 * themed props / animals that make every neighbour's farm recognisable.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PAINTS, SUITORS, useLife } from "@/game/life";
import { useProgress } from "@/game/progress";
import { useGame } from "@/game/store";
import { type FarmDef, farmWell, HEN_HOUSE, HOME_DOOR, HOUSE_OFFSET, HOUSE_SCALE, PARCELS, parcelBeds, parcelGate, PEDDLER_SPOT, PLOT_COUNT, plotPosition } from "@/game/world";
import { forSaleSign, henHouse, stall } from "@/three/models";
import { voxelMaterial } from "@/three/shared";
import type { ThreeEvent } from "@react-three/fiber";
import { useBaked } from "@/three/assets";
import { AnimatedModel, Baked, BakedInstances, Wanderer } from "./Assets3D";
import { RIVAL_FARM, useChain } from "@/web3/chain";
import { Label } from "./Label";
import { Plot } from "./Plot";

export function Farm({ def }: { def: FarmDef }) {
  // versus: a real rival borrows this farm for the night
  const rival = useChain((st) => (def.id === RIVAL_FARM ? st.rival : null));
  const [cx, cz] = def.center;
  const isPlayer = def.id === "player";
  // DOM labels only in play (not over the title screen or cutscenes)
  const labels = useGame((s) => s.started && !s.cutscene);
  // pen in front of the house (left of the beds) and the back-right corner
  const pen: [number, number, number, number] = [cx - 10, cz + 1, cx - 4.4, cz + 8.6];
  const back: [number, number, number, number] = [cx + 3.4, cz - 10.6, cx + 10, cz - 4.6];

  return (
    <group>
      {isPlayer ? (
        <PaintedHouse position={[cx + HOUSE_OFFSET[0], 0, cz + HOUSE_OFFSET[1]]} scale={[def.mirror ? -HOUSE_SCALE : HOUSE_SCALE, HOUSE_SCALE, HOUSE_SCALE]} />
      ) : (
        <Baked name="farmhouse" position={[cx + HOUSE_OFFSET[0], 0, cz + HOUSE_OFFSET[1]]} scale={[def.mirror ? -HOUSE_SCALE : HOUSE_SCALE, HOUSE_SCALE, HOUSE_SCALE]} />
      )}

      {Array.from({ length: PLOT_COUNT }, (_, i) => (
        <Plot key={i} farm={def.id} index={i} />
      ))}

      <Theme def={def} pen={pen} back={back} />
      <FarmWell def={def} />
      {isPlayer && <Parcels />}
      {isPlayer && <Farmhands />}
      {isPlayer && <Peddler />}
      {isPlayer && <HenHouse />}
      {isPlayer && <Kitchen />}

      {labels && (
        <Label
          text={rival ? `${rival.name}'s Farm` : def.name}
          sub={isPlayer ? undefined : rival ? (rival.resident ? "village resident · test farm" : "real player") : def.direction}
          style={isPlayer ? "home" : "sign"}
          height={isPlayer ? 0.55 : 0.8}
          position={[cx, 2.4, cz + 10.6]}
        />
      )}
    </group>
  );
}

/** The parcels around your farm: their beds once you own them, a For Sale sign until then. */
function Parcels() {
  const owned = useProgress((s) => s.parcels);
  const level = useProgress((s) => s.level);
  const labels = useGame((s) => s.started && !s.cutscene);
  return (
    <>
      {PARCELS.map((p) => {
        const mine = owned.includes(p.id);
        const [gx, gz] = parcelGate(p);
        return (
          <group key={p.id}>
            {parcelBeds(p).map((i) => <Plot key={i} farm="player" index={i} />)}
            {!mine && (
              <group
                position={[gx + 1.6, 0, gz]}
                onClick={(e) => { e.stopPropagation(); useProgress.getState().openOffice(true, "land"); }}
                onPointerOver={() => (document.body.style.cursor = "pointer")}
                onPointerOut={() => (document.body.style.cursor = "")}
              >
                <mesh geometry={forSaleSign()} material={voxelMaterial} castShadow />
                {labels && <Label text={`For Sale · ${p.name}`} sub={level >= 2 ? `$${p.price} · click to buy` : "Level 2 needed"} style="sign" height={0.5} position={[0.7, 2.6, 0]} />}
              </group>
            )}
          </group>
        );
      })}
    </>
  );
}

/** Your tractor by the barn: click it to climb on (Lv3, rented or owned). Hidden while you're driving it. */
function HomeTractor({ position }: { position: [number, number, number] }) {
  const driving = useProgress((s) => s.driving);
  const open = () => {
    const p = useProgress.getState();
    const day = useGame.getState().day;
    if (p.level >= 3 && (p.tractor === "owned" || p.tractor === day)) p.toggleDrive();
    else p.openOffice(true, "tractor");
  };
  return (
    <group
      position={position}
      visible={!driving}
      onClick={(e) => { e.stopPropagation(); open(); }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <AnimatedModel name="tractor" rotation-y={-0.45} />
    </group>
  );
}

/** Your farmhands, each working the field they were (secretly) assigned, by day. */
function Farmhands() {
  const hands = useProgress((s) => s.farmhands);
  const night = useGame((s) => s.phase === "NIGHT");
  const labels = useGame((s) => s.started && !s.cutscene);
  if (night) return null;
  return (
    <>
      {hands.map((h, k) => {
        const beds = h.zone === "home" ? Array.from({ length: PLOT_COUNT }, (_, i) => i) : parcelBeds(PARCELS.find((p) => p.id === h.zone)!);
        const pts = beds.map((i) => plotPosition("player", i));
        const area: [number, number, number, number] = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
        return (
          <group key={h.name}>
            <Wanderer name="gardener" area={area} speed={0.6} seed={300 + k} pause={[3, 6]} />
            {labels && <Label text={h.name} sub="farmhand" style="tag" height={0.36} position={[(area[0] + area[2]) / 2, 2.6, area[1] - 1]} />}
          </group>
        );
      })}
    </>
  );
}

/** The hen house (Farm Office upgrade): click it to collect the morning's eggs. */
function HenHouse() {
  const built = useProgress((s) => s.upgrades.includes("coop"));
  const eggs = useGame((s) => s.eggsReady);
  const labels = useGame((s) => s.started && !s.cutscene);
  if (!built) return null;
  const [x, z] = HEN_HOUSE;
  return (
    <group
      position={[x, 0, z]}
      rotation-y={Math.PI / 2}
      onClick={(e) => { e.stopPropagation(); useGame.getState().collectEggs(); }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <mesh geometry={henHouse()} material={voxelMaterial} castShadow receiveShadow />
      {labels && eggs > 0 && <Label text={`🥚 ${eggs} eggs`} sub="click to collect" style="tag" height={0.38} position={[0, 3.1, 0]} />}
    </group>
  );
}

/** The farmhouse kitchen (Farm Office upgrade): a stone chimney puffing smoke and a tap by the porch. */
function Kitchen() {
  const built = useProgress((s) => s.upgrades.includes("kitchen"));
  const puffs = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    puffs.current?.children.forEach((p, i) => {
      const k = (clock.elapsedTime * 0.35 + i / 3) % 1;
      p.position.set(Math.sin(k * 4 + i) * 0.25, k * 2.4, k * 0.4);
      p.scale.setScalar(0.25 + k * 0.6);
      ((p as THREE.Mesh).material as THREE.MeshLambertMaterial).opacity = 0.7 * (1 - k);
    });
  });
  if (!built) return null;
  const [hx, hz] = [HOME_DOOR[0], HOME_DOOR[1]];
  return (
    <group>
      <mesh position={[hx - 2.1, 5.2, hz - 4.6]} castShadow>
        <boxGeometry args={[0.8, 2.2, 0.8]} />
        <meshLambertMaterial color="#8a8580" />
      </mesh>
      <group ref={puffs} position={[hx - 2.1, 6.4, hz - 4.6]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[0.5, 6, 5]} />
            <meshLambertMaterial color="#e8e4dc" transparent opacity={0.6} depthWrite={false} />
          </mesh>
        ))}
      </group>
      {/* the porch tap: fill your watering can here */}
      <group position={[hx + 1.2, 0, hz + 0.9]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[0.18, 1, 0.18]} />
          <meshLambertMaterial color="#6f7780" />
        </mesh>
        <mesh position={[0, 0.95, 0.15]}>
          <boxGeometry args={[0.12, 0.1, 0.3]} />
          <meshLambertMaterial color="#9aa3ad" />
        </mesh>
        <mesh position={[0, 0.06, 0.25]}>
          <cylinderGeometry args={[0.28, 0.24, 0.12, 10]} />
          <meshLambertMaterial color="#6b4426" />
        </mesh>
      </group>
    </group>
  );
}

/** Day 5: the travelling peddler's little stall outside your gate. */
function Peddler() {
  const here = useProgress((s) => s.peddler);
  const labels = useGame((s) => s.started && !s.cutscene);
  if (!here) return null;
  const [x, z] = PEDDLER_SPOT;
  return (
    <group position={[x, 0, z]}>
      <mesh geometry={stall(0x7a4a8c)} material={voxelMaterial} rotation-y={Math.PI} castShadow receiveShadow />
      <AnimatedModel name="merchant" clip={null} position={[0, 0, -1.4]} rotation-y={Math.PI} />
      {labels && <Label text="Travelling Peddler" sub="today only" style="sign" height={0.5} position={[0, 3.2, 0]} />}
    </group>
  );
}

/** Paint uniforms shared by the player's farmhouse materials (linear colours). */
const paint = { uWall: { value: new THREE.Color("#ffffff") }, uRoof: { value: new THREE.Color("#c0392b") }, uRoofOn: { value: 0 } };

/**
 * Your farmhouse, in the paint you bought: light wall texels are tinted, the red
 * roof texels take the new roof colour (shading kept), everything else is untouched.
 * Always this material, so a new coat of paint never recompiles a shader.
 */
function PaintedHouse(props: { position: [number, number, number]; scale: [number, number, number] }) {
  const parts = useBaked("farmhouse");
  const coat = useLife((s) => s.paint);
  const painted = useMemo(
    () =>
      parts.map((p) => {
        const m = p.material.clone();
        m.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, paint);
          shader.fragmentShader = shader.fragmentShader
            .replace("void main() {", "uniform vec3 uWall;\nuniform vec3 uRoof;\nuniform float uRoofOn;\nvoid main() {")
            .replace(
              "#include <map_fragment>",
              `#include <map_fragment>
              {
                vec3 c = diffuseColor.rgb;
                float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
                if (uRoofOn > 0.5 && c.r > c.g * 1.6 && c.r > c.b * 1.6 && mx - mn > 0.08) diffuseColor.rgb = uRoof * clamp(c.r / 0.32, 0.45, 1.5);
                else if (mn > 0.38) diffuseColor.rgb *= uWall;
              }`,
            );
        };
        m.customProgramCacheKey = () => "painted-house";
        return { geometry: p.geometry, material: m };
      }),
    [parts],
  );
  useEffect(() => {
    const p = PAINTS.find((x) => x.id === coat) ?? PAINTS[0];
    paint.uWall.value.set(p.wall);
    paint.uRoofOn.value = p.roof ? 1 : 0;
    if (p.roof) paint.uRoof.value.set(p.roof);
  }, [coat]);
  return (
    <group {...props}>
      {painted.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={p.material} castShadow receiveShadow />
      ))}
    </group>
  );
}

/** Your husband or wife, pottering about the yard once you're married. */
function Spouse({ area }: { area: [number, number, number, number] }) {
  const id = useLife((s) => s.spouse);
  const cutscene = useGame((s) => s.cutscene);
  const who = SUITORS.find((x) => x.id === id);
  if (!who || cutscene === "wedding") return null;
  return <Wanderer name={who.model} area={area} speed={0.8} seed={77} pause={[3, 8]} />;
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
          {/* parked right in front of the barn doors (gone while you're out ploughing) */}
          <HomeTractor position={[cx + 6.6, 0, cz - 2.7]} />
          {[0, 1, 2].map((i) => <Wanderer key={i} name="hen" area={pen} speed={0.7} seed={seed + i} />)}
          <Wanderer name="sheepdog" area={pen} speed={1.6} seed={seed + 9} pause={[3, 8]} />
          <Spouse area={[HOME_DOOR[0] - 1.6, HOME_DOOR[1] + 1.4, HOME_DOOR[0] + 0.8, HOME_DOOR[1] + 2.8]} />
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
