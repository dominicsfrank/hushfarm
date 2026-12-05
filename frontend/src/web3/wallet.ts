/**
 * Who signs onchain: a burner wallet made in this browser (no extension, no faucet hunting), or the player's own
 * wallet. The burner is a throwaway Sepolia key kept in localStorage; the sponsor endpoint (/api/fund) tops it up
 * with a little test ETH. Practice mode never touches any of this.
 */
import { BrowserProvider, formatEther, JsonRpcProvider, type Signer, Wallet } from "ethers";

export const RPC_URL = process.env.NEXT_PUBLIC_SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
export const EXPLORER = "https://sepolia.etherscan.io";
const KEY = "hushfarm.burner";
/** Enough for a few seasons at the fixed gas price; below this the burner asks the sponsor for more. */
export const LOW_BALANCE = BigInt("2000000000000000"); // 0.002 ETH

export interface Player { signer: Signer; address: string; kind: "burner" | "wallet" }

export const provider = () => new JsonRpcProvider(RPC_URL);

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

/** Ask the sponsor for test ETH. Returns the new balance, or throws with a message for the player. */
export async function fund(address: string): Promise<bigint> {
  const before = await balance(address);
  if (before >= LOW_BALANCE) return before;
  const r = await fetch("/api/fund", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? "The sponsor is out of test ETH right now.");
  for (let i = 0; i < 40; i++) {
    const b = await balance(address);
    if (b > before) return b;
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new Error("The top-up is taking long. Try again in a minute.");
}
