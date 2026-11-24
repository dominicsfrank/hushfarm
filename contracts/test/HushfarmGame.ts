import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { HushfarmGame, HushfarmGame__factory } from "../types";

const CARROT = 1, PUMPKIN = 2, GOLDEN = 3;
const SCARECROW = 1, DOG = 2, DECOY = 3;
const VALUE = [0, 80, 140, 600];
const HCU_TX = 20_000_000;
const HCU_DEPTH = 5_000_000;

describe("HushfarmGame", function () {
  let deployer: HardhatEthersSigner, alice: HardhatEthersSigner, bob: HardhatEthersSigner;
  let game: HushfarmGame;
  let addr: string;
  const hcu: Record<string, { global: number; depth: number }> = {};

  before(async function () {
    [deployer, alice, bob] = await ethers.getSigners();
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    game = await ((await ethers.getContractFactory("HushfarmGame")) as HushfarmGame__factory).deploy();
    addr = await game.getAddress();
  });

  after(function () {
    if (Object.keys(hcu).length) {
      console.log("\n    HCU per transaction (worst seen; limits 20M total, 5M depth)");
      for (const [k, v] of Object.entries(hcu)) console.log(`      ${k.padEnd(14)} ${String(v.global).padStart(10)} ${String(v.depth).padStart(10)}`);
    }
  });

  // ------------------------------------------------------------ helpers

  async function measure(label: string, tx: Promise<{ wait(): Promise<unknown> }>) {
    const receipt = (await (await tx).wait()) as Parameters<typeof fhevm.computeTransactionHCU>[0];
    const info = fhevm.computeTransactionHCU(receipt);
    expect(info.globalHCU, `${label} total HCU`).to.be.lessThan(HCU_TX);
    expect(info.maxHCUDepth, `${label} HCU depth`).to.be.lessThan(HCU_DEPTH);
    const prev = hcu[label] ?? { global: 0, depth: 0 };
    hcu[label] = { global: Math.max(prev.global, info.globalHCU), depth: Math.max(prev.depth, info.maxHCUDepth) };
    return receipt;
  }

  const enc8 = async (who: HardhatEthersSigner, v: number) => fhevm.createEncryptedInput(addr, who.address).add8(v).encrypt();
  const enc64 = async (who: HardhatEthersSigner, v: number) => fhevm.createEncryptedInput(addr, who.address).add64(v).encrypt();
  const peek8 = async (h: string) => Number(await fhevm.debugger.decryptEuint(FhevmType.euint8, h));
  const mine8 = async (h: string, who: HardhatEthersSigner) => Number(await fhevm.userDecryptEuint(FhevmType.euint8, h, addr, who));
  const mine64 = async (h: string, who: HardhatEthersSigner) => Number(await fhevm.userDecryptEuint(FhevmType.euint64, h, addr, who));
  const gold = async (who: HardhatEthersSigner) => mine64(await game.goldHandle(who.address), who);
  const earnings = async (who: HardhatEthersSigner) => mine64(await game.earningsHandle(who.address), who);

  async function plant(who: HardhatEthersSigner, bed: number, crop: number) {
    const e = await enc8(who, crop);
    await measure("plant", game.connect(who).plant(bed, e.handles[0], e.inputProof));
  }
  async function trap(who: HardhatEthersSigner, bed: number, defense: number) {
    const e = await enc8(who, defense);
    await measure("hideTrap", game.connect(who).hideTrap(bed, e.handles[0], e.inputProof));
  }
  async function nights(who: HardhatEthersSigner, n: number) {
    for (let i = 0; i < n; i++) await measure("endDay", game.connect(who).endDay());
  }

  // ---------------------------------------------------------------- tests

  describe("season", function () {
    it("starts with 300 encrypted gold that only the player can read", async function () {
      await measure("startSeason", game.connect(alice).startSeason());
      expect(await gold(alice)).to.eq(300);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.goldHandle(alice.address), addr, bob)).to.be.rejected;
      const [season, day] = await game.seasonOf(alice.address);
      expect(season).to.eq(1);
      expect(day).to.eq(1);
    });

    it("cannot start a second season while one is growing", async function () {
      await game.connect(alice).startSeason();
      await expect(game.connect(alice).startSeason()).to.be.revertedWithCustomError(game, "WrongPhase");
    });
  });

  describe("planting", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("keeps the crop secret: the owner reads it, a neighbour and the deployer cannot", async function () {
      await plant(alice, 0, PUMPKIN);
      const h = await game.cropHandle(alice.address, 0);
      expect(await mine8(h, alice)).to.eq(PUMPKIN);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, addr, bob)).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, addr, deployer)).to.be.rejected;
      expect((await game.plantedDays(alice.address))[0]).to.eq(1); // the sprout is public, the crop is not
    });

    it("allows one Golden Seed a season: a second one becomes a carrot, on ciphertext", async function () {
      await plant(alice, 0, GOLDEN);
      await plant(alice, 1, GOLDEN);
      expect(await mine8(await game.cropHandle(alice.address, 0), alice)).to.eq(GOLDEN);
      expect(await mine8(await game.cropHandle(alice.address, 1), alice)).to.eq(CARROT);
    });

    it("turns an out-of-range crop into a carrot", async function () {
      await plant(alice, 2, 0);
      await plant(alice, 3, 200);
      expect(await mine8(await game.cropHandle(alice.address, 2), alice)).to.eq(CARROT);
      expect(await mine8(await game.cropHandle(alice.address, 3), alice)).to.eq(CARROT);
    });

    it("refuses a bed that is already sown", async function () {
      await plant(alice, 0, CARROT);
      const e = await enc8(alice, CARROT);
      await expect(game.connect(alice).plant(0, e.handles[0], e.inputProof)).to.be.revertedWithCustomError(game, "BedTaken");
    });
  });

  describe("harvest", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("pays nothing for an unripe crop and the full value once it has grown", async function () {
      await plant(alice, 0, CARROT);
      await game.connect(alice).harvest(0);
      expect(await mine64(await game.harvestValue(alice.address, 0), alice)).to.eq(0);

      await plant(alice, 0, PUMPKIN);
      await trap(alice, 0, DOG); // keep thieves off
      await nights(alice, 4);
      await measure("harvest", game.connect(alice).harvest(0));
      expect(await mine64(await game.harvestValue(alice.address, 1), alice)).to.eq(VALUE[PUMPKIN]);
      expect(await gold(alice)).to.eq(300 + VALUE[PUMPKIN]);
      expect(await earnings(alice)).to.eq(VALUE[PUMPKIN]);
    });
  });

  describe("raids", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("resolves a raid against a sealed bed and tells only the raider", async function () {
      const before = await gold(alice);
      await measure("raid", game.connect(alice).raid(2, 5));
      const code = await mine8(await game.raidResult(alice.address, 0), alice);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, await game.raidResult(alice.address, 0), addr, bob)).to.be.rejected;
      const after = await gold(alice);
      if (code >= 1 && code <= 3) expect(after - before).to.eq(VALUE[code]);
      else if (code === 4) expect(before - after).to.eq(60);
      else expect(after).to.eq(before);
      expect([0, 1, 2, 3, 4, 5, 6]).to.include(code);
    });

    it("allows one raid a night", async function () {
      await game.connect(alice).raid(0, 0);
      await expect(game.connect(alice).raid(1, 1)).to.be.revertedWithCustomError(game, "AlreadyRaided");
      await game.connect(alice).endDay();
      await game.connect(alice).raid(1, 1);
    });

    it("draws different sealed beds on different neighbours' farms", async function () {
      const seen = new Set<number>();
      for (let i = 0; i < 6; i++) {
        await game.connect(alice).raid(i % 4, (i * 5) % 16);
        seen.add(await mine8(await game.raidResult(alice.address, i), alice));
        await game.connect(alice).endDay();
      }
      expect(seen.size).to.be.greaterThan(1);
    });
  });

  describe("night thieves", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("reports a stolen crop, a scared thief or a decoy consistently with the hidden trap", async function () {
      const defenses = [0, SCARECROW, DOG, DECOY];
      for (let bed = 0; bed < 16; bed++) {
        await plant(alice, bed, CARROT);
        await trap(alice, bed, defenses[bed % 4]);
      }
      for (let i = 0; i < 6; i++) {
        await game.connect(alice).endDay();
        const [bed, h] = await game.nightReport(alice.address, i);
        const report = await mine8(h, alice);
        if (Number(bed) === 255) {
          expect(report).to.eq(0);
          continue;
        }
        const d = defenses[Number(bed) % 4];
        const crop = await peek8(await game.cropHandle(alice.address, Number(bed)));
        if (d === SCARECROW || d === DOG) expect(report).to.eq(1);
        else if (d === DECOY) expect(report).to.eq(2);
        else {
          expect([0, 10 + CARROT]).to.include(report);
          expect(crop).to.eq(0); // the thief took it
        }
      }
    });
  });

  describe("festival", function () {
    it("opens after the 7th night, reveals the season and finalizes once with KMS signatures", async function () {
      await game.connect(alice).startSeason();
      await plant(alice, 0, GOLDEN);
      await trap(alice, 0, DOG);
      await nights(alice, 5);
      await game.connect(alice).harvest(0);
      await nights(alice, 2);
      expect(await game.phaseOf(alice.address)).to.eq(2); // Festival
      await expect(game.connect(alice).plant(1, (await enc8(alice, 1)).handles[0], "0x")).to.be.revertedWithCustomError(game, "WrongPhase");

      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(alice.address))]);
      await measure("finalize", game.connect(bob).finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof)); // anyone may finalize
      const [season, earned, golden] = await game.finalResult(alice.address);
      expect(season).to.eq(1);
      expect(earned).to.eq(BigInt(VALUE[GOLDEN]));
      expect(golden).to.eq(true);
      await expect(game.finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof)).to.be.revertedWithCustomError(game, "WrongPhase");

      // and the board itself is public now
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, await game.defenseHandle(alice.address, 0)))).to.eq(DOG);

      // gold carries into the next season, earnings start again
      await game.connect(alice).startSeason();
      expect(await gold(alice)).to.eq(300 + VALUE[GOLDEN]);
      expect(await earnings(alice)).to.eq(0);
    });

    it("rejects forged cleartexts", async function () {
      await game.connect(alice).startSeason();
      await nights(alice, 7);
      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(alice.address))]);
      const forged = ethers.AbiCoder.defaultAbiCoder().encode(["uint64", "bool"], [99999, true]);
      await expect(game.finalize(alice.address, forged, res.decryptionProof)).to.be.reverted;
    });
  });

  describe("land", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("takes nothing when the encrypted balance is short, and a failed purchase looks like any other", async function () {
      await measure("buyParcel", game.connect(alice).buyParcel(0));
      expect(await gold(alice)).to.eq(300);
      expect(await fhevm.userDecryptEbool(await game.parcelHandle(alice.address, 0), addr, alice)).to.eq(false);
    });

    it("buys a parcel once the gold is there, and never charges twice", async function () {
      for (let bed = 0; bed < 16; bed++) {
        await plant(alice, bed, PUMPKIN);
        await trap(alice, bed, SCARECROW);
      }
      await nights(alice, 4);
      for (let bed = 0; bed < 16; bed++) await game.connect(alice).harvest(bed);
      const rich = await gold(alice);
      expect(rich).to.eq(300 + 16 * VALUE[PUMPKIN]);
      await game.connect(alice).buyParcel(0);
      expect(await gold(alice)).to.eq(rich - 1500);
      expect(await fhevm.userDecryptEbool(await game.parcelHandle(alice.address, 0), addr, alice)).to.eq(true);
      await game.connect(alice).buyParcel(0);
      expect(await gold(alice)).to.eq(rich - 1500);
    });
  });

  describe("sealed land auction", function () {
    it("lets the highest sealed bid win, reveals only the winner and refunds the loser", async function () {
      await game.connect(alice).startSeason();
      await game.connect(bob).startSeason();
      await game.openAuction(2);
      const id = await game.auctionCount();
      const a = await enc64(alice, 120);
      await measure("bid", game.connect(alice).bid(id, a.handles[0], a.inputProof));
      const b = await enc64(bob, 250);
      await game.connect(bob).bid(id, b.handles[0], b.inputProof);
      expect(await gold(alice)).to.eq(180); // escrowed
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.bidHandle(id, bob.address), addr, alice)).to.be.rejected;
      await expect(game.closeAuction(id)).to.be.revertedWithCustomError(game, "AuctionStillOpen");

      await ethers.provider.send("evm_increaseTime", [15 * 60 + 1]);
      await ethers.provider.send("evm_mine", []);
      await game.closeAuction(id);
      const res = await fhevm.publicDecrypt([...(await game.auctionHandles(id))]);
      await measure("settleAuction", game.settleAuction(id, res.abiEncodedClearValues, res.decryptionProof));
      const info = await game.auctionInfo(id);
      expect(info.winner).to.eq(bob.address);
      expect(info.winningBid).to.eq(250n);
      expect(await fhevm.userDecryptEbool(await game.parcelHandle(bob.address, 2), addr, bob)).to.eq(true);

      await game.connect(alice).refund(id);
      expect(await gold(alice)).to.eq(300);
      await expect(game.connect(alice).refund(id)).to.be.revertedWithCustomError(game, "NothingToRefund");
      await expect(game.connect(bob).refund(id)).to.be.revertedWithCustomError(game, "NothingToRefund");
    });

    it("turns a bid the bidder cannot cover into zero", async function () {
      await game.connect(alice).startSeason();
      await game.openAuction(0);
      const a = await enc64(alice, 5000);
      await game.connect(alice).bid(1, a.handles[0], a.inputProof);
      expect(await mine64(await game.bidHandle(1, alice.address), alice)).to.eq(0);
      expect(await gold(alice)).to.eq(300);
    });
  });
});
