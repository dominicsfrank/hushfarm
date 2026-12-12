"use client";
/** Dark-wood + gold HUD overlay laid out per the Hushfarm UI spec. */
import Image from "next/image";
import { useEffect, useState } from "react";
import { Crop, CROPS, DAYS_PER_SEASON, Defense, DEFENSES, formatClock, MIDNIGHT, PHASE_INFO, type Phase, refreshRivals, reportVisitors, type Tool, useGame, WAKE } from "@/game/store";
import { farmerName, type Rival, RIVAL_FARM, useChain } from "@/web3/chain";
import { FARMS, type FarmId, farmArrival, HOME_DOOR, PEDDLER_SPOT, SHIPPING_BIN, STORE_COUNTER } from "@/game/world";
import { runtime } from "@/three/shared";
import { type AssetName, previewUrl } from "@/three/assets";
import { Gold, ICONS, PixelIcon, withCoins } from "./PixelIcon";
import { MapModal, Minimap, PinChip } from "./MapView";
import { MilkingPanel } from "./MilkingPanel";
import { LifeShop } from "./LifeShop";
import { OUTFITS, revealCusdt, RIDES, useLife } from "@/game/life";
import { cropPrice, PEDDLER, useProgress } from "@/game/progress";
import { FarmOffice, LevelChip, LevelUpCard } from "./FarmOffice";
import { ChainPanel, VerifyPanel } from "./ChainPanel";
import { Logo } from "./StartScreen";

/** Head-and-shoulders crop of the BlockImagine preview render, so portraits match the 3D model. */
function Portrait({ name, size }: { name: AssetName; size: number }) {
  return <span className="portrait" style={{ width: size, height: size, backgroundImage: `url(${previewUrl(name)})` }} />;
}

export function Hud() {
  const cutscene = useGame((s) => s.cutscene);
  if (cutscene) return null; // the cinematic overlay takes over
  return (
    <div className="hud hud--enter">
      {/* two stacked columns, so panels can never overlap each other */}
      <div className="hud-left">
        <Logo size="sm" />
        <StatusCard />
        <ActionsPanel />
      </div>
      <div className="hud-right">
        <TopRight />
        <RightPanel />
        <ChainPanel />
      </div>
      <Hint />
      <Crosshair />
      <WhispersBar />
      <RaidProgress />
      <ContextPanel />
      <MilkingPanel />
      <PinChip />
      <Minimap />
      <MapModal />
      <GazetteModal />
      <VerifyPanel />
      <LifeShop />
      <PeddlerPanel />
      <FarmOffice />
      <LevelUpCard />
    </div>
  );
}

/** Which interaction spots the farmer is standing next to (polled, cheap). */
function useNear() {
  const [near, setNear] = useState({ home: false, bin: false, store: false, peddler: false });
  useEffect(() => {
    const id = setInterval(() => {
      const p = runtime.player;
      const d = ([x, z]: [number, number]) => Math.hypot(p.x - x, p.z - z);
      // anywhere in the front yard counts as home, including where you wake up: back to bed needs no walk
      const next = { home: d(HOME_DOOR) < 12, bin: d(SHIPPING_BIN) < 3.2, store: d(STORE_COUNTER) < 5, peddler: d(PEDDLER_SPOT) < 4.5 };
      setNear((n) => (n.home === next.home && n.bin === next.bin && n.store === next.store && n.peddler === next.peddler ? n : next));
    }, 300);
    return () => clearInterval(id);
  }, []);
  return near;
}

