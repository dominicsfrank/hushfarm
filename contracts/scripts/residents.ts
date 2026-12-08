// Resident farms for versus play: three test farmers with real encrypted crops and traps whose seasons stay open,
// so a player alone always has a real rival to raid. Their keys come from a signature by the deployer
// (resident-keys.ts), so only this project can play them; they hold only a little test ETH.
//   npx hardhat run scripts/residents.ts --network sepolia            # make sure every resident is growing
//   REFRESH=1 npx hardhat run scripts/residents.ts --network sepolia  # close their seasons and plant afresh
import fs from "node:fs";
import path from "node:path";
import { ethers, fhevm, deployments } from "hardhat";
import { HushfarmGame } from "../types";
import { residentWallets } from "./resident-keys";

const FUND = ethers.parseEther("0.004");
const GAS = { gasPrice: 50_000_000n };
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

async function main() {
  const [deployer] = await ethers.getSigners();
  const d = await deployments.get("HushfarmGame");
  const game = (await ethers.getContractAt("HushfarmGame", d.address)) as unknown as HushfarmGame;
  await fhevm.initializeCLIApi();
  const refresh = process.env.REFRESH === "1";
  const residents = await residentWallets(deployer, d.address);
  const addresses = residents.map((w) => w.address);

  for (const [i, w] of residents.entries()) {
    if ((await ethers.provider.getBalance(w.address)) < FUND / 2n) {
      await (await deployer.sendTransaction({ to: w.address, value: FUND, ...GAS })).wait();
    }
    const g = game.connect(w);
    let phase = Number(await game.phaseOf(w.address));
    if (refresh && phase === 1) {
      for (let n = 0; n < 7 && Number(await game.phaseOf(w.address, { blockTag: "latest" })) === 1; n++)
        await (await g.endDay({ gasLimit: 8_000_000, ...GAS })).wait();
      phase = 2;
    }
    if (phase === 2) {
      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(w.address))]);
      await (await g.finalize(w.address, res.abiEncodedClearValues, res.decryptionProof, GAS)).wait();
      phase = 3;
    }
    // a season that started but planted nothing (a run cut short) still gets its beds
    if (phase === 1 && (await game.plantedDays(w.address)).some((d) => d > 0n)) {
      console.log(`resident ${i} ${w.address}: growing`);
      continue;
    }
    // a public RPC can lag a block behind the funding transfer
    while ((await ethers.provider.getBalance(w.address)) === 0n) await new Promise((r) => setTimeout(r, 3000));
    if (phase !== 1) await (await g.startSeason(GAS)).wait();
    // six beds: carrots and pumpkins, and one in three with no trap at all, so a raid is a real gamble
    const beds = [...Array(16).keys()].sort(() => Math.random() - 0.5).slice(0, 6);
    for (const bed of beds) {
      const crop = await fhevm
        .createEncryptedInput(d.address, w.address)
        .add8(pick([1, 1, 2, 2, 2]))
        .encrypt();
      await (await g.plant(bed, crop.handles[0], crop.inputProof, GAS)).wait();
      const trap = pick([0, 0, 1, 2, 3]);
      if (trap) {
        const t = await fhevm.createEncryptedInput(d.address, w.address).add8(trap).encrypt();
        await (await g.hideTrap(bed, t.handles[0], t.inputProof, GAS)).wait();
      }
    }
    console.log(`resident ${i} ${w.address}: planted beds ${beds.sort((a, b) => a - b).join(", ")}`);
  }
  // the frontend labels them as test farms (scripts/export-frontend.cjs)
  fs.writeFileSync(
    path.join(__dirname, "../deployments/sepolia/residents.json"),
    JSON.stringify({ game: d.address, residents: addresses }, null, 1) + "\n",
  );
  console.log(`residents: ${addresses.join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
