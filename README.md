# Hushfarm

**Everyone sees the sprouts. Nobody knows what grows.**

A cozy voxel farming and bluffing game for the **Zama Developer Program, Mainnet Season 5: Confidential Gaming**.
Every crop, every hidden trap, every raid and every coin in your purse is an FHE ciphertext on Sepolia.

![Network](https://img.shields.io/badge/network-Sepolia-6b5bd6)
![Zama FHEVM](https://img.shields.io/badge/Zama-FHEVM-ffd208)
![Tests](https://img.shields.io/badge/contract%20tests-17%20passing-2ea44f)
![License](https://img.shields.io/badge/license-MIT-blue)

<!-- before submit: ▶ Play now · 🎬 3-minute video · 🧵 X thread, plus a GIF of the festival reveal -->

- **Contract:** `HushfarmGame` on Sepolia,
  [`0x979469547aF897CA8865CF62c520dbFd70d8530A`](https://sepolia.etherscan.io/address/0x979469547aF897CA8865CF62c520dbFd70d8530A)
- **Play:** open the game and choose **Play onchain**. A wallet is made in your browser and topped up with test ETH,
  so you need no extension and no faucet. **Start Game** plays the same rules offline. **⚡ Fast Season** squeezes a
  day into two minutes, so a whole season and its festival fit in about fifteen.

## Why this game cannot exist on a public chain

A farming game with thieves only works if your field is a secret. On a transparent chain anyone can read your beds
and your traps: every raid would hit the unguarded pumpkin, nobody would ever dig up a decoy, and the one Golden Seed
you hid would be the first thing stolen. The bluff is dead before the first night.

Hushfarm keeps the field encrypted. Your neighbours see **that** you planted, never **what**. A thief sees **which**
bed they dug up, never what was guarding it until it is too late. The sharpest consequence: **a guard dog, a
scarecrow, a decoy and an empty bed all look exactly the same onchain**, so every night is a real gamble for both
sides.

And it works today: the contract is live on Sepolia and a full season has been played onchain from the first seed to a
festival verified with Zama KMS signatures ([transactions below](#a-real-season-on-sepolia)).

## A season in 60 seconds

1. **Day: sow in secret.** Plant a carrot, a pumpkin or your single **Golden Seed**. The crop is encrypted in your
   browser. A second Golden Seed silently becomes a carrot, on ciphertext, so nobody learns you tried.
2. **Dusk: hide a trap.** A scarecrow, a guard dog or a decoy. Or nothing at all: from outside, nobody can tell.
3. **Night: raid a neighbour.** Walk to a neighbour's farm and dig up one bed. Their beds were sealed by
   `FHE.randEuint8` the first time anyone visited, so not even the deployer knew what was there. You alone learn the
   outcome: a stolen crop, a decoy, a scarecrow, or a guard dog and a 60 gold fine.
4. **Morning: the thief's visit.** A thief may have come to one of your beds (the bed is public, like boot prints in
   the mud). Your hidden trap decided, on ciphertext, whether they were scared off, fooled or got away with the crop.
5. **Harvest.** Ripeness is checked on ciphertext (3 / 4 / 5 nights), so the timing of your harvest says nothing about
   what grew. The value lands in your encrypted purse.
6. **Day 7: the Harvest Festival.** Every bed, every trap, your earnings and whether you grew the Golden Crop become
   publicly decryptable. `finalize` accepts only cleartexts signed by the Zama KMS, and anyone may call it.

Between seasons you level up (5 levels), buy land with your encrypted gold, plough with a tractor, hire farmhands and
upgrade the barn, hen house and kitchen. The neighbours are sealed by onchain randomness, so a judge can play a full
season alone.

## What stays secret, and from whom

| Secret | Type | Who can read it during the season |
| --- | --- | --- |
| The crop on each of your beds | `euint8` (0 empty, 1 carrot, 2 pumpkin, 3 golden) | you |
| The trap on each bed | `euint8` (0 none, 1 scarecrow, 2 guard dog, 3 decoy) | you |
| Whether you already used your Golden Seed | `ebool` | nobody |
| The neighbours' beds you raid | `FHE.randEuint8(4)`, drawn when first raided | nobody, not even the deployer |
| A raid's outcome, a night's report, a harvest's value | computed on ciphertext | you |
| Your gold and season earnings | `euint64` | you |
| Whether a land purchase went through | `ebool` from `FHE.ge(gold, price)` | you |
| Sealed auction bids and the leader | `euint64`, `eaddress` | nobody, until only the winner is revealed |

The contract has no owner, no admin function and no decryption right for the deployer.

## Public on purpose (and why)

| What anyone can see | Why it is public |
| --- | --- |
| **That** a bed was planted and on which day | A sprout is visible in any village. It gives the thief a target without telling them what it is. |
| **Which** bed you harvest | The value is computed on ciphertext and an unripe or robbed bed pays 0, so the timing reveals nothing. |
| **Which** neighbour and bed you raid | The outcome stays encrypted. A watcher learns you went out at night, not what you found. |
| **Which** of your beds a thief visited | Like boot prints in the mud. Whether your trap fired stays encrypted. |
| **That** you tried to buy a parcel | A failed purchase looks exactly like a successful one onchain (`FHE.select`, no revert). |
| **That** you bid in an auction | The amount stays sealed. A bid you cannot cover silently becomes 0. |
| Everything, after the festival | So anyone can check the season. That is the point of the reveal. |

## How it works

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as HushfarmGame (Sepolia)
    participant Z as Zama coprocessor
    participant R as Zama relayer + KMS

    B->>B: encrypt the crop (Relayer SDK, input proof)
    B->>C: plant(bed, encCrop, proof)
    C->>Z: FHE.select / FHE.eq on ciphertext (golden-seed rule)
    B->>C: raid(neighbour, bed)
    C->>Z: FHE.randEuint8 seals the bed, the raid is resolved on ciphertext
    B->>R: user decrypt (EIP-712 permit): only you read the outcome
    B->>C: endDay() x 7
    C->>C: makePubliclyDecryptable(season secrets)
    B->>R: public decrypt
    R-->>B: cleartexts + KMS signatures
    B->>C: finalize(player, cleartexts, proof)
    C->>C: FHE.checkSignatures, then the season counts, once
```

## Why the result can be trusted

- **Fair draws.** The neighbours' beds come from `FHE.randEuint8(4)`. The bound is a power of two, so there is no
  modulo bias, and nobody holds a key to read them.
- **No early peeking.** The ACL gives each answer to its player alone. The tests check that a neighbour and the
  deployer cannot decrypt your crop.
- **No reverts on secrets.** Rules that depend on encrypted values (the Golden Seed limit, ripeness, affording land,
  covering a bid) use `FHE.select`, so a transaction never fails or succeeds because of a secret.
- **Verifiable outcome.** `finalize` only accepts cleartexts signed by the KMS (`FHE.checkSignatures`), runs once per
  season (phase guard) and can be called by anyone, so nobody can stall or replay a festival.
- **The night thief** is drawn from `block.prevrandao`. It only picks which bed is visited, which is public anyway;
  what happens there is decided by your encrypted trap.

## A real season on Sepolia

Played by [`test/HushfarmGameSepolia.ts`](contracts/test/HushfarmGameSepolia.ts) against the deployed contract: real
input proofs, user decryption through the relayer, public decryption by the KMS and `finalize` checking its signatures.
The whole season, 13 transactions from the first seed to the verified festival, takes about three minutes.

| Step | Transaction |
| --- | --- |
| `startSeason()`: season 3 | [`0x95822512…2c9df1d8`](https://sepolia.etherscan.io/tx/0x95822512780fefd50b0b4e3b313b1ef34ec3fd46eb0d022d66277b452c9df1d8) |
| `plant(0, encPumpkin)` | [`0x901df627…46d4e5f5`](https://sepolia.etherscan.io/tx/0x901df627d922bd87ef967aa2c6cc1d911e04e45c7699b970f9aa9ebf46d4e5f5) |
| `hideTrap(0, encGuardDog)` | [`0xf0a35229…5e2b1091`](https://sepolia.etherscan.io/tx/0xf0a35229c0602e42d09670c78eb0591b0fd545894abd69b8dbdd4e545e2b1091) |
| `raid(hilde, 5)`: a decoy, readable by the raider only | [`0x8530eed3…945e09f3`](https://sepolia.etherscan.io/tx/0x8530eed37232f85674aba87088e20c35e0362006585cc47a83bc493f945e09f3) |
| `endDay()` night 1 | [`0xbb8312d5…164cc4ae`](https://sepolia.etherscan.io/tx/0xbb8312d537efaa099a9068a0d3939fa92384c02f4471b5373cc09391164cc4ae) |
| `endDay()` night 2 | [`0xf53f9d82…f50f5aa0`](https://sepolia.etherscan.io/tx/0xf53f9d82d1b3b79a8e73278b38ac28f79e07be2bb61a7efbba221d26f50f5aa0) |
| `endDay()` night 3 | [`0x1bc672db…3ebe19b4`](https://sepolia.etherscan.io/tx/0x1bc672db794069767f50f56fbfc9ac4e2ab09993ce9cce70fa4930263ebe19b4) |
| `endDay()` night 4 | [`0x2c4df514…d8bfbbf3`](https://sepolia.etherscan.io/tx/0x2c4df51474df6319e2f07af647711aa40a0d6ddf85ad2100cffc53e5d8bfbbf3) |
| `harvest(0)`: a ripe pumpkin pays 140 into the encrypted purse | [`0x04229261…02a30a2d`](https://sepolia.etherscan.io/tx/0x04229261999a40dfc2e86a4a8dd10a9f4d75017ffbf76731c916c0ea02a30a2d) |
| `endDay()` night 5 | [`0x363f2845…60296c58`](https://sepolia.etherscan.io/tx/0x363f28457c4df674f949f0f59cd6f5b1d3c8971413f2a1bba15e11eb60296c58) |
| `endDay()` night 6 | [`0x44546504…3d145261`](https://sepolia.etherscan.io/tx/0x445465048d52395d1f8c1d3599de2bb14b7d1da3b7b057c590ece3fe3d145261) |
| `endDay()` night 7: the festival opens | [`0xd88f5cd3…758cb528`](https://sepolia.etherscan.io/tx/0xd88f5cd325339847f7e8abd2aa83a65bca90b3b870b4dca155cb48aa758cb528) |
| `finalize(player, cleartexts, proof)`: KMS signatures checked, season 3 recorded as 140 gold, no Golden Crop | [`0x94668c27…26cdbe97`](https://sepolia.etherscan.io/tx/0x94668c27e8d9ab05daca5c0e2efbcb51b14668fedfebd4d5534965c926cdbe97) |

Gas measured on Sepolia: `startSeason` 1.62M, `plant` 0.98M, `hideTrap` 0.64M, `raid` 2.14M, `endDay` up to 0.76M
on a thief night. The heaviest transaction (`raid`) uses about 1.7M HCU of the 20M allowed.

## The waiting

Zama computes on encrypted data asynchronously. On Sepolia an encrypted move takes about 10 to 25 seconds: encrypting
in the browser and getting the input proof, one block for the transaction, then a few seconds for the relayer to
decrypt the answer for you. The panel on the right lists every transaction live with its Etherscan link, and the game
keeps going while the village computes.

## Repository

| Path | What |
| --- | --- |
| [contracts/](contracts) | `HushfarmGame.sol`, 17 Hardhat tests on the FHEVM mock, a Sepolia end-to-end test ([details](contracts/README.md)) |
| [frontend/](frontend) | the game: Next.js 15, three.js through React Three Fiber, zustand |
| [frontend/src/game/](frontend/src/game) | the rules, the season clock, levels and upgrades |
| [frontend/src/web3/](frontend/src/web3) | `FarmChain` (Sepolia + Zama relayer), the burner wallet |
| [frontend/src/app/api/fund/](frontend/src/app/api/fund/route.ts) | the sponsor that tops up burner wallets with test ETH |

## Run it

```bash
cd contracts
npm ci
npm test                                                       # 17 tests, prints the HCU per transaction
npx hardhat test --network sepolia test/HushfarmGameSepolia.ts # one real season on Sepolia

cd ../frontend
pnpm install
pnpm dev                                                       # http://localhost:3000
```

To let the dev server top up burner wallets, put `SPONSOR_KEY=<a funded Sepolia test key>` in
`frontend/.env.local`. Without it, Play onchain needs a funded wallet, and Start Game still plays offline.

Controls: **WASD** move · **Shift** run · **click** a bed to walk there and act · **Q/E** or right-drag to rotate ·
**scroll** to zoom.

## Known limitations

Written down so nobody has to find them:

- **The neighbours are not other players.** Their beds are sealed by onchain randomness, which keeps raids fair and
  lets one person play a full season. Raiding other real players is on the roadmap.
- **Only the home field is onchain.** Beds on the extra land parcels, farmhand assignments and the Lv5 auction screen
  run in the browser for now. The contract already has the sealed auction (`openAuction`, `bid`, `closeAuction`,
  `settleAuction`, `refund`) and its tests.
- **Market prices are simulated** in the browser, not computed from an encrypted total supply.
- **The cUSDT life shop** (outfits, house paint, rides, the ring and the wedding, money sent home) runs in the browser.
  Paying with real confidential cUSDT transfers (ERC-7984) is on the roadmap.
- **The night thief** uses `block.prevrandao`, which a block proposer could influence. It only chooses which bed is
  visited, never the outcome.
- **Burner wallets** live in the browser's localStorage and hold only test ETH.
- **Trust in Zama.** Confidentiality relies on the Zama coprocessor and KMS threshold network, as with any FHEVM app.

## Credits and license

Code: [MIT](LICENSE). The contracts folder started from
[zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template) (BSD-3-Clause-Clear). 3D models,
music and sound effects keep their own licenses, listed next to each pack in
[frontend/public/models/](frontend/public/models) and [frontend/public/audio/CREDITS.txt](frontend/public/audio/CREDITS.txt).
