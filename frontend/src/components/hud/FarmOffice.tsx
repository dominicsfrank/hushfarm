"use client";
/**
 * The Farm Office: season goals, land deeds, the tractor, farmhands and the
 * co-op (contracts + sealed land auction). Everything here is paid in gold;
 * each tab names the FHE operation it will run onchain.
 */
import { useEffect, useState } from "react";
import { goalProgress, goalText, levelDef, LEVELS, MAX_FARMHANDS, type OfficeTab, TRACTOR, UPGRADES, useProgress, WAGE, type Zone } from "@/game/progress";
import { useGame } from "@/game/store";
import { PARCELS } from "@/game/world";
import { Gold, ICONS, PixelIcon } from "./PixelIcon";

const TABS: { id: OfficeTab; label: string; level: number }[] = [
  { id: "goals", label: "Goals", level: 1 },
  { id: "land", label: "Land", level: 2 },
  { id: "upgrades", label: "Upgrades", level: 2 },
  { id: "tractor", label: "Tractor", level: 3 },
  { id: "farmhands", label: "Farmhands", level: 4 },
  { id: "coop", label: "Co-op", level: 5 },
];

export function FarmOffice() {
  const open = useProgress((s) => s.officeOpen);
  const tab = useProgress((s) => s.officeTab);
  const level = useProgress((s) => s.level);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && useProgress.getState().openOffice(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  if (!open) return null;
  const close = () => useProgress.getState().openOffice(false);
  const need = TABS.find((t) => t.id === tab)!.level;
  return (
    <div className="gazette-backdrop" onClick={close}>
      <div className="panel life office" onClick={(e) => e.stopPropagation()}>
        <div className="life__head">
          <h2 className="panel__title">Farm Office</h2>
          <LevelChip />
          <button className="mini-btn" onClick={close} title="Close (Esc)">✕</button>
        </div>
        <div className="life__tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => useProgress.getState().openOffice(true, t.id)}>
              {level < t.level && <PixelIcon sprite={ICONS.lock} size={12} />} {t.label}
            </button>
          ))}
        </div>
        <div className="life__body">
          {level < need ? (
            <Locked level={need} />
          ) : (
            <>
              {tab === "goals" && <GoalsTab />}
              {tab === "land" && <LandTab />}
              {tab === "upgrades" && <UpgradesTab />}
              {tab === "tractor" && <TractorTab />}
              {tab === "farmhands" && <FarmhandsTab />}
              {tab === "coop" && <CoopTab />}
            </>
          )}
        </div>
        <p className="life__note">🔒 {levelDef(need).fhe}</p>
      </div>
    </div>
  );
}

/** "Lv 2 · Land Deed" with an XP bar towards the next level. */
export function LevelChip({ compact = false }: { compact?: boolean }) {
  const xp = useProgress((s) => s.xp);
  const level = useProgress((s) => s.level);
  const cur = levelDef(level);
  const next = LEVELS[level];
  const pct = next ? ((xp - cur.xp) / (next.xp - cur.xp)) * 100 : 100;
  return (
    <div className={`level-chip ${compact ? "level-chip--compact" : ""}`} title={next ? `${xp} / ${next.xp} XP to Level ${next.level} · ${next.name}` : `${xp} XP · max level`}>
      <b>Lv {level}</b>
      {!compact && <span>{cur.name}</span>}
      <i className="level-chip__bar"><i style={{ width: `${Math.min(100, pct)}%` }} /></i>
      {!compact && <small>{next ? `${xp}/${next.xp} XP` : "MAX"}</small>}
    </div>
  );
}

function Locked({ level }: { level: number }) {
  const xp = useProgress((s) => s.xp);
  const def = levelDef(level);
  return (
    <div className="office__locked">
      <PixelIcon sprite={ICONS.lock} size={40} />
      <b>Opens at Level {level} · {def.name}</b>
      <p>{def.unlocks}</p>
      <small>{def.xp - xp} XP to go. Earn XP by harvesting, milking, scaring off thieves, finishing goals and placing at the festival.</small>
    </div>
  );
}

function GoalsTab() {
  const goals = useProgress((s) => s.goals);
  const counts = useProgress((s) => s.counts);
  const day = useGame((s) => s.day);
  return (
    <div className="office__list">
      <p className="life__hint">Three goals for this season. Each pays gold and XP the moment you reach it.</p>
      {goals.map((g, i) => <GoalRow key={i} done={g.done} text={goalText(g)} now={goalProgress(g, counts)} target={g.target} reward={g.reward} />)}
      <p className="life__hint">Day {day} of 7. The festival ranks only what you earn this season.</p>
      <Ribbons />
    </div>
  );
}

