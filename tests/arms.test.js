import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { Arms } from "../src/armory/arms.js";

const bone = (name, position, ...children) => {
  const b = new T.Bone();
  b.name = name;
  b.position.set(...position);
  b.userData.axis = [1, 0, 0];
  if (children.length) b.add(...children);
  return b;
};
/** An arm as the model has it: every bone starts at the end of the last. */
function skeleton() {
  const scene = new T.Group();
  for (const [s, side] of [
    ["R", 1],
    ["L", -1],
  ]) {
    const n = (name) => `Bip01_${s}_${name}`,
      finger = (f, x) =>
        bone(
          n(`Finger${f}`),
          [x * side, 0, -0.09],
          bone(
            n(`Finger${f}1`),
            [0, 0, -0.04],
            bone(n(`Finger${f}2`), [0, 0, -0.025]),
          ),
        );
    const hand = bone(
      n("Hand"),
      [0, 0, -0.27],
      ...[-0.04, -0.025, 0, 0.02, 0.04].map((x, f) => finger(f, x)),
    );
    scene.add(
      bone(
        n("UpperArm"),
        [0.2 * side, -0.26, 0.12],
        bone(n("Forearm"), [0, -0.02, -0.285], hand),
      ),
    );
  }
  return { scene };
}
const reach = (x, y, z, stretch) => ({
  knuckle: new T.Vector3(x, y, z),
  forward: new T.Vector3(0, 0, -1),
  lateral: new T.Vector3(1, 0, 0),
  stretch,
});
const pole = new T.Vector3(-0.6, -0.8, 0).normalize();
const world = (b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld);
const near = (a, b, what, by = 1e-4) =>
  assert.ok(a.distanceTo(b) < by, `${what}: ${a.toArray()} / ${b.toArray()}`);

test("an arm drawn out to a far place keeps its shoulder and its hand", () => {
  const arms = new Arms(skeleton(), {}),
    { upper, hand, a, b } = arms.sides.left,
    knuckle = arms.bones.Bip01_L_Finger2,
    shoulder = world(upper),
    palm = world(knuckle).distanceTo(world(hand));
  for (const [x, y, z] of [
    [-0.2, -0.5, -1.6],
    [0.1, -0.2, -1.1],
    [-0.5, -0.9, -0.7],
  ]) {
    const target = reach(x, y, z, 4);
    arms.solve("left", target, pole, {});
    assert.ok(target.knuckle.distanceTo(shoulder) > (a + b) * 1.2);
    near(world(knuckle), target.knuckle, "the knuckles where they were asked");
    near(world(upper), shoulder, "the shoulder stays in the jacket", 0.03);
    // The sleeve stretches, never the glove.
    assert.ok(Math.abs(world(knuckle).distanceTo(world(hand)) - palm) < 1e-5);
    const e = hand.matrixWorld.elements,
      axes = [0, 4, 8].map((i) => new T.Vector3(e[i], e[i + 1], e[i + 2]));
    for (const [i, axis] of axes.entries()) {
      assert.ok(Math.abs(axis.length() - 1) < 1e-5, "no scale left");
      assert.ok(Math.abs(axis.dot(axes[(i + 1) % 3])) < 1e-5, "square");
    }
  }
});

test("an arm lengthens no more than it may, and goes back to its length", () => {
  const arms = new Arms(skeleton(), {}),
    fresh = new Arms(skeleton(), {}),
    far = reach(-0.2, -0.4, -1.6);
  // Not allowed to: the whole arm goes there, as it always did.
  arms.solve("left", far, pole, {});
  near(world(arms.bones.Bip01_L_Finger2), far.knuckle, "still on its grip");
  const length = (one) =>
    world(one.bones.Bip01_L_UpperArm).distanceTo(world(one.bones.Bip01_L_Hand));
  assert.ok(length(arms) < arms.sides.left.a + arms.sides.left.b);
  arms.solve("left", { ...far, stretch: 4 }, pole, {});
  assert.ok(length(arms) > 1.2);
  const grip = reach(-0.05, -0.2, -0.35, 1);
  arms.solve("left", grip, pole, {});
  fresh.solve("left", grip, pole, {});
  for (const name of Object.keys(arms.bones)) {
    arms.root.updateMatrixWorld(true);
    fresh.root.updateMatrixWorld(true);
    near(world(arms.bones[name]), world(fresh.bones[name]), name);
  }
});
