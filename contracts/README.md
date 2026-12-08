# Hushfarm contracts

`HushfarmGame.sol` runs a Hushfarm season on the Zama FHEVM, and `HushfarmGold.sol` (cGOLD) is every player's purse, an
ERC-7984 confidential token built on OpenZeppelin Confidential Contracts. Every secret in the game is a ciphertext.

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

| Secret                                                     | Type                                                 | Who can read it during the season    |
| ---------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------ |
| The crop on each of your beds                              | `euint8` (0 empty, 1 carrot, 2 pumpkin, 3 golden)    | you                                  |
| The trap on each bed                                       | `euint8` (0 none, 1 scarecrow, 2 guard dog, 3 decoy) | you                                  |
| Whether you already used your Golden Seed                  | `ebool`                                              | nobody                               |
| The neighbours' beds you raid                              | `FHE.randEuint8(4)` × 2, drawn when first raided     | nobody, not even the deployer        |
| A raid's outcome, a night's report, a harvest's value      | `euint8` / `euint64` computed on ciphertext          | you                                  |
| This season's earnings                                     | `euint64`                                            | you                                  |
| Your purse (cGOLD balance) and gold you send other players | ERC-7984 `euint64`                                   | you (and the receiver)               |
| Whether a land purchase went through                       | `ebool`                                              | you                                  |
| Sealed auction bids                                        | `euint64`, leader an `eaddress`                      | nobody, until the winner is revealed |

## A season

1. `startSeason()` mints your first 300 cGOLD (the first time) and resets this season's earnings.
2. `plant(bed, encCrop, proof)` and `hideTrap(bed, encTrap, proof)`: values are encrypted in the browser. A second
   Golden Seed, or an invalid crop, silently becomes a carrot, on ciphertext.
3. `harvest(bed)` mints the crop's value (80 / 140 / 600) into your purse and adds it to your earnings only if it has
   grown 3 / 4 / 5 nights. Ripeness is checked on ciphertext, so the timing says nothing about what grew.
4. `raid(neighbour, bed)`, once a night: the neighbour's bed is sealed by `FHE.randEuint8` the first time it is raided.
   Stealing (loot minted), a guard dog (60 cGOLD burned if your purse covers it), a scarecrow or a decoy is resolved on
   ciphertext.
5. `endDay()`: a thief may visit one of your beds (the bed is public, like boot prints). Your hidden trap decides on
   ciphertext whether they were scared off, fooled or got away with the crop. Only you can read the report.
6. After the 7th night the festival opens: earnings, the Golden Seed flag, every bed and trap, and the replay (each
   raid's outcome with the crop and trap sealed on that bed, each night's report, read with `raidReplay` and
   `nightReplay`) become publicly decryptable. `finalize(player, cleartexts, proof)` accepts only KMS-signed cleartexts,
   once, and anyone may call it.

Land: `buyParcel(id)` burns 1500 / 2500 / 4000 cGOLD; a purse that can't cover it burns nothing, so a failed purchase
looks exactly like a successful one. Sealed auction: `openAuction`, `bid` (burned as escrow, zero if you cannot cover
it), `closeAuction` after 15 minutes, `settleAuction` with the KMS-signed winner, `refund` for the losers.

Versus: `raidPlayer(rival, bed)` digs up a real player's planted bed (one raid a night, shared with neighbour raids).
Their crop and trap are their own ciphertexts: the raider decrypts the outcome, the rival decrypts what happened to the
bed, a guard dog's fine is paid to its owner, and the visit (with the crop and trap of that night) is replayed in public
at the owner's festival (`visitReplay`). `players(i)` / `playerCount()` list every farmer for rival discovery.

cGOLD is a standard ERC-7984 token: `confidentialBalanceOf`, `confidentialTransfer` (players can send gold to each other
privately), operators. Only the game that deployed it can `mint` and `burn`.

## Run it

```bash
npm ci
npm test            # 44 tests on the FHEVM mock, prints and asserts the HCU per transaction
npm run coverage    # 100% statements, lines and functions
npm run lint        # solhint, ESLint, Prettier
```

The heaviest transaction (`raidPlayer`, with two cGOLD mints and a burn) uses about 3.1M HCU of the 20M allowed.

Two read-only checks against Sepolia, no transaction sent:

```bash
FINALIZE_TX=0x… npx hardhat run scripts/verify-season.ts --network sepolia  # re-check a finished season, no key needed
npx hardhat run scripts/peek.ts --network sepolia                          # a stranger and public decryption refused on a live crop
```

`peek.ts` plays the owner of a resident farm, so it needs `HUSHFARM_PRIVATE_KEY`; its output is in
[docs/CONFIDENTIALITY.md](../docs/CONFIDENTIALITY.md#try-to-peek).

## Deploy to Sepolia (a fresh wallet)

Hushfarm deploys from its own test wallet, stored as the Hardhat variable `HUSHFARM_PRIVATE_KEY` (in your user Hardhat
config, never in the repo). The same key, as `SPONSOR_KEY` in `frontend/.env.local`, tops up players' burner wallets
with test ETH.

```bash
npx hardhat vars set HUSHFARM_PRIVATE_KEY     # a funded Sepolia test key, stored outside the repo
npx hardhat deploy --network sepolia          # deploys HushfarmGame, which deploys HushfarmGold
node scripts/export-frontend.cjs              # writes both addresses and ABIs to frontend/src/web3/deployment.json
npx hardhat test --network sepolia test/HushfarmGameSepolia.ts   # one real season end to end
npx hardhat run scripts/keeper.ts --network sepolia              # finalize festivals players left open
npx hardhat run scripts/residents.ts --network sepolia           # three resident test farms for versus play
npx hardhat run scripts/retire-residents.ts --network sepolia    # close the first residents (keys from public data)
```

## License

Our code is MIT (the SPDX headers of both contracts). The folder was scaffolded from
[zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template), whose BSD-3-Clause-Clear notice is
kept in `LICENSE`.
