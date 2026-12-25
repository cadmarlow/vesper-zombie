// What a player can still do, asked in one place. On their feet they can do
// everything; struck down they crawl and empty one last magazine; taken by a
// grave, or out until the next wave, nothing.

/** On their feet: whatever takes two hands, a reload, a purchase, a grenade. */
export const standing = (run) => !run.downed && !run.burial;
/** Able to pull a trigger, standing or on the ground. */
export const armed = (run) => !run.burial && !run.eliminated;
/** On the ground, still fighting. */
export const crawling = (run) => !!run.downed && armed(run);

/**
 * The world goes on. Alone, the menu stops it; in a team it only stops once
 * everybody has opened theirs.
 */
export const running = (run) =>
  run.state === "playing" ||
  (run.state === "paused" && !!run.session && !run.session.frozen);
/** Seconds a body left behind a menu is still a prey like another. */
const SHELTER = 3;
/**
 * Behind their menu for a while: the horde has lost interest. Not for ever
 * when nobody else is left to stand up to it (see Session.watch).
 */
export const aside = (run) =>
  run.state === "paused" &&
  run.time - (run.pausedAt ?? run.time) >= SHELTER &&
  !run.session?.deserted;
