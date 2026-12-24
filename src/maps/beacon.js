import * as T from "three";
import { point } from "./motion.js";

/*
 * The extraction beacon. Its operator is dead and still keys the same three
 * letters, with or without current. When there is some, the lamp of the mast
 * repeats them. When somebody answers, his hand stops, and the lamp turns.
 */
const { clamp, damp, smoothstep } = T.MathUtils;

/** Length of a dot, in seconds: a second never holds three whole flashes. */
const UNIT = 0.24;
/** When his key goes down and up, in dots, and when he starts again. */
const KEYED = [];
let word = 0;
for (const letter of ["...", "---", "..."]) {
  for (const sign of letter) {
    const long = sign === "." ? 1 : 3;
    KEYED.push([word, word + long]);
    word += long + 1;
  }
  word += 2;
}
const AGAIN = word + 6;

/** Is his key down at this moment? */
export function keyed(time) {
  const t = (time / UNIT) % AGAIN;
  return KEYED.some(([down, up]) => t >= down && t < up);
}

/** Turns of the lamp in a second once it is called, and how far down it looks. */
const TURN = 0.42,
  TILT = 0.075;
const AMBER = new T.Color(1, 0.42, 0.1);
const aim = new T.Vector3(),
  eye = new T.Vector3(),
  to = new T.Vector3();

/** How much of its beam hangs in the mist. */
const HAZE = 190;
/** The beam of the turning lamp, for world.torches. */
const beamOf = (color, position) => ({
  position,
  aim: new T.Vector3(),
  color,
  intensity: 0,
  distance: 34,
  decay: 1.2,
  angle: 0.2,
  range: 6,
  haze: HAZE,
  glare: 0.005,
});

/** How far a beam gets before a wall, to half a metre. */
function carries({ position, distance }, clear) {
  let near = 0,
    far = distance * 0.8;
  for (let i = 0; i < 6; i++) {
    const middle = (near + far) / 2;
    if (clear(position, to.copy(position).addScaledVector(aim, middle)))
      near = middle;
    else far = middle;
  }
  return near;
}

/** What its lamp sheds, in the haze and on whoever lies before the set. */
function shine(machine, lamp, { live, dt, viewer, torches, clear }, spun) {
  const { state, root, light } = machine,
    heading = root.rotation.y + state.turn * Math.PI * 2;
  aim.set(Math.sin(heading), -TILT, Math.cos(heading)).normalize();
  (lamp.from ??= new T.Vector3())
    .copy(lamp.position)
    .addScaledVector(aim, 0.38);
  // Whoever it turns to sees it flare, the others the glow of its glass.
  const across = viewer
    ? eye.subVectors(viewer.position, lamp.position).normalize().dot(aim)
    : 0;
  lamp.halo =
    machine.halo * (1 - spun + spun * (0.35 + 2 * Math.max(0, across) ** 12));

  // The beam only exists while it turns, after those of the players.
  const beam = (machine.beam ??= beamOf(light, lamp.position)),
    at = torches.indexOf(beam);
  beam.intensity = live * spun ** 2 * 62;
  if (beam.intensity > 0.5) {
    if (at < 0) torches.push(beam);
    beam.aim.copy(aim);
    // It is seen from outside: whoever stands in it must still see.
    beam.haze = HAZE * (1 - 0.8 * smoothstep(across, 0.9, 0.985));
    state.gauge = (state.gauge ?? 0) - dt;
    if (state.gauge <= 0) {
      state.gauge = 0.05;
      state.reach = carries(beam, clear);
    }
    beam.range = damp(beam.range, Math.max(1, state.reach + 0.6), 26, dt);
  } else if (at >= 0) torches.splice(at, 1);
}

