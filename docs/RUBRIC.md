# Hushfarm against the Season 5 judging criteria

Each criterion from the brief, what answers it, where the code is, which test checks it, and where to see it work.
Contract links point to [`HushfarmGame.sol`](../contracts/contracts/HushfarmGame.sol) unless noted; tests are in
[`HushfarmGame.ts`](../contracts/test/HushfarmGame.ts) (FHEVM mock) and
[`HushfarmGameSepolia.ts`](../contracts/test/HushfarmGameSepolia.ts) (a full season on Sepolia).

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

## Gameplay and UX: is it fun and intuitive, does encrypted state feel simple?

| What | Where | Evidence |
| --- | --- | --- |
| A 3D voxel village with a full farming loop: sow, water, trap, raid, harvest, festival | `frontend/src/components/scene/`, `frontend/src/game/store.ts` | the video; Practice mode |
| Bluffing that only works with hidden state: decoys, hidden traps, one Golden Seed | `plant`, `hideTrap`, `raid`, `endDay` | tests "allows one Golden Seed a season…", "reports a stolen crop, a scared thief or a decoy…" |
| One click to play onchain: a burner wallet topped up by a sponsor, no extension, no faucet | `frontend/src/web3/wallet.ts`, `frontend/src/app/api/fund/route.ts` | title screen → **Play onchain** |
| Encryption as game moments: "ENCRYPTING…" over the bed, padlocks on sprouts, game-language transaction panel ("Secret seed · B2 🔐 encrypting"), a "village is busy" notice instead of a stuck screen | `frontend/src/components/hud/ChainPanel.tsx`, `frontend/src/web3/chain.ts` | the video |
| Moves never wait for the chain: one ordered queue sends them while you keep playing | `FarmChain.enqueue` in `chain.ts` | — |
| The one real wait is a game moment: while a raid is resolved on ciphertext and decrypted for you, the bed reads *DIGGING… WHAT'S HIDDEN HERE?* | `raidWaiting` in `store.ts`, `Plot.tsx` | the video (raid and versus scenes) |
| Practice mode with the same rules, offline; ⚡ Fast Season (2-minute days) for a quick look | `frontend/src/game/`, rule tests in `frontend/src/game/__tests__/rules.test.ts` | 8 Vitest tests keep the browser rules equal to the contract's |
| **Versus**: raid real players, who can raid you back; a Real farmers panel, the mill farm becomes the rival's for the night, a morning report of visitors | `raidPlayer`, `visitReplay`; `RivalList` in `Hud.tsx`, `chain.ts` | tests "steals an unguarded crop: the raider learns the outcome, the owner learns what happened, nobody else", "pays the guard dog's fine to the dog's owner", "is scared off by a scarecrow and fooled by a decoy…" |
| Solo stays one click away, and resident test farms keep Versus playable alone | `contracts/scripts/residents.ts` | — |
| Your farm is saved: **Continue** after a reload, per mode and per wallet; onchain, the chain still decides the season | `frontend/src/game/save.ts` | Vitest "brings back the season, the field, the levels and the life you bought" |
| Play onchain is the main button; a step checklist while it connects | `StartScreen.tsx`, `ChainPanel.tsx` | — |
| A fast first minute: the Zama SDK and keys load while the title is up, so **Play onchain → playing took ~28 s on the live site** (burner top-up 13 s, `startSeason` 14 s; measured 7 Dec in a clean browser) | `StartScreen.tsx`, `loadFhevm` in `chain.ts` | live test on https://hushfarm.vercel.app |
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
| Would it break if public? Yes: raids would always hit the unguarded crop, decoys would fool nobody, the Golden Seed would be stolen first. | README "Why this game cannot exist on a public chain" | — |

## Fairness: is randomness onchain, can players verify the outcome?

