import * as T from "three";
import { BladeSmear, FreshBlood, gear, loadGear, looseParts } from "./gear.js";
import { THROW } from "../content/rules.js";
import { at, clench, path, RELAXED, seat } from "./gesture.js";
import { blendPose } from "./timeline.js";
import { clamp01, smoother } from "./springs.js";

// The support hand away from the weapon. It draws the knife and strikes while
// the firing hand lowers the weapon, or throws a grenade, then takes its grip
// back. A gesture is a layer over that one hand: whatever the weapon is doing
// goes on underneath, and an interruption only lets the layer fade. Times are
// in seconds, places in the view frame (eyes at the origin, looking down -z).

// The rules of the blow, in seconds: MELEE_DURATION of src/game/combat.js and
// MELEE_CONTACT of src/game.js.
const DURATION = 0.78,
  CONTACT = 0.3;

/** The knife in the fist, from the back of its guard, its blade and its edge. */
const hold = ({ guard, blade, edge, pose }) => ({
  seat: seat(
    guard,
    edge.map((v) => -v),
    blade.map((v) => -v),
  ),
  // Drawn and put back out of the view.
  fingers: clench([0, RELAXED], [0.07, pose], [0.6, pose], [0.68, RELAXED]),
});
// Fingers closed on what they hold, measured on the skin of the glove, in
// metres.
const SABRE = hold({
  guard: [-0.001, 0.0329, 0.0355],
  blade: [0.5, 0.866, 0],
  edge: [0.9272, 0, 0.3746],
  pose: {
    index: [0.35, 1.23, 0.804],
    middle: [1.04, 0.99, 0.648],
    ring: [0.98, 0.93, 0.61],
    pinky: [0.8, 0.75, 0.493],
    thumb: [0.467, 0.722, 0.613, 0.613],
  },
});
const PICK = hold({
  guard: [-0.034, -0.0558, 0.0355],
  blade: [-0.2756, -0.9613, 0],
  edge: [0.9272, 0, 0.3746],
  pose: {
    index: [0.74, 0.69, 0.454],
    middle: [1.01, 0.96, 0.629],
    ring: [0.92, 0.87, 0.571],
    pinky: [0.65, 0.6, 0.395],
    thumb: [0.252, 0.621, 0.935, 0.34],
  },
});

// The weapon while the other hand is busy: down and out, held by its grip.
const ASIDE = path([
  [0, 0, 0, 0, 0, 0, 0],
  [0.12, 0.03, -0.03, 0.035, -0.16, -0.28, -0.3],
  [0.26, 0.055, -0.055, 0.05, -0.34, -0.5, -0.5],
  [0.42, 0.055, -0.06, 0.05, -0.36, -0.48, -0.46],
  [0.6, 0.03, -0.035, 0.03, -0.18, -0.24, -0.24],
  [0.78, 0, 0, 0, 0, 0, 0],
]);

