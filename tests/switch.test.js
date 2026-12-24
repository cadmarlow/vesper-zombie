import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { RIGS } from "../src/armory/catalog.js";
import { ViewModel } from "../src/armory/viewmodel.js";
import { CombatSystem } from "../src/game/combat.js";
import { InteractionSystem } from "../src/game/interactions.js";
import { newWeapon } from "../src/logic.js";

const FRAME = 1 / 60;

/** A player with a pistol in hand; other models arrive when a test says so. */
function player() {
  const run = {
    state: "playing",
    weapons: [newWeapon("vigil")],
    slot: 0,
    reloadTime: 0,
    shellReload: null,
    shotTimer: 0,
    meleeTimer: 0,
    pendingDraw: 0,
    settings: { quality: "high" },
    player: { position: new T.Vector3() },
    world: { power: true, interactions: [] },
  };
  const vm = new ViewModel(new T.Scene()),
    asked = new Set();
  vm.arms = { root: new T.Group() };
  vm.load = (id, level = 0) => {
    asked.add(vm.key(id, level));
    return new Promise(() => {});
  };
  const arrive = (id, level = 0) => {
    const weapon = new T.Group();
    weapon.userData.armory = {
      id,
      camo: level,
      rig: RIGS[id],
      rest: new Map(),
    };
    vm.cache.set(vm.key(id, level), weapon);
  };
  const standIn = new T.Group();
  standIn.userData.flash = new T.Group();
  const context = {
    run,
    view: {
      viewModel: vm,
      viewScene: new T.Scene(),
      gunCache: new Map([["requiem-0", standIn]]),
    },
    sound: { weaponCue() {}, click() {} },
    emit() {},
  };
  const combat = new CombatSystem(context, { updateHUD() {} });
  const wait = (seconds) => {
    for (let t = 0; t < seconds - 1e-6; t += FRAME) {
      run.shotTimer = Math.max(0, run.shotTimer - FRAME);
      combat.updateDraw(FRAME);
      vm.updateSwitch(FRAME);
    }
  };
  const receive = (id) => {
    run.weapons[1] = newWeapon(id);
    run.slot = 1;
    combat.setGun({ draw: "first" });
  };
  arrive("vigil");
  combat.setGun();
  return { ...context, vm, asked, standIn, combat, arrive, wait, receive };
}

test("a weapon goes down before the next comes up, however late its model", () => {
  const { run, vm, asked, combat, arrive, wait, receive } = player();
  run.reloadTime = 1;
  run.shellReload = {};
  receive("requiem");
  assert.equal(run.reloadTime, 0);
  assert.equal(run.shellReload, null);
  assert.ok(asked.has("requiem|0"), "fetched while the hands go down");
  wait(3);
  assert.equal(vm.id, "vigil", "no stand-in");
  assert.ok(vm.dip.x < -0.3, "out of the picture");
  assert.ok(run.shotTimer > 0.3, "and silent");
  run.weapons[1].ammo = 0;
  combat.reload();
  assert.equal(run.reloadTime, 0);
  arrive("requiem");
  wait(0.1);
  assert.equal(vm.id, "requiem");
  assert.ok(vm.switching.first, "shown off");
  wait(0.4);
  assert.equal(run.shotTimer, 0);
  wait(1);
  assert.equal(vm.dip.length(), 0);
});

test("a model that cannot be read leaves its place to the stand-in", () => {
  const { view, vm, standIn, wait, receive } = player();
  vm.failed.add("requiem");
  receive("requiem");
  assert.equal(vm.id, "vigil");
  wait(0.2);
  assert.equal(view.gun, standIn);
});

test("a weapon received during a drink waits for the hands", () => {
  const { vm, arrive, wait, receive } = player();
  arrive("requiem");
  vm.tonicView = { request: {}, recovered: false };
  receive("requiem");
  wait(1);
  assert.equal(vm.id, "vigil");
  vm.tonicView.recovered = true;
  wait(2 * FRAME);
  assert.equal(vm.id, "requiem");
});

test("a second switch takes the weapon from where it is", () => {
  const { vm, wait } = player();
  vm.draw();
  wait(0.2);
  const height = vm.dip.x;
  assert.ok(height < -0.05 && height > -0.25);
  vm.holster(0.17);
  vm.updateSwitch(1e-6);
  assert.ok(Math.abs(vm.dip.x - height) < 1e-4);
});

test("for another renderer only the weapon in hand is ready", () => {
  const { vm, arrive } = player();
  arrive("requiem");
  vm.forget();
  assert.ok(vm.has("vigil"));
  assert.ok(!vm.has("requiem"));
  assert.ok(vm.expects("requiem"), "waited for like one never seen");
});

test("what may be received next is made ready beforehand", () => {
  const { run, view, sound, emit, asked } = player();
  const system = new InteractionSystem({ run, view, sound, emit }, {});
  const altar = { kind: "upgrade", position: new T.Vector3(20, 0, 0) },
    box = { kind: "box", position: new T.Vector3(40, 0, 0) };
  run.world.interactions.push(altar, box);
  system.foresee();
  assert.deepEqual([...asked], []);
  altar.position.x = 4;
  box.offered = "longinus";
  system.foresee();
  assert.deepEqual([...asked], ["vigil|1", "longinus|0"]);
});