/** Harvest-Moon style status card: time of day, date, gold, the day's progress and the sleep button. */
function StatusCard() {
  const season = useGame((s) => s.season);
  const day = useGame((s) => s.day);
  const festival = useGame((s) => !!s.festival);
  const gold = useGame((s) => s.gold);
  const phase = useGame((s) => s.phase);
  const clock = useGame((s) => Math.floor(s.clock / 10) * 10); // re-render every 10 in-game minutes
  const paused = useGame((s) => s.paused);
  const near = useNear();
  const pct = ((clock - WAKE) / (MIDNIGHT - WAKE)) * 100;
  return (
    <div className={`panel status status--${phase.toLowerCase()}`}>
      <div className="status__row">
        <span className="status__time">{PHASE_ICON[phase]} {formatClock(clock)}</span>
        <span className="status__gold"><Gold amount={gold} size={16} /></span>
      </div>
      <div className="status__row status__row--sub">
        <span>{PHASE_INFO[phase].title}</span>
        <span>S{season} · Day {day}/{DAYS_PER_SEASON}</span>
      </div>
      <div className="status__bar"><i style={{ width: `${pct}%` }} /></div>
      <div className="status__row status__row--level">
        <LevelChip compact />
        <button className="mini-btn mini-btn--office" onClick={() => useProgress.getState().openOffice()} title="Season goals, land, tractor, farmhands, co-op">📜 Farm Office</button>
      </div>
      <div className="status__row status__row--btns">
        <button className="mini-btn" title={paused ? "Resume" : "Pause"} onClick={() => useGame.getState().togglePause()}>{paused ? "▶" : "❚❚"}</button>
        <button className="mini-btn" title="Skip one hour (demo)" onClick={() => useGame.getState().skipHour()}>⏩</button>
        <button
          className={`mini-btn mini-btn--sleep ${near.home ? "" : "mini-btn--off"}`}
          title={near.home ? "Go to bed and end the day" : "Walk to your front door to sleep"}
          onClick={() => near.home && useGame.getState().sleep()}
        >
          🛏 Sleep
        </button>
      </div>
      {day <= DAYS_PER_SEASON && !festival && <ToFestival day={day} />}
    </div>
  );
}

/**
 * A night raid's one real wait (about 15 s on Sepolia), shown as what is happening: the dig queues behind your
 * earlier moves, goes out, lands in a block where Zama resolves it on ciphertext, then is decrypted for you alone.
 */
