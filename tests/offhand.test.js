import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { OffHand } from "../src/armory/offhand.js";
import { looseParts } from "../src/armory/gear.js";
import { Lean } from "../src/armory/lean.js";
import { handsPlace, worldPlace } from "../src/armory/places.js";
import { FINISHES } from "../src/armory/material.js";
import { THROW } from "../src/content/rules.js";
import {
  burstPoint,
  createGrenade,
  flyGrenade,
} from "../src/effects/grenade.js";
import { CombatSystem } from "../src/game/combat.js";
import { WorldReplica } from "../src/network/replica.js";

const folder = new URL("../public/models/armory/", import.meta.url);
const bytes = (file) => fs.statSync(new URL(file, folder)).size;
// Maps of each piece: [name, desktop size, phone size].
const GEAR = {
  knife: {
    triangles: 3000,
    bytes: 300_000,
    maps: [
      ["normal", 1024, 512],
      ["wear", 1024, 512],
      ["fresh", 512, 256],
      ["fresh-normal", 512, 256],
    ],
  },
  grenade: {
    triangles: 2500,
    bytes: 210_000,
    maps: [
      ["normal", 704, 352],
      ["wear", 704, 352],
    ],
  },
};

for (const [id, budget] of Object.entries(GEAR))
  test(`${id}: finishes, triangles and download within budget`, async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
    const doc = await io.read(fileURLToPath(new URL(`${id}.glb`, folder)));
    let triangles = 0;
    for (const mesh of doc.getRoot().listMeshes())
      for (const primitive of mesh.listPrimitives()) {
        triangles += primitive.getIndices().getCount() / 3;
        assert.ok(FINISHES[primitive.getMaterial().getName()], "known finish");
      }
    assert.ok(triangles <= budget.triangles, `${triangles} triangles`);
    const [desktop, phone] = [1, 2].map((size) =>
      budget.maps.reduce(
        (sum, map) => sum + bytes(`${id}-${map[0]}-${map[size]}.webp`),
        0,
      ),
    );
    const total = desktop + bytes(`${id}.glb`);
    assert.ok(total <= budget.bytes, `${total} bytes`);
    assert.ok(phone < desktop * 0.6, `${phone} bytes of maps on phones`);
  });

test("grenade: the lever and the ring come off, the rest is light", async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(fileURLToPath(new URL("grenade.glb", folder)));
  const loose = new Set();
  let triangles = 0;
  const visit = (node, off) => {
    const { part } = node.getExtras();
    if (part) loose.add(part);
    off ||= !!part;
    for (const primitive of node.getMesh()?.listPrimitives() ?? [])
      if (!off) triangles += primitive.getIndices().getCount() / 3;
    for (const child of node.listChildren()) visit(child, off);
  };
  for (const node of doc.getRoot().listScenes()[0].listChildren())
    visit(node, false);
  assert.deepEqual([...loose].sort(), ["lever", "ring"]);
  assert.ok(triangles < 1500, `${triangles} triangles in the world`);
});

const DURATION = 0.78,
  CONTACT = 0.38,
  FRAME = 1 / 120;
/** Where the weapon wants the support hand. */
const grip = (x = -0.05, y = -0.2, z = -0.36) => ({
  pa: new T.Vector3(x, y, z),
  qa: new T.Quaternion(),
  pole: new T.Vector3(-0.7, -0.7, 0.2),
});
/** One frame of the view model; returns where the hand is shown. */
function show(hand, state, h = grip()) {
  hand.update(FRAME, state);
  hand.take(h, { wristLimit: 0.5 }, { index: [0, 0, 0] }, new T.Vector3());
  return h.pa;
}
/** Play a blow by the rules' clock; `each(hand, progress, time, place)`. */
function strike(hand, each) {
  for (let t = 0; t < 1.2; t += FRAME) {
    const place = show(hand, { melee: t < DURATION ? t / DURATION : null });
    each(hand, t / DURATION, t, place);
  }
}
/** Fails when the hand moves faster than an arm can. */
function smoothly() {
  let last = null;
  return (place) => {
    const speed = last ? place.distanceTo(last) / FRAME : 0;
    assert.ok(speed < 14, `the hand moves at ${speed.toFixed(1)} m/s`);
    last = place.clone();
  };
}

