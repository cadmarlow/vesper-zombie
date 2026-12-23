// What is wrong with each body: edits that break a healthy captured walk.
// They change timing, posture and arms; stride.mjs then works out the steps
// and the balance that such a body would really need.
import * as T from "three";
import { B, SIDES, clamp, ease, solve } from "./takes.mjs";
import { frameAt, lerpFrame, loads } from "./stride.mjs";

const wrap = (i, n) => ((i % n) + n) % n;
const turnBy = ([x, y, z]) =>
  new T.Quaternion().setFromEuler(new T.Euler(x, y, z, "YXZ"));

/** Mirror image of a take: left and right swapped. */
export function mirrorTake(target, t) {
  const other = (name) =>
    name.replace(/ ([LR]) /, (_, s) => (s === "L" ? " R " : " L "));
  const flip = (name, q) => {
    const from = target.byName.get(other(name)).restWorldQ;
    const d = q.clone().multiply(from.clone().invert());
    return new T.Quaternion(d.x, -d.y, -d.z, d.w).multiply(
      target.byName.get(name).restWorldQ,
    );
  };
  const across = (p) => new T.Vector3(-p.x, p.y, p.z);
  const frames = t.frames.map((f) => ({
    world: new Map(
      [...f.world.keys()].map((name) => [
        name,
        flip(name, f.world.get(other(name))),
      ]),
    ),
    hips: across(f.hips),
    feet: SIDES.map((s, k) => {
      const foot = f.feet[1 - k];
      return {
        p: across(foot.p),
        q: flip(B(`${s} Foot`), foot.q),
        toe: foot.toe && flip(B(`${s} Toe0`), foot.toe),
      };
    }),
  }));
  return { ...t, frames, contacts: t.contacts && [...t.contacts].reverse() };
}

/** The same strides several times over, so that each can go wrong its own way. */
export function repeat(t, turns) {
  const n = t.frames.length;
  const frames = Array.from({ length: n * turns }, (_, i) => {
    const f = frameAt(t, i);
    return {
      world: new Map([...f.world].map(([name, q]) => [name, q.clone()])),
      hips: f.hips.clone(),
      feet: f.feet.map((foot) => ({ ...foot, p: foot.p.clone() })),
    };
  });
  const contacts = t.contacts.map((list) =>
    Array.from({ length: turns }, (_, k) =>
      list.map((c) => ({ from: c.from + k * n, to: c.to + k * n })),
    ).flat(),
  );
  return { ...t, frames, contacts, stride: t.stride * turns };
}

