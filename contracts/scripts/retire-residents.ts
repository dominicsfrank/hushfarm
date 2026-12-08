// Close the first resident farms, whose keys anyone could derive from public data: each finishes its season
// (the festival, then finalize with KMS signatures) so it no longer shows up as a rival, and its test ETH goes back
// to the deployer. Run once, after residents.ts has set up the new ones.
//   npx hardhat run scripts/retire-residents.ts --network sepolia
import { ethers, fhevm, deployments } from "hardhat";
import { HushfarmGame } from "../types";
import { retiredResidentWallets } from "./resident-keys";

const GAS = { gasPrice: 50_000_000n };

async function main() {
  const [deployer] = await ethers.getSigners();
  const d = await deployments.get("HushfarmGame");
  const game = (await ethers.getContractAt("HushfarmGame", d.address)) as unknown as HushfarmGame;
  await fhevm.initializeCLIApi();

  for (const w of await retiredResidentWallets(deployer, d.address)) {
    const g = game.connect(w);
    for (let n = 0; n < 7 && Number(await game.phaseOf(w.address)) === 1; n++)
      await (await g.endDay({ gasLimit: 8_000_000, ...GAS })).wait();
    if (Number(await game.phaseOf(w.address)) === 2) {
      // the relayer may not have seen the festival's block yet
      const handles = [...(await game.seasonHandles(w.address))];
      let res: Awaited<ReturnType<typeof fhevm.publicDecrypt>> | undefined;
      for (let t = 1; !res; t++) {
        try {
          res = await fhevm.publicDecrypt(handles);
        } catch (e) {
          if (t >= 10) throw e;
          await new Promise((r) => setTimeout(r, 10_000));
        }
      }
      await (await g.finalize(w.address, res.abiEncodedClearValues, res.decryptionProof, GAS)).wait();
    }
    // send back what is left, minus the transfer's own fee
    const balance = await ethers.provider.getBalance(w.address);
    const fee = 21_000n * GAS.gasPrice;
    if (balance > fee)
      await (await w.sendTransaction({ to: deployer, value: balance - fee, gasLimit: 21_000, ...GAS })).wait();
    console.log(
      `retired ${w.address}: phase ${await game.phaseOf(w.address)}, ${ethers.formatEther(await ethers.provider.getBalance(w.address))} ETH left`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
