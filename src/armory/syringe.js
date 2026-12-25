import * as T from "three";
import { SERUM } from "../content/services.js";
import { BareHands, fly, frame, lead, take } from "./barehands.js";
import { Dose, STROKE } from "./dose.js";
import { gear, loadGear, looseParts } from "./gear.js";
import { at, clench, path, RELAXED } from "./gesture.js";
import { clamp01, phase, pulse, smooth } from "./springs.js";

// A syringe of serum, taken standing in front of the rack. The right hand
// holds it up by its flange, needle to the ceiling; the left one tears the red
// rubber off; the thumb chases the bubble out. Then the left forearm comes
// across, fist closed, and the needle goes in where the skin is bare, between
// the strap and the sleeve. A thread of blood comes up into the glass, and
// everything goes down. Times are in seconds from the purchase (SERUM), places
// in the view frame, in metres.

/** Tip of the needle, in the frame of the syringe. */
const TIP = -0.15;
/** Where the needle meets the skin, which way it leans, how deep it goes. */
const VEIN = [-0.0229, -0.0911, -0.3172],
  LEAN = [0.533, 0.836, 0.125],
  WINGS = [0.655, -0.314, -0.688],
  DEEP = 0.017;
const into = (depth) => VEIN.map((v, i) => v - LEAN[i] * depth);

/** Tip of the needle, the axis from there to the thumb, one of the wings. */
const SYRINGE = path([
  at(0.18, [0.2, -0.16, -0.24], [0.1, -0.98, 0.1], [-0.9, 0, -0.4]),
  at(0.36, [0.07, 0.07, -0.315], [0.16, -0.97, 0.16], [-0.86, -0.1, -0.5]),
  at(0.52, [0.028, 0.105, -0.325], [0.14, -0.98, 0.12], [-0.84, -0.1, -0.54]),
  at(0.72, [0.026, 0.104, -0.32], [0.13, -0.98, 0.13], [-0.84, -0.1, -0.54]),
  at(0.86, [0.03, 0.095, -0.315], [0.16, -0.97, 0.16], [-0.82, -0.1, -0.56]),
  at(1.04, [0.026, 0.09, -0.312], [0.2, -0.97, 0.14], [-0.8, -0.14, -0.58]),
  at(1.16, [-0.05, 0.05, -0.33], [0.78, -0.55, 0.3], [-0.4, -0.25, -0.88]),
  at(1.28, [-0.06, -0.01, -0.325], [0.86, 0.42, 0.28], [0.3, 0, -0.95]),
  at(1.38, into(-0.075), LEAN, WINGS),
  at(1.42, into(-0.07), LEAN, WINGS),
  at(SERUM.prick, into(0), LEAN, WINGS),
  at(1.485, into(DEEP), LEAN, WINGS),
  at(1.51, into(DEEP), LEAN, WINGS),
  at(1.6, into(DEEP - 0.002), LEAN, WINGS),
  at(1.75, into(DEEP - 0.002), LEAN, WINGS),
  at(1.95, into(DEEP), LEAN, WINGS),
  at(2.4, into(DEEP), LEAN, WINGS),
  at(2.45, into(DEEP - 0.001), LEAN, WINGS),
  at(SERUM.pull, into(0.004), LEAN, WINGS),
  at(2.58, into(-0.07), [0.66, 0.6, 0.44], WINGS),
  at(2.68, [0.05, -0.02, -0.35], [0.86, 0.3, 0.4], [0.3, 0.2, -0.9]),
  at(2.78, [0.17, -0.06, -0.36], [0.98, -0.05, 0.2], [0.1, 0.4, -0.9]),
  at(2.9, [0.26, -0.3, -0.28], [0.9, -0.4, 0.2], [0.1, 0.4, -0.9]),
]);
/** How it flies once thrown. */
const FLIGHT = { velocity: [1.7, 0.7, -0.7], axis: [0.2, 0.3, -0.9], spin: 11 };
const MIDDLE = new T.Vector3(0, -0.04, 0);

