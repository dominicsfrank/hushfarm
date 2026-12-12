import type { ChainTx } from "@/web3/chain";

/**
 * A night raid's one real wait (about 15 s on Sepolia), shown as what is happening: the dig queues behind your
 * earlier moves, goes out, lands in a block where Zama resolves it on ciphertext, then is decrypted for you alone.
 */
export const RAID_STEPS = [
  { icon: "⏳", label: "Queued", note: "behind your earlier moves" },
  { icon: "📨", label: "Sent", note: "your dig leaves the browser" },
  { icon: "🧮", label: "In a block", note: "Zama resolves it on ciphertext" },
  { icon: "🔓", label: "Decrypting", note: "for your key alone" },
];

/**
 * Which step tonight's raid is at (4: all done). Only a raid tracked after `after` (the newest move id when the dig
 * began) counts: a queued raid has no entry yet, and last night's finished raid must not show as tonight's.
 */
export function raidStep(txs: ChainTx[], after: number): number {
  const tx = txs.find((t) => t.id > after && t.label.startsWith("Raid"));
  if (!tx || tx.state === "encrypting") return 0;
  if (tx.state === "sending") return tx.hash ? 2 : 1;
  if (tx.state === "confirmed" || tx.state === "decrypting") return 3;
  return 4;
}
