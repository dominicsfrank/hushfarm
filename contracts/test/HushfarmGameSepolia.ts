import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import fs from "node:fs";
import path from "node:path";
import { HushfarmGame } from "../types";

// One full season against the deployed contract on Sepolia: real input proofs, user decryption through the
// relayer, public decryption by the KMS and finalize() checking its signatures.
//   npx hardhat test --network sepolia test/HushfarmGameSepolia.ts
describe("HushfarmGame on Sepolia", function () {
  let player: HardhatEthersSigner;
  let game: HushfarmGame;
  let addr: string;

  before(async function () {
    if (fhevm.isMock) {
      console.warn("This test suite runs on Sepolia only");
      this.skip();
    }
    [player] = await ethers.getSigners();
    addr = (await deployments.get("HushfarmGame")).address;
    game = (await ethers.getContractAt("HushfarmGame", addr)) as unknown as HushfarmGame;
  });

  const log = (msg: string) => console.log(`      ${new Date().toISOString().slice(11, 19)} ${msg}`);
  // A load-balanced RPC can answer from a node a block behind: a simulation it refuses sent nothing, so try again,
  // and reads that follow a transaction ask for the block it landed in (returned here).
  const send = async (
    label: string,
    tx: () => Promise<{ hash: string; wait(): Promise<{ blockNumber: number } | null> }>,
  ) => {
    let t;
    for (let i = 0; !t; i++) {
      try {
        t = await tx();
      } catch (e) {
        if (i >= 4 || !String(e).includes("execution reverted")) throw e;
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
    const receipt = await t.wait();
    log(`${label} ${t.hash}`);
    return receipt!.blockNumber;
  };
  // the ACL grant and the ciphertext reach the relayer a few blocks after the transaction; retry until they do
  async function retry<T>(label: string, fn: () => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (i >= 30) throw e;
        if (i === 0) log(`${label}: waiting for the relayer…`);
        await new Promise((r) => setTimeout(r, 6000));
      }
    }
  }
  // endDay's thief comes from block.prevrandao, so the gas estimate can miss the thief's FHE work: give it room
  const END_DAY = { gasLimit: 8_000_000 };
  const enc8 = (v: number) => fhevm.createEncryptedInput(addr, player.address).add8(v).encrypt();

  it("plays a season from the first seed to a verified festival", async function () {
    this.timeout(25 * 60_000);

    // finish whatever an earlier run left open, then start fresh
    let at: number | undefined;
    const phase = () =>
      retry("phase", async () => Number(await game.phaseOf(player.address, at ? { blockTag: at } : {})));
    while ((await phase()) === 1) at = await send("endDay (cleanup)", () => game.endDay(END_DAY));
    if ((await phase()) === 2) {
      const res = await retry("festival decrypt", async () =>
        fhevm.publicDecrypt([...(await game.seasonHandles(player.address))]),
      );
      await send("finalize (cleanup)", () =>
        game.finalize(player.address, res.abiEncodedClearValues, res.decryptionProof),
      );
    }
    await send("startSeason", () => game.startSeason());

    const crop = await enc8(2);
    await send("plant(0, encPumpkin)", () => game.plant(0, crop.handles[0], crop.inputProof));
    const dog = await enc8(2);
    await send("hideTrap(0, encDog)", () => game.hideTrap(0, dog.handles[0], dog.inputProof));
    const mine = await retry("crop", async () =>
      fhevm.userDecryptEuint(FhevmType.euint8, await game.cropHandle(player.address, 0), addr, player),
    );
    log(`bed A1 holds crop ${mine} (decrypted for the player only)`);
    expect(Number(mine)).to.eq(2);

    await send("raid(hilde, 5)", () => game.raid(0, 5));
    const code = await retry("raid", async () =>
      fhevm.userDecryptEuint(FhevmType.euint8, await game.raidResult(player.address, 0), addr, player),
    );
    log(`raid outcome code ${code} (0 empty · 1-3 stolen · 4 caught · 5 scared · 6 decoy)`);

    await send("endDay 1", () => game.endDay(END_DAY));

    // versus: raid a real farmer (a resident test farm, see scripts/residents.ts) on night 2
    let pvpDelta = 0;
    const residents = JSON.parse(
      fs.readFileSync(path.join(__dirname, "../deployments/sepolia/residents.json"), "utf8"),
    );
    if (residents.game === addr) {
      const rival = residents.residents[0];
      const planted = (await game.plantedDays(rival)).map(Number);
      const bed = planted.findIndex((d) => d > 0);
      await send(`raidPlayer(resident ${rival.slice(0, 6)}, ${bed})`, () => game.raidPlayer(rival, bed));
      const raids = await game.raidReplay(player.address, { blockTag: "latest" });
      const pvp = raids[raids.length - 1];
      expect(pvp.rival).to.eq(rival);
      const pvpCode = await retry("versus raid", async () =>
        fhevm.userDecryptEuint(FhevmType.euint8, pvp.outcome, addr, player),
      );
      log(`versus outcome code ${pvpCode} (their crop and trap stay theirs until their festival)`);
      expect(Number(pvpCode)).to.be.within(0, 6);
      const c = Number(pvpCode);
      pvpDelta = c >= 1 && c <= 3 ? [0, 80, 140, 600][c] : c === 4 ? -60 : 0;
    }
    for (let d = 1; d < 4; d++) await send(`endDay ${d + 1}`, () => game.endDay(END_DAY));
    await send("harvest(0)", () => game.harvest(0));
    const value = await retry("harvest", async () =>
      fhevm.userDecryptEuint(FhevmType.euint64, await game.harvestValue(player.address, 0), addr, player),
    );
    log(`harvest paid ${value} into the encrypted purse`);
    expect(Number(value)).to.eq(140);

    // the purse is the cGOLD token (ERC-7984): its balance is decrypted against the token's address
    const goldAddr = await game.gold();
    const purse = await retry("purse", async () =>
      fhevm.userDecryptEuint(
        FhevmType.euint64,
        await game.goldHandle(player.address, { blockTag: "latest" }),
        goldAddr,
        player,
      ),
    );
    const raidDelta =
      Number(code) >= 1 && Number(code) <= 3 ? [0, 80, 140, 600][Number(code)] : Number(code) === 4 ? -60 : 0;
    log(`cGOLD purse ${purse} (decrypted for the player only)`);
    if (Number(await game.seasonOf(player.address).then((x) => x[0])) === 1)
      expect(Number(purse)).to.eq(300 + 140 + raidDelta + pvpDelta);

    let block = 0;
    for (let d = 0; d < 3; d++) block = await send(`endDay ${d + 5}`, () => game.endDay(END_DAY));
    expect(await retry("phase", async () => Number(await game.phaseOf(player.address, { blockTag: block })))).to.eq(2);
    const res = await retry("festival decrypt", async () =>
      fhevm.publicDecrypt([...(await game.seasonHandles(player.address))]),
    );
    block = await send("finalize", () => game.finalize(player.address, res.abiEncodedClearValues, res.decryptionProof));
    const [season, earnings] = await retry("result", () => game.finalResult(player.address, { blockTag: block }));
    log(`season ${season} verified onchain: earned ${earnings}`);

    // the festival replay: the raided bed's sealed trap is public now, and it explains the outcome
    const [r] = await game.raidReplay(player.address);
    const replay = await retry("replay", async () => fhevm.publicDecrypt([r.outcome, r.sealedTrap]));
    const clear = replay.clearValues as Record<string, bigint>;
    const [outcome, trapThere] = [Number(clear[r.outcome]), Number(clear[r.sealedTrap])];
    log(`raid replay: Hilde's bed held trap ${trapThere}, outcome ${outcome} (now public, anyone can check)`);
    if (trapThere === 0) expect(outcome).to.be.within(0, 3);
    else expect(outcome).to.eq({ 1: 5, 2: 4, 3: 6 }[trapThere]);
    expect(Number(earnings)).to.be.greaterThanOrEqual(140);
  });
});
