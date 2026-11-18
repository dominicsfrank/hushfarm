"use client";
/** Letterbox bars, the dialogue box (typewriter), the festival scoreboard and reveals. */
import { useEffect, useState } from "react";
import { CUTSCENES, SPEAKERS } from "@/game/cutscenes";
import { sfx } from "@/game/audio";
import { PRIZE_CUSDT, useGame } from "@/game/store";
import { previewUrl } from "@/three/assets";

const CPS = 55; // typewriter characters per second
const TYPE_KEYS = ["typewriter-1", "typewriter-2", "typewriter-3", "typewriter-4"] as const;

export function CutsceneOverlay() {
  const id = useGame((s) => s.cutscene);
  const beat = useGame((s) => s.beat);
  const festival = useGame((s) => s.festival);
  const b = id ? CUTSCENES[id][beat] : undefined;
  const text = b ? (typeof b.text === "function" ? b.text(festival) : b.text ?? "") : "";
  const title = b ? (typeof b.title === "function" ? b.title(festival) : b.title) : undefined;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    setShown(0);
    if (!text) return;
    const start = performance.now();
    const t = setInterval(() => {
      const n = Math.floor(((performance.now() - start) / 1000) * CPS);
      setShown((prev) => {
        const next = Math.min(n, text.length);
        // a typewriter key every couple of letters (four recorded keys, picked at random)
        if (Math.floor(next / 2) > Math.floor(prev / 2) && text[next - 1] !== " ") sfx(TYPE_KEYS[Math.floor(Math.random() * TYPE_KEYS.length)], { volume: 0.4, jitter: 0.04 });
        return next;
      });
      if (n >= text.length) clearInterval(t);
    }, 30);
    return () => clearInterval(t);
  }, [text, id, beat]);

  // click / space / enter: finish the line, then go on
  useEffect(() => {
    if (!id) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!id || !b) return null;
  const done = shown >= text.length;
  function advance() {
    if (!done) setShown(text.length);
    else useGame.getState().nextBeat();
  }
  const speaker = b.speaker ? SPEAKERS[b.speaker] : null;
  const portrait = speaker?.portrait;

  return (
    <div className="cine" onClick={advance}>
      {title && <div className="cine__title" key={title}>{title}</div>}
      <button className="cine__skip" onClick={(e) => { e.stopPropagation(); useGame.getState().endCutscene(); }}>Skip ⏭</button>
      {b.panel === "reveals" && festival && (
        <div className="panel board">
          <h2 className="panel__title">Decrypted secrets</h2>
          {festival.reveals.map((r, i) => (
            <div key={i} className="board__reveal" style={{ animationDelay: `${0.3 + i * 0.45}s` }}>🔓 <Rich text={r} /></div>
          ))}
        </div>
      )}
      {b.panel === "board" && festival && (
        <div className="panel board">
          <h2 className="panel__title">Season {festival.season} · Final gold</h2>
          {[...festival.standings].reverse().map((s, i, all) => (
            <div key={s.id} className={`board__row ${s.id === "player" ? "board__row--you" : ""}`} style={{ animationDelay: `${0.4 + i * 0.6}s` }}>
              <span className="board__rank">{all.length - i}.</span>
              {s.name}
              <b>{s.gold}G</b>
            </div>
          ))}
          <div className="board__prize">🏆 Golden Trophy + {PRIZE_CUSDT} cUSDT</div>
        </div>
      )}
      {text && (
        <div className="cine__box">
          {portrait && <span className="cine__portrait" style={{ backgroundImage: `url(${previewUrl(portrait)})` }} />}
          <div className="panel">
            {speaker?.name && <div className="cine__name">{speaker.name}</div>}
            <div className={`cine__text ${b.speaker === "narrator" ? "cine__text--narrator" : ""}`}>{text.slice(0, shown)}</div>
            {done && <span className="cine__next">▶ click</span>}
          </div>
        </div>
      )}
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
