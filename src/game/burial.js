import * as T from "three";
import { running } from "./condition.js";
import { EYES, besidePit } from "./footing.js";
import { Grave, LYING, SCENE, Struggle, ramp } from "./grave.js";
import { Keepers } from "./keepers.js";

const { clamp, damp, lerp } = T.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far the eyes can still turn, in radians. */
const GLANCE = 0.38;

/** Seconds the earth takes to fall from the glass, once out of there. */
const WIPE = 1.3;

const lying = new T.Vector3(),
  spot = new T.Vector3();

/** What is heard and felt besides the bodies: seconds, then what happens. */
const CUES = [
  [
    SCENE.impact,
    (scene) => {
      const { place } = scene.sound;
      place?.play("thud", { gain: 1, rate: 0.72, echo: 0.1 });
      place?.play("hit-earth", { gain: 0.9, rate: 0.7, echo: 0.05 });
      place?.play("rubble", { gain: 0.5, delay: 0.25, echo: 0.1 });
      scene.sound.deafen(0.55);
      scene.strike(1);
      scene.run.bodyCamera.flicker(0.75);
      scene.dust();
    },
  ],
  [0.7, (scene) => scene.sound.place?.play("gasp", { gain: 0.8, echo: 0 })],
  [1.05, (scene) => scene.trickle([0.44, 1.5, 0.05], 5)],
  [1.66, (scene) => scene.seized(0.7)],
  [2.14, (scene) => scene.seized(0.8)],
  [2.62, (scene) => scene.seized(0.7)],
  [3.05, (scene) => scene.bitten(0.55)],
  [3.32, (scene) => scene.seized(0.9)],
  [3.52, (scene) => scene.bitten(0.9)],
  [3.76, (scene) => scene.bitten(1)],
  [
    SCENE.earth,
    (scene) => {
      scene.sound.place?.play("bury", { gain: 1, echo: 0 });
      scene.trickle([0, 2, -0.4], 14);
    },
  ],
  [4.05, (scene) => scene.trickle([0.1, 2, -0.5], 18)],
];

/**
 * Falling into an open grave. The player lands on their back, and what lies
 * in the earth around takes them. Nothing gets them out: alone it is the end
 * of the run, in a session they come to beside the pit, down but not out.
 */
