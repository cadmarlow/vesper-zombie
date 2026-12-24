import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { Navigation } from "../src/logic.js";
import { ambushPoint, WardMission } from "../src/maps/ward/gameplay.js";
import { BodyCamera } from "../src/game/body-camera.js";

function scene() {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1.62, 0);
  const obstacles = [{ x: 0, z: -10, w: 60, d: 1, active: true }];
  const navigation = new Navigation(obstacles, 25, 1);
  navigation.update(0, 0);
  const hurt = [];
  const run = {
    world: { obstacles, spawnPoints: [] },
    player: { position: new Vector3(0, 1.7, 0), invulnerable: 0 },
    enemies: [],
    navigation,
    time: 5,
  };
  const view = { camera, flashlight: { visible: true } };
  const mission = Object.assign(Object.create(WardMission.prototype), {
    run,
    view,
    body: Object.assign(Object.create(BodyCamera.prototype), {
      run,
      view,
      lightOn: true,
    }),
    sound: { noise() {}, tone() {} },
    nextPounce: 0,
    circuits: 1,
    commands: { hurt: (n) => hurt.push(n), updateNavigation() {} },
  });
  const runner = {
    type: "runner",
    stagger: 0,
    model: { position: new Vector3(0, 0, -3) },
    action: { leap: true },
  };
  return { run, view, mission, hurt, runner };
}
test("Ward spawns require cover or a blind spot, space and an open path", () => {
  const { run, view } = scene();
  run.world.spawnPoints = [
    [0, -8],
    [0, 2],
    [0, -12],
    [0, -10],
  ];
  const pick = (hit = Infinity) =>
    ambushPoint(
      run,
      view,
      () => hit,
      () => 0,
    );
  assert.equal(pick(), null);
  assert.deepEqual(pick(4).toArray(), [0, 0, -8]);
  run.world.spawnPoints.push([0, 8]);
  assert.deepEqual(pick().toArray(), [0, 0, 8]);
  run.enemies.push({ model: { position: new Vector3(0, 0, 8.5) } });
  assert.equal(pick(), null);
});
test("A sidestep evades a committed leap and a closed gate stops it", () => {
  const { run, mission, hurt, runner } = scene();
  const target = run.player.position;
  assert.ok(mission.canPounce(runner, 3));
  mission.commit(runner, target);
  target.x = 2;
  assert.equal(runner.action.destination.x, 0);
  assert.equal(mission.canPounce(runner, 3), false);
  mission.strike(runner, 20, 2);
  target.x = 0;
  target.z = -9.5;
  runner.model.position.z = -10.6;
  mission.strike(runner, 20, 1.1);
  assert.deepEqual(hurt, []);
});
test("The grab gives time to counter and inflicts at most one bite", () => {
  const { run, mission, hurt, runner } = scene();
  runner.model.position.z = -0.71;
  mission.strike(runner, 20, 0.71);
  assert.equal(mission.grappler, runner);
  run.time += 1;
  mission.grip();
  assert.deepEqual(hurt, [17]);
  run.time += 0.2;
  mission.grip();
  mission.grip();
  assert.equal(mission.grappler, null);
  assert.deepEqual(hurt, [17, 33]);
});
test("Crouching in darkness does not wake a dormant infected, aiming a light does", () => {
  const { run, mission, runner } = scene();
  run.player.crouched = true;
  runner.model.position.z = -5;
  mission.body.lightOn = false;
  assert.equal(mission.pace(runner, 5, false), 0);
  mission.body.lightOn = true;
  assert.equal(mission.pace(runner, 5, true), 0);
  assert.ok(mission.pace(runner, 5, false) > 0);
});
test("An occupied isolation door waits, closes when clear, then reopens", () => {
  const { run, mission, runner } = scene();
  const obstacle = { x: 0, z: -3, w: 0.17, d: 3, active: false };
  run.world.shutters = [{ obstacle }];
  run.enemies.push(runner);
  mission.lockdown();
  assert.equal(obstacle.active, false);
  assert.equal(mission.shuttersPending, true);
  runner.model.position.x = 2;
  run.player.position.z = -3;
  mission.lockdown();
  assert.equal(obstacle.active, false);
  run.player.position.z = 0;
  mission.lockdown();
  assert.equal(obstacle.active, true);
  assert.equal(mission.shuttersPending, false);
  mission.circuits = 2;
  mission.lockdown();
  assert.equal(obstacle.active, false);
});

test("A hunter pauses once in the beam and charges if the player looks away", () => {
  const { mission, runner, run } = scene();
  runner.model.position.z = -6;
  Object.assign(runner, { id: 5, awake: true, stalking: true });
  mission.body.lightOn = true;
  assert.ok(mission.pace(runner, 6, true) > 0);
  assert.equal(runner.stareUntil, undefined);
  assert.equal(mission.pace(runner, 6, false), 0);
  run.time += 0.35;
  assert.equal(mission.pace(runner, 6, false), 0);
  mission.body.lightOn = false;
  assert.ok(mission.pace(runner, 6, false) > 0);
  assert.equal(runner.stalking, false);
  mission.body.lightOn = true;
  assert.ok(mission.pace(runner, 6, false) > 0);
});
test("A hunter cannot be pinned indefinitely and gunfire breaks its stare", () => {
  for (const cue of ["time", "shot", "wound", "close"]) {
    const { mission, runner, run } = scene();
    runner.model.position.z = -6;
    Object.assign(runner, {
      id: 3,
      awake: true,
      stalking: true,
      maxHealth: 77,
      health: 77,
      heardShots: 0,
    });
    run.player.shots = 0;
    mission.body.lightOn = true;
    assert.equal(mission.pace(runner, 6, false), 0);
    assert.equal(mission.canPounce(runner, 4.3), false);
    if (cue === "time") run.time += 1.4;
    if (cue === "shot") run.player.shots++;
    if (cue === "wound") runner.health--;
    assert.ok(mission.pace(runner, cue === "close" ? 3.8 : 6, false) > 0);
    assert.equal(runner.stalking, false);
  }
});
