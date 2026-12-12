"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SeasonsReport } from "@/app/api/seasons/route";
import deployment from "@/web3/deployment.json";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const day = (t: number) => (t ? new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** /verify: every season finalized on Sepolia, newest first; each one opens in the game's Verify panel, no wallet. */
export function SeasonList() {
  const [report, setReport] = useState<SeasonsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tx, setTx] = useState("");
  useEffect(() => {
    fetch("/api/seasons")
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setReport(d)))
      .catch((e) => setError(String(e)));
  }, []);
  const valid = /^0x[0-9a-fA-F]{64}$/.test(tx.trim());
  return (
    <main className="verify-page">
      <div className="verify-page__inner">
        <Link className="verify-page__home" href="/">← Back to the farm</Link>
        <h1>Verify a season</h1>
        <p className="verify-page__lead">
          Every season below was played on Sepolia and finalized with the Zama KMS signatures. Open one and your browser
          reads it from the chain as it stood at <code>finalize</code>, decrypts what became public at the festival, and
          replays each raid against the trap that decided it, with a ✓ when the rules agree. No wallet, no ETH.
        </p>

        {report && (
          <div className="verify-page__stats">
            <span><b>{report.started}</b> seasons started</span>
            <span><b>{report.wallets}</b> wallets</span>
            <span><b>{report.raids}</b> raids</span>
            <span><b>{report.finalized}</b> finalized and checkable</span>
          </div>
        )}

        <form className="verify-page__paste panel" onSubmit={(e) => { e.preventDefault(); if (valid) location.href = `/?verify=${tx.trim()}`; }}>
          <label htmlFor="tx">Have a finalize transaction? Paste its hash:</label>
          <div>
            <input id="tx" value={tx} onChange={(e) => setTx(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
            <button className="vp-btn" disabled={!valid}>Check it</button>
          </div>
        </form>

        <div className="verify-page__list panel">
          {!report && !error && <p className="verify-page__muted">Reading the seasons from Sepolia…</p>}
          {error && <p className="verify-page__muted">Couldn&apos;t read the chain right now ({error}). The seasons are also listed on <a href={`https://sepolia.etherscan.io/address/${deployment.address}#events`} target="_blank" rel="noreferrer">Etherscan</a>.</p>}
          {report && report.seasons.length === 0 && <p className="verify-page__muted">No season has been finalized yet.</p>}
          {report && report.seasons.length > 0 && (
            <table>
              <thead>
                <tr><th>Farmer</th><th>Season</th><th>Earned</th><th>Golden Crop</th><th>Finalized</th><th /></tr>
              </thead>
              <tbody>
                {report.seasons.map((s) => (
                  <tr key={s.tx}>
                    <td><a href={`https://sepolia.etherscan.io/address/${s.player}`} target="_blank" rel="noreferrer">{short(s.player)}</a></td>
                    <td>#{s.season}</td>
                    <td>{s.earnings.toLocaleString("en-US")} gold</td>
                    <td>{s.golden ? "✓ grown" : "—"}</td>
                    <td><a href={`https://sepolia.etherscan.io/tx/${s.tx}`} target="_blank" rel="noreferrer">{day(s.time)} ↗</a></td>
                    <td><a className="vp-btn vp-btn--small" href={`/?verify=${s.tx}`}>Check it →</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="verify-page__muted">
          The same check from a terminal, with no key: <code>FINALIZE_TX=&lt;hash&gt; npx hardhat run scripts/verify-season.ts --network sepolia</code> in the{" "}
          <a href="https://github.com/dominicsfrank/hushfarm/blob/main/docs/FAIRNESS.md" target="_blank" rel="noreferrer">repository</a>. Contract:{" "}
          <a href={`https://sepolia.etherscan.io/address/${deployment.address}#code`} target="_blank" rel="noreferrer">HushfarmGame on Etherscan</a> (verified).
        </p>
        <p className="verify-page__muted verify-page__disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
      </div>
    </main>
  );
}
