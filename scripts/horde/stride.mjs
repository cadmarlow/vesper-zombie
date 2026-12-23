// Steps and weight of a take: when each foot carries the body, exact plants,
// seamless loops, and hips that move the way that support allows.
import * as T from "three";
import {
  B,
  SIDES,
  UP,
  calfOf,
  centreOfMass,
  clamp,
  ease,
  footOf,
  solve,
  thighOf,
  toeOf,
  yawTurn,
} from "./takes.mjs";

const X = new T.Vector3(1, 0, 0),
  Z = new T.Vector3(0, 0, 1);
/** Outwards of the body on each side (+X is the left). */
const OUT = [1, -1];
const wrap = (i, n) => ((i % n) + n) % n;

// ---------------------------------------------------------------------------
// Contacts

/** Heel and ball of a foot goal, on the sole. */
export function soleAt(target, foot, side) {
  const joint = target.byName.get(footOf[side]),
    toe = target.byName.get(toeOf[side]);
  const turn = foot.q.clone().multiply(joint.restWorldQ.clone().invert());
  const at = (p) =>
    p.clone().sub(joint.restWorldP).applyQuaternion(turn).add(foot.p);
  const ball = toe.restWorldP.clone().setY(0);
  const heel = joint.restWorldP.clone().setY(0);
  // The heel sits behind the ankle, along the foot.
  heel.addScaledVector(ball.clone().sub(heel).normalize(), -0.055);
  return { ball: at(ball), heel: at(heel) };
}

/**
 * When each foot carries weight: slow and low. Returns, per side, stances
 * { from, to } in frames (`to` may exceed the length for a loop's last one).
 */
export function findContacts(
  target,
  t,
  { still = 0.32, high = 0.055, gap = 0.07, least = 0.12 } = {},
) {
  const { frames, fps } = t;
  const n = frames.length;
  const speed =
    frames[n - 1].hips.clone().sub(frames[0].hips).setY(0).length() /
    ((n - 1) / fps);
  const limit = still + 0.28 * speed;
  return SIDES.map((_, k) => {
    const soles = frames.map((f) => soleAt(target, f.feet[k], k));
    const floor = soles
      .map((s) => Math.min(s.ball.y, s.heel.y))
      .sort((a, b) => a - b)[Math.floor(n * 0.1)];
    const planted = soles.map((s, i) => {
      const a = Math.max(0, i - 1),
        b = Math.min(n - 1, i + 1);
      const slow = (key, max) =>
        s[key].y < floor + high &&
        Math.hypot(
          soles[b][key].x - soles[a][key].x,
          soles[b][key].z - soles[a][key].z,
        ) <
          (max * (b - a)) / fps;
      return slow("ball", limit) || slow("heel", limit * 0.8);
    });
    const runs = [];
    for (let i = 0; i < n; i++) {
      if (!planted[i]) continue;
      let j = i;
      while (j + 1 < n && planted[j + 1]) j++;
      const last = runs.at(-1);
      if (last && i - last.to <= gap * fps) last.to = j;
      else runs.push({ from: i, to: j });
      i = j;
    }
    return runs.filter((r) => r.to - r.from >= least * fps);
  });
}

/** Text chart of the contacts, one character per 1/20 s. */
export const chart = (t, contacts) =>
  contacts
    .map((list, k) => {
      const n = t.frames.length;
      let line = SIDES[k] + " ";
      for (let i = 0; i < n; i += t.fps / 20)
        line += list.some(
          (c) =>
            (i >= c.from && i <= c.to) || (i + n >= c.from && i + n <= c.to),
        )
          ? "#"
          : ".";
      return line;
    })
    .join("\n");

// ---------------------------------------------------------------------------
// Loops. A loop holds n frames; frame n is frame 0 moved `stride` metres on.

export function lerpFrame(a, b, w, shift = new T.Vector3()) {
  const world = new Map();
  for (const [name, q] of a.world)
    world.set(name, q.clone().slerp(b.world.get(name), w));
  const mix = (p, q) => p.clone().lerp(q.clone().add(shift), w);
  return {
    world,
    hips: mix(a.hips, b.hips),
    feet: a.feet.map((foot, k) => ({
      p: mix(foot.p, b.feet[k].p),
      q: foot.q.clone().slerp(b.feet[k].q, w),
    })),
  };
}