/** Wind in the aerial, and the handset at the end of its cord. */
function sway({ parts, state }, dt, time, spun) {
  const gust = Math.sin(time * 0.53) * Math.sin(time * 0.19 + 1);
  parts.whip.rotation.x = 0.014 * Math.sin(time * 1.9) + 0.016 * gust;
  parts.whip.rotation.z =
    0.02 * Math.sin(time * 1.37 + 2) +
    0.03 * gust +
    0.004 * spun * Math.sin(time * 23);
  state.swing ??= 0.05;
  state.rate = (state.rate ?? 0) + (0.5 * gust - 21 * state.swing) * dt;
  state.rate *= Math.exp(-0.35 * dt);
  state.swing = clamp(state.swing + state.rate * dt, -0.05, 0.5);
  parts.receiver.rotation.set(
    0.06 * Math.sin(time * 0.7) + state.swing,
    0.5 * Math.sin(time * 0.27),
    -state.swing * 0.5,
  );
}

/**
 * `calling`: the seconds before somebody comes, null as long as nobody was
 * asked to. `torches`: the beams of the level, `clear(from, to)`: does one get
 * through?
 */
export function updateBeacon(machine, how) {
  const { live, dt, time, away, use, calling, decor, say } = how,
    { parts, state } = machine,
    called = calling !== null && live > 0.5;
  if (called && !state.called) {
    say("slam", { gain: 0.35, rate: 1.9, echo: 0.3 });
    say("gear", { gain: 0.6, rate: 0.9, echo: 0.4 });
    state.voice = time + 1.6;
  }
  state.called = called;

  // He hears the answer before anybody else does.
  const down = !called && keyed(time);
  if (down && !state.down && away < 10)
    say("knock", { gain: 0.11, rate: 3.4, echo: 0.1 });
  state.down = down;
  parts.hand.rotation.x = damp(
    parts.hand.rotation.x,
    called ? -0.24 : down ? 0 : -0.085,
    called ? 1.6 : 42,
    dt,
  );

  // The lamp: a filament that takes its time to redden and to go out.
  state.gain = damp(
    state.gain ?? 0,
    called || down ? 1 : 0,
    down ? 30 : called ? 3 : 13,
    dt,
  );
  state.speed = damp(state.speed ?? 0, called ? TURN : 0, 1.1, dt);
  state.turn = ((state.turn ?? 0) + state.speed * dt) % 1;
  const spun = state.speed / TURN;
  parts.mirror.rotation.y = state.turn * Math.PI * 2;
  state.hum = live * (0.35 + 0.3 * spun);
  shine(machine, use.lamp, how, spun);

  // Nobody turns the crank.
  const turns = Math.floor((state.wound ??= 2.6) / (Math.PI * 2));
  state.crank = damp(state.crank ?? 0, called ? 7.5 : 0, 1.4, dt);
  state.wound += state.crank * dt;
  if (Math.floor(state.wound / (Math.PI * 2)) > turns)
    say("gear", { gain: 0.16, rate: 1.5, echo: 0.2 });
  parts.crank.rotation.x = -state.wound;

  // The signal answers his key, then it climbs with whoever is coming.
  const noise = 0.03 * Math.sin(time * 7.3) + 0.02 * Math.sin(time * 17.1),
    signal = called
      ? 0.3 + 0.66 * (1 - clamp(calling / 20, 0, 1)) + noise * 1.6
      : 0.1 + (down ? 0.13 : 0) + noise;
  point(parts.needle, live * signal, dt, called ? 4 : 16);
  decor.glow(
    parts.dial,
    AMBER,
    live * (0.5 + 0.25 * spun + 0.02 * Math.sin(time * 31)),
  );
  sway(machine, dt, time, spun);

  // Somebody is at the other end.
  state.voice ??= time + 6;
  if (time > state.voice) {
    const close = 1 - smoothstep(away, 1.4, called ? 9 : 4.5);
    state.voice = time + (called ? 2.6 : 11) * (0.7 + Math.random() * 0.9);
    if (close > 0) {
      say(called && Math.random() < 0.4 ? "breath" : "whisper", {
        gain: (called ? 0.55 : 0.3) * close,
        rate: 0.8 + Math.random() * 0.25,
        echo: 0.1,
      });
      state.rate += 0.25 * close;
    }
  }
}
