// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title Hushfarm Gold (cGOLD)
/// @notice Every Hushfarm purse, as an ERC-7984 confidential token: balances and transfers are ciphertexts. The game
///         that deploys it is the only minter (harvests, loot, refunds) and burner (fines, land, sealed bids). Players
///         can send gold to each other with the standard `confidentialTransfer`, and nobody else learns how much.
/// @dev A burn the purse cannot cover burns nothing (ERC7984 `_update` uses FHESafeMath.tryDecrease), so the game
///      learns whether a payment went through only as an encrypted amount, never from a revert.
contract HushfarmGold is ERC7984, ZamaEthereumConfig {
    /// @notice The HushfarmGame contract that deployed this token.
    address public immutable game;

    error OnlyGame(address caller);

    modifier onlyGame() {
        if (msg.sender != game) revert OnlyGame(msg.sender);
        _;
    }

    constructor() ERC7984("Hushfarm Gold", "cGOLD", "") {
        game = msg.sender;
    }

    /// @notice Gold is counted in whole coins.
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    /// @notice Pay `amount` into `to`'s purse; returns what was minted, readable by the game.
    function mint(address to, euint64 amount) external onlyGame returns (euint64 minted) {
        minted = _mint(to, amount);
        FHE.allow(minted, game);
    }

    /// @notice Take `amount` from `from`'s purse, or nothing if it can't cover it; returns what was burned.
    function burn(address from, euint64 amount) external onlyGame returns (euint64 burned) {
        burned = _burn(from, amount);
        FHE.allow(burned, game);
    }
}