const BLOWS = [
  // Cut across, from high on the left to low on the right: the blade leans
  // back over the shoulder, then turns with the forearm like a hand on a dial.
  {
    ...SABRE,
    hand: path([
      at(0, [-0.08, -0.2, -0.36], [0.3, 0.3, -0.9], [0, 0.9, 0.3]),
      at(0.07, [-0.24, -0.33, -0.24], [0.1, 0.6, -0.8], [-0.2, 0.8, 0.55]),
      at(0.155, [-0.2, 0, -0.33], [0, 0.7, -0.7], [-0.5, 0.6, 0.6]),
      at(
        0.215,
        [-0.19, 0.035, -0.335],
        [-0.02, 0.78, -0.62],
        [-0.62, 0.42, 0.6],
      ),
      at(0.262, [-0.12, 0.01, -0.43], [0.25, 0.4, -0.88], [-0.55, 0.8, 0.2]),
      at(0.3, [-0.02, -0.06, -0.49], [0.48, -0.1, -0.87], [-0.25, 0.93, -0.25]),
      at(
        0.335,
        [0.055, -0.12, -0.475],
        [0.62, -0.4, -0.67],
        [0.15, 0.85, -0.4],
      ),
      at(0.375, [0.115, -0.17, -0.44], [0.66, -0.6, -0.45], [0.5, 0.65, -0.2]),
      at(0.44, [0.12, -0.205, -0.4], [0.62, -0.62, -0.48], [0.55, 0.6, -0.1]),
      at(0.53, [0.02, -0.31, -0.34], [0.4, -0.65, -0.65], [0.35, 0.6, -0.4]),
      at(0.62, [-0.1, -0.38, -0.29], [0.3, -0.2, -0.9], [0.1, 0.8, -0.2]),
      at(0.86, [-0.05, -0.24, -0.36], [0.3, 0.3, -0.9], [0, 0.9, 0.3]),
    ]),
    shoulder: path([
      [0, 0, -0.05, 0.05],
      [0.17, -0.06, -0.03, 0.14],
      [0.3, 0.07, -0.06, -0.06],
      [0.42, 0.1, -0.12, -0.04],
      [0.7, 0, -0.1, 0.05],
    ]),
    pole: path([
      [0, -0.7, -0.7, 0.2],
      [0.17, -0.9, -0.35, 0.3],
      [0.3, -0.6, -0.8, 0.2],
      [0.6, -0.6, -0.8, 0.2],
    ]),
    lean: path([
      [0, 0, 0, 0],
      [0.18, 0.008, 0.022, 0.022],
      [0.31, -0.016, -0.026, -0.04],
      [0.42, -0.014, -0.022, -0.03],
      [0.74, 0, 0, 0],
    ]),
  },
  // Point down in the fist: raised to the eyes, driven in, torn out.
  {
    ...PICK,
    hand: path([
      at(0, [-0.08, -0.2, -0.36], [0.3, 0.3, -0.9], [0, 0.9, 0.3]),
      at(0.07, [-0.23, -0.33, -0.22], [0.2, 0.55, -0.8], [0.05, 0.7, 0.6]),
      at(0.16, [-0.16, 0.075, -0.32], [0.2, 0.88, -0.42], [-0.12, 0.42, 0.9]),
      at(0.215, [-0.15, 0.115, -0.33], [0.2, 0.94, -0.2], [-0.14, 0.2, 0.96]),
      at(
        0.262,
        [-0.085, 0.07, -0.42],
        [0.22, 0.94, -0.26],
        [-0.12, 0.26, 0.95],
      ),
      at(0.3, [-0.025, 0.015, -0.5], [0.24, 0.88, -0.42], [-0.1, 0.42, 0.9]),
      at(0.36, [-0.012, -0.03, -0.525], [0.4, 0.74, -0.54], [-0.08, 0.6, 0.8]),
      at(
        0.44,
        [-0.075, -0.05, -0.41],
        [0.42, 0.74, -0.52],
        [-0.25, 0.55, 0.78],
      ),
      at(0.54, [-0.17, -0.2, -0.3], [0.3, 0.62, -0.72], [-0.15, 0.7, 0.62]),
      at(0.64, [-0.18, -0.34, -0.28], [0.25, 0.4, -0.88], [0, 0.85, 0.4]),
      at(0.86, [-0.05, -0.24, -0.36], [0.3, 0.3, -0.9], [0, 0.9, 0.3]),
    ]),
    shoulder: path([
      [0, 0, -0.05, 0.05],
      [0.18, -0.02, 0.05, 0.12],
      [0.3, 0.06, 0, -0.1],
      [0.42, 0.03, -0.03, 0],
      [0.7, 0, -0.1, 0.05],
    ]),
    pole: path([
      [0, -0.7, -0.7, 0.2],
      [0.18, -0.95, -0.25, 0.25],
      [0.3, -0.85, -0.45, 0.2],
      [0.6, -0.7, -0.7, 0.2],
    ]),
    lean: path([
      [0, 0, 0, 0],
      [0.18, 0.018, 0.014, 0.014],
      [0.31, -0.036, -0.016, -0.02],
      [0.42, -0.016, -0.004, -0.006],
      [0.74, 0, 0, 0],
    ]),
  },
];
for (const blow of BLOWS)
  Object.assign(blow, {
    prop: "knife",
    weapon: ASIDE,
    length: 0.86,
    taken: 0.07, // the hand is out of the view: the knife is in it
    back: 0.6, // out of the view again: the knife is not
    away: [0.6, 0.86], // the hand returns to the weapon
  });

