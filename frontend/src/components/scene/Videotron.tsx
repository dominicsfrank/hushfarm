"use client";
/**
 * The village's "videotron": a screen set into a traditional wooden notice
 * board, in Hushfarm's own colours (honey letters on dark wood, like the logo). Cycles the title, a Powered-by slide,
 * the valley's encrypted state (real counts, nothing secret: sprouts are public, traps stay "???") and the Harvest
 * Festival countdown.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DAYS_PER_SEASON, useGame } from "@/game/store";
import { onchain, useChain } from "@/web3/chain";
import { PAL } from "@/three/models";
import { glowMaterial, voxelMaterial } from "@/three/shared";
import { hash3, VoxelGrid } from "@/three/voxel";

const W = 640, H = 360;
const BOARD = "#2a170b";
const HONEY = "#ffc93d";
const CREAM = "#fbefd6";
const SLIDE_SECONDS = 4.5;

/**
 * A traditional village notice board around the screen: stone footings, two
 * stout timber posts, a carved wooden frame, a little shingled roof with a
 * lantern under each eave, and flower boxes at the feet. Voxel size 0.1;
 * the screen fills x -31..30, y 33..66.
 */
function frame() {
  const g = new VoxelGrid();
  const glow = new VoxelGrid();
  const grain = (x: number, y: number, z: number) => (hash3(x, y, z, 3) > 0.55 ? PAL.woodDark : hash3(x, y, z, 7) > 0.5 ? PAL.wood : 0x7a4f26);
  const stone = (x: number, y: number, z: number) => (hash3(x, y, z, 5) > 0.5 ? PAL.stone : PAL.stoneDark);
  for (const x0 of [-37, 32]) {
    g.box(x0 - 2, 0, -4, x0 + 6, 5, 3, stone); // footing
    g.box(x0, 6, -2, x0 + 4, 74, 2, (x, y, z) => (y % 14 === 0 ? PAL.woodDark : grain(x, y, z))); // post
    g.box(x0 - 1, 60, -3, x0 + 5, 61, 3, PAL.woodDark); // collar
  }
  // carved frame: thick outer border, light inner bead, little corner bosses
  g.box(-33, 30, -2, 33, 32, 1, grain);
  g.box(-33, 67, -2, 33, 69, 1, grain);
  g.box(-33, 30, -2, -32, 69, 1, grain);
  g.box(32, 30, -2, 33, 69, 1, grain);
  g.box(-31, 32, 0, 31, 32, 1, PAL.woodLight);
  g.box(-31, 66, 0, 31, 66, 1, PAL.woodLight);
  g.box(-31, 32, 0, -31, 66, 1, PAL.woodLight);
  g.box(31, 32, 0, 31, 66, 1, PAL.woodLight);
  for (const [x, y] of [[-33, 30], [32, 30], [-33, 68], [32, 68]]) g.box(x, y, 2, x + 1, y + 1, 2, PAL.gold);
  g.box(-31, 33, -2, 31, 65, -2, (x, y) => (y % 4 === 0 ? PAL.woodDark : PAL.wood)); // plank back
  // name plate under the screen
  g.box(-12, 24, -1, 12, 29, 1, (x, y) => (y === 24 || y === 29 || Math.abs(x) === 12 ? PAL.woodDark : PAL.woodLight));
  g.box(-10, 26, 2, 10, 27, 2, PAL.gold);
  // shingled roof: a shallow gable along x, overhanging front and back
  for (let k = 0; k <= 7; k++) {
    const y = 75 + k, zf = 7 - k, zb = -8 + k;
    for (let x = -42; x <= 42; x++) {
      const c = (x + k) % 4 === 0 ? 0x7a2e22 : (x + k) % 4 === 2 ? 0x9c3b2e : 0x8c3528;
      g.set(x, y, zf, c);
      g.set(x, y, zb, c);
      if (zf - zb <= 2) for (let z = zb; z <= zf; z++) g.set(x, y, z, 0x5a2018);
    }
  }
  g.box(-42, 74, -8, 42, 74, 7, PAL.woodDark); // eaves beam
  g.box(-43, 82, -1, 43, 83, 0, PAL.woodDark); // ridge
  // a lantern hanging under each end of the eaves
  for (const x0 of [-40, 39]) {
    g.box(x0, 70, 5, x0 + 1, 73, 6, 0x3a3a3a);
    g.box(x0 - 1, 66, 4, x0 + 2, 66, 7, 0x3a3a3a);
    g.box(x0 - 1, 69, 4, x0 + 2, 69, 7, 0x3a3a3a);
    glow.box(x0 - 1, 67, 4, x0 + 2, 68, 7, PAL.glass);
  }
  // flower boxes at the feet
  const flowers = [0xff5d8f, 0xffd166, 0xffffff, 0xc77dff, 0xff8c42];
  for (const x0 of [-46, 39]) {
    g.box(x0, 0, 3, x0 + 8, 4, 8, (x, y, z) => (y === 4 && x > x0 && x < x0 + 8 && z > 3 && z < 8 ? PAL.soil : PAL.wood));
    for (let x = x0 + 1; x < x0 + 8; x++)
      for (let z = 4; z < 8; z++) {
        const h = hash3(x, 9, z);
        g.set(x, 5, z, PAL.leaf[Math.floor(h * 4)]);
        if (h > 0.5) g.set(x, 6, z, flowers[Math.floor(hash3(z, x, 2) * flowers.length)]);
      }
  }
  return { main: g.toGeometry({ size: 0.1, anchor: "none" }), glow: glow.toGeometry({ size: 0.1, anchor: "none", jitter: 0 }) };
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
  const slide = useRef(0);

  const draw = (t: number) => {
    const ctx = canvas.getContext("2d")!;
    const font = getComputedStyle(document.body).getPropertyValue("--font-display") || "sans-serif";
    const body = getComputedStyle(document.body).getPropertyValue("--font-body") || "sans-serif";
    const s = useGame.getState();
    const center = (txt: string, y: number, size: number, color: string, family = font) => {
      ctx.font = `${size}px ${family}`;
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(txt, W / 2, y);
    };
    const which = slide.current % 4;
    ctx.fillStyle = BOARD;
    ctx.fillRect(0, 0, W, H);
    if (which === 0) {
      center("HUSHFARM", 170, 92, HONEY);
      center("A valley of secrets", 232, 30, CREAM, body);
    } else if (which === 1) {
      center("POWERED BY", 110, 30, CREAM);
      center("ZAMA FHEVM", 180, 64, HONEY);
      center("Fully Homomorphic Encryption", 240, 30, CREAM);
      center("Every crop, trap and raid is an encrypted euint8", 296, 22, CREAM, body);
    } else if (which === 2) {
      // real counts only: how many sprouts the valley shows (public, like any field), your raids, your onchain moves
      const sprouts = s.plots.filter((p) => p.crop).length + Object.values(s.neighbourSprouts).flat().filter(Boolean).length;
      const raids = s.whispers.filter((w) => w.kind === "raid").length;
      ctx.font = `32px ${font}`;
      ctx.fillStyle = HONEY;
      ctx.textAlign = "left";
      ctx.fillText("THE VALLEY, ENCRYPTED", 60, 74);
      ctx.fillRect(60, 100, W - 120, 4);
      const row = (label: string, value: string, y: number) => {
        ctx.font = `30px ${font}`;
        ctx.fillStyle = CREAM;
        ctx.textAlign = "left";
        ctx.fillText(label, 60, y);
        ctx.fillStyle = HONEY;
        ctx.textAlign = "right";
        ctx.fillText(value, W - 60, y);
      };
      row("Sprouts in sight", String(sprouts), 160);
      row("What grows there", "???", 210);
      row("Your raids", String(raids), 260);
      row("Your onchain moves", onchain() ? String(useChain.getState().txs.length) : "practice", 310);
    } else {
      center("HARVEST FESTIVAL", 130, 52, HONEY);
      center(`Season ${s.season} · Day ${s.day} / ${DAYS_PER_SEASON}`, 200, 32, CREAM);
      center("Grand reveal: who stole from whom?", 262, 24, CREAM, body);
    }
    // LED dot-matrix + a slow scanline
    ctx.fillStyle = "rgba(0,0,0,0.22)";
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
      <mesh geometry={frameGeo.main} material={voxelMaterial} position={[0, 0, -0.1]} castShadow receiveShadow />
      <mesh geometry={frameGeo.glow} material={glowMaterial} position={[0, 0, -0.1]} />
      <mesh position={[0, 4.95, 0.12]}>
        <planeGeometry args={[6.1, 3.3]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}
