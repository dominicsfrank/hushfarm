/**
 * Cutscene scripts: a list of beats. Each beat picks a camera shot (see
 * <Cutscene/>), optionally a line of dialogue, and advances on click — or
 * after `dur` seconds for beats without dialogue.
 */
import type { AssetName } from "@/three/assets";
import { SUITORS, useLife } from "./life";
import { type CutsceneId, DAYS_PER_SEASON, type FestivalResult, PRIZE_LABEL } from "./store";

export type Shot =
  // prologue: at sea, the lake jetty, the cart ride, the farm reveal
  | "sea-wide" | "deck-letter" | "land-ho" | "harbour" | "black" | "ride-side" | "ride-town" | "ride-bridge" | "reveal"
  // festival
  | "square" | "stage" | "crowd" | "board" | "winner" | "finale"
  // wedding, in front of the chapel
  | "chapel" | "altar" | "vows" | "ring" | "married"
  // the midnight buyer collecting the shipping bin
  | "cart-road" | "cart-bin" | "cart-leave";

export interface Beat {
  shot: Shot;
  speaker?: keyof typeof SPEAKERS;
  text?: string | ((f: FestivalResult | null) => string);
  /** Seconds before an auto-advance (beats with dialogue also wait for a click). */
  dur?: number;
  title?: string | ((f: FestivalResult | null) => string);
  panel?: "reveals" | "board";
  /** Winner stands up, cheers and lifts the trophy. */
  cheer?: boolean;
  /** Fade from black as the beat starts ("in"), to black as it ends ("out", needs `dur`), or both. */
  fade?: "in" | "out" | "both";
}

export const SPEAKERS = {
  mayor: { name: "Mayor Bram", portrait: "quartermaster" as AssetName },
  navigator: { name: "Navigator Ines", portrait: "navigator" as AssetName },
  narrator: { name: "", portrait: null },
  buyer: { name: "Midnight Buyer", portrait: null },
  /** Whoever you're marrying (resolved from the life state when shown). */
  spouse: { name: "", portrait: null },
};

/** The suitor you proposed to. */
export const spouse = () => SUITORS.find((x) => x.id === useLife.getState().spouse) ?? SUITORS[0];
const VOWS: Record<string, string> = {
  anna: "I'll keep the milk pails full and your beds watered... and I'll never peek at your fields. Promise.",
  theo: "Honey on your bread every morning, and I'll guard your secrets like I guard my hives.",
};

const won = (f: FestivalResult | null) => f?.winner.id === "player";

