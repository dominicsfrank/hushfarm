/**
 * The onchain side of Hushfarm: HushfarmGame.sol on Sepolia, with Zama's SDK (@zama-fhe/sdk) for the FHE side.
 *
 * Practice mode (the default) never loads any of this: the game plays exactly the
 * same rules locally, without a wallet or a single transaction. "Play onchain"
 * makes a burner wallet in the browser, tops it up from the sponsor, and from
 * then on every secret move is also a transaction: crops and traps are encrypted
 * in the browser, raids and night thieves are resolved on ciphertext, and each
 * answer is decrypted for this player alone. Moves go through one queue, so they
 * land onchain in the order you made them while the game itself never waits.
 */
import { BaseWallet, Contract, type Signer, type TransactionReceipt, Wallet, zeroPadValue } from "ethers";
import { trapChangedAfter } from "@/game/verify";
import type { FheChain } from "@zama-fhe/sdk/chains";
import type { ClearValue, ZamaSDK } from "@zama-fhe/sdk";
import { create } from "zustand";
import { FARMS, plotLabel } from "@/game/world";
import deployment from "./deployment.json";
import { archiveProvider, burner, fund, nextRpc, type Player, pickRpc, provider, RPC_URL } from "./wallet";

export const GAME_ADDRESS = (deployment as { address: string | null }).address;
/** The block the game was deployed in: event queries start there. */
const DEPLOY_BLOCK = (deployment as { deployBlock?: number }).deployBlock ?? 0;
/** The players' purses: Hushfarm Gold (cGOLD), an ERC-7984 confidential token the game mints and burns. */
export const GOLD_ADDRESS = (deployment as { gold?: { address: string } }).gold?.address ?? null;
/** Onchain play is offered only once the contract is deployed (see contracts/scripts/export-frontend.cjs). */
export const ONCHAIN_READY = !!GAME_ADDRESS;
/** In versus, a real rival borrows this neighbour's farm: you walk there and dig like any night raid. */
export const RIVAL_FARM = "gottlieb";
const RESIDENTS = new Set(((deployment as { residents?: string[] }).residents ?? []).map((a) => a.toLowerCase()));
const NAMES = [
  "Juniper", "Basil", "Clover", "Hazel", "Rowan", "Sage", "Willow", "Fennel", "Poppy", "Thistle", "Bramble", "Maple",
  "Sorrel", "Tansy", "Yarrow", "Linden", "Aster", "Briar", "Cedar", "Daisy", "Elder", "Fern", "Heather", "Ivy",
  "Laurel", "Moss", "Nettle", "Olive", "Primrose", "Reed", "Saffron", "Tamsin",
];
/** A friendly farmer name for an address, always the same one ("Juniper"). */
export const farmerName = (address: string) => NAMES[parseInt(address.slice(2, 6), 16) % NAMES.length];
/** A real farmer growing a season right now: the beds they planted are public, what grows there is not. */
export interface Rival { address: string; name: string; planted: number[]; resident: boolean }

/**
 * Zama's own confidential USDT on Sepolia (cUSDTMock, from the official testnet registry): an ERC-7984 wrapper
 * around a test USDT that anyone may mint. The life shop pays with it onchain; the farming game itself uses cGOLD.
 */
export const CUSDT_ADDRESS = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
const USDT_ADDRESS = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";
const CUSDT_UNIT = BigInt(1_000_000); // 6 decimals, wrapped 1:1
const CUSDT_ABI = [
  "function wrap(address to, uint256 amount)",
  "function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
];
const USDT_ABI = ["function mint(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)"];
/** Where shop payments and the money sent home go: the deployer's test address. */
const TILL = (deployment as { deployer?: string }).deployer ?? null;

/** Versus (raiding real players) needs a deployment with raidPlayer. */
export const VERSUS_READY = (deployment as { abi: { name?: string }[] }).abi.some((x) => x.name === "raidPlayer");
/** Sepolia's base fee sits near zero; a small fixed price keeps a whole season well under 0.002 ETH. */
const GAS_PRICE = BigInt(50_000_000);
// endDay's thief is drawn from block.prevrandao, unknown when gas is estimated: the estimate can take the cheap
// "nobody came" path and then run out of gas. The 7th night also opens the festival and its replay (about 2M gas
// on the mock with every bed planted and a raid each night, roughly twice that on Sepolia): this leaves room.
const END_DAY_GAS = BigInt(8_000_000);

export type TxState = "encrypting" | "sending" | "confirmed" | "decrypting" | "done" | "failed";
/** `label` is the move in the game's words; `fn` and `note` are what happens onchain, for the curious. */
export interface ChainTx { id: number; label: string; fn: string; note: string; hash?: string; state: TxState }
/** A finished season as anyone can check it: KMS-signed results, the revealed board and the finalize transaction. */
export interface VerifiedSeason {
  /** whose season this is: the player, or anyone's when opened from a ?verify= link */
  player: string;
  season: number;
  earnings: number;
  golden: boolean;
  /** every bed that held something this season: crop and trap codes, publicly decrypted after the festival */
  beds: { bed: number; crop: number; defense: number }[];
  /** the season replayed: each raid's outcome with the trap that was really sealed on that bed and what is left of
   *  its crop after the raid (a rival's bed stays theirs until their own festival: `crop` and `trap` are -1) */
  raids: { rival: string | null; farm: number; bed: number; outcome: number; crop: number; trap: number }[];
  /** versus: rivals' raids on your farm, with your crop and trap that night */
  visits: { raider: string; bed: number; outcome: number; crop: number; trap: number }[];
  /** each night: the bed a thief tried (255: nobody) and the report */
  nights: { bed: number; report: number; trapChanged?: boolean }[];
  finalizeTx: string;
  /** The replay could not be decrypted yet (the testnet relayer was busy): the panel offers to try again. */
  replayFailed?: boolean;
}

