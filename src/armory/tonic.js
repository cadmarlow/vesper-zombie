import * as T from "three";
import { TONIC } from "../content/services.js";
import { Draught, FULL, Organ } from "./bottle.js";
import { gear, loadGear, looseParts } from "./gear.js";
import { at, clench, path, RELAXED, seat } from "./gesture.js";
import { fitGlass } from "./glass.js";
import { approach, clamp01, phase, smooth, Spring3 } from "./springs.js";

// A tonic, drunk on the spot. The left hand brings the bottle by its neck and
// shows its label; the right one breaks the wax and pulls the cork; two long
// swallows, against the light; the bottle is thrown away. The bottle leads:
// it follows a path of its own and the hands follow it. Times are in seconds
// from the purchase (TONIC), places in the view frame, in metres.

const { crack: CRACK, toss: RELEASE } = TONIC;
/** Middle of the wax head, and the rim, on the axis of the bottle. */
const HEAD = 0.162,
  RIM = 0.163;

/** Rim of the bottle, its axis from foot to rim, where its label looks. */
const BOTTLE = path([
  at(0.18, [-0.27, -0.36, -0.24], [-0.4, 0.88, 0.2], [0.6, 0.2, 0.75]),
  at(0.33, [-0.12, -0.07, -0.33], [-0.22, 0.95, -0.12], [0.3, 0.15, 0.94]),
  at(0.42, [-0.06, 0.01, -0.335], [-0.1, 0.94, -0.32], [0.12, 0.34, 0.93]),
  at(0.56, [-0.055, 0.004, -0.33], [-0.06, 0.95, -0.28], [0.1, 0.3, 0.95]),
  at(0.7, [-0.04, -0.02, -0.325], [0.06, 0.98, -0.18], [0.08, 0.2, 0.97]),
  at(0.9, [-0.035, -0.026, -0.32], [0.1, 0.98, -0.12], [0.06, 0.14, 0.98]),
  at(1.05, [-0.055, -0.05, -0.31], [0.06, 1, 0.04], [0.05, -0.03, 1]),
  at(1.24, [-0.068, -0.095, -0.24], [-0.02, 0.8, 0.6], [0, -0.6, 0.8]),
  at(1.39, [-0.074, -0.126, -0.13], [-0.12, 0, 0.99], [-0.14, -0.98, 0]),
  at(
    TONIC.consume,
    [-0.075, -0.13, -0.105],
    [-0.24, -0.66, 0.71],
    [-0.36, -0.69, -0.63],
  ),
  at(
    1.66,
    [-0.075, -0.13, -0.105],
    [-0.21, -0.78, 0.59],
    [-0.33, -0.56, -0.76],
  ),
  at(1.96, [-0.075, -0.13, -0.105], [-0.2, -0.83, 0.52], [-0.32, -0.49, -0.81]),
  at(2.05, [-0.11, -0.145, -0.18], [-0.28, -0.3, 0.91], [-0.4, -0.88, -0.25]),
  at(2.13, [-0.24, -0.14, -0.3], [-0.55, 0.4, 0.73], [-0.3, -0.86, 0.35]),
  at(2.2, [-0.35, -0.2, -0.33], [-0.8, 0.4, 0.45], [-0.3, -0.85, 0.35]),
  at(2.3, [-0.4, -0.42, -0.26], [-0.8, 0.5, 0.3], [-0.2, -0.7, 0.6]),
]);
/** How it flies once thrown. */
const FLIGHT = { velocity: [-1.9, 0.5, -0.6], axis: [0.3, 0.5, 0.8], spin: 9 };

