/**
 * The sponsor that tops up burner wallets must not be drainable: these tests run its route against a fake Sepolia
 * (balances in a map, transactions recorded) and check every limit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chain = vi.hoisted(() => ({
  balances: new Map<string, bigint>(),
  sent: [] as { to: string; value: bigint }[],
  down: new Set<string>(),
}));

vi.mock("ethers", async (importOriginal) => {
  const ethers = await importOriginal<typeof import("ethers")>();
  class JsonRpcProvider {
    constructor(readonly url: string) {}
    async getBlockNumber() {
      if (chain.down.has(this.url)) throw new Error("stalled");
      return 1;
    }
    async getBalance(a: string) {
      return chain.balances.get(a) ?? BigInt(0);
    }
    destroy() {}
  }
  class Wallet {
    readonly address = SPONSOR;
    constructor(_key: string, readonly provider: JsonRpcProvider) {}
    async sendTransaction(tx: { to: string; value: bigint }) {
      if (chain.down.has(this.provider.url)) throw new Error("sent through a stalled RPC");
      chain.sent.push(tx);
      return { hash: `0x${String(chain.sent.length).padStart(64, "0")}` };
    }
  }
  return { ...ethers, JsonRpcProvider, Wallet };
});

const SPONSOR = "0x8742135D2D14190fE1801FD2245c1b9A60a824b8";
const ETH = BigInt(10) ** BigInt(18);
const player = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;

async function route() {
  vi.resetModules(); // fresh in-memory counters
  return (await import("../route")).POST;
}
const ask = (POST: (r: Request) => Promise<Response>, address: unknown, ip = "1.1.1.1") =>
  POST(new Request("http://x/api/fund", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify({ address }) }));

beforeEach(() => {
  chain.balances.clear();
  chain.sent.length = 0;
  chain.down.clear();
  chain.balances.set(SPONSOR, ETH);
  vi.stubEnv("SPONSOR_KEY", "0x" + "11".repeat(32));
  vi.stubEnv("SPONSOR_MAX_PER_HOUR", "30");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("KV_REST_API_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/fund", () => {
  it("is off without a sponsor key", async () => {
    vi.stubEnv("SPONSOR_KEY", "");
    const res = await ask(await route(), player(1));
    expect(res.status).toBe(503);
    expect(chain.sent).toHaveLength(0);
  });

  it("refuses anything that isn't an address", async () => {
    const POST = await route();
    for (const bad of ["0x123", 42, null, "not an address"]) expect((await ask(POST, bad)).status).toBe(400);
    expect(chain.sent).toHaveLength(0);
  });

  it("tops up an empty burner with 0.003 test ETH", async () => {
    const res = await ask(await route(), player(1));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "sent" });
    expect(chain.sent).toEqual([{ to: player(1), value: (BigInt(3) * ETH) / BigInt(1000), gasPrice: BigInt(50_000_000) }]);
  });

  it("sends nothing to a burner that has enough, and doesn't count it against the limits", async () => {
    const POST = await route();
    chain.balances.set(player(1), ETH / BigInt(100));
    for (let i = 0; i < 5; i++) expect(await (await ask(POST, player(1))).json()).toEqual({ status: "enough" });
    expect((await ask(POST, player(2))).status).toBe(200); // the same IP still has its quota
    expect(chain.sent).toHaveLength(1);
  });

  it("tops up an address once a day", async () => {
    const POST = await route();
    expect((await ask(POST, player(1), "1.1.1.1")).status).toBe(200);
    expect((await ask(POST, player(1), "2.2.2.2")).status).toBe(429);
    expect(chain.sent).toHaveLength(1);
  });

  it("gives one IP three top-ups an hour", async () => {
    const POST = await route();
    for (let i = 1; i <= 3; i++) expect((await ask(POST, player(i))).status).toBe(200);
    expect((await ask(POST, player(4))).status).toBe(429);
    expect(chain.sent).toHaveLength(3);
  });

  it("caps all top-ups an hour, whatever the addresses and IPs", async () => {
    vi.stubEnv("SPONSOR_MAX_PER_HOUR", "2");
    const POST = await route();
    expect((await ask(POST, player(1), "1.0.0.1")).status).toBe(200);
    expect((await ask(POST, player(2), "1.0.0.2")).status).toBe(200);
    expect((await ask(POST, player(3), "1.0.0.3")).status).toBe(429);
    expect(chain.sent).toHaveLength(2);
  });

  it("never spends the sponsor below its reserve", async () => {
    chain.balances.set(SPONSOR, (BigInt(3) * ETH) / BigInt(1000)); // a drip, but not the drip plus the 0.001 reserve
    expect((await ask(await route(), player(1))).status).toBe(503);
    expect(chain.sent).toHaveLength(0);
  });

  it("uses the next RPC when the first one stalls", async () => {
    chain.down.add("https://ethereum-sepolia-rpc.publicnode.com");
    expect((await ask(await route(), player(1))).status).toBe(200);
    expect(chain.sent).toHaveLength(1);
  });

  it("shares its counters through Upstash under the Vercel integration's names", async () => {
    vi.stubEnv("KV_REST_API_URL", "https://kv.example");
    vi.stubEnv("KV_REST_API_TOKEN", "token");
    const counts = new Map<string, number>();
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const [[, key]] = JSON.parse(String(init.body)) as string[][];
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return Response.json([{ result: counts.get(key) }, { result: 1 }]);
    });
    vi.stubGlobal("fetch", fetch);
    const POST = await route();
    expect((await ask(POST, player(1))).status).toBe(200);
    expect(fetch.mock.calls[0][0]).toBe("https://kv.example/pipeline");
    expect((fetch.mock.calls[0][1] as RequestInit).headers).toEqual({ authorization: "Bearer token" });
    expect((await ask(POST, player(1), "9.9.9.9")).status).toBe(429); // the address count lives in Upstash
    vi.unstubAllGlobals();
  });
});