const COMPARED = [
  ["Pelvis", 1],
  ["Spine1", 0.6],
  ["Spine2", 0.6],
  ["Head", 0.4],
  ...SIDES.flatMap((s) => [
    [`${s} UpperArm`, 0.5],
    [`${s} Forearm`, 0.3],
  ]),
].map(([name, w]) => [B(name), w]);

/** Difference between two moments of a take, feet and body speeds included. */
function mismatch({ frames }, a, b) {
  let d = 0;
  for (const step of [0, 4]) {
    const fa = frames[a + step],
      fb = frames[b + step];
    if (!fa || !fb) return Infinity;
    for (const [name, w] of COMPARED)
      d += w * fa.world.get(name).angleTo(fb.world.get(name));
    for (let k = 0; k < 2; k++) {
      const pa = fa.feet[k].p.clone().sub(fa.hips),
        pb = fb.feet[k].p.clone().sub(fb.hips);
      d += 7 * pa.distanceTo(pb) + 0.6 * fa.feet[k].q.angleTo(fb.feet[k].q);
    }
    d += 6 * Math.abs(fa.hips.y - fb.hips.y);
  }
  return d;
}

/** Best loop between two footfalls of the same foot, min..max seconds long. */
export function findLoop(t, contacts, { min = 1, max = 8, blend = 0.35 } = {}) {
  let best = null;
  for (const list of contacts)
    for (const from of list)
      for (const to of list) {
        const seconds = (to.from - from.from) / t.fps;
        if (seconds < min || seconds > max) continue;
        const lead = Math.round(Math.min(blend, seconds * 0.25) * t.fps);
        for (let s = -10; s <= 10; s += 2)
          for (let e = -10; e <= 10; e += 2) {
            const a = from.from + s,
              b = to.from + e;
            if (a < lead || b + 4 >= t.frames.length) continue;
            // Longer loops hide their repetition.
            const score = mismatch(t, a, b) - 0.06 * seconds;
            if (!best || score < best.score) best = { a, b, score };
          }
      }
  return best;
}

/** Cut [a, b) into a loop, its end blended into what came before its start. */
export function cutLoop(t, { a, b }, { blend = 0.35 } = {}) {
  const { frames, fps } = t;
  const n = b - a,
    k = Math.min(Math.round(blend * fps), a, n - 1);
  const shift = frames[b].hips.clone().sub(frames[a].hips).setY(0);
  const out = Array.from({ length: n }, (_, i) => {
    const w = ease(n - k, n, i);
    return w > 0
      ? lerpFrame(frames[a + i], frames[a + i - n], w, shift)
      : lerpFrame(frames[a + i], frames[a + i], 0);
  });
  // From the origin, without sideways drift.
  const start = out[0].hips.clone();
  out.forEach((f, i) => {
    const move = new T.Vector3(-start.x - (shift.x * i) / n, 0, -start.z);
    f.hips.add(move);
    for (const foot of f.feet) foot.p.add(move);
  });
  return { fps, frames: out, stride: shift.z };
}

/** Frame i of a loop, any integer: whole strides further on. */
export function frameAt(t, i) {
  const n = t.frames.length;
  const turns = Math.floor(i / n);
  const f = t.frames[i - turns * n];
  if (!turns) return f;
  const on = new T.Vector3(0, 0, turns * t.stride);
  return {
    ...f,
    hips: f.hips.clone().add(on),
    feet: f.feet.map((foot) => ({ ...foot, p: foot.p.clone().add(on) })),
  };
}

/** Contacts of a loop, from three turns of it; `to` may pass its end. */
export function loopContacts(target, t, options) {
  const n = t.frames.length;
  const frames = Array.from({ length: n * 3 }, (_, i) => frameAt(t, i));
  return findContacts(target, { fps: t.fps, frames }, options).map((list) =>
    list
      .filter((c) => c.from >= n && c.from < 2 * n)
      .map((c) => ({ from: c.from - n, to: c.to - n })),
  );
}

// ---------------------------------------------------------------------------
// Plants

const twist = (axis, angle) => new T.Quaternion().setFromAxisAngle(axis, angle);
const footTurn = (target, side, { yaw, pitch, roll }) =>
  yawTurn(yaw)
    .multiply(twist(X, -pitch))
    .multiply(twist(Z, roll))
    .multiply(target.byName.get(footOf[side]).restWorldQ);