/** The hand that opens, away from the bottle; it leaves with the cork. */
const FREE = path([
  at(0.28, [0.27, -0.42, -0.2], [-0.5, 0.6, -0.6], [-0.4, 0.4, 0.8]),
  at(0.44, [0.12, -0.12, -0.29], [-0.6, 0.45, -0.65], [-0.6, 0.2, 0.75]),
  at(0.58, [0.02, -0.01, -0.32], [-0.5, 0.6, -0.6], [-0.7, 0.1, 0.7]),
  at(TONIC.open, [0.0, 0.0, -0.31], [-0.7, 0.6, -0.3], [-0.4, 0, 0.9]),
  at(0.98, [0.07, 0.035, -0.29], [-0.75, 0.6, -0.25], [-0.35, 0, 0.93]),
  at(1.12, [0.2, -0.1, -0.26], [-0.6, 0.6, -0.5], [-0.3, 0.4, 0.86]),
  at(1.28, [0.3, -0.4, -0.2], [-0.4, 0.6, -0.65], [-0.4, 0.5, 0.75]),
]);
/** How far that hand has turned around the neck. */
const TWIST = path([
  [0.58, 0.45],
  [CRACK - 0.03, 0.42],
  [CRACK + 0.03, 0.72],
  [CRACK + 0.09, 0.78],
  [TONIC.open, 1.4],
]);
const START = 0.42;
/** On a phone the ammunition stands where the label is shown: how much higher
 * both hands hold it there. */
const RAISE = path([
  [0.2, 0],
  [0.44, 0.045],
  [0.95, 0.045],
  [1.3, 0],
]);

/** What is left in the bottle, in millilitres. */
const LEFT = path([
  [TONIC.consume - 0.02, FULL],
  [TONIC.consume + 0.2, 150],
  [TONIC.secondSip, 146],
  [TONIC.secondSip + 0.2, 42],
]);

const SHOULDER = {
  left: path([
    [0.2, -0.02, -0.1, 0.02],
    [0.46, 0, 0, -0.06],
    [1.1, 0, 0, -0.06],
    [1.52, -0.02, 0.06, -0.04],
    [1.93, -0.02, 0.06, -0.04],
    [2.3, -0.06, -0.06, 0],
  ]),
  right: path([
    [0.28, 0.03, -0.1, 0.02],
    [0.6, 0, 0.02, -0.08],
    [0.91, 0, 0.02, -0.08],
    [1.28, 0.03, -0.1, 0.02],
  ]),
};
const POLE = {
  left: path([
    [0.2, -0.8, -0.7, 0.2],
    [0.5, -0.9, -0.55, 0.1],
    [1.2, -0.9, -0.5, 0.1],
    [1.52, -0.95, -0.25, 0],
    [2.3, -0.9, -0.4, 0.1],
  ]),
  right: path([
    [0.3, 0.8, -0.7, 0.2],
    [0.6, 0.9, -0.4, 0.1],
    [1.28, 0.8, -0.7, 0.2],
  ]),
};

// Fingers closed on the glass and on the wax, measured on the skin of the
// gloves.
const HOLD = {
  index: [0.735, 0.591, 0.315],
  middle: [0.465, 0.614, 0.315],
  ring: [0.24, 0.613, 0.264],
  pinky: [-0.1, 0.428, 0.064],
  thumb: [0.44, 0.443, 0.435, 0.705],
};
const OPEN = {
  index: [0.12, 0.16, 0.1],
  middle: [0.08, 0.14, 0.1],
  ring: [0.1, 0.18, 0.1],
  pinky: [0.05, 0.2, 0.1],
  thumb: [0.15, 0.3, 0.1, 0.1],
  spread: 0.6,
};
const PULL = {
  index: [0.397, 1.032, 0.57],
  middle: [0.42, 0.617, 0.341],
  ring: [0.24, 0.754, 0.398],
  pinky: [0.75, 0.8, 0.45],
  thumb: [1.1, -0.2, 0.3, 0.151],
};
const CLAW = {
  index: [0.25, 0.6, 0.34],
  middle: [0.2, 0.45, 0.25],
  ring: [0.1, 0.5, 0.28],
  pinky: [0.5, 0.6, 0.35],
  thumb: [0.75, 0.15, 0.15, 0.1],
  spread: 0.3,
};
const FINGERS = {
  left: clench([RELEASE - 0.02, HOLD], [RELEASE + 0.05, OPEN], [2.3, RELAXED]),
  right: clench(
    [0.28, RELAXED],
    [0.42, CLAW],
    [0.56, CLAW],
    [0.64, PULL],
    [1.16, PULL],
    [1.28, RELAXED],
  ),
};
// The bottle in the left hand and the wax head in the right one.
const GRIP = seat(
    [0.0007, -0.0996, 0.0746],
    [-0.12, 0.958, -0.258],
    [-0.775, 0.071, 0.624],
  ),
  LID = seat(
    [0.008, -0.0057, -0.0478],
    [0.684, 0.137, 0.716],
    [-0.532, 0.094, 0.49],
  );
