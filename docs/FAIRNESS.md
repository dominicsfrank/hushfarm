# Fairness in Hushfarm

Where chance enters a season, who controls it, and how anyone can check a finished season from the chain alone.

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

## Where chance comes from

| Chance | Source | Why it is fair |
| --- | --- | --- |
| What is planted and hidden on a neighbour's bed | `FHE.randEuint8(4)` for the crop and for the trap, drawn inside `raid()` the first time that bed is visited ([`HushfarmGame.sol`](../contracts/contracts/HushfarmGame.sol)) | Generated onchain by the FHEVM, encrypted from birth: no player, no node and not the deployer can read it, so nobody can pick a raid target in advance. The bound is 4, a power of two, so every value is equally likely (no modulo bias). |
| A real rival's bed in Versus | Their own encrypted crop and trap, chosen by them | Nothing random: the outcome follows the same rules on ciphertext, and both sides can check it after the owner's festival. |
| Which of your beds a thief visits at night, and whether one comes | `keccak256(block.prevrandao, player, season, day)` in `endDay()` | The bed is public anyway (boot prints in the mud), so it needs no encryption. A block proposer could bias it, but only towards *which* bed; the outcome there is decided by your encrypted trap. |

Every other result is deterministic and computed on ciphertext: ripeness and harvest value, the Golden Seed rule,
the guard dog's fine, land and bids.

## How a season is verified

1. **During the season** every outcome is encrypted and only its owner can decrypt it. Nobody can be told a false
   result, because the result is a ciphertext computed by the contract, not a message from a server.
2. **The festival** (after the 7th `endDay`) marks the season's secrets publicly decryptable: your earnings, whether
   you sowed the Golden Seed, every bed and trap, and the **replay**: each raid's outcome together with the crop and
   trap that were sealed on the neighbour's bed, and each night's report.
3. **`finalize(player, cleartexts, proof)`** accepts the earnings and the Golden Crop flag only if the Zama KMS signed
   them (`FHE.checkSignatures`), and only once (phase guard). Anyone may call it; the [keeper](../contracts/scripts/keeper.ts)
   script does it for every season a player left open (scheduled in GitHub Actions once a test-key secret is set).
4. **Anyone can re-check every result** against the rules, because the inputs of every rule are now public:

| Result | Rule (same as the contract) |
| --- | --- |
| Raid outcome | guard dog → caught (4) · scarecrow → scared (5) · decoy → decoy (6) · no trap → the crop that was there (0–3), and that bed is empty afterwards. `raidReplay` shows the sealed bed as it is after the raid, so after a theft it reads empty, and that is what the check expects |
| Night report | your scarecrow or guard dog → scared off (1) · your decoy → fooled (2) · no trap → 10 + the crop taken, or 0 for an empty bed |
| Harvest | carrot 3 nights / 80, pumpkin 4 / 140, Golden Crop 5 / 600; unripe or robbed → 0 |
| Golden Seed | the second one sown in a season is a carrot |

`nightReplay` keeps each night's report but not the trap that met the thief, so a night is checked against the trap
on that bed at the festival. If that trap was set again after the night (a `TrapHidden` event for that bed between
the night's `NightPassed` event and the festival), the festival board shows the later trap: the Verify panel and
`verify-season.ts` mark that night ↺ ("the trap changed later") instead of a false ✗.

**Versus raids** are checked at the **owner's** festival, when `visitReplay(owner)` becomes public: who raided which
bed, the outcome, and the crop and trap that were on that bed **at that moment** (a later trap change doesn't hide it).
The raider's own festival reveals their outcome but never the rival's bed, which stays secret until the rival's
festival.

The game's **Verify** panel (the festival edition of the Gazette) does exactly this in the browser: it public-decrypts
the board and the replay like any observer would, shows each raid and night next to the trap that decided it with a
✓ when they agree, and links the `finalize` transaction.

## Check a season yourself

**In the browser, no wallet:** pick any season on [hushfarm.vercel.app/verify](https://hushfarm.vercel.app/verify),
which lists every season finalized on the contract (read from its `SeasonFinalized` events), or open
`https://hushfarm.vercel.app/?verify=<finalize tx>`, for example
[the season in the README](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2).
The game reads the player from the transaction, reads the contract as it stood at that block through an archive node,
public-decrypts the board and the replay, and opens the Verify panel.

**From a terminal, no key:** [`scripts/verify-season.ts`](../contracts/scripts/verify-season.ts) does the same and
recomputes each result with the rules above.

```text
$ FINALIZE_TX=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2 npx hardhat run scripts/verify-season.ts --network sepolia
Season 1 of 0x8742135D2D14190fE1801FD2245c1b9A60a824b8
finalize 0x4a47b60d…c2e5d1a2: status success in block 12276042
  the contract accepted it only with valid Zama KMS signatures (FHE.checkSignatures), once
  recorded: 280 gold earned, Golden Crop not grown
Your field, secret all season, decrypted by anyone after the festival:
  A1: pumpkin, guard dog
Raids:
  neighbour 0, bed B2: guard dog → rule says "caught", recorded "caught" ✓
  versus, 0x491Bc1Ce… bed A1: stole a pumpkin 🔒 (their bed is checked at their own festival, in visitReplay)
Nights:
  night 1: nobody came
  … (nights 2 to 7: nobody came)
1/1 results reproduce from the public inputs and the rules.
```

A season with a theft reads like this (`FINALIZE_TX=0x161036611c6228622008cc2e10ecd1cd8fc4fff215653cbcf05567c5c5389d8d`,
played on 9 December by the end-to-end test of Zama's SDK in the browser):

```text
Season 1 of 0x60061D808E68fA5443f0B5Ee7B8D5D5683D26BfB
  neighbour 1, bed D1: no trap → the carrot taken, the bed now empty, recorded "stole a carrot" ✓
1/1 results reproduce from the public inputs and the rules.
```

**In your own code** (a Hardhat script; in a browser, Zama's SDK does the same with `sdk.decryption.decryptPublicValues(handles)`, which returns the same `abiEncodedClearValues` and `decryptionProof`):

```ts
// any address, any season that reached its festival
const handles = [...(await game.seasonHandles(player))];
const { abiEncodedClearValues, decryptionProof } = await fhevm.publicDecrypt(handles);
await game.finalize(player, abiEncodedClearValues, decryptionProof); // reverts if not KMS-signed, or already final

for (const r of await game.raidReplay(player)) {
  const v = (await fhevm.publicDecrypt([r.outcome, r.sealedTrap])).clearValues;
  // v[r.sealedTrap] explains v[r.outcome] by the table above
}
```

The tests check all of this on the FHEVM mock ("replays every raid and night in public at the festival, each outcome
matching the hidden traps", "rejects forged cleartexts", "keeps the neighbours' sealed beds secret until the
festival"), and [`HushfarmGameSepolia.ts`](../contracts/test/HushfarmGameSepolia.ts) plays a full season on Sepolia,
finalizes it with real KMS signatures and checks a public raid replay.