/** Yaw, pitch (toes up) and roll of a foot away from flat, facing +Z. */
export function footAngles(target, foot, side) {
  const rest = target.byName.get(footOf[side]).restWorldQ;
  const turn = foot.q.clone().multiply(rest.clone().invert());
  const ahead = Z.clone().applyQuaternion(turn);
  const yaw = Math.atan2(ahead.x, ahead.z);
  const pitch = Math.asin(clamp(ahead.y, -1, 1));
  const left = yawTurn(yaw).multiply(twist(X, -pitch)).invert().multiply(turn);
  return { yaw, pitch, roll: 2 * Math.atan2(left.z, left.w) };
}

/**
 * A foot standing with its ball at `anchor`: toes up it rolls on the heel,
 * heel up it rolls on the ball while the toes stay flat on the floor.
 */
function standAt(target, side, anchor, angles, base) {
  const q = footTurn(target, side, angles);
  const flat = footTurn(target, side, { yaw: base, pitch: 0, roll: 0 });
  const origin = new T.Vector3();
  const level = soleAt(target, { p: origin, q: flat }, side);
  const sole = soleAt(target, { p: origin, q }, side);
  const pivot = anchor.clone();
  // On its edge a foot stands half its width higher.
  pivot.y += Math.abs(Math.sin(angles.roll)) * 0.042;
  if (angles.pitch > 0)
    return {
      p: pivot.add(level.heel).sub(level.ball).sub(sole.heel),
      q,
    };
  return { p: pivot.sub(sole.ball), q };
}

/** Toes stay on the floor while the heel rises, and hang loose in the air. */
function toeTurn(target, side, foot, planted) {
  const toe = target.byName.get(toeOf[side]);
  const rest = target.byName.get(footOf[side]).restWorldQ;
  const loose = foot.q
    .clone()
    .multiply(rest.clone().invert())
    .multiply(toe.restWorldQ);
  const { yaw, pitch, roll } = footAngles(target, foot, side);
  if (pitch >= 0) return loose;
  const flat = yawTurn(yaw).multiply(twist(Z, roll)).multiply(toe.restWorldQ);
  return loose.slerp(flat, planted);
}

/**
 * A foot that stays where it is put: its ball `out` metres from the middle
 * and `ahead` of it, turned outwards, heel raised, ankle rolled over.
 */
export function footprint(
  target,
  side,
  { out = 0.09, ahead = 0, turn = 0.15, heel = 0, ankle = 0 },
) {
  const yaw = turn * OUT[side];
  const foot = standAt(
    target,
    side,
    new T.Vector3(out * OUT[side], 0, ahead),
    { yaw, pitch: -heel, roll: -ankle * OUT[side] },
    yaw,
  );
  return { ...foot, toe: toeTurn(target, side, foot, 1) };
}

/**
 * Pin every stance where the capture put it and carry the small corrections
 * smoothly through the swings: after this no planted foot moves at all.
 * `edits[side]` deforms the steps of one leg:
 *   ahead, out  metres added to its footprints
 *   turn        radians the foot points outwards
 *   ankle       radians the foot rolls over its outer edge while standing
 *   drag        0..1, height lost in the swing (1 scrapes the floor)
 *   point       radians the toes hang down in the air
 *   arc         metres the swinging foot travels around the body
 *   lift        metres added at the top of the swing
 * `width` is the least distance kept between the two lines of footprints,
 * `stray` (side, step) moves single footprints: { ahead, out, turn }.
 */
