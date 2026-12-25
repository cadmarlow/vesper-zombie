import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { REMEDY, SERUM } from "../src/content/services.js";
import { InteractionSystem } from "../src/game/interactions.js";
import {
  felt,
  inject,
  mend,
  numbness,
  wearOff,
  whole,
} from "../src/game/serum.js";
import { TonicSystem } from "../src/game/tonics.js";
import { canStand, Navigation } from "../src/logic.js";
import abbey from "../src/maps/abbey/definition.js";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import ward, { WARD_DIFFICULTY } from "../src/maps/ward/definition.js";
import { wardPlan } from "../src/maps/ward/plan.js";

const PLACES = {
  abbey: { plan: abbeyPlan, price: abbey.prices[REMEDY], reach: 3.1 },
  ward: { plan: wardPlan, price: ward.prices[REMEDY], reach: 1.94 },
};
const FRAME = 1 / 60;

/** Somebody hurt in front of an aid post, with what they own. */
function patient({ health = 30, points = 600, cost = 500 } = {}) {
  const run = {
      state: "playing",
      time: 100,
      player: {
        position: new Vector3(0, 1.7, 1),
        health,
        maxHealth: 100,
        points,
        perks: [],
      },
      world: {
        interactions: [
          {
            kind: REMEDY,
            name: "Sérum",
            cost,
            position: new Vector3(0, 1, 0),
          },
        ],
      },
      reloadTime: 0,
      meleeTimer: 0,
      pendingDraw: 0,
      bodyCamera: {
        sting: () => body.push("sting"),
        rush: () => body.push("rush"),
      },
    },
    body = [],
    cues = [],
    refusals = [];
  const context = {
    run,
    input: { mouse: {} },
    view: {},
    sound: {
      serumCue: (cue) => cues.push(cue),
      purchase: () => cues.push("paid"),
      click() {},
    },
    emit: (name, { text }) => refusals.push(text),
  };
  const commands = { updateHUD() {}, setGun() {} };
  const hands = new TonicSystem(context, commands);
  const posts = new InteractionSystem(context, {
    ...commands,
    useTonic: (kind, cost) => hands.start(kind, cost),
  });
  const wait = (seconds) => {
    for (let t = 0; t < seconds - 1e-9; t += FRAME) {
      run.time += FRAME;
      hands.update(FRAME);
      mend(run, FRAME);
    }
  };
  return { run, hands, posts, wait, cues, refusals, body };
}

test("a dose is taken in one's own time, then closes every wound", () => {
  const p = patient(),
    { player } = p.run;
  p.posts.interact();
  assert.equal(player.points, 100);
  assert.equal(p.run.tonic.kind, REMEDY);
  // Hands that are full buy nothing else.
  p.posts.interact();
  assert.equal(player.points, 100);
  p.wait(SERUM.consume - 0.1);
  assert.equal(player.health, 30, "nothing before the thumb goes down");
  p.wait(0.2);
  const early = player.health;
  assert.ok(
    early > 30 && early < 45,
    `it comes back little by little: ${early}`,
  );
  p.wait(SERUM.mends);
  assert.equal(player.health, 100);
  assert.equal(player.mending, 0);
  assert.equal(p.run.tonic, null);
  assert.deepEqual(p.body, ["sting", "rush"]);
  assert.deepEqual(p.cues, [
    "paid",
    "unclip",
    "uncap",
    "purge",
    "prick",
    "push",
    "pull",
    "toss",
  ]);
});

test("whoever is brought down before the push gets it back, not after", () => {
  for (const [when, points] of [
    [SERUM.consume - 0.1, 600],
    [SERUM.consume + 0.1, 100],
  ]) {
    const p = patient();
    p.posts.interact();
    p.wait(when);
    p.run.downed = { left: 45 };
    p.wait(FRAME);
    assert.equal(p.run.tonic, null);
    assert.equal(p.run.player.points, points, `at ${when} s`);
  }
});

test("a post says why it sells nothing", () => {
  const healthy = patient({ health: 100 }),
    poor = patient({ points: 180 }),
    held = patient();
  assert.match(
    healthy.posts.interactionText(healthy.posts.nearInteraction()),
    /pas blessé/,
  );
  assert.match(
    poor.posts.interactionText(poor.posts.nearInteraction()),
    /500 essences/,
  );
  held.run.bodyCamera.held = {};
  for (const p of [healthy, poor, held]) {
    const { points } = p.run.player;
    p.posts.interact();
    assert.equal(p.run.tonic, undefined);
    assert.equal(p.run.player.points, points);
  }
  assert.match(healthy.refusals[0], /pas blessé/);
  assert.match(poor.refusals[0], /320 essences/);
});

test("a blow taken meanwhile counts, dulled, and only for a while", () => {
  const p = patient(),
    { run } = p,
    { player } = run;
  assert.equal(felt(run), 1);
  inject(run);
  p.wait(1);
  player.health -= 80 * felt(run);
  p.wait(SERUM.mends);
  assert.ok(player.health < 100 && player.health > 70, `${player.health}`);
  assert.equal(felt(run), SERUM.felt);
  assert.equal(numbness(run), Math.ceil(SERUM.numb - 1 - SERUM.mends));
  p.wait(SERUM.numb);
  assert.equal(felt(run), 1);
  assert.equal(numbness(run), 0);
  // It never outlives a run, nor whoever goes down.
  inject(run);
  wearOff(player);
  const { health } = player;
  p.wait(1);
  assert.equal(player.health, health);
  assert.equal(felt(run), 1);
  player.health = player.maxHealth;
  assert.ok(whole(player));
});

for (const [id, { plan: make, price, reach }] of Object.entries(PLACES))
  test(`${id}: a few posts, apart from each other, on foot, at a price`, () => {
    const plan = make(),
      posts = plan.machines.filter(({ kind }) => kind === REMEDY),
      { x1, z1, x2, z2 } = plan.bounds,
      size = Math.ceil((2 * Math.max(-x1, x2, -z1, z2) + 4) / 8) * 8,
      open = plan.solids.map((s) => ({
        ...s,
        active: !s.door && !s.gate && s.active !== false,
      })),
      nav = new Navigation(open, size, 1);
    nav.update(...plan.spawn);
    assert.ok(posts.length >= 2 && posts.length <= 3, `${posts.length}`);
    assert.ok(price >= 300 && price <= 600);
    for (const { x, z, yaw } of posts) {
      // Someone standing before it, close enough to be heard.
      const at = [x + Math.sin(yaw) * 1.1, z + Math.cos(yaw) * 1.1];
      assert.ok(1.1 < reach);
      assert.ok(canStand(...at, open, 0.36), `${x}, ${z}: no room before it`);
      assert.ok(
        nav.nearby(...at, 1.3).some((i) => nav.distance[i] >= 0),
        `${x}, ${z}: out of reach`,
      );
      for (const other of posts)
        assert.ok(
          other.x === x && other.z === z
            ? true
            : Math.hypot(other.x - x, other.z - z) > 15,
          "two posts side by side",
        );
    }
  });

test("ward: what one starts with buys a dose, half of one, or nothing", () => {
  const { story, normal, nightmare } = WARD_DIFFICULTY,
    price = ward.prices[REMEDY];
  assert.equal(story.essences, price);
  assert.ok(normal.essences > 0 && normal.essences < price);
  assert.equal(nightmare.essences, 0);
});