export class BurialSystem {
  constructor(
    { run, view, input, sound, emit },
    { end, down, stand, cancelTonic, holdWeapon, updateHUD },
  ) {
    Object.assign(this, { run, view, input, sound, emit });
    this.commands = { end, down, stand, cancelTonic, holdWeapon, updateHUD };
    this.keepers = null;
  }
  begin(pit) {
    const { run, view, input } = this,
      p = run.player;
    if (run.burial || !running(run)) return;
    this.commands.cancelTonic();
    const grave = new Grave(pit, input.yaw);
    run.burial = {
      grave,
      time: 0,
      next: 0,
      /** Turned round to by the eyes, on top of what the hands do. */
      glance: { yaw: 0, pitch: 0 },
      from: {
        position: view.camera.position.clone(),
        yaw: input.yaw,
        pitch: input.pitch,
      },
      /** The edge they came from: where they may be found again. */
      edge: { x: p.position.x, z: p.position.z },
      struggle: new Struggle(),
      /** Metres between the lens and the nearest face, for the lamp. */
      nearest: Infinity,
    };
    Object.assign(p, { vault: null, leap: null, brink: 0, crouched: false });
    p.sprinting = false;
    run.reloadTime = run.meleeTimer = run.throwTimer = 0;
    run.shellReload = null;
    run.throwPending = run.meleePending = run.meleeSwing = false;
    run.aiming = run.scoped = false;
    // Both arms go out: the weapon leaves the hands.
    run.pendingDraw = 0;
    view.viewModel?.stop();
    view.viewModel?.holster(0.42);
    this.release();
    this.keepers = new Keepers(this, grave);
    this.sound.place?.play("gasp", { gain: 0.55, rate: 1.15, echo: 0 });
    this.commands.updateHUD();
  }
  /** Whatever was held is let go. */
  release() {
    const { input } = this;
    input.keys.clear();
    input.mouse.fire = input.mouse.aim = false;
    input.touchInteract = input.touchSprint = input.touchRun = false;
    input.touchMove = { x: 0, y: 0 };
  }
  update(dt) {
    const { run } = this,
      scene = run.burial;
    scene.time += dt;
    const t = scene.time;
    while (scene.next < CUES.length && t >= CUES[scene.next][0])
      CUES[scene.next++][1](this);
    this.move(dt, scene);
    this.keepers.update(dt, t, this.view.camera.position);
    scene.nearest = this.keepers.nearest;
    scene.face = this.keepers.face;
    this.film(scene);
    this.commands.holdWeapon(dt);
    if (t >= SCENE.end) this.finish();
  }
  /** The fall, then a lens that lies on its back and is pulled about. */
  move(dt, scene) {
    const { run, view, input } = this,
      { camera } = view,
      { grave, from, struggle, glance, time: t } = scene;
    const down = clamp(t / SCENE.impact, 0, 1),
      settled = down * down * (3 - 2 * down),
      shaken = run.settings.shake ? 1 : 0.35;
    struggle.update(dt, t);
    const [r, y, f, yaw, pitch, roll] = struggle.now;
    grave.at(LYING.r + r, Math.max(0.12, LYING.y + y), LYING.f + f, lying);
    camera.position.copy(from.position).lerp(lying, settled);
    // Free fall: slow to leave the edge, then nothing holds it back.
    camera.position.y = lerp(from.position.y, lying.y, down ** 1.7);
    // The eyes go where the mouse asks, as far as a neck held down allows.
    glance.yaw = clamp(
      glance.yaw + wrap(input.yaw - scene.lastYaw) * 0.8 || 0,
      -GLANCE,
      GLANCE,
    );
    glance.pitch = clamp(
      glance.pitch + (input.pitch - scene.lastPitch) * 0.8 || 0,
      -GLANCE,
      GLANCE,
    );
    glance.yaw = damp(glance.yaw, 0, 0.7, dt);
    glance.pitch = damp(glance.pitch, 0, 0.7, dt);
    const plunge = Math.sin(Math.PI * Math.min(1, down * 1.12));
    camera.rotation.set(
      lerp(from.pitch, LYING.pitch, settled) -
        plunge * 0.75 * shaken +
        pitch * shaken +
        glance.pitch,
      from.yaw +
        wrap(grave.yaw - from.yaw) * settled +
        yaw * shaken +
        glance.yaw,
      (plunge * 0.34 + roll) * shaken,
      "YXZ",
    );
    input.yaw = scene.lastYaw = from.yaw + wrap(grave.yaw - from.yaw) * settled;
    input.pitch = scene.lastPitch = clamp(input.pitch, -0.5, 0.9);
    camera.fov = damp(camera.fov, run.settings.fov, 7, dt);
    camera.updateProjectionMatrix();
    // Others see the body where it is; the horde comes to the edge.
    const p = run.player;
    p.position.set(lying.x, Math.min(p.position.y, camera.position.y), lying.z);
    if (down >= 1) p.position.y = EYES - grave.pit.depth;
    p.gait = damp(p.gait, 0, 9, dt);
    p.fold = damp(p.fold || 0, 1, 14, dt);
    run.lastHurtEffect = Math.max(0, run.lastHurtEffect - dt * 0.9);
  }
  /** The earth closes over the lens, and the recorder gives up. */
  film({ time: t }) {
    const { uniforms } = this.view.film;
    uniforms.earth.value = ramp(t, SCENE.earth + 0.1, SCENE.dark);
    this.run.dread.loss = Math.max(
      this.run.dread.loss,
      0.9 * ramp(t, SCENE.dark - 0.25, SCENE.end),
    );
  }
  /** A shock through the whole body. */
  strike(force) {
    const { run } = this;
    run.bodyCamera.impact = Math.max(run.bodyCamera.impact, force);
    run.lastHurtEffect = Math.max(run.lastHurtEffect, force);
  }
  seized(force) {
    this.sound.place?.play("cloth", { gain: 0.9, rate: 0.9, echo: 0 });
    this.strike(force * 0.55);
  }
  bitten(force) {
    this.strike(force);
    this.sound.hurt();
    this.sound.horde?.play("flesh", { gain: 0.9, rate: 0.8 });
    this.view.lensSplash = {
      time: this.run.time,
      strength: 0.45 + force * 0.5,
      seed: Math.random() * 31,
      bile: false,
    };
  }
  /** The breath of dust a body knocks out of the ground. */
  dust() {
    const { grave } = this.run.burial;
    for (const f of [0.2, 0.7])
      this.view.combatEffects?.burst(
        grave.at(0, 0.05, f, spot).clone(),
        new T.Vector3(0, 1, 0),
        0.4,
      );
  }
  /** Clods that come down from the edge. */
  trickle([r, y, f], count) {
    const { camera, combatEffects } = this.view,
      from = this.run.burial.grave.at(r, y, f, spot).clone();
    combatEffects?.pour(from, count, camera.position);
  }
  finish() {
    const { run } = this,
      { edge, grave } = run.burial;
    this.cancel();
    if (!run.session) return this.commands.end(false, { cause: "grave" });
    const { obstacles, ground, spawn } = run.world,
      others = run.session.everyone().filter((p) => !p.local);
    const place = besidePit(
      grave.pit,
      edge,
      ground,
      obstacles,
      others.map((p) => p.position),
    );
    const { x, z } = place || spawn;
    this.commands.stand(x, z);
    // Their legs towards the hole they crawled out of.
    if (place) this.input.yaw = place.yaw;
    this.input.pitch = 0;
    this.commands.down({
      title: "La fosse vous a recraché",
      text: "Vous rampez au bord du trou. Votre équipe a 45 secondes.",
    });
  }
  /** The glass clears by itself afterwards. */
  clear(dt) {
    const { earth } = this.view.film.uniforms;
    if (earth.value > 0) earth.value = Math.max(0, earth.value - dt / WIPE);
  }
  /** The scene stops here: the run ends, or another one begins. */
  cancel() {
    this.keepers?.dispose();
    this.keepers = null;
    if (!this.run.burial) return;
    this.run.burial = null;
    this.release();
  }
}
