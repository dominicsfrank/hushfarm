/**
 * Life in the valley, paid for in cUSDT: your look, your house's paint, a bike
 * or a scooter, a ring (and a wedding), and money sent home to your parents.
 *
 * None of it changes who wins the festival; gold (cGOLD onchain) is still the
 * only currency inside the farming game. Onchain, every payment is a real
 * confidential transfer of Zama's cUSDT (ERC-7984): the amount is encrypted, so
 * the valley never learns what you spent or what you sent home.
 *
 * Kept apart from `useGame` so a new season (which resets the farm) never
 * touches any of this.
 */
import { create } from "zustand";
import type { AssetName } from "@/three/assets";
import { runtime } from "@/three/shared";
import { farmChain, onchain } from "@/web3/chain";
import { sfx } from "./audio";
import { Crop, Defense, type Plot, useGame } from "./store";
import { HOME_DOOR } from "./world";

export interface Outfit { id: string; name: string; model: AssetName; price: number }
/** BlockImagine characters that share the farmer's rig (same bones, a walk clip). */
export const OUTFITS: Outfit[] = [
  { id: "farmer", name: "Straw Hat & Overalls", model: "farmer", price: 0 },
  { id: "farmer-woman", name: "Sunday Dress", model: "farmer-woman", price: 40 },
  { id: "rancher", name: "Rancher", model: "rancher", price: 40 },
  { id: "milkmaid", name: "Dairy Apron", model: "milkmaid", price: 40 },
  { id: "shepherd", name: "Shepherd's Smock", model: "shepherd", price: 50 },
  { id: "beekeeper", name: "Beekeeper Suit", model: "beekeeper", price: 60 },
];

export interface Paint { id: string; name: string; wall: string; roof: string | null; price: number }
/** House paint: a wash over the walls and, optionally, a new roof colour. */
export const PAINTS: Paint[] = [
  { id: "classic", name: "Classic", wall: "#ffffff", roof: null, price: 0 },
  { id: "butter", name: "Butter & Blue", wall: "#ffefb0", roof: "#3f6fb5", price: 60 },
  { id: "mint", name: "Mint & Pine", wall: "#d4f2cc", roof: "#2f7a4a", price: 60 },
  { id: "rose", name: "Rose & Plum", wall: "#ffd6dc", roof: "#7a3a8a", price: 60 },
  { id: "sky", name: "Sky & Terracotta", wall: "#d4e8ff", roof: "#c0542a", price: 60 },
];

export type RideId = "bike" | "scooter";
export interface Ride { id: RideId; name: string; price: number; speed: number; colors: string[] }
export const RIDES: Record<RideId, Ride> = {
  bike: { id: "bike", name: "Village Bicycle", price: 80, speed: 1.55, colors: ["#2f8f5b", "#c0392b", "#2f6fb5"] },
  scooter: { id: "scooter", name: "Vintage Scooter", price: 300, speed: 2.3, colors: ["#8fd3c7", "#f2c14e", "#e57a8a"] },
};

export const RING_PRICE = 250;
export interface Suitor { id: string; name: string; model: AssetName; blurb: string }
/** Villagers who aren't competing in the festival (so a wedding never decides a season). */
export const SUITORS: Suitor[] = [
  { id: "anna", name: "Anna", model: "milkmaid", blurb: "Runs the dairy stall in the square. Hums while she works." },
  { id: "theo", name: "Theo", model: "beekeeper", blurb: "The beekeeper at the end of the back path. Smells of honey." },
];

/** Your parents, back home in the city across the sea. */
export const PARENTS = { mum: { name: "Mum", model: "gardener" as AssetName }, dad: { name: "Dad", model: "grandpa" as AssetName }, home: "Lindenbrook" };
const NEEDS = [
  { ask: "The roof leaks again and the rain won't stop. Could you help us patch it?", amount: 40, gift: "pumpkin" },
  { ask: "Dad's back is acting up and the medicine costs more this month.", amount: 25, gift: "dog" },
  { ask: "Prices at the market went up. We're a little short for food this week.", amount: 30, gift: "carrot" },
  { ask: "The old stove finally gave out. Mum misses her bread.", amount: 50, gift: "gold" },
] as const;
export type Need = (typeof NEEDS)[number];