/** The other hand: the rubber, then its own forearm offered to the needle. */
const OFFER = path([
  at(0.3, [-0.24, -0.4, -0.22], [0.4, 0.75, -0.5], [0.4, 0.4, 0.8]),
  at(0.48, [-0.09, 0.05, -0.33], [0.62, 0.7, -0.36], [0.2, 0.3, 0.92]),
  at(0.6, [-0.03, 0.115, -0.33], [0.78, 0.5, -0.38], [0.1, 0.45, 0.88]),
  at(
    SERUM.uncap,
    [-0.035, 0.125, -0.325],
    [0.76, 0.52, -0.38],
    [0.1, 0.5, 0.86],
  ),
  at(0.84, [-0.12, 0.135, -0.31], [0.6, 0.68, -0.42], [0.16, 0.4, 0.9]),
  at(0.96, [-0.22, -0.02, -0.3], [0.5, 0.6, -0.62], [0.1, 0.6, 0.79]),
  at(1.1, [-0.12, -0.24, -0.34], [0.7, 0.25, -0.67], [-0.3, 0.2, -0.9]),
  at(1.26, [0.095, -0.07, -0.41], [0.82, 0.3, -0.49], [-0.45, 0.5, -0.74]),
  at(1.38, [0.105, -0.055, -0.41], [0.82, 0.32, -0.48], [-0.45, 0.5, -0.74]),
  at(1.41, [0.105, -0.055, -0.41], [0.82, 0.32, -0.48], [-0.45, 0.5, -0.74]),
  at(2.52, [0.105, -0.055, -0.41], [0.82, 0.32, -0.48], [-0.45, 0.5, -0.74]),
  at(2.56, [0.105, -0.055, -0.41], [0.82, 0.32, -0.48], [-0.45, 0.5, -0.74]),
  at(2.7, [0.07, -0.16, -0.41], [0.85, 0.2, -0.48], [-0.38, 0.4, -0.83]),
  at(2.9, [-0.1, -0.4, -0.3], [0.8, 0.2, -0.56], [-0.3, 0.6, -0.74]),
]);

/** Millimetres the thumb has pushed. */
const PUSH = path([
  [0.94, 0],
  [SERUM.purge, 2.6],
  [1.08, 3],
  [SERUM.flash, 3],
  [1.7, 0.6],
  [1.78, 0.8],
  [1.9, 7],
  [2.24, 40],
  [SERUM.pressed, STROKE],
  [3, STROKE],
]);
/** The blood in the glass: how high it has come, how dense, how much is mixed
 * in for good. */
const BLOOD = path([
  [1.55, 0, 0, 0],
  [1.7, 9, 1, 0],
  [1.84, 17, 1, 0.12],
  [2.05, 15, 0.8, 0.45],
  [2.36, 4, 0.7, 0.7],
]);

const SHOULDER = {
  left: path([
    [0.3, -0.02, -0.1, 0.02],
    [0.58, 0, 0.02, -0.06],
    [0.96, -0.02, 0, -0.02],
    [1.28, -0.04, 0.06, -0.08],
    [2.5, -0.04, 0.06, -0.08],
    [2.9, -0.04, -0.06, 0],
  ]),
  right: path([
    [0.2, 0.03, -0.1, 0.02],
    [0.5, 0.02, 0, -0.04],
    [1.04, 0.02, 0, -0.04],
    [1.38, 0.03, 0.08, -0.02],
    [2.5, 0.03, 0.08, -0.02],
    [2.9, 0.05, -0.04, 0],
  ]),
};
const POLE = {
  left: path([
    [0.3, -0.8, -0.7, 0.2],
    [0.6, -0.9, -0.5, 0.1],
    [1.0, -0.9, -0.6, 0.2],
    [1.28, -0.9, -0.6, 0.3],
    [2.5, -0.9, -0.6, 0.3],
    [2.9, -0.9, -0.6, 0.2],
  ]),
  right: path([
    [0.2, 0.7, -0.8, 0.2],
    [1.04, 0.75, -0.75, 0.2],
    [1.38, 0.95, -0.2, 0.3],
    [2.5, 0.95, -0.2, 0.3],
    [2.9, 0.8, -0.6, 0.2],
  ]),
};

