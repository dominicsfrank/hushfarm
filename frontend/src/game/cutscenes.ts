/**
 * Cutscene scripts: a list of beats. Each beat picks a camera shot (see
 * <Cutscene/>), optionally a line of dialogue, and advances on click — or
 * after `dur` seconds for beats without dialogue.
 */
import type { AssetName } from "@/three/assets";
import { type CutsceneId, DAYS_PER_SEASON, type FestivalResult, PRIZE_CUSDT } from "./store";

export type Shot = "valley" | "cart" | "arrive" | "square" | "stage" | "crowd" | "board" | "winner" | "finale";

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
}

export const SPEAKERS = {
  mayor: { name: "Mayor Bram", portrait: "quartermaster" as AssetName },
  narrator: { name: "", portrait: null },
};

const won = (f: FestivalResult | null) => f?.winner.id === "player";

export const CUTSCENES: Record<CutsceneId, Beat[]> = {
  prologue: [
    {
      shot: "valley",
      speaker: "narrator",
      title: "Hushfarm Valley",
      text: "A letter came last week: \"Grandpa's old farm in Hushfarm Valley is yours now. Come quickly — the new season is starting!\"",
      dur: 7,
    },
    { shot: "cart", speaker: "mayor", text: "Welcome, welcome! I'm Mayor Bram. That's Hushfarm Town behind us — the shops, the inn, the chapel, and the square where we hold the Harvest Festival." },
    { shot: "cart", speaker: "mayor", text: "Your grandfather's farm is just across the river. Oma Hilde lives right behind you, Farmer Max out east, Lena down by the lake and old Gottlieb at the mill." },
    { shot: "cart", speaker: "mayor", text: "Folks here are friendly... but every farmer keeps their fields secret. Each seed you plant is encrypted with Zama's FHE — not even the town can peek." },
    { shot: "arrive", speaker: "mayor", text: "Plant and water by day, drop your harvest in the shipping bin, hide a few traps before dark. And at night... well. Some neighbours get curious." },
    { shot: "arrive", speaker: "mayor", text: `In ${DAYS_PER_SEASON} days we all meet in the square and decrypt everything. The best farmer takes home the Golden Trophy and ${PRIZE_CUSDT} cUSDT. Good luck, farmer!` },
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
          ? `The Golden Trophy and ${PRIZE_CUSDT} cUSDT go to... FarmerNeo! Three cheers for our newest champion!`
          : `The Golden Trophy and ${PRIZE_CUSDT} cUSDT go to... ${f?.winner.name}! Better luck next season, FarmerNeo.`,
    },
    {
      shot: "finale",
      speaker: "narrator",
      cheer: true,
      title: (f) => (won(f) ? "Champion of Hushfarm!" : "Season complete"),
      text: (f) =>
        won(f)
          ? `You won the season! ${PRIZE_CUSDT} cUSDT is on its way to your wallet — a confidential transfer only you can read.`
          : "A new season starts tomorrow. Plant smarter, hide better... and keep your secrets.",
      dur: 7,
    },
  ],
};
