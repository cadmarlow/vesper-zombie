import * as T from "three";
import { Billboards, grainTexture } from "./billboards.js";
import { RELIQUARY } from "./content/reliquary.js";
import { WEAPONS } from "./content/weapons.js";
import { ADDED } from "./effects/added.js";

/*
 * The Reliquary: somebody lies in it, and he gives. Lengths are metres in the
 * frame of the chest, x to the right of whoever faces it, z toward him. They
 * repeat what scripts/decor/machines/chest.py has drawn.
 */
const { damp, lerp, smoothstep } = T.MathUtils;
const smooth = (a, b, x) => smoothstep(x, a, b);
const TAU = Math.PI * 2,
  UP = new T.Vector3(0, 1, 0);

/** Angles of the lid: with fingers under it, and thrown open. */
const AJAR = 0.021,
  WIDE = 1.72;
/** Seconds from the payment: struck from below, thrown, stopped. */
const LEAP = 0.22,
  THROW = 0.42,
  STOP = 0.96;
/** Seconds from the end: the lid is let go, and shut. */
const LOOSE = 0.1,
  SHUT = 0.56;
/** Level of the earth, height of a weapon held out, how deep it came from. */
const SOIL = 0.905,
  HELD = 1.57,
  DEPTH = 0.86;
/** It lies on its side a little: upright, steel throws the torch right back. */
const LEAN = 0.36;
/** Where the arms come out of the earth: the two that give… */
const GIVERS = [
  ["left", -0.36, -0.09],
  ["right", 0.5, -0.09],
];
/** …and those that beg: [part, x, z, yaw, seconds after the first]. */
const BEGGARS = [
  ["clutch", -0.8, -0.16, 0.35, 0],
  ["grope", 0.9, -0.02, -0.45, 0.16],
  ["grab", 0.1, -0.26, 0.15, 0.34],
  ["scratch", -0.12, 0.2, -0.5, 0.5],
];
const CROWD = { ÉPIQUE: 2, LÉGENDAIRE: 4 };
/** Foot of each flame, from the left. They go out one by one: his patience. */
const WICKS = [
  0.082, 0.12, 0.058, 0.098, 0.138, 0.086, 0.064, 0.126, 0.074,
].map((wax, i) => [(i - 4) * 0.2, 0.922 + wax, 0.752]);
const FIRST_FLAME = 5;
const { drawDuration: DRAW, offerDuration: OFFER } = RELIQUARY;
const REST = new T.Color(0xa6c79a),
  WARM = new T.Color(0xffa64d);
const MOTES = 90;

/**
 * Dust hanging where the light gets out: [foot, half of its width, how far it
 * is thrown, how much wider it ends]. Shut, then open.
 */
const LEAKS = [
  [[0.34, 1.24, 0.33], [0.13, 0, 0], [0.04, 1.9, 0.3], 2.4],
  [[0.34, 1.24, 0.33], [0.02, -0.045, 0.1], [0.04, 1.9, 0.3], 3],
  [[0.34, 1.24, 0.33], [0.09, 0.03, -0.07], [0.04, 1.9, 0.3], 2.6],
  [[-0.46, 1.06, 0.665], [0.42, 0, 0], [0, -0.12, 0.4], 1.1],
  [[0.46, 1.06, 0.665], [0.42, 0, 0], [0, -0.12, 0.4], 1.1],
];
const SHAFTS = [
  [[-0.36, 0.88, -0.1], [0.07, 0, 0.02], [-0.16, 1.55, -0.12], 5.5],
  [[0.5, 0.88, -0.1], [0.07, 0, -0.02], [0.18, 1.5, -0.1], 5.5],
  [[-0.8, 0.88, -0.2], [0.06, 0, 0.03], [-0.3, 1.25, -0.05], 6],
  [[0.9, 0.88, -0.06], [0.06, 0, -0.04], [0.3, 1.3, -0.12], 6],
  [[0.08, 0.88, -0.26], [0.1, 0, 0.02], [0.05, 1.45, -0.12], 5],
  [[-0.1, 0.88, -0.14], [0.09, 0, -0.03], [-0.05, 1.3, -0.16], 5],
  [[-1.1, 0.88, 0.02], [0.02, 0, 0.07], [-0.22, 1, -0.05], 5],
  [[0.24, 0.88, -0.2], [0.02, 0, 0.08], [0.06, 1.25, -0.14], 5],
  [[-0.55, 0.88, -0.3], [0.02, 0, 0.07], [-0.14, 1.15, -0.1], 5],
];

