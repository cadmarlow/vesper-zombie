// What the hands take from a machine, and when. The visual and gameplay clocks
// share these contact markers, in seconds from the purchase.

/** A tonic: a bottle, its cap, two gulps. */
export const TONIC = {
  duration: 2.75,
  lower: 0.22,
  grasp: 0.48,
  // The wax gives way, then the cork.
  crack: 0.7,
  open: 0.91,
  consume: 1.52,
  secondSip: 1.78,
  breathe: 2.02,
  // It leaves the hand; it breaks somewhere on the left.
  toss: 2.13,
  recover: 2.3,
  shatter: 2.62,
};

/** What the aid posts sell, and `run.tonic.kind` while it is being taken. */
export const REMEDY = "serum";
/**
 * A syringe of serum: out of its rack, uncapped, purged of its air, driven into
 * the forearm; a little blood comes up, then all goes down.
 */
export const SERUM = {
  duration: 3.24,
  lower: 0.22,
  grasp: 0.34,
  uncap: 0.74,
  purge: 1.0,
  prick: 1.46,
  // The thumb draws back: the needle is where it should be.
  flash: 1.56,
  consume: 1.8,
  pressed: 2.36,
  pull: 2.5,
  toss: 2.68,
  recover: 2.86,
  shatter: 3.14,
  /** Seconds the body takes to come back from nothing, from the push on. */
  mends: 2.6,
  /** For how long blows are dulled afterwards, and what is left of them. */
  numb: 20,
  felt: 0.65,
};
