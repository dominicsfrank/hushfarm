/**
 * Music and sound effects.
 *
 * - Music: looping tracks decoded into WebAudio buffers and looped at their
 *   exact length (no gap), cross-faded when the place or time of day changes
 *   (see <AudioDirector/>). Each track is fetched the first time it's needed.
 * - SFX: short clips decoded once into WebAudio buffers, played with a little
 *   random pitch so repeated sounds (footsteps, coins) don't feel robotic.
 *
 * Browsers only allow sound after a user gesture, so `unlockAudio()` runs on
 * the first click / key press. Credits: public/audio/CREDITS.txt.
 */
export const SFX = [
  "seed-plant", "watering", "harvest-pop", "scythe-swish", "hoe-dig", "sell-coins", "buy",
  "not-enough-money", "shop-bell", "ui-click", "ui-confirm", "ui-back", "ui-error", "ui-hover", "menu-open", "menu-close", "notification",
  "typing", "sleep", "jingle-new-day", "jingle-good-night", "jingle-festival", "jingle-fail", "jingle-quest-complete",
  "pickup-item", "pickup-rare", "place-item", "gate", "splash", "bush-rustle", "chest-open",
] as const;
export type Sfx = (typeof SFX)[number];

export const TRACKS = ["menu", "farm", "morning", "town", "night", "festival"] as const;
export type Track = (typeof TRACKS)[number];
/** Exact loop length of each track in seconds (MP3 decoding adds padding after it). */
const LOOP_SECONDS: Record<Track, number> = { menu: 47.995646, morning: 47.995646, farm: 39.996372, town: 47.995646, night: 53.998005, festival: 42.144218 };

const MUSIC_VOLUME = 0.26;
const SFX_VOLUME = 0.75;
const FADE_S = 1.6;

/**
 * One audio engine per page, kept on `globalThis`: dev hot-reload can load this
 * module twice, and every copy must share the same (already unlocked) context.
 */
type Engine = { ctx: AudioContext; sfxGain: GainNode; musicGain: GainNode; buffers: Map<Sfx, AudioBuffer> };
const g = globalThis as unknown as { __hushfarmAudio?: Engine };
let ctx: AudioContext | null = g.__hushfarmAudio?.ctx ?? null;
let sfxGain: GainNode | null = g.__hushfarmAudio?.sfxGain ?? null;
const buffers: Map<Sfx, AudioBuffer> = g.__hushfarmAudio?.buffers ?? new Map();
const musicBuffers = new Map<Track, Promise<AudioBuffer>>();
let musicGain: GainNode | null = g.__hushfarmAudio?.musicGain ?? null;
let playing: { track: Track; src: AudioBufferSourceNode; gain: GainNode } | null = null;
let current: Track | null = null;
let wanted: Track | null = null;
/** The track whose clip is being fetched and decoded right now. */
let loading: Track | null = null;
let muted = readMuted();
const listeners = new Set<(m: boolean) => void>();

function readMuted() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("hushfarm-muted") === "1";
  } catch {
    return false;
  }
}

/** Create the audio context and start loading every clip. Safe to call repeatedly. */
export function unlockAudio() {
  if (typeof window === "undefined") return;
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  ctx = new AudioContext();
  sfxGain = ctx.createGain();
  sfxGain.gain.value = muted ? 0 : SFX_VOLUME;
  sfxGain.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = muted ? 0 : MUSIC_VOLUME;
  musicGain.connect(ctx.destination);
  g.__hushfarmAudio = { ctx, sfxGain, musicGain, buffers };
  for (const name of SFX) {
    fetch(`/audio/sfx/${name}.mp3`)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx!.decodeAudioData(b))
      .then((buf) => buffers.set(name, buf))
      .catch(() => {});
  }
  if (wanted) playMusic(wanted); // a track was asked for before the first click
}

/** Play a clip once; with `duration` (seconds) it fades out and stops there, for a long clip used as a short sound. */
export function sfx(name: Sfx, opts: { volume?: number; rate?: number; jitter?: number; duration?: number } = {}, retries = 8) {
  const { volume = 1, rate = 1, jitter = 0.06, duration } = opts;
  if (!ctx || !sfxGain || muted) return;
  if (ctx.state !== "running") void ctx.resume(); // the browser may have put it to sleep
  const buf = buffers.get(name);
  if (!buf) {
    // still loading (e.g. the very first click): try again shortly instead of dropping it
    if (retries > 0) setTimeout(() => sfx(name, opts, retries - 1), 150);
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g).connect(sfxGain);
  src.start();
  if (duration) {
    const t = ctx.currentTime;
    g.gain.setValueAtTime(volume, t + Math.max(0, duration - 0.1));
    g.gain.linearRampToValueAtTime(0, t + duration);
    src.stop(t + duration + 0.02);
  }
}

/** Loop a clip until the returned `stop()` is called (it fades out). Used for typing under dialogue. */
export function sfxLoop(name: Sfx, volume = 1): { stop: () => void } {
  const buf = buffers.get(name);
  if (!ctx || !sfxGain || muted || !buf) return { stop: () => {} };
  if (ctx.state !== "running") void ctx.resume();
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(volume, t + 0.05);
  src.connect(g).connect(sfxGain);
  src.start(t, Math.random() * buf.duration * 0.6); // start somewhere in the recording so lines don't all sound the same
  let stopped = false;
  return {
    stop: () => {
      if (stopped || !ctx) return;
      stopped = true;
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0, now + 0.12);
      src.stop(now + 0.15);
    },
  };
}

function loadTrack(track: Track) {
  let p = musicBuffers.get(track);
  if (!p) {
    p = fetch(`/audio/music/${track}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx!.decodeAudioData(b));
    musicBuffers.set(track, p);
  }
  return p;
}

/** Cross-fade to `track` (null = silence). Called again and again; it starts a track that isn't sounding yet. */
export function playMusic(track: Track | null) {
  wanted = track;
  if (!ctx || !musicGain) return;
  // the browser can put the context to sleep (a tab in the background, an early gesture): wake it on every call
  if (ctx.state !== "running") void ctx.resume();
  // already playing or on its way: nothing to do. A failed load or a lost source falls through and tries again.
  if (track === current && (track === null || playing?.track === track || loading === track)) return;
  current = track;
  const now = ctx.currentTime;
  if (playing) {
    const { src, gain } = playing;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE_S);
    src.stop(now + FADE_S + 0.05);
    playing = null;
  }
  if (!track) return;
  loading = track;
  void loadTrack(track).then((buffer) => {
    if (loading === track) loading = null;
    if (!ctx || !musicGain || current !== track) return; // something else was asked for meanwhile
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.min(LOOP_SECONDS[track], buffer.duration);
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + FADE_S);
    src.connect(gain).connect(musicGain);
    src.start(t);
    playing = { track, src, gain };
  }).catch(() => {
    // a fetch that failed while the 3D assets were loading, or a decode error: forget it, the next call retries
    musicBuffers.delete(track);
    if (loading === track) loading = null;
  });
}

export const isMuted = () => muted;

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem("hushfarm-muted", m ? "1" : "0");
  } catch {}
  if (sfxGain) sfxGain.gain.value = m ? 0 : SFX_VOLUME;
  if (musicGain && ctx) musicGain.gain.setTargetAtTime(m ? 0 : MUSIC_VOLUME, ctx.currentTime, 0.2);
  listeners.forEach((l) => l(m));
}

export function onMuteChange(l: (m: boolean) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
