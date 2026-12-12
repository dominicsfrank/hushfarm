"use client";
/**
 * Loading screen (while GLBs stream in) and title screen (over the live,
 * slowly orbiting 3D village). Both share the Hushfarm logo.
 */
import { useEffect, useRef, useState } from "react";
import { useProgress } from "@react-three/drei";
import { useProgress as useFarm } from "@/game/progress";
import { OnchainStatus, useOnchainPlay, verifySample } from "./ChainPanel";
import { loadFhevm, ONCHAIN_READY, useChain, VERSUS_READY } from "@/web3/chain";
import { useGame } from "@/game/store";
import { ICONS, PixelIcon } from "./PixelIcon";
import { applySave, autosave, clearSave, readSave, type Save } from "@/game/save";
import { sfx, type Sfx, unlockAudio } from "@/game/audio";
import { HowToPlay } from "./HowToPlay";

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
  return ready ? <TitleScreen /> : <LoadingScreen progress={progress} />;
}

/** `toggle`: a setting rather than a place to go, shown in sprout green with an ON/OFF chip. */
type MenuItem = { label: string; sub: string; disabled?: boolean; sound?: Sfx; toggle?: boolean; act: () => void };

const CIPHER = "#%&$@*+=?/<>";
/**
 * A label that arrives encrypted: random glyphs that resolve, left to right, into the word (the menu "decrypts" once
 * when it opens). Later changes to the text, like Fast season on/off, show at once.
 */
function Decrypt({ text, delay = 0 }: { text: string; delay?: number }) {
  const [shown, setShown] = useState(() => text.replace(/\S/g, () => CIPHER[Math.floor(Math.random() * CIPHER.length)]));
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return setShown(text);
    const start = performance.now() + delay;
    const id = setInterval(() => {
      const p = Math.min(1, Math.max(0, (performance.now() - start) / 420));
      const upTo = Math.floor(p * text.length);
      setShown([...text].map((ch, i) => (i < upTo || ch === " " ? ch : CIPHER[Math.floor(Math.random() * CIPHER.length)])).join(""));
      if (p >= 1) {
        done.current = true;
        clearInterval(id);
      }
    }, 35);
    return () => clearInterval(id);
  }, [text, delay]);
  return <span aria-label={text}>{shown}</span>;
}
type Dialog = { who: string; pages: string[]; page: number };


/**
 * A console-style title screen (A Short Hike, A Hat in Time): the live village fills the screen, the logo bobs,
 * PRESS ENTER, then a short text menu with a cursor (arrows or mouse, Enter or click). Rules and credits are read
 * out by Oma Hilde in a dialogue box.
 */
