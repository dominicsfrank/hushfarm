# Hushfarm

A cozy voxel farming and bluffing game for the **Zama Developer Program, Mainnet Season 5: Confidential Gaming**.

Every plot's crop, every hidden trap and every night raid target is an encrypted `euint8` onchain (Zama FHEVM on Sepolia), so neighbours can't see what you planted or guarded. That hidden information is what makes the bluffing work.

## Status

| Part | State |
|---|---|
| 3D village + HUD (Next.js + React Three Fiber) | 🟢 playable, practice mode needs no wallet |
| FHEVM contract (`contracts/HushfarmGame.sol`) | 🟢 17 tests on the FHEVM mock |
| Relayer SDK integration (encrypt, user-decrypt, public-decrypt) | 🟢 "Play onchain" with a burner wallet |
| Sepolia deploy, end-to-end run, pitch video | ⏳ waiting for the deployer wallet to be funded |

## Play modes

- **Start Game** plays offline: the same rules, simulated in the browser. No wallet, no transaction.
- **Play onchain** (Sepolia): a wallet is made in your browser and topped up with test ETH by the server's
  sponsor (`SPONSOR_KEY` in `frontend/.env.local`), so you need no extension and no faucet. Every secret move is
  encrypted in the browser and sent to `HushfarmGame`; answers are decrypted for you alone through the Zama relayer.
  The panel on the right lists each transaction with its Etherscan link.

## Run the frontend

```bash
cd frontend
pnpm install
pnpm dev        # http://localhost:3000 (copies the Zama relayer SDK into public/ first)
```

Controls: **WASD** to move · **Shift** to run · **click** a bed to walk there and act · **Q/E** or right-drag to rotate (3rd-person) · **scroll** to zoom. The ⏭ button in the phase banner skips to the next phase for demos.

## Game loop (one day, about 80 s in the demo)

1. **DAY: Secret Planting.** Plant Carrot, Pumpkin or your single Golden Seed. Each plot is encrypted client-side.
2. **DUSK: Secret Defenses.** Place a Scarecrow, Guard Dog or Decoy. Positions stay encrypted.
3. **NIGHT: Stealth Raid.** Walk to a neighbour's farm and pick one plot. The outcome is resolved homomorphically and only you can decrypt it.
4. **MORNING: Market & Rumors.** Only the *aggregate* supply is decrypted, and it sets the prices. Villagers whisper hints.

## Art

The voxel models are generated procedurally in code (`frontend/src/three/models.ts`). For optional GLB packs, see [`frontend/public/models/README.md`](frontend/public/models/README.md).
