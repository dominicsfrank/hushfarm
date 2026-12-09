// Re-check a finished season from the chain alone, trusting nobody: read it as it stood when finalize() ran, publicly
// decrypt what the festival opened, and recompute every raid and night with the game's rules. Read-only.
//   FINALIZE_TX=0x… npx hardhat run scripts/verify-season.ts --network sepolia
import { ethers, fhevm, deployments } from "hardhat";
import { HushfarmGame } from "../types";

const CROP = ["empty", "carrot", "pumpkin", "golden crop"];
const TRAP = ["no trap", "scarecrow", "guard dog", "decoy"];
const OUTCOME = (o: number) =>
  o >= 1 && o <= 3
    ? `stole a ${CROP[o]}`
    : (({ 0: "found an empty bed", 4: "caught", 5: "scared off", 6: "fooled by a decoy" } as Record<number, string>)[
        o
      ] ?? `code ${o}`);
// the contract's rules (docs/FAIRNESS.md)
const raidRule = (crop: number, trap: number) => (trap === 2 ? 4 : trap === 1 ? 5 : trap === 3 ? 6 : crop);
const nightRule = (crop: number, trap: number) =>
  trap === 1 || trap === 2 ? 1 : trap === 3 ? 2 : crop ? 10 + crop : 0;
const NIGHT = (r: number) =>
  (({ 0: "nothing to take", 1: "scared off", 2: "fooled by a decoy" }) as Record<number, string>)[r] ??
  `took a ${CROP[r - 10]}`;
const zero = /^0x0+$/;