/** What the parents pack into their thank-you letter. */
const GIFTS: Record<Need["gift"], { label: string; give: () => void }> = {
  pumpkin: { label: "3 pumpkin seeds from Dad's garden", give: () => useGame.setState((g) => ({ seeds: { ...g.seeds, [Crop.Pumpkin]: g.seeds[Crop.Pumpkin] + 3 } })) },
  carrot: { label: "5 carrot seeds wrapped in newspaper", give: () => useGame.setState((g) => ({ seeds: { ...g.seeds, [Crop.Carrot]: g.seeds[Crop.Carrot] + 5 } })) },
  dog: { label: "the neighbour's spare guard dog", give: () => useGame.setState((g) => ({ traps: { ...g.traps, [Defense.GuardDog]: g.traps[Defense.GuardDog] + 1 } })) },
  gold: { label: "a jar of Mum's bread money ($150)", give: () => useGame.setState((g) => ({ gold: g.gold + 150 })) },
};

/** Daily claim from the Sepolia test faucet (testnet only). */
export const FAUCET = 200;

export interface Letter { day: number; from: "mum" | "dad"; text: string }

export interface LifeState {
  outfit: string;
  owned: string[];
  paint: string;
  /** Vehicles you own, with the colour picked. */
  rides: Partial<Record<RideId, string>>;
  riding: RideId | null;
  /** Where the bike/scooter stands while you're on foot (null: by the porch). */
  parkedAt: [number, number] | null;
  parked: RideId | null;
  ring: boolean;
  spouse: string | null;
  /** Parents' current request, if any (answered by sending home at least `amount`). */
  need: Need | null;
  /** cUSDT sent home this season, and money still to be thanked for. */
  sentTotal: number;
  awaitingThanks: number;
  letters: Letter[];
  faucetDay: string | null;
  shopOpen: boolean;

  openShop: (open?: boolean) => void;
  claimFaucet: () => void;
  buyOutfit: (id: string) => void;
  buyPaint: (id: string) => void;
  buyRide: (id: RideId, color: string) => void;
  toggleRide: () => void;
  buyRing: () => void;
  propose: (suitor: string) => void;
  marry: () => void;
  sendHome: (amount: number) => void;
}

let cusdtMoves = 0;
/**
 * Onchain, the chain has the last word on the cUSDT balance: every payment or faucet claim ends with a user
 * decryption, applied once no other cUSDT move is still on its way.
 */
export function syncCusdt(label: string, move: () => Promise<number>, then?: () => void) {
  cusdtMoves++;
  move()
    .then((balance) => {
      if (cusdtMoves === 1) useGame.setState({ cusdt: balance });
      then?.();
    })
    .catch((e) => useGame.getState().whisper(`⛓ Onchain ${label} failed: ${(e as Error).message?.slice(0, 120) ?? e}`, "alert"))
    .finally(() => cusdtMoves--);
}

/** Decrypt the real cUSDT balance (onchain play only); practice keeps its local balance. */
export function revealCusdt() {
  if (onchain()) syncCusdt("balance", () => farmChain()!.cusdtBalance());
}

/** Pays in cUSDT; false if the balance is too low. Onchain it is a confidential transfer of Zama's cUSDT. */
function pay(amount: number, what: string): boolean {
  const g = useGame.getState();
  if (g.cusdt < amount) {
    sfx("not-enough-money");
    g.whisper(`Not enough cUSDT for ${what}. Win the festival, or claim test cUSDT from the faucet.`, "alert");
    return false;
  }
  useGame.setState({ cusdt: g.cusdt - amount });
  sfx("buy");
  if (onchain()) syncCusdt(`payment for ${what}`, () => farmChain()!.payCusdt(amount, `Shop · ${what}`));
  return true;
}
const privately = (what: string) => `${what} · paid with a **confidential cUSDT transfer**: the amount stays encrypted.`;

