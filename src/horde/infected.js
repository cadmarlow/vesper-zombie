// The lamp of the body camera burns pale things out: this darkens every dead
// body at once, torn ends included. Raise it if the lamp or the exposure of
// the game goes down.
export const SHADE = 0.42;
// How far the disease has gone, by kind of infected.
const LIVOR = { walker: 0.55, runner: 0.75, spitter: 0.8, wraith: 0.35 };

/**
 * The private decay of one body: two infected made from the same person never
 * look alike. Deterministic per network id, so every player of a co-op
 * session meets the same body.
 */
export function infect(uniforms, landmarks, type, random) {
  const { eyeL, eyeR } = landmarks || {};
  if (eyeL && eyeR) {
    const [left, right] = eyeL[0] > eyeR[0] ? [eyeL, eyeR] : [eyeR, eyeL];
    uniforms.wardEyes.value.set(left[0], left[1], right[0], right[1]);
  }
  const warm = random(14) - 0.5,
    pale = SHADE * (0.92 + random(18) * 0.16);
  uniforms.hordeTint.value.setRGB(
    pale * (1 + warm * 0.1),
    pale,
    pale * (0.98 - warm * 0.12),
  );
  uniforms.hordeBlood.value = 0.3 + random(15) * 0.4;
  uniforms.hordeDecay.value.set(
    random(17) * 60,
    (LIVOR[type] ?? 0.6) * (0.6 + random(19) * 0.7),
    0.35 + random(20) * 0.55,
    0.05 + random(21) * 0.22,
  );
  // A dead eye returns the beam; it never glows by itself.
  uniforms.hordeEye.value.setRGB(0.001, 0.001, 0.001);
}