interface ChainState {
  mode: "practice" | "onchain";
  /** Connecting: loading keys, funding the burner, starting or restoring the season. */
  stage: string | null;
  error: string | null;
  address: string | null;
  kind: Player["kind"] | null;
  txs: ChainTx[];
  /** The decrypted onchain purse (only after the player asks). */
  purse: number | null;
  /** Set while the relayer or the RPC keeps saying "not yet": the game says so instead of looking stuck. */
  busy: boolean;
  /** The last festival, verified onchain (shown in the Verify panel until dismissed). */
  verified: VerifiedSeason | null;
  /** Solo raids sealed neighbours; versus raids real players. */
  play: "solo" | "versus";
  /** Versus: farmers you could raid tonight, and the one whose farm you are visiting. */
  rivals: Rival[];
  rival: Rival | null;
  /** Versus: how many visits to your farm this season you have already been told about. */
  visitsSeen: number;
  /** A season's replay is being loaded (after a festival, or from a ?verify= link). */
  verifying: boolean;
}
export const useChain = create<ChainState>(() => ({ mode: "practice", stage: null, error: null, address: null, kind: null, txs: [], purse: null, busy: false, verified: null, play: "solo", rivals: [], rival: null, visitsSeen: 0, verifying: false }));
export const onchain = () => useChain.getState().mode === "onchain";

