# Hushfarm contracts

`HushfarmGame.sol` runs a Hushfarm season on the Zama FHEVM. Every secret in the game is a ciphertext.

| Secret | Type | Who can read it during the season |
| --- | --- | --- |
| The crop on each of your beds | `euint8` (0 empty, 1 carrot, 2 pumpkin, 3 golden) | you |
| The trap on each bed | `euint8` (0 none, 1 scarecrow, 2 guard dog, 3 decoy) | you |
| Whether you already used your Golden Seed | `ebool` | nobody |
| The neighbours' beds you raid | `FHE.randEuint8(4)`, drawn when first raided | nobody, not even the deployer |
| A raid's outcome, a night thief's luck, a harvest's value | `euint8` / `euint64` computed on ciphertext | you |
| Your gold and season earnings | `euint64` | you |
| Whether a land purchase went through | `ebool` from `FHE.ge(gold, price)` | you |
| Sealed auction bids | `euint64`, leader an `eaddress` | nobody, until the winner is revealed |

## A season

1. `startSeason()` opens your encrypted purse (300 gold the first time) and resets this season's earnings.
2. `plant(bed, encCrop, proof)` and `hideTrap(bed, encTrap, proof)`: values are encrypted in the browser. A second Golden
   Seed, or an invalid crop, silently becomes a carrot, on ciphertext.
3. `harvest(bed)` adds the crop's value (80 / 140 / 600) to your purse and earnings only if it has grown 3 / 4 / 5 nights.
   Ripeness is checked on ciphertext, so the timing says nothing about what grew.
4. `raid(neighbour, bed)`, once a night: the neighbour's bed is sealed by `FHE.randEuint8` the first time anyone visits it.
   Stealing, getting caught by a guard dog (60 gold fine), a scarecrow or a decoy is resolved on ciphertext.
5. `endDay()`: a thief may visit one of your beds (the bed is public, like boot prints). Your hidden trap decides on
   ciphertext whether they were scared off, fooled or got away with the crop. Only you can read the report.
6. After the 7th night the festival opens: earnings, the Golden Seed flag, every bed and trap become publicly
   decryptable. `finalize(player, cleartexts, proof)` accepts only KMS-signed cleartexts, once, and anyone may call it.

Land: `buyParcel(id)` charges 1500 / 2500 / 4000 gold with `FHE.select(FHE.ge(gold, price), ...)`. A failed purchase looks
exactly like a successful one onchain. Sealed auction: `openAuction`, `bid` (escrowed, zeroed if you cannot cover it),
`closeAuction` after 15 minutes, `settleAuction` with the KMS-signed winner, `refund` for the losers.

## Run it

```bash
npm ci
npm test                                     # 17 tests on the FHEVM mock, prints the HCU per transaction
```

The heaviest transaction (`raid`) uses about 1.7M HCU of the 20M allowed.

## Deploy to Sepolia (a fresh wallet)

Hushfarm deploys from its own test wallet, stored as the Hardhat variable `HUSHFARM_PRIVATE_KEY` (in your user
Hardhat config, never in the repo). The same key, as `SPONSOR_KEY` in `frontend/.env.local`, tops up players'
burner wallets with test ETH.

```bash
npx hardhat vars get HUSHFARM_PRIVATE_KEY > /dev/null && echo "key set"   # already created for this project
# fund the wallet with Sepolia ETH from a faucet, then:
npx hardhat deploy --network sepolia
node scripts/export-frontend.cjs             # writes frontend/src/web3/deployment.json
npx hardhat test --network sepolia test/HushfarmGameSepolia.ts   # one real season end to end
```

## License

Code: MIT. Scaffolded from [zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template)
(BSD-3-Clause-Clear, see `LICENSE`).
