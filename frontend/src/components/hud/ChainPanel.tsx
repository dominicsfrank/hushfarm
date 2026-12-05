"use client";
/**
 * Onchain play UI: the "Play onchain" entry on the title screen and, in game,
 * the live list of transactions (encrypt → send → confirm → decrypt) with
 * Etherscan links, plus the encrypted purse the player can decrypt.
 */
import { useState } from "react";
import { useGame } from "@/game/store";
import { farmChain, goOnchain, ONCHAIN_READY, useChain, type TxState } from "@/web3/chain";
import { addressUrl, txUrl } from "@/web3/wallet";

const STATE: Record<TxState, string> = {
  encrypting: "🔐 encrypting",
  sending: "📡 sending",
  confirmed: "✅ confirmed",
  decrypting: "🔓 decrypting",
  done: "✔ done",
  failed: "⚠ failed",
};
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

/** Title screen: start onchain (burner wallet + sponsor), restoring the farm if a season is already running. */
export function PlayOnchainButton() {
  const stage = useChain((s) => s.stage);
  const error = useChain((s) => s.error);
  const [busy, setBusy] = useState(false);
  const play = async () => {
    setBusy(true);
    try {
      const farm = await goOnchain();
      // the farm as the chain knows it: season, day, and the beds you planted (decrypted for you)
      useGame.setState((s) => ({
        season: farm.season,
        day: farm.day,
        plots: s.plots.map((p, i) => {
          const b = farm.beds[i];
          return b?.planted ? { ...p, crop: b.crop, stage: Math.max(0, farm.day - b.planted), watered: false, wild: false } : p;
        }),
      }));
      useGame.getState().start();
    } catch {
      /* the error is shown below; practice mode is still one click away */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="onchain-entry">
      <button className="big-btn big-btn--ghost big-btn--chain" disabled={!ONCHAIN_READY || busy} onClick={play}>
        ⛓ {busy ? "Connecting…" : "Play onchain"} <small>Sepolia · Zama FHEVM</small>
      </button>
      <small className="onchain-entry__note">
        {stage ?? error ?? (ONCHAIN_READY ? "A wallet is made in your browser and topped up with test ETH: no extension, no faucet." : "Onchain play opens once the contract is deployed. Start Game plays offline, no wallet needed.")}
      </small>
    </div>
  );
}

/** In game: what's happening onchain right now. */
export function ChainPanel() {
  const mode = useChain((s) => s.mode);
  const txs = useChain((s) => s.txs);
  const address = useChain((s) => s.address);
  const purse = useChain((s) => s.purse);
  const busy = useChain((s) => s.busy);
  const [open, setOpen] = useState(true);
  if (mode !== "onchain") return null;
  return (
    <div className="panel chain">
      <button className="chain__head" onClick={() => setOpen((v) => !v)}>
        <b>⛓ Onchain</b>
        {address && <span>{short(address)}</span>}
        <i>{open ? "▾" : "▸"}</i>
      </button>
      {open && (
        <>
          <div className="chain__purse">
            <span>Encrypted purse</span>
            <button className="mini-btn mini-btn--sleep" onClick={() => farmChain()?.purse()}>{purse === null ? "🔒 decrypt" : `🪙 ${purse.toLocaleString("en-US")}`}</button>
            {address && <a href={addressUrl(address)} target="_blank" rel="noreferrer">wallet ↗</a>}
          </div>
          {busy && <div className="chain__busy">⏳ The village is busy… still working (about 20 s)</div>}
          <ul className="chain__txs">
            {txs.length === 0 && <li className="chain__empty">Your encrypted moves will show up here.</li>}
            {txs.slice(0, 5).map((t) => (
              <li key={t.id} className={`chain__tx chain__tx--${t.state}`}>
                <span className="chain__label">{t.label}</span>
                <span className="chain__state">{STATE[t.state]}</span>
                <span className="chain__fn" title={t.note}>
                  {t.fn} · {t.note}
                </span>
                {t.hash && <a href={txUrl(t.hash)} target="_blank" rel="noreferrer">{short(t.hash)} ↗</a>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