let txId = 0;
function track(label: string, fn: string, note: string): (patch: Partial<ChainTx>) => void {
  const id = ++txId;
  useChain.setState((s) => ({ txs: [{ id, label, fn, note, state: "encrypting" as TxState }, ...s.txs].slice(0, 12) }));
  return (patch) => useChain.setState((s) => ({ txs: s.txs.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
}

/**
 * Zama's SDK, loaded once per page: a read-only instance (public decryption needs no wallet), the Sepolia chain
 * pointed at the RPC that answers, and the FHE public key (about 50 MB). Fetching that key also loads the WASM, so
 * the title screen starts it while the player reads the menu; each player's own SDK reuses it.
 */
/**
 * The SDK waits up to an hour on a relayer request by default, retrying quietly through 429s and 503s: cap it, so a
 * busy testnet relayer fails over to our own retry (and the "village is busy" notice) instead of a silent stall.
 */
const RELAYER_TIMEOUT = 60_000;
type Fhe = { readonly base: ZamaSDK; readonly chain: FheChain; readonly key: Awaited<ReturnType<ZamaSDK["relayer"]["fetchFheEncryptionKeyBytes"]>> };
let sdk: Promise<Fhe> | null = null;
export function loadFhevm(): Promise<Fhe> {
  sdk ??= (async () => {
    const [{ ZamaSDK, createConfig }, { EthersProvider }, { web }, { sepolia }] = await Promise.all([
      import("@zama-fhe/sdk"),
      import("@zama-fhe/sdk/ethers"),
      import("@zama-fhe/sdk/web"),
      import("@zama-fhe/sdk/chains"),
    ]);
    // the testnet relayer now and then drops the first connection, and a public RPC can stall for minutes: give
    // each try a deadline, and move to the next RPC when one fails
    await pickRpc();
    return retry(async () => {
      try {
        const chain = { ...sepolia, network: RPC_URL } as const satisfies FheChain;
        const base = new ZamaSDK(createConfig({ chains: [chain], provider: new EthersProvider({ provider: provider() }), relayers: { [chain.id]: web({ timeout: RELAYER_TIMEOUT }) } }));
        const key = await Promise.race([
          base.relayer.fetchFheEncryptionKeyBytes(),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Zama's relayer is not answering")), 40000)),
        ]);
        return { base, chain, key };
      } catch (e) {
        await nextRpc();
        throw e;
      }
    }, 6);
  })();
  sdk.catch(() => {
    sdk = null;
  });
  return sdk;
}

/** The RPC turned a transaction down before broadcasting it (a revert in the simulation, or no ETH seen yet). */
const refused = (e: unknown) => ["CALL_EXCEPTION", "INSUFFICIENT_FUNDS"].includes((e as { code?: string }).code ?? "");

/** Look a handle up in a decryption result, whatever case the hex came back in. */
const clear = (values: Record<string, ClearValue>, handle: string) => values[handle] ?? values[handle.toLowerCase()];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let waiting = 0;
/**
 * The relayer and the public RPC both lag a few blocks behind a fresh transaction, and the testnet relayer is
 * sometimes busy (503): keep asking. After a few misses the game says the village is busy rather than look stuck.
 */
async function retry<T>(fn: () => Promise<T>, tries = 60, ms = 4000): Promise<T> {
  let flagged = false;
  try {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (i >= tries) throw e;
        if (i === 3 && !flagged) {
          flagged = true;
          if (waiting++ === 0) useChain.setState({ busy: true });
        }
        await sleep(Math.min(ms, 1500 + i * 500));
      }
    }
  } finally {
    if (flagged && --waiting === 0) useChain.setState({ busy: false });
  }
}

/** Neighbour index onchain (the order of FARMS without the player). */
export const NEIGHBOUR_INDEX: Record<string, number> = { hilde: 0, max: 1, lena: 2, gottlieb: 3 };
/** The neighbour's first name, short enough for the onchain panel ("Oma Hilde" -> "Hilde"). */
export const neighbourName = (i: number) => FARMS.find((f) => NEIGHBOUR_INDEX[f.id] === i)?.owner.split(" ").pop() ?? "neighbour";

/** HushfarmGame's custom errors, in the game's words. */
const PLAIN: Record<string, string> = {
  WrongPhase: "That isn't possible at this point of the season",
  BadBed: "There is no such bed on the field",
  BedTaken: "Something is already growing in that bed",
  BedEmpty: "There is nothing to harvest in that bed",
  AlreadyRaided: "You already sneaked out once tonight",
  BadNeighbour: "There is no such farm",
  BadParcel: "That parcel isn't for sale",
  AuctionBusy: "Another land auction is still running",
  AuctionNotOpen: "That auction isn't taking bids",
  AuctionStillOpen: "The auction hasn't closed yet",
  AlreadyBid: "You already placed your sealed bid",
  NothingToRefund: "There is nothing to refund",
};

export class FarmChain {
  readonly game: Contract;
  readonly reader: Contract;
  /** The same contract through an archive node, for reading past seasons. */
  private readonly past: Contract;
  readonly cusdt: Contract;
  readonly address: string;
  private readonly usdt: Contract;
  private readonly cusdtReader: Contract;
  private readonly signer: Signer;
  /** The player's own Zama SDK: encryption bound to this address, and a decryption permit it signs (once, silently). */
  #fhe: Promise<ZamaSDK> | null = null;
  readonly #wallet: Signer;
  #queue: Promise<unknown> = Promise.resolve();
  /** A burner counts its own nonces, so a lagging RPC never hands out a used one (null: ask the chain). */
  readonly #burner: boolean;
  #nonce: number | null = null;

  constructor(player: Player) {
    this.#burner = player.signer instanceof BaseWallet;
    this.signer = player.signer;
    this.#wallet = player.signer; // the SDK only signs the decryption permit, never a transaction
    this.address = player.address;
    this.game = new Contract(GAME_ADDRESS!, deployment.abi, this.signer);
    this.reader = new Contract(GAME_ADDRESS!, deployment.abi, provider());
    this.past = new Contract(GAME_ADDRESS!, deployment.abi, archiveProvider());
    this.cusdt = new Contract(CUSDT_ADDRESS, CUSDT_ABI, this.signer);
    this.usdt = new Contract(USDT_ADDRESS, USDT_ABI, this.signer);
    this.cusdtReader = new Contract(CUSDT_ADDRESS, CUSDT_ABI, provider());
  }

  /** Every move waits for the one before it: they land onchain in the order the player made them. */
  enqueue<T>(job: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(job, job);
    this.#queue = next.catch(() => undefined);
    return next;
  }

  async #send(fn: string, note: string, call: (o: { gasPrice: bigint; nonce?: number }) => Promise<{ hash: string; wait(): Promise<TransactionReceipt | null> }>, t = track(fn, fn, note)) {
    t({ state: "sending" });
    let tx: Awaited<ReturnType<typeof call>> | undefined;
    for (let i = 0; !tx; i++) {
      try {
        tx = await this.#broadcast(call);
      } catch (e) {
        // a public RPC a block behind can refuse the simulation, or not have seen the sponsor's top-up yet: nothing
        // was sent, so try again
        if (i >= 4 || !refused(e)) {
          t({ state: "failed" });
          throw this.#named(e);
        }
        await sleep(2500);
      }
    }
    t({ hash: tx.hash });
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      t({ state: "failed" });
      throw new Error(`${fn} failed`);
    }
    t({ state: "confirmed" });
    return { receipt, t };
  }

  /**
   * Moves go out one at a time (enqueue), so a burner's next nonce is the last one plus one. A send the RPC refused
   * before broadcasting keeps its nonce for the retry; after any other error the chain is asked again.
   */
  async #broadcast<T>(call: (o: { gasPrice: bigint; nonce?: number }) => Promise<T>): Promise<T> {
    if (!this.#burner) return call({ gasPrice: GAS_PRICE });
    const nonce = (this.#nonce ??= await retry(() => this.signer.getNonce("pending"), 4));
    try {
      const tx = await call({ gasPrice: GAS_PRICE, nonce });
      this.#nonce = nonce + 1;
      return tx;
    } catch (e) {
      if (!refused(e)) this.#nonce = null;
      throw e;
    }
  }

  /** Give a contract revert its name (WrongPhase, BedTaken...) so the message makes sense. */
  #named(e: unknown) {
    const err = e as { data?: string; info?: { error?: { data?: string } } };
    const data = err.data ?? err.info?.error?.data;
    try {
      const parsed = data ? this.game.interface.parseError(data) : null;
      if (parsed) return new Error(`${PLAIN[parsed.name] ?? "The farm refused that move"} (${parsed.name})`);
    } catch {
      /* not one of ours */
    }
    return e;
  }

  #index(receipt: TransactionReceipt, event: string, arg: string): number {
    for (const log of receipt.logs) {
      try {
        const p = this.game.interface.parseLog(log);
        if (p?.name === event) return Number(p.args[arg]);
      } catch {
        /* a log of another contract */
      }
    }
    throw new Error(`${event} missing from the receipt`);
  }

  /** Read at (or after) the block of our last transaction, so a lagging RPC node never answers from the past. */
  #read<T>(fn: string, args: unknown[], block?: number): Promise<T> {
    return retry(() => this.reader[fn](...args, block ? { blockTag: block } : {}) as Promise<T>);
  }

  /** Read at a past block: the archive node first, the live RPC if that fails (fine for recent blocks). */
  #readAt<T>(fn: string, args: unknown[], block: number): Promise<T> {
    return retry(() => (this.past[fn](...args, { blockTag: block }) as Promise<T>).catch(() => this.reader[fn](...args, { blockTag: block }) as Promise<T>));
  }

  #sdk() {
    this.#fhe ??= (async () => {
      const [{ ZamaSDK }, { createConfig }, { web }, f] = await Promise.all([import("@zama-fhe/sdk"), import("@zama-fhe/sdk/ethers"), import("@zama-fhe/sdk/web"), loadFhevm()]);
      return new ZamaSDK(
        createConfig({
          chains: [f.chain],
          signer: this.#wallet,
          relayers: { [f.chain.id]: web({ fheEncryptionKey: f.key, timeout: RELAYER_TIMEOUT }) },
          // the permit and the transport key pair last a day, as a game session does (the SDK's default is 30 days)
          transportKeyPairTTL: 86_400,
          permitTTL: 1,
        }),
      );
    })();
    this.#fhe.catch(() => {
      this.#fhe = null;
    });
    return this.#fhe;
  }

  /** Encrypt one value in the browser for `contract`, with the input proof that binds it to this player. */
  async #encrypt(value: bigint, type: "euint8" | "euint64", contract: string) {
    const fhe = await this.#sdk();
    const r = await retry(() => fhe.encrypt({ values: [{ value, type }], contractAddress: contract as `0x${string}`, userAddress: this.address as `0x${string}` }), 10);
    return { handles: r.encryptedValues, inputProof: r.inputProof };
  }

  #encrypt8(v: number) {
    return this.#encrypt(BigInt(v), "euint8", GAME_ADDRESS!);
  }

  /** The contracts this player decrypts from: the game, the cGOLD token that holds the purse, and Zama's cUSDT. */
  get #contracts() {
    return [GAME_ADDRESS!, ...(GOLD_ADDRESS ? [GOLD_ADDRESS] : []), CUSDT_ADDRESS] as `0x${string}`[];
  }

  /** Decrypt handles for this player alone (user decryption through the relayer), each held by `contract`. */
  async decrypt(handles: string[], contract = GAME_ADDRESS!): Promise<Record<string, bigint | boolean | string>> {
    const fhe = await this.#sdk();
    await this.#permit();
    // the ACL grant reaches the gateway a few blocks after the transaction; until then the relayer says no
    const values = await retry(() => fhe.decryption.decryptValues(handles.map((h) => ({ encryptedValue: h as `0x${string}`, contractAddress: contract as `0x${string}` }))));
    return Object.fromEntries(handles.map((h) => [h, clear(values as Record<string, ClearValue>, h) as bigint | boolean | string]));
  }

  /** One EIP-712 decryption permit for the game, cGOLD and cUSDT, signed by this player once; the SDK keeps it. */
  #permit() {
    this.#permitted ??= this.#sdk().then((fhe) => retry(() => fhe.permits.grantPermit(this.#contracts), 4));
    this.#permitted.catch(() => {
      this.#permitted = null;
    });
    return this.#permitted;
  }
  #permitted: Promise<unknown> | null = null;

  // ------------------------------------------------------------ season

  /**
   * Opening the farm: finish a festival left open, start a season if needed, and
   * otherwise restore the board (planted beds, decrypted for you) and the day.
   */
  async open(): Promise<{ season: number; day: number; beds: { crop: number; defense: number; planted: number }[] }> {
    await this.#permit();
    let phase = Number(await this.#read<bigint>("phaseOf", [this.address]));
    if (phase === 2) {
      await this.festival();
      phase = 3;
    }
    if (phase === 0 || phase === 3) {
      const { t } = await this.#send("startSeason()", "a new season, earnings back to 0", (o) => this.game.startSeason(o), track("New season", "startSeason()", "a new season, earnings back to 0"));
      t({ state: "done" });
      useChain.setState({ visitsSeen: 0 }); // each season replays its own visits
    }
    const [season, day] = await this.#read<[bigint, bigint, bigint]>("seasonOf", [this.address]);
    const planted = (await this.#read<bigint[]>("plantedDays", [this.address])).map(Number);
    const beds = planted.map((p) => ({ crop: 0, defense: 0, planted: p }));
    const handles: string[] = [];
    for (let i = 0; i < 16; i++) if (planted[i]) handles.push(await this.#read<string>("cropHandle", [this.address, i]));
    if (handles.length) {
      const clear = await this.decrypt(handles);
      let k = 0;
      for (let i = 0; i < 16; i++) if (planted[i]) beds[i].crop = Number(clear[handles[k++]]);
    }
    return { season: Number(season), day: Number(day), beds };
  }

  plant(bed: number, crop: number) {
    return this.enqueue(async () => {
      const t = track(`Secret seed · ${plotLabel(bed)}`, `plant(${bed}, encCrop)`, "golden-seed rule checked on ciphertext");
      const e = await this.#encrypt8(crop);
      await this.#send(`plant(${bed}, encCrop)`, "golden-seed rule checked on ciphertext", (o) => this.game.plant(bed, e.handles[0], e.inputProof, o), t);
      t({ state: "done" });
    });
  }

  hideTrap(bed: number, defense: number) {
    return this.enqueue(async () => {
      const t = track(defense ? `Hidden trap · ${plotLabel(bed)}` : `Trap lifted · ${plotLabel(bed)}`, `hideTrap(${bed}, encTrap)`, "nobody can tell a trap from no trap");
      const e = await this.#encrypt8(defense);
      await this.#send(`hideTrap(${bed}, encTrap)`, "externalEuint8 + input proof", (o) => this.game.hideTrap(bed, e.handles[0], e.inputProof, o), t);
      t({ state: "done" });
    });
  }

  /** Harvest a bed; resolves to the value added to your encrypted purse (0 if it wasn't ripe or was stolen). */
  harvest(bed: number) {
    return this.enqueue(async () => {
      const { receipt, t } = await this.#send(`harvest(${bed})`, "ripeness and value computed on ciphertext", (o) => this.game.harvest(bed, o), track(`Harvest · ${plotLabel(bed)}`, `harvest(${bed})`, "ripeness and value computed on ciphertext"));
      t({ state: "decrypting" });
      const h = await this.#read<string>("harvestValue", [this.address, this.#index(receipt, "Harvested", "index")], receipt.blockNumber);
      const v = Number((await this.decrypt([h]))[h]);
      t({ state: "done" });
      return v;
    });
  }

  /** Raid a neighbour's sealed bed; resolves to the outcome code (0 nothing, 1-3 stole that crop, 4 caught, 5 scared, 6 decoy). */
  raid(neighbour: number, bed: number) {
    return this.enqueue(async () => {
      const { receipt, t } = await this.#send(`raid(${neighbour}, ${bed})`, "a bed sealed by FHE.randEuint8, resolved on ciphertext", (o) => this.game.raid(neighbour, bed, o), track(`Raid · ${neighbourName(neighbour)} ${plotLabel(bed)}`, `raid(${neighbour}, ${bed})`, "a bed sealed by FHE.randEuint8, resolved on ciphertext"));
      t({ state: "decrypting" });
      const h = await this.#read<string>("raidResult", [this.address, this.#index(receipt, "Raided", "index")], receipt.blockNumber);
      const code = Number((await this.decrypt([h]))[h]);
      t({ state: "done" });
      return code;
    });
  }

  /** Go to bed; resolves to the thief's bed (255: nobody came) and the decrypted night report. */
  endDay() {
    return this.enqueue(async () => {
      const { receipt, t } = await this.#send("endDay()", "a thief's luck against your hidden traps", (o) => this.game.endDay({ ...o, gasLimit: END_DAY_GAS }), track("Night · a thief?", "endDay()", "a thief's luck against your hidden traps"));
      const index = this.#index(receipt, "NightPassed", "index");
      const [bed, h] = await this.#read<[bigint, string]>("nightReport", [this.address, index], receipt.blockNumber);
      let report = 0;
      if (Number(bed) !== 255) {
        t({ state: "decrypting" });
        report = Number((await this.decrypt([h]))[h]);
      }
      t({ state: "done" });
      return { bed: Number(bed), report };
    });
  }

  /** Try to buy a parcel with the encrypted purse; resolves to whether you own it now. */
  buyParcel(parcel: number) {
    return this.enqueue(async () => {
      const { receipt, t } = await this.#send(`buyParcel(${parcel})`, "FHE.ge(purse, price), then FHE.select", (o) => this.game.buyParcel(parcel, o), track("Land deed", `buyParcel(${parcel})`, "FHE.ge(purse, price), then FHE.select"));
      t({ state: "decrypting" });
      const h = await this.#read<string>("parcelHandle", [this.address, parcel], receipt.blockNumber);
      const owned = (await this.decrypt([h]))[h] === true;
      t({ state: "done" });
      return owned;
    });
  }

  /** Decrypt the onchain purse (the player's cGOLD balance) for the player. */
  async purse() {
    const h = await this.#read<string>("goldHandle", [this.address]);
    const v = Number((await this.decrypt([h], GOLD_ADDRESS ?? GAME_ADDRESS!))[h]);
    useChain.setState({ purse: v });
    return v;
  }

  /** The festival: public decryption of the season, KMS signatures checked onchain by finalize(). */
  festival() {
    return this.enqueue(async () => {
      const t = track("Festival reveal", "finalize(cleartexts, proof)", "Zama KMS public decryption, FHE.checkSignatures");
      t({ state: "decrypting" });
      const { base } = await loadFhevm();
      const handles = [...(await this.#read<string[]>("seasonHandles", [this.address]))];
      const res = await retry(() => base.decryption.decryptPublicValues(handles as `0x${string}`[]));
      const { receipt } = await this.#send("finalize(cleartexts, proof)", "FHE.checkSignatures", (o) => this.game.finalize(this.address, res.abiEncodedClearValues, res.decryptionProof, o), t);
      const [, earnings, golden] = await this.#read<[bigint, bigint, boolean]>("finalResult", [this.address], receipt.blockNumber);
      t({ state: "done" });
      // the replay can take a while on a busy relayer: it must not hold up the next season's moves
      this.#showVerified(receipt.blockNumber, receipt.hash, this.address).catch(() => {});
      return { earnings: Number(earnings), golden };
    });
  }

  /** Load the replay of a finished season again, from its finalize transaction (the player is read from it). */
  async verifySeason(finalizeTx: string) {
    useChain.setState({ verifying: true });
    try {
      // the live RPC may not serve an older transaction by hash: the archive node can
      const [tx, receipt] = await retry(async () => {
        for (const p of [provider(), archiveProvider()]) {
          const [t, r] = await Promise.all([p.getTransaction(finalizeTx).catch(() => null), p.getTransactionReceipt(finalizeTx).catch(() => null)]);
          if (t && r) return [t, r] as const;
        }
        throw new Error("finalize transaction not found yet");
      }, 8);
      const call = this.game.interface.parseTransaction(tx);
      if (call?.name !== "finalize" || receipt.status !== 1) throw new Error("not a successful finalize transaction");
      await this.#showVerified(receipt.blockNumber, finalizeTx, call.args[0] as string);
    } finally {
      useChain.setState({ verifying: false });
    }
  }

  /** The board was secret all season; now anyone can decrypt it, and so do we, to show what was hidden. */
  async #showVerified(block: number, finalizeTx: string, who: string) {
    const [season, earnings, golden] = await this.#readAt<[bigint, bigint, boolean]>("finalResult", [who], block);
    const result = { player: who, season: Number(season), earnings: Number(earnings), golden, finalizeTx };
    // a busy relayer can outlast one round of retries: give it a few, then let the player ask again
    for (let attempt = 1; ; attempt++) {
      try {
        const reveal = await this.#reveal(block, who);
        return useChain.setState({ verified: { ...result, ...reveal } });
      } catch (e) {
        console.warn(`season replay, attempt ${attempt}:`, e);
        if (attempt >= 3) return useChain.setState({ verified: { ...result, beds: [], raids: [], nights: [], visits: [], replayFailed: true } });
        await sleep(8000);
      }
    }
  }

  /**
   * After the festival the season is public: every bed and trap, each raid with what was really sealed on the
   * neighbour's bed, each night's report. Read it all like any observer would, with public decryption.
   */
  async #reveal(block: number, who: string) {
    const { base } = await loadFhevm();
    const zero = /^0x0+$/;
    const slots: { bed: number; crop?: string; defense?: string }[] = [];
    for (let bed = 0; bed < 16; bed++) {
      const [crop, defense] = await Promise.all([this.#readAt<string>("cropHandle", [who, bed], block), this.#readAt<string>("defenseHandle", [who, bed], block)]);
      if (!zero.test(crop) || !zero.test(defense)) slots.push({ bed, crop: zero.test(crop) ? undefined : crop, defense: zero.test(defense) ? undefined : defense });
    }
    type RaidRow = { rival?: string; farm: bigint; bed: bigint; outcome: string; sealedCrop: string; sealedTrap: string };
    type VisitRow = { raider: string; bed: bigint; outcome: string; crop: string; defense: string };
    const versus = VERSUS_READY;
    const isRival = (r: RaidRow) => !!r.rival && !/^0x0+$/.test(r.rival);
    type NightRow = { thiefBed: bigint; report: string };
    // ethers returns Result objects: copy them into plain arrays, since flatMap on an empty Result yields [0]
    const [raidRows, nightRows, visitRows] = (
      await Promise.all([
        this.#readAt<RaidRow[]>("raidReplay", [who], block),
        this.#readAt<NightRow[]>("nightReplay", [who], block),
        versus ? this.#readAt<VisitRow[]>("visitReplay", [who], block) : Promise.resolve([] as VisitRow[]),
      ])
    ).map((rows: unknown[]) => Array.from(rows)) as [RaidRow[], NightRow[], VisitRow[]];
    const handles = [
      ...slots.flatMap((x) => [x.crop, x.defense].filter((h): h is string => !!h)),
      ...raidRows.flatMap((r) => (isRival(r) ? [r.outcome] : [r.outcome, r.sealedCrop, r.sealedTrap])),
      ...visitRows.flatMap((v) => [v.outcome, v.crop, v.defense]),
      ...nightRows.filter((n) => Number(n.thiefBed) !== 255).map((n) => n.report),
    ];
    const { clearValues } = handles.length ? await retry(() => base.decryption.decryptPublicValues(handles as `0x${string}`[]), 20) : { clearValues: {} };
    const value = (h?: string) => (h ? Number(clear(clearValues as Record<string, ClearValue>, h) ?? 0) : 0);
    const changed = nightRows.some((n) => Number(n.thiefBed) !== 255) ? await this.#trapsChanged(who, block, nightRows.length).catch(() => null) : null;
    return {
      beds: slots.map((x) => ({ bed: x.bed, crop: value(x.crop), defense: value(x.defense) })).filter((x) => x.crop || x.defense),
      raids: raidRows.map((r) => ({ rival: isRival(r) ? r.rival! : null, farm: Number(r.farm), bed: Number(r.bed), outcome: value(r.outcome), crop: isRival(r) ? -1 : value(r.sealedCrop), trap: isRival(r) ? -1 : value(r.sealedTrap) })),
      visits: visitRows.map((v) => ({ raider: v.raider, bed: Number(v.bed), outcome: value(v.outcome), crop: value(v.crop), trap: value(v.defense) })),
      nights: nightRows.map((n, i) => ({ bed: Number(n.thiefBed), report: Number(n.thiefBed) === 255 ? 0 : value(n.report), trapChanged: changed?.[i] ?? false })),
    };
  }

  /**
   * Which of this season's nights had their bed's trap set again before the festival: from the NightPassed and
   * TrapHidden events, through the archive node (it serves the whole range since the deployment in one query).
   */
  async #trapsChanged(who: string, block: number, nightsThisSeason: number): Promise<boolean[]> {
    const iface = this.game.interface;
    const [night, trap] = [iface.getEvent("NightPassed")!, iface.getEvent("TrapHidden")!];
    const logs = await retry(() => archiveProvider().getLogs({ address: GAME_ADDRESS!, topics: [[night.topicHash, trap.topicHash], zeroPadValue(who, 32)], fromBlock: DEPLOY_BLOCK, toBlock: block }), 4);
    const pos = (l: (typeof logs)[number]) => ({ block: l.blockNumber, logIndex: l.index });
    const nights = logs.filter((l) => l.topics[0] === night.topicHash).map((l) => ({ ...pos(l), bed: Number(iface.parseLog(l)!.args.thiefBed) }));
    const traps = logs.filter((l) => l.topics[0] === trap.topicHash).map((l) => ({ ...pos(l), bed: Number(iface.parseLog(l)!.args.bed) }));
    // the replay holds this season's nights: the last ones before the festival, in order
    return trapChangedAfter(nights.slice(-nightsThisSeason), traps, { block, logIndex: Number.MAX_SAFE_INTEGER });
  }

  // ------------------------------------------------------------ versus

  /** Farmers growing a season right now (most recent first), with their public sprouts. */
  async rivals(limit = 24): Promise<Rival[]> {
    const count = Number(await this.#read<bigint>("playerCount", []));
    const addrs: string[] = [];
    for (let i = count - 1; i >= 0 && addrs.length < limit; i--) addrs.push(await this.#read<string>("players", [i]));
    const rows = await Promise.all(
      addrs
        .filter((a) => a.toLowerCase() !== this.address.toLowerCase())
        .map(async (address) => {
          const [phase, planted] = await Promise.all([this.#read<bigint>("phaseOf", [address]), this.#read<bigint[]>("plantedDays", [address])]);
          return { address, phase: Number(phase), planted: planted.map(Number) };
        }),
    );
    const used = new Map<string, number>();
    const list = rows
      .filter((r) => r.phase === 1 && r.planted.some((d) => d > 0))
      .map((r) => {
        // two farmers may draw the same name: number the later ones ("Linden II")
        const base = farmerName(r.address);
        const n = (used.get(base) ?? 0) + 1;
        used.set(base, n);
        return { address: r.address, name: n > 1 ? `${base} ${"I".repeat(n)}` : base, planted: r.planted, resident: RESIDENTS.has(r.address.toLowerCase()) };
      });
    // real players first, the resident test farms after them
    return [...list.filter((r) => !r.resident), ...list.filter((r) => r.resident)];
  }

  /** Raid a rival's planted bed; resolves to your outcome code (as raid()). */
  raidPlayer(rival: Rival, bed: number) {
    return this.enqueue(async () => {
      const { receipt, t } = await this.#send(`raidPlayer(${rival.address.slice(0, 6)}, ${bed})`, "their crop and trap, resolved on ciphertext", (o) => this.game.raidPlayer(rival.address, bed, o), track(`Raid · ${rival.name} ${plotLabel(bed)}`, `raidPlayer(${rival.address.slice(0, 6)}…, ${bed})`, "their crop and trap, resolved on ciphertext"));
      t({ state: "decrypting" });
      const h = await this.#read<string>("raidResult", [this.address, this.#index(receipt, "RaidedPlayer", "index")], receipt.blockNumber);
      const code = Number((await this.decrypt([h]))[h]);
      t({ state: "done" });
      return code;
    });
  }

  /** Rivals' raids on your farm you haven't been told about yet, decrypted for you. */
  async newVisits(): Promise<{ raider: string; bed: number; outcome: number }[]> {
    type VisitRow = { raider: string; bed: bigint; outcome: string };
    const rows = Array.from(await this.#read<VisitRow[]>("visitReplay", [this.address]));
    const seen = useChain.getState().visitsSeen;
    const fresh = rows.slice(seen);
    if (!fresh.length) return [];
    const clear = await this.decrypt(fresh.map((v) => v.outcome));
    useChain.setState({ visitsSeen: rows.length });
    return fresh.map((v) => ({ raider: v.raider, bed: Number(v.bed), outcome: Number(clear[v.outcome]) }));
  }

  // ------------------------------------------------------------ cUSDT (Zama's confidential USDT)

  /** Decrypt this player's cUSDT balance, in whole dollars, at or after `block`. */
  async cusdtBalance(block?: number): Promise<number> {
    const h = await retry(() => this.cusdtReader.confidentialBalanceOf(this.address, block ? { blockTag: block } : {}) as Promise<string>);
    if (/^0x0+$/.test(h)) return 0;
    return Number(((await this.decrypt([h], CUSDT_ADDRESS))[h] as bigint) / CUSDT_UNIT);
  }

  /** Test cUSDT: mint Zama's test USDT and wrap it into an encrypted balance. Resolves to the new balance. */
  claimCusdt(amount: number, label = "Test cUSDT") {
    return this.enqueue(async () => {
      const units = BigInt(amount) * CUSDT_UNIT;
      const note = "Zama's cUSDTMock: test USDT wrapped into an encrypted ERC-7984 balance";
      const t = track(`${label} · +${amount}`, `wrap(${amount} USDT)`, note);
      await this.#send("mint(test USDT)", note, (o) => this.usdt.mint(this.address, units, o), t);
      await this.#send("approve(cUSDT)", note, (o) => this.usdt.approve(CUSDT_ADDRESS, units, o), t);
      const { receipt } = await this.#send(`wrap(${amount} USDT)`, note, (o) => this.cusdt.wrap(this.address, units, o), t);
      t({ state: "decrypting" });
      const balance = await this.cusdtBalance(receipt.blockNumber);
      t({ state: "done" });
      return balance;
    });
  }

  /**
   * Pay the shop with a confidential transfer: the amount is encrypted in the browser. Resolves to the new
   * balance; a payment the balance can't cover moves nothing, as with any ERC-7984 transfer.
   */
  payCusdt(amount: number, label: string) {
    return this.enqueue(async () => {
      if (!TILL) throw new Error("This deployment has no shop address");
      const note = "the amount is encrypted: only you and the shop can read it";
      const t = track(label, "confidentialTransfer(shop, encAmount)", note);
      const e = await this.#encrypt(BigInt(amount) * CUSDT_UNIT, "euint64", CUSDT_ADDRESS);
      const { receipt } = await this.#send("confidentialTransfer(shop, encAmount)", note, (o) => this.cusdt.confidentialTransfer(TILL, e.handles[0], e.inputProof, o), t);
      t({ state: "decrypting" });
      const balance = await this.cusdtBalance(receipt.blockNumber);
      t({ state: "done" });
      return balance;
    });
  }

  startSeason() {
    return this.enqueue(async () => {
      const { t } = await this.#send("startSeason()", "a new season, earnings back to 0", (o) => this.game.startSeason(o), track("New season", "startSeason()", "a new season, earnings back to 0"));
      t({ state: "done" });
    });
  }
}

let chain: FarmChain | null = null;
export const farmChain = () => chain;

/**
 * Open a finished season's Verify panel from a link (?verify=<finalize tx>), with no wallet and no ETH: reading the
 * chain and public decryption need neither, so a throwaway key that never signs anything is enough.
 */
export async function verifyFromLink(finalizeTx: string) {
  if (!ONCHAIN_READY) return;
  if (!chain) {
    const reader = Wallet.createRandom();
    chain = new FarmChain({ signer: reader.connect(provider()), address: reader.address, kind: "burner" });
  }
  await chain.verifySeason(finalizeTx);
}

/**
 * Switch to onchain play: keys, burner wallet, test ETH from the sponsor, then
 * the season (started, or restored from the chain). Throws with a message the
 * title screen can show; practice mode stays available either way.
 */
export async function goOnchain(player: Player = burner()) {
  if (!ONCHAIN_READY) throw new Error("The Hushfarm contract isn't deployed yet. Play in practice mode for now.");
  const set = (stage: string | null) => useChain.setState({ stage, error: null });
  try {
    set("Loading the Zama encryption keys…");
    await loadFhevm();
    // the burner was made before an RPC was picked: send through the one its top-up is checked on
    if (player.signer instanceof BaseWallet) player = { ...player, signer: player.signer.connect(provider()) };
    useChain.setState({ address: player.address, kind: player.kind });
    if (player.kind === "burner") {
      set("Topping up your burner wallet with test ETH…");
      await fund(player.address);
    }
    set("Opening your farm onchain…");
    chain = new FarmChain(player);
    const farm = await chain.open();
    useChain.setState({ mode: "onchain", stage: null });
    return farm;
  } catch (e) {
    useChain.setState({ stage: null, error: (e as Error).message ?? String(e) });
    throw e;
  }
}