// The grenade in the palm, the thumb across its lever.
const CLUTCH = {
  index: [0.63, 0.63, 0.365],
  middle: [0.63, 0.63, 0.365],
  ring: [0.5, 0.5, 0.3],
  pinky: [0.45, 0.5, 0.3],
  thumb: [0.473, 0.378, 0.741, 0.204],
};
const THUMB_OFF = { ...CLUTCH, thumb: [0.28, 0.5, 0.42, 0.12] };
const LET_GO = {
  index: [0.1, 0.12, 0.08],
  middle: [0.04, 0.12, 0.08],
  ring: [0.1, 0.16, 0.1],
  pinky: [0.14, 0.2, 0.1],
  thumb: [0.1, 0.4, 0.05, 0.05],
  spread: 0.7,
};
/**
 * Up from the vest, which keeps the ring; cocked beside the head; thrown from
 * the shoulder; the open hand falls across the view, back to the weapon.
 */
const TOSS = {
  prop: "grenade",
  seat: seat(
    [-0.014, 0, 0.0505],
    [-0.1209, 0.9875, 0.1008],
    [-0.5403, -0.1506, 0.8279],
  ),
  fingers: clench(
    [0, RELAXED],
    [0.07, CLUTCH],
    [THROW.lever - 0.02, CLUTCH],
    [THROW.lever + 0.02, THUMB_OFF],
    [THROW.release - 0.012, THUMB_OFF],
    [THROW.release + 0.03, LET_GO],
    [0.36, LET_GO],
    [0.5, RELAXED],
  ),
  hand: path([
    at(0, [-0.08, -0.2, -0.36], [0.3, 0.3, -0.9], [0, 0.9, 0.3]),
    at(0.07, [-0.25, -0.33, -0.24], [0.1, 0.6, -0.8], [0.3, 0.6, 0.7]),
    at(0.125, [-0.235, -0.09, -0.3], [0.05, 0.85, -0.5], [0.5, 0.2, 0.8]),
    at(0.17, [-0.215, 0.02, -0.32], [0.05, 0.92, -0.4], [0.55, 0.1, 0.8]),
    at(0.205, [-0.195, 0.05, -0.335], [0, 0.94, -0.34], [0.72, 0, 0.68]),
    at(0.25, [-0.1, 0.035, -0.5], [0.15, 0.55, -0.82], [0.98, -0.1, 0.15]),
    at(0.3, [-0.01, -0.055, -0.53], [0.3, 0, -0.95], [0.95, 0.1, 0.3]),
    at(0.38, [0.03, -0.17, -0.45], [0.4, -0.45, -0.8], [0.9, 0.35, 0.25]),
    at(0.47, [-0.03, -0.31, -0.35], [0.35, -0.3, -0.89], [0.6, 0.75, 0]),
    at(0.56, [-0.09, -0.37, -0.29], [0.3, 0, -0.95], [0.2, 0.95, 0.1]),
    at(0.8, [-0.05, -0.24, -0.36], [0.3, 0.3, -0.9], [0, 0.9, 0.3]),
  ]),
  shoulder: path([
    [0, 0, -0.05, 0.05],
    [0.17, -0.03, 0.03, 0.12],
    [0.25, 0.05, 0.03, -0.08],
    [0.38, 0.07, -0.08, -0.06],
    [0.6, 0, -0.1, 0.05],
  ]),
  pole: path([
    [0, -0.7, -0.7, 0.2],
    [0.17, -0.85, -0.5, 0.2],
    [0.25, -0.75, -0.65, 0.15],
    [0.6, -0.7, -0.7, 0.2],
  ]),
  lean: path([
    [0, 0, 0, 0],
    [0.17, 0.006, 0.014, 0.012],
    [0.28, -0.012, -0.014, -0.014],
    [0.42, -0.006, -0.008, -0.008],
    [0.7, 0, 0, 0],
  ]),
  // The other hand keeps the weapon up by itself.
  weapon: path([
    [0, 0, 0, 0, 0, 0, 0],
    [0.16, 0.014, -0.014, 0.012, -0.05, -0.09, -0.09],
    [0.27, 0.018, -0.02, 0.004, -0.075, -0.12, -0.12],
    [0.45, 0.012, -0.014, 0.008, -0.04, -0.08, -0.08],
    [0.76, 0, 0, 0, 0, 0, 0],
  ]),
  length: 0.8,
  taken: 0.07,
  back: THROW.release,
  away: [THROW.duration, 0.8],
};
// What comes off on the way: when, how fast and with which spin.
const LOOSE = {
  ring: { at: 0.125, velocity: [-0.25, -1.6, 0.5], spin: [9, 4, -14] },
  lever: { at: THROW.lever, velocity: [-0.7, 1.9, 0.9], spin: [-24, 7, 9] },
};