| What | Where | Evidence |
| --- | --- | --- |
| Neighbours' beds drawn by `FHE.randEuint8(4)` inside the raid (power of two: no bias) | `raid` | "seals each neighbour's bed with onchain randomness nobody can read, in range and once", "draws different sealed beds on different neighbours' farms" |
| The festival reveals the whole season, including a **replay** of every raid (with the trap that was sealed there) and every night | `_openFestival`, `raidReplay`, `nightReplay` | "replays every raid and night in public at the festival, each outcome matching the hidden traps", "keeps the neighbours' sealed beds secret until the festival" |
| `finalize` accepts only KMS-signed cleartexts, once, from anyone | `finalize` | "opens after the 7th night, reveals the season and finalizes once with KMS signatures", "rejects forged cleartexts", "refuses to finalize a season that is still growing" |
| Versus raids are verifiable at the owner's festival: the visit replay keeps the crop and trap of that night | `visitReplay`, `_openFestival` | "keeps the rival's bed secret at the raider's festival and replays the visit at the owner's" |
| A **Verify** panel in the game: the revealed board, the replay with ✓ per result (🔒 for a rival's bed until their festival), the `finalize` transaction | `VerifyPanel` in `ChainPanel.tsx` | — |
| The replay survives a busy relayer: retried, then "Load the replay again"; any finished season can be reloaded from its `finalize` transaction | `#showVerified`, `verifySeason` in `chain.ts` | — |
| How to check a season yourself | [FAIRNESS.md](FAIRNESS.md) | — |

## Functionality: does it work end to end on Sepolia, can a full round be played and verified?

| What | Where | Evidence |
| --- | --- | --- |
| Deployed: `HushfarmGame` and `HushfarmGold` (cGOLD) on Sepolia | `contracts/deployments/sepolia/` | README "Sepolia" |
| A full season played on Sepolia from a fresh wallet: plant, trap, raid, 7 nights, harvest, cGOLD purse, festival, `finalize`, public raid replay | `HushfarmGameSepolia.ts` | README "A real season on Sepolia" (every transaction linked) |
| Robust against a lagging RPC and a busy relayer: reads pinned to the transaction's block, retries, fixed gas for `endDay` | `chain.ts`, `HushfarmGameSepolia.ts` | — |
| A stalled public RPC can't hold the game: it uses the first RPC that answers within 4 s (configured, publicnode, Tenderly), gives each key fetch a 40 s deadline and moves on; the sponsor does the same | `pickRpc`, `nextRpc` in `wallet.ts`; `api/fund/route.ts` | before the fix a stalled RPC made key loading take 148 s; after it, ~1 s from the title preload |
| No season stays stuck: a keeper finalizes festivals players left open | [`keeper.ts`](../contracts/scripts/keeper.ts), `.github/workflows/keeper.yml` | — |
| The sponsor can't be drained: per address, per IP and global limits, shared through Upstash when configured | `frontend/src/app/api/fund/route.ts` | — |

## Demo quality: how well does the 3-minute video communicate the game?

| What | Where |
| --- | --- |
| A 2:58 cut at 1080p and 60 fps from real Sepolia seasons (Solo and Versus): the problem, the one sharp mechanic, proof it works (a guard dog catching a raid, a versus dig, the cUSDT shop, the Verify panel and the cGOLD purse) | `video/` (renders are not committed), script in [`video/VIDEO_SCRIPT.md`](../video/VIDEO_SCRIPT.md) |
| The builder's own voice and face (a webcam bubble in the intro), subtitles in [`video/hushfarm-demo.srt`](../video/hushfarm-demo.srt) | — |

## Code quality: clean, well tested, documented?

| What | Where |
| --- | --- |
| 42 contract tests on the FHEVM mock, **100% statement, line and function coverage** (86% branches); HCU per transaction printed and asserted under the limits | `contracts/test/HushfarmGame.ts`, `npm run coverage` |
| A Sepolia end-to-end test | `contracts/test/HushfarmGameSepolia.ts` |
| 10 frontend tests: the Practice rules stay identical to the contract, and saves come back intact | `frontend/src/game/__tests__/` |
| CI on every push: solhint, ESLint, Prettier, contract tests and coverage; frontend lint, types, tests and production build | `.github/workflows/ci.yml` |
| NatSpec on the contracts, custom errors, mapped to plain messages in the game | `HushfarmGame.sol`, `chain.ts` (`#named`) |
| Honest limits | [CONFIDENTIALITY.md § Limits](CONFIDENTIALITY.md#limits-written-down), README "Known limitations" |
