import * as T from "three";
import { approach, Spring3 } from "./springs.js";

// What the gestures of both bare hands share: the bottle of the tonics
// (tonic.js) and the syringe of the aid posts (syringe.js). A thing leads: it
// follows a path of its own in the view frame and the hands follow it. The
// view model hands over to them once the weapon is down, and takes it up
// again when they are done.

const x = new T.Vector3(),
  y = new T.Vector3(),
  z = new T.Vector3(),
  p = new T.Vector3(),
  q = new T.Quaternion(),
  e = new T.Euler(),
  row = [],
  ONE = new T.Vector3(1, 1, 1);

const hand = () => ({
  knuckle: new T.Vector3(),
  forward: new T.Vector3(0, 0, -1),
  lateral: new T.Vector3(0, 1, 0),
  matrix: new T.Matrix4(),
  pole: new T.Vector3(),
  pose: {},
});

export class BareHands {
  constructor(vm, name) {
    this.vm = vm;
    this.root = new T.Group();
    this.root.name = name;
    this.root.visible = false;
    vm.root.add(this.root);
    /** What is in the hands, once it is loaded. */
    this.current = null;
    this.request = null;
    this.recovered = false;
    this.left = hand();
    this.right = hand();
    this.sway = new T.Matrix4();
    // What the hands feel: a strain, and what gives way.
    this.shove = new Spring3(260, 20);
    this.jolt = new Spring3(240, 17);
    this.lag = new Spring3(70, 13);
    this.stride = this.phase = this.clock = 0;
  }
  /** Everything in sight, for the renderer to prepare it. */
  expose() {
    this.root.visible = true;
    this.root.traverse((o) => (o.visible = true));
  }
  begin(state) {
    this.stop();
    this.prepare();
    this.request = state;
    this.recovered = false;
    this.clock = 0;
    for (const spring of [this.shove, this.jolt, this.lag]) spring.reset();
  }
  /** Whether the hands are out of the view, before the gesture or after. */
  away(s, { lower, recover }) {
    const t = this.request.elapsed;
    if (this.current && !s.hidden && t >= lower && t < recover) {
      this.root.visible = true;
      return false;
    }
    this.root.visible = false;
    if (t >= recover && !this.recovered) {
      this.recovered = true;
      this.vm.draw(false);
    }
    return true;
  }
  /** True on the frame that goes past a moment. */
  passed(time, t) {
    return this.clock < time && t >= time;
  }
  /** Steps, breath, the weight that lags behind the look. */
  follow(s, strain = 0, raise = 0) {
    const { dt } = s,
      still = s.shake === false ? 0.35 : 1;
    this.stride = approach(this.stride, Math.min(1.4, s.speed || 0), 7, dt);
    this.phase += dt * (s.stepRate || 1.9) * Math.PI;
    const rate = (look) =>
      T.MathUtils.clamp((look || 0) / Math.max(dt, 1e-3), -6, 6) * still;
    this.lag.target.set(rate(s.lookY) * -0.016, rate(s.lookX) * -0.022, 0);
    for (const spring of [this.shove, this.jolt, this.lag]) spring.update(dt);
    const step = this.stride * still,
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
        raise,
      0,
    );
    this.sway.compose(p, q, ONE);
  }
  /** Both arms reach for where their hands have been put. */
  reach(t, { shoulder, pole, fingers }) {
    const { vm } = this,
      { arms } = vm;
    for (const side of ["left", "right"]) {
      const h = this[side];
      arms.shoulderOffset[side].fromArray(shoulder[side](t, row));
      h.pole.fromArray(pole[side](t, row)).normalize();
      arms.solve(side, h, h.pole, fingers[side](t, h.pose));
    }
    arms.root.visible = true;
    if (vm.weapon) vm.weapon.visible = false;
    vm.muzzleLight.intensity = 0;
    this.clock = t;
  }
  stop() {
    this.root.visible = false;
    this.request = null;
  }
  dispose() {
    this.root.removeFromParent();
    this.current = null;
  }
}

/** Puts a hand where a matrix says: its knuckle, its two axes. */
export function take(h, matrix) {
  h.knuckle.setFromMatrixPosition(matrix);
  h.forward.setFromMatrixColumn(matrix, 0);
  h.lateral.setFromMatrixColumn(matrix, 1);
}

/** Leads a hand from one row of a path (gesture.js `at`), swayed, toward where
 * it already is: `held` of the way. */
export function lead(h, from, sway, held = 0) {
  h.knuckle.lerp(p.fromArray(from).applyMatrix4(sway), 1 - held);
  h.forward.lerp(p.fromArray(from, 3).normalize(), 1 - held);
  h.lateral.lerp(p.fromArray(from, 6).normalize(), 1 - held);
}

/** The matrix of a hand from its three vectors. */
export function frame(h) {
  x.copy(h.forward).normalize();
  y.copy(h.lateral);
  y.addScaledVector(x, -y.dot(x)).normalize();
  return h.matrix.makeBasis(x, y, z.crossVectors(x, y)).setPosition(h.knuckle);
}

/** What was thrown flies on by itself, turning about its middle. */
export function fly(matrix, thrown, middle, { velocity, axis, spin }, time) {
  matrix.copy(thrown);
  p.setFromMatrixPosition(matrix);
  x.copy(middle).applyMatrix4(matrix);
  matrix.setPosition(p.sub(x));
  matrix.premultiply(
    turned.makeRotationAxis(y.fromArray(axis).normalize(), spin * time),
  );
  x.addScaledVector(p.fromArray(velocity), time);
  x.y -= 4.9 * time * time;
  return matrix.premultiply(turned.makeTranslation(x));
}
const turned = new T.Matrix4();