const GRIPPED = GRIP.clone().invert(),
  LIDDED = LID.clone().invert();

const row = [],
  x = new T.Vector3(),
  y = new T.Vector3(),
  z = new T.Vector3(),
  p = new T.Vector3(),
  m = new T.Matrix4(),
  q = new T.Quaternion(),
  e = new T.Euler(),
  UP = new T.Vector3(0, 1, 0),
  ONE = new T.Vector3(1, 1, 1);

/** Bottles only exist in the waves: the run loader awaits them there. */
export const loadTonic = (mobile) =>
  loadGear("tonic", mobile).catch((error) =>
    console.warn("Tonic unavailable", error),
  );

const hand = () => ({
  knuckle: new T.Vector3(),
  forward: new T.Vector3(0, 0, -1),
  lateral: new T.Vector3(0, 1, 0),
  matrix: new T.Matrix4(),
  pole: new T.Vector3(),
  pose: {},
});

export class TonicView {
  constructor(vm) {
    this.vm = vm;
    this.root = new T.Group();
    this.root.name = "tonic-action";
    this.root.visible = false;
    vm.root.add(this.root);
    /** The bottle in the hands: its root, its cap. */
    this.current = null;
    this.request = null;
    this.recovered = false;
    this.left = hand();
    this.right = hand();
    this.bottle = new T.Matrix4();
    this.sway = new T.Matrix4();
    // What the hands feel: the strain, the wax that breaks, the cork.
    this.shove = new Spring3(260, 20);
    this.jolt = new Spring3(240, 17);
    this.lag = new Spring3(70, 13);
    this.stride = this.phase = 0;
  }
  /** Built once, when the arms and the bottle are both loaded. */
  prepare(root = gear("tonic")) {
    if (this.current || !root) return;
    const parts = Object.fromEntries(
      looseParts(root).map((part) => [part.userData.part, part]),
    );
    root.traverse((o) => {
      o.frustumCulled = false;
      if (o.isMesh && o.material.userData.bottle) fitGlass(o, root);
    });
    root.matrixAutoUpdate = false;
    for (const part of Object.values(parts)) part.matrixAutoUpdate = false;
    this.root.add(root);
    this.chips = Array.from({ length: 9 }, (_, i) => {
      const chip = i ? parts.crumb.clone() : parts.crumb;
      this.root.add(chip);
      return { chip, position: new T.Vector3(), velocity: new T.Vector3() };
    });
    const kinds = (what) =>
      Object.fromEntries(
        Object.keys(parts)
          .filter((name) => name.startsWith(what))
          .map((name) => [name.slice(what.length), parts[name]]),
      );
    this.labels = kinds("label_");
    for (const label of Object.values(this.labels)) label.matrix.identity();
    this.organ = new Organ(kinds("organ_"));
    this.current = { root, cap: parts.cap };
    this.draught = new Draught(this.vm.mobile);
    this.stop();
  }
  /** Everything in sight, for the renderer to prepare it. */
  expose() {
    this.root.visible = true;
    this.root.traverse((o) => (o.visible = true));
  }
  start(state) {
    this.stop();
    this.prepare();
    this.request = state;
    this.recovered = false;
    this.clock = 0;
    for (const spring of [this.shove, this.jolt, this.lag]) spring.reset();
    if (!this.current) return;
    for (const [kind, label] of Object.entries(this.labels))
      label.visible = kind === state.kind;
    this.organ.choose(state.kind);
    for (const { chip } of this.chips) chip.visible = false;
    this.current.cap.visible = true;
    this.draught.fill(state.kind);
  }
  /** One frame; `s` as in `ViewModel.update`. False: nothing in the hands. */
  draw(s) {
    const state = s.tonic,
      { vm } = this;
    if (state !== this.request) this.start(state);
    const t = state.elapsed;
    if (!this.current || s.hidden || t < TONIC.lower || t >= TONIC.recover) {
      this.root.visible = false;
      if (t >= TONIC.recover && !this.recovered) {
        this.recovered = true;
        vm.draw(false);
      }
      return false;
    }
    this.root.visible = true;
    this.feel(s, t);
    this.place(t);
    this.fall(s, t);
    this.draught.volume = LEFT(t, row)[0];
    this.draught.update(
      s.dt,
      this.current.root,
      s.tilt || 0,
      vm.root.parent.children,
    );
    this.organ.update(
      s.dt,
      this.draught.up,
      this.current.root.worldToLocal(p.set(0, 0, 0)).multiplyScalar(1000),
    );
    for (const side of ["left", "right"]) {
      const { arms } = vm,
        h = this[side];
      arms.shoulderOffset[side].fromArray(SHOULDER[side](t, row));
      h.pole.fromArray(POLE[side](t, row)).normalize();
      arms.solve(side, h, h.pole, FINGERS[side](t, h.pose));
    }
    vm.arms.root.visible = true;
    if (vm.weapon) vm.weapon.visible = false;
    vm.muzzleLight.intensity = 0;
    this.clock = t;
    return true;
  }
  /** Steps, breath, the weight that lags behind the look; and the shocks. */
  feel(s, t) {
    const { dt } = s,
      passed = (time) => this.clock < time && t >= time;
    if (passed(CRACK)) {
      this.jolt.impulse(0.2, -3.4, 0.6);
      this.shove.impulse(-0.06, -0.05, 0.02);
      this.scatter(0, 6);
    }
    if (passed(TONIC.open)) {
      this.jolt.impulse(1.5, 1.2, 1.6);
      this.shove.impulse(-0.2, -0.32, 0.08);
      this.scatter(6, 9);
    }
    for (const sip of [TONIC.consume, TONIC.secondSip])
      if (passed(sip)) {
        this.jolt.impulse(-1.1, 0, 0.25);
        this.draught.agitation = 1;
      }
    const still = s.shake === false ? 0.35 : 1;
    this.stride = approach(this.stride, Math.min(1.4, s.speed || 0), 7, dt);
    this.phase += dt * (s.stepRate || 1.9) * Math.PI;
    const rate = (look) =>
      T.MathUtils.clamp((look || 0) / Math.max(dt, 1e-3), -6, 6) * still;
    this.lag.target.set(rate(s.lookY) * -0.016, rate(s.lookX) * -0.022, 0);
    for (const spring of [this.shove, this.jolt, this.lag]) spring.update(dt);
    const step = this.stride * still,
      strain =
        smooth(clamp01((t - 0.58) / 0.1)) *
        (1 - smooth(clamp01((t - 0.9) / 0.03))),
      { value } = this.lag;
    q.setFromEuler(
      e.set(
        value.x + Math.sin(s.time * 1.35) * 0.006,
        value.y + Math.sin(this.phase) * 0.018 * step,
        value.y * 0.5 + Math.sin(this.phase) * 0.022 * step,
      ),
    );
    p.set(
      Math.sin(this.phase) * 0.007 * step +
        Math.sin(s.time * 47) * 0.0005 * strain,
      Math.cos(this.phase * 2) * 0.004 * step +
        Math.sin(s.time * 1.35 + 0.6) * 0.0016 +
        Math.sin(s.time * 41) * 0.0005 * strain +
        (this.vm.mobile ? RAISE(t, row)[0] : 0),
      0,
    );
    this.sway.compose(p, q, ONE);
  }
  /** The bottle on its path and the hands on the bottle. */
  place(t) {
    const { bottle, left, right, current } = this;
    BOTTLE(t, row);
    y.fromArray(row, 3).normalize();
    z.fromArray(row, 6);
    z.addScaledVector(y, -z.dot(y)).normalize();
    bottle
      .makeBasis(x.crossVectors(y, z), y, z)
      .setPosition(p.fromArray(row).addScaledVector(y, -RIM));
    // The shocks turn it around the hand that holds it.
    const { value: j } = this.jolt;
    m.makeRotationFromEuler(e.set(j.x * 0.06, j.y * 0.06, j.z * 0.06));
    p.set(0, 0.104, 0);
    m.setPosition(p);
    bottle.multiply(m).multiply(m.makeTranslation(0, -0.104, 0));
    bottle.premultiply(m.makeTranslation(this.shove.value));
    bottle.premultiply(this.sway);
    this.take(left, m.multiplyMatrices(bottle, GRIPPED));

    const turn = TWIST(t, row)[0],
      { cap } = current;
    // On the wax, then away with it.
    m.makeRotationY(turn).setPosition(0, HEAD, 0).premultiply(bottle);
    this.take(right, m.multiply(LIDDED));
    const held = phase(t, 0.44, 0.62) * (1 - phase(t, TONIC.open, 1.06));
    if (held < 1) {
      FREE(t, row);
      right.knuckle.lerp(p.fromArray(row).applyMatrix4(this.sway), 1 - held);
      right.forward.lerp(p.fromArray(row, 3).normalize(), 1 - held);
      right.lateral.lerp(p.fromArray(row, 6).normalize(), 1 - held);
    }
    current.root.matrix.copy(bottle);
    if (t < TONIC.open) {
      cap.matrix.makeRotationY(turn - START).setPosition(0, HEAD, 0);
    } else {
      frame(right);
      cap.matrix
        .copy(bottle)
        .invert()
        .multiply(right.matrix)
        .multiply(LID)
        .multiply(m.makeRotationY(-START));
    }
    cap.visible = t < 1.28;
    if (t > RELEASE) this.fly(t - RELEASE);
    current.root.updateMatrixWorld(true);
  }
  /** Thrown away: the hand goes on by itself. */
  fly(time) {
    if (!this.thrown) this.thrown = this.current.root.matrix.clone();
    const { matrix } = this.current.root;
    matrix.copy(this.thrown);
    p.setFromMatrixPosition(matrix);
    const middle = x.set(0, 0.08, 0).applyMatrix4(matrix);
    matrix.setPosition(p.sub(middle));
    matrix.premultiply(
      m.makeRotationAxis(
        y.fromArray(FLIGHT.axis).normalize(),
        FLIGHT.spin * time,
      ),
    );
    middle.addScaledVector(p.fromArray(FLIGHT.velocity), time);
    middle.y -= 4.9 * time * time;
    matrix.premultiply(m.makeTranslation(middle));
  }
  take(h, matrix) {
    h.knuckle.setFromMatrixPosition(matrix);
    h.forward.setFromMatrixColumn(matrix, 0);
    h.lateral.setFromMatrixColumn(matrix, 1);
  }
  /** Chips of wax spring from the torn line. */
  scatter(from, to) {
    const { matrix } = this.current.root;
    for (let i = from; i < to; i++) {
      const { chip, position, velocity } = this.chips[i],
        a = i * 2.4 + 0.5,
        size = 1.1 + ((i * 0.37) % 1.3);
      velocity.set(Math.cos(a), 0.7, Math.sin(a));
      position
        .set(velocity.x * 0.0175, 0.156, velocity.z * 0.0175)
        .applyMatrix4(matrix);
      velocity
        .transformDirection(matrix)
        .multiplyScalar(0.3 + 0.45 * ((i * 0.61) % 1));
      chip.scale.setScalar(size);
      chip.visible = true;
    }
  }
  fall({ dt, tilt = 0 }) {
    for (const [i, { chip, position, velocity }] of this.chips.entries()) {
      if (!chip.visible) continue;
      velocity.y -= 9.8 * Math.cos(tilt) * dt;
      velocity.z += 9.8 * Math.sin(tilt) * dt;
      position.addScaledVector(velocity, dt);
      q.setFromEuler(e.set(19 * dt, (i - 4) * 6 * dt, 13 * dt));
      chip.quaternion.multiply(q);
      chip.matrix.compose(position, chip.quaternion, chip.scale);
      chip.visible = position.y > -0.5;
    }
  }
  stop() {
    this.root.visible = false;
    this.request = this.thrown = null;
  }
  dispose() {
    this.root.removeFromParent();
    this.current = null;
  }
}

/** The matrix of a hand from its three vectors. */
function frame(h) {
  x.copy(h.forward).normalize();
  y.copy(h.lateral);
  y.addScaledVector(x, -y.dot(x)).normalize();
  h.matrix.makeBasis(x, y, z.crossVectors(x, y)).setPosition(h.knuckle);
}