test("both blows reach out at the contact and give the hand back", () => {
  const hand = new OffHand(new T.Group()),
    follow = smoothly();
  for (let blow = 0; blow < 2; blow++) {
    let reach = 0;
    strike(hand, (h, progress, _, place) => {
      follow(place);
      if (Math.abs(progress - CONTACT) > 0.02) return;
      assert.equal(h.held, "knife");
      reach = Math.max(reach, -place.z);
    });
    assert.ok(reach > 0.45, `arm stretched at the contact: ${reach} m`);
    assert.equal(hand.gesture, null);
    assert.equal(hand.held, null);
    assert.equal(hand.weight, 0);
    assert.deepEqual(hand.position.toArray(), [0, 0, 0]);
  }
  assert.equal(hand.count, 2, "one gesture per blow, in alternation");
});

test("a blade that bites is held back, stays bloody a while and dries", () => {
  const free = new OffHand(new T.Group()),
    caught = new OffHand(new T.Group());
  let length = 0,
    longer = 0;
  strike(free, (h, _, t) => h.gesture && (length = t));
  let struck = false;
  strike(caught, (h, progress, t) => {
    if (!struck && progress >= CONTACT) struck = !h.strike(true);
    if (h.gesture) longer = t;
  });
  assert.ok(longer > length + 0.05, "the catch costs time");
  assert.ok(caught.blood > 0.5);
  for (let i = 0; i < 60 * 90; i++) caught.update(1 / 60, {});
  assert.equal(caught.blood, 0);
});

test("a hidden view leaves the hand to the weapon at once", () => {
  const hand = new OffHand(new T.Group());
  for (let i = 0; i < 40; i++) show(hand, { melee: i / 120 / DURATION });
  assert.equal(hand.held, "knife");
  const place = show(hand, { melee: 0.45, hidden: true });
  assert.deepEqual([hand.weight, hand.held, hand.gesture], [0, null, null]);
  assert.deepEqual(place.toArray(), grip().pa.toArray());
});

test("the hand lets the grenade go on time and takes the weapon back", () => {
  const hand = new OffHand(new T.Group()),
    follow = smoothly();
  let away = 0;
  for (let t = 0; t < 1; t += FRAME) {
    const thrown = t < THROW.duration ? t : null;
    follow(show(hand, { thrown }));
    if (hand.busy) away += FRAME;
    const holds = t > 0.08 && t < THROW.release - FRAME;
    if (holds) assert.equal(hand.held, "grenade");
    if (t > THROW.release + FRAME) assert.equal(hand.held, null);
  }
  assert.equal(hand.gesture, null);
  assert.ok(Math.abs(away - THROW.duration + 0.07) < 0.02, `${away} s away`);
});

test("a gesture starts from where the hand is, whatever it was doing", () => {
  const throws = ["thrown", THROW.duration],
    blow = ["melee", DURATION];
  const orders = [
    [throws, throws],
    [blow, blow],
    [blow, throws],
  ];
  // The knife may cut a throw short at any time.
  for (let t = 0.04; t <= THROW.duration; t += 0.04)
    orders.push([["thrown", t], blow]);
  for (const order of orders) {
    const hand = new OffHand(new T.Group()),
      follow = smoothly();
    // A reload had brought it down to the belt: the first gesture ends it.
    follow(show(hand, {}, grip(-0.16, -0.34, -0.24)));
    for (const [key, length] of order) {
      for (let t = 0; t < length; t += FRAME)
        follow(show(hand, { [key]: key === "melee" ? t / DURATION : t }));
      follow(show(hand, {}));
    }
    for (let t = 0; t < 0.6; t += FRAME) follow(show(hand, {}));
    assert.equal(hand.gesture, null);
  }
});

