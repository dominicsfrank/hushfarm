"use client";
/**
 * Text painted onto a plane (canvas texture). Much cheaper than a drei <Html>
 * sign, which re-lays out a DOM node every frame; used for shop and gate signs.
 */
import { useMemo } from "react";
import * as THREE from "three";
import type { ThreeElements } from "@react-three/fiber";

export function TextSign({ text, height = 0.5, color = "#fff4d6", board = "#5a3a20", edge = "#2a170b", ...props }: {
  text: string;
  /** World height of the sign; the width follows the text. */
  height?: number;
  color?: string;
  /** Board colour, or null for bare letters. */
  board?: string | null;
  edge?: string;
} & ThreeElements["group"]) {
  const { texture, aspect } = useMemo(() => {
    const H = 64;
    const font = getComputedStyle(document.body).getPropertyValue("--font-display") || "sans-serif";
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    ctx.font = `40px ${font}`;
    const W = Math.ceil(ctx.measureText(text).width) + 36;
    c.width = W;
    c.height = H;
    if (board) {
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = board;
      ctx.fillRect(4, 4, W - 8, H - 8);
    }
    ctx.font = `40px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#2a160a";
    ctx.fillText(text, W / 2, H / 2 + 4); // drop shadow
    ctx.fillStyle = color;
    ctx.fillText(text, W / 2, H / 2 + 1);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { texture: t, aspect: W / H };
  }, [text, color, board, edge]);
  return (
    <group {...props}>
      <mesh>
        <planeGeometry args={[height * aspect, height]} />
        <meshBasicMaterial map={texture} transparent={!board} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