export const useLife = create<LifeState>((set, get) => ({
  outfit: "farmer",
  owned: ["farmer", "classic"],
  paint: "classic",
  rides: {},
  riding: null,
  parkedAt: null,
  parked: null,
  ring: false,
  spouse: null,
  need: NEEDS[2],
  sentTotal: 0,
  awaitingThanks: 0,
  letters: [{ day: 1, from: "mum", text: "We're so proud of you, our little farmer. Things are tight at home, though: food costs more every week. If you ever have a little cUSDT to spare..." }],
  faucetDay: null,
  shopOpen: false,

  openShop: (open) => set((s) => ({ shopOpen: open ?? !s.shopOpen })),
  claimFaucet: () => {
    const g = useGame.getState();
    const today = `${g.season}-${g.day}`;
    if (get().faucetDay === today) return g.whisper("The test faucet already paid out today. Come back tomorrow!", "system");
    set({ faucetDay: today });
    if (onchain()) {
      g.whisper(`Minting **${FAUCET} test USDT** and wrapping it into Zama's confidential cUSDT. It arrives in a few moments.`, "system");
      return syncCusdt("faucet claim", () => farmChain()!.claimCusdt(FAUCET), () => {
        sfx("sell-coins");
        useGame.getState().whisper(`**${FAUCET} test cUSDT** arrived. Your balance is encrypted onchain: only you can decrypt it.`, "system");
      });
    }
    useGame.setState({ cusdt: g.cusdt + FAUCET });
    sfx("sell-coins");
    g.whisper(`Claimed **${FAUCET} practice cUSDT**. Play onchain for real cUSDT from Zama's test faucet.`, "system");
  },
  buyOutfit: (id) => {
    const o = OUTFITS.find((x) => x.id === id);
    if (!o) return;
    if (!get().owned.includes(id)) {
      if (!pay(o.price, o.name)) return;
      set((s) => ({ owned: [...s.owned, id] }));
      useGame.getState().whisper(privately(`New look: **${o.name}**`), "system");
    }
    set({ outfit: id });
  },
  buyPaint: (id) => {
    const p = PAINTS.find((x) => x.id === id);
    if (!p) return;
    if (!get().owned.includes(id)) {
      if (!pay(p.price, `${p.name} paint`)) return;
      set((s) => ({ owned: [...s.owned, id] }));
      useGame.getState().whisper(privately(`Your house got a fresh coat of **${p.name}**`), "system");
    }
    set({ paint: id });
  },
  buyRide: (id, color) => {
    const r = RIDES[id];
    const s = get();
    if (!s.rides[id]) {
      if (!pay(r.price, `the ${r.name}`)) return;
      useGame.getState().whisper(privately(`You bought a **${r.name}**! Press **R** to hop on`), "system");
      set({ parked: id, parkedAt: null });
    }
    set((st) => ({ rides: { ...st.rides, [id]: color }, parked: st.riding ? st.parked : id }));
  },
  toggleRide: () => {
    const s = get();
    const g = useGame.getState();
    if (s.riding) return set({ riding: null, parked: s.riding, parkedAt: [runtime.player.x, runtime.player.z] });
    const ride = s.parked ?? (Object.keys(s.rides)[0] as RideId | undefined);
    if (!ride) return g.whisper("You don't own a bike or scooter yet. The **cUSDT shop** sells them.", "system");
    if (g.milking || g.cutscene) return;
    const at = s.parkedAt ?? PORCH;
    if (Math.hypot(runtime.player.x - at[0], runtime.player.z - at[1]) > 4) return g.whisper(`Your ${RIDES[ride].name.toLowerCase()} is parked ${s.parkedAt ? "where you left it" : "by your porch"}. Walk back to it first.`, "system");
    set({ riding: ride });
    sfx("ui-click");
  },
  buyRing: () => {
    if (get().ring) return;
    if (!pay(RING_PRICE, "the ring")) return;
    set({ ring: true });
    useGame.getState().whisper(privately("A **gold ring** with a little gem, tucked safely in your pocket"), "system");
  },
  propose: (suitor) => {
    const s = get();
    const who = SUITORS.find((x) => x.id === suitor);
    if (!who || !s.ring || s.spouse) return;
    set({ spouse: suitor, riding: null });
    useGame.getState().whisper(`__${who.name}__ said **yes**! The chapel bells are ringing...`, "system");
    useGame.getState().playCutscene("wedding");
  },
  marry: () => {
    const who = SUITORS.find((x) => x.id === get().spouse);
    if (who) useGame.getState().whisper(`__${who.name}__ moved into your farmhouse and will water a few dry beds each evening.`, "system");
  },
  sendHome: (amount) => {
    if (amount <= 0 || !pay(amount, "the transfer home")) return;
    set((s) => ({ sentTotal: s.sentTotal + amount, awaitingThanks: s.awaitingThanks + amount }));
    useGame.getState().whisper("Sent cUSDT home to __Mum & Dad__ as a **confidential transfer**: only they can decrypt how much.", "system");
  },
}));