test("what the hands hold and the world show at the same place", () => {
  const view = {
      camera: new T.PerspectiveCamera(80),
      viewCamera: new T.PerspectiveCamera(62),
    },
    { camera, viewCamera } = view;
  camera.position.set(3, 1.6, -2);
  camera.rotation.set(-0.4, 1.1, 0.1, "YXZ");
  const point = new T.Vector3(2.4, 1.1, -2.5),
    near = handsPlace(point.clone(), view);
  for (const each of [camera, viewCamera]) each.updateMatrixWorld();
  const seen = (p, by) => p.clone().project(by).setZ(0);
  assert.ok(seen(point, camera).distanceTo(seen(near, viewCamera)) < 1e-6);
  const back = new T.Vector3();
  worldPlace(
    { matrix: new T.Matrix4().setPosition(near) },
    view,
    back,
    new T.Quaternion(),
  );
  assert.ok(back.distanceTo(point) < 1e-6, "there and back");
});

test("the hand that leans keeps to the stone while the body goes over", () => {
  const view = {
      camera: new T.PerspectiveCamera(80),
      viewCamera: new T.PerspectiveCamera(62),
    },
    vault = {
      duration: 0.7,
      palm: {
        point: new T.Vector3(-0.2, 0.8, -0.8),
        normal: new T.Vector3(0, 1, 0),
        heading: new T.Vector3(-0.3, 0, -0.95).normalize(),
        edge: false,
        time: 0.16,
        below: 0.7,
        ahead: 0.6,
      },
    },
    lean = new Lean(vault, view),
    hand = new OffHand(new T.Group()),
    follow = smoothly(),
    matrix = new T.Matrix4(),
    one = new T.Vector3(1, 1, 1),
    at = new T.Vector3(),
    turn = new T.Quaternion();
  let planted = 0;
  show(hand, {});
  for (let t = 0; t < 1; t += FRAME) {
    const k = Math.min(1, t / vault.duration);
    view.camera.position.set(0, 1.7 + 0.35 * Math.sin(Math.PI * k), -1.8 * k);
    view.camera.rotation.set(-0.3 * Math.sin(Math.PI * k), 0.1 * k, 0.1 * k);
    const h = grip();
    follow(show(hand, { lean: t < vault.duration ? lean : null }, h));
    if (t < lean.taken + FRAME || t > lean.away[0] - FRAME) continue;
    planted++;
    worldPlace({ matrix: matrix.compose(h.pa, h.qa, one) }, view, at, turn);
    assert.ok(at.distanceTo(vault.palm.point) < 0.03, `on the stone at ${t}`);
    // The palm of a left hand is its third axis: against the stone.
    const palm = new T.Vector3(0, 0, 1).applyQuaternion(turn);
    assert.ok(palm.y < -0.99, "flat");
  }
  assert.ok(planted > 25, "for a good part of the way");
  assert.equal(hand.gesture, null);
  assert.equal(hand.weight, 0);
  // One vault, one gesture: it does not start again by itself.
  show(hand, { lean });
  assert.equal(hand.gesture, lean);
  // Struck down on the way, the body does not leave its hand behind.
  show(hand, {});
  assert.equal(hand.gesture, null);
});

test("the lever and the ring are found inside the model, whatever its depth", () => {
  const model = new T.Group(),
    body = new T.Group(),
    lever = new T.Group();
  lever.userData.part = "lever";
  model.add(body.add(lever));
  assert.deepEqual(looseParts(model), [lever]);
});

const thrown = (x, y, z, vx, vy, vz) => {
  const mesh = createGrenade();
  mesh.position.set(x, y, z);
  return { mesh, velocity: new T.Vector3(vx, vy, vz) };
};
/** Fly for a while; `each(knock, time)` per step. */
function fly(p, world, seconds, each = () => {}) {
  for (let t = 0; t < seconds; t += 1 / 60)
    each(flyGrenade(p, 1 / 60, world), t);
  return p.mesh.position;
}
const RADIUS = 0.0286;

