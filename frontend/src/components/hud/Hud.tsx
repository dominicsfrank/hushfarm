"use client";
/** Dark-wood + gold HUD overlay laid out per the Hushfarm UI spec. */
import Image from "next/image";
import { useEffect, useState } from "react";
import { Crop, Defense, PHASE_INFO, PHASE_SECONDS, type Phase, type Tool, useGame } from "@/game/store";
import { FARM_BY_ID, FARMS, type FarmId } from "@/game/world";
import { type AssetName, previewUrl } from "@/three/assets";
import { ICONS, PixelIcon } from "./PixelIcon";
import { Logo } from "./StartScreen";

/** Head-and-shoulders crop of the BlockImagine preview render, so portraits match the 3D model. */
function Portrait({ name, size }: { name: AssetName; size: number }) {
  return <span className="portrait" style={{ width: size, height: size, backgroundImage: `url(${previewUrl(name)})` }} />;
}

export function Hud() {
  return (
    <div className="hud hud--enter">
      <TopLeft />
      <PhaseBanner />
      <TopRight />
      <ActionsPanel />
      <RightPanel />
      <Hint />
      <Crosshair />
      <WhispersBar />
    </div>
  );
}

function TopLeft() {
  const season = useGame((s) => s.season);
  const day = useGame((s) => s.day);
  return (
    <div className="hud-topleft">
      <Logo size="sm" />
      <div className="pill">Season {season} | Day {day}</div>
    </div>
  );
}

const PHASE_ICON: Record<Phase, string> = { DAY: "☀️", DUSK: "🌇", NIGHT: "🌙", MORNING: "🌅" };

function PhaseBanner() {
  const phase = useGame((s) => s.phase);
  const endsAt = useGame((s) => s.phaseEndsAt);
  const paused = useGame((s) => s.paused);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const pct = Math.min(100, (left / PHASE_SECONDS) * 100);
  return (
    <div className={`phase-banner phase-banner--${phase.toLowerCase()}`}>
      <div className="phase-banner__ribbon">
        <span className="phase-banner__icon">{PHASE_ICON[phase]}</span>
        <span className="phase-banner__title">{PHASE_INFO[phase].title}</span>
      </div>
      <div className="phase-banner__meta">
        <div className="phase-banner__bar"><i style={{ width: `${pct}%` }} /></div>
        <span className="phase-banner__time">{paused ? "paused" : `0:${String(left).padStart(2, "0")}`}</span>
        <button className="mini-btn" title={paused ? "Resume" : "Pause"} onClick={() => useGame.getState().togglePause()}>{paused ? "▶" : "❚❚"}</button>
        <button className="mini-btn" title="Skip to next phase (demo)" onClick={() => useGame.getState().skipPhase()}>⏭</button>
      </div>
    </div>
  );
}

