# Hushfarm against the Season 5 judging criteria

Each criterion from the brief, what answers it, where the code is, which test checks it, and where to see it work.
Contract links point to [`HushfarmGame.sol`](../contracts/contracts/HushfarmGame.sol) unless noted; tests are in
[`HushfarmGame.ts`](../contracts/test/HushfarmGame.ts) (FHEVM mock) and
[`HushfarmGameSepolia.ts`](../contracts/test/HushfarmGameSepolia.ts) (a full season on Sepolia).

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

## At a glance

| Criterion | Status | Fastest proof | Limit, written down |
| --- | --- | --- | --- |
| Gameplay and UX | met | [hushfarm.vercel.app](https://hushfarm.vercel.app): Solo → playing in ~28 s, no wallet; a full season verified with the KMS in ~3 min (🎉 Skip to the festival) | the life between seasons runs in the browser |
| Confidentiality design | met | [a stranger and public decryption refused on a live crop](CONFIDENTIALITY.md#try-to-peek); a raid's gas is the same for every outcome | whether a bed ever had a `hideTrap` call is public |
| Fairness | met | [a finished season verified in your browser](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2), every ✓ recomputed from the rules | the night thief's bed uses `block.prevrandao` (the outcome doesn't) |
| Functionality | met | [14 transactions of one season on Sepolia](../README.md#a-real-season-on-sepolia), from `startSeason` to a KMS-checked `finalize` | land and the sealed auction are contract-only |
| Demo quality | met | the video: 2:55 on YouTube, 2:18 on X, real Sepolia footage at a true 60 fps, the builder's own voice | waiting time is cut, never sped up |
| Code quality | met | 44 contract tests in ~4 s, 100% line coverage held by a CI gate, Slither on every push | not audited |

## Gameplay and UX: is it fun and intuitive, does encrypted state feel simple?

| What | Where | Evidence |
| --- | --- | --- |
| A 3D voxel village with a full farming loop: sow, water, trap, raid, harvest, festival | `frontend/src/components/scene/`, `frontend/src/game/store.ts` | the video; Practice mode |
| Bluffing that only works with hidden state: decoys, hidden traps, one Golden Seed | `plant`, `hideTrap`, `raid`, `endDay` | tests "allows one Golden Seed a season…", "reports a stolen crop, a scared thief or a decoy…" |
| One click to play onchain: a burner wallet topped up by a sponsor, no extension, no faucet | `frontend/src/web3/wallet.ts`, `frontend/src/app/api/fund/route.ts` | title screen → **Solo** or **Versus** |
| Encryption as game moments: "ENCRYPTING…" over the bed, padlocks on sprouts, game-language transaction panel ("Secret seed · B2 🔐 encrypting"), a "village is busy" notice instead of a stuck screen | `frontend/src/components/hud/ChainPanel.tsx`, `frontend/src/web3/chain.ts` | the video |
| Moves never wait for the chain: one ordered queue sends them while you keep playing | `FarmChain.enqueue` in `chain.ts` | — |
| The one real wait is a game moment: while a raid is resolved on ciphertext and decrypted for you, the bed reads *DIGGING… WHAT'S HIDDEN HERE?* and a panel shows each step (queued behind your earlier moves, sent, in a block where Zama resolves it, decrypting for your key alone) with a seconds counter | `raidWaiting` in `store.ts`, `Plot.tsx`, `RaidProgress` in `Hud.tsx` | the video (raid and versus scenes) |
| **🎉 Skip to the festival**: one click (two, so never by accident) sleeps through the rest of the week; each night is still its own `endDay` transaction, beds are watered and ripe crops harvested on the way, and the festival opens verified: **179 s from pressing Solo to a KMS-checked `finalize`**, measured on Sepolia on 12 December | `skipToFestival` in `store.ts`, `ToFestival` in `Hud.tsx` | Vitest "sleeps through the rest of the week in one go…" |
| Practice mode with the same rules, offline; ⚡ Fast Season (2-minute days) for a quick look | `frontend/src/game/`, rule tests in `frontend/src/game/__tests__/rules.test.ts` | 8 Vitest tests keep the browser rules equal to the contract's |
| **Versus**: raid real players, who can raid you back; a Real farmers panel, the mill farm becomes the rival's for the night, a morning report of visitors | `raidPlayer`, `visitReplay`; `RivalList` in `Hud.tsx`, `chain.ts` | tests "steals an unguarded crop: the raider learns the outcome, the owner learns what happened, nobody else", "pays the guard dog's fine to the dog's owner", "is scared off by a scarecrow and fooled by a decoy…" |
| Solo stays one click away, and resident test farms keep Versus playable alone | `contracts/scripts/residents.ts` | — |
| Your farm is saved: **Continue** after a reload, per mode and per wallet; onchain, the chain still decides the season | `frontend/src/game/save.ts` | Vitest "brings back the season, the field, the levels and the life you bought" |
| A console-style title screen (as in A Short Hike or A Hat in Time): the live village fills the screen, the logo bobs, PRESS ENTER TO UNLOCK springs a pixel padlock open (TAP TO UNLOCK on a phone), then a short text menu decrypts itself from random glyphs into words, with a growing sprout as the cursor (arrows or mouse), each step with its sound (the padlock, the decrypting, a tick per move, a confirm): Solo, Versus, Practice, Verify a season, How to play, Fast season, Credits, each explained on one line when selected; How to play is six short animated cards with the village's own characters (plant, hide a trap, raid, the morning news, harvest, the festival) on the season's flow, each showing what YOU see next to what your NEIGHBOURS see, narrated by Oma Hilde; a pixel display font (Pixelify Sans) matching the voxel world, with long text in Nunito | `StartScreen.tsx`, `globals.css` | — |
| The village board shows only real counts (sprouts in sight, your raids, your onchain moves) and never a secret: traps read "???" | `Videotron.tsx` | — |
| A fast first minute: the Zama SDK and keys load while the title is up, so **Solo → playing took ~28 s on the live site** (burner top-up 13 s, `startSeason` 14 s; measured 7 Dec in a clean browser) | `StartScreen.tsx`, `loadFhevm` in `chain.ts` | live test on https://hushfarm.vercel.app |
| Depth for replayability: 5 levels, land, a tractor, farmhands, upgrades, three camera modes | `frontend/src/game/progress.ts` | the video |

## Confidentiality design: what stays encrypted, and would the game break if it were public?

| What | Where | Evidence |
| --- | --- | --- |
| Every secret, its reader and when it opens | [CONFIDENTIALITY.md](CONFIDENTIALITY.md) | — |
| Crops, traps, the Golden Seed flag, raid outcomes, night reports, earnings: encrypted, readable by the player alone | `plant`, `hideTrap`, `raid`, `endDay`, `harvest` | "keeps the crop secret: the owner reads it, a neighbour and the deployer cannot", "keeps traps secret…", "keeps this season's earnings readable by the player alone" |
| The purse is **cGOLD, an ERC-7984 confidential token**; players can `confidentialTransfer` gold privately | [`HushfarmGold.sol`](../contracts/contracts/HushfarmGold.sol) | "is an ERC-7984 confidential token minted by the game alone", "lets players send gold to each other, and only they learn how much", "keeps the total supply encrypted" |
| The cUSDT shop pays with **Zama's own confidential USDT** (cUSDTMock from the official Sepolia registry): the faucet wraps test USDT, each purchase is a `confidentialTransfer` with an amount encrypted in the browser, and the balance shown is a user decryption | `claimCusdt`, `payCusdt` in `chain.ts`; `frontend/src/game/life.ts` | in the game: cUSDT shop → test faucet, then buy an outfit |
| No reverts on secrets: `FHE.select` and burns that move nothing | `plant`, `harvest`, `raid`, `buyParcel`, `bid` | "takes nothing when the encrypted balance is short, and a failed purchase looks like any other", "turns a bid the bidder cannot cover into zero", "moves nothing when a transfer is larger than the purse" |
| Sealed-bid land auction: only the winner is revealed | `openAuction` … `refund` | "lets the highest sealed bid win, reveals only the winner and refunds the loser" |
| Public on purpose, and why | [CONFIDENTIALITY.md § Public on purpose](CONFIDENTIALITY.md#public-on-purpose-and-why) | — |
| Two-sided hidden information in Versus: the raider never sees the rival's crop or trap, the rival never sees the raider's field; each decrypts only their side | `raidPlayer`, `_settleRivalRaid` | "steals an unguarded crop: the raider learns the outcome, the owner learns what happened, nobody else", "keeps the rival's bed secret at the raider's festival and replays the visit at the owner's" |
| Would it break if public? Yes: raids would always hit the unguarded crop, decoys would fool nobody, the Golden Seed would be stolen first. | README "A farm of secrets needs FHE" | — |
| Nothing leaks through gas: a raid costs the same whether it is caught, scared off, fooled or steals a crop | `raidPlayer`, `_settleRivalRaid` | "costs the same gas whatever the outcome, so a watcher can't read it from the receipt" |
| A stranger with a valid permit, and public decryption, are refused on a live farm's crop on Sepolia | [`scripts/peek.ts`](../contracts/scripts/peek.ts) | output in [CONFIDENTIALITY.md § Try to peek](CONFIDENTIALITY.md#try-to-peek) |

## Fairness: is randomness onchain, can players verify the outcome?

| What | Where | Evidence |
| --- | --- | --- |
| Neighbours' beds drawn by `FHE.randEuint8(4)` inside the raid (power of two: no bias) | `raid` | "seals each neighbour's bed with onchain randomness nobody can read, in range and once", "draws different sealed beds on different neighbours' farms" |
| The festival reveals the whole season, including a **replay** of every raid (with the trap that was sealed there) and every night | `_openFestival`, `raidReplay`, `nightReplay` | "replays every raid and night in public at the festival, each outcome matching the hidden traps", "keeps the neighbours' sealed beds secret until the festival" |
| `finalize` accepts only KMS-signed cleartexts, once, from anyone | `finalize` | "opens after the 7th night, reveals the season and finalizes once with KMS signatures", "rejects forged cleartexts", "refuses another player's signed season, and a season twice", "refuses to finalize a season that is still growing" |
| Versus raids are verifiable at the owner's festival: the visit replay keeps the crop and trap of that night | `visitReplay`, `_openFestival` | "keeps the rival's bed secret at the raider's festival and replays the visit at the owner's" |
| A **Verify** panel in the game: the revealed board, the replay with ✓ per result (🔒 for a rival's bed until their festival), the `finalize` transaction | `VerifyPanel` in `ChainPanel.tsx` | — |
| The replay survives a busy relayer: retried, then "Load the replay again" | `#showVerified`, `verifySeason` in `chain.ts` | — |
| Any finished season can be verified **with no wallet**: `?verify=<finalize tx>` or a title-screen button; the player is read from the transaction and the contract is read at that block through an archive node | `verifyFromLink`, `#readAt` in `chain.ts` | [the README season](https://hushfarm.vercel.app/?verify=0x4a47b60d9335f3e5967edd494e0ccb06fe90b83b85dd6abb059e70e5c2e5d1a2) opens in ~30 s in a clean browser |
| Every season played on the contract is listed at [hushfarm.vercel.app/verify](https://hushfarm.vercel.app/verify), read from its events (39 started by 32 wallets, 11 finalized, by 12 December); each opens in the Verify panel, and the title screen shows the count | `app/api/seasons/route.ts`, `app/verify/page.tsx` | — |
| The same check from a terminal, with no key, recomputing each result with the rules | [`scripts/verify-season.ts`](../contracts/scripts/verify-season.ts) | output in [FAIRNESS.md](FAIRNESS.md#check-a-season-yourself): "1/1 results reproduce" |
| How to check a season yourself | [FAIRNESS.md](FAIRNESS.md) | — |

## Functionality: does it work end to end on Sepolia, can a full round be played and verified?

| What | Where | Evidence |
| --- | --- | --- |
| Deployed and source-verified on Etherscan: `HushfarmGame` and `HushfarmGold` (cGOLD) on Sepolia, readable and callable from the explorer | `contracts/deployments/sepolia/` | [HushfarmGame](https://sepolia.etherscan.io/address/0xD63d4835D275395AeeD73dD934dcbD28F571e43A#code) · [cGOLD](https://sepolia.etherscan.io/address/0xdD607c3717f81fcbfF3318CdD9a6e886dd95169f#code) |
| A full season played on Sepolia by the project's test wallet: plant, trap, raid, 7 nights, harvest, cGOLD purse, festival, `finalize`, public raid replay | `HushfarmGameSepolia.ts` | README "A real season on Sepolia" (every transaction linked) |
| Robust against a lagging RPC and a busy relayer: reads pinned to the transaction's block, retries, fixed gas for `endDay` | `chain.ts`, `HushfarmGameSepolia.ts` | — |
| A stalled public RPC can't hold the game: it uses the first RPC that answers within 4 s (configured, publicnode, Tenderly), gives each key fetch a 40 s deadline and moves on; the sponsor does the same | `pickRpc`, `nextRpc` in `wallet.ts`; `api/fund/route.ts` | key loading ~1 s from the title preload (148 s when a stalled RPC was waited on) |
| No season stays stuck: anyone may call `finalize`, and a keeper script finalizes every festival players left open (the workflow runs it every six hours once the `HUSHFARM_PRIVATE_KEY` test-key secret is set) | [`keeper.ts`](../contracts/scripts/keeper.ts), `.github/workflows/keeper.yml` | — |
| The sponsor can't be drained: per address, per IP and global limits and a reserve, shared through Upstash when configured | `frontend/src/app/api/fund/route.ts` | 10 Vitest tests in `api/fund/__tests__/route.test.ts`, against a fake Sepolia |

## Demo quality: how well does the 3-minute video communicate the game?

| What | Where |
| --- | --- |
| A 2:55 cut ([YouTube](https://youtu.be/bz8lAUROv_U)) and a 2:18 cut (X, whole scenes left out), 1080p at a true 60 fps, filmed frame by frame from real Sepolia seasons (Solo and Versus): the problem, the one sharp mechanic, then proof it works (an encrypted plant, a hidden trap, a guard dog catching a raid, a Versus dig, the morning report, a harvest into the cGOLD purse, the festival checked with KMS signatures, the Verify link), and the farm life around it (levels, land, the tractor, the cUSDT shop) | `video/` (renders are not committed), script in [`video/VIDEO_SCRIPT.md`](../video/VIDEO_SCRIPT.md) |
| The builder's own voice; one sentence per subtitle (Netflix and BBC timing rules, checked by a script), in [`video/hushfarm-demo.srt`](../video/hushfarm-demo.srt) | — |

## Code quality: clean, well tested, documented?

| What | Where |
| --- | --- |
| 44 contract tests on the FHEVM mock, **100% statement, line and function coverage** (87% branches); HCU per transaction printed and asserted under the limits ([costs](../README.md#cost-and-speed), [tests per suite](../README.md#run-it)) | `contracts/test/HushfarmGame.ts`, `npm run coverage` |
| A Sepolia end-to-end test | `contracts/test/HushfarmGameSepolia.ts` |
| 65 frontend tests: the Practice rules and the Verify panel's checks stay identical to the contract's, a whole Practice season plays out move by move (farming, traps, raids, thieves, the bin, the festival, skipping to it, the raid panel's steps, levels, land, the auction, the cUSDT shop), the sponsor's limits hold, and saves come back intact | `frontend/src/game/__tests__/` |
| Built on Zama's current SDK, `@zama-fhe/sdk` 3.9 (the successor of the legacy relayer-sdk): ethers adapter, `web()` transport with the FHE WASM in a worker, one scoped EIP-712 permit; every encrypt and decrypt path tested end to end on Sepolia | `frontend/src/web3/chain.ts` |
| CI on every push: solhint, ESLint, Prettier, contract tests and a coverage gate (statements and functions ≥ 98%, branches ≥ 80%); Slither static analysis on every push: no high findings; the 65 medium ones are the FHE library pattern (61 unused return values of `FHE.allow` / `makePubliclyDecryptable`, and 4 "reentrancy" flags on external calls that only go to Zama's FHE executor and KMS verifier, which never call back), listed in each run's summary; frontend lint, types, tests and production build. A scheduled workflow plays one whole season on Sepolia each day once the `HUSHFARM_PRIVATE_KEY` test-key secret is set | `.github/workflows/ci.yml`, `.github/workflows/sepolia-season.yml` |
| NatSpec on the contracts, custom errors, mapped to plain messages in the game | `HushfarmGame.sol`, `chain.ts` (`#named`) |
| Honest limits | [CONFIDENTIALITY.md § Limits](CONFIDENTIALITY.md#limits-written-down), README "What isn't onchain yet, and other honest notes" |
