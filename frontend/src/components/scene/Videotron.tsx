"use client";
/**
 * Town-square LED billboard ("videotron"). Cycles through the official Zama
 * brand-kit logo, a Powered-by slide, live encrypted-state stats and the
 * Harvest Festival countdown, rendered to a canvas with an LED dot grid.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DAYS_PER_SEASON, useGame } from "@/game/store";
import { PAL } from "@/three/models";
import { runtime, voxelMaterial } from "@/three/shared";
import { VoxelGrid } from "@/three/voxel";

const W = 640, H = 360;
const ZAMA_YELLOW = "#FFD207";
const ZAMA_YELLOW_HEX = 0xffd207;
const SLIDE_SECONDS = 4.5;
const LOGOS = { z: "/brand/zama/zama-z-black.svg", word: "/brand/zama/zama-logo.svg", white: "/brand/zama/zama-logo-white.svg" };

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
  const light = useRef<THREE.PointLight>(null);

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
    if (which === 0) {
      // official logo lock-up on Zama yellow
      ctx.fillStyle = ZAMA_YELLOW;
      ctx.fillRect(0, 0, W, H);
      if (ready(img.z)) ctx.drawImage(img.z, 70, 95, 150, 150);
      if (ready(img.word)) ctx.drawImage(img.word, 250, 140, 320, 63);
      center("Fully Homomorphic Encryption", 310, 30, "#111", font);
    } else if (which === 1) {
      ctx.fillStyle = "#0e0e10";
      ctx.fillRect(0, 0, W, H);
      center("POWERED BY", 92, 34, ZAMA_YELLOW);
      if (ready(img.white)) ctx.drawImage(img.white, W / 2 - 190, 120, 380, 72);
      center("FHEVM on Sepolia", 250, 40, "#fff");
      center("Every crop, trap & raid is an encrypted euint8", 305, 24, "#bbb", body);
    } else if (which === 2) {
      ctx.fillStyle = "#0b1020";
      ctx.fillRect(0, 0, W, H);
      const planted = s.plots.filter((p) => p.crop || p.defense).length + Object.values(s.neighbourSprouts).flat().filter(Boolean).length;
      const raids = s.whispers.filter((w) => w.kind === "raid").length;
      center("● LIVE  ENCRYPTED STATE", 70, 34, ZAMA_YELLOW);
      const row = (label: string, value: string, y: number, color = "#fff") => {
        ctx.font = `30px ${font}`;
        ctx.textAlign = "left";
        ctx.fillStyle = "#9fb3ff";
        ctx.fillText(label, 70, y);
        ctx.textAlign = "right";
        ctx.fillStyle = color;
        ctx.fillText(value, W - 70, y);
      };
      row("Encrypted plots", String(planted), 145);
      row("Hidden traps", "???", 200, ZAMA_YELLOW);
      row("Raid messages", String(raids), 255);
      row("Plaintext leaks", "0", 310, "#5fd16a");
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#ff9a3c");
      g.addColorStop(1, "#b5451b");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      center("HARVEST FESTIVAL", 120, 58, "#fff4d6");
      center(`Season ${s.season} · Day ${s.day} / ${DAYS_PER_SEASON}`, 190, 38, ZAMA_YELLOW);
      center("Grand reveal: who stole from whom?", 260, 28, "#fff4d6", body);
      center("🎃  🌾  🔒  🌾  🎃", 320, 30, "#fff");
    }
    // LED dot-matrix + a slow scanline
    ctx.fillStyle = "rgba(0,0,0,0.28)";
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
    if (light.current) light.current.intensity = 2 + runtime.night * 10;
  });

  return (
    <group position={position} rotation-y={rotationY}>
      <mesh geometry={frameGeo} material={voxelMaterial} position={[0, 0, -0.1]} castShadow receiveShadow />
      <mesh position={[0, 4.95, 0.12]}>
        <planeGeometry args={[6.1, 3.3]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <pointLight ref={light} position={[0, 4.6, 1.6]} color="#ffe58a" distance={14} decay={1.6} />
    </group>
  );
}
