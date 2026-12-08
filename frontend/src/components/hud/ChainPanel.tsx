"use client";
/**
 * Onchain play UI: the "Play onchain" entry on the title screen and, in game,
 * the live list of transactions (encrypt → send → confirm → decrypt) with
 * Etherscan links, plus the encrypted purse the player can decrypt.
 */
import { useEffect, useState } from "react";
import { revealCusdt } from "@/game/life";
import { applySave, autosave, readSave } from "@/game/save";
import { Crop, Defense, useGame } from "@/game/store";
import { plotLabel } from "@/game/world";
import { farmChain, farmerName, GAME_ADDRESS, goOnchain, neighbourName, ONCHAIN_READY, VERSUS_READY, useChain, verifyFromLink, type TxState, type VerifiedSeason } from "@/web3/chain";
import { addressUrl, existingBurner, txUrl } from "@/web3/wallet";
import { ICONS, PixelIcon } from "./PixelIcon";

const STATE: Record<TxState, string> = {
  encrypting: "🔐 encrypting",
  sending: "📡 sending",
  confirmed: "✅ confirmed",
  decrypting: "🔓 decrypting",
  done: "✔ done",
  failed: "⚠ failed",
};
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

/** What happens after "Play onchain", in the order goOnchain() does it (matched on its stage messages). */
const CONNECT_STEPS = [
  { stage: "Loading the Zama", label: "Loading the Zama encryption keys" },
  { stage: "Topping up", label: "Topping up your browser wallet with test ETH" },
  { stage: "Opening your farm", label: "Opening your farm on Sepolia" },
];

/** A full season played on Sepolia (the one in the README): its Verify panel opens from the title screen. */
const SAMPLE_FINALIZE = "0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2";

/** Title screen: start onchain (burner wallet + sponsor), restoring the farm if a season is already running. */
export function PlayOnchainButton() {
  const stage = useChain((s) => s.stage);
  const error = useChain((s) => s.error);
  const verifying = useChain((s) => s.verifying);
  const [busy, setBusy] = useState(false);
  const play = async () => {
    setBusy(true);
    try {
      const farm = await goOnchain();
      // this wallet's saved farm first (levels, land, upgrades, your bag...), then the season as the chain knows it
      const slot = `onchain:${useChain.getState().address}`;
      const save = readSave(slot);
      const sameSeason = save && (save.game as { season?: number }).season === farm.season;
      if (save) applySave(save);
      useGame.setState((s) => ({
        season: farm.season,
        day: farm.day,
        plots: s.plots.map((p, i) => {
          if (i >= farm.beds.length) return p; // parcel beds live in the browser
          const b = farm.beds[i];
          const defense = sameSeason ? p.defense : Defense.None;
          return b?.planted
            ? { ...p, crop: b.crop, stage: Math.max(0, farm.day - b.planted), defense, wild: false, pending: false }
            : { ...p, crop: Crop.Empty, stage: 0, watered: false, defense, pending: false };
        }),
      }));
      if (save) useGame.setState({ started: true, lastTick: Date.now() });
      else useGame.getState().start();
      revealCusdt(); // the shop spends what the chain holds, not what the save remembered
      autosave(slot);
    } catch {
      /* the error is shown below; practice mode is still one click away */
    } finally {
      setBusy(false);
    }
  };
  const play_ = useChain((s) => s.play);
  const [saved, setSaved] = useState<{ season?: number; day?: number } | null>(null);
  useEffect(() => {
    const who = existingBurner();
    setSaved(who ? ((readSave(`onchain:${who}`)?.game as { season?: number; day?: number }) ?? null) : null);
  }, []);
  return (
    <div className="onchain-entry">
      <button className="big-btn big-btn--chain" disabled={!ONCHAIN_READY || busy} onClick={play}>
        ⛓ {busy ? "Connecting…" : saved ? "Continue onchain" : "Play onchain"}
        <small className="big-btn__sub">{saved ? `Season ${saved.season} · Day ${saved.day} on Sepolia` : "Sepolia · every secret encrypted with Zama FHEVM"}</small>
      </button>
      <div className="mode-pick" role="radiogroup" aria-label="Onchain mode">
        <button role="radio" aria-checked={play_ === "solo"} className={play_ === "solo" ? "on" : ""} onClick={() => useChain.setState({ play: "solo" })}>
          Solo <small>raid sealed neighbours</small>
        </button>
        <button
          role="radio"
          aria-checked={play_ === "versus"}
          className={play_ === "versus" ? "on" : ""}
          disabled={!VERSUS_READY}
          title={VERSUS_READY ? "Raid real players; they can raid you" : "Versus opens with the next deployment"}
          onClick={() => useChain.setState({ play: "versus" })}
        >
          Versus <small>{VERSUS_READY ? "raid real players" : "coming soon"}</small>
        </button>
      </div>
      {busy ? (
        <ol className="connect-steps">
          {CONNECT_STEPS.map((step, i) => {
            const now = CONNECT_STEPS.findIndex((x) => stage?.startsWith(x.stage));
            const state = now < 0 ? (i === 0 ? "now" : "todo") : i < now ? "done" : i === now ? "now" : "todo";
            return (
              <li key={step.label} className={`connect-steps__${state}`}>
                <span>{state === "done" ? "✓" : state === "now" ? "⏳" : "·"}</span> {step.label}
              </li>
            );
          })}
        </ol>
      ) : (
        <small className="onchain-entry__note">
          {error ?? (ONCHAIN_READY ? "No extension, no faucet: a wallet is made in your browser and topped up with test ETH." : "Onchain play opens once the contract is deployed.")}
          {ONCHAIN_READY && (
            <>
              <br />
              {verifying ? (
                "⏳ Reading a finished season from Sepolia and decrypting it…"
              ) : (
                <button className="link-btn" onClick={() => verifyFromLink(SAMPLE_FINALIZE).catch((e) => useChain.setState({ error: `Couldn't verify that season: ${(e as Error).message ?? e}` }))}>
                  Or check a finished season first: no wallet, about a minute
                </button>
              )}
            </>
          )}
        </small>
      )}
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
            <span title="Your purse is Hushfarm Gold (cGOLD), an ERC-7984 confidential token: only you can decrypt the balance">
              cGOLD purse
              <small className="chain__erc">ERC-7984 confidential token</small>
            </span>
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
          <small className="chain__disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</small>
        </>
      )}
    </div>
  );
}

