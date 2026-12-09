/**
 * Who signs onchain: a burner wallet made in this browser (no extension, no faucet hunting), or the player's own
 * wallet. The burner is a throwaway Sepolia key kept in localStorage; the sponsor endpoint (/api/fund) tops it up
 * with a little test ETH. Practice mode never touches any of this.
 */
import { BrowserProvider, formatEther, JsonRpcProvider, type Signer, Wallet } from "ethers";

// public Sepolia RPCs have bad minutes: keep a second one to fall back on
const RPCS = [...new Set([process.env.NEXT_PUBLIC_SEPOLIA_RPC, "https://ethereum-sepolia-rpc.publicnode.com", "https://sepolia.gateway.tenderly.co"].filter((u): u is string => !!u))];
/** The Sepolia RPC in use: the first of RPCS that answers quickly (see pickRpc). */
export let RPC_URL = RPCS[0];
export const EXPLORER = "https://sepolia.etherscan.io";
const KEY = "hushfarm.burner";
/** Enough for a few seasons at the fixed gas price; below this the burner asks the sponsor for more. */
export const LOW_BALANCE = BigInt("2000000000000000"); // 0.002 ETH

export interface Player { signer: Signer; address: string; kind: "burner" | "wallet" }

let cached: { url: string; provider: JsonRpcProvider } | null = null;
/** One provider per RPC, told the network up front so it never spends a request finding it out. */
export function provider() {
  if (cached?.url !== RPC_URL) cached = { url: RPC_URL, provider: new JsonRpcProvider(RPC_URL, 11155111, { staticNetwork: true }) };
  return cached.provider;
}

// generous: while the page streams its models in, a healthy RPC can take a few seconds to answer
async function answers(url: string, ms = 8000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }), signal: ctl.signal });
    return r.ok && !!((await r.json()) as { result?: string }).result;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let picked: Promise<string> | null = null;
/** Settle on an RPC that answers within a few seconds, in order of preference (once per page). */
export function pickRpc(): Promise<string> {
  picked ??= (async () => {
    for (const url of RPCS) if (await answers(url)) return (RPC_URL = url);
    return RPC_URL;
  })();
  return picked;
}

/** Reading a finished season as it stood at finalize needs an archive node: publicnode prunes history after days. */
const ARCHIVE_RPC = process.env.NEXT_PUBLIC_SEPOLIA_ARCHIVE_RPC ?? "https://sepolia.gateway.tenderly.co";
let archived: JsonRpcProvider | null = null;
export const archiveProvider = () => (archived ??= new JsonRpcProvider(ARCHIVE_RPC, 11155111, { staticNetwork: true }));

/** Move on to the next RPC, but only if the one in use stopped answering (a relayer hiccup is not the RPC's fault). */
export async function nextRpc() {
  if (!(await answers(RPC_URL))) RPC_URL = RPCS[(RPCS.indexOf(RPC_URL) + 1) % RPCS.length];
  return RPC_URL;
}

/** The burner this browser already has, if any (without making one). */
export function existingBurner(): string | null {
  try {
    const key = localStorage.getItem(KEY);
    return key ? new Wallet(key).address : null;
  } catch {
    return null;
  }
}

export function burner(): Player {
  let key: string | null = null;
  try {
    key = localStorage.getItem(KEY);
  } catch {
    /* storage unavailable: a fresh burner per visit */
  }
  const w = key ? new Wallet(key) : Wallet.createRandom();
  if (!key)
    try {
      localStorage.setItem(KEY, w.privateKey);
    } catch {
      /* ignore */
    }
  return { signer: w.connect(provider()), address: w.address, kind: "burner" };
}

export async function connectWallet(): Promise<Player> {
  const eth = (window as unknown as { ethereum?: unknown }).ethereum;
  if (!eth) throw new Error("No browser wallet found. Play with the built-in burner instead.");
  const bp = new BrowserProvider(eth as never);
  await bp.send("eth_requestAccounts", []);
  try {
    await bp.send("wallet_switchEthereumChain", [{ chainId: "0xaa36a7" }]);
  } catch {
    throw new Error("Switch your wallet to Sepolia and try again.");
  }
  const signer = await bp.getSigner();
  return { signer, address: await signer.getAddress(), kind: "wallet" };
}

export const balance = (address: string) => provider().getBalance(address);
export const eth = (wei: bigint) => Number(formatEther(wei)).toFixed(4);
export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (a: string) => `${EXPLORER}/address/${a}`;

/** A request that dropped on the way ("Failed to fetch"), tried twice more. */
async function again<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 2) throw e;
      await new Promise((res) => setTimeout(res, 2000));
    }
  }
}

/** Ask the sponsor for test ETH. Returns the new balance, or throws with a message for the player. */
export async function fund(address: string): Promise<bigint> {
  const before = await again(() => balance(address));
  if (before >= LOW_BALANCE) return before;
  const r = await again(() => fetch("/api/fund", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) }));
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? "The sponsor is out of test ETH right now.");
  for (let i = 0; i < 40; i++) {
    const b = await balance(address).catch(() => before); // a dropped poll is just another wait
    if (b > before) return b;
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new Error("The top-up is taking long. Try again in a minute.");
}
