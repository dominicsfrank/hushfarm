/**
 * Pixel-art icons drawn as crisp SVG rects from tiny string maps.
 * '.' is transparent; every other character is looked up in the palette.
 */
import { LOOKS, type Look } from "@/three/models";

type Sprite = { rows: string[]; palette: Record<string, string> };

export function PixelIcon({ sprite, size = 40, className }: { sprite: Sprite; size?: number; className?: string }) {
  const h = sprite.rows.length;
  const w = Math.max(...sprite.rows.map((r) => r.length));
  const rects: React.ReactNode[] = [];
  sprite.rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const fill = sprite.palette[ch];
      if (fill) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={fill} />);
    }),
  );
  return (
    <svg className={className} width={size} height={(size * h) / w} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" aria-hidden>
      {rects}
    </svg>
  );
}

export const ICONS = {
  seedBag: {
    rows: [
      "....kkkk....", "...kddddk...", "....kddk....", "...kbbbbk...", "..kbbbbbbk..", ".kbbbgbbbbk.",
      ".kbbgGgbbbk.", ".kbbbgbbbbk.", ".kbbbGbbbbk.", ".kbbbbbbbbk.", "..kbbbbbbk..", "...kkkkkk...",
    ],
    palette: { k: "#3b2414", b: "#e2bf7d", d: "#b9853f", g: "#6cc04f", G: "#2e7d32" },
  },
  scarecrow: {
    rows: [
      "....hhhh....", "...hhhhhh...", ".hhhhhhhhhh.", "...ssssss...", "...skssks...", "...ssmmss...",
      ".rrrrrrrrrr.", "yrrRrrRrrrry", "...rRrrRr...", "...rrrrrr...", ".....pp.....", ".....pp.....",
    ],
    palette: { h: "#c9a25a", s: "#ecd6a8", k: "#2b1d14", m: "#7a4b2a", r: "#c0392b", R: "#8e2a20", y: "#e8c35a", p: "#6b4423" },
  },
  thief: {
    rows: [
      "...bbbbbb...", "..bbbbbbbb..", "..bBbbbbBb..", "..ssssssss..", "..kkkkkkkk..", "..kwkkkkwk..",
      "..ssssssss..", "..sssmmsss..", "...ssssss...", "..dddddddd..", ".dddDddDddd.", ".dddddddddd.",
    ],
    palette: { b: "#2b2b33", B: "#44444f", s: "#f1c29b", k: "#111114", w: "#ffffff", m: "#b5651d", d: "#3a3a46", D: "#55556a" },
  },
  lock: {
    rows: [
      "...gggg...", "..g....g..", "..g....g..", "..g....g..", ".GGGGGGGG.", ".GYYYYYYG.",
      ".GYYkkYYG.", ".GYYkkYYG.", ".GYYYkYYG.", ".GYYYYYYG.", ".GGGGGGGG.",
    ],
    palette: { g: "#fff3c4", G: "#9a6b12", Y: "#ffc928", k: "#5d3a00" },
  },
  carrot: {
    rows: ["...g.g.g..", "....ggg...", ".....g....", "....ooo...", "....ooO...", "....oOo...", ".....oo...", ".....o...."],
    palette: { g: "#5fb246", o: "#f07f1d", O: "#c45e0f" },
  },
  pumpkin: {
    rows: ["....gg....", "..oOoOoO..", ".oOoOoOoO.", ".oOoOoOoO.", ".oOoOoOoO.", "..oOoOoO.."],
    palette: { g: "#4a6d1f", o: "#f28c1c", O: "#c96a10" },
  },
  golden: {
    rows: ["...YY...", "..YyyY..", "..YyyY..", "...YY...", "...gg...", ".gg.g...", "..g.gg..", "...g...."],
    palette: { Y: "#ffc928", y: "#fff176", g: "#7cb342" },
  },
  dog: {
    rows: ["kk....kk", "kbbbbbbk", ".bwbbwb.", ".bbbbbb.", ".bbnnbb.", "..bLLb..", "..bbbb.."],
    palette: { k: "#5a3a1f", b: "#8d5a2b", w: "#1b1b1b", n: "#d9b07a", L: "#d7263d" },
  },
  decoy: {
    rows: [".wwwwww.", "wwkkkkww", "wwwwwkww", "wwwkkwww", "wwwkwwww", ".wwwwww.", "...pp...", "...pp..."],
    palette: { w: "#d6a866", k: "#2b1d14", p: "#6b4423" },
  },
} satisfies Record<string, Sprite>;

/** 12x12 face generated from the same Look the 3D model uses, so portraits always match. */
export function portrait(id: string): Sprite {
  const look: Look = LOOKS[id];
  const g = Array.from({ length: 12 }, () => Array(12).fill("."));
  const fill = (x0: number, y0: number, x1: number, y1: number, c: string) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y]?.[x] !== undefined) g[y][x] = c;
  };
  fill(3, 3, 8, 8, "s");
  fill(3, 1, 8, 2, "h");
  fill(2, 2, 9, 2, "h");
  const sideTo = look.hairStyle === "long" ? 9 : look.hairStyle === "curly" ? 7 : 5;
  fill(2, 3, 2, sideTo, "h");
  fill(9, 3, 9, sideTo, "h");
  fill(3, 3, 8, 3, "h");
  if (look.hairStyle === "curly") {
    for (const x of [2, 4, 6, 8]) g[0][x] = "h";
    fill(1, 3, 1, 6, "h");
    fill(10, 3, 10, 6, "h");
    g[4][4] = "h";
  }
  if (look.hairStyle === "bun") fill(5, 0, 6, 0, "h");
  fill(4, 5, 4, 5, "k");
  fill(7, 5, 7, 5, "k");
  g[6][3] = "c";
  g[6][8] = "c";
  fill(5, 7, 6, 7, "m");
  if (look.beard) {
    fill(3, 7, 8, 9, "B");
    fill(5, 7, 6, 7, "m");
  }
  if (look.hat?.kind === "cap") {
    fill(2, 1, 9, 2, "H");
    fill(5, 3, 10, 3, "H");
  } else if (look.hat) {
    fill(3, 0, 8, 1, "H");
    fill(1, 2, 10, 2, "H");
  }
  fill(5, 9, 6, 9, look.beard ? "B" : "s");
  fill(2, 10, 9, 11, "S");
  if (look.overalls) {
    fill(4, 10, 7, 11, "O");
    g[10][3] = "O";
    g[10][8] = "O";
  }
  if (look.apron) fill(4, 10, 7, 11, "A");
  const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
  return {
    rows: g.map((r) => r.join("")),
    palette: {
      s: hex(look.skin), h: hex(look.hair), k: "#2b1d14", c: "#f29a9a", m: "#a0523a",
      B: hex(look.beard ?? look.hair), H: hex(look.hat?.color ?? look.hair), S: hex(look.dress ?? look.shirt),
      O: hex(look.overalls ?? look.shirt), A: hex(look.apron ?? look.shirt),
    },
  };
}