const CROP_ICON = [null, ICONS.carrot, ICONS.pumpkin, ICONS.golden] as const;
const TRAP_ICON = [null, ICONS.scarecrow, ICONS.dog, ICONS.decoy] as const;
const TRAP_NAME = ["no trap", "scarecrow", "guard dog", "decoy"];
const CROP_NAME = ["empty", "carrot", "pumpkin", "Golden Crop"];
const RAID_RESULT: Record<number, string> = { 0: "empty bed", 1: "stole a carrot", 2: "stole a pumpkin", 3: "stole the Golden Crop", 4: "caught by the dog", 5: "scared off", 6: "dug up a decoy" };
const NIGHT_RESULT = (r: number) => (r === 1 ? "thief scared off" : r === 2 ? "thief fooled" : r >= 10 ? `${CROP_NAME[r - 10] ?? "crop"} taken` : "nothing taken");
const trapAt = (v: VerifiedSeason, bed: number) => v.beds.find((b) => b.bed === bed)?.defense ?? 0;
/** The same rules as HushfarmGame.raid(): a dog catches you, a scarecrow scares you, a decoy fools you. */
const raidMatches = (r: { trap: number; outcome: number }) => (r.trap === 2 ? r.outcome === 4 : r.trap === 1 ? r.outcome === 5 : r.trap === 3 ? r.outcome === 6 : r.outcome <= 3);
/** The same rules as HushfarmGame.endDay(): your scarecrow or dog scares the thief off, a decoy fools them. */
const nightMatches = (v: VerifiedSeason, n: VerifiedSeason["nights"][number]) => {
  const t = trapAt(v, n.bed);
  return t === 1 || t === 2 ? n.report === 1 : t === 3 ? n.report === 2 : n.report === 0 || n.report >= 10;
};

/**
 * After the festival: the season as anyone can check it. The results were decrypted by the Zama KMS and their
 * signatures checked onchain by finalize(); the board, secret all season, is now publicly decryptable.
 */
