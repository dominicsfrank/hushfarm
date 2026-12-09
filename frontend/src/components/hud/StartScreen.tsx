"use client";
/**
 * Loading screen (while GLBs stream in) and title screen (over the live,
 * slowly orbiting 3D village). Both share the Hushfarm logo.
 */
import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import { useProgress as useFarm } from "@/game/progress";
import { OnchainStatus, useOnchainPlay, verifySample } from "./ChainPanel";
import { loadFhevm, ONCHAIN_READY, useChain, VERSUS_READY } from "@/web3/chain";
import { PHASE_INFO, PHASES, type Phase, useGame } from "@/game/store";
import { ICONS, PixelIcon } from "./PixelIcon";
import { applySave, autosave, clearSave, readSave, type Save } from "@/game/save";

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

/** One wooden plank of the title menu, as on Stardew Valley's: a big word with a small pixel icon under it. */
function MenuButton(props: { icon: keyof typeof ICONS; label: string; sub: string; primary?: boolean; badge?: string; busy?: boolean; disabled?: boolean; onHint: (h: string | null) => void; onClick: () => void }) {
  // the explanation shows under the menu while the button is pointed at, not inside it
  const hint = { onMouseEnter: () => props.onHint(props.sub), onFocus: () => props.onHint(props.sub), onMouseLeave: () => props.onHint(null), onBlur: () => props.onHint(null) };
  return (
    <button className={`menu-btn ${props.primary ? "menu-btn--primary" : ""} ${props.busy ? "menu-btn--busy" : ""}`} disabled={props.disabled} onClick={props.onClick} aria-label={`${props.label}: ${props.sub}`} {...hint}>
      {props.badge && <span className="menu-btn__badge">{props.badge}</span>}
      <b>{props.busy ? "…" : props.label}</b>
      <PixelIcon sprite={ICONS[props.icon]} size={26} />
    </button>
  );
}

/** Demo mode for judges: a 2-minute day, so levels and a full festival fit in ~15 minutes. */
function FastSeasonToggle() {
  const fast = useFarm((s) => s.fastSeason);
  return (
    <button className={`corner-btn ${fast ? "corner-btn--on" : ""}`} title="Fast Season: a day lasts 2 minutes instead of 7" aria-pressed={fast} onClick={() => useFarm.getState().setFastSeason(!fast)}>
      ⚡ Fast Season <small>{fast ? "on · 2-min days" : "off"}</small>
    </button>
  );
}

const CREDITS = [
  "Models: BlockImagine, ZaddyFi & Felix Strefter (CC0)",
  "Music: Sirental",
  "SFX: Bramble & Byte (CC-BY 4.0)",
  "Fonts: SIL Open Font License",
];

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
  const [credits, setCredits] = useState(false);
  const [practice, setPractice] = useState<Save | null>(null);
  useEffect(() => setPractice(readSave("practice")), []);
  const onchain = useOnchainPlay();
  const verifying = useChain((s) => s.verifying);
  const [hint, setHint] = useState<string | null>(null);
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

  const playNew = (resume: boolean) => {
    if (resume && practice) {
      applySave(practice);
      useGame.setState({ started: true, lastTick: Date.now() });
    } else {
      clearSave("practice");
      useGame.getState().start();
    }
    autosave("practice");
  };
  const pg = practice?.game as { season?: number; day?: number } | undefined;
  const day = (g?: { season?: number; day?: number } | null) => (g ? `Season ${g.season} · Day ${g.day}` : undefined);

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

      <div className="title-menu">
        <div className="title-menu__row">
          <MenuButton icon="scarecrow" label="Solo" primary sub="Solo, onchain: raid neighbours whose beds are sealed by encrypted randomness" onHint={setHint} badge={day(onchain.saved)} busy={onchain.busy === "solo"} disabled={!ONCHAIN_READY || !!onchain.busy} onClick={() => onchain.play("solo")} />
          <MenuButton icon="thief" label="Versus" sub={VERSUS_READY ? "Versus, onchain: raid real players, and they can raid you" : "Versus opens with the next deployment"} onHint={setHint} badge={day(onchain.saved)} busy={onchain.busy === "versus"} disabled={!ONCHAIN_READY || !VERSUS_READY || !!onchain.busy} onClick={() => onchain.play("versus")} />
          <MenuButton icon="seedBag" label={practice ? "Continue" : "Practice"} sub={practice ? `Continue your practice farm (${day(pg)}), offline` : "Practice offline: the same rules in your browser, no transactions"} onHint={setHint} disabled={!!onchain.busy} onClick={() => playNew(true)} />
          <MenuButton icon="lock" label="Verify" sub="Verify a finished season from Sepolia, with no wallet (about 30 seconds)" onHint={setHint} busy={false} disabled={verifying || !ONCHAIN_READY} onClick={verifySample} />
        </div>
        <OnchainStatus busy={!!onchain.busy} hint={hint} />
        {practice && (
          <button className="link-btn" onClick={() => playNew(false)}>
            New practice farm
          </button>
        )}
      </div>

      <div className="title-corner">
        <button className="corner-btn" onClick={() => setHowTo((v) => !v)}>
          ? {howTo ? "Hide rules" : "How to Play"}
        </button>
        <FastSeasonToggle />
        <button className="corner-btn" onClick={() => setCredits((v) => !v)}>
          ⓘ Credits
        </button>
      </div>
      {credits && (
        <div className="credits-pop" onClick={() => setCredits(false)}>
          {CREDITS.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}

      <div className="title-screen__foot">
        <span>Season 5 · Confidential Gaming · Powered by <b>Zama FHEVM</b></span>
        <span className="title-screen__disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</span>
      </div>
    </div>
  );
}
