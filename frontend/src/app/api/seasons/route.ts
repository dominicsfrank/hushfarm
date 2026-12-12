/**
 * Every season played on the deployed HushfarmGame, read from its events on Sepolia: how many were started, raided
 * and finalized, and the finalized ones newest first (each one opens in the game's Verify panel from its finalize
 * transaction). Read through an archive node, which answers the whole range in about a second; cached for five minutes.
 */
import { id, Interface, JsonRpcProvider } from "ethers";
import deployment from "@/web3/deployment.json";

export const dynamic = "force-dynamic";

const RPC = process.env.NEXT_PUBLIC_SEPOLIA_ARCHIVE_RPC ?? "https://sepolia.gateway.tenderly.co";
const TTL = 5 * 60_000;
const EVENTS = {
  started: "SeasonStarted(address,uint32)",
  finalized: "SeasonFinalized(address,uint32,uint64,bool)",
  raided: "Raided(address,uint8,uint8,uint256)",
  raidedPlayer: "RaidedPlayer(address,address,uint8,uint256,uint256)",
};

export interface FinalizedSeason { player: string; season: number; earnings: number; golden: boolean; tx: string; time: number }
export interface SeasonsReport { started: number; finalized: number; wallets: number; raids: number; seasons: FinalizedSeason[]; at: number }

let cache: SeasonsReport | null = null;

async function load(): Promise<SeasonsReport> {
  const rpc = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
  const game = new Interface(deployment.abi);
  const toBlock = await rpc.getBlockNumber();
  const logs = (sig: string) => rpc.getLogs({ address: deployment.address, topics: [id(sig)], fromBlock: deployment.deployBlock, toBlock });
  const [started, finalized, raided, raidedPlayer] = await Promise.all(Object.values(EVENTS).map(logs));
  const recent = finalized.slice(-50).reverse();
  const times = new Map<number, number>();
  await Promise.all([...new Set(recent.map((l) => l.blockNumber))].map(async (b) => times.set(b, (await rpc.getBlock(b))?.timestamp ?? 0)));
  const seasons = recent.map((l) => {
    const e = game.parseLog(l)!;
    return { player: e.args.player as string, season: Number(e.args.season), earnings: Number(e.args.earnings), golden: Boolean(e.args.golden), tx: l.transactionHash, time: times.get(l.blockNumber) ?? 0 };
  });
  return { started: started.length, finalized: finalized.length, wallets: new Set(started.map((l) => l.topics[1])).size, raids: raided.length + raidedPlayer.length, seasons, at: Date.now() };
}

export async function GET() {
  try {
    if (!cache || Date.now() - cache.at > TTL) cache = await load();
    return Response.json(cache, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    if (cache) return Response.json(cache);
    return Response.json({ error: String((e as Error).message ?? e).slice(0, 200) }, { status: 502 });
  }
}