const RAID_STEPS = [
  { icon: "⏳", label: "Queued", note: "behind your earlier moves" },
  { icon: "📨", label: "Sent", note: "your dig leaves the browser" },
  { icon: "🧮", label: "In a block", note: "Zama resolves it on ciphertext" },
  { icon: "🔓", label: "Decrypting", note: "for your key alone" },
];
function RaidProgress() {
  const waiting = useGame((s) => s.raidWaiting);
  const mode = useChain((s) => s.mode);
  const tx = useChain((s) => s.txs.find((t) => t.label.startsWith("Raid")));
  const [since, setSince] = useState(0);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!waiting) return;
    setSince(Date.now());
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [waiting]);
  if (!waiting || mode !== "onchain") return null;
  const at = !tx || tx.state === "encrypting" ? 0 : tx.state === "sending" ? (tx.hash ? 2 : 1) : tx.state === "confirmed" || tx.state === "decrypting" ? 3 : 4;
  return (
    <div className="panel raid-progress" role="status" aria-live="polite">
      <div className="raid-progress__head">
        <span>⛏ Digging in the dark</span>
        <span className="raid-progress__secs">{since ? Math.max(0, Math.round((Date.now() - since) / 1000)) : 0}s</span>
      </div>
      <ol className="raid-progress__steps">
        {RAID_STEPS.map((st, i) => (
          <li key={st.label} className={i < at ? "done" : i === at ? "now" : ""}>
            <b>{i < at ? "✓" : st.icon}</b>
            <span>{st.label}</span>
            <small>{st.note}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Sleep through the rest of the week to the festival (two clicks, so it never happens by accident). */
function ToFestival({ day }: { day: number }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);
  const nights = DAYS_PER_SEASON - day + 1;
  return (
    <button
      className={`mini-btn mini-btn--festival ${sure ? "mini-btn--sure" : ""}`}
      title="Sleep through the rest of the week: each night still runs (onchain, a real transaction), your field is tended, and the Harvest Festival opens"
      onClick={() => (sure ? useGame.getState().skipToFestival() : setSure(true))}
    >
      {sure ? `⏩ Sleep ${nights} night${nights > 1 ? "s" : ""}? Click again` : "🎉 Skip to the festival"}
    </button>
  );
}

const PHASE_ICON: Record<Phase, string> = { DAY: "☀️", DUSK: "🌇", NIGHT: "🌙", MORNING: "🌅" };

/** Confidential balance: encrypted until you choose to decrypt it (a user decryption in the real dapp). */
function CusdtBalance() {
  const cusdt = useGame((s) => s.cusdt);
  const [shown, setShown] = useState(false);
  return (
    <button className="wallet__net wallet__cusdt" onClick={() => { if (!shown) revealCusdt(); setShown(!shown); }} title="Confidential token: click to decrypt">
      {shown ? `${cusdt.toLocaleString("en-US")} cUSDT` : "🔒 ••• cUSDT"}
    </button>
  );
}

function TopRight() {
  const mode = useGame((s) => s.cameraMode);
  const setMode = useGame((s) => s.setCameraMode);
  const look = useLife((s) => OUTFITS.find((o) => o.id === s.outfit)?.model ?? "farmer");
  const news = useLife((s) => !!s.need || s.awaitingThanks > 0);
  // onchain you are the farmer other players see in versus (named after your address)
  const me = useChain((s) => (s.mode === "onchain" ? s.address : null));
  return (
    <div className="topright">
      <div className="panel wallet">
        <Portrait name={look} size={38} />
        <div className="wallet__id">
          <div className="wallet__name">
            {me ? farmerName(me) : "FarmerNeo.eth"}
            {me && <i className="dot" title="Live on Sepolia" />}
          </div>
          <div className="wallet__addr" title={me ?? undefined}>{me ? `${me.slice(0, 6)}…${me.slice(-4)}` : "practice"}</div>
          <CusdtBalance />
        </div>
      </div>
      <button className={`wallet__shop ${news ? "wallet__shop--news" : ""}`} onClick={() => useLife.getState().openShop()} title="cUSDT shop: look, house paint, rides, love, family">
        <PixelIcon sprite={ICONS.heart} size={14} />
        Shop
      </button>
      <div className="seg" title="Press V to switch view">
        <button className={mode === "iso" ? "on" : ""} onClick={() => setMode("iso")}>Isometric</button>
        <button className={mode === "tps" ? "on" : ""} onClick={() => setMode("tps")}>3rd-Person</button>
        <button className={mode === "fps" ? "on" : ""} onClick={() => setMode("fps")}>1st-Person</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- left panel */

const toolLive = (t: Tool, phase: Phase) => (t === "steal" ? phase === "NIGHT" : phase !== "NIGHT");

function ActionsPanel() {
  const phase = useGame((s) => s.phase);
  const tool = useGame((s) => s.tool);
  const setTool = useGame((s) => s.setTool);
  const cards: { id: Tool; title: string; sub: string; icon: keyof typeof ICONS }[] = [
    { id: "farm", title: "Farm Work", sub: "Plant · Water · Harvest", icon: "seedBag" },
    { id: "trap", title: "Hide a Trap", sub: "(Encrypted)", icon: "scarecrow" },
    { id: "steal", title: "Night Raid", sub: "One per night", icon: "thief" },
  ];
  return (
    <div className="panel actions">
      {cards.map((c) => {
        const live = toolLive(c.id, phase);
        return (
          <div key={c.id} className="action-wrap">
            <button
              className={`action-card ${tool === c.id && live ? "action-card--active" : ""} ${live ? "" : "action-card--idle"}`}
              onClick={() => live && setTool(c.id)}
              title={live ? "" : c.id === "steal" ? "Only after 20:00" : "Not at night"}
            >
              <PixelIcon sprite={ICONS[c.icon]} size={30} className="action-card__icon" />
              <span className="action-card__text">
                <b>{c.title}</b>
                <small>{c.sub}</small>
              </span>
              <PixelIcon sprite={ICONS.lock} size={14} className="action-card__lock" />
            </button>
            {live && tool === c.id && <ToolOptions tool={c.id} />}
          </div>
        );
      })}
      <Rucksack />
    </div>
  );
}

function ToolOptions({ tool }: { tool: Tool }) {
  const seed = useGame((s) => s.seed);
  const seeds = useGame((s) => s.seeds);
  const defense = useGame((s) => s.defense);
  const traps = useGame((s) => s.traps);
  const raidUsed = useGame((s) => s.raidUsed);
  if (tool === "farm")
    return (
      <div className="chips">
        <Chip on={seed === Crop.Carrot} onClick={() => useGame.getState().setSeed(Crop.Carrot)} icon={ICONS.carrot} label={`Carrot ×${seeds[Crop.Carrot]}`} />
        <Chip on={seed === Crop.Pumpkin} onClick={() => useGame.getState().setSeed(Crop.Pumpkin)} icon={ICONS.pumpkin} label={`Pumpkin ×${seeds[Crop.Pumpkin]}`} />
        <Chip on={seed === Crop.Golden} disabled={!seeds[Crop.Golden]} onClick={() => useGame.getState().setSeed(Crop.Golden)} icon={ICONS.golden} label={seeds[Crop.Golden] ? "Golden ×1" : "Golden used"} gold />
      </div>
    );
  if (tool === "trap")
    return (
      <div className="chips">
        <Chip on={defense === Defense.Scarecrow} onClick={() => useGame.getState().setDefense(Defense.Scarecrow)} icon={ICONS.scarecrow} label={`Scarecrow ×${traps[Defense.Scarecrow]}`} />
        <Chip on={defense === Defense.GuardDog} onClick={() => useGame.getState().setDefense(Defense.GuardDog)} icon={ICONS.dog} label={`Guard Dog ×${traps[Defense.GuardDog]}`} />
        <Chip on={defense === Defense.Decoy} onClick={() => useGame.getState().setDefense(Defense.Decoy)} icon={ICONS.decoy} label={`Decoy ×${traps[Defense.Decoy]}`} />
      </div>
    );
  return <div className="chips chips--note">{raidUsed ? "Raid submitted. Await your private result." : "Walk to a neighbour's farm and click one plot."}</div>;
}

/** What you're carrying, plus the shipping bin button when you stand next to it. */
function Rucksack() {
  const water = useGame((s) => s.water);
  const canSize = useProgress((s) => s.canSize);
  const driving = useProgress((s) => s.driving);
  const bag = useGame((s) => s.bag);
  const shipping = useGame((s) => s.shipping);
  const near = useNear();
  const milk = useGame((s) => s.milkBag.length);
  const milkBinned = useGame((s) => s.milkShipped.length);
  const eggs = useGame((s) => s.eggBag);
  const eggsBinned = useGame((s) => s.eggShipped);
  const carried = bag[Crop.Carrot] + bag[Crop.Pumpkin] + bag[Crop.Golden] + milk + eggs;
  const binned = shipping[Crop.Carrot] + shipping[Crop.Pumpkin] + shipping[Crop.Golden] + milkBinned + eggsBinned;
  return (
    <div className="rucksack">
      <div className="rucksack__row">
        <span>💧 Watering can</span>
        <b className={water === 0 ? "rucksack__empty" : ""}>{water}/{canSize}</b>
      </div>
      <div className="can-meter"><i style={{ width: `${(water / canSize) * 100}%` }} /></div>
      {water < canSize && (
        <button className="mini-btn mini-btn--wide" onClick={() => useGame.getState().goRefill()}>
          {water === 0 ? "Empty! Fill it at the well" : "Fill at the well"}
        </button>
      )}
      <div className="rucksack__row">
        <span>🧺 Rucksack</span>
        <b>🥕{bag[Crop.Carrot]} 🎃{bag[Crop.Pumpkin]} ⭐{bag[Crop.Golden]} 🥛{milk}{eggs ? ` 🥚${eggs}` : ""}</b>
      </div>
      <RideButton />
      {driving && (
        <button className="mini-btn mini-btn--wide" onClick={() => useProgress.getState().toggleDrive()}>
          🚜 Climb down from the tractor (T)
        </button>
      )}
      {binned > 0 && <div className="rucksack__note">{binned} crop{binned > 1 ? "s" : ""} in the bin · sold overnight</div>}
      <button className="mini-btn mini-btn--wide" disabled={!near.bin || !carried} onClick={() => useGame.getState().shipBag()}>
        {near.bin ? "Ship everything" : "Shipping bin is by your porch"}
      </button>
    </div>
  );
}

/** Hop on / off your bike or scooter (also the R key). */
function RideButton() {
  const rides = useLife((s) => s.rides);
  const riding = useLife((s) => s.riding);
  const parked = useLife((s) => s.parked);
  const which = riding ?? parked ?? (rides.scooter ? "scooter" : rides.bike ? "bike" : null);
  if (!which) return null;
  return (
    <button className="mini-btn mini-btn--wide" onClick={() => useLife.getState().toggleRide()}>
      <PixelIcon sprite={ICONS[which === "bike" ? "bike" : "scooter"]} size={14} /> {riding ? `Get off the ${RIDES[which].name.split(" ").pop()?.toLowerCase()}` : `Ride the ${RIDES[which].name.split(" ").pop()?.toLowerCase()} (R)`}
    </button>
  );
}

function Chip({ on, onClick, icon, label, disabled, gold }: { on: boolean; onClick: () => void; icon: (typeof ICONS)[keyof typeof ICONS]; label: string; disabled?: boolean; gold?: boolean }) {
  return (
    <button className={`chip ${on ? "chip--on" : ""} ${gold ? "chip--gold" : ""}`} disabled={disabled} onClick={onClick}>
      <PixelIcon sprite={icon} size={18} />
      {label}
    </button>
  );
}

/** Pops up next to the General Store counter: seeds and traps for gold. */
function ContextPanel() {
  const near = useNear();
  const gold = useGame((s) => s.gold);
  if (!near.store) return null;
  const buy = useGame.getState();
  return (
    <div className="panel shop">
      <h2 className="panel__title">General Store</h2>
      <div className="shop__grid">
        {([Crop.Carrot, Crop.Pumpkin] as const).map((c) => (
          <button key={c} className="shop__item" disabled={gold < CROPS[c].seedCost} onClick={() => buy.buySeed(c)}>
            <PixelIcon sprite={c === Crop.Carrot ? ICONS.carrot : ICONS.pumpkin} size={22} />
            <span>{CROPS[c].name} seeds<small>ripe in {CROPS[c].days} days</small></span>
            <b><Gold amount={CROPS[c].seedCost} /></b>
          </button>
        ))}
        {([Defense.Scarecrow, Defense.GuardDog, Defense.Decoy] as const).map((d) => (
          <button key={d} className="shop__item" disabled={gold < DEFENSES[d].cost} onClick={() => buy.buyTrap(d)}>
            <PixelIcon sprite={d === Defense.Scarecrow ? ICONS.scarecrow : d === Defense.GuardDog ? ICONS.dog : ICONS.decoy} size={22} />
            <span>{DEFENSES[d].name}<small>hidden trap</small></span>
            <b><Gold amount={DEFENSES[d].cost} /></b>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The travelling peddler (day 5), when you stand by his stall. */
function PeddlerPanel() {
  const near = useNear();
  const here = useProgress((s) => s.peddler);
  const bought = useProgress((s) => s.bought);
  const gold = useGame((s) => s.gold);
  if (!here || !near.peddler) return null;
  return (
    <div className="panel shop">
      <h2 className="panel__title">Travelling Peddler</h2>
      <div className="shop__grid">
        {PEDDLER.map((it) => {
          const gone = it.once && bought.includes(it.id);
          return (
            <button key={it.id} className="shop__item" disabled={gone || gold < it.price} onClick={() => useProgress.getState().buyFromPeddler(it.id)}>
              <PixelIcon sprite={it.id === "dog" ? ICONS.dog : it.id === "seeds" ? ICONS.seedBag : ICONS.golden} size={22} />
              <span>{it.name}<small>{gone ? "sold out" : it.note}</small></span>
              <b><Gold amount={it.price} /></b>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The morning paper: what happened overnight, decrypted just for you. */
function GazetteModal() {
  const g = useGame((s) => s.gazette);
  if (!g) return null;
  return (
    <div className="gazette-backdrop">
      <div className="gazette">
        <div className="gazette__mast">The Hushfarm Gazette</div>
        <div className="gazette__date">Season {g.season} · Day {g.day} of {DAYS_PER_SEASON}</div>
        <ul>
          {g.lines.map((l, i) => <li key={i}><Rich text={l} /></li>)}
        </ul>
        <div className="gazette__rumor"><b>Village gossip</b><Rich text={g.rumor} /></div>
        <button className="big-btn" onClick={() => useGame.getState().closeGazette()}>Start the day</button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- right panel */

const STATUS: Record<Phase, string> = { DAY: "Tending fields…", DUSK: "Hiding traps…", NIGHT: "Asleep? 💤", MORNING: "At the market" };

function RightPanel() {
  const phase = useGame((s) => s.phase);
  const prices = useGame((s) => s.prices);
  const marketDay = useProgress((s) => s.marketDay);
  const teleport = useGame((s) => s.teleport);
  const lent = useChain((s) => (s.mode === "onchain" && s.play === "versus" && s.rival ? RIVAL_FARM : null));
  // in versus, the mill farm is lent to the rival you picked: it is listed under Real farmers
  const opponents = FARMS.filter((f) => f.id !== "player" && f.id !== lent);
  const goTo = (id: FarmId) => teleport(farmArrival(id));
  return (
    <>
      <RivalList />
      <div className="panel opponents">
        <h2 className="panel__title">Neighbours</h2>
        {opponents.map((f) => (
          <button key={f.id} className="opponent" onClick={() => goTo(f.id)} title="Teleport to this farm">
            <Portrait name={f.avatar} size={30} />
            <span className="opponent__info">
              <b>{f.owner}</b>
              <small>{f.direction} · {STATUS[phase]}</small>
            </span>
            <span className="opponent__go">➜</span>
          </button>
        ))}
        <button className="opponent opponent--home" onClick={() => goTo("player")}>
          <span className="opponent__info"><b>Back home</b></span>
          <span className="opponent__go">⌂</span>
        </button>
      </div>
      <div className="panel market">
        <h2 className="panel__title">Market</h2>
        <div className="price price--gold"><PixelIcon sprite={ICONS.golden} size={18} />Golden Crop: <b><Gold amount={600} /></b></div>
        <div className={`price ${marketDay?.crop === Crop.Pumpkin ? "price--boost" : ""}`}><PixelIcon sprite={ICONS.pumpkin} size={18} />Pumpkin: <b><Gold amount={cropPrice(Crop.Pumpkin, prices)} /></b></div>
        <div className={`price ${marketDay?.crop === Crop.Carrot ? "price--boost" : ""}`}><PixelIcon sprite={ICONS.carrot} size={18} />Carrot: <b><Gold amount={cropPrice(Crop.Carrot, prices)} /></b></div>
        <div className="score">{marketDay ? "📣 Market Day: 1.8× today!" : "this week's village prices"}</div>
      </div>
    </>
  );
}

/** Versus: real farmers growing right now. Picking one lends them the mill farm for the night: walk there and dig. */
function RivalList() {
  const mode = useChain((s) => s.mode);
  const play = useChain((s) => s.play);
  const rivals = useChain((s) => s.rivals);
  const rival = useChain((s) => s.rival);
  const phase = useGame((s) => s.phase);
  const on = mode === "onchain" && play === "versus";
  useEffect(() => {
    if (!on) return;
    refreshRivals();
    reportVisitors();
    const id = setInterval(reportVisitors, 60_000); // rivals raid on their own nights
    return () => clearInterval(id);
  }, [on]);
  if (!on) return null;
  const pick = (r: Rival) => {
    useChain.setState({ rival: r });
    useGame.getState().teleport(farmArrival(RIVAL_FARM));
    useGame
      .getState()
      .whisper(
        phase === "NIGHT"
          ? `You crept onto __${r.name}__'s farm. Dig up one bed with a sprout: their crop and trap are their secret.`
          : `__${r.name}__'s farm is by the mill tonight. Come back after dark to raid it.`,
        "system",
      );
  };
  return (
    <div className="panel opponents rivals">
      <h2 className="panel__title">
        Real farmers{" "}
        <button className="mini-btn" title="Look again" onClick={refreshRivals}>
          ↻
        </button>
      </h2>
      {rivals.length === 0 && <small className="rivals__empty">Nobody else is growing right now. Your farm is open to raids too.</small>}
      {rivals.slice(0, 6).map((r) => (
        <button key={r.address} className={`opponent ${rival?.address === r.address ? "opponent--on" : ""}`} onClick={() => pick(r)} title={r.address}>
          <span className="opponent__info">
            <b>
              {r.name} <small>{r.address.slice(0, 6)}</small>
            </b>
            <small>
              {r.resident ? "test farm" : "real player"} · {r.planted.filter((d) => d > 0).length} sprouts
            </small>
          </span>
          <span className="opponent__go">{phase === "NIGHT" ? "Raid" : "Visit"}</span>
        </button>
      ))}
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
  const live = tool && toolLive(tool, phase);
  return (
    <div className="hint" title="WASD move · Shift run · V camera · Scroll zoom">
      {PHASE_INFO[phase].hint} <span>· {live ? "click a bed to act" : "explore the village"}</span>
    </div>
  );
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|__[^_]+__)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") ? <em key={i} className="hl-gold">{withCoins(p.slice(2, -2))}</em> : p.startsWith("__") ? <em key={i} className="hl-name">{p.slice(2, -2)}</em> : <span key={i}>{withCoins(p)}</span>,
      )}
    </>
  );
}

function WhispersBar() {
  const whispers = useGame((s) => s.whispers);
  return (
    <div className="whispers-wrap">
      <div className="panel whispers">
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
          <Image src="/brand/zama/zama-z-yellow.svg" alt="" width={18} height={18} />
          <Image src="/brand/zama/zama-logo-white.svg" alt="Zama" width={62} height={12} />
        </span>
        <b>FHEVM</b>
      </a>
    </div>
  );
}