// Fingers under the wings, the barrel between them; the thumb on its rod,
// high for a full dose, low for an empty one. Fitted on the skin of the glove.
const HOOKED = {
  index: [0.684, 0.607, 0.671],
  middle: [0.548, 0.537, 0.088],
  ring: [0.95, 1.1, 0.7],
  pinky: [1.0, 1.1, 0.7],
  fan: [0.39, -0.161, -0.281, -0.381],
};
const FULL = { ...HOOKED, thumb: [1.165, 0.825, 0.115, 0.026] },
  EMPTY = { ...HOOKED, thumb: [0.786, 0.303, 0.631, -0.326] };
const OPEN = {
  index: [0.12, 0.16, 0.1],
  middle: [0.08, 0.14, 0.1],
  ring: [0.1, 0.18, 0.1],
  pinky: [0.05, 0.2, 0.1],
  thumb: [0.15, 0.3, 0.1, 0.1],
  spread: 0.6,
};
const PINCH = {
  index: [0.62, 0.95, 0.4],
  middle: [0.74, 1.0, 0.5],
  ring: [0.95, 1.1, 0.7],
  pinky: [1.0, 1.1, 0.7],
  thumb: [0.7, 0.35, 0.3, 0.25],
};
const FIST = {
  index: [1.25, 1.45, 0.9],
  middle: [1.3, 1.5, 0.95],
  ring: [1.35, 1.5, 0.95],
  pinky: [1.4, 1.45, 0.9],
  thumb: [1.0, -0.2, 0.5, 0.4],
};
const LOOSE = {
  index: [0.7, 0.8, 0.45],
  middle: [0.78, 0.85, 0.45],
  ring: [0.85, 0.85, 0.45],
  pinky: [0.9, 0.85, 0.45],
  thumb: [0.6, 0.0, 0.3, 0.2],
};
// The thumb is wherever it has pushed the rod to, until the hand lets go.
const pressing = {},
  squeeze = clench([0, FULL], [1, EMPTY]),
  letGo = clench([SERUM.toss, pressing], [SERUM.toss + 0.07, OPEN]);
const MOVES = {
  shoulder: SHOULDER,
  pole: POLE,
  fingers: {
    left: clench(
      [0.3, RELAXED],
      [0.46, OPEN],
      [0.6, PINCH],
      [0.84, PINCH],
      [0.92, OPEN],
      [1.12, LOOSE],
      [1.4, FIST],
      [2.5, FIST],
      [2.66, LOOSE],
      [2.9, RELAXED],
    ),
    right: (t, out) => {
      squeeze(PUSH(t, row)[0] / STROKE, pressing);
      return letGo(t, out);
    },
  },
};
// The right hand in the frame of the syringe: the wings, as the fingers found
// them, turned about the barrel.
const GRIPPED = new T.Matrix4();
{
  const y = new T.Vector3(-0.8436, -0.0295, -0.536).normalize(),
    x = new T.Vector3(0, 1, 0).addScaledVector(y, -y.y).normalize();
  x.applyAxisAngle(y, -0.6161);
  GRIPPED.makeBasis(x, y, new T.Vector3().crossVectors(x, y))
    .setPosition(0.011, 0.0115, -0.0492)
    .invert();
}

const row = [],
  x = new T.Vector3(),
  y = new T.Vector3(),
  z = new T.Vector3(),
  p = new T.Vector3(),
  m = new T.Matrix4(),
  e = new T.Euler();

export const loadSyringe = (mobile) =>
  loadGear("syringe", mobile).catch((error) =>
    console.warn("Syringe unavailable", error),
  );