const f = new T.Vector3(),
  l = new T.Vector3(),
  n = new T.Vector3(),
  p = new T.Vector3(),
  q = new T.Quaternion(),
  m = new T.Matrix4(),
  e = new T.Euler(),
  ONE = new T.Vector3(1, 1, 1);
const row = [];

/** Everything that places a hand, as last shown. */
const stance = () => ({
  position: new T.Vector3(),
  quaternion: new T.Quaternion(),
  pole: new T.Vector3(),
  shoulder: new T.Vector3(),
  limit: 0,
  fingers: {},
});

export class OffHand {
  constructor(root, mobile = false) {
    this.root = root;
    this.mobile = mobile;
    this.props = {};
    this.gesture = null;
    this.clock = 0;
    this.rate = 1;
    this.count = 0;
    /** Share of the hand the gesture owns: 0 on the weapon, 1 away. */
    this.weight = 0;
    /** What the gesture adds to the weapon's place and rotation. */
    this.position = new T.Vector3();
    this.rotation = new T.Vector3();
    /** Pitch, yaw and roll of the chest behind the blow. */
    this.lean = new T.Vector3();
    this.from = stance();
    this.shown = stance();
    this.loose = [];
    this.pose = {};
    this.mixed = {};
    this.blood = 0;
    this.bite = this.shock = 0;
    this.before = (age, matrix) => {
      this.place(Math.max(this.gesture.taken, this.clock - age * this.rate));
      matrix.compose(p, q, ONE).multiply(this.gesture.seat);
    };
  }

  load() {
    return Promise.all([this.loadKnife(), this.loadGrenade()]);
  }
  async loadKnife() {
    await loadGear("knife", this.mobile);
    const knife = this.carry("knife");
    this.fresh = new FreshBlood(knife, this.mobile);
    this.fresh.set(1);
    this.smear = new BladeSmear(this.root);
    await this.fresh.ready;
  }
  async loadGrenade() {
    await loadGear("grenade", this.mobile);
    const grenade = this.carry("grenade");
    this.loose = looseParts(grenade).map((part) => ({
      part,
      due: LOOSE[part.userData.part],
      parent: part.parent,
      position: part.position.clone(),
      quaternion: part.quaternion.clone(),
      velocity: new T.Vector3(),
      free: false,
    }));
    /** Its copy once thrown: see `letGo`. */
    this.flying = this.carry("flying", "grenade");
    for (const part of looseParts(this.flying)) part.removeFromParent();
  }

  /**
   * A copy of a piece the hand can hold. It waits behind the eye, drawn but
   * never seen, so that its shaders are ready before the first gesture.
   */
  carry(id, piece = id) {
    const prop = gear(piece);
    prop.matrixAutoUpdate = false;
    prop.matrix.makeTranslation(0, 0, 1);
    prop.traverse((o) => (o.frustumCulled = false));
    this.root.add(prop);
    return (this.props[id] = prop);
  }

