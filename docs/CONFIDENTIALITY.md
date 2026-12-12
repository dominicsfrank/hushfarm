# Confidentiality in Hushfarm

What is encrypted, who can read it and when, what is public on purpose, and what an attacker can and cannot learn.
Everything below is enforced by [`HushfarmGame.sol`](../contracts/contracts/HushfarmGame.sol) and
[`HushfarmGold.sol`](../contracts/contracts/HushfarmGold.sol) and checked by the tests in
[`HushfarmGame.ts`](../contracts/test/HushfarmGame.ts) unless it says otherwise.

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

## Secret during the season

| Value | Type | Readable by (ACL) | Becomes public |
| --- | --- | --- | --- |
| The crop on each of your beds | `euint8` | the contract, you | at your festival |
| The trap on each of your beds | `euint8` | the contract, you | at your festival |
| Whether you already sowed this season's Golden Seed | `ebool` | the contract only, not even you | at your festival |
| The crop and trap on a neighbour's bed you raid | `euint8` × 2, `FHE.randEuint8(4)` | the contract only | at your festival (only the beds you raided) |
| A raid's outcome | `euint8` | the contract, you (and, in Versus, the rival you raided) | at your festival |
| Versus: a real rival's crop and trap on the bed you dig | their own `euint8`s | the contract, the rival, never you | at **their** festival, never at yours |
| Versus: a rival's raid on your bed (who, which bed, the outcome, your crop and trap that night) | `euint8` × 3 | the contract, you (the outcome also to the raider) | at your festival |
| A night's report (what the thief found on your bed) | `euint8` | the contract, you | at your festival |
| A harvest's value | `euint64` | the contract, you | not on its own: it is counted in your earnings |
| This season's earnings | `euint64` | the contract, you | at your festival |
| Your purse: a **cGOLD** balance (ERC-7984) | `euint64` | the cGOLD token, you | never |
| cGOLD transfers between players | `euint64` | the token, sender and receiver | never |
| cGOLD total supply | `euint64` | the token only | never |
| Your cUSDT balance and each shop payment (Zama's cUSDTMock on Sepolia) | `euint64` | you, and the shop for a payment | never |
| Whether a land purchase went through | `ebool` | the contract, you | never |
| Sealed auction bids and the leading bidder | `euint64`, `eaddress` | the contract only | only the winner and winning bid, when the auction closes |

The deployer has no special access: no owner, no admin function, no decryption right. Randomness comes from the
FHEVM, not from the deployer. The cGOLD token can be minted and burned by the game contract alone
(`OnlyGame`), never by a person.

## Public on purpose (and why)

| Anyone can see | Why it is public | What stays hidden |
| --- | --- | --- |
| **That** a bed was planted and on which day (`plantedDays`) | A sprout is visible in any village, and it gives a thief a target. | What it is. |
| **That** you hid or lifted a trap on a bed | Transactions are public. | Whether it is a scarecrow, a guard dog, a decoy or nothing (an invalid value becomes "nothing"). Lifting sends the same call, so after the first one every case looks alike; a bed that never had the call has no trap. |
| **Which** bed you harvest | The value is computed on ciphertext; an unripe or robbed bed pays 0. | Whether it paid, and how much. |
| **Which** neighbour and bed you raid | They are the raid's calldata. | What was there and what happened. |
| Versus: **who** you raided and **which** of their beds | `raidPlayer` calldata; a sprout is what you aim at. | Their crop and trap, and what happened (only the two of you can decrypt it). |
| Versus: who is growing a season (`players`, `phaseOf`, `plantedDays`) | So rivals can find each other. | Everything that grows there. |
| **Which** of your beds a thief visited (`nightReport` bed) | Like boot prints in the mud: it makes the night visible and the trap matter. | Whether your trap stopped them. |
| **That** you tried to buy a parcel or placed a bid | Transactions are public. | Whether you could afford it, and how much you bid. A failed payment burns 0 gold instead of reverting, so success and failure look the same onchain. |
| Your whole season, **after** the festival | So anyone can check the result: see [FAIRNESS.md](FAIRNESS.md). | Your purse and your cGOLD transfers stay private. |

## Try to peek

[`scripts/peek.ts`](../contracts/scripts/peek.ts) takes a live farm on Sepolia, finds a bed with a crop and asks the
Zama relayer to decrypt it three ways. Read-only, no transaction. Output of 8 December 2026:

```text
Resident 0xc236765f681F611e150Aad059612dc4649900410, bed 2: planted on day 1 (public), crop handle 0xba4b942365971ce5…
  its owner, with the owner's permit: ✓ carrot
  a stranger (0x5de678Ea…), with their own permit: ✗ refused (User address 0x5de678Ea9BCD6030E08684E0ec38Cb862300b5DA is not authorized to user decrypt handle 0xba4b9423…)
  anyone, by public decryption: ✗ refused (Handle 0xba4b9423…abff0000000000aa36a70200 is not allowed for public decryption)
```

The refusals come from the Zama network's ACL, not from our code: the stranger had a valid permit of their own, and
the handle had not been made publicly decryptable (that happens at the owner's festival). The same checks run on the
FHEVM mock in the tests ("keeps the crop secret: the owner reads it, a neighbour and the deployer cannot").

## Design rules that keep secrets secret

- **No reverts on secrets.** Every rule that depends on an encrypted value is applied with `FHE.select`, or by an
  ERC-7984 burn that moves nothing when the purse is short: the Golden Seed limit, ripeness, the guard dog's fine,
  paying for land, covering a bid. A transaction never fails, and never costs a different code path, because of a
  secret.
- **One ACL grant per reader.** Each ciphertext is allowed to the contract (`FHE.allowThis`) and to the one player
  it belongs to (`FHE.allow`), never to anyone else. Cross-contract use (game → cGOLD) uses `FHE.allowTransient`
  for that call only.
- **Inputs are proven.** Crops, traps and bids arrive as `externalEuint8` / `externalEuint64` with a ZK input proof,
  bound to the contract and the sender.
- **Range-safe inputs.** An out-of-range crop becomes a carrot, an out-of-range trap becomes none, both on ciphertext,
  so a malformed input reveals nothing and breaks nothing.
- **Decryption is opt-in and scoped.** Through Zama's SDK (`@zama-fhe/sdk`), the player's browser signs one EIP-712
  permit covering only the game, the cGOLD token and Zama's cUSDT, valid for one day, and the relayer re-encrypts
  answers to a transport key pair that exists only in that browser (also kept for one day).

## Threat model

| Attacker | Wants | Stopped by |
| --- | --- | --- |
| A neighbour or a chain watcher | your crops, your traps, your purse | ACL: nobody but you is allowed on those handles; tests check a neighbour and the deployer are refused |
| A raider | to know a neighbour's bed before digging | the bed is drawn by `FHE.randEuint8` at the moment of the raid, inside the contract; only the outcome is shared, with the raider |
| A versus raider | to read a rival's crop or trap | the rival's handles are allowed to the rival only; the raider gets the outcome code, never the inputs, and the rival's bed is not revealed at the raider's festival |
| A versus raider | to raid a bed with nothing in it, or twice a night | `BedEmpty` (only planted beds), one raid a night shared with neighbour raids |
| The deployer | to rig or read a season | no owner, no admin, no decryption right; randomness from the FHEVM |
| A player | a second Golden Seed | the limit is enforced on ciphertext; the second one silently becomes a carrot |
| A player | to harvest early | ripeness is checked on ciphertext; an unripe harvest pays 0 |
| A player | to buy land or bid without the gold | the cGOLD burn moves nothing; the parcel or the bid is worth 0 |
| A player or anyone | to fake a festival score | `finalize` accepts only cleartexts signed by the Zama KMS (`FHE.checkSignatures`), once per season (phase guard) |
| A player | to stall a lost season | anyone may call `finalize`; the keeper ([`keeper.ts`](../contracts/scripts/keeper.ts)) finalizes every open festival, and a scheduled workflow runs it once a test-key secret is set |
| A thief | to pick the richest bed at night | the bed is drawn from `block.prevrandao`, not chosen; what happens there is decided by your hidden trap |

## Limits, written down

- **Timing and gas are public.** Anyone sees when you act and which function you call. The game is designed around
  that (see the table above); amounts and outcomes never change the code path, and a test checks that a raid costs
  the same gas whatever its outcome.
- **The night thief's bed** comes from `block.prevrandao`, which a block proposer could bias. It only chooses which
  of your beds is visited, which is public anyway; the outcome is decided by your encrypted trap.
- **An outcome says something about the bed.** In Versus, the raider learns what their dig produced (a dog, a scarecrow,
  a decoy, a crop): that is the game. They never learn the rest of the field.
- **Resident test farms** are ours (their keys come from a signature only the deployer can make,
  [`resident-keys.ts`](../contracts/scripts/resident-keys.ts)), clearly
  labelled in the game, so Versus is playable alone. We can read their beds, so a raid on one shows Versus working,
  not a contest of secrets. They hold only test ETH.
- **Only the home field is onchain.** Extra parcels' beds, farmhand assignments, market prices and the goods of the
  cUSDT shop run in the browser (its payments are real cUSDT transfers). The contract already has land purchases and the sealed auction, with tests.
- **Trust in Zama.** Confidentiality relies on the Zama coprocessor and the KMS threshold network, as with any FHEVM
  application.
- **Burner wallets** live in the browser's localStorage and hold only test ETH.
