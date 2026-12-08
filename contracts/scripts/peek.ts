// Try to read a farmer's secret field from outside, and watch it fail.
// Picks a resident test farm (keys derived from the deployer's, see residents.ts) with a planted bed, then asks the
// Zama relayer to decrypt that bed's crop three ways: as its owner, as a stranger with their own permit, and in
// public. Only the owner gets an answer. Read-only: no transaction is sent.
//   npx hardhat run scripts/peek.ts --network sepolia
import { FhevmType } from "@fhevm/hardhat-plugin";
import { ethers, fhevm, deployments } from "hardhat";
import { HushfarmGame } from "../types";

const CROP = ["empty", "carrot", "pumpkin", "golden crop"];

async function attempt(label: string, read: () => Promise<unknown>) {
  try {
    const v = await read();
    console.log(`  ${label}: ✓ ${typeof v === "bigint" ? (CROP[Number(v)] ?? v) : v}`);
  } catch (e) {
    const msg = String((e as Error).message ?? e)
      .split("\n")[0]
      .slice(0, 140);
    console.log(`  ${label}: ✗ refused (${msg})`);
  }
}

async function main() {
  const [deployer] = await ethers.getSigners();
  const d = await deployments.get("HushfarmGame");
  const game = (await ethers.getContractAt("HushfarmGame", d.address)) as unknown as HushfarmGame;
  await fhevm.initializeCLIApi();
  const seed = ethers.keccak256(ethers.toUtf8Bytes(`hushfarm-residents:${d.address}:${await deployer.getAddress()}`));

  for (let i = 0; i < 3; i++) {
    const owner = new ethers.Wallet(ethers.keccak256(ethers.concat([seed, ethers.toBeHex(i, 32)])), ethers.provider);
    const planted = (await game.plantedDays(owner.address)).map(Number);
    if (Number(await game.phaseOf(owner.address)) !== 1) continue;
    // a bed that still holds a crop (raiders may have emptied some)
    let bed = -1;
    let handle = "";
    for (let b = 0; b < planted.length && bed < 0; b++) {
      if (!planted[b]) continue;
      const h = await game.cropHandle(owner.address, b);
      if (Number(await fhevm.userDecryptEuint(FhevmType.euint8, h, d.address, owner)) > 0) [bed, handle] = [b, h];
    }
    if (bed < 0) continue;

    const stranger = ethers.Wallet.createRandom().connect(ethers.provider);
    console.log(
      `Resident ${owner.address}, bed ${bed}: planted on day ${planted[bed]} (public), crop handle ${handle.slice(0, 18)}…`,
    );
    await attempt("its owner, with the owner's permit", () =>
      fhevm.userDecryptEuint(FhevmType.euint8, handle, d.address, owner),
    );
    await attempt(`a stranger (${stranger.address.slice(0, 10)}…), with their own permit`, () =>
      fhevm.userDecryptEuint(FhevmType.euint8, handle, d.address, stranger),
    );
    await attempt(
      "anyone, by public decryption",
      async () => (await fhevm.publicDecrypt([handle])).clearValues[handle as `0x${string}`],
    );
    return;
  }
  console.log("No resident farm is growing right now: run scripts/residents.ts first.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
