import { SERUM } from "../content/services.js";

// What a dose of serum does to whoever takes it: flesh closes over a couple of
// seconds, and for a while pain is something that happens to somebody else.
// Each player works out their own, like the rest of their health.

/** Nothing to sell to somebody who is whole. */
export const whole = ({ health, maxHealth }) => health >= maxHealth;

/** The thumb has gone down. */
export function inject({ player, time }) {
  player.mending = SERUM.mends;
  player.numb = time + SERUM.numb;
}

/** One frame of it. A blow taken meanwhile still counts. */
export function mend({ player: p }, dt) {
  if (!(p.mending > 0)) return;
  const spent = Math.min(dt, p.mending);
  p.mending -= spent;
  p.health = Math.min(
    p.maxHealth,
    p.health + (p.maxHealth * spent) / SERUM.mends,
  );
  if (whole(p)) p.mending = 0;
}

/** Seconds left of it, for the display. */
export const numbness = ({ player, time }) =>
  Math.max(0, Math.ceil((player.numb || 0) - time));

/** The share of a blow that gets through. */
export const felt = ({ player, time }) =>
  time < (player.numb || 0) ? SERUM.felt : 1;

export function wearOff(player) {
  player.mending = player.numb = 0;
}