function TitleScreen() {
  const [phase, setPhase] = useState<"press" | "menu">("press");
  const [unlocking, setUnlocking] = useState(false);
  // PRESS ENTER TO UNLOCK: the padlock springs open, then the menu decrypts
  const unlock = () => {
    if (unlocking) return;
    unlockAudio(); // this press is the user gesture the browser waits for
    sfx("chest-open", { volume: 0.9 });
    setUnlocking(true);
    setTimeout(() => {
      setPhase("menu");
      sfx("typing", { volume: 0.35, rate: 1.3, duration: 0.85 }); // the menu decrypting, as long as it takes
    }, 380);
  };
  const [sel, setSel] = useState(0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [howto, setHowto] = useState(false);
  const [practice, setPractice] = useState<Save | null>(null);
  useEffect(() => setPractice(readSave("practice")), []);
  const onchain = useOnchainPlay();
  const verifying = useChain((s) => s.verifying);
  const verified = useChain((s) => s.verified);
  const fast = useFarm((s) => s.fastSeason);
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(matchMedia("(pointer: coarse)").matches), []);

  const playPractice = (resume: boolean) => {
    if (resume && practice) {
      applySave(practice);
      useGame.setState({ started: true, lastTick: Date.now() });
    } else {
      clearSave("practice");
      useGame.getState().start();
    }
    autosave("practice");
  };
  const when = (g?: { season?: number; day?: number } | null) => (g ? `Season ${g.season} · Day ${g.day}` : "");
  const pg = practice?.game as { season?: number; day?: number } | undefined;
  const busy = !!onchain.busy;
  const items: MenuItem[] = [
    { label: onchain.busy === "solo" ? "Connecting…" : "Solo", sub: onchain.saved ? `onchain · continue ${when(onchain.saved)}` : "onchain · raid neighbours sealed by encrypted randomness", disabled: !ONCHAIN_READY || busy, act: () => onchain.play("solo") },
    { label: onchain.busy === "versus" ? "Connecting…" : "Versus", sub: VERSUS_READY ? "onchain · raid real players, and they can raid you" : "opens with the next deployment", disabled: !ONCHAIN_READY || !VERSUS_READY || busy, act: () => onchain.play("versus") },
    { label: practice ? "Continue practice" : "Practice", sub: practice ? `offline · ${when(pg)}` : "offline · the same rules, no transactions", disabled: busy, act: () => playPractice(true) },
    ...(practice ? [{ label: "New practice farm", sub: "offline · start a fresh season", disabled: busy, act: () => playPractice(false) }] : []),
    { label: verifying ? "Verifying…" : "Verify a season", sub: "a finished season from Sepolia, no wallet · about 30 s", disabled: !ONCHAIN_READY || verifying || busy, act: () => void verifySample() },
    { label: "How to play", sub: "six short animated cards: what you do, and who sees what", sound: "menu-open", act: () => setHowto(true) },
    { label: "Fast season", toggle: fast, sub: "a day lasts 2 minutes instead of 7 · for a quick look", sound: "ui-click", act: () => useFarm.getState().setFastSeason(!fast) },
    { label: "Credits", sub: "the models, the music and the fonts", sound: "menu-open", act: () => setDialog({ who: "CREDITS", pages: [CREDITS.join(" · ")], page: 0 }) },
  ];

  // the key handler reads the latest menu and cursor through refs, so it is installed once per screen
  const latest = useRef({ items, sel, dialog, howto });
  latest.current = { items, sel, dialog, howto };
  const point = (i: number) => {
    if (i === latest.current.sel) return;
    setSel(i);
    sfx("ui-hover", { volume: 0.6 });
  };
  const move = (d: number) => {
    const { items: list, sel: cur } = latest.current;
    for (let k = 1; k <= list.length; k++) {
      const i = (cur + d * k + list.length) % list.length;
      if (!list[i].disabled) return point(i);
    }
  };
  const choose = (i: number) => {
    const it = latest.current.items[i];
    if (!it) return;
    if (it.disabled) return sfx("ui-error", { volume: 0.7 });
    sfx(it.sound ?? "ui-confirm", { volume: 0.8 });
    it.act();
  };
  const advance = () => {
    const dl = latest.current.dialog;
    if (!dl) return;
    const last = dl.page + 1 >= dl.pages.length;
    sfx(last ? "menu-close" : "ui-click", { volume: 0.7 });
    setDialog(last ? null : { ...dl, page: dl.page + 1 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (verified || latest.current.howto) return; // the Verify panel or How to play has the keyboard
      const { sel: at, dialog: open } = latest.current;
      if (phase === "press") {
        if (e.code === "Enter" || e.code === "Space") {
          e.preventDefault();
          unlock();
        }
        return;
      }
      if (open) {
        if (["Enter", "Space", "Escape"].includes(e.code)) {
          e.preventDefault();
          if (e.code === "Escape") {
            sfx("menu-close", { volume: 0.7 });
            setDialog(null);
          } else advance();
        }
        return;
      }
      if (e.code === "ArrowDown" || e.code === "KeyS") move(1);
      else if (e.code === "ArrowUp" || e.code === "KeyW") move(-1);
      else if (e.code === "Enter" || e.code === "Space") choose(at);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unlock and the menu are read fresh through state and refs
  }, [phase, verified]);

  return (
    <div className={`title-screen title-screen--${phase}`} onClick={() => phase === "press" && unlock()}>
      <div className="title-logo">
        <Logo />
      </div>

      {phase === "press" ? (
        <div className={`title-press ${unlocking ? "title-press--open" : ""}`}>
          <PixelIcon sprite={unlocking ? ICONS.lockOpen : ICONS.lock} size={30} className="title-press__lock" />
          <span>{touch ? "TAP TO UNLOCK" : "PRESS ENTER TO UNLOCK"}</span>
        </div>
      ) : dialog || howto ? null : (
        <div className="title-menu">
          <nav className="title-menu__list" aria-label="Main menu">
            {items.map((it, i) => (
              <button
                key={it.label}
                className={`title-item ${i === sel ? "title-item--sel" : ""} ${it.toggle !== undefined ? "title-item--toggle" : ""}`}
                aria-pressed={it.toggle}
                disabled={it.disabled}
                onMouseEnter={() => !it.disabled && point(i)}
                onFocus={() => setSel(i)}
                onClick={(e) => {
                  e.stopPropagation();
                  setSel(i);
                  choose(i);
                }}
              >
                {i === sel && (
                  <span key={sel} className="title-item__sprout">
                    <PixelIcon sprite={ICONS.sprout} size={26} />
                  </span>
                )}
                <Decrypt text={it.label} delay={i * 60} />
                {it.toggle !== undefined && <span className={`title-chip title-chip--${it.toggle ? "on" : "off"}`}>{it.toggle ? "ON" : "OFF"}</span>}
                {i === sel && <small>{it.sub}</small>}
              </button>
            ))}
          </nav>
          <OnchainStatus busy={busy} quiet />
        </div>
      )}

      {howto && (
        <HowToPlay
          onClose={() => {
            sfx("menu-close", { volume: 0.7 });
            setHowto(false);
          }}
        />
      )}

      {dialog && (
        <div className="title-dialog" onClick={(e) => (e.stopPropagation(), advance())}>
          <div className="title-dialog__who">{dialog.who}</div>
          <p>{dialog.pages[dialog.page]}</p>
          <span className="title-dialog__more">{dialog.page + 1 < dialog.pages.length ? "▼" : "✕"}</span>
        </div>
      )}

      <div className="title-screen__corner">
        <SeasonsProof />
        <span>SEASON 5 · CONFIDENTIAL GAMING · POWERED BY ZAMA FHEVM</span>
        <small>This project is not audited, endorsed or operated by Zama. Use at your own risk.</small>
      </div>
    </div>
  );
}

/** Proof that people really play: seasons finalized on Sepolia, read from the contract's events (links to /verify). */
function SeasonsProof() {
  const [n, setN] = useState<{ finalized: number; started: number } | null>(null);
  useEffect(() => {
    if (!ONCHAIN_READY) return;
    fetch("/api/seasons")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && typeof d.finalized === "number" && setN(d))
      .catch(() => {});
  }, []);
  if (!n || !n.finalized) return null;
  return (
    <a className="title-proof" href="/verify" onClick={(e) => e.stopPropagation()}>
      ✓ {n.finalized} seasons verified onchain · {n.started} played · check one →
    </a>
  );
}
