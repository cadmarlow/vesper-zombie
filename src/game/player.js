import * as T from "three";
import { animateWeapon } from "../weapons.js";
import { Lean } from "../armory/lean.js";
import { ENEMIES, WEAPONS } from "../config.js";
import { THROW } from "../content/rules.js";
import { clamp, magazine } from "../logic.js";
import { armed, aside, crawling, running, standing } from "./condition.js";
import { FOLD } from "./footing.js";
import { BRINK, Footwork } from "./footwork.js";
import { SCENE } from "./grave.js";
import { aimHeld, fireHeld } from "./input.js";
import { drawLast, takeBack } from "./last-stand.js";
import { felt, mend, wearOff } from "./serum.js";
/** Steps a second, and how hard each one shakes the chest. */
const GAITS = {
  crouch: [1.5, 0.42],
  walk: [2.35, 1],
  run: [3.45, 2.05],
  /** Pulls of the elbows. */
  crawl: [1.02, 0],
};
/** Metres a second on the elbows, at the height of a pull. */
const CRAWL = 1.95;
/** Seconds between the fall and the weapon that comes up again. */
const DAZED = 0.8;
/** Obstacles climbed before the interface stops telling how. */
const LESSONS = 4;
const UP = new T.Vector3(0, 1, 0);

/** player owns its rules; commands are the explicit cross-system operations. */
export class PlayerSystem {
  constructor(
    { run, view, input, sound, emit },
    {
      end,
      updateHUD,
      obstacleDistance,
      updateKnife,
      shoot,
      cancelTonic,
      drawAgain,
      bury,
    },
  ) {
    Object.assign(this, { run, view, input, sound, emit });
    /** Ground, jumps, vaults and falls. */
    this.legs = new Footwork(
      { run, sound },
      { bury, press: (palm) => view.combatEffects?.impacts.press(palm) },
    );
    this.commands = {
      end,
      updateHUD,
      obstacleDistance,
      updateKnife,
      shoot,
      cancelTonic,
      drawAgain,
    };
    /** What a jump would clear just ahead: "over" something, or a "gap". */
    this.obstacle = null;
    this.scoutAt = 0;
  }
  /**
   * source: world position of the attacker, when known (claws, bites).
   * bile: what a spitter throws; it soils the lens in its own colour.
   */
  hurt(amount, source = null, { bile = false } = {}) {
    if (
      this.run.time < this.run.player.invulnerable ||
      !running(this.run) ||
      !standing(this.run) ||
      aside(this.run)
    )
      return;
    let angle = null;
    if (source) {
      // Bearing of the attacker relative to where the camera looks.
      const dx = source.x - this.run.player.position.x,
        dz = source.z - this.run.player.position.z,
        yaw = this.input.yaw;
      angle = Math.atan2(
        dx * Math.cos(yaw) - dz * Math.sin(yaw),
        -dx * Math.sin(yaw) - dz * Math.cos(yaw),
      );
      this.run.hurtKick = {
        age: 0,
        side: Math.sin(angle),
        front: Math.cos(angle),
        strength: Math.min(1, 0.45 + amount / 40),
      };
    }
    this.run.player.health = Math.max(
      0,
      this.run.player.health -
        amount * this.run.difficulty.damage * felt(this.run),
    );
    this.run.player.lastHurt = this.run.time;
    this.run.player.invulnerable = this.run.time + 0.37;
    this.run.lastHurtEffect = 1;
    // The camera takes the blow too.
    if (this.run.dread)
      this.run.dread.loss = Math.max(
        this.run.dread.loss,
        Math.min(0.7, 0.22 + amount / 70),
      );
    this.sound.hurt();
    this.emit("damage", { angle, strength: Math.min(1, amount / 35), bile });
    if (this.run.player.health <= 0) {
      if (this.run.session) this.down();
      else this.commands.end(false);
    }
  }
  /** `notice`: what they are told, when it was not a claw. */
  down(
    notice = {
      title: "Vous êtes à terre",
      text: "Rampez, tirez : il vous reste un chargeur et 45 secondes.",
    },
  ) {
    const { run, input } = this,
      p = run.player;
    if (run.downed) return;
    this.commands.cancelTonic?.();
    this.legs.settle();
    run.downed = true;
    run.eliminated = false;
    this.release();
    run.meleePending = run.meleeSwing = run.throwPending = false;
    run.meleeTimer = run.throwTimer = 0;
    p.health = 0;
    wearOff(p);
    p.crouched = p.sprinting = false;
    p.haul = 0;
    p.invulnerable = 1e9;
    input.mouse.fire = input.mouse.aim = false;
    drawLast(run);
    this.commands.drawAgain(DAZED);
    this.view.combatEffects?.blood.stain(this.underfoot(), UP, 0.7);
    this.emit("toast", notice);
    this.commands.updateHUD();
  }
  /** Whatever was held is let go. */
  release() {
    const { input } = this;
    input.keys.clear();
    input.touchInteract = input.touchSprint = input.touchRun = false;
    input.touchMove = { x: 0, y: 0 };
  }
  /** Back on their feet, with everything they had. */
  rise() {
    const { run } = this;
    run.downed = run.eliminated = false;
    run.player.haul = 0;
    run.player.vy = 0;
    this.release();
    takeBack(run);
    this.commands.drawAgain(0.3);
  }
  /** `at`: beside a teammate; the arrival point otherwise. */
  respawn(at = null) {
    if (!this.run.downed) return;
    this.rise();
    this.run.player.health = this.run.player.maxHealth;
    this.run.player.invulnerable = this.run.time + 3;
    const { x, z } = at || this.run.world.spawn;
    this.legs.stand(x, z);
    this.emit("toast", {
      title: "Vous revenez dans la nuit",
      text: "Trois secondes d’invulnérabilité. Rejoignez vos coéquipiers.",
    });
    this.commands.updateHUD();
  }
  revive() {
    if (!this.run.downed || this.run.eliminated) return;
    this.rise();
    this.run.player.health = Math.ceil(this.run.player.maxHealth * 0.5);
    this.run.player.lastHurt = this.run.time;
    this.run.player.invulnerable = this.run.time + 3;
    this.commands.updateHUD();
  }
  eliminate() {
    const { run } = this;
    if (!run.downed) return;
    run.eliminated = true;
    run.pendingDraw = 0;
    this.release();
    this.view.viewModel?.stop();
    this.view.viewModel?.holster(0.5);
    this.emit("toast", {
      title: "Vous êtes éliminé",
      text: run.world?.definition?.mission
        ? "Vous reviendrez au prochain objectif."
        : "Vous reviendrez à la prochaine vague.",
    });
    this.commands.updateHUD();
  }
  toggleCrouch() {
    if (
      this.run.state !== "playing" ||
      !standing(this.run) ||
      !this.run.player.grounded
    )
      return;
    this.run.player.crouched = !this.run.player.crouched;
    this.input.touchRun = false;
    this.commands.updateHUD();
  }
  toggleRun() {
    if (this.run.state !== "playing" || !standing(this.run)) return;
    this.input.touchRun = !this.input.touchRun;
    if (this.input.touchRun) this.run.player.crouched = false;
    this.commands.updateHUD();
  }
  /** Over what stands ahead when a hand can lean on it, else straight up. */
  jump() {
    if (this.run.state !== "playing" || !standing(this.run)) return;
    const { heading, length } = this.course();
    this.legs.jump(heading, length > 0.1 ? this.speed : 0);
  }
  /** Where the body goes, or would go: the way it moves, else the way it looks. */
  course() {
    const { x, z, length } = this.steering(),
      { yaw } = this.input;
    return {
      length,
      heading:
        length > 0.1
          ? { x: x / Math.hypot(x, z), z: z / Math.hypot(x, z) }
          : { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    };
  }
  /** What the jump key would do here: the HUD says it. */
  scout() {
    const { run } = this;
    if (run.time < this.scoutAt && run.time > this.scoutAt - 1) return;
    this.scoutAt = run.time + 0.12;
    const { heading, length } = this.course();
    const seen =
      run.player.grounded && !run.aiming
        ? this.legs.ahead(heading, length > 0.1 ? this.speed : 0)
        : null;
    // Whoever has done it a few times needs no telling, except for a hole.
    this.obstacle =
      seen === "over" && this.legs.vaults >= LESSONS ? null : seen;
  }
  /** The ground below the body. */
  underfoot() {
    const { x, z } = this.run.player.position;
    return new T.Vector3(x, this.legs.ground.height(x, z), z);
  }
  /** What the keys, the stick or the thumb ask for, on the ground. */
  steering() {
    const { keys, gamepad, touchMove, yaw } = this.input;
    const held = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);
    const mx =
        held("KeyD", "ArrowRight") -
        held("KeyA", "ArrowLeft") +
        (touchMove?.x || 0) +
        (gamepad?.x ?? 0),
      mz =
        held("KeyW", "ArrowUp") -
        held("KeyS", "ArrowDown") +
        (touchMove?.y || 0) +
        (gamepad?.y ?? 0);
    const length = Math.hypot(mx, mz),
      right = mx / Math.max(1, length),
      ahead = mz / Math.max(1, length);
    return {
      mx,
      length,
      x: Math.cos(yaw) * right - Math.sin(yaw) * ahead,
      z: -Math.sin(yaw) * right - Math.cos(yaw) * ahead,
    };
  }
  touchAimFriction() {
    if (!this.run.settings.touchAimAssist || !this.run.touch) return 1;
    const forward = this.view.camera.getWorldDirection(new T.Vector3());
    for (const enemy of this.run.enemies) {
      if (enemy.dead || enemy.model.position.y < -0.1) continue;
      // The chest, wherever it is: standing, hunched or crawling.
      const chest = enemy.model.userData.torso;
      const toward = (
        chest
          ? chest.getWorldPosition(new T.Vector3())
          : enemy.model.position.clone().add(new T.Vector3(0, 1.35, 0))
      ).sub(this.view.camera.position);
      const distance = toward.length();
      if (distance < 2 || distance > 25) continue;
      toward.normalize();
      if (
        forward.dot(toward) > 0.993 &&
        this.commands.obstacleDistance(
          this.view.camera.position,
          toward,
          distance,
        ) >=
          distance - 0.25
      )
        return 0.68;
    }
    return 1;
  }
  /** The horde is solid: a survivor cannot walk through standing bodies. */
  blockByHorde(p) {
    if (this.run.downed || p.vault) return;
    for (const e of this.run.enemies) {
      if (e.dead || e.prone || e.model.position.y < -0.3) continue;
      const reach = (e.crawler ? 0.24 : ENEMIES[e.type].radius || 0.36) + 0.34;
      const dx = p.position.x - e.model.position.x,
        dz = p.position.z - e.model.position.z,
        d2 = dx * dx + dz * dz;
      if (d2 >= reach * reach || d2 < 1e-8) continue;
      const d = Math.sqrt(d2),
        push = reach - d;
      this.legs.shove((dx / d) * push, (dz / d) * push);
    }
  }
  footfall(heavy, p) {
    const { x, z } = p.position;
    this.sound.step(
      heavy,
      p.crouched,
      this.run.world.site?.underfoot(x, z) ?? "hard",
    );
  }
  /** One pull of the elbows: cloth and gravel, and what the wound leaves. */
  haul(p) {
    p.side = -(p.side || 1);
    this.sound.place?.play("drag", {
      gain: 0.42,
      rate: 0.92 + Math.random() * 0.2,
      echo: 0.05,
    });
    this.view.combatEffects?.blood.trail(this.underfoot(), this.input.yaw);
  }
  updatePlayer(dt) {
    const p = this.run.player;
    const definition = WEAPONS[this.run.weapons[this.run.slot].id];
    const gamepad = this.input.gamepad;
    // The knife lowers the sights; a button still held brings them back.
    const aiming =
      aimHeld(this.input) && !this.run.meleeTimer && !this.run.tonic;
    const firing = fireHeld(this.input);
    const crawl = crawling(this.run);
    const steering = this.steering(),
      length = armed(this.run) ? steering.length : 0,
      mx = steering.mx;
    const sprint =
      !crawl &&
      !!(
        this.input.keys.has("Space") ||
        this.input.touchSprint ||
        this.input.touchRun ||
        gamepad?.sprint
      ) &&
      length > 0.1 &&
      !p.exhausted &&
      p.stamina > 0 &&
      !p.crouched &&
      !aiming &&
      !firing &&
      !this.run.reloadTime &&
      !this.run.meleeTimer;
    p.sprinting = sprint;
    const speed =
      (this.run.mapGameplay?.movementScale?.() ?? 1) *
      (crawl
        ? CRAWL * (0.12 + 0.88 * (p.haul || 0))
        : p.crouched
          ? 1.8
          : sprint
            ? 7.15
            : 3.65) *
      (aiming ? 0.62 : 1);
    p.crouchAmount = T.MathUtils.damp(
      p.crouchAmount,
      p.crouched ? 1 : 0,
      13,
      dt,
    );
    this.speed = length > 0.05 ? speed : 0;
    const flying = !p.grounded,
      vaulting = !!p.vault;
    const footing = this.legs.update(
      dt,
      steering.x * this.speed,
      steering.z * this.speed,
      { sprinting: sprint, crawling: this.run.downed },
    );
    // What was falling a moment ago has just come down.
    if (flying && p.grounded) this.footfall(!vaulting || p.landed > 2, p);
    const moving = length > 0.05 && footing === "walk";
    const [cadence, weight] =
      GAITS[crawl ? "crawl" : p.crouched ? "crouch" : sprint ? "run" : "walk"];
    if (moving) {
      const steps = Math.floor(p.stride);
      p.stride += dt * cadence * Math.min(1, length);
      if (Math.floor(p.stride) !== steps)
        crawl ? this.haul(p) : this.footfall(sprint, p);
    }
    // An elbow goes forward, the body follows, and rests before the next one.
    p.haul = T.MathUtils.damp(
      p.haul || 0,
      crawl && moving ? Math.sin(Math.PI * (p.stride % 1)) ** 2 : 0,
      16,
      dt,
    );
    p.gait = T.MathUtils.damp(p.gait, moving ? weight : 0, 8, dt);
    this.blockByHorde(p);
    p.stamina = clamp(
      p.stamina + (sprint ? -(p.perks.includes("speed") ? 14 : 21) : 23) * dt,
      0,
      100,
    );
    if (p.stamina === 0) p.exhausted = true;
    else if (p.stamina >= 25) p.exhausted = false;
    if (standing(this.run)) this.scout();
    else this.obstacle = null;
    if (
      !this.run.downed &&
      this.run.state === "playing" &&
      !this.run.world?.definition?.mission &&
      this.run.time - p.lastHurt > 5 &&
      p.health < p.maxHealth
    )
      p.health = Math.min(p.maxHealth, p.health + dt * 9);
    if (standing(this.run)) mend(this.run, dt);
    this.run.recoil = Math.max(0, this.run.recoil - dt * 0.65);
    this.recoverRecoil(dt, definition, length, sprint);
    this.run.lastHurtEffect = Math.max(0, this.run.lastHurtEffect - dt * 1.1);
    // The chest rises over the standing leg and drops onto the next one.
    const beat = p.stride % 1;
    const bob =
      p.gait *
        (0.03 * (Math.sin(Math.PI * beat) ** 2 - 0.5) -
          0.011 * Math.exp(-beat * 9)) +
      Math.sin(this.run.time * 1.5) * 0.007 * Math.max(0, 1 - p.gait);
    this.view.camera.position.copy(p.position);
    this.view.camera.position.y +=
      (this.run.settings.shake ? bob : 0) - p.crouchAmount * 0.65;
    p.downAmount = T.MathUtils.damp(
      p.downAmount || 0,
      this.run.downed ? 1 : 0,
      7,
      dt,
    );
    this.view.camera.position.y -= p.downAmount * (1.17 - p.haul * 0.07);
    // Stairs, heaps and landings reach the eyes softened by the knees; over an
    // obstacle the body folds, and the head hardly rises.
    this.view.camera.position.y -= p.lag + p.fold * FOLD;
    // A blow snaps the head away from the attacker, then springs back.
    let kickPitch = 0,
      kickYaw = 0,
      kickRoll = 0;
    const kick = this.run.hurtKick;
    if (kick && this.run.settings.shake) {
      kick.age += dt;
      const t = kick.age;
      const envelope =
        t < 0.05
          ? t / 0.05
          : Math.exp(-(t - 0.05) * 9) * Math.cos((t - 0.05) * 18);
      const k = envelope * kick.strength;
      kickPitch = k * 0.09 * Math.max(0.3, kick.front);
      kickYaw = -k * 0.05 * kick.side;
      kickRoll = -k * 0.11 * kick.side;
      if (t > 0.8) this.run.hurtKick = null;
    }
    if (this.run.settings.shake) {
      // On the elbows the shoulders roll from one side to the other.
      const sway = p.haul * (p.side || 1);
      kickRoll += sway * 0.075 + p.downAmount * 0.045;
      kickYaw += sway * 0.03;
      kickPitch -= p.haul * 0.035;
      const { vault, brink } = p;
      if (vault) {
        const t = Math.min(1, vault.time / vault.duration);
        // A hand that leans takes the eyes with it: see lean.js.
        if (!vault.palm)
          kickPitch -= 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.7));
        kickRoll += vault.side * 0.12 * Math.sin(Math.PI * t) ** 1.5;
        kickYaw += vault.side * 0.04 * Math.sin(Math.PI * t);
      }
      // Tottering over the hole: the chest goes forward, the arms beat back.
      const lost = (brink || 0) / BRINK;
      if (lost > 0) {
        kickPitch -= 0.2 * lost * lost;
        kickRoll += Math.sin(this.run.time * 13) * 0.05 * lost;
      }
    }
    // An arm at work carries the chest, and the camera on it.
    const lean = this.run.settings.shake && this.view.viewModel?.lean;
    if (lean) {
      kickPitch += lean.x;
      kickYaw += lean.y;
      kickRoll += lean.z;
    }
    // Recoil offsets are real aim (the player pulls against them); the
    // short shake on top is only seen.
    this.view.camera.rotation.set(
      // Recoil never tips the view past the vertical.
      T.MathUtils.clamp(this.input.pitch + (p.recoilPitch || 0), -1.5, 1.5) +
        kickPitch +
        (this.run.settings.shake
          ? this.run.recoil * 0.1 - this.run.knifeImpactTime * 0.12
          : 0),
      this.input.yaw + (p.recoilYaw || 0) + kickYaw,
      kickRoll,
      "YXZ",
    );
    const baseFov = this.run.touch
      ? Math.min(
          this.run.settings.fov,
          T.MathUtils.radToDeg(
            2 *
              Math.atan(
                (Math.tan(T.MathUtils.degToRad(this.run.settings.fov) / 2) *
                  (16 / 9)) /
                  this.view.camera.aspect,
              ),
          ),
        )
      : this.run.settings.fov;
    const rescuing = !!this.run.session?.rescue?.intent();
    // One aiming state for the lens, the scope, the HUD and the view model:
    // reloads, sprinting, the knife and working a bolt all lower the sights.
    const armory = !!this.view.gun?.userData.armory;
    const aim =
      aiming &&
      !rescuing &&
      !this.run.reloadTime &&
      !sprint &&
      !p.vault &&
      !(armory && this.view.viewModel.blocksAim);
    this.run.aiming = aim;
    // A scope only magnifies once it reaches the eye.
    const scoped =
      aim &&
      definition.scopeFov &&
      (!armory || this.view.viewModel.aimT > 0.82);
    const targetFov = aim
      ? (scoped && definition.scopeFov) || baseFov * (definition.adsZoom ?? 0.8)
      : baseFov + (sprint ? 9 : 0);
    this.run.scoped = !!scoped;
    this.scopeSway(dt, !!scoped);
    this.view.camera.fov = T.MathUtils.lerp(
      this.view.camera.fov,
      targetFov,
      dt * 10,
    );
    this.view.camera.updateProjectionMatrix();
    p.rescueAmount = T.MathUtils.damp(
      p.rescueAmount || 0,
      rescuing ? 1 : 0,
      9,
      dt,
    );
    if (armory || (this.run.tonic && this.view.viewModel?.arms)) {
      if (!armory) this.view.gun.visible = false;
      this.updateViewModel(dt, { aim, sprint, length, mx, definition });
    } else this.updateLegacyGun(dt, { aim, sprint, length, bob, definition });
    this.commands.updateKnife();
    if (
      gamepad?.firePressed ||
      (firing && definition.automatic) ||
      (this.input.mouse.fire && this.run.touch)
    )
      this.commands.shoot();
  }
  /**
   * Recoil recovers once the trigger rests; spread blooms with sustained
   * fire, movement and jumps, and settles when crouched and still.
   */
  recoverRecoil(dt, definition, length, sprint) {
    const p = this.run.player;
    const since = this.run.time - (p.lastShot ?? -10);
    if (since > Math.max(0.09, (definition.rate || 0.1) * 0.9)) {
      const k = 1 - Math.exp(-dt * (definition.kick?.recover ?? 6));
      p.recoilPitch = (p.recoilPitch || 0) * (1 - k);
      p.recoilYaw = (p.recoilYaw || 0) * (1 - k);
      if (Math.abs(p.recoilPitch) < 1e-5) p.recoilPitch = 0;
      if (Math.abs(p.recoilYaw) < 1e-5) p.recoilYaw = 0;
    }
    p.bloom = Math.max(0, (p.bloom || 0) - dt * (since > 0.12 ? 3.2 : 0.8));
    const moving = length > 0.1 && p.grounded;
    const target =
      (this.run.downed ? 0.35 : 0) +
      (moving ? (sprint ? 1.4 : 0.55) : 0) +
      (p.grounded ? 0 : 1.6) -
      (p.crouched && !moving ? 0.25 : 0);
    this.run.movePenalty = T.MathUtils.damp(
      this.run.movePenalty || 0,
      target,
      10,
      dt,
    );
    // Current hip-fire cone for the crosshair (radians).
    const hip = definition.hipSpread ?? definition.spread;
    const aimed = !!this.run.aiming;
    this.run.spreadNow =
      (aimed
        ? definition.spread * 0.3 * (1 + p.bloom * 0.3)
        : hip * (1 + p.bloom + this.run.movePenalty)) *
      (p.perks.includes("focus") ? 0.55 : 1);
  }
  /**
   * A magnified sight shows the shooter's breathing. Space or LS steadies it
   * while stamina lasts; running out forces a shaky exhale.
   */
  scopeSway(dt, scoped) {
    const p = this.run.player;
    p.breathOut = Math.max(0, (p.breathOut || 0) - dt);
    const holding =
      scoped &&
      (this.input.keys.has("Space") || this.input.gamepad?.steady) &&
      p.stamina > 4 &&
      p.breathOut === 0;
    if (holding) {
      p.stamina = Math.max(0, p.stamina - dt * 24);
      if (p.stamina <= 4) p.breathOut = 2.4;
    }
    this.run.holdingBreath = holding;
    const amplitude = !scoped
      ? 0
      : holding
        ? 0.00045
        : (p.breathOut > 0 ? 0.0085 : 0.0034) *
          (p.perks.includes("focus") ? 0.6 : 1) *
          (p.crouched ? 0.6 : 1) *
          // No breath key on a touch screen: a steadier hold instead.
          (this.run.touch ? 0.5 : 1);
    this.swayAmplitude = T.MathUtils.damp(
      this.swayAmplitude || 0,
      amplitude,
      4,
      dt,
    );
    const t = this.run.time,
      a = this.swayAmplitude;
    const pitch = Math.sin(t * 0.93) * a + Math.sin(t * 2.31 + 0.7) * a * 0.3;
    const yaw =
      Math.sin(t * 0.71 + 1.3) * a * 1.25 + Math.sin(t * 1.83) * a * 0.35;
    this.view.camera.rotation.x += pitch;
    this.view.camera.rotation.y += yaw;
    // The eye drifts in the eye box with the same rhythm.
    const drift = (this.run.scopeDrift ||= { x: 0, y: 0 });
    drift.x = yaw * 4;
    drift.y = -pitch * 4;
  }
  /** The hands of somebody whom something else moves. */
  holdWeapon(dt) {
    const still = {
      aim: false,
      sprint: false,
      length: 0,
      mx: 0,
      bob: 0,
      definition: WEAPONS[this.run.weapons[this.run.slot].id],
    };
    if (this.view.gun?.userData.armory) this.updateViewModel(dt, still);
    else this.updateLegacyGun(dt, still);
    this.commands.updateKnife();
  }
  /** The support hand on what the body goes over: see src/armory/lean.js. */
  get leaning() {
    const { vault } = this.run.player;
    if (!vault?.palm) return null;
    if (this.support?.vault !== vault)
      this.support = new Lean(vault, this.view, this.input.pitch);
    return this.support;
  }
  /** Out of sight: behind a scope, or no longer in any hand. */
  get unarmed() {
    const { burial, eliminated } = this.run;
    return !!eliminated || burial?.time > SCENE.impact;
  }
  /** Real-scale weapon and arms (src/armory). */
  updateViewModel(dt, { aim, sprint, length, mx, definition }) {
    const p = this.run.player;
    const vm = this.view.viewModel;
    const weapon = this.run.weapons[this.run.slot];
    // Bringing the sights up rustles the sleeves and rattles the sling.
    if (aim && !this.wasAiming) this.sound.weaponCue?.("aim", weapon?.id);
    this.wasAiming = aim;
    // Raising the sights or reloading ends an inspection.
    if (
      vm.busy === "inspect" &&
      (aim || this.run.reloadTime > 0 || this.run.meleeTimer > 0)
    )
      vm.stop();
    const yaw = this.input.yaw,
      pitch = this.input.pitch;
    const turn = yaw - (this.lastYaw ?? yaw);
    const lookX = Math.atan2(Math.sin(turn), Math.cos(turn));
    const lookY = pitch - (this.lastPitch ?? pitch);
    this.lastYaw = yaw;
    this.lastPitch = pitch;
    const moving = length > 0.05 && p.grounded;
    // On the elbows the weapon follows the pulls, not the steps.
    const speed =
      moving && !this.run.downed
        ? (p.crouched ? 0.5 : sprint ? 1.9 : 1) * Math.min(1, length)
        : 0;
    vm.update({
      dt,
      tonic: this.run.tonic,
      time: this.run.time,
      aim,
      sprint,
      crouch: p.crouched || !!this.run.downed,
      speed,
      strafe: moving ? Math.max(-1, Math.min(1, mx)) : 0,
      stepRate: 1 / (p.crouched ? 0.64 : sprint ? 0.27 : 0.47),
      grounded: p.grounded,
      landed: p.landed || 0,
      lookX,
      lookY,
      tilt: pitch,
      // What is left in the magazine, for the gauge of the eclipse.
      charge: weapon ? weapon.ammo / magazine(weapon) : 1,
      lowered: Math.max(
        p.rescueAmount || 0,
        (p.haul || 0) * 0.62,
        // Over an obstacle, unless one hand leans and the other holds it up.
        p.vault?.palm ? 0 : Math.min(1, (p.fold || 0) * 1.25),
      ),
      // A scope replaces the weapon once it is at the eye.
      hidden: this.unarmed || this.run.scoped,
      // The knife: normalized progress of the melee swing.
      melee: this.run.meleeTimer > 0 ? 1 - this.run.meleeTimer / 0.78 : null,
      // A grenade: seconds since the key.
      thrown:
        this.run.throwTimer > 0 ? THROW.duration - this.run.throwTimer : null,
      lean: this.leaning,
      shake: this.run.settings.shake,
    });
    p.landed = 0;
    this.view.viewEffects?.update(
      dt,
      vm.socket("muzzle", this.muzzle || (this.muzzle = new T.Vector3())),
    );
  }
  /** Procedural stand-in while a weapon model loads. */
  updateLegacyGun(dt, { aim, sprint, length, bob, definition }) {
    const p = this.run.player;
    this.view.gun.visible =
      !this.unarmed && !this.run.meleeTimer && !(aim && definition.scopeFov);
    const reloadProgress =
      this.run.reloadTime > 0
        ? Math.sin(
            (1 - this.run.reloadTime / this.run.reloadDuration) * Math.PI,
          )
        : 0;
    this.view.gun.position.x =
      T.MathUtils.lerp(
        this.view.gun.position.x,
        aim ? 0 : sprint ? 0.12 : this.run.touch ? 0.18 : 0.24,
        dt * 14,
      ) + (length > 0.05 ? Math.cos(this.run.time * 6) * 0.0007 : 0);
    this.view.gun.position.y =
      T.MathUtils.lerp(
        this.view.gun.position.y,
        aim
          ? -definition.adsHeight * (this.run.touch ? 0.68 : 0.78)
          : sprint
            ? -0.31
            : -0.18,
        dt * 14,
      ) -
      reloadProgress * 0.012;
    this.view.gun.position.z =
      (this.run.touch ? -0.63 : -0.62) +
      this.run.recoil * 0.7 +
      reloadProgress * 0.2;
    this.view.gun.rotation.set(
      -reloadProgress * 0.55 + sprint * 0.36,
      reloadProgress * -0.35 + sprint * -0.28 + (aim ? 0 : 0.055),
      -reloadProgress * 0.52 + sprint * 0.27 + (aim ? 0 : -0.045),
    );
    this.view.gun.position.y += bob * 0.12;
    this.view.gun.position.y -= p.rescueAmount * 0.24;
    this.view.gun.rotation.x += p.rescueAmount * 0.55;
    animateWeapon(
      this.view.gun,
      dt,
      this.run.reloadTime > 0
        ? 1 - this.run.reloadTime / this.run.reloadDuration
        : 0,
      this.run.recoil,
      sprint,
      this.run.time,
      aim,
    );
  }
}
