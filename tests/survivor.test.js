import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HORDE_BONES } from "../src/horde/bones.js";
import { REFERENCE_HIP } from "../src/horde/library.js";
import { J, mirrorOf } from "../src/horde/pose.js";
import { equipSurvivor } from "../src/survivor.js";
import { createMotion, moveSurvivor } from "../src/survivor-motion.js";

/** A model without its pictures, which Node cannot decode. */
async function load(name) {
  const data = fs.readFileSync(
    new URL(`../public/models/${name}.glb`, import.meta.url),
  );
  const length = data.readUInt32LE(12),
    json = JSON.parse(data.toString("utf8", 20, 20 + length));
  delete json.images;
  delete json.textures;
  json.materials = json.materials?.map(({ name }) => ({ name }));
  const head = Buffer.from(JSON.stringify(json).padEnd(length));
  const whole = Buffer.concat([
    data.subarray(0, 20),
    head,
    data.subarray(20 + length),
  ]);
  return new GLTFLoader().parseAsync(
    whole.buffer.slice(whole.byteOffset, whole.byteOffset + whole.length),
    "",
  );
}
const [gltf, horde] = await Promise.all([
  load("survivor"),
  load("horde/horde-anims"),
]);
/** What a teammate borrows from the horde once on the ground. */
function groundClips() {
  const clip = (name) => horde.animations.find((c) => c.name === name),
    Prone = clip("getup_prone");
  return {
    Drop: clip("fall_to_crawl"),
    Prone,
    Over: {
      name: "getup_prone_m",
      duration: Prone.duration,
      twin: Prone,
      flip: mirrorOf(horde.scene),
    },
  };
}
const ground = { hips: REFERENCE_HIP, clips: groundClips() };

function teammate() {
  const model = new T.Group(),
    mount = new T.Group();
  model.add(gltf.scene, mount);
  const bones = Object.fromEntries(
    Object.entries(HORDE_BONES).map(([key, name]) => [
      key,
      gltf.scene.getObjectByName(name),
    ]),
  );
  const mesh = gltf.scene.getObjectByName("survivor");
  const m = createMotion(model, {
    mesh,
    bones,
    clips: gltf.animations,
    meta: gltf.parser.json.extras.survivor,
    ground,
  });
  return { model, mount, m };
}
const grip = (knuckle, forward, lateral) => ({
  knuckle: new T.Vector3(...knuckle),
  forward: new T.Vector3(...forward),
  lateral: new T.Vector3(...lateral),
});
/** A short rifle, its barrel along -Z. */
const rifle = (mount) => ({
  mount,
  pistol: false,
  butt: [0, -0.02, 0.27],
  sight: 0.09,
  sling: [0.5, 0.9, 0.3],
  kick: 1,
  grips: {
    right: grip([0.01, -0.06, 0.07], [0, -0.4, -0.9], [0, 0.9, -0.4]),
    left: grip([0.01, -0.05, -0.2], [0.84, -0.1, -0.52], [-0.5, 0.1, -0.85]),
  },
});
const STANDING = {
  pitch: 0,
  crouch: false,
  sprint: false,
  raised: false,
  down: false,
  dead: false,
  reviving: false,
};
const DT = 1 / 60;
/** Where the skeleton really puts a joint. */
function joint(m, j) {
  const bone = m.rig.bones[j];
  bone.updateWorldMatrix(true, false);
  return new T.Vector3().setFromMatrixPosition(bone.matrixWorld);
}