export function plant(
  target,
  t,
  { edits = [{}, {}], width = 0.13, stray = () => ({}) } = {},
) {
  const n = t.frames.length;
  const source = t.frames.map((f) => f.feet);
  const at = (i, k) => {
    const foot = source[wrap(i, n)][k];
    const p = foot.p.clone();
    p.z += Math.floor(i / n) * t.stride;
    return { p, q: foot.q };
  };
  const middle = (v) => v.sort((x, y) => x - y)[v.length >> 1];
  const prints = t.contacts.map((list, k) =>
    list.map((c, step) => {
      const span = [];
      for (let i = c.from + ((c.to - c.from) >> 2); i <= c.to; i++)
        span.push(i);
      const balls = span.map((i) => soleAt(target, at(i, k), k).ball);
      const sum = (key) => (edits[k][key] || 0) + (stray(k, step)[key] || 0);
      const ahead = sum("ahead"),
        out = sum("out"),
        turn = sum("turn");
      return {
        ...c,
        ball: new T.Vector3(
          middle(balls.map((b) => b.x)) + out * OUT[k],
          0,
          middle(balls.map((b) => b.z)) + ahead,
        ),
        yaw:
          middle(span.map((i) => footAngles(target, at(i, k), k).yaw)) +
          turn * OUT[k],
      };
    }),
  );
  const line = prints.map(
    (list) => list.reduce((s, c) => s + c.ball.x, 0) / Math.max(1, list.length),
  );
  const spread = Math.max(0, width - (line[0] - line[1])) / 2;
  prints.forEach((list, k) => {
    for (const c of list) {
      c.ball.x += spread * OUT[k];
      // Nor does a single step cross the other foot's line.
      const middleLine = (line[0] + line[1]) / 2;
      const side = (c.ball.x - middleLine) * OUT[k];
      if (side < width * 0.3) c.ball.x += (width * 0.3 - side) * OUT[k];
    }
  });

  prints.forEach((list, k) => {
    if (!list.length) return;
    const edit = { drag: 0, point: 0, arc: 0, lift: 0, ankle: 0, ...edits[k] };
    const pinned = (c, i) => {
      const angles = footAngles(target, at(i, k), k);
      // Flat through the middle of the stance, free to roll at both ends.
      const u = (i - c.from) / Math.max(1, c.to - c.from);
      const settled = ease(0.06, 0.28, u) * (1 - ease(0.45, 0.8, u));
      const pitch = angles.pitch * (1 - settled) * (1 - 0.8 * edit.drag);
      return standAt(
        target,
        k,
        c.ball,
        {
          yaw: c.yaw + (angles.yaw - c.yaw) * 0.12 * (1 - ease(0, 0.2, u)),
          pitch: u < 0.4 ? Math.max(0, pitch) : Math.min(0, pitch),
          roll:
            angles.roll * 0.35 * (1 - ease(0, 0.25, u)) +
            edit.ankle * OUT[k] * -1 * ease(0, 0.18, u) * (1 - ease(0.8, 1, u)),
        },
        c.yaw,
      );
    };
    const store = (i, foot, planted) => {
      const p = foot.p.clone();
      p.z -= Math.floor(i / n) * t.stride;
      t.frames[wrap(i, n)].feet[k] = {
        p,
        q: foot.q,
        toe: toeTurn(target, k, foot, planted),
      };
    };
    t.frames.forEach((f) => (f.feet = [...f.feet]));
    list.forEach((c, index) => {
      for (let i = c.from; i <= c.to; i++) store(i, pinned(c, i), 1);
      const last = index === list.length - 1;
      const next = last ? list[0] : list[index + 1];
      const lap = last ? n : 0;
      const land = next.from + lap;
      const offset = (print, i, shift) => {
        const foot = pinned(print, i - shift),
          raw = at(i - shift, k);
        return {
          p: foot.p.sub(raw.p),
          q: foot.q.multiply(raw.q.clone().invert()),
        };
      };
      if (land <= c.to + 1) return;
      const leave = offset(c, c.to, 0),
        arrive = offset(next, land, lap);
      for (let i = c.to + 1; i < land; i++) {
        const u = (i - c.to) / (land - c.to),
          w = ease(0, 1, u),
          top = Math.sin(Math.PI * u) ** 2;
        const raw = at(i, k);
        const q = leave.q.clone().slerp(arrive.q, w).multiply(raw.q);
        const p = raw.p.add(leave.p.clone().lerp(arrive.p, w));
        if (edit.point) {
          const { yaw } = footAngles(target, { q }, k);
          q.premultiply(
            twist(X.clone().applyAxisAngle(UP, yaw), edit.point * top),
          );
        }
        p.x += edit.arc * top * OUT[k];
        p.y += edit.lift * top;
        const sole = soleAt(target, { p, q }, k);
        const low = Math.min(sole.ball.y, sole.heel.y),
          clear = (0.014 - 0.011 * edit.drag) * Math.sin(Math.PI * u);
        p.y -= low < clear ? low - clear : (low - clear) * edit.drag;
        // The toes leave the floor over the first tenth of a second.
        store(i, { p, q }, 1 - ease(0, 0.1 * t.fps, i - c.to));
      }
    });
    for (const [from, to] of swings(t, k)) smoothSwing(t, k, from, to);
  });
  return t;
}

/** First and last frame of every swing of a leg; may pass the loop's end. */
function swings(t, k) {
  const list = t.contacts[k];
  return list
    .map((c, i) => [
      c.to + 1,
      (list[i + 1]?.from ?? list[0].from + t.frames.length) - 1,
    ])
    .filter(([from, to]) => to >= from);
}

