"use client";
/**
 * The valley map, drawn as SVG straight from the world layout: a minimap that
 * follows you, a full map (M) where clicking a place pins it, and a compass
 * chip that points at the pin.
 */
import { memo, useEffect, useState } from "react";
import { pathLength } from "@/game/nav";
import { useGame } from "@/game/store";
import {
  BUILDINGS, buildingHalf, FARM_RING, FARMS, inTown, GARDEN, KITCHEN_GARDEN, LAKE, ORCHARD, PADDOCK, PASTURE, PLACE_BY_ID, PLACES, POND, ROADS,
  riverZ, STREETS, TOWN, TOWN_SQUARE, SQUARE_RADIUS, VEG_GARDEN, WALKWAYS, WHEAT, WORLD_HALF,
} from "@/game/world";
import { runtime } from "@/three/shared";

type P = [number, number];
const line = (pts: P[]) => pts.map(([x, z]) => `${x},${z}`).join(" ");
const rect = ([x0, z0, x1, z1]: readonly number[], fill: string, key?: string) => <rect key={key} x={x0} y={z0} width={x1 - x0} height={z1 - z0} fill={fill} />;

/** Everything that never moves, drawn once. */
const StaticLayers = memo(function StaticLayers() {
  const river: P[] = [];
  for (let x = -WORLD_HALF; x <= WORLD_HALF; x += 2) river.push([x, riverZ(x)]);
  return (
    <g>
      <rect x={-WORLD_HALF} y={-WORLD_HALF} width={WORLD_HALF * 2} height={WORLD_HALF * 2} fill="#6fae47" stroke="#cdb98a" strokeWidth={3} />
      {rect(TOWN, "#8fbf5c")}
      {[PASTURE, PADDOCK].map((r, i) => rect(r, "#93c766", `p${i}`))}
      {[ORCHARD].map((r, i) => rect(r, "#4f8f37", `o${i}`))}
      {[WHEAT].map((r, i) => rect(r, "#e2c25a", `w${i}`))}
      {[VEG_GARDEN, GARDEN, KITCHEN_GARDEN].map((r, i) => rect(r, "#8a6a3e", `g${i}`))}
      {FARMS.map(({ id, center: [cx, cz] }) => (
        <rect key={id} x={cx - FARM_RING.half} y={cz + FARM_RING.dz - FARM_RING.half} width={FARM_RING.half * 2} height={FARM_RING.half * 2} fill="#a98a52" stroke="#6b4a2a" strokeWidth={0.6} />
      ))}
      <polyline points={line(river)} fill="none" stroke="#3f8fd2" strokeWidth={3.6} strokeLinejoin="round" />
      {[POND, LAKE].map(([x, z, r], i) => <circle key={i} cx={x} cy={z} r={r + 0.4} fill="#3f8fd2" stroke="#e3cf98" strokeWidth={1.4} />)}
      {[...ROADS, ...WALKWAYS].map(({ pts, w }, i) => <polyline key={`r${i}`} points={line(pts)} fill="none" stroke="#b5864f" strokeWidth={w * 2} strokeLinecap="round" strokeLinejoin="round" />)}
      {STREETS.map(({ pts, w }, i) => <polyline key={`s${i}`} points={line(pts)} fill="none" stroke="#c9bca4" strokeWidth={w * 2} strokeLinecap="round" />)}
      <circle cx={TOWN_SQUARE[0]} cy={TOWN_SQUARE[1]} r={SQUARE_RADIUS} fill="#c9bca4" />
      <rect x={TOWN[0]} y={TOWN[1]} width={TOWN[2] - TOWN[0]} height={TOWN[3] - TOWN[1]} fill="none" stroke="#d8c7a0" strokeWidth={2.4} />
      {BUILDINGS.map((b, i) => {
        const [hx, hz] = buildingHalf(b);
        return <rect key={`b${i}`} x={b.pos[0] - hx} y={b.pos[1] - hz} width={hx * 2} height={hz * 2} fill={b.name ? "#c0563a" : "#9c6b45"} stroke="#4a2e18" strokeWidth={0.4} />;
      })}
    </g>
  );
});

/** Live map: player, route, pins. `view` is the visible square (centre x, z, half size). */
function MapSvg({ view, labels, onPick }: { view: [number, number, number]; labels: boolean; onPick?: (id: string) => void }) {
  const pinned = useGame((s) => s.pinned);
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 200); // follow the farmer at 5 fps
    return () => clearInterval(id);
  }, []);
  const me = runtime.player;
  const [cx, cz, h] = view;
  const scale = h / 30; // icon size relative to the view
  const yaw = runtime.camYaw;
  return (
    <svg viewBox={`${cx - h} ${cz - h} ${h * 2} ${h * 2}`} className="map-svg">
      <StaticLayers />
      {pinned && runtime.route.length > 1 && <polyline points={line(runtime.route)} fill="none" stroke="#ffd23f" strokeWidth={1.2 * scale} strokeDasharray={`${2 * scale} ${1.4 * scale}`} strokeLinecap="round" />}
      {PLACES.map((p) => {
        const on = p.id === pinned;
        if (!labels && !on) return <circle key={p.id} cx={p.pos[0]} cy={p.pos[1]} r={0.9 * scale} fill="#fff3c4" stroke="#4a2e18" strokeWidth={0.3 * scale} />;
        return (
          <g key={p.id} className={`map-pin ${on ? "map-pin--on" : ""} ${inTown(p.pos[0], p.pos[1]) ? "map-pin--town" : ""}`} onClick={() => onPick?.(p.id)} transform={`translate(${p.pos[0]} ${p.pos[1]})`}>
            <circle r={2.6 * scale} fill={on ? "#ffd23f" : "#fff3c4"} stroke="#4a2e18" strokeWidth={0.5 * scale} />
            <text y={0.9 * scale} fontSize={2.6 * scale} textAnchor="middle">{p.icon}</text>
            {labels && <text className="map-pin__label" y={5.4 * scale} fontSize={2.2 * scale} textAnchor="middle">{p.name}</text>}
          </g>
        );
      })}
      {/* the farmer: a gold arrow in the direction the camera looks */}
      <g transform={`translate(${me.x} ${me.z}) rotate(${(-yaw * 180) / Math.PI})`}>
        <polygon points={`0,${-2.4 * scale} ${1.6 * scale},${1.8 * scale} 0,${0.9 * scale} ${-1.6 * scale},${1.8 * scale}`} fill="#ff5a4f" stroke="#fff" strokeWidth={0.5 * scale} />
      </g>
    </svg>
  );
}

export function Minimap() {
  const me = runtime.player;
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 200);
    return () => clearInterval(id);
  }, []);
  return (
    <button className="panel minimap" onClick={() => useGame.getState().toggleMap(true)} title="Open the map (M)">
      <MapSvg view={[me.x, me.z, 32]} labels={false} />
      <span className="minimap__hint">M · map</span>
    </button>
  );
}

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
        <div className="map-modal__head">
          <h2 className="panel__title">Hushfarm Valley</h2>
          <span>Click a place to pin it · a trail of lights leads you there</span>
          <button className="mini-btn mini-btn--wide map-modal__close" onClick={() => useGame.getState().toggleMap(false)}>Close (M)</button>
        </div>
        <div className="map-modal__body">
          <MapSvg view={[0, 0, WORLD_HALF + 4]} labels onPick={pick} />
          <ul className="map-list">
            {PLACES.map((p) => (
              <li key={p.id}>
                <button className={p.id === pinned ? "on" : ""} onClick={() => pick(p.id)}>{p.icon} {p.name}</button>
              </li>
            ))}
          </ul>
        </div>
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
