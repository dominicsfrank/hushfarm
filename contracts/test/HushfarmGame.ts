import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { HushfarmGame, HushfarmGame__factory, HushfarmGold } from "../types";

const CARROT = 1,
  PUMPKIN = 2,
  GOLDEN = 3;
const SCARECROW = 1,
  DOG = 2,
  DECOY = 3;
const VALUE = [0, 80, 140, 600];
const HCU_TX = 20_000_000;
const HCU_DEPTH = 5_000_000;

describe("HushfarmGame", function () {
  let deployer: HardhatEthersSigner, alice: HardhatEthersSigner, bob: HardhatEthersSigner;
  let game: HushfarmGame;
  let token: HushfarmGold;
  let addr: string;
  let goldAddr: string;
  const hcu: Record<string, { global: number; depth: number }> = {};

  before(async function () {
    [deployer, alice, bob] = await ethers.getSigners();
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    game = await ((await ethers.getContractFactory("HushfarmGame")) as HushfarmGame__factory).deploy();
    addr = await game.getAddress();
    goldAddr = await game.gold();
    token = (await ethers.getContractAt("HushfarmGold", goldAddr)) as unknown as HushfarmGold;
  });

  after(function () {
    if (Object.keys(hcu).length) {
      console.log("\n    HCU per transaction (worst seen; limits 20M total, 5M depth)");
      for (const [k, v] of Object.entries(hcu))
        console.log(`      ${k.padEnd(14)} ${String(v.global).padStart(10)} ${String(v.depth).padStart(10)}`);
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

  const enc8 = async (who: HardhatEthersSigner, v: number) =>
    fhevm.createEncryptedInput(addr, who.address).add8(v).encrypt();
  const enc64 = async (who: HardhatEthersSigner, v: number) =>
    fhevm.createEncryptedInput(addr, who.address).add64(v).encrypt();
  const peek8 = async (h: string) => Number(await fhevm.debugger.decryptEuint(FhevmType.euint8, h));
  const mine8 = async (h: string, who: HardhatEthersSigner) =>
    Number(await fhevm.userDecryptEuint(FhevmType.euint8, h, addr, who));
  const mine64 = async (h: string, who: HardhatEthersSigner) =>
    Number(await fhevm.userDecryptEuint(FhevmType.euint64, h, addr, who));
  // the purse is the cGOLD token: its balances are decrypted against the token's address
  const gold = async (who: HardhatEthersSigner) =>
    Number(await fhevm.userDecryptEuint(FhevmType.euint64, await game.goldHandle(who.address), goldAddr, who));
  const goldEnc = async (who: HardhatEthersSigner, v: number) =>
    fhevm.createEncryptedInput(goldAddr, who.address).add64(v).encrypt();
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
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.goldHandle(alice.address), goldAddr, bob)).to.be
        .rejected;
      const [season, day] = await game.seasonOf(alice.address);
      expect(season).to.eq(1);
      expect(day).to.eq(1);
    });

    it("cannot start a second season while one is growing", async function () {
      await game.connect(alice).startSeason();
      await expect(game.connect(alice).startSeason()).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("refuses every move before a season has started", async function () {
      const e = await enc8(alice, CARROT);
      await expect(game.connect(alice).plant(0, e.handles[0], e.inputProof)).to.be.revertedWithCustomError(
        game,
        "WrongPhase",
      );
      await expect(game.connect(alice).raid(0, 0)).to.be.revertedWithCustomError(game, "WrongPhase");
      await expect(game.connect(alice).endDay()).to.be.revertedWithCustomError(game, "WrongPhase");
      await expect(game.connect(alice).buyParcel(0)).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("keeps this season's earnings readable by the player alone", async function () {
      await game.connect(alice).startSeason();
      expect(await earnings(alice)).to.eq(0);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.earningsHandle(alice.address), addr, bob)).to.be
        .rejected;
    });

    it("gives every player their own farm and purse", async function () {
      await game.connect(alice).startSeason();
      await game.connect(bob).startSeason();
      await plant(alice, 0, GOLDEN);
      await plant(bob, 0, GOLDEN); // bob's golden seed is his own, not used up by alice's
      expect(await mine8(await game.cropHandle(bob.address, 0), bob)).to.eq(GOLDEN);
      expect(await gold(alice)).to.eq(300);
      expect(await gold(bob)).to.eq(300);
    });
  });

  describe("cGOLD, the ERC-7984 purse", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("is an ERC-7984 confidential token minted by the game alone", async function () {
      expect(await token.name()).to.eq("Hushfarm Gold");
      expect(await token.symbol()).to.eq("cGOLD");
      expect(await token.decimals()).to.eq(0);
      expect(await token.game()).to.eq(addr);
      expect(await token.supportsInterface("0x01ffc9a7")).to.eq(true); // ERC-165
      const e = await goldEnc(alice, 1000);
      await expect(token.connect(alice).mint(alice.address, e.handles[0])).to.be.revertedWithCustomError(
        token,
        "OnlyGame",
      );
      await expect(token.connect(alice).burn(bob.address, e.handles[0])).to.be.revertedWithCustomError(
        token,
        "OnlyGame",
      );
    });

    it("lets players send gold to each other, and only they learn how much", async function () {
      await game.connect(bob).startSeason();
      const e = await goldEnc(alice, 50);
      await measure(
        "cGOLD transfer",
        token.connect(alice)["confidentialTransfer(address,bytes32,bytes)"](bob.address, e.handles[0], e.inputProof),
      );
      expect(await gold(alice)).to.eq(250);
      expect(await gold(bob)).to.eq(350);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.goldHandle(bob.address), goldAddr, deployer)).to
        .be.rejected;
    });

    it("moves nothing when a transfer is larger than the purse", async function () {
      const e = await goldEnc(alice, 1000);
      await token
        .connect(alice)
        ["confidentialTransfer(address,bytes32,bytes)"](bob.address, e.handles[0], e.inputProof);
      expect(await gold(alice)).to.eq(300);
      expect(await gold(bob)).to.eq(0);
    });

    it("keeps the total supply encrypted", async function () {
      const h = await token.confidentialTotalSupply();
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, h, goldAddr, alice)).to.be.rejected;
      expect(await fhevm.debugger.decryptEuint(FhevmType.euint64, h)).to.eq(300n);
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

    it("refuses a bed off the field", async function () {
      const e = await enc8(alice, CARROT);
      await expect(game.connect(alice).plant(16, e.handles[0], e.inputProof)).to.be.revertedWithCustomError(
        game,
        "BadBed",
      );
      await expect(game.connect(alice).hideTrap(16, e.handles[0], e.inputProof)).to.be.revertedWithCustomError(
        game,
        "BadBed",
      );
      await expect(game.connect(alice).harvest(16)).to.be.revertedWithCustomError(game, "BadBed");
      await expect(game.connect(alice).raid(0, 16)).to.be.revertedWithCustomError(game, "BadBed");
    });

    it("keeps traps secret, turns an invalid trap into none and lets you lift a trap", async function () {
      await trap(alice, 4, DECOY);
      const h = await game.defenseHandle(alice.address, 4);
      expect(await mine8(h, alice)).to.eq(DECOY);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, addr, bob)).to.be.rejected;
      await trap(alice, 4, 9);
      expect(await mine8(await game.defenseHandle(alice.address, 4), alice)).to.eq(0);
      await trap(alice, 5, DOG);
      await trap(alice, 5, 0);
      expect(await mine8(await game.defenseHandle(alice.address, 5), alice)).to.eq(0);
    });

    it("refuses a bed that is already sown", async function () {
      await plant(alice, 0, CARROT);
      const e = await enc8(alice, CARROT);
      await expect(game.connect(alice).plant(0, e.handles[0], e.inputProof)).to.be.revertedWithCustomError(
        game,
        "BedTaken",
      );
    });
  });

  describe("harvest", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("refuses an empty bed", async function () {
      await expect(game.connect(alice).harvest(3)).to.be.revertedWithCustomError(game, "BedEmpty");
    });

    it("ripens each crop after its own number of nights, checked on ciphertext", async function () {
      for (const [bed, crop] of [
        [0, CARROT],
        [1, PUMPKIN],
        [2, GOLDEN],
      ] as const) {
        await plant(alice, bed, crop);
        await trap(alice, bed, SCARECROW);
      }
      await nights(alice, 3); // a carrot is ready, a pumpkin and the golden crop are not
      for (const bed of [0, 1, 2]) await game.connect(alice).harvest(bed);
      expect(await mine64(await game.harvestValue(alice.address, 0), alice)).to.eq(VALUE[CARROT]);
      expect(await mine64(await game.harvestValue(alice.address, 1), alice)).to.eq(0);
      expect(await mine64(await game.harvestValue(alice.address, 2), alice)).to.eq(0);
      expect(await gold(alice)).to.eq(300 + VALUE[CARROT]);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.harvestValue(alice.address, 0), addr, bob)).to
        .be.rejected;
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
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, await game.raidResult(alice.address, 0), addr, bob)).to.be
        .rejected;
      const after = await gold(alice);
      if (code >= 1 && code <= 3) expect(after - before).to.eq(VALUE[code]);
      else if (code === 4) expect(before - after).to.eq(60);
      else expect(after).to.eq(before);
      expect([0, 1, 2, 3, 4, 5, 6]).to.include(code);
    });

    it("refuses a farm that does not exist", async function () {
      await expect(game.connect(alice).raid(4, 0)).to.be.revertedWithCustomError(game, "BadNeighbour");
    });

    it("seals each neighbour's bed with onchain randomness nobody can read, in range and once", async function () {
      const crops = new Set<number>();
      for (let i = 0; i < 12; i++) {
        await game.connect(alice).raid(i % 4, (i * 7) % 16);
        await game.connect(alice).endDay();
        if (Number(await game.phaseOf(alice.address)) !== 1) break;
      }
      // the sealed values live only inside the contract: read them through the mock's debugger
      for (let i = 0; i < 7; i++) {
        const code = await mine8(await game.raidResult(alice.address, i), alice);
        expect(code).to.be.within(0, 6);
        crops.add(code);
      }
      expect(crops.size).to.be.greaterThan(1);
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

  describe("versus: raiding a real player", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
      await game.connect(bob).startSeason();
    });

    it("lists every farmer once as a rival", async function () {
      expect(await game.playerCount()).to.eq(2);
      expect([await game.players(0), await game.players(1)]).to.deep.eq([alice.address, bob.address]);
      await nights(alice, 7);
      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(alice.address))]);
      await game.finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof);
      await game.connect(alice).startSeason();
      expect(await game.playerCount()).to.eq(2);
    });

    it("steals an unguarded crop: the raider learns the outcome, the owner learns what happened, nobody else", async function () {
      await plant(alice, 3, PUMPKIN);
      await measure("raidPlayer", game.connect(bob).raidPlayer(alice.address, 3));
      const [r] = await game.raidReplay(bob.address);
      expect(r.rival).to.eq(alice.address);
      expect(await mine8(r.outcome, bob)).to.eq(PUMPKIN);
      expect(await gold(bob)).to.eq(300 + VALUE[PUMPKIN]);
      expect(await mine64(await game.earningsHandle(bob.address), bob)).to.eq(VALUE[PUMPKIN]);

      const [v] = await game.visitReplay(alice.address);
      expect(v.raider).to.eq(bob.address);
      expect(Number(v.bed)).to.eq(3);
      expect(await mine8(v.outcome, alice)).to.eq(PUMPKIN);
      expect(await mine8(await game.cropHandle(alice.address, 3), alice)).to.eq(0); // gone from her field
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, v.crop, addr, bob)).to.be.rejected; // her crop stays hers
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, v.outcome, addr, deployer)).to.be.rejected;
    });

    it("pays the guard dog's fine to the dog's owner", async function () {
      await plant(alice, 0, CARROT);
      await trap(alice, 0, DOG);
      await game.connect(bob).raidPlayer(alice.address, 0);
      expect(await mine8((await game.raidReplay(bob.address))[0].outcome, bob)).to.eq(4);
      expect(await gold(bob)).to.eq(300 - 60);
      expect(await gold(alice)).to.eq(300 + 60);
      expect(await mine64(await game.earningsHandle(alice.address), alice)).to.eq(60);
      expect(await mine8(await game.cropHandle(alice.address, 0), alice)).to.eq(CARROT); // the carrot is safe
    });

    it("is scared off by a scarecrow and fooled by a decoy, with no gold moving", async function () {
      await plant(alice, 1, PUMPKIN);
      await trap(alice, 1, SCARECROW);
      await plant(alice, 2, CARROT);
      await trap(alice, 2, DECOY);
      await game.connect(bob).raidPlayer(alice.address, 1);
      await game.connect(bob).endDay();
      await game.connect(bob).raidPlayer(alice.address, 2);
      const raids = await game.raidReplay(bob.address);
      expect(await mine8(raids[0].outcome, bob)).to.eq(5);
      expect(await mine8(raids[1].outcome, bob)).to.eq(6);
      expect(await gold(bob)).to.eq(300);
      expect(await gold(alice)).to.eq(300);
    });

    it("guards versus raids: no raiding yourself, a farm out of season, an empty bed, or twice a night", async function () {
      await plant(alice, 4, CARROT);
      await expect(game.connect(alice).raidPlayer(alice.address, 4)).to.be.revertedWithCustomError(game, "BadRival");
      await expect(game.connect(bob).raidPlayer(deployer.address, 0)).to.be.revertedWithCustomError(game, "BadRival");
      await expect(game.connect(bob).raidPlayer(alice.address, 5)).to.be.revertedWithCustomError(game, "BedEmpty");
      await expect(game.connect(bob).raidPlayer(alice.address, 16)).to.be.revertedWithCustomError(game, "BadBed");
      await game.connect(bob).raid(0, 0);
      await expect(game.connect(bob).raidPlayer(alice.address, 4)).to.be.revertedWithCustomError(game, "AlreadyRaided");
    });

    it("costs the same gas whatever the outcome, so a watcher can't read it from the receipt", async function () {
      // four owners, four raiders, each on their first raid and first visit: only the hidden trap differs (an
      // encrypted "no trap" too; whether hideTrap was ever called on a bed is public, like every transaction)
      const s = await ethers.getSigners();
      const gas: number[] = [];
      for (const [i, defense] of [0, DOG, SCARECROW, DECOY].entries()) {
        const [owner, raider] = [s[3 + i], s[7 + i]];
        await game.connect(owner).startSeason();
        await game.connect(raider).startSeason();
        await plant(owner, 2, PUMPKIN);
        await trap(owner, 2, defense);
        const receipt = await (await game.connect(raider).raidPlayer(owner.address, 2)).wait();
        expect(await mine8((await game.raidReplay(raider.address))[0].outcome, raider)).to.eq([PUMPKIN, 4, 5, 6][i]);
        gas.push(Number(receipt!.gasUsed));
      }
      expect(new Set(gas).size, `gas per outcome: ${gas}`).to.eq(1);
    });

    it("keeps the rival's bed secret at the raider's festival and replays the visit at the owner's", async function () {
      await plant(alice, 6, PUMPKIN);
      await trap(alice, 6, DECOY);
      await game.connect(bob).raidPlayer(alice.address, 6);
      await nights(bob, 7); // bob's festival
      const [r] = await game.raidReplay(bob.address);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, r.outcome))).to.eq(6); // his outcome is public
      const [v] = await game.visitReplay(alice.address);
      await expect(fhevm.publicDecrypt([v.defense])).to.be.rejected; // her trap is still her secret

      await trap(alice, 6, DOG); // she may change it later; the replay keeps what was there that night
      await nights(alice, 7); // her festival
      const clear = (await fhevm.publicDecrypt([v.outcome, v.crop, v.defense])).clearValues as Record<string, bigint>;
      expect([Number(clear[v.outcome]), Number(clear[v.crop]), Number(clear[v.defense])]).to.deep.eq([
        6,
        PUMPKIN,
        DECOY,
      ]);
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
      await expect(game.connect(alice).plant(1, (await enc8(alice, 1)).handles[0], "0x")).to.be.revertedWithCustomError(
        game,
        "WrongPhase",
      );

      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(alice.address))]);
      await measure(
        "finalize",
        game.connect(bob).finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof),
      ); // anyone may finalize
      const [season, earned, golden] = await game.finalResult(alice.address);
      expect(season).to.eq(1);
      expect(earned).to.eq(BigInt(VALUE[GOLDEN]));
      expect(golden).to.eq(true);
      await expect(
        game.finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof),
      ).to.be.revertedWithCustomError(game, "WrongPhase");

      // and the board itself is public now
      expect(
        Number(await fhevm.publicDecryptEuint(FhevmType.euint8, await game.defenseHandle(alice.address, 0))),
      ).to.eq(DOG);

      // gold carries into the next season, earnings start again
      await game.connect(alice).startSeason();
      expect(await gold(alice)).to.eq(300 + VALUE[GOLDEN]);
      expect(await earnings(alice)).to.eq(0);
    });

    it("refuses to finalize a season that is still growing", async function () {
      await game.connect(alice).startSeason();
      // nothing secret is publicly decryptable yet, and the phase guard refuses before any signature is checked
      await plant(alice, 0, PUMPKIN);
      await expect(fhevm.publicDecrypt([await game.cropHandle(alice.address, 0)])).to.be.rejected;
      await expect(game.finalize(alice.address, "0x", "0x")).to.be.revertedWithCustomError(game, "WrongPhase");
      await nights(alice, 7);
      await expect(game.connect(alice).endDay()).to.be.revertedWithCustomError(game, "WrongPhase");
      await expect(game.connect(alice).startSeason()).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("lets a new season sow a new Golden Seed", async function () {
      await game.connect(alice).startSeason();
      await plant(alice, 0, GOLDEN);
      await nights(alice, 7);
      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(alice.address))]);
      await game.finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof);
      await game.connect(alice).startSeason();
      expect((await game.seasonOf(alice.address))[0]).to.eq(2);
      await plant(alice, 1, GOLDEN);
      expect(await mine8(await game.cropHandle(alice.address, 1), alice)).to.eq(GOLDEN);
    });

    it("replays every raid and night in public at the festival, each outcome matching the hidden traps", async function () {
      await game.connect(alice).startSeason();
      const mine = [0, SCARECROW, DOG, DECOY];
      for (let bed = 0; bed < 8; bed++) {
        await plant(alice, bed, CARROT);
        await trap(alice, bed, mine[bed % 4]);
      }
      for (let day = 0; day < 7; day++) {
        await measure("raid", game.connect(alice).raid(day % 4, (day * 3) % 16));
        await measure("endDay", game.connect(alice).endDay());
      }
      const raids = await game.raidReplay(alice.address);
      const nightsLog = await game.nightReplay(alice.address);
      expect(raids.length).to.eq(7);
      expect(nightsLog.length).to.eq(7);

      const handles = raids.flatMap((r) => [r.outcome, r.sealedCrop, r.sealedTrap]);
      const clear = (await fhevm.publicDecrypt(handles)).clearValues as Record<string, bigint>;
      for (const r of raids) {
        const code = Number(clear[r.outcome]);
        const trapThere = Number(clear[r.sealedTrap]);
        if (trapThere === DOG) expect(code).to.eq(4);
        else if (trapThere === SCARECROW) expect(code).to.eq(5);
        else if (trapThere === DECOY) expect(code).to.eq(6);
        else {
          expect(code).to.be.within(0, 3);
          if (code > 0) expect(Number(clear[r.sealedCrop])).to.eq(0); // the crop was taken
        }
      }
      for (const n of nightsLog) {
        const report = Number(await fhevm.publicDecryptEuint(FhevmType.euint8, n.report));
        if (Number(n.thiefBed) === 255) {
          expect(report).to.eq(0);
          continue;
        }
        const d = mine[Number(n.thiefBed) % 4] ?? 0;
        const planted = Number(n.thiefBed) < 8;
        if (planted && (d === SCARECROW || d === DOG)) expect(report).to.eq(1);
        else if (planted && d === DECOY) expect(report).to.eq(2);
        else expect([0, 10 + CARROT]).to.include(report);
      }
    });

    it("keeps the neighbours' sealed beds secret until the festival", async function () {
      await game.connect(alice).startSeason();
      await game.connect(alice).raid(1, 2);
      const [r] = await game.raidReplay(alice.address);
      await expect(fhevm.publicDecrypt([r.sealedTrap])).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, r.sealedTrap, addr, alice)).to.be.rejected;
      expect(await mine8(r.outcome, alice)).to.be.within(0, 6);
    });

    it("rejects forged cleartexts", async function () {
      await game.connect(alice).startSeason();
      await nights(alice, 7);
      const res = await fhevm.publicDecrypt([...(await game.seasonHandles(alice.address))]);
      const forged = ethers.AbiCoder.defaultAbiCoder().encode(["uint64", "bool"], [99999, true]);
      await expect(game.finalize(alice.address, forged, res.decryptionProof)).to.be.reverted;
    });

    it("refuses another player's signed season, and a season twice", async function () {
      await game.connect(alice).startSeason();
      await game.connect(bob).startSeason();
      // two different seasons: alice harvests a carrot, bob earns nothing
      await plant(alice, 0, CARROT);
      await nights(alice, 3);
      await game.connect(alice).harvest(0);
      await nights(alice, 4);
      await nights(bob, 7);
      // bob's cleartexts and KMS proof are genuine, but they sign bob's handles, not alice's
      const bobs = await fhevm.publicDecrypt([...(await game.seasonHandles(bob.address))]);
      await expect(game.finalize(alice.address, bobs.abiEncodedClearValues, bobs.decryptionProof)).to.be.reverted;
      await game.finalize(bob.address, bobs.abiEncodedClearValues, bobs.decryptionProof);
      await expect(game.finalize(bob.address, bobs.abiEncodedClearValues, bobs.decryptionProof)).to.be.reverted;
    });
  });

  describe("land", function () {
    beforeEach(async function () {
      await game.connect(alice).startSeason();
    });

    it("refuses a parcel that does not exist and prices the three that do", async function () {
      await expect(game.connect(alice).buyParcel(3)).to.be.revertedWithCustomError(game, "BadParcel");
      expect(await game.parcelPrice(0)).to.eq(1500n);
      expect(await game.parcelPrice(1)).to.eq(2500n);
      expect(await game.parcelPrice(2)).to.eq(4000n);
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
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, await game.bidHandle(id, bob.address), addr, alice)).to.be
        .rejected;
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

    it("guards the auction: one at a time, one bid each, only while open", async function () {
      await game.connect(alice).startSeason();
      await expect(game.openAuction(3)).to.be.revertedWithCustomError(game, "BadParcel");
      await game.openAuction(1);
      await expect(game.openAuction(2)).to.be.revertedWithCustomError(game, "AuctionBusy");
      const a = await enc64(alice, 10);
      await game.connect(alice).bid(1, a.handles[0], a.inputProof);
      const again = await enc64(alice, 20);
      await expect(game.connect(alice).bid(1, again.handles[0], again.inputProof)).to.be.revertedWithCustomError(
        game,
        "AlreadyBid",
      );
      const late = await enc64(bob, 20);
      await expect(game.connect(bob).bid(1, late.handles[0], late.inputProof)).to.be.revertedWithCustomError(
        game,
        "WrongPhase",
      );
      await ethers.provider.send("evm_increaseTime", [15 * 60 + 1]);
      await ethers.provider.send("evm_mine", []);
      await expect(game.connect(alice).bid(1, again.handles[0], again.inputProof)).to.be.revertedWithCustomError(
        game,
        "AuctionNotOpen",
      );
      await game.closeAuction(1);
      await expect(game.closeAuction(1)).to.be.revertedWithCustomError(game, "AuctionNotOpen");
      await expect(game.connect(alice).refund(1)).to.be.revertedWithCustomError(game, "NothingToRefund");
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
