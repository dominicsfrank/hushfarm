"use client";
/**
 * Picks the music for where you are and what's happening, and plays the sound
 * of game events (farm work, the Gazette, the festival, the map, UI clicks).
 */
import { useEffect, useState } from "react";
import { isMuted, onMuteChange, playMusic, setMuted, sfx, type Track, unlockAudio } from "@/game/audio";
import { CUTSCENES } from "@/game/cutscenes";
import { type ActionKind, useGame } from "@/game/store";
import { inTown } from "@/game/world";
import { runtime } from "@/three/shared";

/** Sounds for each farm action: [clip, delay ms, volume], timed to the animation. */
const ACTION_SFX: Record<ActionKind, [Parameters<typeof sfx>[0], number, number][]> = {
  plant: [["hoe-dig", 0, 0.8], ["seed-plant", 200, 1], ["seed-plant", 450, 1], ["seed-plant", 700, 1]],
  water: [["watering", 150, 1], ["splash", 450, 0.35]],
  harvest: [["scythe-swish", 120, 1], ["harvest-pop", 350, 1], ["pickup-item", 650, 0.6]],
  trap: [["hoe-dig", 120, 1], ["hoe-dig", 520, 1], ["place-item", 760, 0.8]],
  steal: [["bush-rustle", 0, 1]],
  ship: [],
  refill: [["splash", 250, 0.7], ["watering", 700, 0.6]],
  milk: [["splash", 60, 0.35]],
  clear: [["hoe-dig", 150, 1], ["bush-rustle", 400, 0.7], ["hoe-dig", 700, 1]],
};

function chooseTrack(): Track {
  const s = useGame.getState();
  if (!s.started) return "menu";
  if (s.cutscene === "festival") return "festival";
  if (s.cutscene === "prologue") return "morning";
  if (s.phase === "NIGHT") return "night";
  const p = runtime.player;
  if (inTown(p.x, p.z)) return "town";
  return s.phase === "MORNING" ? "morning" : "farm";
}

export function AudioDirector() {
  useEffect(() => {
    // sound can only start after the player touches the page
    const unlock = () => {
      unlockAudio();
      playMusic(chooseTrack());
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    // a soft click on every HUD / menu button
    const click = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest("button")) sfx("ui-click", { volume: 0.5 });
    };
    window.addEventListener("click", click, true);
    const music = setInterval(() => playMusic(chooseTrack()), 800);

    const unsub = useGame.subscribe((s, prev) => {
      if (s.lastAction && s.lastAction !== prev.lastAction)
        for (const [name, delay, volume] of ACTION_SFX[s.lastAction.kind]) setTimeout(() => sfx(name, { volume }), delay);
      if (s.gazette && !prev.gazette) {
        sfx("jingle-good-night", { jitter: 0 });
        setTimeout(() => sfx("jingle-new-day", { jitter: 0 }), 1500);
      }
      if (s.mapOpen !== prev.mapOpen) sfx(s.mapOpen ? "menu-open" : "menu-close");
      if (s.pinned && s.pinned !== prev.pinned) sfx("ui-confirm");
      if (!s.pinned && prev.pinned && !s.mapOpen) sfx("pickup-item"); // arrived (or unpinned)
      if (s.whispers[0] !== prev.whispers[0] && (s.whispers[0]?.kind === "alert" || s.whispers[0]?.kind === "raid")) sfx("notification", { volume: 0.7 });
      if (s.cutscene === "festival" && prev.cutscene !== "festival") sfx("jingle-festival", { jitter: 0 });
      if (s.cutscene === "festival" && s.beat !== prev.beat && CUTSCENES.festival[s.beat]?.cheer && !CUTSCENES.festival[prev.beat]?.cheer)
        sfx(s.festival?.winner.id === "player" ? "jingle-quest-complete" : "jingle-fail", { jitter: 0 });
      if (s.phase !== prev.phase && s.phase === "DUSK") sfx("notification", { volume: 0.5 });
      if (s.raidUsed && !prev.raidUsed) sfx("bush-rustle");
    });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("click", click, true);
      clearInterval(music);
      unsub();
    };
  }, []);
  return null;
}

/** 🔊 / 🔇 toggle (remembered in this browser). */
export function MuteButton() {
  const [muted, setM] = useState(false);
  useEffect(() => {
    setM(isMuted());
    return onMuteChange(setM);
  }, []);
  return (
    <button className="mute-btn" title={muted ? "Sound on" : "Sound off"} onClick={() => setMuted(!muted)}>
      {muted ? "🔇" : "🔊"}
    </button>
  );
}
