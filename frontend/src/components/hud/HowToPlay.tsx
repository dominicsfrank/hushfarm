"use client";
/**
 * How to play, as six short animated cards (like a minigame's intro card): the season's flow on top, a tiny scene
 * with the village's own characters acting the rule out, then the one thing a hidden-information game needs to make
 * clear: what YOU see next to what your NEIGHBOURS see. Oma Hilde narrates. Arrows, dots or a tap to move on.
 */
import { useEffect, useRef, useState } from "react";
import { sfx } from "@/game/audio";
import { ICONS, PixelIcon } from "./PixelIcon";

type Icon = keyof typeof ICONS;
type View = { icons: Icon[]; text: string };
type Step = { flow: number; title: string; say: string; hint: string; scene: string; you: View; them: View };

const FLOW = ["☀ Day", "🌇 Dusk", "🌙 Night", "🌅 Morning", "🎉 Festival"];

const STEPS: Step[] = [
  {
    flow: 0, scene: "plant", title: "Plant in secret",
    say: "Plant your seeds, dear. The whole valley sees a sprout. Only you know what it is.",
    hint: "Farm Work → click a bed to plant, click again to water",
    you: { icons: ["pumpkin"], text: "a pumpkin" },
    them: { icons: ["sprout", "lock"], text: "just a sprout" },
  },
  {
    flow: 1, scene: "trap", title: "Hide a trap",
    say: "At dusk, guard your beds. A scarecrow, a guard dog, a decoy… or nothing at all.",
    hint: "Hide a Trap → pick one, click the bed",
    you: { icons: ["dog"], text: "your guard dog" },
    them: { icons: ["lock"], text: "a padlock: every trap looks the same" },
  },
  {
    flow: 2, scene: "raid", title: "Raid a neighbour",
    say: "At night, sneak onto a neighbour's farm and dig one bed. Careful: you can't see their traps either!",
    hint: "Night Raid → walk to a neighbour, click one sprout",
    you: { icons: ["dog"], text: "caught by the dog: −60 gold" },
    them: { icons: ["thief"], text: "someone dug bed B2. What happened? Secret" },
  },
  {
    flow: 3, scene: "morning", title: "Read the morning news",
    say: "Thieves visit you too. In the morning the Gazette tells you what your trap did.",
    hint: "Sleep at home → read the morning paper",
    you: { icons: ["scarecrow"], text: "your scarecrow scared a thief off" },
    them: { icons: ["thief"], text: "boot prints on your bed, nothing more" },
  },
  {
    flow: 0, scene: "harvest", title: "Harvest into a secret purse",
    say: "After 3 to 5 nights your crop is ripe. The gold goes into your encrypted purse.",
    hint: "click the ripe bed",
    you: { icons: ["coin"], text: "+140 gold in your purse" },
    them: { icons: ["lock"], text: "you harvested. How much? Secret" },
  },
  {
    flow: 4, scene: "festival", title: "The Harvest Festival",
    say: "After seven nights every secret opens at once, and anyone can check that nobody cheated.",
    hint: "the Verify panel opens by itself",
    you: { icons: ["golden"], text: "every bed, trap and raid" },
    them: { icons: ["golden"], text: "the same, checked with Zama's signatures ✓" },
  },
];

const AUTO_MS = 7000;
// the village's voxel characters, from the model pack's preview renders
const char = (name: "farmer" | "grandma" | "farm-kid" | "farmer-woman") => `/models/blockimagine/previews/${name}.png`;

