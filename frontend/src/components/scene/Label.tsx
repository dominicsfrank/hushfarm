"use client";
/**
 * In-world text without DOM: canvas textures on a camera-facing sprite
 * (<Label/>) or on a flat board (<TextPanel/>). Replaces drei <Html>, which
 * mounts a React root per label (slow, and noisy under StrictMode).
 */
import { useMemo } from "react";
import * as THREE from "three";
import type { ThreeElements } from "@react-three/fiber";

export type LabelStyle = "sign" | "home" | "tag" | "plot" | "gold";

const STYLES: Record<LabelStyle, { fg: string; bg: string | null; edge: string; size: number }> = {
  sign: { fg: "#fbefd6", bg: "#5a3a20", edge: "#2a170b", size: 40 },
  home: { fg: "#fbefd6", bg: "#5a3a20", edge: "#d9a441", size: 40 },
  tag: { fg: "#ffffff", bg: null, edge: "#000000", size: 34 },
  plot: { fg: "#fbefd6", bg: "#23140b", edge: "#d9a441", size: 30 },
  gold: { fg: "#23140b", bg: "#f6cf6a", edge: "#fff4c8", size: 30 },
};

const font = () => (typeof document === "undefined" ? "sans-serif" : getComputedStyle(document.body).getPropertyValue("--font-display") || "sans-serif");

const cache = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();

/** One canvas per distinct (style, text, sub): labels that come and go reuse their texture. */
function labelTexture(style: LabelStyle, text: string, sub?: string) {
  const key = `${style}|${text}|${sub ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const st = STYLES[style];
  const pad = 18, subSize = Math.round(st.size * 0.62);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `${st.size}px ${font()}`;
  const tw = ctx.measureText(text).width;
  ctx.font = `${subSize}px ${font()}`;
  const sw = sub ? ctx.measureText(sub).width : 0;
  const W = Math.ceil(Math.max(tw, sw) + pad * 2), H = Math.ceil(st.size * 1.45 + (sub ? subSize * 1.25 : 0));
  c.width = W;
  c.height = H;
  if (st.bg) {
    ctx.fillStyle = st.edge;
    ctx.beginPath();
    ctx.roundRect(0, 0, W, H, 10);
    ctx.fill();
    ctx.fillStyle = st.bg;
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, 7);
    ctx.fill();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const line = (t: string, size: number, y: number, color: string) => {
    ctx.font = `${size}px ${font()}`;
    if (!st.bg) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = st.edge;
      ctx.strokeText(t, W / 2, y);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillText(t, W / 2, y + 3);
    }
    ctx.fillStyle = color;
    ctx.fillText(t, W / 2, y);
  };
  line(text, st.size, st.size * 0.75 + 2, st.fg);
  if (sub) line(sub, subSize, st.size * 1.45 + subSize * 0.45, style === "gold" ? st.fg : "#f6cf6a");
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const out = { texture, aspect: W / H };
  cache.set(key, out);
  return out;
}

/** Camera-facing text label. `overlay` draws it on top of the scene, like a HUD tag. */
export function Label({ text, sub, style = "sign", height = 0.5, overlay = false, ...props }: {
  text: string;
  sub?: string;
  style?: LabelStyle;
  height?: number;
  overlay?: boolean;
} & ThreeElements["group"]) {
  const { texture, aspect } = useMemo(() => labelTexture(style, text, sub), [style, text, sub]);
  return (
    <group {...props}>
      <sprite scale={[height * aspect, height, 1]} renderOrder={overlay ? 10 : 0}>
        <spriteMaterial map={texture} transparent depthTest={!overlay} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

/** Several lines of text painted on a flat board (e.g. the market price board). */
export function TextPanel({ lines, width, height, ...props }: { lines: { text: string; size: number; color: string }[]; width: number; height: number } & ThreeElements["group"]) {
  const texture = useMemo(() => {
    const W = 512, H = Math.round((512 * height) / width);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const total = lines.reduce((s, l) => s + l.size * 1.35, 0);
    let y = (H - total) / 2;
    for (const l of lines) {
      y += l.size * 0.675;
      ctx.font = `${l.size}px ${font()}`;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillText(l.text, W / 2, y + 3);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, W / 2, y);
      y += l.size * 0.675;
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [lines, width, height]);
  return (
    <group {...props}>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}