/** Beside the front porch, where a new bike or scooter is delivered and returns every morning. */
export const PORCH: [number, number] = [HOME_DOOR[0] + 2.6, HOME_DOOR[1] + 2.2];

/**
 * Runs when you go to bed, before the crops grow: your spouse waters a few dry
 * beds, your parents write back, the bike goes home to the porch.
 */
export function lifeOvernight(plots: Plot[], day: number): { plots: Plot[]; lines: string[] } {
  const s = useLife.getState();
  const lines: string[] = [];
  let out = plots;
  const spouse = SUITORS.find((x) => x.id === s.spouse);
  if (spouse) {
    let n = 0;
    out = plots.map((p) => (p.crop !== Crop.Empty && !p.watered && n < 4 ? (n++, { ...p, watered: true }) : p));
    lines.push(n ? `__${spouse.name}__ watered **${n} dry bed${n > 1 ? "s" : ""}** for you before bed. ❤` : `__${spouse.name}__ made dinner. Every bed was already watered. ❤`);
  }

  const patch: Partial<LifeState> = { riding: null, parked: s.riding ?? s.parked, parkedAt: null };
  if (s.awaitingThanks > 0) {
    // the parents answer the morning after you send something
    const need = s.need;
    const enough = need && s.awaitingThanks >= need.amount;
    const gift = enough ? GIFTS[need.gift].label : "";
    if (enough) GIFTS[need.gift].give();
    const text = enough
      ? `Thank you, sweetheart! We fixed everything. Nobody in ${PARENTS.home} knows what you sent, only that you're a good child. We packed you ${gift}.`
      : `Thank you for thinking of us! Every little bit helps. Don't forget to eat properly yourself.`;
    patch.letters = [{ day, from: Math.random() < 0.5 ? "mum" : "dad", text } as Letter, ...s.letters].slice(0, 12);
    patch.awaitingThanks = 0;
    patch.need = enough ? null : need;
    lines.push(`📮 A letter from __${PARENTS.home}__: ${enough ? `your parents sent you **${gift}**!` : "your parents say thank you."}`);
  } else if (!s.need && Math.random() < 0.4) {
    const need = NEEDS[Math.floor(Math.random() * NEEDS.length)];
    patch.need = need;
    patch.letters = [{ day, from: "mum", text: `${need.ask} (${need.amount} cUSDT would do it.)` } as Letter, ...s.letters].slice(0, 12);
    lines.push(`📮 A letter from __${PARENTS.home}__: your parents could use a little help. Open the **cUSDT shop** to send some home.`);
  }
  useLife.setState(patch);
  return { plots: out, lines };
}