/** Round off the corners that the edits left between two plants. */
function smoothSwing(t, k, from, to, passes = 5) {
  const n = t.frames.length;
  const at = (i) => {
    const foot = t.frames[wrap(i, n)].feet[k];
    return {
      ...foot,
      p: foot.p.clone().setZ(foot.p.z + Math.floor(i / n) * t.stride),
    };
  };
  for (let r = 0; r < passes; r++) {
    const next = [];
    for (let i = from; i <= to; i++) {
      const a = at(i - 1),
        b = at(i),
        c = at(i + 1);
      next.push({
        p: b.p.multiplyScalar(2).add(a.p).add(c.p).divideScalar(4),
        q: a.q.clone().slerp(c.q, 0.5).slerp(b.q, 0.5),
        toe: a.toe.clone().slerp(c.toe, 0.5).slerp(b.toe, 0.5),
      });
    }
    next.forEach((foot, j) => {
      const i = from + j;
      foot.p.z -= Math.floor(i / n) * t.stride;
      t.frames[wrap(i, n)].feet[k] = foot;
    });
  }
}

/**
 * A foot swings from rest to rest: it sets off, hurries and slows down again.
 * Where the edits squeezed most of a step into a few frames, the same path is
 * run at a pace that a leg can follow.
 */
export function evenSwings(t) {
  const n = t.frames.length;
  for (let k = 0; k < 2; k++)
    for (const [from, to] of swings(t, k)) {
      const path = [];
      let long = 0,
        fastest = 0;
      for (let i = from - 1; i <= to + 1; i++) {
        const foot = t.frames[wrap(i, n)].feet[k],
          p = foot.p.clone();
        p.z += Math.floor(i / n) * t.stride;
        const step = path.length ? p.distanceTo(path.at(-1).p) : 0;
        long += step;
        fastest = Math.max(fastest, step);
        path.push({ ...foot, p, at: long });
      }
      const last = path.length - 1;
      // An even swing peaks at one and a half times its average speed.
      const share = 0.9 * ease(1.55, 2.4, (fastest * last) / long);
      for (let i = from; i <= to; i++) {
        const own = path[i - from + 1].at,
          goal = own + (long * ease(0, last, i - from + 1) - own) * share;
        const b = Math.max(
            1,
            path.findIndex((s) => s.at >= goal),
          ),
          a = path[b - 1],
          c = path[b],
          w = (goal - a.at) / Math.max(1e-6, c.at - a.at);
        const p = a.p.clone().lerp(c.p, w);
        p.z -= Math.floor(i / n) * t.stride;
        t.frames[wrap(i, n)].feet[k] = {
          p,
          q: a.q.clone().slerp(c.q, w),
          toe: a.toe.clone().slerp(c.toe, w),
        };
      }
    }
  return t;
}

/**
 * Between two plants a leg neither folds up to the buttocks (`least` metres
 * from hip to ankle) nor snaps straight (`most`, a share of its length).
 */
export function swingLimits(target, t, { least = 0.44, most = 0.98 } = {}) {
  const soft = 0.05;
  for (let k = 0; k < 2; k++) {
    const whole = [calfOf[k], footOf[k]].reduce(
      (sum, name) => sum + target.byName.get(name).restP.length(),
      0,
    );
    for (const [from, to] of swings(t, k))
      for (let i = from; i <= to; i++) {
        const f = t.frames[wrap(i, t.frames.length)],
          { p } = f.feet[k];
        const hip = solve(target, f).p.get(thighOf[k]),
          leg = p.clone().sub(hip),
          long = leg.length();
        const over = long - least,
          more = (Math.sqrt(over * over + soft * soft) - over) / 2;
        if (more > 0.004) p.addScaledVector(leg, (more - 0.004) / long);
        const free = whole * (most - 0.05);
        if (long <= free) continue;
        // Too far: the foot stays behind, at the height where it was.
        const reach =
            free +
            0.05 * whole * (1 - Math.exp((free - long) / (0.05 * whole))),
          flat = Math.hypot(leg.x, leg.z) || 1;
        const share = clamp(
          Math.sqrt(Math.max(0, reach ** 2 - leg.y ** 2)) / flat,
          0.75,
          1,
        );
        p.x = hip.x + leg.x * share;
        p.z = hip.z + leg.z * share;
      }
  }
  return t;
}

