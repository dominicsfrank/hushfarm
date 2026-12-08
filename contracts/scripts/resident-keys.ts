// The resident test farms' wallets. Their keys come from a signature by the deployer, so only the holder of the
// deployer's key can derive them; the same signature (RFC 6979) gives the same farms every time.
import { ethers } from "hardhat";
import type { Signer } from "ethers";

export const RESIDENTS = 3;

export async function residentWallets(deployer: Signer, game: string) {
  const seed = ethers.keccak256(await deployer.signMessage(`hushfarm-residents:${game}`));
  return [...Array(RESIDENTS).keys()].map(
    (i) => new ethers.Wallet(ethers.keccak256(ethers.concat([seed, ethers.toBeHex(i, 32)])), ethers.provider),
  );
}

/** The first residents' keys were derived from public data (the game and deployer addresses): retire-residents.ts closes them. */
export async function retiredResidentWallets(deployer: Signer, game: string) {
  const seed = ethers.keccak256(ethers.toUtf8Bytes(`hushfarm-residents:${game}:${await deployer.getAddress()}`));
  return [...Array(RESIDENTS).keys()].map(
    (i) => new ethers.Wallet(ethers.keccak256(ethers.concat([seed, ethers.toBeHex(i, 32)])), ethers.provider),
  );
}
