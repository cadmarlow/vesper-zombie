import * as T from "three";
import { felt } from "./serum.js";

const dir = new T.Vector3(),
  offset = new T.Vector3(),
  point = new T.Vector3(),
  inverse = new T.Quaternion();
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const { clamp, damp, lerp, smoothstep } = T.MathUtils;

/**
 * The camera on the player's chest and the lamp beside it, in both modes: a
 * beam that lags behind the body, the light it throws back into the room and
 * onto the hands, a sensor that hunts for exposure, and the wearer's nerves.
 */
export class BodyCamera {
  constructor({ run, view, input, sound }, commands) {
    Object.assign(this, { run, view, input, sound, commands });
    this.lightOn = true;
    this.beam = new T.Vector3(0, 0, -1);
    this.lastYaw = input.yaw;
    this.roll = this.pull = this.impact = 0;
    this.nearest = 30;
    this.range = 6;
    this.meterAt = 0;
    this.panic = 0;
    this.nextPulse = 0;
    this.nextBreath = 5;
    this.flickerUntil = 0;
    this.jolt = this.surge = 0;
    /** The infected holding the player, when a mission allows it. */
    this.held = null;
    view.viewScene.environmentIntensity = 0.2;
  }
  toggle() {
    // Keep the spotlight in the lighting pass. Changing the number of lights
    // would recompile every lit surface on the first toggle.
    this.lightOn = !this.lightOn;
    this.sound.click();
  }
  /** A failing contact: the lamp stutters, then recovers. */
  flicker(seconds) {
    this.flickerUntil = Math.max(this.flickerUntil, this.run.time + seconds);
  }
  illuminates(e) {
    this.view.camera.getWorldDirection(dir);
    point
      .copy(e.model.position)
      .setY(1.38)
      .sub(this.view.camera.position)
      .normalize();
    return this.lightOn && dir.dot(point) > 0.86;
  }
  update(dt) {
    this.watch();
    this.impact = Math.max(0, this.impact - dt * 1.9);
    this.surge = damp(this.surge, 0, 1.1, dt);
    this.view.film.uniforms.impact.value = this.run.settings.shake
      ? this.impact
      : 0;
    this.nerves(dt);
    this.move(dt);
    this.light(dt);
  }
  /** Closest body inside the beam: what the exposure must not burn out. */
  watch() {
    const { run, view } = this,
      p = run.player;
    let threat = 30;
    this.nearest = 30;
    for (const e of run.enemies) {
      const d = distance(e.model.position, p.position);
      if (!e.dead && e.awake !== false) threat = Math.min(threat, d);
      if (!this.lightOn || d >= 4) continue;
      if (e.dead || e.prone || e.crawler) {
        // Follow the chest as a body falls. A bright gown at arm's length
        // should not flash white the instant a fatal hit lands.
        const torso = e.model.userData.horde?.bones.chest;
        if (!torso) continue;
        torso.getWorldPosition(point).sub(view.camera.position);
        const range = point.length();
        if (point.normalize().dot(this.beam) > 0.69)
          this.nearest = Math.min(this.nearest, Math.max(1.05, range * 0.81));
      } else if (this.illuminates(e)) this.nearest = Math.min(this.nearest, d);
    }
    // Faces that come out of the earth of a grave are no enemies of the run.
    if (run.burial) this.nearest = Math.min(this.nearest, run.burial.nearest);
    this.threat = threat;
  }
  nerves(dt) {
    const { run, sound } = this,
      p = run.player,
      t = run.time;
    const panic =
      run.downed || run.burial
        ? 1
        : Math.max(
            1 - p.health / p.maxHealth,
            (1 - p.stamina / 100) * 0.8,
            1 - Math.min(1, this.threat / 9),
          ) * felt(run);
    this.panic = damp(this.panic, panic, panic > this.panic ? 3.4 : 0.7, dt);
    const { place } = sound;
    if (t >= this.nextPulse && this.panic > 0.29) {
      place?.play("heart", {
        gain: this.panic * 0.62,
        rate: 0.92 + this.panic * 0.22,
        echo: 0,
      });
      this.nextPulse = t + 1 - this.panic * 0.5;
    }
    if (t >= this.nextBreath && !run.downed) {
      const short = this.panic > 0.42 || p.sprinting || p.stamina < 45;
      const seconds =
        place?.play(short ? "pant" : "breath", {
          gain: 0.05 + this.panic * 0.2,
          rate: 0.94 + this.panic * 0.16,
          echo: 0.05,
        }) || 1.5;
      this.nextBreath = t + seconds + (short ? 0.12 : 1.9) * (1 - this.panic);
    }
  }
  /** The body jumps before the mind does. */
  startle(force) {
    this.panic = Math.max(this.panic, 0.62 + force * 0.3);
    this.nextPulse = this.run.time + 0.18;
    this.nextBreath = this.run.time + 0.7;
    this.jolt = force;
  }
  /** A needle: the body flinches, and the lens with it. */
  sting() {
    this.startle(0.55);
    this.impact = Math.max(this.impact, 0.34);
  }
  /** What it carried goes round: the pupils open wide, then settle. */
  rush() {
    this.surge = 1;
  }
  move(dt) {
    const { run, view, input } = this,
      cam = view.camera,
      t = run.time,
      p = run.player,
      aim = run.aiming;
    const delta = input.yaw - this.lastYaw;
    this.lastYaw = input.yaw;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    const weight = aim ? 0.08 : p.sprinting ? 1 : 0.53;
    this.roll = damp(
      this.roll,
      clamp((turn / Math.max(0.001, dt)) * 0.027, -0.085, 0.085),
      9,
      dt,
    );
    // Whoever a grave holds is moved by what holds them (burial.js).
    if (run.settings.shake && !run.burial) {
      const panic = this.panic;
      cam.rotation.z +=
        weight *
          (this.roll +
            Math.sin(t * 1.46) * 0.008 +
            Math.sin(Math.PI * p.stride) * p.gait * 0.012) +
        this.impact * 0.066;
      cam.rotation.x +=
        weight * Math.sin(t * (1.9 + panic)) * (0.005 + panic * 0.008) -
        weight * p.gait * 0.006 * Math.exp((p.stride % 1) * -7);
      cam.rotation.y += weight * p.gait * 0.005 * Math.cos(Math.PI * p.stride);
      // Tremor: the hands and the harness, not the aim.
      cam.rotation.y +=
        weight * panic * 0.0022 * (Math.sin(t * 13.7) + Math.sin(t * 9.1 + 2));
      if (this.jolt > 0.01) {
        cam.rotation.x += this.jolt * 0.026;
        cam.rotation.z -= this.jolt * 0.018;
        this.jolt = damp(this.jolt, 0, 6.5, dt);
      }
      cam.position.y -= aim ? 0.02 : 0.097;
      this.pull = damp(this.pull, this.held ? 1 : 0, 12, dt);
      cam.position.y -= this.pull * 0.19;
    }
    if (view.viewModel?.root)
      view.viewModel.root.rotation.x =
        -(run.settings.shake ? this.pull : 0) *
        0.24 *
        (aim || run.meleeTimer ? 0 : 1);
    // Later passes read this frame's matrices, not last frame's.
    cam.updateMatrixWorld();
  }
  light(dt) {
    const { run, view } = this,
      cam = view.camera,
      lamp = view.flashlight,
      t = run.time,
      aim = run.aiming,
      gpu = !!view.gpu,
      world = run.world;
    cam.getWorldDirection(dir);
    // The light hangs slightly below the lens. A blow knocks its mount to
    // one side before the harness settles.
    if (run.settings.shake && this.impact > 0) {
      const shake = this.impact * this.impact;
      dir
        .add(
          offset
            .set(0.27 * shake, -0.2 * shake, 0)
            .applyQuaternion(cam.quaternion),
        )
        .normalize();
    }
    // Hands on the harness: in a grave the lamp swings to whoever pulls at it.
    const face = run.burial?.face;
    if (face?.pull)
      dir
        .lerp(point.copy(face.position).sub(cam.position).normalize(), 0.7)
        .normalize();
    this.beam.lerp(dir, 1 - Math.exp(-dt * (aim ? 29 : 13))).normalize();
    lamp.position
      .copy(cam.position)
      .add(offset.set(0.135, -0.105, 0).applyQuaternion(cam.quaternion));
    lamp.target.position.copy(lamp.position).addScaledVector(this.beam, 14);
    if (t >= this.meterAt) {
      this.meterAt = t + 0.084;
      this.metered = this.commands.obstacleDistance(
        cam.position,
        this.beam,
        12,
      );
    }
    // The floor or the ceiling may be nearer than the wall behind them.
    const slope = this.beam.y,
      grave = run.burial?.grave;
    const plane =
      slope < -0.02
        ? cam.position.y / -slope
        : slope > 0.02
          ? ((world.ceiling ?? 40) - cam.position.y) / slope
          : 40;
    const hit = grave
      ? Math.max(0.3, grave.clearance(cam.position, this.beam))
      : Math.min(this.metered ?? 12, Math.max(0.4, plane));
    this.range = damp(this.range, hit, 11, dt);
    const strong = world.torchPower ?? 1,
      open = 1 + this.surge * 0.4;
    // A strong lamp is dimmed from further away, or pale stone burns out.
    const close = smoothstep(this.nearest, 0.84, strong > 1 ? 4.4 : 3.75);
    let power = this.lightOn ? 1 : 0;
    if (t < this.flickerUntil)
      power *=
        Math.sin(t * 61) + Math.sin(t * 97 + 1.7) + Math.sin(t * 23) > -0.35
          ? 1
          : 0.04;
    // First bounce: a soft source where the beam lands, tinted by the room.
    // A body that stops the beam sends less back, and must not be lit by the
    // very light it reflects: the source then retreats toward the lens.
    const reach = Math.min(this.range, this.nearest);
    const body = this.nearest < this.range ? 1 - close : 0;
    const tint = world.tint;
    view.bounce.position
      .copy(lamp.position)
      .addScaledVector(
        this.beam,
        lerp(Math.max(0.2, reach * 0.8 - 0.55), reach * 0.12, body),
      );
    view.bounce.position.y = clamp(
      view.bounce.position.y,
      grave ? 0.15 - grave.pit.depth : 0.45,
      (world.ceiling ?? 9) - 0.4,
    );
    if (tint) view.bounce.color.copy(tint);
    view.bounce.distance = 6 + reach * 1.6;
    view.bounce.intensity =
      power *
      strong *
      (1 - this.impact * 0.3) *
      (1 - body * (grave ? 0.2 : 0.72)) *
      ((world.echo ?? 1) * (4.4 / (1 + reach * reach * 0.03)));
    if (gpu) {
      // The meter in the image adapts by itself; only spare the highlights
      // that would hide a face pressed against the lens.
      lamp.intensity =
        power * lerp(9, 27 * strong, close) * (1 - this.impact * 0.36);
      view.renderer.toneMappingExposure = damp(
        view.renderer.toneMappingExposure,
        (world.exposure ?? 1) * open * (this.lightOn ? 1 : 1.25),
        3,
        dt,
      );
    } else {
      const glare = this.lightOn ? 1 - smoothstep(this.range, 0.85, 5.6) : 0;
      lamp.intensity =
        power *
        Math.min(72 - glare * 60, 0.67 + close * 50) *
        (1 - this.impact * 0.36);
      const gain = world.dark ? 0.24 : 0;
      const exposure = this.lightOn
        ? 1.25 + gain * close - glare * 0.35 - (1 - close) * 0.23
        : 1.62 + gain;
      view.renderer.toneMappingExposure = damp(
        view.renderer.toneMappingExposure,
        exposure * open * (world.exposure ?? 1),
        glare > 0.4 ? 9 : 2.4,
        dt,
      );
    }
    view.spill.position.copy(lamp.position);
    view.spill.decay = lamp.decay;
    // Lamp off, the wearer still tells his own feet from the floor.
    view.spill.intensity = Math.max(0.04, lamp.intensity * 0.07);
    this.lightHands(dt, power * (1 - body * 0.6), reach);
  }
  /**
   * The lamp points away from the gloves. They live off what the room sends
   * back: a broad glow from the front, the nearest fixture, muzzle flashes.
   */
  lightHands(dt, power, reach) {
    const { run, view, input } = this,
      world = run.world;
    const wash = (power * 1.08) / (1 + reach * reach * 0.25);
    this.wash = damp(this.wash ?? 0, wash, 8, dt);
    // Without the sensor that adapts to the scene, the same glow looks grey.
    const seen = view.gpu ? 1 : 0.6;
    view.weaponAmbient.intensity =
      seen * (0.07 + this.wash * 0.34 + power * 0.05);
    // Nothing to reflect in a black room, a whole lit wall at arm's length.
    view.viewScene.environmentIntensity =
      seen * (0.05 + power * 0.1 + this.wash * 0.45);
    view.weaponKey.position.set(-0.55, 1.15, -2.1);
    view.weaponKey.intensity = seen * (0.1 + this.wash * 1.25 + power * 0.22);
    if (world.tint) view.weaponKey.color.copy(world.tint);
    view.weaponRim.intensity = 0.05 + (world.moonlight ?? 0) * 0.9;
    if (world.moon) {
      // The moon stays put while the body turns.
      const m = world.moon.position,
        s = Math.sin(input.yaw),
        c = Math.cos(input.yaw);
      view.weaponRim.position.set(m.x * c - m.z * s, m.y, m.x * s + m.z * c);
      view.weaponRim.color.copy(world.moon.color);
    }
    if (run.time > (this.nextLamp || 0)) {
      this.nextLamp = run.time + 0.1;
      let nearest = null,
        strength = 0;
      for (const { lamp, light } of world.pool?.slots || []) {
        if (!lamp || !lamp.sight) continue;
        const value =
          light.intensity /
          (1.2 + light.position.distanceToSquared(view.camera.position));
        if (value > strength) {
          strength = value;
          nearest = light;
        }
      }
      this.lampLight = Math.min(2.4, strength * 1.25);
      if (nearest) {
        view.weaponBounce.color.lerp(nearest.color, 0.3);
        offset
          .copy(nearest.position)
          .sub(view.camera.position)
          .applyQuaternion(inverse.copy(view.camera.quaternion).invert())
          .setLength(1.5);
        view.weaponBounce.position.lerp(offset, 0.35);
      }
    }
    view.weaponBounce.intensity = (this.lampLight || 0) + run.recoil * 7;
  }
  dispose() {
    this.view.spill.intensity = this.view.bounce.intensity = 0;
    this.view.viewModel?.root.rotation.set(0, 0, 0);
    this.view.film.uniforms.impact.value = 0;
  }
}
