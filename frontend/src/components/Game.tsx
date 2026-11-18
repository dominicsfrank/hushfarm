"use client";
import { useEffect } from "react";
import dynamic from "next/dynamic";
import { PHASE_SECONDS, useGame } from "@/game/store";
import { Hud } from "./hud/Hud";

// WebGL only exists in the browser.
const World = dynamic(() => import("./scene/World"), { ssr: false, loading: () => <div className="loading">Planting the village…</div> });

export default function Game() {
  useEffect(() => {
    useGame.setState({ phaseEndsAt: Date.now() + PHASE_SECONDS * 1000 });
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __game: useGame });
    const id = setInterval(() => useGame.getState().tick(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return (
    <main className="game">
      <World />
      <Hud />
    </main>
  );
}
