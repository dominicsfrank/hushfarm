"use client";
/**
 * Loading screen (while GLBs stream in) and title screen (over the live,
 * slowly orbiting 3D village). Both share the Hushfarm logo.
 */
import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import { useProgress as useFarm } from "@/game/progress";
import { PlayOnchainButton } from "./ChainPanel";
import { loadFhevm, ONCHAIN_READY } from "@/web3/chain";
import { PHASE_INFO, PHASES, type Phase, useGame } from "@/game/store";
import { ICONS, PixelIcon } from "./PixelIcon";
import { applySave, autosave, clearSave, readSave, type Save, savedWhen } from "@/game/save";

/**
 * Voxel "HUSHFARM" wordmark (grass-topped honey blocks, a padlock in the U, a
 * sprout on the A) on the loading and title screens; the farmer badge + title
 * in the HUD. Both are rendered with three.js into /public/brand/hushfarm.
 */
export function Logo({ size = "lg" }: { size?: "sm" | "lg" }) {
  if (size === "lg") {
    return (
      <div className="brand brand--lg">
        <img className="brand__art" src="/brand/hushfarm/wordmark.png" alt="Hushfarm" width={1252} height={425} draggable={false} />
      </div>
    );
  }
  return (
    <div className="brand brand--sm">
      <img className="brand__badge" src="/brand/hushfarm/icon-512.png" alt="" width={40} height={40} draggable={false} />
      <h1 className="logo">Hushfarm</h1>
    </div>
  );
}

const TIPS = [
  "Neighbours only ever see a padlock — your crops are encrypted onchain with Zama FHEVM.",
  "You get exactly one Golden Seed per season. A second try silently becomes a carrot, on ciphertext.",
  "A guard dog, a scarecrow, a decoy and an empty bed all look the same onchain.",
  "Everyone sees which bed a thief dug up. Only the thief learns what was there.",
  "Neighbours' beds are sealed by onchain randomness the moment you raid them: not even the deployer knew.",
  "At the Harvest Festival the season is decrypted, and anyone can check it against the KMS signatures.",
];

/** Demo mode for judges: a 2-minute day, so levels and a full festival fit in ~15 minutes. */
function FastSeasonToggle() {
  const fast = useFarm((s) => s.fastSeason);
  return (
    <label className="fast-toggle" title="A day lasts 2 minutes instead of 7">
      <input type="checkbox" checked={fast} onChange={(e) => useFarm.getState().setFastSeason(e.target.checked)} />
      <span>⚡ Fast Season</span>
      <small>{fast ? "2-minute days" : "7-minute days"}</small>
    </label>
  );
}

/** Practice: continue the saved farm, or start a new one (the save is kept in this browser). */
function PracticeButtons() {
  const [save, setSave] = useState<Save | null>(null);
  useEffect(() => setSave(readSave("practice")), []);
  const play = (resume: boolean) => {
    if (resume && save) {
      applySave(save);
      useGame.setState({ started: true, lastTick: Date.now() });
    } else {
      clearSave("practice");
      useGame.getState().start();
    }
    autosave("practice");
  };
  if (!save)
    return (
      <button className="big-btn big-btn--ghost big-btn--practice" onClick={() => play(false)}>
        <span>
          <PixelIcon sprite={ICONS.seedBag} size={18} /> Practice offline
        </span>
        <small className="big-btn__sub">same rules in your browser · no transactions</small>
      </button>
    );
  const g = save.game as { season?: number; day?: number };
  return (
    <>
      <button className="big-btn big-btn--ghost big-btn--practice" onClick={() => play(true)}>
        <span>
          <PixelIcon sprite={ICONS.seedBag} size={18} /> Continue practice
        </span>
        <small className="big-btn__sub">Season {g.season} · Day {g.day} · saved {savedWhen(save)}</small>
      </button>
      <button className="link-btn" onClick={() => play(false)}>
        New practice farm
      </button>
    </>
  );
}

export function LoadingScreen({ progress, label }: { progress: number; label?: string }) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3200);
    return () => clearInterval(id);
  }, []);
  const pct = Math.round(progress);
  return (
    <div className="loading-screen">
      <div className="loading-screen__sky" />
      <div className="loading-screen__body">
        <Logo />
        <p className="tagline">A cozy farming village where every secret is encrypted.</p>
        <div className="loadbar">
          <div className="loadbar__fill" style={{ width: `${Math.max(4, pct)}%` }}>
            <PixelIcon sprite={ICONS.golden} size={22} className="loadbar__sprout" />
          </div>
        </div>
        <div className="loadbar__label">{label ?? "Planting the village…"} <b>{pct}%</b></div>
        <p className="tip" key={tip}>💡 {TIPS[tip]}</p>
      </div>
      <div className="loading-screen__foot">Powered by <b>Zama FHEVM</b> · Sepolia Testnet</div>
    </div>
  );
}

export function StartScreen() {
  const { progress, active } = useProgress();
  const [ready, setReady] = useState(false);
  const [howTo, setHowTo] = useState(false);
  useEffect(() => {
    if (progress >= 100 && !active) {
      const id = setTimeout(() => setReady(true), 600); // let the first frames settle
      return () => clearTimeout(id);
    }
  }, [progress, active]);
  // once the village has loaded, fetch the Zama keys while the title is up: Play onchain then skips that wait
  useEffect(() => {
    if (ready && ONCHAIN_READY) loadFhevm().catch(() => {});
  }, [ready]);

  if (!ready) return <LoadingScreen progress={progress} />;

  return (
    <div className="title-screen">
      <div className="title-screen__top">
        <Logo />
        <p className="tagline">Plant in secret. Guard in secret. Steal in the dark.</p>
      </div>

      {howTo && (
        <div className="howto">
          {PHASES.map((p: Phase, i) => (
            <div key={p} className="howto__card">
              <span className="howto__step">{i + 1}</span>
              <b>{PHASE_INFO[p].title}</b>
              <small>{PHASE_INFO[p].hint}</small>
            </div>
          ))}
        </div>
      )}

      <div className="title-screen__menu">
        <PlayOnchainButton />
        <PracticeButtons />
        <div className="title-screen__minor">
          <button className="link-btn" onClick={() => setHowTo((v) => !v)}>
            {howTo ? "Hide rules" : "How to Play"}
          </button>
          <FastSeasonToggle />
        </div>
      </div>

      <div className="title-screen__foot">
        <span>Season 5 · Confidential Gaming</span>
        <span>Powered by <b>Zama FHEVM</b></span>
        <span>Models: BlockImagine, ZaddyFi &amp; Felix Strefter (CC0) · Music: Sirental · SFX: Bramble &amp; Byte (CC-BY 4.0)</span>
        <span className="title-screen__disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</span>
      </div>
    </div>
  );
}
