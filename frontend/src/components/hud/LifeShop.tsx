"use client";
/**
 * The cUSDT shop: your look, house paint, a bike or scooter, a ring (and a
 * proposal), and money sent home to your parents. Every payment is a
 * confidential cUSDT transfer; nothing here changes who wins the festival.
 */
import { useEffect, useState } from "react";
import { FAUCET, OUTFITS, PAINTS, PARENTS, revealCusdt, RIDES, type RideId, RING_PRICE, SUITORS, useLife } from "@/game/life";
import { useChain } from "@/web3/chain";
import { useGame } from "@/game/store";
import { previewUrl, type AssetName } from "@/three/assets";
import { ICONS, PixelIcon } from "./PixelIcon";

type Tab = "look" | "home" | "rides" | "love" | "family";
const TABS: { id: Tab; label: string; icon: keyof typeof ICONS }[] = [
  { id: "look", label: "Look", icon: "seedBag" },
  { id: "home", label: "House", icon: "paint" },
  { id: "rides", label: "Rides", icon: "scooter" },
  { id: "love", label: "Love", icon: "ring" },
  { id: "family", label: "Family", icon: "letter" },
];

const Face = ({ name, size = 44 }: { name: AssetName; size?: number }) => <span className="portrait" style={{ width: size, height: size, backgroundImage: `url(${previewUrl(name)})` }} />;
const Price = ({ amount }: { amount: number }) => <b className="life__price">{amount ? `${amount} cUSDT` : "Free"}</b>;

export function LifeShop() {
  const open = useLife((s) => s.shopOpen);
  const [tab, setTab] = useState<Tab>("look");
  const cusdt = useGame((s) => s.cusdt);
  const [shown, setShown] = useState(false);
  const real = useChain((s) => s.mode === "onchain");
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && useLife.getState().openShop(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  if (!open) return null;
  const close = () => useLife.getState().openShop(false);
  return (
    <div className="gazette-backdrop" onClick={close}>
      <div className="panel life" onClick={(e) => e.stopPropagation()}>
        <div className="life__head">
          <h2 className="panel__title">cUSDT Shop</h2>
          <button className="life__balance" onClick={() => { if (!shown) revealCusdt(); setShown(!shown); }} title="Your balance is encrypted: click to decrypt it for yourself">
            {shown ? `${cusdt.toLocaleString("en-US")} cUSDT` : "🔒 ••• cUSDT"}
          </button>
          <button className="mini-btn mini-btn--sleep" onClick={() => useLife.getState().claimFaucet()} title={real ? "Mints Zama's test USDT and wraps it into confidential cUSDT (3 transactions)" : "Practice cUSDT, kept in this browser"}>+{FAUCET} test faucet</button>
          <button className="mini-btn" onClick={close} title="Close (Esc)">✕</button>
        </div>
        <div className="life__tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              <PixelIcon sprite={ICONS[t.icon]} size={16} /> {t.label}
            </button>
          ))}
        </div>
        <div className="life__body">
          {tab === "look" && <LookTab />}
          {tab === "home" && <HomeTab />}
          {tab === "rides" && <RidesTab />}
          {tab === "love" && <LoveTab />}
          {tab === "family" && <FamilyTab />}
        </div>
        <p className="life__note">
          {real
            ? "🔒 Paid with Zama's own confidential USDT on Sepolia (cUSDTMock, ERC-7984): each purchase is a confidentialTransfer with an encrypted amount."
            : "🔒 Paid with confidential cUSDT transfers (ERC-7984): amounts stay encrypted."}{" "}
          Just for fun: none of this affects the festival.
        </p>
      </div>
    </div>
  );
}

function LookTab() {
  const outfit = useLife((s) => s.outfit);
  const owned = useLife((s) => s.owned);
  return (
    <div className="life__grid">
      {OUTFITS.map((o) => {
        const has = owned.includes(o.id);
        return (
          <button key={o.id} className={`life-card ${outfit === o.id ? "life-card--on" : ""}`} onClick={() => useLife.getState().buyOutfit(o.id)}>
            <Face name={o.model} />
            <span>{o.name}<small>{outfit === o.id ? "Wearing" : has ? "Owned · tap to wear" : "Tap to buy"}</small></span>
            {!has && <Price amount={o.price} />}
          </button>
        );
      })}
    </div>
  );
}

function HomeTab() {
  const paint = useLife((s) => s.paint);
  const owned = useLife((s) => s.owned);
  return (
    <div className="life__grid">
      {PAINTS.map((p) => {
        const has = owned.includes(p.id);
        return (
          <button key={p.id} className={`life-card ${paint === p.id ? "life-card--on" : ""}`} onClick={() => useLife.getState().buyPaint(p.id)}>
            <span className="swatch">
              <i style={{ background: p.roof ?? "#b8483a" }} />
              <i style={{ background: p.wall === "#ffffff" ? "#efe3c8" : p.wall }} />
            </span>
            <span>{p.name}<small>{paint === p.id ? "On your house" : has ? "Owned · tap to repaint" : "Walls + roof"}</small></span>
            {!has && <Price amount={p.price} />}
          </button>
        );
      })}
    </div>
  );
}