/** Sheets of lit dust. Translated in src/gpu/effects.js. */
function dust(list) {
  const position = [],
    uv = [],
    index = [],
    ROWS = 3;
  for (const [foot, half, way, flare] of list) {
    const first = position.length / 3;
    for (let row = 0; row <= ROWS; row++) {
      const k = row / ROWS,
        wide = 1 + (flare - 1) * k;
      for (const side of [-1, 1]) {
        position.push(
          ...foot.map((v, i) => v + way[i] * k + half[i] * wide * side),
        );
        uv.push((side + 1) / 2, k);
      }
      const a = first + row * 2;
      if (row < ROWS) index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    ...ADDED,
    uniforms: {
      time: { value: 0 },
      power: { value: 0 },
      tint: { value: new T.Color() },
    },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 vUv; uniform float time,power; uniform vec3 tint;
      void main(){
        vec2 at=clamp(vUv,0.,1.);
        float edge=1.-abs(at.x*2.-1.);
        float rays=.55+.45*sin(at.x*19.+time*.17)*sin(at.x*8.3-time*.11);
        float smoke=.78+.22*sin(at.x*2.+at.y*3.-time*.4);
        float fade=smoothstep(0.,.16,at.y)*pow(1.-at.y,1.5)/(1.+1.5*at.y);
        gl_FragColor=vec4(tint,edge*edge*(3.-2.*edge)*rays*smoke*fade*power);
      }`,
  });
  material.userData.effect = "veil";
  const mesh = new T.Mesh(geometry, material);
  mesh.renderOrder = 2;
  return mesh;
}

/** Nine flames in one draw, each with a size and a flicker of its own. */
function kindle(flames) {
  const [mesh] = flames.children;
  if (!mesh) return null;
  const one = mesh.geometry,
    { count } = one.attributes.position,
    { index } = one,
    n = WICKS.length;
  const position = new Float32Array(count * n * 3),
    flame = new Float32Array(count * n * 2),
    order = new Uint16Array(index.count * n);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < count; i++) {
      flame[(k * count + i) * 2] = one.attributes.flame.getX(i);
      flame[(k * count + i) * 2 + 1] = (k * 0.618034) % 1;
    }
    for (let i = 0; i < index.count; i++)
      order[k * index.count + i] = index.getX(i) + k * count;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  geometry.setAttribute("flame", new T.BufferAttribute(flame, 2));
  geometry.setIndex(new T.BufferAttribute(order, 1));
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0.75), 1.1);
  mesh.geometry = geometry;
  const shape = Array.from({ length: count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(one.attributes.position, i),
  );
  return { mesh, shape, size: new Float32Array(n) };
}
function burn({ mesh, shape, size }) {
  const { position } = mesh.geometry.attributes;
  mesh.visible = size.some((s) => s > 0.02);
  if (!mesh.visible) return;
  WICKS.forEach(([x, y, z], k) =>
    shape.forEach((v, i) => {
      // A tall flame is thin: air feeds it from the sides.
      const wide = Math.min(size[k], 0.7 + 0.3 * size[k]);
      position.setXYZ(
        k * shape.length + i,
        x + v.x * wide,
        y + v.y * size[k],
        z + v.z * wide,
      );
    }),
  );
  position.needsUpdate = true;
}

/** What createMachine() left loose is put together, the lid on its hinges. */
export function createReliquary(machine, root, { decor }) {
  const { parts, state } = machine,
    { lid } = parts,
    hasps = [parts.haspLeft, parts.haspRight],
    seals = [parts.sealLeft, parts.sealRight],
    at = (x, y, z) => root.localToWorld(new T.Vector3(x, y, z));
  lid.add(parts.roof, ...hasps);
  seals.forEach((seal, i) => hasps[i].add(seal));
  decor.light(parts.flames);
  const leaks = dust(LEAKS),
    shafts = dust(SHAFTS),
    motes = new Billboards(MOTES, { map: grainTexture() });
  root.add(leaks, shafts, motes);
  Object.assign(state, {
    hasps,
    seals,
    /** Its light: under the shut lid, then among the arms. */
    inside: at(0, 1, 0.05),
    among: at(0.06, 1.17, -0.2),
    leaks,
    shafts,
    motes,
    fire: kindle(parts.flames),
    /** Turn of the wheel, radians, and its speed. */
    turn: 0,
    spin: 0,
    /** Seconds of the ritual, the offer included, on the clock of this page. */
    clock: 0,
    /** The last frame: seconds of the draw, tick, height of the weapon, lid. */
    elapsed: 0,
    cycle: -1,
    tick: 9,
    lift: 0,
    angle: 0,
    /** Seconds since the ritual ended. */
    ended: Infinity,
    /** How far the lid is held up by fingers, and how far these are out. */
    ajar: 0,
    grip: 0,
    shy: true,
    nextKnock: 12,
    knock: 9,
    breath: 0,
    color: REST.clone(),
    flame: WARM.clone(),
    /** Under the fore-end, under the stock: [x, y] from the weapon's middle. */
    grips: [
      [-0.28, -0.03],
      [0.55, -0.13],
    ],
  });
}

const corner = new T.Vector3(),
  frame = new T.Matrix4();

/** Where two hands can carry a weapon from below. Its muzzle is at -x. */
function gripsOf(display) {
  const { userData } = display;
  if (userData.grips) return userData.grips;
  const points = [];
  display.updateWorldMatrix(true, true);
  const inverse = display.matrixWorld.clone().invert();
  display.traverse((o) => {
    const position = o.isMesh && o.visible && o.geometry.attributes.position;
    if (!position) return;
    frame.multiplyMatrices(inverse, o.matrixWorld);
    for (let i = 0; i < position.count; i += 3) {
      corner.fromBufferAttribute(position, i).applyMatrix4(frame);
      points.push([corner.z, corner.y]);
    }
  });
  const s = display.scale.x,
    long = points.reduce((most, [z]) => Math.max(most, Math.abs(z)), 0) * 2;
  // Under the barrel and under the stock: never where a magazine hangs.
  const under = (from, to) => {
    let best = [((from + to) / 2) * long, -0.05];
    for (let at = from, high = -Infinity; at <= to; at += 0.02) {
      let low = Infinity;
      for (const [z, y] of points)
        if (Math.abs(z - at * long) < long * 0.04) low = Math.min(low, y);
      if (low === Infinity || low < high + 0.004) continue;
      high = low;
      best = [at * long, low];
    }
    return best.map((v) => v * s);
  };
  return (userData.grips = [under(-0.36, -0.2), under(0.3, 0.42)]);
}

/**
 * A guest is told of the ritual twenty times a second, and the lid flies open
 * in half of one: his own clock runs in between.
 */
function tell(state, { offered, timer = 0, offerTimer }, dt) {
  const told = offered ? DRAW + OFFER - offerTimer : DRAW - timer,
    late = told - state.clock - dt;
  // Far off, he has just come, or somebody has paid again.
  if (Math.abs(late) > 0.5) return told;
  return state.clock + Math.max(0, dt + late * Math.min(1, dt * 5));
}

/** Angle of the lid while somebody pays. */
function thrown(t) {
  if (t < LEAP) return 0;
  if (t < THROW)
    return 0.13 * Math.sin(((t - LEAP) / (THROW - LEAP)) * Math.PI);
  const late = t - STOP;
  return late < 0
    ? WIDE * ((t - THROW) / (STOP - THROW)) ** 1.9
    : WIDE - 0.1 * Math.exp(-late * 6) * Math.abs(Math.sin(late * 10));
}
/** And once nothing holds it any more. */
function falling(t) {
  const late = t - SHUT;
  if (late > 0)
    return 0.05 * Math.exp(-late * 9) * Math.abs(Math.sin(late * 16));
  return WIDE * (1 - Math.max(0, (t - LOOSE) / (SHUT - LOOSE)) ** 2.6);
}

/**
 * How high the arms are, 0 to 1. `left`: seconds of the offer still to come,
 * `since`: seconds since he answered, `tick`: since the last draw.
 */
function height({ offered, busy, elapsed, since, left, tick, from, ended }) {
  if (offered) {
    const thrust =
      lerp(0.56, 1, smooth(0, 0.2, since)) +
      0.07 * Math.exp(-since * 5) * Math.sin(Math.min(since * 9, Math.PI));
    // He tires, then takes back what nobody wanted.
    const tired = 0.1 * (1 - smooth(1, 4.5, left));
    return (thrust - tired) * (1 - Math.max(0, 1 - left / 0.85) ** 2);
  }
  if (!busy) return from * (1 - smooth(0.02, 0.32, ended));
  const risen = smooth(0.8, 1.2, elapsed),
    weak = smooth(4.16, 4.7, elapsed);
  return risen * (0.84 - 0.28 * weak) - 0.09 * risen * Math.exp(-tick * 20);
}

const top = new T.Vector3(),
  way = new T.Vector3(),
  hold = new T.Vector3(),
  target = new T.Color();

/** The two arms, and the weapon that lies in their hands. */
function give(machine, display, lift, time, dt) {
  const { parts, state } = machine;
  if (display) {
    const wanted = gripsOf(display);
    state.grips.forEach((grip, i) => {
      grip[0] = damp(grip[0], wanted[i][0], 26, dt);
      grip[1] = damp(grip[1], wanted[i][1], 26, dt);
    });
  }
  const shown = lift > 0.015,
    // Old muscles: they never hold still.
    sway = 0.012 * Math.sin(time * 1.3) + 0.0016 * Math.sin(time * 41);
  hold.set(0, 0, 0);
  GIVERS.forEach(([name, x, z], i) => {
    const arm = parts[name];
    arm.visible = shown;
    const [along, under] = state.grips[i];
    top.set(along, HELD + under * Math.cos(LEAN), under * Math.sin(LEAN));
    way.set(top.x - x, top.y - SOIL, top.z - z).normalize();
    const sunk = (1 - lift) * DEPTH - sway;
    arm.position.copy(top).addScaledVector(way, -sunk);
    arm.quaternion.setFromUnitVectors(UP, way);
    hold.addScaledVector(way, -sunk / 2);
  });
  if (!display) return;
  display.visible = shown;
  display.position.set(hold.x, HELD + hold.y, hold.z);
  display.rotation.set(
    LEAN + 0.03 * Math.sin(time * 0.9),
    Math.PI / 2 + 0.04 * Math.sin(time * 0.7),
    0.02 * Math.sin(time * 1.1),
  );
}

/** Those who want it as well. */
function beg(parts, crowd, since, left, time) {
  BEGGARS.forEach(([name, x, z, yaw, delay], i) => {
    const arm = parts[name],
      out =
        i < crowd
          ? smooth(0.12, 0.42, since - delay) * smooth(0.2, 1.1, left)
          : 0;
    arm.visible = out > 0.01;
    if (!arm.visible) return;
    const lunge = Math.max(0, Math.sin(time * 1.9 + i * 2.1)) ** 5;
    arm.position.set(x, SOIL - 0.6 * (1 - out) + 0.07 * lunge, z);
    arm.rotation.set(
      0.1 * Math.sin(time * 1.7 + i * 1.7) + 0.12 * lunge,
      yaw + 0.3 * Math.sin(time * 0.9 + i * 2.6),
      0.12 * Math.sin(time * 1.3 + i * 4.1),
    );
  });
}

/** Dust that climbs in the light, out of wherever this gets out. */
function rise({ motes, color }, count, open, power, time) {
  motes.count = count;
  motes.face();
  for (let i = 0; i < count; i++) {
    const a = (i * 0.618034) % 1,
      b = (i * 0.754878) % 1,
      c = (i * 0.56984) % 1,
      life = (b + time * (0.05 + c * 0.07)) % 1;
    // Shut, only the hole in the roof lets it go.
    const shut = i % 3 && open < 0.5;
    const x = open < 0.5 ? 0.34 + (a - 0.5) * 0.26 : (a - 0.5) * 2.3,
      z = open < 0.5 ? 0.36 + (c - 0.5) * 0.2 : (c - 0.5) * 0.9,
      y = open < 0.5 ? 1.26 + life * 0.9 : SOIL + life * 1.25;
    const shine = shut ? 0 : Math.sin(life * Math.PI) * power;
    motes.set(
      i,
      x + 0.07 * Math.sin(time * 0.6 + i),
      y,
      z + 0.06 * Math.cos(time * 0.5 + i * 1.7),
      shine ? 0.004 + c * 0.009 : 0,
      color.r * shine,
      color.g * shine,
      color.b * shine,
    );
  }
  motes.commit();
}

/** The crowned skull is at the top when nobody plays. */
function turnWheel(state, { busy, cycle, offered, rarity, elapsed }, dt) {
  const NOTCH = TAU / 8;
  if (!busy) {
    const home = Math.ceil(state.turn / TAU - 0.02) * TAU;
    state.turn = Math.min(home, state.turn + dt * 1.6);
    state.spin = 0;
    if (state.turn === home) state.turn = 0;
    return;
  }
  // One notch for each draw, then it hangs between two: the crown, or not.
  const last = offered
      ? rarity === "LÉGENDAIRE"
        ? 1
        : 0
      : 0.5 * smooth(4.2, 4.78, elapsed),
    aim = (cycle + 1 + last) * NOTCH;
  for (let left = dt; left > 0; left -= 0.008) {
    const step = Math.min(left, 0.008);
    state.spin += ((aim - state.turn) * 1500 - state.spin * 32) * step;
    state.turn += state.spin * step;
  }
}

/** Alone, whoever lies there tries the lid. Watched too closely, he waits. */
function stir(machine, { away, dt, time, say, burst }) {
  const { state } = machine;
  if (away < 4.2) state.shy = true;
  else if (away > 8 && state.ended > 7) state.shy = false;
  const { shy } = state,
    held = state.ajar;
  if (shy) {
    if (state.grip > 0.6) say("scrape", { gain: 0.35, rate: 1.6, echo: 0.3 });
    state.grip = state.grip > 0.6 ? 0.6 : Math.max(0, state.grip - dt * 5);
    if (state.grip < 0.2) state.ajar = Math.max(0, state.ajar - dt * 0.24);
    if (held && !state.ajar) {
      say("thud", { gain: 0.55, rate: 1.25, echo: 0.6 });
      burst(-0.5, 1.03, 0.7, { power: 0.35 });
      burst(0.6, 1.03, 0.7, { power: 0.35 });
      state.nextKnock = time + 9 + Math.random() * 12;
    }
  } else {
    if (!held) say("creak", { gain: 0.4, rate: 0.7, echo: 0.6 });
    state.ajar = Math.min(AJAR, state.ajar + dt * 0.012);
    if (state.ajar === AJAR) state.grip = damp(state.grip, 1, 1.6, dt);
  }
  // Three knocks from below, and the lid jumps with each of them.
  if (time > state.nextKnock && !held && away < 18 && state.ended > 4) {
    state.nextKnock = time + 16 + Math.random() * 26;
    state.knock = 0;
    for (const delay of [0, 0.34, 0.6])
      say("knock", { gain: 0.6, rate: 0.62, delay, echo: 0.6 });
  } else state.knock += dt;
  const jump = [0, 0.34, 0.6].reduce(
    (sum, at) =>
      state.knock > at
        ? sum + Math.exp(-(state.knock - at) * 26) * (state.knock - at)
        : sum,
    0,
  );
  return state.ajar + jump * 0.75;
}

/**
 * One frame. `use`: the state shared by the players (busy, timer, offered,
 * offerTimer, cycle), `away`: how far the wearer is, `burst`: earth thrown up
 * at a point of the chest.
 */
export function updateReliquary(machine, how) {
  const { parts, state, light, home } = machine,
    { use, dt, time, say, burst, quality, decor } = how,
    { busy, offered, cycle = -1, display } = use;
  state.clock = busy ? tell(state, use, dt) : 0;
  const elapsed = Math.min(DRAW, state.clock),
    since = offered ? Math.max(0, state.clock - DRAW) : 0,
    left = offered ? OFFER - since : 0,
    rarity = WEAPONS[offered]?.rarity;
  // Somebody who joins in the middle has missed the noise.
  const passed = (t) =>
    state.elapsed < t && elapsed >= t && elapsed - state.elapsed < 0.5;

  if (busy) {
    if (state.ended) {
      state.ended = 0;
      state.turn -= Math.round(state.turn / TAU) * TAU;
      state.ajar = state.grip = 0;
      state.shy = true;
    }
  } else {
    if (state.elapsed) {
      state.from = state.lift;
      state.ended = 0;
    }
    if (state.ended < SHUT && state.ended + dt >= SHUT) {
      say("slam", { gain: 0.9, rate: 0.8, echo: 0.8 });
      for (const x of [-0.95, -0.1, 0.8]) burst(x, 1.04, 0.72, { power: 0.8 });
    }
    state.ended += dt;
  }
  if (cycle !== state.cycle) {
    state.cycle = cycle;
    state.tick = 0;
    if (busy && cycle >= 0)
      say("knock", { gain: 0.22, rate: 2.1, delay: 0.03, echo: 0.3 });
  } else state.tick += dt;

  // ------------------------------------------------------------------- lid
  const angle = busy
      ? // Whoever pays at once finds it still falling.
        Math.max(thrown(elapsed), state.angle - dt * 7)
      : state.ended < 2
        ? falling(state.ended)
        : stir(machine, how),
    open = angle / WIDE;
  state.angle = angle;
  parts.lid.rotation.x = -angle;
  if (passed(0.05)) say("chain", { gain: 0.6, rate: 1.2, echo: 0.4 });
  // Whoever sealed it is not there to do it again.
  if (elapsed > 0.1 && state.seals[0].visible) {
    for (const seal of state.seals) seal.visible = false;
    if (passed(0.1))
      for (const x of [-0.91, 0.91])
        burst(x, 0.97, 0.72, { matter: "flesh", power: 0.6, fragment: true });
  }
  if (passed(LEAP)) {
    say("thud", { gain: 1, rate: 0.8, echo: 0.8 });
    for (const x of [-0.6, 0.5]) burst(x, 1.06, 0.72, { power: 0.8 });
  }
  if (passed(THROW)) say("creak", { gain: 0.8, rate: 0.75, echo: 0.6 });
  if (passed(STOP)) say("slam", { gain: 0.6, rate: 0.65, echo: 0.8 });
  // The hasps give way one after the other, then hang from the open lid.
  state.hasps.forEach((hasp, i) => {
    const free = busy
      ? smooth(0.05 + i * 0.07, 0.3 + i * 0.07, elapsed)
      : 1 - smooth(SHUT - 0.1, SHUT + 0.12 + i * 0.08, state.ended);
    hasp.rotation.x = lerp(-1.15 * free, angle - 0.68, smooth(0.1, 0.6, open));
  });

  // ----------------------------------------------------------------- hands
  const lift =
    busy && elapsed < 0.8
      ? Math.max(0, state.lift - dt * 3.5)
      : height({
          offered,
          busy,
          elapsed,
          since,
          left,
          tick: state.tick,
          from: state.from ?? 0,
          ended: state.ended,
        });
  give(machine, display, lift, time, dt);
  state.lift = lift;
  beg(parts, CROWD[rarity] ?? 0, since, left, time);
  if (passed(0.86)) {
    say("rubble", { gain: 0.45, rate: 1.4, echo: 0.4 });
    say("gasp", { gain: 0.5, rate: 0.55, delay: 0.15, echo: 0.6 });
    for (const [, x, z] of GIVERS) burst(x, SOIL + 0.05, z, { power: 1.3 });
  }
  if (passed(4.2)) say("groan", { gain: 0.5, rate: 0.8, echo: 0.7 });
  if (offered && !state.offered) {
    for (const [, x, z, , delay] of BEGGARS.slice(0, CROWD[rarity] ?? 0)) {
      burst(x, SOIL + 0.05, z, { power: 1.2 });
      say("wade", { gain: 0.4, rate: 0.8, delay: 0.12 + delay, echo: 0.3 });
    }
    for (const [, x, z] of GIVERS) burst(x, SOIL + 0.05, z, { power: 0.8 });
  }
  if (state.offered && !offered) {
    say("scrape", { gain: 0.6, rate: 0.8, echo: 0.5 });
    for (const [, x, z] of GIVERS) burst(x, SOIL + 0.1, z, { power: 1.2 });
  }
  state.offered = offered;

  turnWheel(state, { busy, cycle, offered, rarity, elapsed }, dt);
  parts.wheel.rotation.z = -state.turn;

  // ----------------------------------------------------------------- light
  // It swells and fades like a chest does.
  const breath =
    0.5 + 0.5 * Math.sin(time * 1.35 + 0.7 * Math.sin(time * 1.35));
  if (breath > 0.5 && state.breath <= 0.5 && !busy && how.away < 6)
    say("breath", { gain: 0.16, rate: 0.62, echo: 0.6, dull: 900 });
  state.breath = breath;
  target.set(offered ? (RELIQUARY.colors[rarity] ?? REST) : REST);
  state.color.lerp(target, 1 - Math.exp(-dt * (offered ? 14 : 3)));
  let power;
  if (offered) {
    const beat = Math.max(0, Math.sin(time * 8)) ** 2,
      urge = 1 - smooth(4, 5.5, left);
    power =
      (0.85 + 1.3 * Math.exp(-since * 2.6)) * (1 - urge * 0.28 * beat) +
      0.06 * breath;
  } else if (busy)
    power =
      lerp(0.5, 1.15, smooth(LEAP, STOP, elapsed)) *
      (1 - 0.62 * smooth(4.16, 4.72, elapsed)) *
      // Shallow on purpose: it must not flash fifteen times.
      (1 - 0.08 * Math.exp(-state.tick * 12));
  else
    power =
      lerp(
        1 - smooth(0.15, SHUT, state.ended),
        1,
        smooth(1.4, 4, state.ended),
      ) *
      (0.3 + 0.3 * breath + (0.25 * state.ajar) / AJAR);
  light.copy(state.color);
  // Shut, it lies under the lid; open, among the arms.
  home.copy(state.inside).lerp(state.among, smooth(0.1, 0.6, open));
  state.gain = power;
  const shut = open < 0.05;
  parts.roof.visible = shut;
  parts.depths.visible = !shut;
  decor.glow(parts.roof, light, 0.5 * power);
  decor.glow(parts.seep, light, 0.3 * power);
  decor.glow(parts.depths, light, 0.4 * power);
  for (const [mesh, k] of [
    [state.leaks, shut ? 0.3 : 0],
    [state.shafts, 0.2 * smooth(0.15, 0.7, open)],
  ]) {
    const { uniforms } = mesh.material;
    mesh.visible = k > 0;
    uniforms.time.value = time;
    uniforms.power.value = k * power;
    uniforms.tint.value.copy(light);
  }
  const share = quality === "low" ? 0.35 : quality === "medium" ? 0.6 : 1;
  rise(state, Math.round(MOTES * share), open, power, time);

  // --------------------------------------------------------------- candles
  if (state.fire) {
    const { size } = state.fire,
      weak = smooth(4.16, 4.6, elapsed);
    for (let k = 0; k < size.length; k++) {
      const lit = offered
        ? left / OFFER > 1 - (k + 1) / size.length
        : busy && cycle >= FIRST_FLAME + k;
      const want = lit
        ? offered
          ? 1 + 1.1 * Math.exp(-since * 2.2)
          : 1 - 0.6 * weak
        : 0;
      size[k] = damp(size[k], want, want > size[k] ? 16 : 11, dt);
    }
    burn(state.fire);
    state.flame.lerp(offered ? light : WARM, 1 - Math.exp(-dt * 9));
    decor.glow(parts.flames, state.flame, 5);
  }
  parts.fingers.visible = state.grip > 0.02;
  parts.fingers.position.z = -0.12 * (1 - state.grip);
  state.elapsed = elapsed;
}
