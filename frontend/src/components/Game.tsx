"use client";
import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useLife } from "@/game/life";
import { useProgress } from "@/game/progress";
import { useGame } from "@/game/store";
import { plotPosition } from "@/game/world";
import { runtime } from "@/three/shared";
import { farmChain, useChain, verifyFromLink } from "@/web3/chain";
import { AudioDirector, MuteButton } from "./hud/AudioDirector";
import { CutsceneOverlay } from "./hud/CutsceneOverlay";
import { VerifyPanel } from "./hud/ChainPanel";
import { Hud } from "./hud/Hud";
import { LoadingScreen, StartScreen } from "./hud/StartScreen";

// WebGL only exists in the browser.
const World = dynamic(() => import("./scene/World"), { ssr: false, loading: () => <LoadingScreen progress={0} label="Waking up the village…" /> });

export default function Game() {
  const started = useGame((s) => s.started);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __game: useGame, __life: useLife, __progress: useProgress, __chain: useChain, __farmChain: farmChain, __plotPosition: plotPosition, __runtime: runtime });
    const id = setInterval(() => useGame.getState().tick(Date.now()), 250);
    // ?verify=<finalize tx>: open that season's Verify panel on the title screen, no wallet needed
    const tx = new URLSearchParams(location.search).get("verify");
    if (tx && /^0x[0-9a-fA-F]{64}$/.test(tx)) verifyFromLink(tx).catch((e) => useChain.setState({ error: `Couldn't verify that season: ${(e as Error).message ?? e}` }));
    return () => clearInterval(id);
  }, []);
  return (
    <main className="game">
      <World />
      <AudioDirector />
      <MuteButton />
      {started ? (
        <>
          <Hud />
          <CutsceneOverlay />
        </>
      ) : (
        <>
          <StartScreen />
          <VerifyPanel />
        </>
      )}
    </main>
  );
}