test("a grenade bounces, rolls and comes to rest on its side", () => {
  const p = thrown(0, 1.6, 0, 1, 4, -12);
  let knocks = 0,
    force = Infinity;
  const at = fly(p, { obstacles: [] }, 8, (knock) => {
    assert.ok(p.mesh.position.y > RADIUS - 0.004, "never in the floor");
    if (!knock) return;
    knocks++;
    assert.ok(knock.force < force, "each bounce is weaker");
    force = knock.force;
  });
  assert.ok(knocks > 1 && knocks < 8, `${knocks} bounces`);
  assert.ok(p.velocity.length() < 0.02, "it stops");
  assert.ok(Math.abs(at.y - RADIUS) < 0.003, `it lies at ${at.y} m`);
  const up = new T.Vector3(0, 1, 0).applyQuaternion(p.mesh.quaternion);
  assert.ok(Math.abs(up.y) < 0.2, "on its side");
});

test("every landing is a blow, wherever the frames fall", () => {
  for (let y = 1.2; y < 1.8; y += 0.01) {
    let first = null;
    fly(thrown(0, y, 0, 0, 2, -10), { obstacles: [] }, 1.2, (knock) => {
      first ||= knock;
    });
    assert.ok(first?.force > 4, `from ${y.toFixed(2)} m: ${first?.force}`);
  }
});

test("no throw goes through a wall, however fast or slow the frames", () => {
  const wall = { x: 0, z: -3, w: 60, d: 0.12, h: 3.2 };
  for (const dt of [1 / 144, 1 / 60, 1 / 15])
    for (const angle of [0, 0.5, 1.2]) {
      const p = thrown(
        0,
        1.5,
        0,
        Math.sin(angle) * 13,
        3,
        -Math.cos(angle) * 13,
      );
      let met = 0;
      for (let t = 0; t < 1.6; t += dt) {
        if (flyGrenade(p, dt, { obstacles: [wall] })?.matter === "plaster")
          met++;
        assert.ok(p.mesh.position.z > -2.94, "on its side of the wall");
      }
      assert.ok(met > 0 || angle > 1);
    }
});

test("linoleum on concrete sends iron back harder than a mattress", () => {
  const height = (y) => {
    const strikes = {
      cast: (from, way, reach) => {
        const t = way.y < 0 ? (from.y - y) / -way.y : Infinity;
        if (!(t >= 0 && t < reach)) return null;
        const point = from.clone().addScaledVector(way, t);
        return { t, point, normal: new T.Vector3(0, 1, 0), matter: "cloth" };
      },
    };
    const p = thrown(0, y + 1.5, 0, 0, 0, 0);
    let top = 0,
      landed = false;
    fly(p, { obstacles: [], site: { strikes } }, 1.2, (knock) => {
      landed ||= !!knock;
      if (landed) top = Math.max(top, p.mesh.position.y - y);
    });
    return top;
  };
  assert.ok(height(0) > 2 * height(0.6));
});

test("a grenade that rolled under a bed goes off from the top of it", () => {
  const bed = { x: 0, z: 0, w: 1, d: 2, h: 0.8 },
    under = thrown(0.1, RADIUS, 0.3, 0, 0, 0),
    beside = thrown(2, RADIUS, 0.3, 0, 0, 0);
  assert.ok(burstPoint(under, { obstacles: [bed] }).y > bed.h);
  assert.ok(burstPoint(beside, { obstacles: [bed] }).y < 0.5);
});

/** The rules of a throw without the rest of the game. */
function thrower(session = null) {
  const run = {
    state: "playing",
    time: 0,
    shotTimer: 0,
    meleeTimer: 0,
    throwTimer: 0,
    throwPending: false,
    reloadTime: 0,
    projectiles: [],
    nextProjectileId: 1,
    player: { grenades: 5 },
    world: { obstacles: [] },
    session,
  };
  const view = {
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    viewModel: null,
  };
  view.camera.position.set(0, 1.7, 0);
  const sound = { noise() {}, melee() {} },
    input = { mouse: {} };
  const combat = new CombatSystem(
    { run, view, sound, input },
    { updateHUD() {} },
  );
  const wait = (seconds) => {
    for (let t = 0; t < seconds - 1e-6; t += FRAME) combat.updateThrow(FRAME);
  };
  return { combat, run, view, wait };
}