function Scene({ name }: { name: string }) {
  // every scene is a short loop of CSS keyframes (globals.css, "how to play"); key={name} restarts it
  switch (name) {
    case "plant":
      return (
        <>
          <div className="ht-bed" style={{ left: "56%" }} />
          <img className="ht-char ht-walk-in" src={char("farmer")} alt="" />
          <PixelIcon sprite={ICONS.seedBag} size={22} className="ht-abs ht-seed" />
          <PixelIcon sprite={ICONS.sprout} size={30} className="ht-abs ht-sprout" />
          <PixelIcon sprite={ICONS.lock} size={22} className="ht-abs ht-lock-pop" />
        </>
      );
    case "trap":
      return (
        <>
          {(["dog", "scarecrow", "decoy"] as Icon[]).map((ic, i) => (
            <div key={ic} className={`ht-card ht-card--${i}`}>
              <PixelIcon sprite={ICONS[ic]} size={34} className="ht-card__face" />
              <PixelIcon sprite={ICONS.lock} size={30} className="ht-card__back" />
            </div>
          ))}
        </>
      );
    case "raid":
      return (
        <>
          <div className="ht-moon" />
          <div className="ht-bed" style={{ left: "52%" }} />
          <div className="ht-sneak">
            <img className="ht-char" src={char("farm-kid")} alt="" />
            <PixelIcon sprite={ICONS.thief} size={22} className="ht-mask" />
          </div>
          <div className="ht-bubble ht-bubble--you" style={{ left: "38%" }}>
            <PixelIcon sprite={ICONS.dog} size={18} /> Caught! −60
          </div>
          <img className="ht-char ht-watcher" src={char("farmer-woman")} alt="" />
          <div className="ht-bubble ht-bubble--them" style={{ left: "80%" }}>?</div>
        </>
      );
    case "morning":
      return (
        <>
          <div className="ht-sun" />
          <div className="ht-bed" style={{ left: "26%" }} />
          {[0, 1, 2, 3].map((i) => (
            <i key={i} className={`ht-print ht-print--${i}`} />
          ))}
          <PixelIcon sprite={ICONS.scarecrow} size={34} className="ht-abs ht-scarecrow" />
          <img className="ht-char ht-oma" src={char("grandma")} alt="" />
          <div className="ht-bubble ht-bubble--you" style={{ left: "58%" }}>
            <PixelIcon sprite={ICONS.letter} size={16} /> Scared off!
          </div>
        </>
      );
    case "harvest":
      return (
        <>
          <div className="ht-bed" style={{ left: "34%" }} />
          <PixelIcon sprite={ICONS.pumpkin} size={34} className="ht-abs ht-crop-up" />
          <img className="ht-char ht-farmer-left" src={char("farmer")} alt="" />
          {[0, 1, 2].map((i) => (
            <PixelIcon key={i} sprite={ICONS.coin} size={18} className={`ht-abs ht-coin ht-coin--${i}`} />
          ))}
          <div className="ht-purse">
            <PixelIcon sprite={ICONS.lock} size={30} />
            <b className="ht-plus">+140</b>
          </div>
        </>
      );
    default:
      return (
        <>
          {(
            [
              ["golden", "scarecrow"],
              ["pumpkin", "dog"],
              ["carrot", null],
              [null, "decoy"],
            ] as [Icon | null, Icon | null][]
          ).map(([crop, trap], i) => (
            <div key={i} className={`ht-fbed ht-fbed--${i}`}>
              <PixelIcon sprite={ICONS.lock} size={22} className="ht-flock" />
              <span className="ht-freveal">
                {crop ? <PixelIcon sprite={ICONS[crop]} size={22} /> : <i className="ht-empty">empty</i>}
                {trap && <PixelIcon sprite={ICONS[trap]} size={18} />}
              </span>
              <b className="ht-check">✓</b>
            </div>
          ))}
        </>
      );
  }
}

export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [tick, setTick] = useState(0); // restarts the auto-advance after a manual move
  const s = STEPS[step];
  const go = (d: number) => {
    setStep((i) => (i + d + STEPS.length) % STEPS.length);
    setTick((t) => t + 1);
    sfx("ui-click", { volume: 0.6 });
  };
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    const id = setTimeout(() => setStep((i) => (i + 1) % STEPS.length), AUTO_MS);
    return () => clearTimeout(id);
  }, [step, tick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") onClose();
      else if (e.code === "ArrowRight" || e.code === "Enter" || e.code === "Space" || e.code === "KeyD") goRef.current(1);
      else if (e.code === "ArrowLeft" || e.code === "KeyA") goRef.current(-1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="ht" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to play">
      <ol className="ht-flow">
        {FLOW.map((f, i) => (
          <li key={f} className={i === s.flow ? "on" : ""}>
            {f}
            {i === 3 && <span className="ht-loop">↻ ×7</span>}
          </li>
        ))}
      </ol>

      <div className="ht-head">
        <span className="ht-num">{step + 1}</span>
        <h2>{s.title}</h2>
      </div>

      <div className={`ht-stage ht-stage--${s.scene}`} key={`${s.scene}-${tick}`}>
        <div className="ht-ground" />
        <Scene name={s.scene} />
      </div>

      <div className="ht-views">
        <div className="ht-view ht-view--you">
          <b>👁 YOU SEE</b>
          <span>
            {s.you.icons.map((ic) => (
              <PixelIcon key={ic} sprite={ICONS[ic]} size={20} />
            ))}
            {s.you.text}
          </span>
        </div>
        <div className="ht-view ht-view--them">
          <b>👥 NEIGHBOURS SEE</b>
          <span>
            {s.them.icons.map((ic) => (
              <PixelIcon key={ic} sprite={ICONS[ic]} size={20} />
            ))}
            {s.them.text}
          </span>
        </div>
      </div>

      <div className="ht-say">
        <img src={char("grandma")} alt="" className="ht-say__face" />
        <div>
          <b>OMA HILDE</b>
          <p>{s.say}</p>
          <small>🎮 {s.hint}</small>
        </div>
      </div>

      <div className="ht-nav">
        <button onClick={() => go(-1)} aria-label="Previous">◀</button>
        <span className="ht-dots">
          {STEPS.map((_, i) => (
            <button
              key={i}
              className={i === step ? "on" : ""}
              aria-label={`Step ${i + 1}`}
              onClick={() => {
                setStep(i);
                setTick((t) => t + 1);
                sfx("ui-click", { volume: 0.6 });
              }}
            />
          ))}
        </span>
        <button onClick={() => go(1)} aria-label="Next">▶</button>
        <button className="ht-close" onClick={onClose}>
          Close ✕
        </button>
      </div>
    </div>
  );
}
