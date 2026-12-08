/**
 * POST /api/fund { address }: tops up a player's burner wallet with a little Sepolia ETH, so nobody needs a
 * faucet to play onchain. The sponsor key comes from SPONSOR_KEY on the server (.env.local, never committed)
 * and never reaches the browser. Without it, top-ups are off and players use practice mode or their own wallet.
 *
 * Limits, so the sponsor can't be drained: one top-up per address a day, a few per IP an hour, and a global
 * cap an hour. With UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN set (e.g. on Vercel) the counters are
 * shared by every server instance; otherwise they live in this instance's memory.
 */
import { getAddress, isAddress, JsonRpcProvider, parseEther, Wallet } from "ethers";

// public Sepolia RPCs have bad minutes: the first that answers within a few seconds serves the request
const RPCS = [...new Set([process.env.SEPOLIA_RPC_URL, "https://ethereum-sepolia-rpc.publicnode.com", "https://sepolia.gateway.tenderly.co"].filter((u): u is string => !!u))];
async function sepolia(): Promise<JsonRpcProvider> {
  for (const url of RPCS) {
    const p = new JsonRpcProvider(url, 11155111, { staticNetwork: true });
    const ok = await Promise.race([p.getBlockNumber().then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 4000))]);
    if (ok) return p;
    p.destroy();
  }
  return new JsonRpcProvider(RPCS[0], 11155111, { staticNetwork: true });
}
const DRIP = parseEther(process.env.SPONSOR_DRIP ?? "0.003"); // a few seasons of moves
const ENOUGH = parseEther("0.002"); // a burner above this gets nothing
const KEEP = parseEther(process.env.SPONSOR_KEEP ?? "0.001"); // never spend the sponsor below this
const PER_IP_PER_HOUR = 3;
const PER_ADDRESS_PER_DAY = 1;
const ALL_PER_HOUR = Number(process.env.SPONSOR_MAX_PER_HOUR ?? 30);
const HOUR = 3600;

const json = (status: number, body: Record<string, string>) => Response.json(body, { status });

/** Count one hit on `key` within a `window`-second window; returns the count including this hit. */
async function hit(key: string, window: number): Promise<number> {
  // the Upstash integration on the Vercel Marketplace names them KV_REST_API_URL / KV_REST_API_TOKEN
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify([
        ["INCR", `hushfarm:fund:${key}`],
        ["EXPIRE", `hushfarm:fund:${key}`, String(window), "NX"],
      ]),
    });
    const [incr] = (await res.json()) as { result: number }[];
    return incr.result;
  }
  const now = Date.now();
  const hits = (memory.get(key) ?? []).filter((t) => now - t < window * 1000);
  hits.push(now);
  memory.set(key, hits);
  return hits.length;
}
const memory = new Map<string, number[]>(); // best effort: this server instance's memory

export async function POST(req: Request) {
  const key = process.env.SPONSOR_KEY;
  if (!key) return json(503, { error: "Top-ups are off on this server. Play in practice mode, or connect your own Sepolia wallet." });
  const { address } = (await req.json().catch(() => ({}))) as { address?: unknown };
  if (typeof address !== "string" || !isAddress(address)) return json(400, { error: "Not an address." });

  try {
    const provider = await sepolia();
    const to = getAddress(address);
    // a funded burner needs nothing, and asking costs it no quota
    if ((await provider.getBalance(to)) >= ENOUGH) return json(200, { status: "enough" });

    const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
    if ((await hit(`ip:${ip}`, HOUR)) > PER_IP_PER_HOUR) return json(429, { error: "Enough top-ups for now. Try again in an hour." });
    if ((await hit(`addr:${to}`, 24 * HOUR)) > PER_ADDRESS_PER_DAY) return json(429, { error: "This wallet was topped up today. Try again tomorrow, or play in practice mode." });
    if ((await hit("all", HOUR)) > ALL_PER_HOUR) return json(429, { error: "The village well is busy: lots of new farmers this hour. Try again soon, or play in practice mode." });

    const wallet = new Wallet(key, provider);
    if ((await provider.getBalance(wallet.address)) < DRIP + KEEP) return json(503, { error: "The sponsor is out of test ETH. Play in practice mode for now." });
    const tx = await wallet.sendTransaction({ to, value: DRIP, gasPrice: BigInt(50_000_000) });
    return json(200, { status: "sent", hash: tx.hash });
  } catch {
    return json(502, { error: "Could not reach Sepolia. Try again." });
  }
}