  begin(gesture) {
    // From where the hand is, whatever it was doing: holding the weapon,
    // bringing a magazine, or the gesture that this one cuts short.
    [this.from, this.shown] = [this.shown, this.from];
    this.gesture = gesture;
    this.clock = this.bite = this.shock = 0;
    if (gesture === TOSS) this.gather();
  }

  /** A new grenade has its ring and its lever. */
  gather() {
    for (const piece of this.loose) {
      const { part, parent, position, quaternion } = piece;
      parent.add(part);
      part.position.copy(position);
      part.quaternion.copy(quaternion);
      part.visible = true;
      piece.free = false;
    }
  }
  /** The vest keeps the ring, the thumb frees the lever: both fall away. */
  shed(dt) {
    for (const piece of this.loose) {
      const { part, due, velocity } = piece;
      if (!piece.free) {
        if (this.held !== "grenade" || this.clock < due.at) continue;
        piece.free = true;
        velocity.fromArray(due.velocity);
        this.root.attach(part);
      }
      if (!part.visible) continue;
      velocity.y -= 9.8 * dt;
      part.position.addScaledVector(velocity, dt);
      part.quaternion.premultiply(
        q.setFromEuler(e.fromArray(due.spin.map((v) => v * dt))),
      );
      part.visible = part.position.y > -0.6;
    }
  }
  /**
   * The grenade leaves the hand. Returns the copy that starts its flight in
   * the view frame, or null when the hand is not seen holding one.
   */
  letGo() {
    if (this.held !== "grenade") return null;
    const { flying } = this;
    flying.matrix.copy(this.props.grenade.matrix);
    this.gone = true;
    this.show(null);
    flying.visible = true;
    return flying;
  }

  /** Something stopped the blade: it stays in a moment, then tears free. */
  strike(flesh) {
    if (this.gesture?.prop !== "knife") return;
    this.bite = flesh ? 0.085 : 0.05;
    this.shock = 1;
    if (flesh) this.blood = Math.min(1, this.blood + 0.6);
  }

  /** The hand has better to do: it belongs to the weapon again. */
  cancel() {
    this.gesture = null;
    this.weight = 0;
    this.position.set(0, 0, 0);
    this.rotation.set(0, 0, 0);
    this.lean.set(0, 0, 0);
    this.show(null);
    for (const { part, free } of this.loose) if (free) part.visible = false;
    if (this.flying) this.flying.visible = false;
  }

  /** Out of the view or full: what it was carrying is not in the hand. */
  get busy() {
    const g = this.gesture;
    return !!g && this.clock >= g.taken && this.clock < g.away[0];
  }

  show(name) {
    /** What the hand holds: "knife", "grenade" or null. */
    this.held = name;
    for (const key in this.props)
      if (key !== "flying") this.props[key].visible = key === name;
    if (name !== "knife") this.smear?.hide();
  }