test("a teammate's barrel points where they aim, both hands on the weapon", () => {
  const { model, mount, m } = teammate(),
    weapon = rifle(mount);
  for (const pitch of [-0.9, 0, 0.7])
    for (const crouch of [false, true]) {
      const intent = { ...STANDING, raised: true, pitch, crouch };
      for (let i = 0; i < 90; i++) moveSurvivor(model, m, intent, weapon, DT);
      const barrel = new T.Vector3(0, 0, -1).applyQuaternion(mount.quaternion);
      const aim = new T.Vector3(0, Math.sin(pitch), Math.cos(pitch));
      assert.ok(barrel.angleTo(aim) < 0.01, `aims at ${pitch}`);
      for (const side of ["left", "right"]) {
        const { knuckle, forward } = weapon.grips[side],
          hand = side === "left" ? "L" : "R";
        const wrist = forward
          .clone()
          .normalize()
          .multiplyScalar(-m.hands[hand].length)
          .add(knuckle)
          .applyQuaternion(mount.quaternion)
          .add(mount.position);
        // A short arm may slip back along the handguard, never leave it.
        const gap = joint(m, J["hand" + hand]).sub(wrist),
          slip = gap.dot(barrel);
        const off = gap.addScaledVector(barrel, -slip).length();
        const label = `${side} hand, aiming at ${pitch}`;
        assert.ok(off < 0.012, `${label}: ${off.toFixed(3)} m off`);
        assert.ok(Math.abs(slip) < (side === "left" ? 0.11 : 0.005), label);
      }
    }
});

test("a teammate walks, sprints, falls and gets up without a broken pose", () => {
  const { model, mount, m } = teammate(),
    weapon = rifle(mount);
  const play = (seconds, intent, vx = 0, vz = 0) => {
    for (let t = 0; t < seconds; t += DT) {
      model.position.x += vx * DT;
      model.position.z += vz * DT;
      moveSurvivor(
        model,
        m,
        { ...STANDING, ...intent },
        intent.dead || intent.held || intent.reviving ? null : weapon,
        DT,
      );
      for (const v of m.rig.q) assert.ok(Number.isFinite(v));
      for (let j = 0; j < m.rig.p.length; j += 3) {
        assert.ok(m.rig.p[j + 1] > -0.06, `joint ${j / 3} under the floor`);
        assert.ok(Math.hypot(m.rig.p[j], m.rig.p[j + 2]) < 1.75);
      }
    }
  };
  play(1, {});
  play(1.5, {}, 0, 3.65);
  play(1, { raised: true }, 0, -3.65);
  play(1, { raised: true }, 3.65, 0);
  play(1.5, { sprint: true }, 0, 7.15);
  play(1, { crouch: true }, 0, 1.8);
  play(2, { down: true });
  assert.ok(joint(m, J.head).y < 0.55, "on the elbows");
  play(2, { down: true }, 0, 1.1);
  play(2, { down: true }, 0.6, -0.9);
  play(1, { down: true, dead: true });
  assert.ok(joint(m, J.head).y < 0.3, "face down");
  play(3, {});
  assert.ok(joint(m, J.head).y > 1.4, "stands again");
  play(2, { reviving: true });
  assert.ok(joint(m, J.head).y < 1.25, "kneels");
  play(1, {});
  play(3.2, { healing: true });
  play(2, { held: true });
  assert.ok(joint(m, J.head).y < 0.45, "on their back");
  assert.ok(joint(m, J.head).z < joint(m, J.pelvis).z, "feet first");
});

test("a teammate on the ground crawls on one elbow and still aims", () => {
  const { model, mount, m } = teammate(),
    weapon = rifle(mount),
    down = { ...STANDING, down: true };
  const step = (intent, speed = 0) => {
    model.position.z += speed * DT;
    moveSurvivor(model, m, intent, weapon, DT);
  };
  for (let t = 0; t < 2; t += DT) step(down);
  // The eyes stay where the player is, the legs trail behind.
  assert.ok(Math.abs(m.rig.p[J.head * 3 + 2]) < 0.25, "head over the player");
  assert.ok(m.rig.p[J.pelvis * 3 + 2] < -0.3, "hips behind");
  const knees = [],
    hands = [];
  let pulls = 0;
  for (let t = 0; t < 4; t += DT) {
    step(down, 1.1);
    if (m.landed) pulls++;
    knees.push(joint(m, J.calfL).z - joint(m, J.calfR).z);
    hands.push(joint(m, J.handL).z - model.position.z);
  }
  assert.ok(pulls >= 4 && pulls <= 6, `${pulls} pulls over 4.4 m`);
  assert.ok(Math.max(...knees) > 0.2 && Math.min(...knees) < -0.2, "by turns");
  const reach = hands.slice(60);
  assert.ok(Math.max(...reach) - Math.min(...reach) > 0.4, "one arm pulls");
  // Something to shoot: both hands are back on it, and it points there.
  const aims = { ...down, raised: true, pitch: 0.3 };
  for (let t = 0; t < 1.5; t += DT) step(aims);
  const barrel = new T.Vector3(0, 0, -1).applyQuaternion(mount.quaternion);
  assert.ok(
    barrel.angleTo(new T.Vector3(0, Math.sin(0.3), Math.cos(0.3))) < 0.01,
  );
  assert.ok(m.holdL > 0.95 && m.holdR > 0.95, "both hands on the weapon");
  assert.ok(mount.position.y > 0.12, "off the ground");
});

