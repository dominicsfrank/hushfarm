"use client";
/**
 * The valley map, drawn as an illustrated parchment map straight from the
 * world layout: forests along the rim, fields with crop rows, rooftops in
 * their real colours, the walled town, rivers with waves. A minimap follows
 * you; the full map (M) pins places; a compass chip points at the pin.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { pathLength } from "@/game/nav";
import { useGame } from "@/game/store";
import {
  BACK_WINDMILL, BUILDINGS, type Building, buildingHalf, FAIRGROUND, FARM_RING, FARMS, GARDEN, HILL_WINDMILL, HOUSE_OFFSET, inTown, isWild,
  KITCHEN_GARDEN, LAKE, ORCHARD, PADDOCK, PASTURE, type Place, PLACE_BY_ID, PLACES, POND, ROADS, riverZ, SQUARE_RADIUS, STREETS, TOWN,
  TOWN_GATES, TOWN_SQUARE, TOWN_WALL, VEG_GARDEN, WALKWAYS, WHEAT, WORLD_HALF,
} from "@/game/world";
import { previewUrl } from "@/three/assets";
import { COTTAGE_LOOKS } from "@/three/models";
import { runtime } from "@/three/shared";
import { rng } from "@/three/voxel";

type P = [number, number];
const line = (pts: P[]) => pts.map(([x, z]) => `${x},${z}`).join(" ");
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const shade = (n: number, f: number) => hex((Math.floor(((n >> 16) & 255) * f) << 16) | (Math.floor(((n >> 8) & 255) * f) << 8) | Math.floor((n & 255) * f));
const deg = (rotY: number) => (-rotY * 180) / Math.PI;

/* ------------------------------------------------------------ patterns */

function Defs() {
  return (
    <defs>
      <pattern id="m-grass" width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="#86b55a" />
        <path d="M1 2l.4-1 .4 1M4 5l.4-1 .4 1" stroke="#6f9d47" strokeWidth=".35" fill="none" />
      </pattern>
      <pattern id="m-water" width="5" height="3" patternUnits="userSpaceOnUse">
        <rect width="5" height="3" fill="#4f9ad8" />
        <path d="M.5 1.5q.6-.6 1.2 0t1.2 0" stroke="#a9d4f5" strokeWidth=".3" fill="none" />
      </pattern>
      <pattern id="m-wheat" width="1.6" height="1.6" patternUnits="userSpaceOnUse">
        <rect width="1.6" height="1.6" fill="#e8c55c" />
        <rect width=".5" height="1.6" fill="#c9a13b" />
      </pattern>
      <pattern id="m-rows" width="2.2" height="2.2" patternUnits="userSpaceOnUse">
        <rect width="2.2" height="2.2" fill="#9a7343" />
        <rect y=".5" width="2.2" height=".9" fill="#5f9a3a" />
      </pattern>
      <pattern id="m-field" width="3" height="3" patternUnits="userSpaceOnUse">
        <rect width="3" height="3" fill="#a58350" />
        <rect y="1.2" width="3" height=".5" fill="#8c6c3f" />
      </pattern>
      <pattern id="m-cobble" width="2" height="1.5" patternUnits="userSpaceOnUse">
        <rect width="2" height="1.5" fill="#cfc2a8" />
        <path d="M0 .75h2M1 0v.75M0 .75v.75" stroke="#a89a82" strokeWidth=".2" />
      </pattern>
      <radialGradient id="m-vignette" cx="50%" cy="50%" r="70%">
        <stop offset="70%" stopColor="#000" stopOpacity="0" />
        <stop offset="100%" stopColor="#5a3a1a" stopOpacity="0.45" />
      </radialGradient>
    </defs>
  );
}

/* --------------------------------------------------------------- pieces */

/** A little tree seen from above: dark rim, light top, a highlight. */
const Tree = ({ x, z, r = 1.6, apple }: { x: number; z: number; r?: number; apple?: boolean }) => (
  <g transform={`translate(${x} ${z})`}>
    <circle cy={0.5} r={r} fill="#2f5d22" />
    <circle r={r * 0.92} fill="#4f8a35" />
    <circle cx={-r * 0.3} cy={-r * 0.3} r={r * 0.35} fill="#6dab4a" />
    {apple && <circle cx={r * 0.35} cy={r * 0.1} r={r * 0.18} fill="#d8433a" />}
  </g>
);