export function VerifyPanel() {
  const v = useChain((s) => s.verified);
  const me = useChain((s) => s.address);
  const cutscene = useGame((s) => s.cutscene);
  if (!v || cutscene) return null;
  // opened from a ?verify= link: someone else's season, read with no wallet
  const theirs = v.player.toLowerCase() !== me?.toLowerCase();
  const byBed = new Map(v.beds.map((b) => [b.bed, b]));
  return (
    <div className="gazette-backdrop">
      <div className="gazette verify">
        <div className="gazette__mast">The Hushfarm Gazette</div>
        <div className="gazette__date">
          Festival edition · Season {v.season}
          {theirs && ` of ${farmerName(v.player)} (${v.player.slice(0, 6)}…${v.player.slice(-4)})`} · verified onchain
        </div>
        <div className="verify__result">
          <span>
            Earned <b className="hl-gold">{v.earnings.toLocaleString("en-US")} gold</b>
          </span>
          <span>Golden Crop {v.golden ? "✓ grown" : "✗ not grown"}</span>
        </div>
        {v.replayFailed ? (
          <p className="verify__lead">
            The season is verified, but the testnet relayer is busy and the replay of the field didn&apos;t load.{" "}
            <button className="link-btn" onClick={() => farmChain()?.verifySeason(v.finalizeTx).catch(() => {})}>
              Load the replay again
            </button>
          </p>
        ) : (
          <p className="verify__lead">{theirs ? "This field was secret all season. Now anyone can decrypt it, and you just did:" : "Your field was secret all season. Now anyone can decrypt it:"}</p>
        )}
        <div className="verify__grid">
          {Array.from({ length: 16 }, (_, i) => {
            const b = byBed.get(i);
            const crop = b ? CROP_ICON[b.crop] : null;
            const trap = b ? TRAP_ICON[b.defense] : null;
            return (
              <div key={i} className="verify__bed" title={b ? `${CROP_NAME[b.crop] ?? "?"} · ${TRAP_NAME[b.defense] ?? "?"}` : "never used"}>
                <span className="verify__label">{"ABCD"[i % 4]}{Math.floor(i / 4) + 1}</span>
                {crop && <PixelIcon sprite={crop} size={22} />}
                {trap && <PixelIcon sprite={trap} size={16} className="verify__trap" />}
              </div>
            );
          })}
        </div>
        {(v.raids.length > 0 || v.visits.length > 0 || v.nights.some((n) => n.bed !== 255)) && (
          <table className="verify__replay">
            <tbody>
              {v.raids.map((r, i) =>
                r.rival ? (
                  <tr key={`r${i}`}>
                    <td>Raid · {farmerName(r.rival)} {plotLabel(r.bed)}</td>
                    <td>their trap: revealed at their festival</td>
                    <td>{RAID_RESULT[r.outcome] ?? "?"}</td>
                    <td className="verify__ok" title="A rival's bed stays their secret until their own festival">🔒</td>
                  </tr>
                ) : (
                  <tr key={`r${i}`}>
                    <td>Raid · {neighbourName(r.farm)} {plotLabel(r.bed)}</td>
                    <td>{TRAP_NAME[r.trap]} was hidden there</td>
                    <td>{RAID_RESULT[r.outcome] ?? "?"}</td>
                    <td className="verify__ok">{raidMatches(r) ? "✓" : "✗"}</td>
                  </tr>
                ),
              )}
              {v.visits.map((x, i) => (
                <tr key={`v${i}`}>
                  <td>
                    Visitor · {farmerName(x.raider)} at your {plotLabel(x.bed)}
                  </td>
                  <td>{x.trap ? `your ${TRAP_NAME[x.trap]}` : "no trap"}</td>
                  <td>{RAID_RESULT[x.outcome] ?? "?"}</td>
                  <td className="verify__ok">{raidMatches({ trap: x.trap, outcome: x.outcome }) ? "✓" : "✗"}</td>
                </tr>
              ))}
              {v.nights.map((n, i) =>
                n.bed === 255 ? null : (
                  <tr key={`n${i}`}>
                    <td>Night {i + 1} · thief at {plotLabel(n.bed)}</td>
                    <td>{trapAt(v, n.bed) ? `your ${TRAP_NAME[trapAt(v, n.bed)]}` : "no trap"}</td>
                    <td>{NIGHT_RESULT(n.report)}</td>
                    <td className="verify__ok">{nightMatches(v, n) ? "✓" : "✗"}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
        <ul className="verify__proof">
          <li>The results were decrypted by the Zama KMS; <code>finalize()</code> checked its signatures with <code>FHE.checkSignatures</code> before the season counted.</li>
          <li>
            Proof:{" "}
            <a href={txUrl(v.finalizeTx)} target="_blank" rel="noreferrer">
              finalize transaction ↗
            </a>{" "}
            ·{" "}
            <a href={addressUrl(GAME_ADDRESS!)} target="_blank" rel="noreferrer">
              HushfarmGame ↗
            </a>
          </li>
          <li>Anyone can repeat it: public-decrypt <code>seasonHandles(player)</code> and call <code>finalize</code>, which accepts only KMS-signed values, once. Every ✓ above was recomputed in your browser from the decrypted inputs and the game&apos;s rules.</li>
        </ul>
        <button className="big-btn" onClick={() => useChain.setState({ verified: null })}>
          {theirs ? "Close" : "Back to the farm"}
        </button>
      </div>
    </div>
  );
}