test("the feet of a teammate find the heap they stand on", () => {
  const { model, mount, m } = teammate(),
    weapon = rifle(mount);
  // A slope along x: one boot stands higher than the other.
  const heap = { height: (x) => 0.3 + 0.5 * x };
  model.position.y = 0.3;
  const intent = { ...STANDING, ground: heap };
  for (let t = 0; t < 2; t += DT) moveSurvivor(model, m, intent, weapon, DT);
  const [left, right] = ["footL", "footR"].map((key) => joint(m, J[key]));
  assert.ok(left.x > right.x);
  const rise = left.y - right.y,
    slope = 0.5 * (left.x - right.x);
  assert.ok(Math.abs(rise - slope) < 0.05, `${rise} for ${slope}`);
  model.position.y = 0;
});

test("a teammate's boots are heard at the rate of their legs", () => {
  const { model, mount, m } = teammate(),
    weapon = rifle(mount);
  const steps = (speed, sprint = false) => {
    let heard = 0;
    for (let t = 0; t < 4; t += DT) {
      model.position.z += speed * DT;
      moveSurvivor(model, m, { ...STANDING, sprint }, weapon, DT);
      // The first second belongs to the speed before.
      if (t > 1 && m.landed) heard++;
    }
    return heard / 3;
  };
  assert.equal(steps(0), 0);
  const walk = steps(3.65),
    sprint = steps(7.15, true);
  assert.ok(walk > 1.6 && walk < 3.6, `${walk} steps a second at a walk`);
  assert.ok(sprint > walk && sprint < 5, `${sprint} at a sprint`);
  assert.equal(steps(0), 0);
});

test("a teammate changing weapons releases the one they had", () => {
  const survivor = new T.Group(),
    mount = new T.Group();
  survivor.add(mount);
  survivor.userData = { mount, gun: null, weapon: null };
  const gun = () =>
    new T.Group().add(
      new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial()),
    );
  const first = equipSurvivor(survivor, gun(), { kick: 1 });
  let released = 0;
  first.children[0].geometry.addEventListener("dispose", () => released++);
  const next = equipSurvivor(survivor, gun(), { kick: 2 });
  assert.equal(first.parent, null);
  assert.equal(released, 1);
  assert.equal(next.parent, mount);
  assert.equal(survivor.userData.gun, next);
  assert.deepEqual(survivor.userData.weapon, { mount, kick: 2 });
});

test("the call of a player on the ground stays clear of the thumbs", async () => {
  const { TeammateName } = await import("../src/network/teammate-name.js");
  const camera = new T.PerspectiveCamera(75, 844 / 390, 0.1, 100);
  camera.position.set(0, 1.7, 0);
  camera.updateMatrixWorld();
  const run = { time: 1, touch: true, scoped: false },
    game = { view: { camera }, run, commands: { obstacleDistance: () => 99 } };
  const name = new TeammateName({ id: 1, name: "Bravo" }, 0x55bbcc);
  for (let i = 0; i < 24; i++) {
    const turn = (i / 24) * Math.PI * 2,
      at = new T.Vector3(Math.sin(turn) * 8, 0, Math.cos(turn) * 8),
      state = { call: 30, dead: false };
    const plate = name.update(game, at, 0.6, state, 0.1);
    if (plate.turn === null) continue;
    assert.ok(Math.abs(plate.x - 0.5) > 0.4, "on a side");
    assert.ok(plate.y > 0.25 && plate.y < 0.45, "above the thumbs");
  }
});