/** Rooftop seen from above: two roof halves split by the ridge, rotated like the building. */
function Roof({ b }: { b: Building }) {
  const [hw, hd] = buildingHalf({ ...b, rotY: 0 });
  const roof = b.kind === "shop" ? b.roof! : b.kind === "chapel" ? 0x8c3b2e : b.kind === "cottage" ? COTTAGE_LOOKS[(b.variant ?? 0) % COTTAGE_LOOKS.length].roof : b.asset === "kiosk" ? 0xc49a4a : 0x8a6a4a;
  if (b.asset === "kiosk") return <circle cx={b.pos[0]} cy={b.pos[1]} r={hw} fill={hex(roof)} stroke="#4a2e18" strokeWidth={0.4} />;
  return (
    <g transform={`translate(${b.pos[0]} ${b.pos[1]}) rotate(${deg(b.rotY)})`}>
      <rect x={-hw + 0.5} y={-hd + 0.7} width={hw * 2} height={hd * 2} fill="#000" opacity={0.25} />
      <rect x={-hw} y={-hd} width={hw * 2} height={hd} fill={hex(roof)} />
      <rect x={-hw} y={0} width={hw * 2} height={hd} fill={shade(roof, 0.72)} />
      <rect x={-hw} y={-hd} width={hw * 2} height={hd * 2} fill="none" stroke="#3a2414" strokeWidth={0.35} />
      {b.kind === "chapel" && <rect x={-1} y={hd - 2.2} width={2} height={2} fill="#efe8dc" stroke="#3a2414" strokeWidth={0.3} />}
    </g>
  );
}