function TopRight() {
  const mode = useGame((s) => s.cameraMode);
  const setMode = useGame((s) => s.setCameraMode);
  return (
    <div className="hud-topright">
      <div className="panel wallet">
        <Portrait name="farmer" size={38} />
        <div>
          <div className="wallet__name">FarmerNeo.eth <i className="dot" /></div>
          <div className="wallet__net">Zama · Sepolia Testnet</div>
        </div>
      </div>
      <div className="seg" title="Press V to switch view">
        <button className={mode === "iso" ? "on" : ""} onClick={() => setMode("iso")}>Isometric</button>
        <button className={mode === "tps" ? "on" : ""} onClick={() => setMode("tps")}>3rd-Person</button>
        <button className={mode === "fps" ? "on" : ""} onClick={() => setMode("fps")}>1st-Person</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- left panel */

const TOOL_PHASE: Record<Tool, Phase> = { plant: "DAY", trap: "DUSK", steal: "NIGHT" };

function ActionsPanel() {
  const phase = useGame((s) => s.phase);
  const tool = useGame((s) => s.tool);
  const setTool = useGame((s) => s.setTool);
  const cards: { id: Tool; title: string; sub: string; icon: keyof typeof ICONS }[] = [
    { id: "plant", title: "Plant Seed", sub: "(Encrypted)", icon: "seedBag" },
    { id: "trap", title: "Place Trap", sub: "(Scarecrow/Dog)", icon: "scarecrow" },
    { id: "steal", title: "Steal from", sub: "Neighbor", icon: "thief" },
  ];
  return (
    <div className="panel actions">
      <h2 className="panel__title">Secret Actions</h2>
      {cards.map((c) => {
        const live = TOOL_PHASE[c.id] === phase;
        return (
          <div key={c.id} className="action-wrap">
            <button
              className={`action-card ${tool === c.id && live ? "action-card--active" : ""} ${live ? "" : "action-card--idle"}`}
              onClick={() => live && setTool(c.id)}
              title={live ? "" : `Available during ${TOOL_PHASE[c.id]}`}
            >
              <PixelIcon sprite={ICONS[c.icon]} size={44} className="action-card__icon" />
              <span className="action-card__text">
                <b>{c.title}</b>
                <small>{c.sub}</small>
              </span>
              <PixelIcon sprite={ICONS.lock} size={20} className="action-card__lock" />
            </button>
            {live && tool === c.id && <ToolOptions tool={c.id} />}
          </div>
        );
      })}
    </div>
  );
}

function ToolOptions({ tool }: { tool: Tool }) {
  const seed = useGame((s) => s.seed);
  const defense = useGame((s) => s.defense);
  const goldenPlanted = useGame((s) => s.goldenPlanted);
  const raidUsed = useGame((s) => s.raidUsed);
  if (tool === "plant")
    return (
      <div className="chips">
        <Chip on={seed === Crop.Carrot} onClick={() => useGame.getState().setSeed(Crop.Carrot)} icon={ICONS.carrot} label="Carrot" />
        <Chip on={seed === Crop.Pumpkin} onClick={() => useGame.getState().setSeed(Crop.Pumpkin)} icon={ICONS.pumpkin} label="Pumpkin" />
        <Chip on={seed === Crop.Golden} disabled={goldenPlanted} onClick={() => useGame.getState().setSeed(Crop.Golden)} icon={ICONS.golden} label={goldenPlanted ? "Used" : "Golden ×1"} gold />
      </div>
    );
  if (tool === "trap")
    return (
      <div className="chips">
        <Chip on={defense === Defense.Scarecrow} onClick={() => useGame.getState().setDefense(Defense.Scarecrow)} icon={ICONS.scarecrow} label="Scarecrow" />
        <Chip on={defense === Defense.GuardDog} onClick={() => useGame.getState().setDefense(Defense.GuardDog)} icon={ICONS.dog} label="Guard Dog" />
        <Chip on={defense === Defense.Decoy} onClick={() => useGame.getState().setDefense(Defense.Decoy)} icon={ICONS.decoy} label="Decoy" />
      </div>
    );
  return <div className="chips chips--note">{raidUsed ? "Raid submitted. Await your private result." : "1 raid left tonight · walk to a neighbour and click a plot"}</div>;
}

function Chip({ on, onClick, icon, label, disabled, gold }: { on: boolean; onClick: () => void; icon: (typeof ICONS)[keyof typeof ICONS]; label: string; disabled?: boolean; gold?: boolean }) {
  return (
    <button className={`chip ${on ? "chip--on" : ""} ${gold ? "chip--gold" : ""}`} disabled={disabled} onClick={onClick}>
      <PixelIcon sprite={icon} size={18} />
      {label}
    </button>
  );
}

/* --------------------------------------------------------- right panel */

const STATUS: Record<Phase, string> = { DAY: "Planting…", DUSK: "Hiding traps…", NIGHT: "Asleep? 💤", MORNING: "At the market" };

function RightPanel() {
  const phase = useGame((s) => s.phase);
  const prices = useGame((s) => s.prices);
  const score = useGame((s) => s.score);
  const teleport = useGame((s) => s.teleport);
  const opponents = FARMS.filter((f) => f.id !== "player");
  const goTo = (id: FarmId) => {
    const [cx, cz] = FARM_BY_ID[id].center;
    teleport([cx, cz + 11.5]);
  };
  return (
    <div className="hud-right">
      <div className="panel opponents">
        <h2 className="panel__title">Opponent Farms (AI)</h2>
        {opponents.map((f) => (
          <button key={f.id} className="opponent" onClick={() => goTo(f.id)} title="Teleport to this farm">
            <Portrait name={f.avatar} size={46} />
            <span className="opponent__info">
              <b>{f.owner}</b>
              <small>{f.direction} · {STATUS[phase]}</small>
            </span>
            <span className="opponent__go">➜</span>
          </button>
        ))}
        <button className="opponent opponent--home" onClick={() => teleport([0, 11.5])}>
          <span className="opponent__info"><b>Back home</b></span>
          <span className="opponent__go">⌂</span>
        </button>
      </div>
      <div className="panel market">
        <h2 className="panel__title">Market Prices (Aggregate)</h2>
        <div className="price price--gold"><PixelIcon sprite={ICONS.golden} size={18} />Golden Crop: <b>{prices.golden ?? "???"} Zama</b></div>
        <div className="price"><PixelIcon sprite={ICONS.pumpkin} size={18} />Pumpkin: <b>{prices.pumpkin} Zama</b></div>
        <div className="price"><PixelIcon sprite={ICONS.carrot} size={18} />Carrot: <b>{prices.carrot} Zama</b></div>
        <div className="score">Sealed score: <b>{score}</b></div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- bottom */

/** Centre crosshair + mouse-lock prompt for the GTA-style and first-person cameras. */
function Crosshair() {
  const mode = useGame((s) => s.cameraMode);
  const hovered = useGame((s) => s.hovered);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const on = () => setLocked(!!document.pointerLockElement);
    document.addEventListener("pointerlockchange", on);
    return () => document.removeEventListener("pointerlockchange", on);
  }, []);
  if (mode === "iso") return null;
  return (
    <>
      <div className={`crosshair ${hovered ? "crosshair--on" : ""}`} />
      {!locked && <div className="lock-prompt">Click to look around · Esc to release · V switch view</div>}
    </>
  );
}

function Hint() {
  const phase = useGame((s) => s.phase);
  const tool = useGame((s) => s.tool);
  const live = tool && TOOL_PHASE[tool] === phase;
  return (
    <div className="hint">
      <b>{PHASE_INFO[phase].hint}</b>
      <span>{live ? "Click a bed to walk there and act" : "Explore the village"} · WASD move · Shift run · V camera · Scroll zoom</span>
    </div>
  );
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|__[^_]+__)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") ? <em key={i} className="hl-gold">{p.slice(2, -2)}</em> : p.startsWith("__") ? <em key={i} className="hl-name">{p.slice(2, -2)}</em> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

function WhispersBar() {
  const whispers = useGame((s) => s.whispers);
  return (
    <div className="whispers-wrap">
      <div className="panel whispers">
        <div className="whispers__tab">Daily Whispers &amp; Events</div>
        <ul>
          {whispers.slice(0, 3).map((w) => (
            <li key={w.id} className={`whisper whisper--${w.kind}`}>
              <span className="whisper__star">★</span>
              <Rich text={w.text} />
            </li>
          ))}
        </ul>
      </div>
      <a className="panel zama-badge" href="https://www.zama.org" target="_blank" rel="noreferrer" title="Zama — Fully Homomorphic Encryption">
        <small>Powered by</small>
        <span className="zama-badge__logo">
          {/* official assets from the Zama brand kit (zama.org/zama-brand-kit) */}
          <Image src="/brand/zama/zama-z-yellow.svg" alt="" width={26} height={26} />
          <Image src="/brand/zama/zama-logo-white.svg" alt="Zama" width={92} height={17} />
        </span>
        <b>FHEVM</b>
      </a>
    </div>
  );
}