export class SyringeView extends BareHands {
  constructor(vm) {
    super(vm, "syringe-action");
    this.syringe = new T.Matrix4();
    this.held = new T.Matrix4();
    this.dose = new Dose(vm.mobile);
  }
  /** Built once, when the arms and the syringe are both loaded. */
  prepare(root = gear("syringe")) {
    if (this.current || !root) return;
    const parts = Object.fromEntries(
      looseParts(root).map((part) => [part.userData.part, part]),
    );
    root.traverse((o) => {
      o.frustumCulled = false;
      if (o.isMesh && o.material.userData.dose) this.dose.fit(o, root);
    });
    root.matrixAutoUpdate = false;
    for (const part of Object.values(parts)) part.matrixAutoUpdate = false;
    this.root.add(root);
    // One drop hangs at the tip, the others jump from it.
    this.drops = Array.from({ length: 10 }, (_, i) => {
      const drop = i ? parts.bead.clone() : parts.bead;
      drop.matrixAutoUpdate = false;
      this.root.add(drop);
      return { drop, at: new T.Vector3(), speed: new T.Vector3(), size: 1 };
    });
    // And one of blood, that wells up where the needle was.
    this.bead = parts.bead.clone();
    this.bead.matrixAutoUpdate = false;
    let blood;
    parts.stain.traverse((o) => (blood ||= o.material));
    this.bead.traverse((o) => o.isMesh && (o.material = blood));
    this.root.add(this.bead);
    this.current = { root, ...parts };
    this.stop();
  }
  start(state) {
    this.begin(state);
    if (!this.current) return;
    this.dose.reset();
    const { sheath, stain, plunger } = this.current;
    sheath.visible = plunger.visible = true;
    stain.visible = this.bead.visible = false;
    for (const { drop } of this.drops) drop.visible = false;
  }
  /** One frame; `s` as in `ViewModel.update`. False: nothing in the hands. */
  draw(s) {
    const state = s.tonic;
    if (state !== this.request) this.start(state);
    if (this.away(s, SERUM)) return false;
    const t = state.elapsed;
    this.feel(s, t);
    this.place(t);
    this.fall(s);
    const { dose } = this;
    dose.pushed = PUSH(t, row)[0];
    [dose.blood, dose.dense, dose.mixed] = BLOOD(t, row);
    if (t > SERUM.purge) dose.air = 0.55;
    dose.update(
      s.dt,
      this.current.root,
      s.tilt || 0,
      this.vm.root.parent.children,
    );
    this.reach(t, MOVES);
    if (t > SERUM.pull) this.bleed(t - SERUM.pull);
    return true;
  }
  /** The rubber that lets go, the needle that goes in, the way out. */
  feel(s, t) {
    if (this.passed(SERUM.uncap, t)) {
      this.jolt.impulse(0.8, 0.4, 1.6);
      this.shove.impulse(0.05, -0.12, 0.02);
    }
    if (this.passed(SERUM.purge, t)) this.squirt();
    if (this.passed(SERUM.prick, t)) {
      this.jolt.impulse(-2.2, 0.6, 1.8);
      this.shove.impulse(-0.12, -0.34, -0.05);
    }
    if (this.passed(SERUM.pull, t)) {
      this.shove.impulse(0.05, 0.2, 0.04);
      this.current.stain.visible = true;
    }
    // Both arms shake while it goes down.
    const strain =
      phase(t, 1.4, 1.5) * (1 - phase(t, 2.4, 2.6)) +
      1.4 * pulse(t, SERUM.consume, SERUM.pressed);
    this.follow(s, strain, this.vm.mobile ? 0.03 : 0);
  }
  /** The syringe on its path, a hand on it, the other on the rubber. */
  place(t) {
    const { syringe, left, right, current } = this;
    SYRINGE(t, row);
    y.fromArray(row, 3).normalize();
    x.fromArray(row, 6);
    x.addScaledVector(y, -x.dot(y)).normalize();
    syringe
      .makeBasis(x, y, z.crossVectors(x, y))
      .setPosition(p.fromArray(row).addScaledVector(y, -TIP));
    // The shocks turn it around the fingers that hold it.
    const { value: j } = this.jolt;
    const loose = t < SERUM.prick ? 0.05 : 0.018;
    syringe.multiply(
      m.makeRotationFromEuler(e.set(j.x * loose, j.y * loose, j.z * loose)),
    );
    syringe.premultiply(m.makeTranslation(this.shove.value));
    syringe.premultiply(this.sway);
    take(right, m.multiplyMatrices(syringe, GRIPPED));
    this.held.makeTranslation(this.shove.value).premultiply(this.sway);
    lead(left, OFFER(t, row), this.held);

    current.root.matrix.copy(syringe);
    current.plunger.matrix.makeTranslation(0, -PUSH(t, row)[0] / 1000, 0);
    this.pullRubber(t);
    if (t > SERUM.toss) {
      this.thrown ||= current.root.matrix.clone();
      fly(current.root.matrix, this.thrown, MIDDLE, FLIGHT, t - SERUM.toss);
    }
    current.root.updateMatrixWorld(true);
  }
  /** It leaves with the fingers that tore it off, which let it fall. */
  pullRubber(t) {
    const { sheath } = this.current;
    if (t < SERUM.uncap) {
      // It stretches before it gives.
      const pull = smooth(clamp01((t - 0.62) / 0.11));
      sheath.matrix.makeScale(1, 1 + 0.05 * pull, 1);
      sheath.matrix.setPosition(0, 0.004 * pull, 0);
      return;
    }
    if (t > 1.2) {
      sheath.visible = false;
      return;
    }
    frame(this.left);
    // In the hand, where it was on the needle.
    this.torn ||= m
      .copy(this.left.matrix)
      .invert()
      .multiply(this.syringe)
      .clone();
    const gone = Math.max(0, t - 0.9);
    sheath.matrix
      .copy(this.syringe)
      .invert()
      .multiply(m.makeTranslation(-0.5 * gone, -4.9 * gone * gone, 0.1 * gone))
      .multiply(this.left.matrix)
      .multiply(this.torn);
  }
  /** A bead of blood wells up on the skin and goes away with the arm. */
  bleed(since) {
    const { bead } = this;
    m.copy(this.root.matrixWorld)
      .invert()
      .multiply(this.vm.arms.bones.Bip01_L_Forearm.matrixWorld);
    this.wound ||= m
      .clone()
      .invert()
      .multiply(
        bead.matrix
          .identity()
          .setPosition(p.fromArray(VEIN).applyMatrix4(this.held)),
      );
    const size = 1.2 + 1.9 * smooth(clamp01(since / 0.26));
    bead.matrix
      .multiplyMatrices(m, this.wound)
      .scale(p.set(size, size * 0.8, size));
    bead.visible = true;
  }
  /** The air is out, and a little of the dose with it. */
  squirt() {
    const { matrix } = this.current.root;
    y.setFromMatrixColumn(matrix, 1);
    for (const [i, { drop, at, speed }] of this.drops.entries()) {
      at.set(0, TIP, 0).applyMatrix4(matrix);
      const k = (i * 0.618) % 1;
      speed
        .copy(y)
        .multiplyScalar(-(0.75 + 0.55 * k))
        .add(p.set(0.12 * (k - 0.5), 0, 0.1 * (((i * 0.37) % 1) - 0.5)));
      at.addScaledVector(speed, 0.012 * k);
      this.drops[i].size = (0.5 + 0.7 * ((i * 0.41) % 1)) * 0.95;
      drop.visible = true;
    }
  }
  fall({ dt, tilt = 0 }) {
    for (const { drop, at, speed, size } of this.drops) {
      if (!drop.visible) continue;
      speed.y -= 9.8 * Math.cos(tilt) * dt;
      speed.z += 9.8 * Math.sin(tilt) * dt;
      at.addScaledVector(speed, dt);
      // The faster it goes the longer it looks.
      const long = 1 + Math.min(2.4, speed.length() * 1.7);
      y.copy(speed).normalize();
      x.set(1, 0, 0).addScaledVector(y, -y.x).normalize();
      drop.matrix
        .makeBasis(x, y, z.crossVectors(x, y))
        .scale(p.set(size, size * long, size))
        .setPosition(at);
      drop.visible = at.y > -0.4;
    }
  }
  stop() {
    super.stop();
    // Where it was thrown from, how the rubber sat in the hand, where the
    // needle went in.
    this.thrown = this.torn = this.wound = null;
  }
}