/** Road drawn twice: dark edge, then the surface. */
const Road = ({ pts, w, fill, edge }: { pts: P[]; w: number; fill: string; edge: string }) => (
  <>
    <polyline points={line(pts)} fill="none" stroke={edge} strokeWidth={w * 2 + 0.9} strokeLinecap="round" strokeLinejoin="round" />
    <polyline points={line(pts)} fill="none" stroke={fill} strokeWidth={w * 2} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

const rectEl = ([x0, z0, x1, z1]: readonly number[], fill: string, stroke = "none", key?: string, dash?: string) => (
  <rect key={key} x={x0} y={z0} width={x1 - x0} height={z1 - z0} fill={fill} stroke={stroke} strokeWidth={0.6} strokeDasharray={dash} rx={0.6} />
);

/** Everything that never moves, drawn once. */
const StaticLayers = memo(function StaticLayers() {
  const river = useMemo(() => {
    const pts: P[] = [];
    for (let x = -WORLD_HALF - 2; x <= WORLD_HALF + 2; x += 2) pts.push([x, riverZ(x)]);
    return pts;
  }, []);
  const forest = useMemo(() => {
    const rand = rng(91);
    const out: { x: number; z: number; r: number }[] = [];
    for (let x = -WORLD_HALF + 3; x < WORLD_HALF - 3; x += 4.2)
      for (let z = -WORLD_HALF + 3; z < WORLD_HALF - 3; z += 4.2) {
        const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD_HALF;
        const jx = x + (rand() - 0.5) * 2.5, jz = z + (rand() - 0.5) * 2.5;
        if (rand() < 0.12 + edge * edge * 0.9 && isWild(jx, jz, 1)) out.push({ x: jx, z: jz, r: 1.4 + rand() * 0.8 });
      }
    return out;
  }, []);
  const orchard = useMemo(() => {
    const [x0, z0, x1, z1] = ORCHARD;
    const out: P[] = [];
    for (let x = x0 + 2; x <= x1 - 1.5; x += 4.6) for (let z = z0 + 2; z <= z1 - 3; z += 4.6) out.push([x, z]);
    return out;
  }, []);
  const H = WORLD_HALF;
  return (
    <g>
      <rect x={-H} y={-H} width={H * 2} height={H * 2} fill="url(#m-grass)" />
      {/* town ground + fields */}
      {rectEl(TOWN, "#9cc46c")}
      {[PASTURE, PADDOCK].map((r, i) => rectEl(r, "#a7cf78", "#f5ecd6", `p${i}`, "1 0.8"))}
      {rectEl(WHEAT, "url(#m-wheat)", "#9a7a30")}
      {[VEG_GARDEN, GARDEN, KITCHEN_GARDEN].map((r, i) => rectEl(r, "url(#m-rows)", "#6b4a2a", `g${i}`))}
      {rectEl(FAIRGROUND, "#c9a46a", "#6b4a2a", undefined, "1 0.8")}
      {FARMS.map(({ id, center: [cx, cz] }) => (
        <g key={id}>
          <rect x={cx - FARM_RING.half} y={cz + FARM_RING.dz - FARM_RING.half} width={FARM_RING.half * 2} height={FARM_RING.half * 2} fill="#b39563" stroke="#6b4a2a" strokeWidth={0.7} strokeDasharray="1.4 0.7" rx={1} />
          <rect x={cx - 3.2} y={cz - 1.6} width={9.4} height={8.2} fill="url(#m-field)" />
        </g>
      ))}
      {/* water */}
      <polyline points={line(river)} fill="none" stroke="#e6d39c" strokeWidth={5.6} strokeLinejoin="round" />
      <polyline points={line(river)} fill="none" stroke="#3f86c9" strokeWidth={4.2} strokeLinejoin="round" />
      <polyline points={line(river)} fill="none" stroke="#7fbcea" strokeWidth={0.6} strokeDasharray="2 3" />
      {[POND, LAKE].map(([x, z, r], i) => (
        <g key={i}>
          <circle cx={x} cy={z} r={r + 1.6} fill="#e6d39c" />
          <circle cx={x} cy={z} r={r + 0.3} fill="url(#m-water)" stroke="#3f86c9" strokeWidth={0.6} />
        </g>
      ))}
      {/* roads, streets, the square */}
      {[...ROADS, ...WALKWAYS].map(({ pts, w }, i) => <Road key={`r${i}`} pts={pts} w={w} fill="#d2a86b" edge="#8a6232" />)}
      {STREETS.map(({ pts, w }, i) => <Road key={`s${i}`} pts={pts} w={w} fill="url(#m-cobble)" edge="#8f826b" />)}
      <circle cx={TOWN_SQUARE[0]} cy={TOWN_SQUARE[1]} r={SQUARE_RADIUS} fill="url(#m-cobble)" stroke="#8f826b" strokeWidth={0.8} />
      {/* bridges */}
      {[0, -62].map((bx) => <rect key={bx} x={bx - 1.6} y={riverZ(bx) - 3.2} width={3.2} height={6.4} fill="#9a6a38" stroke="#5a3a1f" strokeWidth={0.5} />)}
      {/* trees */}
      {forest.map((t, i) => <Tree key={`t${i}`} {...t} />)}
      {orchard.map(([x, z], i) => <Tree key={`o${i}`} x={x} z={z} r={1.5} apple />)}
      {/* town wall with towers and gates */}
      <rect x={TOWN[0]} y={TOWN[1]} width={TOWN[2] - TOWN[0]} height={TOWN[3] - TOWN[1]} fill="none" stroke="#7d7466" strokeWidth={3.2} />
      <rect x={TOWN[0]} y={TOWN[1]} width={TOWN[2] - TOWN[0]} height={TOWN[3] - TOWN[1]} fill="none" stroke="#d9cdb2" strokeWidth={2} strokeDasharray="2 1.2" />
      {TOWN_WALL.towers.map(([x, z], i) => <rect key={`tw${i}`} x={x - 3.4} y={z - 3.4} width={6.8} height={6.8} fill="#c9bb98" stroke="#5d5548" strokeWidth={0.7} />)}
      {TOWN_GATES.map((g) => {
        const along = Math.abs(Math.sin(g.rotY)) < 0.5;
        return <rect key={g.label} x={g.pos[0] - (along ? 3.4 : 2.4)} y={g.pos[1] - (along ? 2.4 : 3.4)} width={along ? 6.8 : 4.8} height={along ? 4.8 : 6.8} fill="url(#m-cobble)" stroke="#5d5548" strokeWidth={0.6} />;
      })}
      {/* farmhouses, your barn, every village building, the hill windmill */}
      {FARMS.map(({ id, center: [cx, cz], theme }) => (
        <g key={`h${id}`}>
          <Roof b={{ kind: "shop", pos: [cx + HOUSE_OFFSET[0], cz + HOUSE_OFFSET[1] + 0.3], rotY: 0, roof: 0xb5452f }} />
          {theme === "home" && <Roof b={{ kind: "shop", pos: [cx + 6.4, cz - 7.6], rotY: 0, roof: 0x8f2a22 }} />}
        </g>
      ))}
      {BUILDINGS.map((b, i) => <Roof key={`b${i}`} b={b} />)}
      {[HILL_WINDMILL, BACK_WINDMILL].map(([x, z]) => (
        <g key={x} transform={`translate(${x} ${z})`}>
          <circle r={2.2} fill="#d9cdb2" stroke="#5d5548" strokeWidth={0.5} />
          <path d="M0 0L-4 -4M0 0L4 4M0 0L4 -4M0 0L-4 4" stroke="#6b4a2a" strokeWidth={0.9} />
        </g>
      ))}
      {/* the valley's outer wall + parchment vignette */}
      <rect x={-H} y={-H} width={H * 2} height={H * 2} fill="none" stroke="#7d7466" strokeWidth={4} />
      <rect x={-H} y={-H} width={H * 2} height={H * 2} fill="url(#m-vignette)" pointerEvents="none" />
    </g>
  );
});

/** Wooden plaque with the place's name. */
function Plaque({ text, size, y }: { text: string; size: number; y: number }) {
  const w = text.length * size * 0.56 + size * 1.2;
  return (
    <g className="map-pin__label" transform={`translate(0 ${y})`}>
      <rect x={-w / 2} y={-size * 0.95} width={w} height={size * 1.35} rx={size * 0.25} fill="#5a3a20" stroke="#2a170b" strokeWidth={size * 0.12} />
      <text y={0} fontSize={size} textAnchor="middle" fill="#fff3d6">{text}</text>
    </g>
  );
}

/** Pins packed close to others: their name plaque only shows on hover or when pinned. */
const QUIET = new Set(["bin", "beekeeper"]);

function Pin({ p, on, scale, labels, onPick }: { p: Place; on: boolean; scale: number; labels: boolean; onPick?: (id: string) => void }) {
  return (
    <g className={`map-pin ${on ? "map-pin--on" : ""} ${inTown(p.pos[0], p.pos[1]) || QUIET.has(p.id) ? "map-pin--town" : ""}`} onClick={() => onPick?.(p.id)} transform={`translate(${p.pos[0]} ${p.pos[1]})`}>
      {on && <circle className="map-pin__pulse" r={4.2 * scale} fill="none" stroke="#ffd23f" strokeWidth={0.7 * scale} />}
      <g transform={`translate(0 ${-1.6 * scale})`}>
        <path d={`M0 ${2.8 * scale} L${-1.7 * scale} ${0.4 * scale} A${2.4 * scale} ${2.4 * scale} 0 1 1 ${1.7 * scale} ${0.4 * scale} Z`} fill={on ? "#ffd23f" : "#fff3c4"} stroke="#3a2414" strokeWidth={0.45 * scale} />
        <text y={0.2 * scale} fontSize={2.3 * scale} textAnchor="middle">{p.icon}</text>
      </g>
      {labels && <Plaque text={p.name} size={1.9 * scale} y={3.6 * scale} />}
    </g>
  );
}

/** Live map: player, route, pins. `view` is the visible square (centre x, z, half size). */
function MapSvg({ view, labels, onPick, round }: { view: [number, number, number]; labels: boolean; onPick?: (id: string) => void; round?: boolean }) {
  const pinned = useGame((s) => s.pinned);
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 200); // follow the farmer at 5 fps
    return () => clearInterval(id);
  }, []);
  const me = runtime.player;
  const [cx, cz, h] = view;
  const scale = labels ? h / 52 : h / 30; // the big map shows more, so its pins are relatively smaller
  const yaw = runtime.camYaw;
  return (
    <svg viewBox={`${cx - h} ${cz - h} ${h * 2} ${h * 2}`} className={`map-svg ${round ? "map-svg--round" : ""}`}>
      <Defs />
      <rect x={-WORLD_HALF - 60} y={-WORLD_HALF - 60} width={WORLD_HALF * 2 + 120} height={WORLD_HALF * 2 + 120} fill="#e8d6a8" />
      <StaticLayers />
      {pinned && runtime.route.length > 1 && (
        <>
          <polyline points={line(runtime.route)} fill="none" stroke="#3a2414" strokeWidth={1.6 * scale} strokeLinecap="round" strokeLinejoin="round" opacity={0.5} />
          <polyline className="map-route" points={line(runtime.route)} fill="none" stroke="#ffd23f" strokeWidth={0.9 * scale} strokeDasharray={`${1.6 * scale} ${1.2 * scale}`} strokeLinecap="round" />
        </>
      )}
      {PLACES.map((p) => <Pin key={p.id} p={p} on={p.id === pinned} scale={labels ? scale : scale * 0.8} labels={labels} onPick={onPick} />)}
      {/* you: the farmer's face with a heading arrow */}
      <g transform={`translate(${me.x} ${me.z})`}>
        <g transform={`rotate(${(-yaw * 180) / Math.PI})`}>
          <polygon points={`0,${-4.4 * scale} ${1.5 * scale},${-2.2 * scale} ${-1.5 * scale},${-2.2 * scale}`} fill="#ff5a4f" stroke="#fff" strokeWidth={0.3 * scale} />
        </g>
        <circle r={2.3 * scale} fill="#9cc6e8" stroke="#ff5a4f" strokeWidth={0.6 * scale} />
        <image href={previewUrl("farmer")} x={-2 * scale} y={-2 * scale} width={4 * scale} height={4 * scale} preserveAspectRatio="xMidYMin slice" />
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ HUD */

export function Minimap() {
  const me = runtime.player;
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 200);
    return () => clearInterval(id);
  }, []);
  return (
    <button className="minimap" onClick={() => useGame.getState().toggleMap(true)} title="Open the map (M)">
      <MapSvg view={[me.x, me.z, 30]} labels={false} round />
      <span className="minimap__n">N</span>
      <span className="minimap__hint">M</span>
    </button>
  );
}

