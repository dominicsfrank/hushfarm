"use client";
/**
 * The milking mini-game: a marker sweeps back and forth across a gauge; press
 * Space (or click) while it's inside the green zone to squeeze. Each good
 * squeeze fills the pail and moves the zone; the marker speeds up a little.
 * Fill the pail before the cow loses patience.
 */
import { useEffect, useRef, useState } from "react";
import { MILK_GRADES, MILK_MAX_MISSES, MILK_SQUEEZES, useGame } from "@/game/store";
import { Gold } from "./PixelIcon";

const ZONE = 0.2; // width of the sweet spot, as a fraction of the gauge

export function MilkingPanel() {
  const milking = useGame((s) => s.milking);
  const [marker, setMarker] = useState(0);
  const [zone, setZone] = useState(0.4);
  const [flash, setFlash] = useState<"good" | "miss" | null>(null);
  const t0 = useRef(performance.now());
  const markerRef = useRef(0);

  // the marker ping-pongs across the gauge, a bit faster after every good squeeze
  useEffect(() => {
    if (!milking) return;
    let raf = 0;
    const tick = () => {
      const speed = 0.55 + milking.squeezes * 0.12;
      const u = ((performance.now() - t0.current) / 1000) * speed;
      const m = 1 - Math.abs((u % 2) - 1); // 0 -> 1 -> 0
      markerRef.current = m;
      setMarker(m);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [milking]);

  useEffect(() => {
    if (!milking) return;
    const tryIt = () => {
      const m = markerRef.current;
      const good = m >= zone && m <= zone + ZONE;
      setFlash(good ? "good" : "miss");
      setTimeout(() => setFlash(null), 220);
      if (good) setZone(0.08 + Math.random() * (0.84 - ZONE)); // the sweet spot moves
      useGame.getState().squeeze(good);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) tryIt();
      }
    };
    window.addEventListener("keydown", key);
    (window as unknown as { __squeeze?: () => void }).__squeeze = tryIt;
    return () => window.removeEventListener("keydown", key);
  }, [milking, zone]);

  if (!milking) return null;
  const grade = MILK_GRADES[Math.min(milking.misses, MILK_GRADES.length - 1)];
  return (
    <div className="panel milking" onClick={() => (window as unknown as { __squeeze?: () => void }).__squeeze?.()}>
      <h2 className="panel__title">Milking 🐄</h2>
      <div className={`milk-gauge ${flash ? `milk-gauge--${flash}` : ""}`}>
        <i className="milk-gauge__zone" style={{ left: `${zone * 100}%`, width: `${ZONE * 100}%` }} />
        <i className="milk-gauge__marker" style={{ left: `${marker * 100}%` }} />
      </div>
      <div className="milking__row">
        <span>Pail</span>
        <span className="milk-pail">
          {Array.from({ length: MILK_SQUEEZES }, (_, i) => <i key={i} className={i < milking.squeezes ? "on" : ""} />)}
        </span>
      </div>
      <div className="milking__row">
        <span>Patience</span>
        <b>{"❤️".repeat(MILK_MAX_MISSES - milking.misses)}{"🤍".repeat(milking.misses)}</b>
      </div>
      <div className="milking__hint">
        <b>Space</b> / click in the green zone · now: {grade.name} (<Gold amount={grade.price} />) · <b>Esc</b> to stop
      </div>
    </div>
  );
}
