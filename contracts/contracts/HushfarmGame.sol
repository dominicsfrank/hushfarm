// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint64, eaddress, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {HushfarmGold} from "./HushfarmGold.sol";

/// @title Hushfarm
/// @notice A cozy farming season where every field is a secret. What you plant and which traps you hide are FHE
///         ciphertexts that only you can read. At night you may raid one bed on a neighbour's farm: the neighbours'
///         beds are sealed by the FHEVM random generator, and the raid is resolved on ciphertext, so you learn only
///         your own outcome. Thieves visit your farm too, and their luck is computed the same way. Your purse is
///         Hushfarm Gold (cGOLD), an ERC-7984 confidential token this contract mints and burns: land is paid for with
///         a burn that takes nothing if you can't afford it (nobody learns which), and a sealed-bid auction picks the
///         highest bidder with FHE.gt. After seven days the Harvest Festival makes the season's secrets publicly
///         decryptable and `finalize` checks the KMS signatures before the score counts.
/// @dev The browser plays the same rules offline in Practice mode (frontend/src/game/store.ts).
contract HushfarmGame is ZamaEthereumConfig {
    // ---------------------------------------------------------------- rules

    uint8 public constant BEDS = 16;
    uint8 public constant NEIGHBOURS = 4;
    uint8 public constant DAYS = 7;
    uint8 public constant PARCELS = 3;
    uint64 public constant START_GOLD = 300;
    uint64 public constant CAUGHT_FINE = 60;
    /// @notice Crops: 0 empty, 1 carrot, 2 pumpkin, 3 golden. Defenses: 0 none, 1 scarecrow, 2 guard dog, 3 decoy.
    uint8 public constant CARROT = 1;
    uint8 public constant PUMPKIN = 2;
    uint8 public constant GOLDEN = 3;
    uint8 public constant SCARECROW = 1;
    uint8 public constant GUARD_DOG = 2;
    uint8 public constant DECOY = 3;
    /// @notice Raid outcomes: 0 nothing, 1..3 stole that crop, 4 caught by a dog, 5 scared off, 6 dug up a decoy.
    uint8 public constant RAID_CAUGHT = 4;
    uint8 public constant RAID_SCARED = 5;
    uint8 public constant RAID_DECOY = 6;
    /// @notice Night reports: 0 quiet or empty bed, 1 scared off, 2 fooled by a decoy, 10 + crop stolen.
    uint8 public constant NIGHT_SCARED = 1;
    uint8 public constant NIGHT_DECOY = 2;
    uint8 public constant NIGHT_STOLEN = 10;
    uint32 public constant AUCTION_TIME = 15 minutes;

    /// @notice The players' purses: an ERC-7984 confidential token minted and burned only by this game.
    HushfarmGold public immutable gold;

    enum Phase {
        None,
        Growing,
        Festival,
        Finalized
    }

    struct Farm {
        Phase phase;
        uint32 season;
        uint8 day;
        uint8 lastRaidDay;
        /// day each bed was planted (0 = empty). Public on purpose: a sprout is visible, what it is is not.
        uint8[16] planted;
        euint8[16] crop;
        euint8[16] defense;
        ebool goldenUsed;
        euint64 earnings;
        ebool[3] parcels;
        euint8[] raids;
        /// which neighbour's farm and bed each raid dug up (public anyway: they are the raid's calldata)
        uint8[] raidFarms;
        uint8[] raidBeds;
        /// the rival player raided, or address(0) when the raid was on a sealed neighbour's farm
        address[] raidRivals;
        euint64[] harvests;
        uint8[] nightBeds;
        euint8[] nights;
        /// where this season starts in `raids` and `nights`: the festival replays them in public
        uint32 raidsFrom;
        uint32 nightsFrom;
        uint32 visitsFrom;
        uint64 finalEarnings;
        bool finalGolden;
    }

    /// @notice A rival player's raid on one of your beds, with your crop and trap as they were at that moment.
    struct Visit {
        address raider;
        uint8 bed;
        euint8 outcome;
        euint8 crop;
        euint8 defense;
    }

    struct SealedPlot {
        bool drawn;
        euint8 crop;
        euint8 defense;
    }

    struct Auction {
        uint8 parcel;
        uint32 closesAt;
        bool closed;
        bool settled;
        euint64 highest;
        eaddress leader;
        address winner;
        uint64 winningBid;
        mapping(address bidder => euint64 amount) bids;
        mapping(address bidder => bool done) bidded;
        mapping(address bidder => bool done) refunded;
    }

    mapping(address player => Farm farm) private _farms;
    /// player => season => neighbour => bed: the neighbours' beds, drawn the first time someone raids them
    mapping(address who => mapping(uint32 season => mapping(uint8 farm => mapping(uint8 bed => SealedPlot plot))))
        private _sealed;
    mapping(uint256 id => Auction auction) private _auctions;
    /// rival players' raids on each player's farm (the replay of your festival shows them)
    mapping(address player => Visit[] visits) private _visits;
    /// every farmer who ever started a season: rivals to raid in versus play
    address[] public players;
    uint256 public auctionCount;

    // --------------------------------------------------------------- events

    event SeasonStarted(address indexed player, uint32 season);
    event Planted(address indexed player, uint8 bed, uint8 day);
    event TrapHidden(address indexed player, uint8 bed);
    event Harvested(address indexed player, uint8 bed, uint256 index);
    event Raided(address indexed player, uint8 neighbour, uint8 bed, uint256 index);
    event NightPassed(address indexed player, uint8 day, uint8 thiefBed, uint256 index);
    event RaidedPlayer(address indexed raider, address indexed rival, uint8 bed, uint256 index, uint256 visit);
    event FestivalOpened(address indexed player, uint32 season);
    event SeasonFinalized(address indexed player, uint32 season, uint64 earnings, bool golden);
    event ParcelAttempt(address indexed player, uint8 parcel);
    event AuctionOpened(uint256 indexed id, uint8 parcel, uint32 closesAt);
    event BidPlaced(uint256 indexed id, address indexed bidder);
    event AuctionClosed(uint256 indexed id);
    event AuctionSettled(uint256 indexed id, address winner, uint64 winningBid);

    error WrongPhase(Phase expected, Phase actual);
    error BadBed(uint8 bed);
    error BedTaken(uint8 bed);
    error BedEmpty(uint8 bed);
    error AlreadyRaided(uint8 day);
    error BadNeighbour(uint8 neighbour);
    error BadRival(address rival);
    error BadParcel(uint8 parcel);
    error AuctionBusy(uint256 id);
    error AuctionNotOpen(uint256 id);
    error AuctionStillOpen(uint256 id);
    error AlreadyBid(uint256 id);
    error NothingToRefund(uint256 id);

    constructor() {
        gold = new HushfarmGold();
    }

    /// @dev Pay into a purse (cGOLD mint); the token needs to read `amount` for this call only.
    function _pay(address to, euint64 amount) private returns (euint64) {
        FHE.allowTransient(amount, address(gold));
        return gold.mint(to, amount);
    }

    /// @dev Take from a purse (cGOLD burn): everything asked for, or nothing if the purse can't cover it.
    function _charge(address from, euint64 amount) private returns (euint64) {
        FHE.allowTransient(amount, address(gold));
        return gold.burn(from, amount);
    }

    // -------------------------------------------------------------- seasons

    /// @notice Start a season (the first one also fills your cGOLD purse with 300 gold).
    function startSeason() external {
        Farm storage f = _farms[msg.sender];
        if (f.phase == Phase.Growing || f.phase == Phase.Festival) revert WrongPhase(Phase.Finalized, f.phase);
        if (f.phase == Phase.None) {
            players.push(msg.sender);
            _pay(msg.sender, FHE.asEuint64(START_GOLD));
            for (uint8 i = 0; i < PARCELS; i++) {
                f.parcels[i] = FHE.asEbool(false);
                FHE.allowThis(f.parcels[i]);
                FHE.allow(f.parcels[i], msg.sender);
            }
        }
        f.season += 1;
        f.day = 1;
        f.raidsFrom = uint32(f.raids.length);
        f.nightsFrom = uint32(f.nights.length);
        f.visitsFrom = uint32(_visits[msg.sender].length);
        f.lastRaidDay = 0;
        f.phase = Phase.Growing;
        for (uint8 i = 0; i < BEDS; i++) f.planted[i] = 0;
        f.goldenUsed = FHE.asEbool(false);
        f.earnings = FHE.asEuint64(0);
        FHE.allowThis(f.goldenUsed);
        FHE.allowThis(f.earnings);
        FHE.allow(f.earnings, msg.sender);
        emit SeasonStarted(msg.sender, f.season);
    }

    // -------------------------------------------------------------- the field

    /// @notice Sow an encrypted crop. Out-of-range values become a carrot, and a second Golden Seed in one season
    ///         becomes a carrot too: the one-golden-seed rule is enforced on ciphertext, so nobody learns you tried.
    function plant(uint8 bed, externalEuint8 encCrop, bytes calldata inputProof) external {
        Farm storage f = _growing(msg.sender);
        if (bed >= BEDS) revert BadBed(bed);
        if (f.planted[bed] != 0) revert BedTaken(bed);
        euint8 c = FHE.fromExternal(encCrop, inputProof);
        c = FHE.select(FHE.and(FHE.ge(c, CARROT), FHE.le(c, GOLDEN)), c, FHE.asEuint8(CARROT));
        ebool golden = FHE.eq(c, GOLDEN);
        c = FHE.select(FHE.and(golden, f.goldenUsed), FHE.asEuint8(CARROT), c);
        f.goldenUsed = FHE.or(f.goldenUsed, golden);
        f.crop[bed] = c;
        f.planted[bed] = f.day;
        FHE.allowThis(c);
        FHE.allow(c, msg.sender);
        FHE.allowThis(f.goldenUsed);
        emit Planted(msg.sender, bed, f.day);
    }

    /// @notice Hide an encrypted defense on a bed (0 removes it). Nobody can tell a trap from no trap.
    function hideTrap(uint8 bed, externalEuint8 encDefense, bytes calldata inputProof) external {
        Farm storage f = _growing(msg.sender);
        if (bed >= BEDS) revert BadBed(bed);
        euint8 d = FHE.fromExternal(encDefense, inputProof);
        d = FHE.select(FHE.le(d, DECOY), d, FHE.asEuint8(0));
        f.defense[bed] = d;
        FHE.allowThis(d);
        FHE.allow(d, msg.sender);
        emit TrapHidden(msg.sender, bed);
    }

    /// @notice Bring in a bed. Its value (80 / 140 / 600) is paid into your cGOLD purse and season earnings only if
    ///         it had grown long enough (3 / 4 / 5 nights): ripeness is checked on ciphertext, so the timing of your
    ///         harvest says nothing about what grew. A bed robbed in the night pays nothing.
    function harvest(uint8 bed) external {
        Farm storage f = _growing(msg.sender);
        if (bed >= BEDS) revert BadBed(bed);
        if (f.planted[bed] == 0) revert BedEmpty(bed);
        euint8 c = f.crop[bed];
        uint8 age = f.day - f.planted[bed];
        euint8 grow = FHE.select(
            FHE.eq(c, CARROT),
            FHE.asEuint8(3),
            FHE.select(FHE.eq(c, PUMPKIN), FHE.asEuint8(4), FHE.asEuint8(5))
        );
        ebool ripe = FHE.and(FHE.ge(age, grow), FHE.ne(c, 0));
        euint64 value = FHE.select(ripe, _value(c), FHE.asEuint64(0));
        _pay(msg.sender, value);
        f.earnings = FHE.add(f.earnings, value);
        f.planted[bed] = 0;
        f.harvests.push(value);
        FHE.allowThis(f.earnings);
        FHE.allow(f.earnings, msg.sender);
        FHE.allowThis(value);
        FHE.allow(value, msg.sender);
        emit Harvested(msg.sender, bed, f.harvests.length - 1);
    }

    // ---------------------------------------------------------------- raids

    /// @notice Sneak onto a neighbour's farm and dig up one bed (once a night). Their beds were sealed by
    ///         FHE.randEuint8 when first visited, so nobody, not even the deployer, knew what was there. You learn
    ///         only your outcome: a stolen crop, a decoy, a scarecrow, or a guard dog and a 60 gold fine (taken from
    ///         your cGOLD purse if it can cover it).
    function raid(uint8 neighbour, uint8 bed) external {
        Farm storage f = _growing(msg.sender);
        if (neighbour >= NEIGHBOURS) revert BadNeighbour(neighbour);
        if (bed >= BEDS) revert BadBed(bed);
        if (f.lastRaidDay == f.day) revert AlreadyRaided(f.day);
        f.lastRaidDay = f.day;

        SealedPlot storage p = _sealed[msg.sender][f.season][neighbour][bed];
        if (!p.drawn) {
            p.drawn = true;
            p.crop = FHE.randEuint8(4); // 0..3, unbiased: 4 is a power of two
            p.defense = FHE.randEuint8(4);
        }
        ebool empty = FHE.eq(p.crop, 0);
        ebool dog = FHE.eq(p.defense, GUARD_DOG);
        ebool scared = FHE.eq(p.defense, SCARECROW);
        ebool decoy = FHE.eq(p.defense, DECOY);
        ebool stolen = FHE.and(FHE.not(empty), FHE.eq(p.defense, 0));

        euint8 code = FHE.select(stolen, p.crop, FHE.asEuint8(0));
        code = FHE.select(decoy, FHE.asEuint8(RAID_DECOY), code);
        code = FHE.select(scared, FHE.asEuint8(RAID_SCARED), code);
        code = FHE.select(dog, FHE.asEuint8(RAID_CAUGHT), code);

        euint64 loot = FHE.select(stolen, _value(p.crop), FHE.asEuint64(0));
        _pay(msg.sender, loot);
        _charge(msg.sender, FHE.select(dog, FHE.asEuint64(CAUGHT_FINE), FHE.asEuint64(0)));
        f.earnings = FHE.add(f.earnings, loot);
        p.crop = FHE.select(stolen, FHE.asEuint8(0), p.crop);

        f.raids.push(code);
        f.raidFarms.push(neighbour);
        f.raidBeds.push(bed);
        f.raidRivals.push(address(0));
        FHE.allowThis(p.crop);
        FHE.allowThis(p.defense);
        FHE.allowThis(code);
        FHE.allow(code, msg.sender);
        FHE.allowThis(f.earnings);
        FHE.allow(f.earnings, msg.sender);
        emit Raided(msg.sender, neighbour, bed, f.raids.length - 1);
    }

    /// @notice Versus: sneak onto a real player's farm and dig up one of their planted beds (once a night, shared
    ///         with neighbour raids). Their crop and trap are their own ciphertexts, so neither of you learns the
    ///         other's secrets: you decrypt only your outcome, they decrypt only what happened to their bed. A guard
    ///         dog's 60 gold fine goes to the dog's owner; a crop with no trap is yours, and gone from their field.
    function raidPlayer(address rival, uint8 bed) external {
        Farm storage f = _growing(msg.sender);
        Farm storage r = _farms[rival];
        if (rival == msg.sender || r.phase != Phase.Growing) revert BadRival(rival);
        if (bed >= BEDS) revert BadBed(bed);
        if (r.planted[bed] == 0) revert BedEmpty(bed);
        if (f.lastRaidDay == f.day) revert AlreadyRaided(f.day);
        f.lastRaidDay = f.day;

        euint8 crop = r.crop[bed];
        euint8 defense = FHE.isInitialized(r.defense[bed]) ? r.defense[bed] : FHE.asEuint8(0);
        euint8 code = _settleRivalRaid(f, r, rival, bed, crop, defense);

        f.raids.push(code);
        f.raidFarms.push(type(uint8).max);
        f.raidBeds.push(bed);
        f.raidRivals.push(rival);
        _visits[rival].push(Visit(msg.sender, bed, code, crop, defense));
        FHE.allowThis(code);
        FHE.allow(code, msg.sender);
        FHE.allow(code, rival);
        FHE.allowThis(defense);
        emit RaidedPlayer(msg.sender, rival, bed, f.raids.length - 1, _visits[rival].length - 1);
    }

    /// @dev Resolve a raid on a rival's bed on ciphertext and move the loot and the fine; returns the outcome code.
    function _settleRivalRaid(
        Farm storage f,
        Farm storage r,
        address rival,
        uint8 bed,
        euint8 crop,
        euint8 defense
    ) private returns (euint8 code) {
        ebool dog = FHE.eq(defense, GUARD_DOG);
        ebool stolen = FHE.and(FHE.ne(crop, 0), FHE.eq(defense, 0));
        code = FHE.select(stolen, crop, FHE.asEuint8(0));
        code = FHE.select(FHE.eq(defense, DECOY), FHE.asEuint8(RAID_DECOY), code);
        code = FHE.select(FHE.eq(defense, SCARECROW), FHE.asEuint8(RAID_SCARED), code);
        code = FHE.select(dog, FHE.asEuint8(RAID_CAUGHT), code);

        // the loot moves from their field to your purse; the dog's fine moves from your purse to theirs
        euint64 loot = FHE.select(stolen, _value(crop), FHE.asEuint64(0));
        _pay(msg.sender, loot);
        f.earnings = FHE.add(f.earnings, loot);
        FHE.allowThis(f.earnings);
        FHE.allow(f.earnings, msg.sender);

        euint64 fine = _charge(msg.sender, FHE.select(dog, FHE.asEuint64(CAUGHT_FINE), FHE.asEuint64(0)));
        _pay(rival, fine);
        r.earnings = FHE.add(r.earnings, fine);
        FHE.allowThis(r.earnings);
        FHE.allow(r.earnings, rival);

        r.crop[bed] = FHE.select(stolen, FHE.asEuint8(0), crop);
        FHE.allowThis(r.crop[bed]);
        FHE.allow(r.crop[bed], rival);
    }

    /// @notice Go to bed. A thief may visit one of your beds (the bed is public, like the boot prints in the mud);
    ///         whether your hidden trap scared them off, fooled them or they took your crop is computed on ciphertext
    ///         and only you can read the morning report. After the 7th night the Harvest Festival opens.
    function endDay() external {
        Farm storage f = _growing(msg.sender);
        uint256 roll = uint256(keccak256(abi.encode(block.prevrandao, msg.sender, f.season, f.day)));
        uint8 bed = uint8(roll % BEDS);
        bool comes = (roll >> 8) % 100 < 55;
        euint8 report = FHE.asEuint8(0);
        if (comes && f.planted[bed] != 0) {
            euint8 d = f.defense[bed];
            euint8 c = f.crop[bed];
            ebool scared = FHE.or(FHE.eq(d, SCARECROW), FHE.eq(d, GUARD_DOG));
            ebool decoy = FHE.eq(d, DECOY);
            ebool safe = FHE.or(scared, decoy);
            report = FHE.select(FHE.eq(c, 0), FHE.asEuint8(0), FHE.add(c, NIGHT_STOLEN));
            report = FHE.select(decoy, FHE.asEuint8(NIGHT_DECOY), report);
            report = FHE.select(scared, FHE.asEuint8(NIGHT_SCARED), report);
            f.crop[bed] = FHE.select(safe, c, FHE.asEuint8(0));
            FHE.allowThis(f.crop[bed]);
            FHE.allow(f.crop[bed], msg.sender);
        } else bed = type(uint8).max;
        f.nightBeds.push(bed);
        f.nights.push(report);
        FHE.allowThis(report);
        FHE.allow(report, msg.sender);
        emit NightPassed(msg.sender, f.day, bed, f.nights.length - 1);

        f.day += 1;
        if (f.day > DAYS) _openFestival(msg.sender, f);
    }

    /// @notice The festival reveal: this season's earnings, whether you grew the Golden Crop, every bed and trap,
    ///         and the replay of the season (each raid's outcome with the trap that was sealed on the neighbour's
    ///         bed, each night's report) become publicly decryptable, so anyone can check every result.
    function _openFestival(address player, Farm storage f) private {
        f.phase = Phase.Festival;
        FHE.makePubliclyDecryptable(f.earnings);
        FHE.makePubliclyDecryptable(f.goldenUsed);
        for (uint8 i = 0; i < BEDS; i++) {
            if (FHE.isInitialized(f.crop[i])) FHE.makePubliclyDecryptable(f.crop[i]);
            if (FHE.isInitialized(f.defense[i])) FHE.makePubliclyDecryptable(f.defense[i]);
        }
        for (uint256 i = f.raidsFrom; i < f.raids.length; i++) {
            FHE.makePubliclyDecryptable(f.raids[i]);
            // a rival's bed stays their secret until their own festival
            if (f.raidRivals[i] != address(0)) continue;
            SealedPlot storage p = _sealed[player][f.season][f.raidFarms[i]][f.raidBeds[i]];
            FHE.makePubliclyDecryptable(p.crop);
            FHE.makePubliclyDecryptable(p.defense);
        }
        Visit[] storage visits = _visits[player];
        for (uint256 i = f.visitsFrom; i < visits.length; i++) {
            FHE.makePubliclyDecryptable(visits[i].outcome);
            FHE.makePubliclyDecryptable(visits[i].crop);
            FHE.makePubliclyDecryptable(visits[i].defense);
        }
        for (uint256 i = f.nightsFrom; i < f.nights.length; i++) FHE.makePubliclyDecryptable(f.nights[i]);
        emit FestivalOpened(player, f.season);
    }

    /// @notice Record the decrypted festival result. Only cleartexts signed by the Zama KMS are accepted, once.
    function finalize(address player, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        Farm storage f = _farms[player];
        if (f.phase != Phase.Festival) revert WrongPhase(Phase.Festival, f.phase);
        FHE.checkSignatures(seasonHandles(player), abiEncodedCleartexts, decryptionProof);
        (uint64 earnings, bool golden) = abi.decode(abiEncodedCleartexts, (uint64, bool));
        f.finalEarnings = earnings;
        f.finalGolden = golden;
        f.phase = Phase.Finalized;
        emit SeasonFinalized(player, f.season, earnings, golden);
    }

    // ----------------------------------------------------------------- land

    /// @notice Try to buy a parcel. The price is burned from your cGOLD purse only if it can cover it (nothing is
    ///         taken otherwise): a failed purchase looks exactly like a successful one onchain. Decrypt `parcelHandle`.
    function buyParcel(uint8 parcel) external {
        Farm storage f = _farms[msg.sender];
        if (f.phase == Phase.None) revert WrongPhase(Phase.Growing, f.phase);
        if (parcel >= PARCELS) revert BadParcel(parcel);
        uint64 price = parcelPrice(parcel);
        ebool owned = f.parcels[parcel];
        euint64 cost = FHE.select(owned, FHE.asEuint64(0), FHE.asEuint64(price));
        euint64 paid = _charge(msg.sender, cost);
        ebool buys = FHE.and(FHE.not(owned), FHE.eq(paid, cost));
        f.parcels[parcel] = FHE.or(owned, buys);
        FHE.allowThis(f.parcels[parcel]);
        FHE.allow(f.parcels[parcel], msg.sender);
        emit ParcelAttempt(msg.sender, parcel);
    }

    function parcelPrice(uint8 parcel) public pure returns (uint64) {
        return
            parcel == 0
                ? 1500
                : parcel == 1
                    ? 2500
                    : 4000;
    }

    // --------------------------------------------------- sealed land auction

    /// @notice Put a parcel under the hammer for 15 minutes. Anyone can open one when none is running.
    function openAuction(uint8 parcel) external {
        if (parcel >= PARCELS) revert BadParcel(parcel);
        if (auctionCount > 0 && !_auctions[auctionCount].settled) revert AuctionBusy(auctionCount);
        uint256 id = ++auctionCount;
        Auction storage a = _auctions[id];
        a.parcel = parcel;
        a.closesAt = uint32(block.timestamp) + AUCTION_TIME;
        a.highest = FHE.asEuint64(0);
        a.leader = FHE.asEaddress(address(0));
        FHE.allowThis(a.highest);
        FHE.allowThis(a.leader);
        emit AuctionOpened(id, parcel, a.closesAt);
    }

    /// @notice A sealed bid: burned from your cGOLD purse as escrow (zero if you can't cover it), compared with FHE.gt.
    ///         Nobody sees any bid, not even the leading one, until the auction closes.
    function bid(uint256 id, externalEuint64 encAmount, bytes calldata inputProof) external {
        Auction storage a = _auctions[id];
        Farm storage f = _farms[msg.sender];
        if (id == 0 || id > auctionCount || block.timestamp >= a.closesAt) revert AuctionNotOpen(id);
        if (a.bidded[msg.sender]) revert AlreadyBid(id);
        if (f.phase == Phase.None) revert WrongPhase(Phase.Growing, f.phase);
        a.bidded[msg.sender] = true;
        euint64 amount = _charge(msg.sender, FHE.fromExternal(encAmount, inputProof));
        ebool better = FHE.gt(amount, a.highest);
        a.highest = FHE.select(better, amount, a.highest);
        a.leader = FHE.select(better, FHE.asEaddress(msg.sender), a.leader);
        a.bids[msg.sender] = amount;
        FHE.allowThis(amount);
        FHE.allow(amount, msg.sender);
        FHE.allowThis(a.highest);
        FHE.allowThis(a.leader);
        emit BidPlaced(id, msg.sender);
    }

    /// @notice After the deadline anyone can close the auction: only the winning bid and its bidder are revealed.
    function closeAuction(uint256 id) external {
        Auction storage a = _auctions[id];
        if (id == 0 || id > auctionCount || a.closed) revert AuctionNotOpen(id);
        if (block.timestamp < a.closesAt) revert AuctionStillOpen(id);
        a.closed = true;
        FHE.makePubliclyDecryptable(a.highest);
        FHE.makePubliclyDecryptable(a.leader);
        emit AuctionClosed(id);
    }

    function settleAuction(uint256 id, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        Auction storage a = _auctions[id];
        if (!a.closed || a.settled) revert AuctionNotOpen(id);
        FHE.checkSignatures(auctionHandles(id), abiEncodedCleartexts, decryptionProof);
        (uint64 highest, address leader) = abi.decode(abiEncodedCleartexts, (uint64, address));
        a.settled = true;
        a.winner = leader;
        a.winningBid = highest;
        if (leader != address(0)) {
            Farm storage w = _farms[leader];
            w.parcels[a.parcel] = FHE.asEbool(true);
            FHE.allowThis(w.parcels[a.parcel]);
            FHE.allow(w.parcels[a.parcel], leader);
        }
        emit AuctionSettled(id, leader, highest);
    }

    /// @notice Losing bidders take their sealed bid back once the auction is settled.
    function refund(uint256 id) external {
        Auction storage a = _auctions[id];
        if (!a.settled || !a.bidded[msg.sender] || a.refunded[msg.sender] || msg.sender == a.winner)
            revert NothingToRefund(id);
        a.refunded[msg.sender] = true;
        _pay(msg.sender, a.bids[msg.sender]);
    }

    // ---------------------------------------------------------------- views

    function phaseOf(address player) external view returns (Phase) {
        return _farms[player].phase;
    }

    function seasonOf(address player) external view returns (uint32 season, uint8 day, uint8 lastRaidDay) {
        Farm storage f = _farms[player];
        return (f.season, f.day, f.lastRaidDay);
    }

    function plantedDays(address player) external view returns (uint8[16] memory) {
        return _farms[player].planted;
    }

    function cropHandle(address player, uint8 bed) external view returns (euint8) {
        return _farms[player].crop[bed];
    }

    function defenseHandle(address player, uint8 bed) external view returns (euint8) {
        return _farms[player].defense[bed];
    }

    /// @notice The player's cGOLD balance handle; decrypt it against the `gold` token's address.
    function goldHandle(address player) external view returns (euint64) {
        return gold.confidentialBalanceOf(player);
    }

    function earningsHandle(address player) external view returns (euint64) {
        return _farms[player].earnings;
    }

    function parcelHandle(address player, uint8 parcel) external view returns (ebool) {
        return _farms[player].parcels[parcel];
    }

    function raidResult(address player, uint256 index) external view returns (euint8) {
        return _farms[player].raids[index];
    }

    function harvestValue(address player, uint256 index) external view returns (euint64) {
        return _farms[player].harvests[index];
    }

    function nightReport(address player, uint256 index) external view returns (uint8 bed, euint8 report) {
        Farm storage f = _farms[player];
        return (f.nightBeds[index], f.nights[index]);
    }

    /// @notice One raid of this season: the bed dug up, the outcome, and what was really sealed there (after any
    ///         theft). Public once the festival opens; before that only the raider reads the outcome, nobody the bed.
    struct RaidReplay {
        /// the rival player raided (address(0): a sealed neighbour's farm, `farm` 0-3)
        address rival;
        uint8 farm;
        uint8 bed;
        euint8 outcome;
        euint8 sealedCrop;
        euint8 sealedTrap;
    }

    /// @notice One night of this season: the bed a thief visited (255: nobody) and the encrypted report.
    struct NightReplay {
        uint8 thiefBed;
        euint8 report;
    }

    /// @notice This season's raids, for the festival replay.
    function raidReplay(address player) external view returns (RaidReplay[] memory raids) {
        Farm storage f = _farms[player];
        raids = new RaidReplay[](f.raids.length - f.raidsFrom);
        for (uint256 i = 0; i < raids.length; i++) {
            uint256 k = f.raidsFrom + i;
            SealedPlot storage p = _sealed[player][f.season][f.raidFarms[k]][f.raidBeds[k]];
            raids[i] = RaidReplay(f.raidRivals[k], f.raidFarms[k], f.raidBeds[k], f.raids[k], p.crop, p.defense);
        }
    }

    /// @notice Rival players' raids on your farm this season: who, which bed, the outcome, and your crop and trap at
    ///         that moment. You can decrypt them as they happen; everyone can after your festival.
    function visitReplay(address player) external view returns (Visit[] memory visits) {
        Visit[] storage all = _visits[player];
        uint256 from = _farms[player].visitsFrom;
        visits = new Visit[](all.length - from);
        for (uint256 i = 0; i < visits.length; i++) visits[i] = all[from + i];
    }

    /// @notice How many farmers ever started a season (read them with `players(i)`).
    function playerCount() external view returns (uint256) {
        return players.length;
    }

    /// @notice This season's nights, for the festival replay.
    function nightReplay(address player) external view returns (NightReplay[] memory nights) {
        Farm storage f = _farms[player];
        nights = new NightReplay[](f.nights.length - f.nightsFrom);
        for (uint256 i = 0; i < nights.length; i++) {
            nights[i] = NightReplay(f.nightBeds[f.nightsFrom + i], f.nights[f.nightsFrom + i]);
        }
    }

    function finalResult(address player) external view returns (uint32 season, uint64 earnings, bool golden) {
        Farm storage f = _farms[player];
        return (f.season, f.finalEarnings, f.finalGolden);
    }

    /// @notice What the festival decrypts and `finalize` checks: [earnings, goldenUsed].
    function seasonHandles(address player) public view returns (bytes32[] memory handles) {
        Farm storage f = _farms[player];
        handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(f.earnings);
        handles[1] = FHE.toBytes32(f.goldenUsed);
    }

    function auctionInfo(
        uint256 id
    )
        external
        view
        returns (uint8 parcel, uint32 closesAt, bool closed, bool settled, address winner, uint64 winningBid)
    {
        Auction storage a = _auctions[id];
        return (a.parcel, a.closesAt, a.closed, a.settled, a.winner, a.winningBid);
    }

    function bidHandle(uint256 id, address bidder) external view returns (euint64) {
        return _auctions[id].bids[bidder];
    }

    /// @notice What closing an auction decrypts and `settleAuction` checks: [highest bid, its bidder].
    function auctionHandles(uint256 id) public view returns (bytes32[] memory handles) {
        Auction storage a = _auctions[id];
        handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(a.highest);
        handles[1] = FHE.toBytes32(a.leader);
    }

    // -------------------------------------------------------------- helpers

    function _growing(address player) private view returns (Farm storage f) {
        f = _farms[player];
        if (f.phase != Phase.Growing) revert WrongPhase(Phase.Growing, f.phase);
    }

    /// @dev Market value of a crop: 80 / 140 / 600 gold, 0 for an empty bed.
    function _value(euint8 c) private returns (euint64) {
        return
            FHE.select(
                FHE.eq(c, CARROT),
                FHE.asEuint64(80),
                FHE.select(
                    FHE.eq(c, PUMPKIN),
                    FHE.asEuint64(140),
                    FHE.select(FHE.eq(c, GOLDEN), FHE.asEuint64(600), FHE.asEuint64(0))
                )
            );
    }
}