  /**
   * One frame. The rules tell the progress of a blow (`melee`, 0 to 1), the
   * age of a throw (`thrown`, in seconds) and what the hand leans on (`lean`,
   * see lean.js), null when there is none.
   */
  update(
    dt,
    { melee = null, thrown = null, lean = null, aim = 0, hidden = false },
  ) {
    if (thrown != null && !this.throwing) {
      this.begin(TOSS);
      this.gone = false;
    }
    if (melee != null && !this.striking)
      this.begin(BLOWS[this.count++ % BLOWS.length]);
    if (lean && lean !== this.leaning) this.begin(lean);
    // Struck down on the way over, the body does not leave its hand behind.
    const off = !lean && this.leaning;
    if (off && this.gesture === off && this.clock < off.away[0]) this.cancel();
    this.throwing = thrown != null;
    this.striking = melee != null;
    this.leaning = lean;
    this.blood = Math.max(
      0,
      this.blood - dt * (this.blood > 0.3 ? 0.02 : 0.004),
    );
    this.fresh?.set(this.blood);
    if (hidden) return this.cancel();
    const g = this.gesture;
    if (!g) {
      this.show(null);
      return this.shed(dt);
    }
    this.rate = this.bite > 0 ? 0.1 : 1;
    this.bite -= dt;
    this.clock += dt * this.rate;
    // Until the contact or the release the rules keep the time.
    const age = g === TOSS ? thrown : melee * DURATION;
    if (age > this.clock && age < (g === TOSS ? THROW.release : CONTACT))
      this.clock = age;
    const t = this.clock;
    if (t >= g.length) return this.cancel();
    const [leave, home] = g.away;
    this.weight = 1 - smoother(clamp01((t - leave) / (home - leave)));
    // At the eye the weapon barely moves.
    const loose = 1 - aim * 0.8;
    g.weapon(t, row);
    this.position.fromArray(row).multiplyScalar(loose);
    this.rotation.fromArray(row, 3).multiplyScalar(loose);
    this.lean.fromArray(g.lean(t, row));
    this.shock = Math.max(0, this.shock - dt * 7);
    this.lean.x -= this.shock * 0.012;
    const holds = t >= g.taken && t < g.back && !(g === TOSS && this.gone);
    this.show(holds ? g.prop : null);
    this.shed(dt);
  }

  /** Where the gesture wants the hand at one time, in `p` and `q`. */
  place(t) {
    this.gesture.hand(t, row);
    p.fromArray(row);
    f.fromArray(row, 3).normalize();
    l.fromArray(row, 6);
    l.addScaledVector(f, -l.dot(f)).normalize();
    n.crossVectors(f, l);
    q.setFromRotationMatrix(m.makeBasis(f, l, n));
  }

  /**
   * Take the support hand from where the weapon wants it (`h`: position `pa`
   * and rotation `qa`, fingers `pose`), and carry what it holds.
   */
  take(h, target, pose, shoulder) {
    if (this.gesture) pose = this.lead(h, target, pose, shoulder);
    const { shown } = this;
    shown.position.copy(h.pa);
    shown.quaternion.copy(h.qa);
    shown.pole.copy(h.pole);
    shown.shoulder.copy(shoulder);
    shown.limit = target.wristLimit;
    blendPose(pose, pose, 0, shown.fingers);
    return pose;
  }
  lead(h, target, pose, shoulder) {
    const g = this.gesture,
      { from } = this,
      t = this.clock,
      w = this.weight,
      k = smoother(clamp01(t / g.taken));
    const held = this.props[g.prop];
    if (g.prop === "knife" && held?.visible) this.smear.draw(this.before);
    this.place(t);
    if (this.shock > 0) {
      // The shiver of a blade caught in bone.
      const shiver = this.shock * this.shock;
      p.x += Math.sin(this.shock * 80) * 0.0025 * shiver;
      p.y += Math.sin(this.shock * 105 + 1) * 0.003 * shiver;
    }
    h.pa.lerp(p.lerp(from.position, 1 - k), w);
    h.qa.slerp(q.slerp(from.quaternion, 1 - k), w);
    f.fromArray(g.pole(t, row))
      .normalize()
      .lerp(from.pole, 1 - k);
    h.pole.lerp(f, w).normalize();
    f.fromArray(g.shoulder(t, row)).lerp(from.shoulder, 1 - k);
    shoulder.lerp(f, w);
    const { lerp } = T.MathUtils;
    target.wristLimit = lerp(
      target.wristLimit,
      lerp(from.limit, g.wrist ?? 0.85, k),
      w,
    );
    target.stretch = lerp(1, g.stretch ?? 1, k * w);
    if (held?.visible) {
      held.matrix.compose(h.pa, h.qa, ONE).multiply(g.seat);
      held.matrixWorldNeedsUpdate = true;
    }
    const hand = blendPose(from.fingers, g.fingers(t, this.pose), k, this.pose);
    return blendPose(pose, hand, w, this.mixed);
  }

  dispose() {
    this.fresh?.dispose();
    this.smear?.dispose();
  }
}