/**
 * A thigh is heavy: in the air its rotation has no corners. Thigh and shin are
 * averaged over `radius` seconds each side and the foot goes along.
 */
export function easeLegs(target, t, radius = 0.075) {
  const n = t.frames.length,
    r = Math.round(radius * t.fps);
  const mean = (poses, name, i) => {
    const near = poses[wrap(i, n)].q.get(name),
      sum = [0, 0, 0, 0];
    for (let j = -r; j <= r; j++) {
      const q = poses[wrap(i + j, n)].q.get(name),
        w = (1 + Math.cos((Math.PI * j) / (r + 1))) * Math.sign(q.dot(near));
      [q.x, q.y, q.z, q.w].forEach((v, c) => (sum[c] += v * w));
    }
    return new T.Quaternion(...sum).normalize();
  };
  for (let k = 0; k < 2; k++) {
    const poses = t.frames.map((f) => solve(target, f));
    const shin = target.byName.get(calfOf[k]).restP,
      ankle = target.byName.get(footOf[k]).restP;
    for (const [from, to] of swings(t, k))
      for (let i = from; i <= to; i++) {
        const goal = poses[wrap(i, n)].p
          .get(thighOf[k])
          .clone()
          .add(shin.clone().applyQuaternion(mean(poses, thighOf[k], i)))
          .add(ankle.clone().applyQuaternion(mean(poses, calfOf[k], i)));
        const edge = Math.min(i - from + 1, to + 1 - i);
        t.frames[wrap(i, n)].feet[k].p.lerp(goal, ease(0, r, edge));
      }
  }
  return t;
}

/** Lowest point of a foot in the air: heel, ball or the tip of the toes. */
function lowestOf(target, foot, k) {
  const { heel, ball } = soleAt(target, foot, k);
  const rest = target.byName.get(toeOf[k]).restWorldQ;
  const tip = Z.clone().applyQuaternion(
    foot.toe.clone().multiply(rest.clone().invert()),
  );
  return Math.min(heel.y, ball.y, ball.y + 0.07 * tip.y);
}

/**
 * Once it has left the floor a foot stays clear of it until it lands: a sole
 * that skims the ground looks like a slide. Only a dragged leg scrapes.
 */
export function clearSwings(target, t, edits = [{}, {}], height = 0.026) {
  for (let k = 0; k < 2; k++) {
    const most = height * (1 - 0.92 * (edits[k].drag || 0));
    for (const [from, to] of swings(t, k))
      for (let i = from; i <= to; i++) {
        const u = (i - from + 1) / (to - from + 2),
          up = ease(0, 0.13, u) * (1 - ease(0.88, 1, u));
        const foot = t.frames[wrap(i, t.frames.length)].feet[k];
        const lack = most * up - lowestOf(target, foot, k),
          soft = 0.006 * up;
        foot.p.y += (lack + Math.hypot(lack, soft)) / 2;
      }
  }
  return t;
}

/**
 * A foot is already going back with the floor when it meets it: over the last
 * `early` seconds of a swing it only comes down, on the spot where it lands.
 */
export function touchDown(t, early = 0.04) {
  const n = t.frames.length,
    lead = early * t.fps;
  for (let k = 0; k < 2; k++)
    for (const [from, to] of swings(t, k)) {
      const path = [];
      for (let i = from - 1; i <= to + 1; i++) {
        const { p } = t.frames[wrap(i, n)].feet[k];
        path.push([p.x, p.z + Math.floor(i / n) * t.stride]);
      }
      const last = path.length - 1;
      for (let i = from; i <= to; i++) {
        const j = i - from + 1;
        const at = Math.min(last, j + lead * ease(0.3, 0.9, j / last)),
          a = Math.min(last - 1, Math.floor(at)),
          w = at - a;
        const { p } = t.frames[wrap(i, n)].feet[k];
        p.x = path[a][0] + (path[a + 1][0] - path[a][0]) * w;
        p.z =
          path[a][1] +
          (path[a + 1][1] - path[a][1]) * w -
          Math.floor(i / n) * t.stride;
      }
    }
  return t;
}

