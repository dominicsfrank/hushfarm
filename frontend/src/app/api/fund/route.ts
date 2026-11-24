/**
 * POST /api/fund { address }: tops up a player's burner wallet with a little Sepolia ETH, so nobody needs a
 * faucet to play onchain. The sponsor key comes from SPONSOR_KEY on the server (.env.local, never committed)
 * and never reaches the browser. Without it, top-ups are off and players use practice mode or their own wallet.
 */
import { getAddress, isAddress, JsonRpcProvider, parseEther, Wallet } from "ethers";

const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const DRIP = parseEther(process.env.SPONSOR_DRIP ?? "0.003"); // a few seasons of moves
const ENOUGH = parseEther("0.002"); // a burner above this gets nothing
const KEEP = parseEther(process.env.SPONSOR_KEEP ?? "0.001"); // never spend the sponsor below this
const PER_IP_PER_HOUR = 3;

const seen = new Map<string, number[]>(); // best effort: this server instance's memory

const json = (status: number, body: Record<string, string>) => Response.json(body, { status });

export async function POST(req: Request) {
  const key = process.env.SPONSOR_KEY;
  if (!key) return json(503, { error: "Top-ups are off on this server. Play in practice mode, or connect your own Sepolia wallet." });
  const { address } = (await req.json().catch(() => ({}))) as { address?: unknown };
  if (typeof address !== "string" || !isAddress(address)) return json(400, { error: "Not an address." });

  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const hits = (seen.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (hits.length >= PER_IP_PER_HOUR) return json(429, { error: "Enough top-ups for now. Try again in an hour." });

  try {
    const provider = new JsonRpcProvider(RPC);
    const to = getAddress(address);
    if ((await provider.getBalance(to)) >= ENOUGH) return json(200, { status: "enough" });
    const wallet = new Wallet(key, provider);
    if ((await provider.getBalance(wallet.address)) < DRIP + KEEP) return json(503, { error: "The sponsor is out of test ETH. Play in practice mode for now." });
    seen.set(ip, [...hits, now]);
    const tx = await wallet.sendTransaction({ to, value: DRIP, gasPrice: BigInt(50_000_000) });
    return json(200, { status: "sent", hash: tx.hash });
  } catch {
    return json(502, { error: "Could not reach Sepolia. Try again." });
  }
}
