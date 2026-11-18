"use client";
/**
 * Town-square LED billboard ("videotron") in the familiar Zama look (black on
 * brand yellow #FFD207). Cycles the official brand-kit wordmark, a Powered-by
 * slide, live encrypted-state stats and the Harvest Festival countdown.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DAYS_PER_SEASON, useGame } from "@/game/store";
import { PAL } from "@/three/models";
import { voxelMaterial } from "@/three/shared";
import { VoxelGrid } from "@/three/voxel";

const W = 640, H = 360;
const ZAMA_YELLOW = "#FFD207";
const ZAMA_YELLOW_HEX = 0xffd207;
const INK = "#000";
const SLIDE_SECONDS = 4.5;
const LOGOS = { z: "/brand/zama/zama-z-black.svg", word: "/brand/zama/zama-logo.svg" };

function frame() {
  const g = new VoxelGrid();
  const metal = 0x2f3238, dark = 0x1d1f23;
  for (const x0 of [-34, 30]) g.box(x0, 0, -2, x0 + 3, 70, 1, (x, y) => (y % 10 === 0 ? dark : metal));
  g.box(-33, 30, -2, 32, 33, 1, metal); // bottom rail
  g.box(-33, 66, -2, 32, 69, 1, metal); // top rail
  g.box(-33, 30, -2, -31, 69, 1, metal);
  g.box(30, 30, -2, 32, 69, 1, metal);
  g.box(-31, 33, -2, 30, 65, -2, dark); // back panel
  for (let x = -30; x <= 29; x += 6) g.box(x, 70, -1, x + 1, 71, 0, ZAMA_YELLOW_HEX); // marquee bulbs
  g.box(-6, 0, -3, 5, 2, 2, PAL.stone); // plinth
  return g.toGeometry({ size: 0.1, anchor: "none" });
}

export function Videotron({ position, rotationY }: { position: [number, number, number]; rotationY: number }) {
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return c;
  }, []);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearFilter;
    return t;
  }, [canvas]);
  const frameGeo = useMemo(frame, []);
  const images = useRef<Record<string, HTMLImageElement>>({});
  const slide = useRef(0);

  useEffect(() => {
    for (const [k, src] of Object.entries(LOGOS)) {
      const img = new Image();
      img.src = src;
      images.current[k] = img;
    }
  }, []);

  const draw = (t: number) => {
    const ctx = canvas.getContext("2d")!;
    const font = getComputedStyle(document.body).getPropertyValue("--font-display") || "sans-serif";
    const body = getComputedStyle(document.body).getPropertyValue("--font-body") || "sans-serif";
    const s = useGame.getState();
    const img = images.current;
    const ready = (i?: HTMLImageElement) => i && i.complete && i.naturalWidth > 0;
    const center = (txt: string, y: number, size: number, color: string, family = font) => {
      ctx.font = `${size}px ${family}`;
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(txt, W / 2, y);
    };
    const which = slide.current % 4;
    // every slide uses the Zama look: brand yellow, black type, black logo
    ctx.fillStyle = ZAMA_YELLOW;
    ctx.fillRect(0, 0, W, H);
    if (which === 0) {
      // the classic lock-up: big black wordmark centred on yellow
      if (ready(img.word)) ctx.drawImage(img.word, W / 2 - 250, H / 2 - 49, 500, 98);
    } else if (which === 1) {
      center("POWERED BY", 92, 30, INK);
      if (ready(img.word)) ctx.drawImage(img.word, W / 2 - 180, 122, 360, 71);
      center("Fully Homomorphic Encryption", 255, 34, INK);
      center("Every crop, trap & raid is an encrypted euint8", 305, 22, INK, body);
    } else if (which === 2) {
      const planted = s.plots.filter((p) => p.crop || p.defense).length + Object.values(s.neighbourSprouts).flat().filter(Boolean).length;
      const raids = s.whispers.filter((w) => w.kind === "raid").length;
      if (ready(img.z)) ctx.drawImage(img.z, 60, 38, 46, 46);
      ctx.font = `32px ${font}`;
      ctx.fillStyle = INK;
      ctx.textAlign = "left";
      ctx.fillText("LIVE ENCRYPTED STATE", 122, 74);
      ctx.fillRect(60, 100, W - 120, 4);
      const row = (label: string, value: string, y: number) => {
        ctx.font = `30px ${font}`;
        ctx.textAlign = "left";
        ctx.fillText(label, 60, y);
        ctx.textAlign = "right";
        ctx.fillText(value, W - 60, y);
      };
      row("Encrypted plots", String(planted), 160);
      row("Hidden traps", "???", 210);
      row("Raid messages", String(raids), 260);
      row("Plaintext leaks", "0", 310);
    } else {
      center("HUSHFARM", 118, 64, INK);
      center("HARVEST FESTIVAL", 172, 38, INK);
      center(`Season ${s.season} · Day ${s.day} / ${DAYS_PER_SEASON}`, 230, 30, INK);
      center("Grand reveal: who stole from whom?", 290, 24, INK, body);
    }
    // LED dot-matrix + a slow scanline
    ctx.fillStyle = "rgba(0,0,0,0.12)"; // light on yellow so the brand colour stays true
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
    for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1, H);
    const scan = ((t * 60) % (H + 40)) - 20;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, scan, W, 18);
    texture.needsUpdate = true;
  };

  const last = useRef(-1);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    slide.current = Math.floor(t / SLIDE_SECONDS);
    if (t - last.current > 1 / 12) {
      last.current = t;
      draw(t);
    }
  });

  return (
    <group position={position} rotation-y={rotationY}>
      <mesh geometry={frameGeo} material={voxelMaterial} position={[0, 0, -0.1]} castShadow receiveShadow />
      <mesh position={[0, 4.95, 0.12]}>
        <planeGeometry args={[6.1, 3.3]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}
