# Hushfarm

**Everyone sees the sprouts. Nobody knows what grows.**

Every crop, trap and raid is encrypted onchain. Only you can see your field. Your neighbours' beds are sealed by
onchain randomness, and the whole season is revealed and verified at the Harvest Festival.

A cozy voxel farming and bluffing game, built for the **Zama Developer Program, Mainnet Season 5: Confidential
Gaming**. The crops and traps on your field, every raid's outcome and every coin in your purse are FHE ciphertexts on
Sepolia.

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

[![Play](https://img.shields.io/badge/▶_play-hushfarm.vercel.app-7ccf4a)](https://hushfarm.vercel.app)
![CI](https://github.com/dominicsfrank/hushfarm/actions/workflows/ci.yml/badge.svg)
![Network](https://img.shields.io/badge/network-Sepolia-6b5bd6)
![Zama FHEVM](https://img.shields.io/badge/Zama-FHEVM-ffd208)
![Contracts](https://img.shields.io/badge/contracts-2%20verified-2ea44f)
![ERC-7984](https://img.shields.io/badge/purse-ERC--7984%20cGOLD-d9a441)
![Tests](https://img.shields.io/badge/tests-44%20contract%20·%2065%20game-2ea44f)
![Coverage](https://img.shields.io/badge/line%20coverage-100%25-2ea44f)
![License](https://img.shields.io/badge/license-MIT-blue)

| | |
| --- | --- |
| ▶ **Play** | [hushfarm.vercel.app](https://hushfarm.vercel.app): any desktop browser, no wallet, no faucet |
| 🎬 **Video** | [the 2:55 demo on YouTube](https://youtu.be/bz8lAUROv_U) · [the 2:18 cut on X](https://x.com/dominicsfrank/status/2131455491863896490): real Sepolia play, the builder's voice |
| 🧵 **X thread** | [eight posts, from the problem to a verified season](https://x.com/dominicsfrank/status/2131455491863896490) |
| ✅ **Verify a real season** | [one link, no wallet](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2): a finished Sepolia season, decrypted in your browser · [every finalized season](https://hushfarm.vercel.app/verify) |
| ⛓ **Contracts (Sepolia, verified)** | `HushfarmGame` [`0xD63d4835D275395AeeD73dD934dcbD28F571e43A`](https://sepolia.etherscan.io/address/0xD63d4835D275395AeeD73dD934dcbD28F571e43A#code) · `HushfarmGold` (cGOLD, ERC-7984) [`0xdD607c3717f81fcbfF3318CdD9a6e886dd95169f`](https://sepolia.etherscan.io/address/0xdD607c3717f81fcbfF3318CdD9a6e886dd95169f#code) |
| 📋 **For judges** | [Judges start here](#judges-start-here) · [RUBRIC](docs/RUBRIC.md) · [CONFIDENTIALITY](docs/CONFIDENTIALITY.md) · [FAIRNESS](docs/FAIRNESS.md) · [Season 5 requirements](#season-5-requirements) |

![A night raid on a sealed neighbour's bed, then the festival Gazette replaying the season with a check per result](docs/media/hushfarm.gif)

- **How to play:** on the title screen press **Enter** (or tap), then pick **Solo** (raid neighbours sealed by onchain randomness) or **Versus**
  (raid real players, who can raid you). Both play onchain: a wallet is made in your browser and topped up with test
  ETH, so you need no extension and no faucet. **Practice** plays the same rules offline, without transactions. Your farm is
  saved in the browser, so **Continue** picks up where you left off. **Fast season** squeezes a day into two
  minutes, and **🎉 Skip to the festival** sleeps through the rest of the week in one click (every night is still its
  own transaction), so a whole season and its verified festival fit in about three minutes
  ([the judge's path](#judge-a-full-season-in-about-three-minutes)).
- **For judges:** [docs/RUBRIC.md](docs/RUBRIC.md) maps every criterion to code, tests and transactions;
  [docs/CONFIDENTIALITY.md](docs/CONFIDENTIALITY.md) lists every secret and shows a stranger being refused;
  [docs/FAIRNESS.md](docs/FAIRNESS.md) shows how to verify a season yourself;
  [Season 5 requirements](#season-5-requirements) maps each item of the brief to where it is met.

## Judges start here

| You have | Do this | You will see |
| --- | --- | --- |
| **1 minute** | Open [a finished season's Verify link](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2), pick any season on [hushfarm.vercel.app/verify](https://hushfarm.vercel.app/verify) (every season finalized on Sepolia, read from the contract's events), or **Verify a season** on the title screen | A real Sepolia season, read as it stood at `finalize` and publicly decrypted **in your browser**: the field that was secret all season, each raid next to the trap that decided it with a ✓ recomputed from the rules, the `finalize` transaction. No wallet, no ETH; about 30 seconds to load. |
| **3 minutes** | Title screen: **Enter** → **Solo**, then the [four steps below](#judge-a-full-season-in-about-three-minutes) | Your own season: secret seeds, a hidden trap, a raid on a bed sealed by `FHE.randEuint8`, seven nights, and your festival verified with the Zama KMS signatures. |
| **5 more minutes** | Title screen → **Versus** | A raid on another player's bed (or a labelled resident farm): you learn your outcome, they get a report, neither sees the other's field. |
| **A terminal** | `cd contracts && npm ci && npm test` (44 tests, ~4 s) · `FINALIZE_TX=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2 npx hardhat run scripts/verify-season.ts --network sepolia` | Every rule on the FHEVM mock, with HCU per transaction; then the same season re-checked from the chain alone, with no key ([output](docs/FAIRNESS.md#check-a-season-yourself)). |

## Judge a full season in about three minutes

One complete round onchain, from a fresh browser to a season verified with the Zama KMS signatures: **179 seconds**
from pressing Solo, measured on 12 December on Sepolia. Every step shows up in the **Onchain** panel on the right, in
the game's words, with its Etherscan link. **The game never waits for the chain:** planting, watering and traps show
at once while their transactions land in the background. Only a raid's outcome takes a moment (about 15 seconds on
Sepolia, longer while earlier moves are still landing), because it is computed on ciphertext and then decrypted for
you alone: a panel shows each step (queued, sent, in a block, decrypting for you) with a seconds counter.

1. **Title screen:** press **Enter**, then pick **Solo**. A burner wallet is created and topped up (20 to 30
   seconds; a checklist shows each step, and the Zama keys load while you read the title).
2. **Day 1, on your field:** with **Farm Work**, click an empty bed twice: the first click plants a secret seed
   (`plant`, encrypted in your browser), the second waters it. Pick **Hide a Trap** and click the same bed
   (`hideTrap`). The sprout is public; what grows and what guards it are not.
3. **Night (press ⏩ to reach 20:00):** open a neighbour from the **Neighbours** list, pick **Night Raid** and dig one
   bed (`raid`). That bed is sealed by `FHE.randEuint8` at this moment; only you decrypt the outcome.
4. **🎉 Skip to the festival** (click it twice): the other nights pass one by one, each its own `endDay` transaction
   (a thief may visit, and your hidden trap decides on ciphertext). Your beds are watered every morning and the
   carrot is harvested into your encrypted **cGOLD** purse when it ripens (`harvest`). After the 7th night the season
   is publicly decrypted, `finalize` checks the KMS signatures, and the **Verify** panel opens: the revealed board,
   and every raid and night replayed with ✓ against the trap that decided it.

To play a season day by day instead, press **🛏 Sleep** at your front door each evening (**Fast season** on the title
screen makes a day two minutes).

Optional: **Versus** (step 1) raids a real farmer's beds instead (three labelled resident farms are always growing);
the **Shop** pays in Zama's confidential cUSDT (+200 from the test faucet, then buy an outfit). If the testnet relayer
is slow, the game says so and keeps playing; **Practice offline** runs the same rules without transactions.

## A farm of secrets needs FHE

A farming game with thieves only works if your field is a secret. On a transparent chain anyone can read your beds
and your traps: every raid would hit the unguarded pumpkin, nobody would ever dig up a decoy, and the one Golden Seed
you hid would be the first thing stolen. The bluff is dead before the first night.

![What you see on your bed, a ripe pumpkin under its padlock, next to what a neighbour sees on the same kind of bed: just a sprout](docs/media/you-see-they-see.jpg)

Hushfarm keeps the field encrypted. Your neighbours see **that** you planted, never **what**. A thief sees **which**
bed they dug up, never what was guarding it until it is too late. The sharpest consequence: **a guard dog, a
scarecrow, a decoy and an empty bed all look exactly the same onchain**, so every night is a real gamble for both
sides (once a bed has had a `hideTrap` call, see [Public on purpose](#public-on-purpose-and-why)).

| | Public chain | Commit-reveal | Hushfarm (FHE) |
| --- | --- | --- | --- |
| What grows in your beds | anyone reads it | hidden, but you must come back to reveal it | **encrypted**, only you can decrypt it |
| Your traps | public: thieves skip guarded beds | hidden, but the raid can't be resolved until you reveal | **encrypted**, and the raid is resolved on ciphertext the moment it happens |
| A raid's outcome | public | needs both players online to reveal | **encrypted**, the raider and the owner each decrypt only their side |
| The neighbours' beds | fixed in storage, readable | someone has to commit them, and knows them | drawn by **`FHE.randEuint8`**, nobody knows them, not even the deployer |
| The Golden Seed limit | a second try is visible | a cheater is caught only at reveal | enforced with **`FHE.select`**, a second try silently becomes a carrot |
| Your purse | public balance | public balance | **cGOLD (ERC-7984)**, an encrypted balance |
| Checking the season | trivial, and so is cheating | only if everyone reveals | **public replay at the festival**, signed by the Zama KMS |

And it works today: both contracts are live on Sepolia and a full season has been played onchain from the first seed
to a festival verified with Zama KMS signatures and replayed in public ([transactions below](#a-real-season-on-sepolia)).
By 12 December, **39 seasons had been started by 32 wallets, with 22 raids, and 11 seasons finalized**, each one
checkable at [hushfarm.vercel.app/verify](https://hushfarm.vercel.app/verify) (the page reads the contract's events,
so the count stays current; many of these wallets are our own test runs).

## A season in 60 seconds

1. **Day: sow in secret.** Plant a carrot, a pumpkin or your single **Golden Seed**. The crop is encrypted in your
   browser. A second Golden Seed silently becomes a carrot, on ciphertext, so nobody learns you tried.
2. **Dusk: hide a trap.** A scarecrow, a guard dog or a decoy. Or nothing at all: from outside, nobody can tell.
3. **Night: raid a neighbour.** Walk to a neighbour's farm and dig up one bed. Their beds are sealed by
   `FHE.randEuint8` the moment they are first raided, so not even the deployer knew what was there. You alone learn
   the outcome: a stolen crop, a decoy, a scarecrow, or a guard dog and a 60 gold fine.
4. **Morning: the thief's visit.** A thief may have come to one of your beds (the bed is public, like boot prints in
   the mud). Your hidden trap decided, on ciphertext, whether they were scared off, fooled or got away with the crop.
5. **Harvest.** Ripeness is checked on ciphertext (3 / 4 / 5 nights), so the timing of your harvest says nothing about
   what grew. The value is minted into your purse: **cGOLD**, an ERC-7984 confidential token that you can also send to
   other players with `confidentialTransfer`.
6. **Day 7: the Harvest Festival.** Your earnings, the Golden Crop, every bed and trap, and a **replay** of every raid
   (with the trap that was sealed on the neighbour's bed) and every night become publicly decryptable. `finalize`
   accepts only cleartexts signed by the Zama KMS, and anyone may call it. The game's **Verify** panel shows the
   revealed board and checks each result against the trap that decided it.

**Versus.** In Versus, the night raid can target a **real player**. A *Real farmers* panel lists everyone growing a
season; pick one and the mill farm becomes theirs for the night: its sign carries their name and its beds show the
sprouts they really planted. You dig one bed like any raid (`raidPlayer`): their crop and trap are their own
ciphertexts, so neither of you learns the other's secrets. You decrypt your outcome; they get a report the next
morning ("Basil dug up your B2: your scarecrow sent them running"); a guard dog's 60 gold fine is paid to the dog's
owner, and a crop with no trap moves from their field to your purse. Three resident test farms, labelled as such,
are always growing, so a judge playing alone can try Versus too.

## What runs onchain, and what runs in the browser

| Feature | Where | Notes |
| --- | --- | --- |
| The season: plant, hide a trap, raid (Solo and Versus), nights, harvest, festival, `finalize` | **onchain**, `HushfarmGame` | every secret is a ciphertext; the tables below list them |
| Your purse | **onchain**, cGOLD (ERC-7984) | minted and burned by the game only; players can `confidentialTransfer` gold |
| The shop's payments, its test faucet and the festival prize | **onchain**, Zama's own [cUSDTMock](https://docs.zama.org/protocol/protocol-apps/addresses/testnet/sepolia) | each purchase is a `confidentialTransfer` whose amount nobody else can read |
| What the shop sells (outfits, house paint, a bike or a scooter, a ring, a wedding), 5 levels, the tractor, farmhands, barn and kitchen upgrades, three camera modes | browser | the life between seasons; saved per wallet |
| Extra land parcels' beds and the Lv5 auction screen | browser | the contract already has `buyParcel` and a sealed-bid auction, with tests, not wired into the game yet |
| Market prices | browser | simulated |
| **Practice offline** | browser | the same rules, kept equal to the contract's by 8 tests |

## What stays secret, and from whom

| Secret | Type | Who can read it during the season |
| --- | --- | --- |
| The crop on each of your beds | `euint8` (0 empty, 1 carrot, 2 pumpkin, 3 golden) | you |
| The trap on each bed | `euint8` (0 none, 1 scarecrow, 2 guard dog, 3 decoy) | you |
| Whether you already used your Golden Seed | `ebool` | nobody |
| The neighbours' beds you raid | `FHE.randEuint8(4)` × 2, drawn when first raided | nobody, not even the deployer |
| A real rival's crop and trap (Versus) | their own `euint8`s | only them, never the raider |
| What a rival's raid did to your bed (Versus) | `euint8` outcome | you and the raider |
| A raid's outcome, a night's report, a harvest's value, your earnings | computed on ciphertext | you |
| Your purse and every gold transfer | cGOLD balance (ERC-7984, `euint64`) | you (and the receiver, for a transfer) |
| Your cUSDT and every shop payment | Zama's own cUSDT on Sepolia (ERC-7984, `euint64`) | you (and the shop, for a payment) |
| Whether a land purchase went through (contract only, not in the game yet) | `ebool` | you |
| Sealed auction bids and the leader (contract only, not in the game yet) | `euint64`, `eaddress` | nobody, until only the winner is revealed |

The contracts have no owner, no admin function and no decryption right for the deployer; only the game can mint and
burn cGOLD. The full list, with what opens at the festival and a threat model, is in
[docs/CONFIDENTIALITY.md](docs/CONFIDENTIALITY.md).

## Public on purpose (and why)

| What anyone can see | Why it is public |
| --- | --- |
| **That** a bed was planted and on which day | A sprout is visible in any village. It gives the thief a target without telling them what it is. |
| **Which** bed you harvest | The value is computed on ciphertext and an unripe or robbed bed pays 0, so the timing reveals nothing. |
| **Which** neighbour and bed you raid | The outcome stays encrypted. A watcher learns you went out at night, not what you found. |
| **Which** of your beds a thief visited | Like boot prints in the mud. Whether your trap fired stays encrypted. |
| **That** you called `hideTrap` on a bed | A transaction is public. Lifting a trap sends the same encrypted call, so after it a guard dog, a scarecrow, a decoy and no trap look alike; a bed that never had the call has no trap. |
| The gas of a raid | The same whatever the outcome (tested), so a receipt says nothing about what was dug up. |
| **That** you paid for a parcel or a bid | A cGOLD burn your purse can't cover moves nothing instead of reverting, so success and failure look the same. |
| Your season, **after** the festival | So anyone can check it. That is the point of the reveal. Your purse stays private. |

## How it works

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as HushfarmGame (Sepolia)
    participant G as cGOLD (ERC-7984)
    participant Z as Zama coprocessor
    participant R as Zama relayer + KMS

    B->>B: encrypt the crop (Zama SDK sdk.encrypt, input proof)
    B->>C: plant(bed, encCrop, proof)
    C->>Z: FHE.select / FHE.eq on ciphertext (golden-seed rule)
    B->>C: raid(neighbour, bed)
    C->>Z: FHE.randEuint8 seals the bed, the raid is resolved on ciphertext
    C->>G: mint the loot / burn the fine, encrypted
    B->>R: sdk.decryption.decryptValues (EIP-712 permit): only you read the outcome
    B->>C: endDay() x 7
    C->>C: makePubliclyDecryptable(season + replay)
    B->>R: sdk.decryption.decryptPublicValues
    R-->>B: cleartexts + KMS signatures
    B->>C: finalize(player, cleartexts, proof)
    C->>C: FHE.checkSignatures, then the season counts, once
```

## Why the result can be trusted

- **Fair draws.** The neighbours' beds come from `FHE.randEuint8(4)`. The bound is a power of two, so there is no
  modulo bias, and nobody holds a key to read them.
- **No early peeking.** The ACL gives each answer to its player alone. The tests check that a neighbour and the
  deployer cannot decrypt your crop, and that the sealed beds stay secret to everyone until the festival.
- **No reverts on secrets.** Rules that depend on encrypted values (the Golden Seed limit, ripeness, the fine, land,
  bids) use `FHE.select` or a cGOLD burn that moves nothing, so a transaction never fails because of a secret.
- **Verifiable outcome.** `finalize` only accepts cleartexts signed by the KMS (`FHE.checkSignatures`), runs once per
  season (phase guard) and can be called by anyone; a [keeper](contracts/scripts/keeper.ts) script finalizes any
  festival left open. The public **replay** lets anyone recheck every raid and night against the trap that decided it
  ([docs/FAIRNESS.md](docs/FAIRNESS.md)).
- **Nothing leaks through gas.** A raid costs the same gas whether it is caught by a dog, scared off, fooled or
  steals a pumpkin (test "costs the same gas whatever the outcome…").
- **The night thief** is drawn from `block.prevrandao`. It only picks which bed is visited, which is public anyway;
  what happens there is decided by your encrypted trap.

## A real season on Sepolia

Played by [`test/HushfarmGameSepolia.ts`](contracts/test/HushfarmGameSepolia.ts) against the deployed contracts from
the project's own test wallet (the deployer, which has no special rights: no owner, no admin): real input proofs, user decryption through the relayer (the crop, both raids, the harvest, the cGOLD
purse), a versus raid on a resident farm, public decryption by the KMS, `finalize` checking its signatures, and the
public replay of the neighbour raid. The whole season, 14 transactions, takes under five minutes.

| Step | Transaction | Gas |
| --- | --- | --- |
| `startSeason()`: 300 cGOLD minted into a fresh purse | [`0x083d6270…b41a9680`](https://sepolia.etherscan.io/tx/0x083d627063823d1569c906995982f856cba16c6156c72415cb0cdab6b41a9680) | 2.35M |
| `plant(0, encPumpkin)` | [`0x4533126f…51f01dee`](https://sepolia.etherscan.io/tx/0x4533126f186ae7865b1abdc6ec07d80fc67180e9b50f963a71dfcf7a51f01dee) | 0.98M |
| `hideTrap(0, encGuardDog)` | [`0x1a0b0ade…44e8f580`](https://sepolia.etherscan.io/tx/0x1a0b0adec35597f006a908553095a3fbbbb2aca99eca5ef669d8bc6544e8f580) | 0.64M |
| `raid(hilde, 5)`: caught by a sealed guard dog, 60 cGOLD burned (decrypted by the raider only) | [`0x6e3b5606…751b859c`](https://sepolia.etherscan.io/tx/0x6e3b56069d0c7d91a33d1ed63a61e11783417ba54e183c28da446eeb751b859c) | 3.89M |
| `endDay()` night 1 | [`0x0fc38753…c4a5511f`](https://sepolia.etherscan.io/tx/0x0fc38753c1681466438e387770c3c2f6db9869d8302914d12d4d0560c4a5511f) | 0.76M |
| `raidPlayer(0x491B…, 0)`: **versus**, a real farmer's unguarded pumpkin stolen, 140 cGOLD minted | [`0x293791df…97f31d87`](https://sepolia.etherscan.io/tx/0x293791dfde0cfe362c394c937fab41f08a456f3b20b37bfe9abbaef797f31d87) | 5.10M |
| `endDay()` night 2 | [`0x6ac016dc…40fef884`](https://sepolia.etherscan.io/tx/0x6ac016dc2d1543a51986e63950ac840b4db255e5d60f35c6fe20d08c40fef884) | 0.47M |
| `endDay()` night 3 | [`0x3d925a92…6f2b3ac4`](https://sepolia.etherscan.io/tx/0x3d925a926b1d23819488f030e7b537b928e0970eefce09c9b91ade7c6f2b3ac4) | 0.47M |
| `endDay()` night 4 | [`0xfcbb8e1c…a5925469`](https://sepolia.etherscan.io/tx/0xfcbb8e1ce1d475ca501b37c8336cfb9f6b5a98664975e3aa64d3e4f3a5925469) | 0.47M |
| `harvest(0)`: a ripe pumpkin, 140 cGOLD minted; the purse decrypts to 520 | [`0xe171a153…69f99c7f`](https://sepolia.etherscan.io/tx/0xe171a15337d647a8ec472ab722130a6061751fb8ef16dbf777e2ea8e69f99c7f) | 1.92M |
| `endDay()` night 5 | [`0xb25a186a…4278983a`](https://sepolia.etherscan.io/tx/0xb25a186a407890829319cb328c8aa37164e242da52f1ccb5deefaee54278983a) | 0.47M |
| `endDay()` night 6 | [`0x65a1664b…cf5820ee`](https://sepolia.etherscan.io/tx/0x65a1664bb1dc59f225d765ee368f0ab769dc776cc18de359575a76cecf5820ee) | 0.47M |
| `endDay()` night 7: the festival opens, with the public replay | [`0x0ecaf3c7…a6b7370f`](https://sepolia.etherscan.io/tx/0x0ecaf3c72563d79b9bc4298b8df0ce31561826bc61aa5456ad1cabbda6b7370f) | 2.36M |
| `finalize(player, cleartexts, proof)`: KMS signatures checked, season 1 recorded as 280 gold | [`0x4a47b60d…c2e5d1a2`](https://sepolia.etherscan.io/tx/0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2) | 0.48M |

After the festival the raided neighbour bed is public: it held a **guard dog**, and the outcome was **caught**,
exactly as the rules say. The rival farmer's bed stays theirs until their own festival. Anyone can check it: in the
browser with the [Verify link](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2),
or from a terminal with [`scripts/verify-season.ts`](contracts/scripts/verify-season.ts), which reads the contract at
the `finalize` block, decrypts the replay and recomputes each result (see [docs/FAIRNESS.md](docs/FAIRNESS.md)).

## Cost and speed

| Move | HCU (FHEVM mock, worst seen) | Gas on Sepolia (the season above) | What the player waits |
| --- | --- | --- | --- |
| `startSeason` | 0.22M | 2.35M (the first one opens the cGOLD purse) | about 15 s, once |
| `plant` | 0.35M | 0.98M | nothing: it lands in the background |
| `hideTrap` | 0.11M | 0.64M | nothing |
| `raid` (Solo) | 2.40M | 3.89M | about 15 s for the outcome; a panel shows each step with a timer |
| `raidPlayer` (Versus) | 3.10M | 5.10M | about 15 s |
| `endDay` | 0.57M | 0.47–0.76M (2.36M on the 7th night, which opens the festival) | nothing |
| `harvest` | 1.49M | 1.92M | nothing |
| `finalize` | 0 | 0.48M | the Verify panel, about 30 s |

HCU is not gas: it counts the FHE work the Zama coprocessor does for a transaction, capped at 20M per transaction and
5M in depth. The heaviest move uses 3.1M. The tests print these numbers and fail if a move goes over a limit.

## The hard parts

| Problem | How Hushfarm solves it |
| --- | --- |
| Solo raids need neighbours whose beds nobody knows, not even the deployer | Each neighbour bed is drawn by `FHE.randEuint8(4)` the first time it is raided, encrypted from birth |
| A rule on a secret must never revert, or the revert leaks the secret | `FHE.select` everywhere, and cGOLD burns that move 0 when the purse is short (the Golden Seed limit, ripeness, fines, land, bids) |
| Versus has two players' secrets in one move | The raid runs on the rival's own ciphertexts; the ACL gives the raider the outcome and the rival the report, and `visitReplay` keeps that night's crop and trap for the rival's festival |
| "Trust me" is not a result | The festival makes the season and a replay publicly decryptable; `finalize` accepts only KMS-signed cleartexts (`FHE.checkSignatures`), once, from anyone |
| FHE is asynchronous; a game must not freeze | One ordered queue sends moves while you play; the only wait (a raid's outcome) is a game moment |
| A wallet extension and a faucet lose most players | A burner wallet in the browser, topped up by a sponsor with per-address, per-IP and global limits and a reserve, each covered by a test |
| A public RPC can stall for minutes | Probe several RPCs and keep the first that answers in 4 s: Solo → playing went from 148 s to ~28 s |
| Public RPCs prune history, so old seasons become unreadable | Past seasons are read at their `finalize` block through an archive node |

## The waiting

Zama computes on encrypted data asynchronously. On Sepolia an encrypted move takes about 10 to 25 seconds: encrypting
in the browser and getting the input proof, one block for the transaction, then a few seconds for the relayer to
decrypt the answer for you. Moves go through one queue, so the game never waits: the panel on the right lists every
transaction live, in the game's words ("Secret seed · B2 🔐 encrypting") with its Etherscan link, and says so when the
testnet relayer is busy. The one wait you feel, a raid's outcome, gets its own panel: queued behind your earlier moves,
sent, in a block where Zama resolves it on ciphertext, then decrypting for your key alone, with a seconds counter.

## Built with

| Layer | What |
| --- | --- |
| Contracts | Solidity 0.8.27 with Zama's [`@fhevm/solidity`](https://github.com/zama-ai/fhevm) 0.11 (`FHE` library: `euint8`, `euint64`, `ebool`, `eaddress`, `FHE.select`, `FHE.randEuint8`, ACL, `FHE.checkSignatures`) and [OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts) 0.5 for the ERC-7984 purse |
| Browser | Zama's SDK [`@zama-fhe/sdk`](https://github.com/zama-ai/sdk) 3.9 with the ethers adapter and the `web()` transport: `sdk.encrypt` for every secret move, `sdk.decryption.decryptValues` (one EIP-712 permit, signed by the burner) for what only you may read, `sdk.decryption.decryptPublicValues` for the festival and the Verify panel. The FHE WASM runs in a worker, multi-threaded under cross-origin isolation |
| Tests and scripts | Hardhat with Zama's [`@fhevm/hardhat-plugin`](https://github.com/zama-ai/fhevm-hardhat-template) (the FHEVM mock for the tests, the real relayer for the Sepolia test and scripts) |
| Game | Next.js 15, three.js through React Three Fiber, zustand; ethers 6 for the contracts |

## Repository

| Path | What |
| --- | --- |
| [contracts/](contracts) | `HushfarmGame.sol` and `HushfarmGold.sol` (cGOLD), 44 tests on the FHEVM mock, a Sepolia end-to-end test, the keeper, the resident farms and two read-only checks, `verify-season.ts` and `peek.ts` ([details](contracts/README.md)) |
| [frontend/](frontend) | the game: Next.js 15, three.js through React Three Fiber, zustand |
| [frontend/src/game/](frontend/src/game) | the rules, the season clock, levels and upgrades, with tests that keep them equal to the contract's |
| [frontend/src/web3/](frontend/src/web3) | `FarmChain`: the contracts on Sepolia through ethers, and every encryption and decryption through Zama's SDK (`@zama-fhe/sdk`); the burner wallet |
| [frontend/src/app/api/fund/](frontend/src/app/api/fund/route.ts) | the sponsor that tops up burner wallets with test ETH, with per-address, per-IP and global limits |
| [frontend/src/app/verify/](frontend/src/app/verify/page.tsx), [api/seasons/](frontend/src/app/api/seasons/route.ts) | the `/verify` page: every season finalized on the contract, read from its events through an archive node |
| [docs/](docs) | [RUBRIC](docs/RUBRIC.md) · [CONFIDENTIALITY](docs/CONFIDENTIALITY.md) · [FAIRNESS](docs/FAIRNESS.md) |
| [.github/workflows/](.github/workflows) | CI (lint, tests, a coverage gate, Slither, build), the keeper and a daily Sepolia season (both scheduled once a test-key secret is set) |

## Run it

```bash
cd contracts
npm ci
npm test                                                       # 44 tests, prints the HCU per transaction
npm run coverage                                               # 100% lines and functions
npx hardhat test --network sepolia test/HushfarmGameSepolia.ts # one real season on Sepolia

cd ../frontend
pnpm install
pnpm test                                                      # the browser rules match the contract
pnpm dev                                                       # http://localhost:3000
```

To let the dev server top up burner wallets, copy [`frontend/.env.example`](frontend/.env.example) to
`frontend/.env.local` and set `SPONSOR_KEY=<a funded Sepolia test key>` (on Vercel, also `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` to share the limits). Without it, onchain play needs a funded wallet, and Practice
still works.

| Tests | Count | What they prove |
| --- | --- | --- |
| season | 5 | 300 private cGOLD to start, earnings only you can read, one season at a time, no move before it starts |
| cGOLD, the ERC-7984 purse | 4 | minted by the game only, private transfers, an encrypted total supply, a transfer larger than the purse moves 0 |
| planting | 6 | crops and traps readable by their owner only; one Golden Seed a season; invalid values become safe ones |
| harvest | 3 | ripeness checked on ciphertext; an unripe bed pays 0 |
| raids | 5 | sealed beds drawn by onchain randomness, in range, once; only the raider learns the outcome |
| versus | 7 | two-sided secrets, the dog's fine to its owner, the visit replayed at the owner's festival, the same gas for every outcome |
| night thieves | 1 | each report matches the hidden trap |
| festival | 7 | KMS-signed `finalize`, once; forged cleartexts and another player's signed season rejected; the replay matches the traps; sealed beds secret until then |
| land and sealed auction | 6 | a failed purchase looks like a successful one; only the winning bid is revealed |
| Sepolia end to end | 1 | the season above, on the real network |
| frontend (Vitest) | 65 | Practice rules equal to the contract's (8); a Practice season move by move: plant, water, grow, harvest, the Golden Seed, the store, traps, every raid outcome, a thief at night, the shipping bin, the festival and the new season (17); skipping to the festival in one go, with the field tended on the way (2); the raid panel follows tonight's dig step by step, never last night's (3); levels, goals and co-op contracts, land, Market Day, the sealed auction, the Fast season clock (11); the cUSDT faucet, shop, wedding and money sent home (5); the Verify panel's checks equal the contract's rules for every crop and trap, a theft leaving the sealed bed empty and a trap changed after its night included (7); the sponsor can't be drained: per address, per IP, per hour, a reserve, a stalled RPC, shared counters (10); saves come back intact (2) |

Controls: **WASD** move · **Shift** run · **click** a bed to walk there and act · **V** or the buttons switch camera ·
**Q/E** or right-drag to rotate · **scroll** to zoom.

## What isn't onchain yet, and other honest notes

- **Versus needs other farmers growing a season.** Three resident test farms (clearly labelled) keep it playable alone;
  they don't move on their own, so their beds only change when someone raids them or the resident script refreshes them.
  They are ours (their keys come from a signature only the deployer can make), so we can read their beds: a raid on
  one shows Versus working, not a contest of secrets.
- **Only the home field is onchain.** Beds on the extra land parcels, farmhand assignments and the Lv5 auction screen
  run in the browser for now. The contract already has land purchases and the sealed auction, with tests.
- **Market prices are simulated** in the browser, not computed from an encrypted total supply.
- **The cUSDT shop's goods** (outfits, house paint, rides, the ring and the wedding) live in the browser. The payments
  are real: onchain, each one is a `confidentialTransfer` of Zama's test cUSDT, and the faucet and the festival prize
  mint Zama's test USDT and wrap it, so a prize is not escrowed from a pool.
- **Whether a bed ever had a `hideTrap` call is public.** After the first call, set or lifted, every trap looks the
  same; a bed never touched has none. Sealing an encrypted "no trap" at planting would close this, in the next
  deployment.
- **The night thief** uses `block.prevrandao`, which a block proposer could influence. It only chooses which bed is
  visited, never the outcome.
- **Burner wallets** live in the browser's localStorage and hold only test ETH.
- **Trust in Zama.** Confidentiality relies on the Zama coprocessor and KMS threshold network, as with any FHEVM app.

## Season 5 requirements

| The brief asks for | Where Hushfarm meets it |
| --- | --- |
| A game built on the Zama Protocol, deployed on Sepolia | `HushfarmGame` and cGOLD, both [source-verified on Etherscan](#hushfarm); [14 transactions of one season](#a-real-season-on-sepolia) |
| A game that could not exist on a transparent chain | [A farm of secrets needs FHE](#a-farm-of-secrets-needs-fhe): public traps would end the bluff before the first night |
| Only the right players can decrypt the values relevant to them | [What stays secret, and from whom](#what-stays-secret-and-from-whom); a stranger and public decryption refused on Sepolia in [CONFIDENTIALITY.md](docs/CONFIDENTIALITY.md#try-to-peek) |
| Onchain randomness that players can verify | `FHE.randEuint8` seals the neighbours' beds; [the Verify link](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2), [every finalized season](https://hushfarm.vercel.app/verify) and [FAIRNESS.md](docs/FAIRNESS.md) |
| A full round played and verified end to end | [Judge a full season in about three minutes](#judge-a-full-season-in-about-three-minutes); `finalize` checks the Zama KMS signatures |
| ERC-7984 confidential tokens, where applicable | the cGOLD purse (`confidentialTransfer` between players) and the shop paid in Zama's own cUSDT |
| A polished frontend that makes confidentiality feel effortless | no wallet and no faucet, a game that never waits for the chain, encryption shown as game moments ([RUBRIC](docs/RUBRIC.md#gameplay-and-ux-is-it-fun-and-intuitive-does-encrypted-state-feel-simple)) |
| Features for gameplay, accessibility and replayability | Versus, Practice offline, Fast season, Skip to the festival, How to play cards, 5 levels, land, a tractor, farmhands, the cUSDT shop, three camera modes |
| A demo website | [hushfarm.vercel.app](https://hushfarm.vercel.app) |
| A video of at most 3 minutes, a real person's voice | [YouTube, 2:55](https://youtu.be/bz8lAUROv_U) · [X, 2:18](https://x.com/dominicsfrank/status/2131455491863896490) |
| The disclaimer in the app and the README | the title screen and the onchain panel; the top of this README |
| No "Zama" in the project name | Hushfarm |

## Credits and license

Our code is [MIT](LICENSE), as the SPDX headers of both contracts say. The contracts folder started from
[zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template), whose BSD-3-Clause-Clear notice is
kept in [contracts/LICENSE](contracts/LICENSE), and uses
[OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts) (MIT) for
ERC-7984. 3D models, music, sound effects and fonts (Pixelify Sans and Nunito, OFL) keep their own licenses, listed next to each pack in
[frontend/public/models/](frontend/public/models), [frontend/public/audio/CREDITS.txt](frontend/public/audio/CREDITS.txt)
and [frontend/src/app/fonts/OFL.txt](frontend/src/app/fonts/OFL.txt).