/** Low-pass the body over `radius` frames; the plants are left alone. */
export function polish(t, radius = 3) {
  const n = t.frames.length;
  const kernel = [];
  for (let j = -radius; j <= radius; j++)
    kernel.push([j, 1 + Math.cos((Math.PI * j) / (radius + 1))]);
  const frames = t.frames.map((f, i) => {
    const hips = new T.Vector3();
    let total = 0;
    const sums = new Map(
      [...f.world.keys()].map((name) => [name, [0, 0, 0, 0]]),
    );
    for (const [j, w] of kernel) {
      const g = frameAt(t, i + j);
      hips.addScaledVector(g.hips, w);
      total += w;
      for (const [name, sum] of sums) {
        const q = g.world.get(name),
          s = q.dot(f.world.get(name)) < 0 ? -w : w;
        sum[0] += q.x * s;
        sum[1] += q.y * s;
        sum[2] += q.z * s;
        sum[3] += q.w * s;
      }
    }
    return {
      ...f,
      hips: hips.divideScalar(total),
      world: new Map(
        [...sums].map(([name, v]) => [
          name,
          new T.Quaternion(...v).normalize(),
        ]),
      ),
    };
  });
  return Object.assign(t, { frames });
}

/**
 * A knee that will not bend past `flex` degrees: the swinging foot is pushed
 * out sideways until the leg is long enough. Hips must already be settled.
 */
export function stiffen(target, t, k, flex) {
  const [thigh, calf, foot] = [thighOf[k], calfOf[k], footOf[k]].map((name) =>
    target.byName.get(name),
  );
  const a = calf.restP.length(),
    b = foot.restP.length();
  const longest = Math.sqrt(
    a * a + b * b + 2 * a * b * Math.cos((flex * Math.PI) / 180),
  );
  const n = t.frames.length;
  const push = t.frames.map((f) => {
    const hip = solve(target, f).p.get(thigh.name),
      goal = f.feet[k].p;
    const x = (goal.x - hip.x) * OUT[k];
    const flat = longest ** 2 - (goal.y - hip.y) ** 2 - (goal.z - hip.z) ** 2;
    return Math.max(0, Math.min(0.24, Math.sqrt(Math.max(0, flat)) - x));
  });
  for (const [from, to] of swings(t, k)) {
    for (let i = from; i <= to; i++) {
      const u = (i - from + 1) / (to - from + 2);
      const free = ease(0, 0.35, u) * (1 - ease(0.65, 1, u));
      const f = t.frames[wrap(i, n)],
        held = f.feet[k];
      const shin = solve(target, f).q.get(calf.name).clone();
      held.p.x += push[wrap(i, n)] * free * OUT[k];
      // The foot goes with the shin: it was kicked up by a knee that bent.
      const now = solve(target, f).q.get(calf.name);
      const swung = now.clone().multiply(shin.invert());
      const kept = new T.Quaternion().slerp(swung, 0.85 * free);
      held.q = kept.clone().multiply(held.q);
      held.toe = kept.multiply(held.toe);
      const sole = soleAt(target, held, k);
      held.p.y += Math.max(
        0,
        0.012 * free - Math.min(sole.ball.y, sole.heel.y),
      );
    }
    smoothSwing(t, k, from, to, 8);
  }
  return t;
}

// ---------------------------------------------------------------------------
// Weight

/** Share of the body each leg carries, 0..1 per side and frame. */
export function loads(t, trust = [1, 1]) {
  const n = t.frames.length;
  const out = Array.from({ length: n }, () => [0, 0]);
  t.contacts.forEach((list, k) => {
    for (const c of list)
      for (let i = c.from; i <= c.to; i++) {
        // The weight arrives and leaves progressively.
        const edge = Math.min(i - c.from + 1, c.to - i + 1) / t.fps;
        const cell = out[wrap(i, n)];
        cell[k] = Math.max(cell[k], ease(0, 0.16, edge) * trust[k]);
      }
  });
  return out;
}

/**
 * Where the floor pushes back: under the standing foot from heel to ball,
 * sliding across during double support. `trust` is how much of its share a
 * leg accepts while the other one can still help.
 */
export function support(target, t, { trust } = {}) {
  const n = t.frames.length;
  const load = loads(t, trust);
  const at = Array.from({ length: n }, () => [null, null]);
  t.contacts.forEach((list, k) => {
    for (const c of list)
      for (let i = c.from; i <= c.to; i++) {
        const u = (i - c.from) / Math.max(1, c.to - c.from);
        const { heel, ball } = soleAt(target, frameAt(t, i).feet[k], k);
        const p = heel.lerp(ball, 0.2 + 0.75 * ease(0.05, 0.9, u)).setY(0);
        p.z -= Math.floor(i / n) * t.stride;
        at[wrap(i, n)][k] = p;
      }
  });
  return load.map(([l, r], i) => {
    if (l + r < 1e-3) return null;
    const p = new T.Vector3();
    if (at[i][0]) p.addScaledVector(at[i][0], l / (l + r));
    if (at[i][1]) p.addScaledVector(at[i][1], r / (l + r));
    return p;
  });
}