const GROUPS: { title: string; ids: string[] }[] = [
  { title: "Farms", ids: ["home", "bin", ...FARMS.filter((f) => f.id !== "player").map((f) => f.id)] },
  { title: "Town", ids: ["square", "store", "inn", "smith", "clinic", "bakery", "library", "chapel", "fair"] },
  { title: "Countryside", ids: ["lake", "pond", "windmill", "pasture", "beekeeper"] },
];

export function MapModal() {
  const open = useGame((s) => s.mapOpen);
  const pinned = useGame((s) => s.pinned);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "m") useGame.getState().toggleMap();
      if (e.key === "Escape") useGame.getState().toggleMap(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (!open) return null;
  const pick = (id: string) => useGame.getState().setPin(id === pinned ? null : id);
  return (
    <div className="map-backdrop" onClick={() => useGame.getState().toggleMap(false)}>
      <div className="panel map-modal" onClick={(e) => e.stopPropagation()}>
        <div className="map-paper">
          <MapSvg view={[0, 0, WORLD_HALF + 3]} labels onPick={pick} />
          <div className="map-paper__title">Hushfarm Valley</div>
          <div className="map-paper__compass">
            <svg viewBox="-10 -10 20 20">
              <path d="M0-9L2.2 0 0 9-2.2 0Z" fill="#5a3a20" />
              <path d="M0-9L2.2 0H-2.2Z" fill="#d8433a" />
              <path d="M-9 0L0-2.2 9 0 0 2.2Z" fill="#8a6232" opacity=".8" />
            </svg>
            <b>N</b>
          </div>
        </div>
        <aside className="map-side">
          <div className="map-side__head">
            <b>Places</b>
            <button className="mini-btn mini-btn--sleep" onClick={() => useGame.getState().toggleMap(false)}>✕</button>
          </div>
          <p className="map-side__tip">Pick a place and follow the trail of lights.</p>
          {GROUPS.map((g) => (
            <div key={g.title} className="map-group">
              <h3>{g.title}</h3>
              {g.ids.map((id) => {
                const p = PLACE_BY_ID[id];
                const dist = Math.round(Math.hypot(p.pos[0] - runtime.player.x, p.pos[1] - runtime.player.z));
                return (
                  <button key={id} className={`map-entry ${id === pinned ? "on" : ""}`} onClick={() => pick(id)}>
                    <span className="map-entry__icon">{p.icon}</span>
                    <span className="map-entry__name">{p.name}</span>
                    <small>{id === pinned ? "📍" : `${dist}m`}</small>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}

/** "📍 General Store · 54 m" with an arrow pointing at it, relative to the camera. */
export function PinChip() {
  const pinned = useGame((s) => s.pinned);
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 150);
    return () => clearInterval(id);
  }, []);
  if (!pinned) return null;
  const place = PLACE_BY_ID[pinned];
  const me = runtime.player;
  const r = runtime.route;
  // aim at the next bend of the route (not straight through fences), relative to where the camera faces
  const aim = r.length > 2 ? r[Math.min(r.length - 1, 4)] : place.pos;
  const bearing = Math.atan2(aim[0] - me.x, aim[1] - me.z);
  const rel = bearing - (runtime.camYaw + Math.PI); // 0 = straight up the screen, -π/2 = to the right
  const metres = Math.round(r.length > 1 ? pathLength(r) : Math.hypot(place.pos[0] - me.x, place.pos[1] - me.z));
  return (
    <div className="pin-chip">
      <span className="pin-chip__arrow" style={{ transform: `rotate(${-90 - (rel * 180) / Math.PI}deg)` }}>➤</span>
      <span>{place.icon} {place.name} · <b>{metres} m</b></span>
      <button className="mini-btn" title="Unpin" onClick={() => useGame.getState().setPin(null)}>✕</button>
    </div>
  );
}