export const CUTSCENES: Record<CutsceneId, Beat[]> = {
  prologue: [
    // I. at sea
    {
      shot: "sea-wide",
      speaker: "narrator",
      title: "Spring · somewhere at sea",
      text: "You sold everything you had in the city for a berth on a cargo ship, and a letter you have read a hundred times.",
      fade: "in",
      dur: 9,
    },
    {
      shot: "deck-letter",
      speaker: "narrator",
      text: "\"My dear grandchild — the old farm in Hushfarm Valley is yours now. The soil is good, the neighbours are curious, and every field keeps its own secrets...\"",
    },
    { shot: "deck-letter", speaker: "narrator", text: "\"...plant what you like. Nobody will ever see it unless you want them to. That is the valley's oldest rule.\" — Grandpa" },
    { shot: "land-ho", speaker: "navigator", text: "Land ho! There's Hushfarm harbour — see the lighthouse? We'll tie up at the pier in a minute, farmer!" },
    // II. the harbour
    { shot: "harbour", speaker: "mayor", text: "Ahoy there! Over here! I'm Mayor Bram — you must be old Bart's grandchild. You've got his stubborn chin!" },
    { shot: "harbour", speaker: "mayor", text: "Grab your bag and come ashore. My cart's waiting — it's a fine ride up into the valley." },
    { shot: "black", title: "The road to Hushfarm Valley...", dur: 2.8, fade: "both" },
    // III. the cart ride home
    { shot: "ride-side", speaker: "mayor", text: "And here's the valley! That's Hushfarm Town ahead — the shops, the inn, the chapel, and the square where we hold the Harvest Festival.", fade: "in" },
    { shot: "ride-town", speaker: "mayor", text: "Folks here are friendly... but every farmer keeps their fields secret. Each seed you plant is encrypted with Zama's FHE — not even the town can peek." },
    { shot: "ride-bridge", speaker: "mayor", text: "Your farm is just over the river. Oma Hilde lives right behind you, Farmer Max out east, Lena by the lake and old Gottlieb at the mill." },
    { shot: "reveal", speaker: "mayor", title: "Your Homestead", text: "Here we are! Plant and water by day, drop your harvest in the shipping bin, hide a few traps before dark. And at night... well. Some neighbours get curious." },
    { shot: "reveal", speaker: "mayor", text: `In ${DAYS_PER_SEASON} days we all meet in the square and decrypt everything. The best farmer takes home the Golden Trophy and ${PRIZE_LABEL} cUSDT. Good luck, farmer!` },
    { shot: "reveal", dur: 1.6, fade: "out" },
  ],
  festival: [
    { shot: "square", speaker: "narrator", title: (f) => `Harvest Festival · Season ${f?.season ?? ""}`, text: "The last evening of the season. Lanterns glow, and the whole valley gathers in the square...", dur: 6 },
    { shot: "stage", speaker: "mayor", text: "Friends! Another season of secret harvests is over — and not one field was ever seen by anyone but its owner!" },
    { shot: "crowd", speaker: "mayor", text: "Tonight, we decrypt everything. Who hid a Golden Crop... and who went sneaking about after dark?", panel: "reveals" },
    { shot: "board", speaker: "mayor", text: "And now the final tallies, decrypted right here in front of you!", panel: "board" },
    {
      shot: "winner",
      speaker: "mayor",
      cheer: true,
      text: (f) =>
        won(f)
          ? `The Golden Trophy and ${PRIZE_LABEL} cUSDT go to... FarmerNeo! Three cheers for our newest champion!`
          : `The Golden Trophy and ${PRIZE_LABEL} cUSDT go to... ${f?.winner.name}! Better luck next season, FarmerNeo.`,
    },
    {
      shot: "finale",
      speaker: "narrator",
      cheer: true,
      title: (f) => (won(f) ? "Champion of Hushfarm!" : "Season complete"),
      text: (f) =>
        won(f)
          ? `You won the season! ${PRIZE_LABEL} cUSDT is on its way to your wallet — a confidential transfer only you can read.`
          : "A new season starts tomorrow. Plant smarter, hide better... and keep your secrets.",
      dur: 7,
    },
  ],
  cart: [
    { shot: "cart-road", speaker: "narrator", title: "Midnight", text: "A lantern bobs up the road from town: the buyer's cart, right on time.", fade: "in", dur: 6 },
    { shot: "cart-bin", speaker: "buyer", text: "Evening, farmer! Into the cart it goes. What I pay lands in your encrypted balance: even I never see the total.", dur: 7 },
    { shot: "cart-leave", dur: 4.5, fade: "out" },
  ],
  wedding: [
    { shot: "chapel", speaker: "narrator", title: "A Wedding in Hushfarm", text: "The chapel bells ring out across the valley. Half the town has squeezed onto the benches, and the other half is peeking over the hedges...", fade: "in", dur: 8 },
    { shot: "altar", speaker: "mayor", text: () => `Friends, neighbours! We're here to join FarmerNeo and ${spouse().name}, the first wedding this valley has seen in years!` },
    { shot: "vows", speaker: "spouse", text: () => VOWS[spouse().id] ?? "I promise to keep all of your secrets." },
    { shot: "ring", speaker: "narrator", text: () => `You slide the ring onto ${spouse().name}'s finger. It was paid with a confidential cUSDT transfer: nobody in the valley will ever know what it cost.` },
    { shot: "married", speaker: "mayor", cheer: true, text: "By the power vested in me by the Hushfarm Council... you're married! Everyone, cheer!" },
    { shot: "married", speaker: "narrator", cheer: true, title: "Just Married!", text: () => `${spouse().name} moves into your farmhouse. Two farmers, one secret field.`, dur: 7, fade: "out" },
  ],
};
