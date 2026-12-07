"use client";
/**
 * One crop bed of a 4x4 board.
 *
 * Owner view: the real crop + defense are drawn (only this client knows them;
 * onchain they are euint8 ciphertexts). Neighbour view: every planted bed is
 * the same generic sprout with a glowing FHE padlock — nothing leaks.
 */
import { memo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useProgress } from "@/game/progress";
import { Crop, CROPS, Defense, isRipe, useGame } from "@/game/store";
import { type FarmId, parcelOf, PLOT_SIZE, plotLabel, plotPosition } from "@/game/world";
import { carrotPatch, decoySign, goldenPlant, padlock, soilBed, sprouts, wildBed } from "@/three/models";
import { goldMaterial, voxelMaterial } from "@/three/shared";
import { RIVAL_FARM, useChain } from "@/web3/chain";
import { Baked } from "./Assets3D";
import { Label } from "./Label";

const CROP_NAME = ["Empty", "Carrot", "Pumpkin", "Golden Seed"];
const DEFENSE_NAME = ["", "Scarecrow", "Guard Dog", "Decoy"];

export const Plot = memo(function Plot({ farm, index }: { farm: FarmId; index: number }) {
  const [x, z] = plotPosition(farm, index);
  const own = farm === "player";
  const parcel = own ? parcelOf(index) : null;
  // a parcel you haven't bought yet is just wild ground behind its fence
  const owned = useProgress((s) => !parcel || s.parcels.includes(parcel.id));
  const plot = useGame((s) => (own ? s.plots[index] : null));
  const wild = !!plot?.wild || !owned;
  // versus: the farm a rival borrows shows the beds they really planted (public), never what grows there
  const rivalSprout = useChain((s) => (farm === RIVAL_FARM && s.rival ? s.rival.planted[index] > 0 : null));
  const sprouted = useGame((s) => (own ? false : (rivalSprout ?? s.neighbourSprouts[farm][index])));
  const hovered = useGame((s) => s.hovered?.farm === farm && s.hovered.index === index);
  const targeted = useGame((s) => s.raidTarget?.farm === farm && s.raidTarget.index === index);
  const digging = useGame((s) => targeted && s.raidWaiting);
  const tool = useGame((s) => s.tool);
  const phase = useGame((s) => s.phase);

  const crop = plot?.crop ?? Crop.Empty;
  const defense = plot?.defense ?? Defense.None;
  const pending = plot?.pending ?? false;
  const encrypted = own ? crop !== Crop.Empty || defense !== Defense.None : sprouted;
  const ripe = !!plot && isRipe(plot);
  const days = crop === Crop.Empty ? 1 : CROPS[crop].days;
  /** 0..1 growth, drives the sprout size until the crop is ripe. */
  const growth = plot ? Math.min(1, plot.stage / days) : 0;
  const golden = own && crop === Crop.Golden && ripe;

  const actionable =
    (own && owned && (wild ? tool === "farm" : tool === "farm" || tool === "trap") && phase !== "NIGHT") ||
    (!own && tool === "steal" && phase === "NIGHT");

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    useGame.getState().setHovered({ farm, index });
    document.body.style.cursor = actionable ? "pointer" : "help";
  };
  const onOut = () => {
    const h = useGame.getState().hovered;
    if (h?.farm === farm && h.index === index) useGame.getState().setHovered(null);
    document.body.style.cursor = "";
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6 || useGame.getState().cameraMode !== "iso") return; // tps/fps interact via crosshair
    e.stopPropagation();
    useGame.getState().clickPlot(farm, index, [x, z]);
  };

  const half = PLOT_SIZE / 2;
  const frameColor = targeted ? "#ff5a4f" : golden ? "#ffd54a" : actionable ? "#fff4c2" : "#d9c79a";

  let label: string | null = null;
  if (pending) label = own && defense !== Defense.None && tool === "trap" ? "ENCRYPTING DEFENSE…" : "ENCRYPTING…";
  else if (digging) label = "DIGGING… WHAT'S HIDDEN HERE?";
  else if (hovered) {
    if (own && wild) label = `${plotLabel(index)} · wild ground · click to clear with the hoe`;
    else if (own) {
      const trap = defense ? ` + ${DEFENSE_NAME[defense]}` : "";
      if (crop === Crop.Empty) label = `${plotLabel(index)} · empty${trap} · click to plant`;
      else label = `${CROP_NAME[crop]}${trap} · ${ripe ? "ready! click to harvest" : `day ${plot!.stage}/${days} · ${plot!.watered ? "watered" : "needs water"}`}`;
    } else label = sprouted ? `${plotLabel(index)} · ??? ENCRYPTED` : `${plotLabel(index)} · LOOKS EMPTY`;
  } else if (golden) label = "GOLDEN CROP (HIDDEN)";

  if (!owned) {
    // not yours yet: no handlers, nothing to hover
    return <mesh geometry={wildBed(index % 5)} material={voxelMaterial} position={[x, 0, z]} receiveShadow />;
  }

  return (
    <group position={[x, 0, z]}>
      <mesh
        geometry={wild ? wildBed(index % 5) : soilBed()}
        material={voxelMaterial}
        receiveShadow
        castShadow
        userData={{ plot: { farm, index, x, z } }}
        onPointerOver={onOver}
        onPointerOut={onOut}
        onClick={onClick}
      />
      {own && plot!.watered && (
        // wet, darker soil once watered today
        <mesh position={[0, 0.215, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[PLOT_SIZE * 0.82, PLOT_SIZE * 0.82]} />
          <meshLambertMaterial color="#2a1a0e" transparent opacity={0.55} depthWrite={false} />
        </mesh>
      )}
      <group position={[-half, 0.2, -half]}>
        {own && crop !== Crop.Empty && !ripe && (
          // growing: sprouts get taller every night they were watered
          <group position={[half, 0, half]} scale={[0.6 + growth * 0.4, 0.35 + growth * 0.75, 0.6 + growth * 0.4]}>
            <mesh geometry={sprouts()} material={voxelMaterial} position={[-half, 0, -half]} castShadow />
          </group>
        )}
        {own && ripe && crop === Crop.Carrot && <mesh geometry={carrotPatch()} material={voxelMaterial} castShadow />}
        {golden && <mesh geometry={goldenPlant()} material={goldMaterial} castShadow />}
        {!own && sprouted && <mesh geometry={sprouts()} material={voxelMaterial} />}
      </group>
      {own && ripe && crop === Crop.Pumpkin && (
        <group position={[0, 0.2, 0]}>
          <Baked name="pumpkin_round" position={[-0.4, 0, -0.35]} scale={1.7} rotation-y={0.4} />
          <Baked name="pumpkin_tall" position={[0.42, 0, 0.1]} scale={1.6} rotation-y={1.2} />
          <Baked name="pumpkin_white" position={[-0.3, 0, 0.45]} scale={1.3} />
        </group>
      )}
      {own && defense !== Defense.None && <DefenseMarker defense={defense} />}
      {(hovered || golden || targeted) && <Frame half={half} color={frameColor} glow={golden || targeted} />}
      {encrypted && <Lock pending={pending} small={!own} />}
      {label && (
        <Label text={label} style={golden && !hovered ? "gold" : "plot"} height={0.42} overlay position={[0, golden ? 2.6 : 2.2, 0]} />
      )}
    </group>
  );
});