/** Repeatable noise for one gait. */
export function dice(seed) {
  let a = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

/** Uneven pace: every stance is a little hurried or a little held back. */
export function stagger(t, roll, amount) {
  const n = t.frames.length;
  const pace = new Array(n).fill(1);
  for (const list of t.contacts)
    for (const c of list) {
      const w = amount * roll();
      for (let i = c.from; i <= c.to; i++)
        pace[wrap(i, n)] +=
          w * Math.sin((Math.PI * (i - c.from)) / (c.to - c.from));
    }
  return rhythm(t, (i) => pace[i]);
}

/** Slow wandering of the trunk and the head that never quite repeats. */
export function wander(t, roll, amount) {
  const wave = () => {
    const parts = [1, 2, 3].map((h) => [h, roll() * Math.PI, 0.7 ** h]);
    return (u) =>
      amount *
      parts.reduce(
        (s, [h, at, a]) => s + a * Math.sin(2 * Math.PI * h * u + at),
        0,
      );
  };
  const [a, b, c, d, e] = [wave(), wave(), wave(), wave(), wave()];
  return posture(t, (_, u) => ({
    waist: [0.5 * a(u), 0.6 * b(u), 0.5 * c(u)],
    neck: [0.8 * d(u), 1.1 * b(u + 0.1), 1.2 * e(u)],
  }));
}

/** Longer or shorter steps on the same rhythm. */
export function stretch(t, k) {
  for (const f of t.frames) {
    f.hips.z *= k;
    for (const foot of f.feet) foot.p.z *= k;
  }
  t.stride *= k;
  return t;
}

/**
 * Replay a loop at a varying pace: `pace(i)` is the local playback speed.
 * Hurrying over a bad leg and lingering on the good one is what a limp is.
 */
export function rhythm(t, pace) {
  const n = t.frames.length;
  const clock = [0];
  for (let i = 0; i < n; i++) clock.push(clock[i] + 1 / pace(i));
  const total = Math.round(clock[n]);
  const scale = total / clock[n];
  const when = (i) =>
    (clock[wrap(i, n)] + Math.floor(i / n) * clock[n]) * scale;
  const frames = [];
  for (let j = 0, i = 0; j < total; j++) {
    while (i < n - 1 && clock[i + 1] * scale <= j) i++;
    const w = (j / scale - clock[i]) / (clock[i + 1] - clock[i]);
    frames.push(lerpFrame(frameAt(t, i), frameAt(t, i + 1), clamp(w, 0, 1)));
  }
  const contacts = t.contacts.map((list) =>
    list.map((c) => ({
      from: Math.round(when(c.from)),
      to: Math.round(when(c.to)),
    })),
  );
  return { ...t, frames, contacts };
}

/**
 * No leg swings faster than a leg can. Where a limp or a shuffle leaves a
 * foot too little time for its step, it sets off sooner and lands later, as
 * long as the other foot can hold the body; the rhythm gives way for the rest.
 * A step takes `least` seconds, or what its length needs at `pace` m/s.
 */
export function unhurry(t, { least = 0.3, pace = 4 } = {}) {
  const n = t.frames.length,
    { fps } = t;
  // Both feet down between two steps, and time to stand on each of them.
  const both = 0.05 * fps,
    stance = 0.28 * fps;
  const speed = new Array(n).fill(1);
  const captured = (i, k) => {
    const whole = Math.floor(i),
      a = frameAt(t, whole).feet[k],
      b = frameAt(t, whole + 1).feet[k];
    return {
      p: a.p.clone().lerp(b.p, i - whole),
      q: a.q.clone().slerp(b.q, i - whole),
    };
  };
  const feet = t.frames.map((f) => [...f.feet]);
  const contacts = t.contacts.map((list) => list.map((c) => ({ ...c })));
  t.contacts.forEach((list, k) => {
    const others = t.contacts[1 - k].flatMap(({ from, to }) =>
      [-n, 0, n].map((lap) => [from + lap, to + lap]),
    );
    list.forEach((c, index) => {
      const after = (index + 1) % list.length,
        lap = after ? 0 : n,
        next = list[after],
        land = next.from + lap;
      const length = captured(land, k).p.z - captured(c.to, k).p.z;
      const wanted = Math.max(least, length / pace) * fps,
        lack = wanted - (land - c.to);
      if (lack <= 0) return;
      const middle = (c.to + land) / 2;
      const held = others.find(([a, b]) => a <= middle && b >= middle);
      const room = (free, own) =>
        held ? clamp(Math.min(free - both, (own - stance) / 2), 0, lack) : 0;
      const early = room(c.to - held?.[0], c.to - c.from),
        late = room(held?.[1] - land, next.to - next.from);
      const sooner = Math.min(early, Math.max(lack / 2, lack - late));
      const from = Math.round(c.to - sooner),
        to = Math.round(land + Math.min(late, lack - sooner));
      for (let i = from + 1; i < to; i++) {
        const u = (i - from) / (to - from);
        const foot = captured(c.to + u * (land - c.to), k);
        foot.p.z -= Math.floor(i / n) * t.stride;
        feet[wrap(i, n)][k] = foot;
      }
      contacts[k][index].to = from;
      contacts[k][after].from = to - lap;
      for (let i = from; i < to; i++) {
        const j = wrap(i, n);
        speed[j] = Math.min(speed[j], (to - from) / wanted);
      }
    });
  });
  const frames = t.frames.map((f, i) => ({ ...f, feet: feet[i] }));
  return rhythm({ ...t, frames, contacts }, (i) => speed[i]);
}

/** Periodic moving average, `radius` frames each side. */
export function soften(values, radius) {
  const n = values.length;
  return values.map((_, i) => {
    let sum = 0,
      weight = 0;
    for (let j = -radius; j <= radius; j++) {
      const w = 1 + Math.cos((Math.PI * j) / (radius + 1));
      sum += values[wrap(i + j, n)] * w;
      weight += w;
    }
    return sum / weight;
  });
}

/** How much a frame rests on one leg alone, 0..1, per side. */
export function leaning(t) {
  const load = loads(t);
  return SIDES.map((_, k) =>
    soften(
      load.map((l) => clamp(l[k] - l[1 - k], 0, 1)),
      Math.round(0.07 * t.fps),
    ),
  );
}

/** Limping rhythm: `hurry` over the bad leg, `linger` on the good one. */
export function limpRhythm(t, bad, { hurry = 0.6, linger = 0.25 } = {}) {
  const lean = leaning(t);
  return rhythm(t, (i) => 1 + hurry * lean[bad][i] - linger * lean[1 - bad][i]);
}

// ---------------------------------------------------------------------------
// Posture. Angles are [pitch forward, turn left, lean right] in the body's
// own upright axes; each group turns everything it carries.

const names = (list) => list.map(B);
const ARM = (s) =>
  ["Clavicle", "UpperArm", "Forearm", "Hand"].map((n) => B(`${s} ${n}`));
const ARMS = [...ARM("L"), ...ARM("R")];
const HEAD = names(["Head", "MJaw"]);
const NECK = [B("Neck"), ...HEAD];
const GROUPS = {
  hips: [B("Pelvis"), B("Spine")],
  body: [...names(["Pelvis", "Spine", "Spine1", "Spine2"]), ...NECK, ...ARMS],
  waist: [B("Spine1"), B("Spine2"), ...NECK, ...ARMS],
  chest: [B("Spine2"), ...NECK, ...ARMS],
  neck: NECK,
  head: HEAD,
  shoulderL: ARM("L"),
  shoulderR: ARM("R"),
  armL: ARM("L").slice(1),
  armR: ARM("R").slice(1),
  forearmL: ARM("L").slice(2),
  forearmR: ARM("R").slice(2),
  handL: ARM("L").slice(3),
  handR: ARM("R").slice(3),
};

/** Turn groups of joints by the angles that `angles(i, u)` returns. */
export function posture(t, angles) {
  const n = t.frames.length;
  t.frames.forEach((f, i) => {
    for (const [group, value] of Object.entries(angles(i, i / n))) {
      const q = turnBy(value);
      for (const name of GROUPS[group]) f.world.get(name).premultiply(q);
    }
  });
  return t;
}

/** Straighten or exaggerate a captured lean: scale the pitch of the trunk. */
export function relax(target, t, group, amount) {
  for (const f of t.frames)
    for (const name of GROUPS[group]) {
      const upright = target.byName.get(name).restWorldQ;
      f.world.get(name).slerp(upright, amount);
    }
  return t;
}

/** Scale how far an arm swings around its average, seen from the chest. */
export function armSwing(t, side, amount) {
  const s = SIDES[side];
  const chain = [B("Spine2"), ...ARM(s).slice(1)];
  const local = chain
    .slice(1)
    .map((name, j) =>
      t.frames.map((f) =>
        f.world.get(chain[j]).clone().invert().multiply(f.world.get(name)),
      ),
    );
  const middle = local.map((list) => {
    const sum = new T.Quaternion(0, 0, 0, 0);
    for (const q of list) {
      const k = sum.dot(q) < 0 ? -1 : 1;
      sum.set(
        sum.x + q.x * k,
        sum.y + q.y * k,
        sum.z + q.z * k,
        sum.w + q.w * k,
      );
    }
    return sum.normalize();
  });
  t.frames.forEach((f, i) => {
    chain.slice(1).forEach((name, j) => {
      const away = middle[j].clone().invert().multiply(local[j][i]);
      if (away.w < 0) away.set(-away.x, -away.y, -away.z, -away.w);
      const angle = 2 * Math.acos(clamp(away.w, -1, 1)),
        axis = new T.Vector3(away.x, away.y, away.z);
      if (axis.lengthSq() > 1e-10)
        away.setFromAxisAngle(axis.normalize(), angle * amount);
      f.world
        .get(name)
        .copy(f.world.get(chain[j]))
        .multiply(middle[j])
        .multiply(away);
    });
  });
  return t;
}

/**
 * A dead arm: a double pendulum hung from the moving shoulder. Run after the
 * balance, since the shoulder's own accelerations are what swings it.
 */
export function dangle(
  target,
  t,
  side,
  {
    weight = 1,
    damping = 2.4,
    flex = 0.3,
    hand = 0.5,
    out = 0.1,
    jolt = 7,
  } = {},
) {
  const s = side ? -1 : 1;
  const [, upper, fore, palm] = ARM(SIDES[side]).map((n) =>
    target.byName.get(n),
  );
  const n = t.frames.length,
    steps = 4,
    h = 1 / (t.fps * steps);
  const shoulder = t.frames.map((f) => solve(target, f).p.get(upper.name));
  // Acceleration of the shoulder over a tenth of a second, no harder than
  // muscle and skin would let through.
  const span = Math.round(0.05 * t.fps);
  const pull = ["x", "y", "z"].map((axis) => {
    const at = (i) =>
      shoulder[wrap(i, n)][axis] +
      (axis === "z" ? Math.floor(i / n) * t.stride : 0);
    return soften(
      shoulder.map((_, i) =>
        clamp(
          (at(i + span) + at(i - span) - 2 * at(i)) / (span / t.fps) ** 2,
          -jolt,
          jolt,
        ),
      ),
      2,
    );
  });
  const forward = new T.Vector3(-1, 0, 0);
  const bone = (y) => ({
    dir: new T.Vector3(s * out, y, 0).normalize(),
    spin: new T.Vector3(),
  });
  const arm = bone(-1),
    low = bone(-1);
  const swing = (b, force, length, drag) => {
    const torque = b.dir.clone().cross(force).divideScalar(length);
    b.spin.addScaledVector(torque.addScaledVector(b.spin, -drag), h);
    b.spin.addScaledVector(b.dir, -b.spin.dot(b.dir));
    const speed = b.spin.length();
    if (speed > 1e-6)
      b.dir
        .applyAxisAngle(b.spin.clone().divideScalar(speed), speed * h)
        .normalize();
  };
  const turns = [];
  for (let turn = 0; turn < 6; turn++) {
    turns.push([]);
    for (let i = 0; i < n; i++) {
      turns[turn].push({ up: arm.dir.clone(), low: low.dir.clone() });
      for (let k = 0; k < steps; k++) {
        const push = new T.Vector3(
          -pull[0][i],
          -9.81 - pull[1][i],
          -pull[2][i],
        );
        const force = push.clone();
        // The trunk keeps the arm off itself.
        force.x += s * 60 * Math.max(0, out - s * arm.dir.x);
        const before = arm.spin.clone();
        swing(arm, force, 0.36, damping);
        // The elbow drags the forearm along…
        const jerk = arm.spin.clone().sub(before).divideScalar(h);
        push.addScaledVector(jerk.cross(arm.dir), -0.3 * 0.5);
        push.clampLength(0, 22);
        // …rests slightly bent and does not open past straight.
        const bent = arm.dir.clone().applyAxisAngle(forward, flex);
        const open = low.dir.z < arm.dir.z ? 40 : 7;
        push.addScaledVector(bent.sub(low.dir), open);
        swing(low, push, 0.24, damping * 1.3);
      }
    }
  }
  const [last, final] = turns.slice(-2);
  t.frames.forEach((f, i) => {
    // The end of the last turn runs into the end of the one before it, which
    // is where the last one started.
    const w = ease(0.7 * n, n, i);
    const up = final[i].up.clone().lerp(last[i].up, w).normalize(),
      down = final[i].low.clone().lerp(last[i].low, w).normalize();
    const pointing = (child, base, dir) =>
      new T.Quaternion()
        .setFromUnitVectors(
          child.restP.clone().applyQuaternion(base).normalize(),
          dir,
        )
        .multiply(base);
    const clavicle = f.world.get(upper.parent.name);
    const qa = pointing(fore, clavicle.clone().multiply(upper.restQ), up);
    const qb = pointing(palm, qa.clone().multiply(fore.restQ), down);
    // The hand gives in to gravity at the wrist.
    const along = palm.restP.clone().applyQuaternion(qb).normalize();
    const droop = new T.Quaternion().setFromUnitVectors(
      along,
      new T.Vector3(0, -1, 0),
    );
    const qh = qb
      .clone()
      .multiply(palm.restQ)
      .premultiply(new T.Quaternion().slerp(droop, hand));
    f.world.get(upper.name).slerp(qa, weight);
    f.world.get(fore.name).slerp(qb, weight);
    f.world.get(palm.name).slerp(qh, weight);
  });
  return t;
}