test("a key throws one grenade, when the hand lets it go", () => {
  const { combat, run, wait } = thrower();
  combat.grenade();
  combat.grenade();
  assert.equal(run.player.grenades, 4, "the second key comes too soon");
  assert.equal(run.projectiles.length, 0);
  wait(THROW.release - 0.02);
  assert.equal(run.projectiles.length, 0, "still in the hand");
  assert.equal(combat.updateThrow(0.03), true, "the hand is busy");
  assert.equal(run.projectiles.length, 1);
  assert.ok(run.projectiles[0].velocity.z < -8, "straight ahead");
  wait(THROW.duration);
  assert.equal(combat.updateThrow(FRAME), false, "the hand is back");
  combat.grenade();
  assert.equal(run.player.grenades, 3);
});

test("the knife frees the grenade of the hand that draws it", () => {
  const { combat, run } = thrower();
  combat.grenade();
  combat.updateThrow(0.05);
  combat.melee();
  assert.equal(run.projectiles.length, 1, "thrown, not lost");
  assert.equal(run.throwPending, false);
  assert.equal(combat.updateThrow(1), false);
  assert.equal(run.projectiles.length, 1);
});

test("a button held through the knife brings the sights back", () => {
  const { combat, run } = thrower();
  combat.input.mouse.aim = true;
  combat.melee();
  assert.equal(combat.input.mouse.aim, true);
  // On a phone it is a switch: the knife turns it off.
  run.touch = true;
  run.meleeTimer = 0;
  combat.melee();
  assert.equal(combat.input.mouse.aim, false);
});

/** A guest's view of the projectiles of the host. */
function guest() {
  const remoteProjectiles = new Map();
  const context = {
    run: {
      time: 10,
      wave: 1,
      enemies: [],
      player: { position: new T.Vector3() },
      world: { interactions: [], doors: [], power: false, obstacles: [] },
    },
    view: { scene: new T.Scene(), camera: new T.PerspectiveCamera() },
    sound: {},
    commands: { applyDetail() {} },
  };
  const replica = new WorldReplica(
    context,
    {
      id: 2,
      remoteEnemies: new Map(),
      remotePickups: new Map(),
      remoteProjectiles,
    },
    {},
  );
  const hear = (time, j) =>
    replica.apply({
      time,
      wave: 1,
      phase: "wave",
      timer: 0,
      remaining: 1,
      power: 0,
      doors: [],
      box: null,
      extraction: -1,
      e: [],
      j,
      p: [],
      k: [],
    });
  const wait = (seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) replica.updateGrenades(1 / 60);
  };
  const { children } = context.view.scene;
  return { replica, remoteProjectiles, hear, wait, seen: children };
}

test("a guest's grenade flies at once, then becomes the host's", () => {
  const { replica, remoteProjectiles, hear, wait, seen } = guest();
  const { mesh } = replica.launch(
    new T.Vector3(0, 1.6, 0),
    new T.Vector3(0, 4, -12),
    new T.Quaternion(),
  );
  wait(0.1);
  assert.ok(mesh.position.z < -1, "it does not wait for the host");
  const before = mesh.position.clone();
  hear(10, [[7, 0, 0, 1.6, -0.1]]);
  assert.equal(seen.length, 1, "one grenade, not two");
  assert.equal(remoteProjectiles.get(7).mesh, mesh);
  replica.updateGrenades(1 / 60);
  assert.ok(mesh.position.distanceTo(before) < 0.3, "without a jump back");
  hear(10.6, [[7, 0, 0, 1.2, -6]]);
  wait(1.5);
  assert.ok(
    mesh.position.distanceTo(new T.Vector3(0, 1.2, -6)) < 0.05,
    "where the host says",
  );
  hear(10.7, []);
  assert.equal(seen.length, 0);
});

test("a throw the host never heard of vanishes; others' grenades just come", () => {
  const { replica, remoteProjectiles, hear, wait, seen } = guest();
  replica.launch(
    new T.Vector3(0, 1.6, 0),
    new T.Vector3(0, 4, -12),
    new T.Quaternion(),
  );
  hear(10, [[8, 0, 6, 1.6, 0]]);
  assert.equal(seen.length, 2, "someone else's is another grenade");
  assert.equal(remoteProjectiles.size, 1);
  wait(1.1);
  assert.equal(seen.length, 1);
  assert.equal(replica.launched.length, 0);
});
