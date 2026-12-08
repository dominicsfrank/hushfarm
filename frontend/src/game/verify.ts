/**
 * The festival's checks: after a season is publicly decrypted, each raid and night is recomputed from its inputs with
 * HushfarmGame.sol's rules and compared with the outcome the contract recorded. Pure, so it is tested on its own.
 */

/** Raid outcome codes, as in the contract: 0 empty bed, 1..3 that crop stolen, then a dog, a scarecrow, a decoy. */
export const RAID_CAUGHT = 4;
export const RAID_SCARED = 5;
export const RAID_DECOY = 6;
/** Night report codes: 0 nothing taken, 1 scared off, 2 fooled, 10 + the crop taken. */
export const NIGHT_SCARED = 1;
export const NIGHT_DECOY = 2;
export const NIGHT_STOLEN = 10;

/** raid() and raidPlayer(): a guard dog catches the raider, a scarecrow scares them, a decoy fools them, else the crop. */
export const raidOutcome = (crop: number, trap: number) => (trap === 2 ? RAID_CAUGHT : trap === 1 ? RAID_SCARED : trap === 3 ? RAID_DECOY : crop);

/** A raid checks out when its outcome is what the rule gives for the crop and trap sealed on that bed. */
export const raidMatches = (r: { crop: number; trap: number; outcome: number }) => r.outcome === raidOutcome(r.crop, r.trap);

/** endDay(): a scarecrow or a dog scares the thief off, a decoy fools them, else they take the crop (or nothing). */
export const nightReport = (crop: number, trap: number) =>
  trap === 1 || trap === 2 ? NIGHT_SCARED : trap === 3 ? NIGHT_DECOY : crop ? NIGHT_STOLEN + crop : 0;

/**
 * A night checks out against the trap on that bed at the festival. The crop that night isn't kept (it may have been
 * harvested since), so with no trap any "nothing" or "crop taken" report agrees; a trap moved after that night shows ✗.
 */
export const nightMatches = (trap: number, report: number) =>
  trap ? report === nightReport(0, trap) : report === 0 || (report > NIGHT_STOLEN && report <= NIGHT_STOLEN + 3);