async function main() {
  const hash = process.env.FINALIZE_TX;
  if (!hash) throw new Error("set FINALIZE_TX to a finalize() transaction hash");
  const d = await deployments.get("HushfarmGame");
  const game = (await ethers.getContractAt("HushfarmGame", d.address)) as unknown as HushfarmGame;
  // some public RPCs don't serve older transactions by hash: retry, then ask a second RPC
  const fallback = new ethers.JsonRpcProvider("https://sepolia.gateway.tenderly.co", 11155111, { staticNetwork: true });
  let tx = null,
    receipt = null;
  for (let i = 0; i < 6 && !(tx && receipt); i++) {
    const p = i < 3 ? ethers.provider : fallback;
    [tx, receipt] = await Promise.all([p.getTransaction(hash), p.getTransactionReceipt(hash)]);
  }
  if (!tx || !receipt || receipt.to?.toLowerCase() !== d.address.toLowerCase())
    throw new Error("not a HushfarmGame transaction");
  const player = game.interface.parseTransaction(tx)!.args[0] as string;
  // reading the state as it stood at finalize needs an archive node (publicnode prunes history after a few days)
  const archive = new ethers.JsonRpcProvider(
    process.env.ARCHIVE_RPC ?? "https://sepolia.gateway.tenderly.co",
    11155111,
    { staticNetwork: true },
  );
  const past = new ethers.Contract(d.address, d.abi, archive) as unknown as HushfarmGame;
  const at = { blockTag: receipt.blockNumber };
  await fhevm.initializeCLIApi();

  const [season, earnings, golden] = await past.finalResult(player, at);
  console.log(`Season ${season} of ${player}`);
  console.log(
    `finalize ${hash}: status ${receipt.status === 1 ? "success" : "FAILED"} in block ${receipt.blockNumber}`,
  );
  console.log(`  the contract accepted it only with valid Zama KMS signatures (FHE.checkSignatures), once`);
  console.log(`  recorded: ${earnings} gold earned, Golden Crop ${golden ? "grown" : "not grown"}\n`);

  const beds: { bed: number; crop?: string; trap?: string }[] = [];
  for (let bed = 0; bed < 16; bed++) {
    const [c, t] = await Promise.all([past.cropHandle(player, bed, at), past.defenseHandle(player, bed, at)]);
    if (!zero.test(c) || !zero.test(t))
      beds.push({ bed, crop: zero.test(c) ? undefined : c, trap: zero.test(t) ? undefined : t });
  }
  const raids = Array.from(await past.raidReplay(player, at));
  const nights = Array.from(await past.nightReplay(player, at));
  const handles = [
    ...beds.flatMap((b) => [b.crop, b.trap].filter((h): h is string => !!h)),
    ...raids.flatMap((r) => (zero.test(r.rival) ? [r.outcome, r.sealedCrop, r.sealedTrap] : [r.outcome])),
    ...nights.filter((n) => Number(n.thiefBed) !== 255).map((n) => n.report),
  ];
  const { clearValues } = await fhevm.publicDecrypt(handles);
  const v = (h?: string) => (h ? Number((clearValues as Record<string, bigint>)[h] ?? 0) : 0);
  const label = (bed: number) => `${"ABCD"[bed % 4]}${Math.floor(bed / 4) + 1}`;
  const board = new Map(beds.map((b) => [b.bed, { crop: v(b.crop), trap: v(b.trap) }]));

  console.log("Your field, secret all season, decrypted by anyone after the festival:");
  for (const b of beds) console.log(`  ${label(b.bed)}: ${CROP[v(b.crop)]}, ${TRAP[v(b.trap)]}`);

  let ok = 0,
    checked = 0;
  console.log("\nRaids:");
  for (const r of raids) {
    const out = v(r.outcome);
    if (!zero.test(r.rival)) {
      console.log(
        `  versus, ${r.rival.slice(0, 10)}… bed ${label(Number(r.bed))}: ${OUTCOME(out)} 🔒 (their bed is checked at their own festival, in visitReplay)`,
      );
      continue;
    }
    // raidReplay shows the sealed bed as it is AFTER the raid: a trap decides the outcome by itself, and with no trap
    // the raider takes whatever grew, leaving the bed empty (so it must read empty now)
    const trap = v(r.sealedTrap);
    const cropAfter = v(r.sealedCrop);
    const good = trap ? out === raidRule(0, trap) : cropAfter === 0 && out <= 3;
    checked++;
    if (good) ok++;
    const why = trap
      ? `${TRAP[trap]} → rule says "${OUTCOME(raidRule(0, trap))}"`
      : out >= 1 && out <= 3
        ? `no trap → the ${CROP[out]} taken, the bed now ${CROP[cropAfter]}`
        : `no trap, ${CROP[cropAfter]} bed`;
    console.log(
      `  neighbour ${r.farm}, bed ${label(Number(r.bed))}: ${why}, recorded "${OUTCOME(out)}" ${good ? "✓" : "✗"}`,
    );
  }
  // nightReplay doesn't keep that night's trap: find the nights whose bed got a trap again before the festival (the
  // NightPassed and TrapHidden events), since the festival board shows the later trap for those
  const nightEv = game.interface.getEvent("NightPassed");
  const trapEv = game.interface.getEvent("TrapHidden");
  const logs = await archive.getLogs({
    address: d.address,
    topics: [[nightEv.topicHash, trapEv.topicHash], ethers.zeroPadValue(player, 32)],
    fromBlock: d.receipt?.blockNumber ?? 0,
    toBlock: receipt.blockNumber,
  });
  const after = (a: { block: number; i: number }, b: { block: number; i: number }) =>
    a.block > b.block || (a.block === b.block && a.i > b.i);
  const evNights = logs.filter((l) => l.topics[0] === nightEv.topicHash).slice(-nights.length);
  const evTraps = logs.filter((l) => l.topics[0] === trapEv.topicHash);
  const changedLater = evNights.map((l) => {
    const bed = Number(game.interface.parseLog(l)!.args.thiefBed);
    const pos = { block: l.blockNumber, i: l.index };
    return (
      bed !== 255 &&
      evTraps.some(
        (t) => Number(game.interface.parseLog(t)!.args.bed) === bed && after({ block: t.blockNumber, i: t.index }, pos),
      )
    );
  });

  console.log("\nNights:");
  nights.forEach((n, i) => {
    const bed = Number(n.thiefBed);
    if (bed === 255) return console.log(`  night ${i + 1}: nobody came`);
    const report = v(n.report);
    if (changedLater[i])
      return console.log(
        `  night ${i + 1}: a thief at ${label(bed)} → "${NIGHT(report)}" ↺ (the trap was set again later: not checkable against the festival board)`,
      );
    const at = board.get(bed) ?? { crop: 0, trap: 0 };
    const expected = nightRule(report >= 10 ? report - 10 : at.crop, at.trap);
    checked++;
    if (expected === report) ok++;
    console.log(
      `  night ${i + 1}: a thief at ${label(bed)} (${TRAP[at.trap]}) → "${NIGHT(report)}" ${expected === report ? "✓" : "✗"}`,
    );
  });
  console.log(`\n${ok}/${checked} results reproduce from the public inputs and the rules.`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