/** Periodic solution of c - (h/g) c'' = p: the sway that this support allows. */
function pendulum(values, dt, height) {
  const n = values.length;
  const k0 = height / 9.81 / (dt * dt);
  const out = new Array(n).fill(0);
  for (let k = 0; k <= Math.min(n >> 1, 60); k++) {
    let re = 0,
      im = 0;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * k * i) / n;
      re += values[i] * Math.cos(a);
      im -= values[i] * Math.sin(a);
    }
    const gain =
      (k === 0 || k * 2 === n ? 1 : 2) /
      n /
      (1 + 2 * k0 * (1 - Math.cos((2 * Math.PI * k) / n)));
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * k * i) / n;
      out[i] += gain * (re * Math.cos(a) - im * Math.sin(a));
    }
  }
  return out;
}

/** The path a centre of mass must follow over these feet at this rhythm. */
export function balancedPath(target, t, options) {
  const n = t.frames.length;
  const p = support(target, t, options);
  const known = p.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  const get = (j) => {
    const v = p[wrap(j, n)].clone();
    v.z += Math.floor(j / n) * t.stride;
    return v;
  };
  const path = p.map((v, i) => {
    if (v) return get(i);
    // In flight nothing pushes: carry on between both supports.
    const before = known.findLast((j) => j < i) ?? known.at(-1) - n,
      after = known.find((j) => j > i) ?? known[0] + n;
    return get(before).lerp(get(after), (i - before) / (after - before));
  });
  const height = 0.95,
    drift = (i) => (t.stride * i) / n;
  const x = pendulum(
      path.map((v) => v.x),
      1 / t.fps,
      height,
    ),
    z = pendulum(
      path.map((v, i) => v.z - drift(i)),
      1 / t.fps,
      height,
    );
  return x.map((v, i) => new T.Vector3(v, 0, z[i] + drift(i)));
}

/** Current centre of mass of every frame of a loop. */
export const massPath = (target, t) =>
  t.frames.map((f) => centreOfMass(solve(target, f)));

/**
 * Move the hips so that the centre of mass follows the balanced path: by
 * `amount` over the steps, and always on average, so that no posture edit
 * ever leaves a body leaning on thin air. `ahead` keeps it falling forward.
 */
export function balance(
  target,
  t,
  { amount = 1, ahead = 0, rounds = 3, ...options } = {},
) {
  const wanted = balancedPath(target, t, options);
  const n = t.frames.length;
  for (let r = 0; r < rounds; r++) {
    const now = massPath(target, t);
    const off = wanted.map((w, i) => w.clone().sub(now[i]).setY(0));
    const mean = off
      .reduce((s, v) => s.add(v), new T.Vector3())
      .divideScalar(n);
    mean.z += ahead;
    t.frames.forEach((f, i) => {
      off[i].z += ahead;
      f.hips.add(mean.clone().lerp(off[i], amount).multiplyScalar(0.92));
    });
  }
  return t;
}

/** Lower the hips where a planted leg could not reach the floor. */
export function settle(target, t, { knee = 14, drop = 0, reach = 0.2 } = {}) {
  const n = t.frames.length;
  const need = t.frames.map((f) => {
    let low = 0;
    for (let r = 0; r < 4; r++) {
      const hips = f.hips.clone().setY(f.hips.y - drop - low);
      const { short } = solve(target, { ...f, hips }, { knee });
      if (short < 5e-4) break;
      low += short * 1.05;
    }
    return low;
  });
  // A smooth envelope above every need: no jerk where the leg straightens.
  const r = Math.round(reach * t.fps);
  const wide = need.map((_, i) => {
    let m = 0;
    for (let j = -r; j <= r; j++) m = Math.max(m, need[wrap(i + j, n)]);
    return m;
  });
  t.frames.forEach((f, i) => {
    let sum = 0,
      weight = 0;
    for (let j = -r; j <= r; j++) {
      const w = 1 + Math.cos((Math.PI * j) / (r + 1));
      sum += wide[wrap(i + j, n)] * w;
      weight += w;
    }
    f.hips.y -= drop + sum / weight;
  });
  return t;
}