function RidesTab() {
  const rides = useLife((s) => s.rides);
  const riding = useLife((s) => s.riding);
  const parkedAt = useLife((s) => s.parkedAt);
  return (
    <div className="life__grid life__grid--wide">
      {(Object.keys(RIDES) as RideId[]).map((id) => {
        const r = RIDES[id];
        const color = rides[id];
        return (
          <div key={id} className={`life-card life-card--static ${color ? "life-card--on" : ""}`}>
            <PixelIcon sprite={ICONS[id === "bike" ? "bike" : "scooter"]} size={44} />
            <span>
              {r.name}
              <small>{id === "bike" ? "With a basket for the harvest · 1.5× speed" : "Zippy two-stroke · 2.3× speed"}</small>
              <span className="paints">
                {r.colors.map((c) => (
                  <button key={c} className={`paint-dot ${color === c ? "on" : ""}`} style={{ background: c }} title={color ? "Repaint" : "Buy in this colour"} onClick={() => useLife.getState().buyRide(id, c)} />
                ))}
              </span>
            </span>
            {color ? (
              <button className="mini-btn mini-btn--sleep" onClick={() => useLife.getState().toggleRide()}>{riding === id ? "Get off" : "Ride (R)"}</button>
            ) : (
              <Price amount={r.price} />
            )}
          </div>
        );
      })}
      {(rides.bike || rides.scooter) && <p className="life__hint">Press <b>R</b> next to your ride to hop on or off. {parkedAt ? "It's parked where you left it." : "It's parked by your porch."} It goes home to the porch every night.</p>}
    </div>
  );
}

function LoveTab() {
  const ring = useLife((s) => s.ring);
  const spouse = useLife((s) => s.spouse);
  const married = SUITORS.find((x) => x.id === spouse);
  if (married)
    return (
      <div className="life__married">
        <Face name={married.model} size={72} />
        <div>
          <b>Married to {married.name} <PixelIcon sprite={ICONS.heart} size={14} /></b>
          <p>{married.name} lives at your farmhouse and waters up to 4 dry beds every evening.</p>
        </div>
      </div>
    );
  return (
    <div className="life__grid life__grid--wide">
      <div className={`life-card life-card--static ${ring ? "life-card--on" : ""}`}>
        <PixelIcon sprite={ICONS.ring} size={40} />
        <span>Gold ring with a little gem<small>{ring ? "In your pocket. Now, who's the lucky one?" : "Buy it, then propose to someone in the valley."}</small></span>
        {ring ? <b className="life__price">Owned</b> : <button className="mini-btn mini-btn--sleep" onClick={() => useLife.getState().buyRing()}>Buy · {RING_PRICE} cUSDT</button>}
      </div>
      {SUITORS.map((s) => (
        <div key={s.id} className="life-card life-card--static">
          <Face name={s.model} />
          <span>{s.name}<small>{s.blurb}</small></span>
          <button className="mini-btn mini-btn--sleep" disabled={!ring} onClick={() => { useLife.getState().propose(s.id); useLife.getState().openShop(false); }}>
            Propose ♥
          </button>
        </div>
      ))}
    </div>
  );
}

function FamilyTab() {
  const need = useLife((s) => s.need);
  const letters = useLife((s) => s.letters);
  const waiting = useLife((s) => s.awaitingThanks);
  const cusdt = useGame((s) => s.cusdt);
  return (
    <div className="family">
      <div className="family__parents">
        <Face name={PARENTS.mum.model} size={52} />
        <Face name={PARENTS.dad.model} size={52} />
        <div>
          <b>Mum &amp; Dad · {PARENTS.home}</b>
          <p>{need ? `They need about ${need.amount} cUSDT: ${need.ask}` : "All is well at home. They'd still love to hear from you."}</p>
        </div>
      </div>
      <div className="family__send">
        <span>Send home:</span>
        {[10, 25, 50, 100].map((a) => (
          <button key={a} className="mini-btn mini-btn--sleep" disabled={cusdt < a} onClick={() => useLife.getState().sendHome(a)}>{a} cUSDT</button>
        ))}
      </div>
      {waiting > 0 && <p className="life__hint">📮 Sent. Their reply arrives with tomorrow morning&apos;s post.</p>}
      <ul className="family__letters">
        {letters.slice(0, 4).map((l, i) => (
          <li key={i}>
            <PixelIcon sprite={ICONS.letter} size={16} />
            <span><b>{l.from === "mum" ? "Mum" : "Dad"} · day {l.day}</b>{l.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