function DefenseMarker({ defense }: { defense: Defense }) {
  if (defense === Defense.GuardDog) return <Baked name="sheepdog" position={[0.5, 0.2, 0.45]} rotation-y={Math.PI / 5} scale={0.75} />;
  if (defense === Defense.Scarecrow) return <Baked name="scarecrow_harvest" position={[0.45, 0.2, 0.45]} rotation-y={Math.PI / 4} scale={0.62} />;
  const geo = decoySign();
  const s = 0.7;
  return (
    <mesh geometry={geo} material={voxelMaterial} position={[0.55, 0.15, 0.55]} rotation-y={Math.PI / 5} scale={s} castShadow />
  );
}

function Frame({ half, color, glow }: { half: number; color: string; glow: boolean }) {
  const t = 0.08;
  const y = 0.26;
  const bars: [number, number, number, number][] = [
    [0, -half, half * 2 + t, t], [0, half, half * 2 + t, t], [-half, 0, t, half * 2 + t], [half, 0, t, half * 2 + t],
  ];
  return (
    <group>
      {bars.map(([bx, bz, w, d], i) => (
        <mesh key={i} position={[bx, y, bz]}>
          <boxGeometry args={[w, 0.06, d]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent opacity={glow ? 1 : 0.85} />
        </mesh>
      ))}
    </group>
  );
}

function Lock({ pending, small }: { pending: boolean; small: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const seed = useRef(Math.random() * 10);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime + seed.current;
    ref.current.position.y = (small ? 1.25 : 1.55) + Math.sin(t * 2) * 0.08;
    ref.current.rotation.y = pending ? t * 8 : Math.sin(t * 0.8) * 0.5;
  });
  return <mesh ref={ref} geometry={padlock()} material={goldMaterial} scale={small ? 0.8 : 1} />;
}
