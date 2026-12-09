/**
 * Pixel-art icons drawn as crisp SVG rects from tiny string maps.
 * '.' is transparent; every other character is looked up in the palette.
 */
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

/** A gold amount: pixel coin + number (the game's currency, later cGOLD). */
export function Gold({ amount, size = 14 }: { amount: number | string; size?: number }) {
  return (
    <span className="gold">
      <PixelIcon sprite={ICONS.coin} size={size} />
      {typeof amount === "number" ? amount.toLocaleString("en-US") : amount}
    </span>
  );
}

/** Renders the `$123` gold tokens used in whispers and the Gazette as coins. */
export function withCoins(text: string): React.ReactNode[] {
  return text.split(/(\$\d[\d,]*)/g).map((p, i) => (p.startsWith("$") ? <Gold key={i} amount={p.slice(1)} size={13} /> : p));
}

export const ICONS = {
  coin: {
    rows: ["..kkkk..", ".kYYYYk.", "kYwYYYOk", "kYwYOYOk", "kYYYOYOk", "kYYYYOOk", ".kOOOOk.", "..kkkk.."],
    palette: { k: "#6b3a08", Y: "#ffc928", w: "#fff6c2", O: "#d99a1c" },
  },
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
  // the same padlock with its shackle lifted (the title screen's PRESS ENTER TO UNLOCK)
  lockOpen: {
    rows: [
      "..gggg....", "..g...g...", "..g.......", "..g.......", ".GGGGGGGG.", ".GYYYYYYG.",
      ".GYYkkYYG.", ".GYYkkYYG.", ".GYYYkYYG.", ".GYYYYYYG.", ".GGGGGGGG.",
    ],
    palette: { g: "#fff3c4", G: "#9a6b12", Y: "#ffc928", k: "#5d3a00" },
  },
  // a two-leaf sprout in a little mound: the title menu's cursor
  sprout: {
    rows: ["........", "gg....gg", "gGg..gGg", ".gGggGg.", "..gGGg..", "...gg...", "...gg...", "..bbbb.."],
    palette: { g: "#b8f07e", G: "#5fb83a", b: "#a0642c" },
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
  scooter: {
    rows: ["..........kk", "........kkcc", "........k.c.", "..sss...k.c.", ".ccccc..kcc.", "cccccccccccc", "cccccccccc..", ".kk.....kk..", "kwwk...kwwk.", ".kk.....kk.."],
    palette: { c: "#8fd3c7", s: "#7a4a24", k: "#262626", w: "#d8dee6" },
  },
  bike: {
    rows: ["........bbb.", "..ss.....b..", "...g...gggg.", "...gg.g..g..", ".kk.gg..kkk.", "k..kgg.k.g.k", "k..k...k...k", ".kk.....kkk."],
    palette: { g: "#2f8f5b", s: "#5a3a1f", k: "#262626", b: "#c8964f" },
  },
  ring: {
    rows: ["....dd....", "...dwwd...", "....dd....", "..YYYYYY..", ".Y......Y.", "Y........Y", "Y........Y", ".Y......Y.", "..YYYYYY.."],
    palette: { Y: "#ffc928", d: "#9fd8f5", w: "#ffffff" },
  },
  heart: {
    rows: [".rr..rr.", "rwrrrrrr", "rrrrrrrr", "rrrrrrrr", ".rrrrrr.", "..rrrr..", "...rr..."],
    palette: { r: "#e2445c", w: "#ffd0d8" },
  },
  letter: {
    rows: ["kkkkkkkkkk", "kpPppppPpk", "kppPppPppk", "kpppPPpppk", "kpppprpppk", "kppppppppk", "kkkkkkkkkk"],
    palette: { k: "#7a5a2a", p: "#f6ecd2", P: "#d9c79e", r: "#c0392b" },
  },
  paint: {
    rows: ["...bbb....", "..bbbbb...", "...www....", "...www....", "kkkkkkkk..", "kccccccck.", "kcccccck..", "kccccccck.", ".kkkkkk..."],
    palette: { b: "#e57a8a", w: "#d8c3a0", k: "#3a2314", c: "#7fb2e5" },
  },
} satisfies Record<string, Sprite>;
