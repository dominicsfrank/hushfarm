// Finalizes every Harvest Festival a player left open, so no season stays stuck in the Festival phase.
// Anyone may call finalize(); it only accepts cleartexts signed by the Zama KMS, once per season.
//   npx hardhat run scripts/keeper.ts --network sepolia
import { ethers, fhevm, deployments } from "hardhat";
import { HushfarmGame } from "../types";

const CHUNK = 9_000; // public RPCs cap eth_getLogs ranges

async function main() {
  const d = await deployments.get("HushfarmGame");
  const game = (await ethers.getContractAt("HushfarmGame", d.address)) as unknown as HushfarmGame;
  const from = d.receipt?.blockNumber ?? 0;
  // stay a few blocks behind the head: a load-balanced RPC may answer from a node that has not seen it yet
  const to = (await ethers.provider.getBlockNumber()) - 5;

  const players = new Set<string>();
  for (let a = from; a <= to; a += CHUNK) {
    const logs = await game.queryFilter(game.filters.FestivalOpened(), a, Math.min(to, a + CHUNK - 1));
    for (const l of logs) players.add(l.args.player);
  }
  console.log(`${players.size} player(s) reached a festival since block ${from}`);

  let done = 0;
  let ready = false;
  for (const player of players) {
    if (Number(await game.phaseOf(player)) !== 2) continue; // already finalized, or a new season began
    if (!ready) {
      await fhevm.initializeCLIApi(); // the relayer is needed only when there is a festival to finalize
      ready = true;
    }
    const res = await fhevm.publicDecrypt([...(await game.seasonHandles(player))]);
    const tx = await game.finalize(player, res.abiEncodedClearValues, res.decryptionProof);
    await tx.wait();
    console.log(`finalized ${player}: ${tx.hash}`);
    done++;
  }
  console.log(`${done} festival(s) finalized`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