const PLACE = ["1st", "2nd", "3rd", "4th", "5th"];
/** Your festival ribbons: one per season, kept forever (also on the village board). */
function Ribbons() {
  const ribbons = useProgress((s) => s.ribbons);
  if (!ribbons.length) return null;
  return (
    <>
      <h3 className="office__h">Festival ribbons</h3>
      <div className="ribbons">
        {ribbons.map((r) => (
          <span key={r.season} className={`ribbon ribbon--${Math.min(r.rank, 4)}`} title={`Season ${r.season}`}>
            S{r.season} · {PLACE[r.rank - 1] ?? `${r.rank}th`}
          </span>
        ))}
      </div>
    </>
  );
}

function UpgradesTab() {
  const owned = useProgress((s) => s.upgrades);
  const level = useProgress((s) => s.level);
  const st = useProgress();
  const gold = useGame((s) => s.gold);
  return (
    <div className="office__list">
      <p className="life__hint">One-off improvements to your farm, paid in gold.</p>
      {UPGRADES.map((u) => {
        const has = owned.includes(u.id);
        const blocked = level < u.level ? `Level ${u.level}` : u.needs?.(st) ?? null;
        return (
          <div key={u.id} className={`life-card life-card--static ${has ? "life-card--on" : ""}`}>
            <PixelIcon sprite={ICONS[u.id === "coop" ? "golden" : u.id === "barn" ? "seedBag" : u.id === "kitchen" ? "pumpkin" : u.id === "merchant" ? "coin" : "carrot"]} size={28} />
            <span>{u.name}<small>{u.note}</small></span>
            {has ? (
              <b className="life__price">Built</b>
            ) : blocked ? (
              <small className="office__need">{blocked}</small>
            ) : (
              <button className="mini-btn mini-btn--sleep" disabled={gold < u.price} onClick={() => useProgress.getState().buyUpgrade(u.id)}>Build · ${u.price}</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function GoalRow({ done, text, now, target, reward, extra }: { done: boolean; text: string; now: number; target: number; reward: number; extra?: React.ReactNode }) {
  return (
    <div className={`goal ${done ? "goal--done" : ""}`}>
      <span className="goal__check">{done ? "✓" : ""}</span>
      <span className="goal__text">
        {text}
        <i className="goal__bar"><i style={{ width: `${(now / target) * 100}%` }} /></i>
      </span>
      <small>{now}/{target}</small>
      <b><Gold amount={reward} /></b>
      {extra}
    </div>
  );
}

function LandTab() {
  const owned = useProgress((s) => s.parcels);
  const gold = useGame((s) => s.gold);
  return (
    <div className="office__list">
      <p className="life__hint">Wild parcels around your farm, 12 beds each. Clear the beds with the hoe, or plough them with the tractor (Lv3) for a harvest bonus.</p>
      {PARCELS.map((p) => {
        const mine = owned.includes(p.id);
        return (
          <div key={p.id} className={`life-card life-card--static ${mine ? "life-card--on" : ""}`}>
            <PixelIcon sprite={ICONS.seedBag} size={30} />
            <span>{p.name}<small>{mine ? "Yours. Pin it on the map to find it." : "4 x 3 beds of wild ground"}</small></span>
            {mine ? (
              <button className="mini-btn mini-btn--sleep" onClick={() => { useGame.getState().setPin(`parcel-${p.id}`); useProgress.getState().openOffice(false); }}>Show on map</button>
            ) : (
              <button className="mini-btn mini-btn--sleep" disabled={gold < p.price} onClick={() => useProgress.getState().buyParcel(p.id)}>Buy · ${p.price}</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TractorTab() {
  const tractor = useProgress((s) => s.tractor);
  const driving = useProgress((s) => s.driving);
  const day = useGame((s) => s.day);
  const gold = useGame((s) => s.gold);
  const has = tractor === "owned" || tractor === day;
  return (
    <div className="office__list">
      <p className="life__hint">
        Drive over the wild beds of a parcel you own to plough them. Rows driven straight along the field earn a <b>+1 or +2 harvest bonus</b>; crooked ones earn nothing.
      </p>
      <div className={`life-card life-card--static ${has ? "life-card--on" : ""}`}>
        <PixelIcon sprite={ICONS.seedBag} size={30} />
        <span>
          The red tractor by your barn
          <small>{tractor === "owned" ? "Yours for good." : tractor === day ? "Rented for today." : "Rent it for a day, or buy it outright."}</small>
        </span>
        {has ? (
          <button className="mini-btn mini-btn--sleep" onClick={() => { useProgress.getState().openOffice(false); useGame.getState().whisper("Walk to the tractor by your barn and press **T** (or click it).", "system"); }}>
            {driving ? "Driving" : "How to drive"}
          </button>
        ) : (
          <>
            <button className="mini-btn mini-btn--sleep" disabled={gold < TRACTOR.rent} onClick={() => useProgress.getState().rentTractor()}>Rent · ${TRACTOR.rent}</button>
            <button className="mini-btn mini-btn--sleep" disabled={gold < TRACTOR.buy} onClick={() => useProgress.getState().buyTractor()}>Buy · ${TRACTOR.buy}</button>
          </>
        )}
      </div>
    </div>
  );
}

function FarmhandsTab() {
  const hands = useProgress((s) => s.farmhands);
  const owned = useProgress((s) => s.parcels);
  const zones: { id: Zone; name: string }[] = [{ id: "home", name: "Home field" }, ...PARCELS.filter((p) => owned.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))];
  const [zone, setZone] = useState<Zone>("home");
  return (
    <div className="office__list">
      <p className="life__hint">
        Each farmhand waters every planted bed of their field in the evening and brings in what&apos;s ripe (into the shipping bin). They never sow: what grows stays your secret. <b>${WAGE}/day</b> each.
      </p>
      {hands.map((h) => (
        <div key={h.name} className="life-card life-card--static life-card--on">
          <span className="portrait" style={{ width: 36, height: 36, backgroundImage: "url(/models/blockimagine/previews/gardener.png)" }} />
          <span>{h.name}<small>Assignment encrypted onchain</small></span>
          <select className="office__select" value={h.zone} onChange={(e) => useProgress.getState().assign(h.name, e.target.value)}>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
          <button className="mini-btn" title="Let go" onClick={() => useProgress.getState().fire(h.name)}>✕</button>
        </div>
      ))}
      {hands.length < MAX_FARMHANDS && (
        <div className="life-card life-card--static">
          <span className="portrait" style={{ width: 36, height: 36, backgroundImage: "url(/models/blockimagine/previews/gardener.png)" }} />
          <span>Hire a farmhand<small>{MAX_FARMHANDS - hands.length} more available</small></span>
          <select className="office__select" value={zone} onChange={(e) => setZone(e.target.value)}>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
          <button className="mini-btn mini-btn--sleep" onClick={() => useProgress.getState().hire(zone)}>Hire · ${WAGE}/day</button>
        </div>
      )}
    </div>
  );
}

function CoopTab() {
  const contracts = useProgress((s) => s.contracts);
  const counts = useProgress((s) => s.counts);
  const auction = useProgress((s) => s.auction);
  const day = useGame((s) => s.day);
  const gold = useGame((s) => s.gold);
  const lot = auction?.parcel ? PARCELS.find((p) => p.id === auction.parcel) : null;
  const [bid, setBid] = useState(0);
  return (
    <div className="office__list">
      <h3 className="office__h">Contracts</h3>
      {contracts.length === 0 && <p className="life__hint">New contracts arrive with each season.</p>}
      {contracts.map((c, i) => {
        const late = (c.deadline ?? 99) < day;
        return (
          <GoalRow
            key={i}
            done={c.done}
            text={`${goalText(c)} by day ${c.deadline}${late && !c.done ? " (expired)" : ""}`}
            now={c.signed ? goalProgress(c, counts) : 0}
            target={c.target}
            reward={c.reward}
            extra={!c.signed && !c.done && !late && <button className="mini-btn mini-btn--sleep" onClick={() => useProgress.getState().acceptContract(i)}>Sign</button>}
          />
        );
      })}
      <h3 className="office__h">Sealed land auction</h3>
      {!auction || !lot ? (
        <p className="life__hint">Every 6th day a parcel goes under the hammer. Bids are sealed: an encrypted euint64 that nobody can read.</p>
      ) : (
        <div className="life-card life-card--static life-card--on">
          <PixelIcon sprite={ICONS.lock} size={28} />
          <span>
            {lot.name} · today only
            <small>Your sealed bid: {auction.bid ? `$${auction.bid}` : "none yet"}. Results are decrypted overnight, and only the winner&apos;s bid is ever revealed.</small>
          </span>
          <input className="office__input" type="number" min={0} step={50} value={bid || ""} placeholder={String(Math.round(lot.price * 0.8))} onChange={(e) => setBid(Math.max(0, Number(e.target.value)))} />
          <button className="mini-btn mini-btn--sleep" disabled={!bid || bid > gold + auction.bid} onClick={() => useProgress.getState().placeBid(bid)}>Seal bid</button>
        </div>
      )}
    </div>
  );
}

/** The level-up card: what just opened up. */
export function LevelUpCard() {
  const level = useProgress((s) => s.levelUp);
  const cutscene = useGame((s) => s.cutscene);
  if (!level || cutscene) return null;
  const def = levelDef(level);
  const tab = (["goals", "goals", "land", "upgrades", "farmhands", "coop"] as OfficeTab[])[level];
  return (
    <div className="gazette-backdrop">
      <div className="gazette levelup">
        <div className="levelup__burst">LEVEL UP!</div>
        <div className="levelup__level">Lv {level} · {def.name}</div>
        <p>{def.unlocks}</p>
        <p className="levelup__fhe">🔒 {def.fhe}</p>
        <div className="levelup__btns">
          <button className="big-btn" onClick={() => { useProgress.getState().dismissLevelUp(); useProgress.getState().openOffice(true, tab); }}>Open the Farm Office</button>
          <button className="big-btn big-btn--ghost" onClick={() => useProgress.getState().dismissLevelUp()}>Later</button>
        </div>
      </div>
    </div>
  );
}
