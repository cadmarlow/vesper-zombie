import { newWeapon, reloadWeapon } from "../logic.js";

// On the ground a player still has one weapon, and the magazine that is in it.
// Everything else stays where it fell until somebody helps them up.

const rounds = (weapon) => (weapon ? weapon.ammo + weapon.reserve : 0);

/**
 * Leaves a single weapon in hand, with a single magazine: the one that was
 * there, else the other one, else the pistol nobody ever drops.
 */
export function drawLast(run) {
  if (run.carried) return;
  const inHand = run.weapons[run.slot],
    own = rounds(inHand) ? inHand : (run.weapons.find(rounds) ?? null);
  // The last magazine goes in before the pouch is out of reach.
  if (own) reloadWeapon(own);
  run.carried = { weapons: run.weapons, slot: run.slot, own };
  run.weapons = [{ ...(own ?? newWeapon("vigil")), reserve: 0 }];
  run.slot = 0;
}

/** Back on their feet, everything is theirs again, minus what they shot. */
export function takeBack(run) {
  const { carried } = run;
  if (!carried) return;
  const { weapons, own } = carried;
  if (own) own.ammo = run.weapons[0].ammo;
  run.carried = null;
  run.weapons = weapons;
  run.slot = own
    ? weapons.indexOf(own)
    : Math.min(carried.slot, weapons.length - 1);
}

/** What the player owns, whatever they can reach right now. */
export const belongings = (run) => run.carried?.weapons ?? run.weapons;
