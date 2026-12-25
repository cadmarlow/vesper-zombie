import { BurialSystem } from "./game/burial.js";
import { TonicSystem } from "./game/tonics.js";
import { RunLifecycle } from "./game/lifecycle.js";
import { FrameClock, secondsSince, stepsFor } from "./game/frame-clock.js";
import { resolutionForFrameTime } from "./game/adaptive-quality.js";
import { mapDefinition } from "./maps/catalog.js";
import { observeGame } from "./game/diagnostics.js";

import * as T from "three";
import { setSurfaceQuality } from "./surfaces.js";

import { Sound } from "./audio.js";
import {
  WEAPONS,
  ENEMIES,
  DIFFICULTIES,
  saveRecord,
  readSave,
} from "./config.js";
import { clamp, reloadWeapon } from "./logic.js";
import { Presentation } from "./game/presentation.js";
import { DesktopControls, aimHeld, createInputPort } from "./game/input.js";
import { GamepadControls } from "./game/gamepad.js";
import { CombatSystem } from "./game/combat.js";
import { PlayerSystem } from "./game/player.js";
import { EnemySystem } from "./game/enemies.js";
import { InteractionSystem } from "./game/interactions.js";
import { EffectsSystem } from "./game/effects.js";
import { SurvivalMode } from "./game/survival.js";
import { running, standing } from "./game/condition.js";
import { numbness } from "./game/serum.js";
import { REMEDY } from "./content/services.js";
import { HiddenClock } from "./game/hidden-clock.js";
const MELEE_DURATION = 0.78,
  MELEE_CONTACT = 0.3;
/** Images a second behind the menu of a game that goes on without its player. */
const BACKDROP = 30;
/** Application facade: run lifecycle and frame order. Rules live in game/*.js. */
export class Game {
  constructor(canvas, settings, emit, sound = null) {
    this.loop = this.loop.bind(this);
    this.frameClock = new FrameClock();
    this.hiddenClock = new HiddenClock(() => this.beat());
    this.run = { settings };
    this.input = {};
    this.emit = emit;
    this.sound = sound || new Sound();
    this.sound.setVolume(settings.volume);
    this.sound.setMusicVolume(settings.musicVolume ?? 0.75);
    this.sound.setMusicTrack(settings.musicTrack);

    this.run.state = "menu";
    this.input.keys = new Set();
    this.input.mouse = { fire: false, aim: false };
    this.run.enemies = [];
    this.run.effects = [];
    this.run.projectiles = [];
    this.run.pickups = [];
    this.run.time = 0;
    this.run.last = performance.now();
    this.input.yaw = 0;
    this.input.pitch = 0;
    this.run.hudTimer = 0;
    this.run.navTimer = 0;

    this.view = new Presentation(canvas, this.run);
    const context = {
      run: this.run,
      view: this.view,
      input: this.input,
      sound: this.sound,
      emit: (...args) => this.emit(...args),
    };
    this.tonics = new TonicSystem(context, {
      updateHUD: () => this.updateHUD(),
      setGun: () => this.setGun(),
    });
    this.lifecycle = new RunLifecycle(context, {
      spawnEnemy: (...args) => this.spawnEnemy(...args),
      cancelTonic: () => this.tonics.cancel(),
      cancelBurial: () => this.burial.cancel(),
      resize: (...args) => this.resize(...args),
      updateNavigation: (...args) => this.updateNavigation(...args),
      setGun: (...args) => this.setGun(...args),
      sessionLost: (...args) => this.sessionLost(...args),
      applyDetail: (...args) => this.applyDetail(...args),
      damageEnemy: (...args) => this.damageEnemy(...args),
      hurt: (...args) => this.hurt(...args),
      creditKill: (...args) => this.creditKill(...args),
      restReward: (...args) => this.restReward(...args),
      collect: (...args) => this.collect(...args),
      release: (...args) => this.effects.release(...args),
      receiveWeapon: (...args) => this.receiveWeapon(...args),
      updateHUD: (...args) => this.updateHUD(...args),
      wake: () => this.wake(),
      tellPause: () => this.tellPause(),
      respawn: (...args) => this.respawn(...args),
      revive: (...args) => this.player.revive(...args),
      eliminate: (...args) => this.player.eliminate(...args),
      obstacleDistance: (...args) => this.obstacleDistance(...args),
      explosionEffects: (...args) => this.explosionEffects(...args),
      end: (...args) => this.end(...args),
      throwGrenade: (...args) => this.throwGrenade(...args),
      applySharedInteraction: (...args) => this.applySharedInteraction(...args),
      lock: () => {
        if (!this.input.gamepad.active) this.lock();
      },
    });
    this.combat = new CombatSystem(context, {
      updateHUD: (...args) => this.updateHUD(...args),
      drop: (...args) => this.drop(...args),
      announce: (...args) => this.announce(...args),
      hurt: (...args) => this.hurt(...args),
    });
    this.player = new PlayerSystem(context, {
      cancelTonic: () => this.tonics.cancel(),
      end: (...args) => this.end(...args),
      updateHUD: (...args) => this.updateHUD(...args),
      obstacleDistance: (...args) => this.obstacleDistance(...args),
      updateKnife: (...args) => this.updateKnife(...args),
      shoot: (...args) => this.shoot(...args),
      drawAgain: (...args) => this.combat.drawAgain(...args),
      bury: (pit) => this.burial.begin(pit),
    });
    this.burial = new BurialSystem(context, {
      cancelTonic: () => this.tonics.cancel(),
      updateHUD: () => this.updateHUD(),
      end: (...args) => this.end(...args),
      down: (...args) => this.down(...args),
      stand: (x, z) => this.player.legs.stand(x, z),
      holdWeapon: (dt) => this.player.holdWeapon(dt),
    });
    this.enemies = new EnemySystem(context, {
      obstacleDistance: (...args) => this.obstacleDistance(...args),
      hurt: (...args) => this.hurt(...args),
    });
    this.interactions = new InteractionSystem(context, {
      useTonic: (...args) => this.tonics.start(...args),
      updateHUD: (...args) => this.updateHUD(...args),
      updateNavigation: (...args) => this.updateNavigation(...args),
      setGun: (...args) => this.setGun(...args),
      announce: (...args) => this.announce(...args),
    });
    this.effects = new EffectsSystem(context, {
      hurt: (...args) => this.hurt(...args),
      explode: (...args) => this.explode(...args),
      obstacleDistance: (...args) => this.obstacleDistance(...args),
    });
    this.survival = new SurvivalMode(context, {
      respawn: (...args) => this.respawn(...args),
      announce: (...args) => this.announce(...args),
      spawnEnemy: (...args) => this.spawnEnemy(...args),
      end: (...args) => this.end(...args),
    });
    const commands = {
      requestFrame: () => this.requestFrame(),
      resize: (...args) => this.resize(...args),
      reload: (...args) => this.reload(...args),
      interact: (...args) => this.interact(...args),
      grenade: (...args) => this.grenade(...args),
      melee: (...args) => this.melee(...args),
      toggleCrouch: (...args) => this.toggleCrouch(...args),
      switchWeapon: (...args) => this.switchWeapon(...args),
      inspectWeapon: (...args) => this.inspectWeapon(...args),
      pause: (...args) => this.pause(...args),
      jump: (...args) => this.jump(...args),
      resume: () => this.resume(true),
      lock: (...args) => this.lock(...args),
      shoot: (...args) => this.shoot(...args),
      useOrReload: () => {
        if (this.run.session?.rescue?.nearby() || this.nearInteraction())
          this.interact();
        else this.reload();
      },
      nextWave: () => {
        if (this.run.phase === "rest" && !this.run.session?.peer)
          this.run.phaseTimer = Math.min(this.run.phaseTimer, 0.2);
      },
      toggleLight: () => this.run.bodyCamera?.toggle(),
      resumeWithGamepad: () => this.emit("gamepad-resume"),
    };
    this.controls = new DesktopControls(
      this.run,
      this.view,
      this.input,
      commands,
    );
    this.gamepadControls = new GamepadControls(this.run, this.input, commands);
    this.inputPort = createInputPort(this.run, this.input, {
      toggleLight: commands.toggleLight,
      shoot: (...args) => this.shoot(...args),
      reload: (...args) => this.reload(...args),
      interact: (...args) => this.interact(...args),
      grenade: (...args) => this.grenade(...args),
      melee: (...args) => this.melee(...args),
      switchWeapon: (...args) => this.switchWeapon(...args),
      jump: (...args) => this.jump(...args),
      toggleCrouch: (...args) => this.toggleCrouch(...args),
      touchAimFriction: (...args) => this.touchAimFriction(...args),
    });
    this.resize();
  }
  get state() {
    return this.run.state;
  }
  get touch() {
    return this.run.touch;
  }
  /** `bile`: what a spitter throws, instead of blood. */
  splashLens(strength, bile = false) {
    this.view.lensSplash = {
      time: this.run.time,
      strength,
      seed: Math.random() * 31,
      bile,
    };
  }
  get renderBackend() {
    return this.view.gpu ? "webgpu" : "webgl";
  }
  get map() {
    return this.run.map;
  }
  resize() {
    this.view.resize();
    this.requestFrame();
  }
  applySettings(settings) {
    this.run.settings = settings;
    this.view.mobileResolutionScale = 1;
    this.view.desktopResolutionScale = 1;
    this.view.adaptiveOcclusionOff = false;
    this.view.mobileFrameMs = 16.7;
    this.view.resolutionTimer = this.view.resolutionRecovery = 0;
    this.view.renderer.shadowMap.needsUpdate = true;
    this.sound.setVolume(settings.volume);
    this.sound.setMusicVolume(settings.musicVolume ?? 0.75);
    this.sound.setMusicTrack(settings.musicTrack);
    this.view.camera.fov = settings.fov;
    this.view.camera.updateProjectionMatrix();
    this.resize();
    this.run.world?.setQuality(
      this.run.settings.quality,
      this.run.touch,
      this.view.surfaceQuality,
    );
    setSurfaceQuality(this.view.scene, this.view.surfaceQuality);
    setSurfaceQuality(this.view.viewScene, this.view.surfaceQuality);
  }
  async lock() {
    try {
      await this.view.canvas.requestPointerLock();
    } catch {
      this.emit("toast", {
        title: "Cliquez dans le jeu pour capturer la souris",
        text: "Échap permet de libérer le curseur.",
      });
    }
  }
  async start(
    map = "abbey",
    difficulty = "normal",
    touch = false,
    session = null,
  ) {
    if (this.loading) return this.loading;
    const version = (this.loadVersion = (this.loadVersion || 0) + 1);
    const checkpoint = () => {
      if (version !== this.loadVersion || this.destroyed)
        throw new DOMException("Run cancelled", "AbortError");
    };
    mapDefinition(map);
    if (!Object.hasOwn(DIFFICULTIES, difficulty))
      throw new Error("Unknown difficulty: " + difficulty);
    this.run.state = "loading";
    this.emit("state", "loading");
    this.view.retryGPU();
    this.loading = this.load(map, difficulty, touch, session, checkpoint).catch(
      (error) => {
        if (
          !this.view.gpu ||
          ["AbortError", "SessionError"].includes(error.name)
        )
          throw error;
        this.view.restoreWebGL(error);
        checkpoint();
        return this.load(map, difficulty, touch, session, checkpoint);
      },
    );
    try {
      await this.loading;
      this.frameClock.reset();
      this.requestFrame();
    } catch (error) {
      // A failed load must never strand the game in "loading": the menu can
      // otherwise no longer relaunch a session.
      this.cleanup();
      this.run.state = "menu";
      this.emit("state", "menu");
      throw error;
    } finally {
      this.loading = null;
    }
  }
  load(...args) {
    return this.lifecycle.load(...args);
  }
  warmupDistantModels(...args) {
    return this.lifecycle.warmupDistantModels(...args);
  }
  cleanup(...args) {
    return this.lifecycle.cleanup(...args);
  }
  /** Opens this player's menu. A team only stops once everybody has theirs. */
  pause() {
    const { run, input } = this;
    if (run.state !== "playing") return;
    run.state = "paused";
    run.pausedAt = run.time;
    input.keys.clear();
    input.touchMove = { x: 0, y: 0 };
    input.touchSprint = input.touchRun = input.touchInteract = false;
    input.mouse.fire = input.mouse.aim = false;
    this.gamepadControls.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    run.session?.tellPause();
    this.emit("state", "paused");
    this.wake();
  }
  resume(captureMouse = !this.input.gamepad.active) {
    const { run } = this;
    if (run.state !== "paused") return;
    run.state = "playing";
    run.session?.tellPause();
    this.emit("state", "playing");
    this.sound.init();
    if (!run.touch && captureMouse) this.lock();
    this.wake();
  }
  /** Time has just stopped, or starts again: here, or for the whole team. */
  wake() {
    const on = running(this.run);
    this.sound.place?.setPaused(!on);
    if (on) {
      this.run.last = performance.now();
      this.frameClock.reset();
    }
    this.view.needsRender = true;
    this.tellPause();
    this.requestFrame();
  }
  /** What the menu says of the others: who still plays. */
  tellPause() {
    const { state, session } = this.run;
    if (state === "paused") this.emit("pause", session?.playing() ?? null);
  }
  menu() {
    this.loadVersion = (this.loadVersion || 0) + 1;
    this.run.state = "menu";
    if (document.pointerLockElement) document.exitPointerLock();
    this.input.keys.clear();
    this.input.mouse.fire = this.input.mouse.aim = false;
    this.gamepadControls.reset();
    this.cleanup();
    this.emit("state", "menu");
    this.requestFrame();
  }
  announce(a) {
    this.emit("announce", a);
    if (this.run.session?.host)
      this.run.session.broadcast({ k: "announce", a });
  }
  sessionLost() {
    if (this.run.state === "menu") return;
    this.menu();
    this.emit("session-lost");
  }
  update(dt) {
    this.run.time += dt;
    this.run.shotTimer = Math.max(0, this.run.shotTimer - dt);
    this.run.meleeTimer = Math.max(0, this.run.meleeTimer - dt);
    this.run.knifeImpactTime = Math.max(0, this.run.knifeImpactTime - dt);
    this.run.flashTimer = (this.run.flashTimer || 0) - dt;
    if (this.run.flashTimer <= 0) {
      this.view.flash.intensity = 0;
      this.view.gun.userData.flash.visible = false;
    }
    this.combat.updateDraw(dt);
    // The hand that loads may be throwing: the loading waits for it.
    const loads = !this.combat.updateThrow(dt);
    if (loads && this.run.shellReload) this.combat.updateShellReload(dt);
    else if (loads && this.run.reloadTime > 0) {
      this.run.reloadTime = Math.max(0, this.run.reloadTime - dt);
      if (this.run.reloadTime === 0)
        reloadWeapon(this.run.weapons[this.run.slot]);
    }
    this.tonics.update(dt);
    if (this.run.burial) this.burial.update(dt);
    else {
      this.burial.clear(dt);
      this.updatePlayer(dt);
    }
    this.run.mapGameplay?.update(dt);
    if (!running(this.run)) return;
    this.run.bodyCamera.update(dt);
    if (this.run.meleeSwing && this.run.meleeTimer <= MELEE_DURATION - 0.23) {
      this.run.meleeSwing = false;
      this.sound.knifeSwing();
    }
    if (
      this.run.meleePending &&
      this.run.meleeTimer <= MELEE_DURATION - MELEE_CONTACT
    ) {
      this.run.meleePending = false;
      this.meleeContact();
    }
    this.run.navTimer -= dt;
    if (this.run.navTimer <= 0) {
      this.updateNavigation();
      this.run.navTimer = 0.5;
    }
    this.updateEnemies(dt);
    this.updateEffects(dt);
    if (!running(this.run)) return;
    this.run.session?.update(dt);
    if (!this.run.session?.peer) {
      if (!this.run.world.definition.mission) this.survival.update(dt);
      if (!running(this.run)) return;
      this.interactions.update(dt);
    }
    this.effects.showDrops(dt);
    this.updateAmbience(dt);
  }
  updateAmbience(dt) {
    this.run.dread.update(dt);
    this.run.growlTimer -= dt;
    // Recorded horde voices replace the synthetic growl once they are loaded.
    if (this.sound.horde?.ready) {
      this.sound.horde.update(this.run.enemies, dt);
      this.run.growlTimer = Math.max(this.run.growlTimer, 1);
    } else if (this.run.growlTimer <= 0 && this.run.enemies.length) {
      const e =
          this.run.enemies[Math.floor(Math.random() * this.run.enemies.length)],
        d = e.model.position.distanceTo(this.run.player.position);
      this.sound.growl(
        d,
        clamp((e.model.position.x - this.run.player.position.x) / 15, -1, 1),
        e.type,
      );
      this.run.growlTimer = 1.3 + Math.random() * 2;
    }
    this.run.world.calling = this.run.extraction
      ? this.run.extractionTimer
      : null;
    this.run.world.update(dt, this.run.time);
    this.run.hudTimer -= dt;
    if (this.run.hudTimer <= 0) {
      this.updateHUD();
      this.interactions.foresee();
      this.run.hudTimer = 0.075;
    }
  }
  updateHUD() {
    if (!this.run.player) return;
    const near = this.nearInteraction();
    this.emit("hud", {
      map: this.run.map,
      sector: this.run.world.sectorAt?.(this.run.player.position),
      mapStatus: this.run.mapGameplay?.hud() || null,
      health: this.run.player.health,
      maxHealth: this.run.player.maxHealth,
      stamina: this.run.player.stamina,
      crouched: this.run.player.crouched,
      sprinting: this.run.player.sprinting,
      exhausted: this.run.player.exhausted,
      points: this.run.player.points,
      kills: this.run.player.kills,
      wave: this.run.wave,
      remaining:
        this.run.remaining + this.run.enemies.filter((e) => !e.dead).length,
      phase: this.run.phase,
      timer: Math.ceil(this.run.phaseTimer),
      weapon: { ...this.run.weapons?.[this.run.slot] },
      definition: WEAPONS[this.run.weapons[this.run.slot].id],
      grenades: this.run.player.grenades,
      reload:
        this.run.reloadTime > 0
          ? 1 - this.run.reloadTime / this.run.reloadDuration
          : null,
      // Nothing to offer to hands that are full.
      interaction:
        standing(this.run) && !this.run.tonic
          ? this.run.session?.rescue.prompt() || this.interactionText(near)
          : null,
      priced: near?.kind === REMEDY,
      obstacle: standing(this.run) ? this.player.obstacle : null,
      buried: !!this.run.burial,
      reliquary: this.interactions.reliquaryHUD(),
      perks: [...this.run.player.perks],
      downed: this.run.downed,
      rescue: this.run.session?.rescue.hud(),
      team: this.run.session?.teamStatus() || null,
      peer: !!this.run.session?.peer,
      boss: this.run.enemies
        .filter((e) => !e.dead && ENEMIES[e.type].boss)
        .map((e) => ({
          name: ENEMIES[e.type].name,
          health: Math.max(0, e.health),
          max: e.maxHealth,
        })),
      power: this.run.world.power,
      door: this.run.world.doors.some((d) => d.open),
      extraction: this.run.extraction
        ? Math.ceil(this.run.extractionTimer)
        : null,
      double: Math.max(0, Math.ceil(this.run.powerups.double - this.run.time)),
      insta: Math.max(0, Math.ceil(this.run.powerups.insta - this.run.time)),
      numb: numbness(this.run),
      mending: this.run.player.mending > 0,
      time: this.run.time,
      slots: this.run.weapons.map((w) => ({ ...w })),
      slot: this.run.slot,
      touch: this.run.touch,
      gamepad: this.input.gamepad.active,
      aim: this.run.aiming ?? aimHeld(this.input),
      scoped: !!this.run.scoped,
      breath: this.run.holdingBreath
        ? "hold"
        : this.run.player.breathOut > 0
          ? "out"
          : "ready",
      spread: this.run.spreadNow ?? null,
      fov: this.view.camera.fov,
      settings: {
        reticle: this.run.settings.reticle,
        layout: this.run.settings.layout,
      },
    });
  }
  /** `cause`: what took the player, when it was not a claw. */
  end(victory, { remote = false, cause = null } = {}) {
    if (this.run.saved) return;
    this.tonics.cancel();
    this.run.saved = true;
    if (this.run.session?.host && !remote)
      this.run.session.broadcast({
        k: "end",
        victory: !!victory,
        wave: this.run.wave,
      });
    this.run.state = "gameover";
    this.sound.place?.setPaused(true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.input.mouse.fire = this.input.mouse.aim = false;
    this.gamepadControls.reset();
    if (!victory || !this.run.world.definition.mission) this.sound.death();
    const record = {
      map: this.run.map,
      difficulty: this.run.difficultyId,
      wave: this.run.wave,
      kills: this.run.player.kills,
      headshots: this.run.player.headshots,
      accuracy: this.run.player.shots
        ? Math.round((this.run.player.hits / this.run.player.shots) * 100)
        : 0,
      time: Math.floor(this.run.time),
      points: this.run.player.points,
      victory,
      ...(cause && { cause }),
      date: new Date().toISOString(),
    };
    const previous = readSave().records?.[this.run.map];
    record.newBest =
      !previous ||
      record.wave > previous.wave ||
      (record.wave === previous.wave && record.kills > previous.kills);
    saveRecord(record);
    this.emit("end", record);
    this.emit("state", "gameover");
    this.view.needsRender = true;
    this.requestFrame();
  }
  requestFrame() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.idleFrame);
    if (this.destroyed) return;
    const visible = !document.hidden;
    const active = running(this.run);
    this.hiddenClock.run(!visible && active && !!this.run.session?.host);
    const dirty =
      this.run.world && this.run.state !== "loading" && this.view.needsRender;
    if (visible && (active || dirty))
      this.frame = requestAnimationFrame(this.loop);
    else {
      // A light idle tick updates music volume while the frozen image
      // requires no new GPU submissions.
      const controllerPause =
        this.run.state === "paused" && this.input.gamepad.active;
      this.idleFrame = setTimeout(
        () => this.loop(performance.now()),
        visible ? (controllerPause ? 33 : 100) : 1000,
      );
    }
  }
  /** Behind another page, whoever simulates goes on for the others. */
  beat() {
    if (!document.hidden || !running(this.run)) return;
    const now = performance.now(),
      { count, step } = stepsFor(secondsSince(this.run.last, now));
    this.run.last = now;
    for (let i = 0; i < count && running(this.run); i++) this.update(step);
  }
  loop(now) {
    if (this.destroyed) return;
    this.requestFrame();
    if (document.hidden) return;
    const { frameRate } = this.run.settings;
    // Respect both 30 and 60 FPS on 60/90/120/144+ Hz screens. Simulation
    // integrates the elapsed time of accepted frames, independently of Hz.
    if (
      running(this.run) &&
      !this.frameClock.accept(
        now,
        this.run.state === "playing" ? frameRate : BACKDROP,
      )
    )
      return;
    const elapsed = secondsSince(this.run.last, now);
    const { time: delta, count: steps, step } = stepsFor(elapsed);
    this.run.last = now;
    const state = this.run.state;
    this.gamepadControls.update(delta);
    if (state !== this.run.state) return;
    this.sound.music({
      state: this.run.state,
      hidden: document.hidden,
      inRun: this.run.settings.musicInRun,
    });
    if (running(this.run)) {
      this.view.fps = T.MathUtils.lerp(
        this.view.fps,
        1 / Math.max(elapsed, 0.001),
        0.035,
      );
      for (let i = 0; i < steps && running(this.run); i++) {
        this.update(step);
        // The trigger was pulled once, however long this image took.
        this.input.gamepad.firePressed = false;
      }
      this.view.contactShadows?.update(this.run.enemies);
      this.view.hordeGibs?.update(delta);
      if (
        (this.run.touch
          ? this.run.settings.touchAdaptiveQuality
          : this.run.settings.adaptiveQuality !== false) &&
        this.run.state === "playing" &&
        this.run.time > 4 &&
        elapsed > 0 &&
        elapsed < 0.5
      ) {
        this.view.mobileFrameMs = T.MathUtils.lerp(
          this.view.mobileFrameMs,
          Math.min(elapsed * 1000, 100),
          0.025,
        );
        this.view.resolutionTimer += elapsed;
        this.view.resolutionRecovery += elapsed;
        if (this.view.resolutionTimer > 2.5) {
          this.view.resolutionTimer = 0;
          const current = this.run.touch
            ? this.view.mobileResolutionScale
            : this.view.desktopResolutionScale;
          const next = resolutionForFrameTime(
            current,
            this.view.mobileFrameMs,
            this.view.resolutionRecovery,
            this.run.settings.frameRate,
          );
          if (next !== current) {
            this.view.resolutionRecovery = 0;
            if (this.run.touch) this.view.mobileResolutionScale = next;
            else this.view.desktopResolutionScale = next;
            this.resize();
          }
          if (
            !this.run.touch &&
            next <= 0.66 &&
            this.view.mobileFrameMs >
              (1000 / this.run.settings.frameRate) * 1.56 &&
            !this.view.adaptiveOcclusionOff
          ) {
            this.view.adaptiveOcclusionOff = true;
            this.resize();
          }
        }
      }
    }
    // compileAsync yields to animation frames while the new world and its
    // shadow textures are still being prepared. Present only the ready scene.
    if (
      this.run.world &&
      this.run.state !== "loading" &&
      (running(this.run) || this.view.needsRender)
    ) {
      this.view.film.uniforms.time.value = now;
      this.updateScope(delta);
      this.view.film.uniforms.hurt.value = Math.max(
        this.run.lastHurtEffect || 0,
        this.run.player && this.run.player.health < 35 ? 0.25 : 0,
      );
      this.view.soilLens();
      this.view.renderer.autoClear = true;
      // Render the shadow map once, not again for the GTAO normal pass.
      // Phones update it at 30 Hz while simulation and presentation stay at 60.
      if (now >= (this.view.nextShadowFrame || 0) && running(this.run)) {
        this.view.renderer.shadowMap.needsUpdate = true;
        this.view.nextShadowFrame =
          now +
          (this.run.touch || this.run.settings.quality === "low"
            ? 1000 / 30
            : 0);
      }
      this.view.viewPass.enabled =
        this.run.state === "playing" || this.run.state === "paused";
      try {
        this.view.composer.render();
      } catch (error) {
        if (!this.view.gpu) throw error;
        this.view.restoreWebGL(error);
        this.view.composer.render();
      }
      this.view.needsRender = false;
    }
  }
  /** Scope overlay: snaps on at the eye, then the relief shadow opens. */
  updateScope(dt) {
    const f = this.view.film.uniforms;
    const scoped = this.run.state === "playing" && !!this.run.scoped;
    this.view.scopeOpen = scoped
      ? T.MathUtils.damp(this.view.scopeOpen || 0, 1, 9, dt)
      : 0;
    f.scope.value = scoped ? 1 : 0;
    f.scopeOpen.value = this.view.scopeOpen;
    const sway = this.view.viewModel?.sway.value;
    const drift = this.run.scopeDrift || { x: 0, y: 0 };
    f.scopeShift.value.set(
      T.MathUtils.clamp((sway ? -sway.y * 2.2 : 0) + drift.x, -0.09, 0.09),
      T.MathUtils.clamp((sway ? sway.x * 2.2 : 0) + drift.y, -0.09, 0.09),
    );
    f.scopeGlow.value = this.run.world?.power ? 0.7 : 1;
  }
  debug() {
    return observeGame(this);
  }
  inspect() {
    return {
      state: this.run.state,
      map: this.run.map,
      wave: this.run.wave,
      phase: this.run.phase,
      remaining: this.run.remaining,
      enemies: this.run.enemies.filter((e) => !e.dead).length,
      health: this.run.player?.health,
      points: this.run.player?.points,
      weapon: this.run.weapons[this.run.slot],
      position: this.run.player?.position.toArray(),
      power: this.run.world?.power,
      renderer: this.renderBackend,
      drawCalls: this.view.gpu
        ? this.view.renderer.info.render.drawCalls
        : this.view.renderer.info.render.calls,
      fps: Math.round(this.view.fps),
    };
  }
  setGun(...args) {
    return this.combat.setGun(...args);
  }
  switchWeapon(...args) {
    return this.combat.switchWeapon(...args);
  }
  reload(...args) {
    return this.combat.reload(...args);
  }
  obstacleDistance(...args) {
    return this.combat.obstacleDistance(...args);
  }
  shoot(...args) {
    return this.combat.shoot(...args);
  }
  damageEnemy(...args) {
    return this.combat.damageEnemy(...args);
  }
  creditKill(...args) {
    return this.combat.creditKill(...args);
  }
  melee(...args) {
    return this.combat.melee(...args);
  }
  inspectWeapon(...args) {
    return this.combat.inspectWeapon(...args);
  }
  meleeContact(...args) {
    return this.combat.meleeContact(...args);
  }
  grenade(...args) {
    return this.combat.grenade(...args);
  }
  throwGrenade(...args) {
    return this.combat.throwGrenade(...args);
  }
  explosionEffects(...args) {
    return this.combat.explosionEffects(...args);
  }
  explode(...args) {
    return this.combat.explode(...args);
  }
  updateKnife(...args) {
    return this.combat.updateKnife(...args);
  }
  hurt(...args) {
    return this.player.hurt(...args);
  }
  down(...args) {
    return this.player.down(...args);
  }
  respawn(...args) {
    return this.player.respawn(...args);
  }
  toggleCrouch(...args) {
    return this.player.toggleCrouch(...args);
  }
  toggleRun(...args) {
    return this.player.toggleRun(...args);
  }
  jump(...args) {
    return this.player.jump(...args);
  }
  touchAimFriction(...args) {
    return this.player.touchAimFriction(...args);
  }
  updatePlayer(...args) {
    return this.player.updatePlayer(...args);
  }
  updateNavigation(...args) {
    return this.enemies.updateNavigation(...args);
  }
  spawnEnemy(...args) {
    return this.enemies.spawnEnemy(...args);
  }
  applyDetail(...args) {
    return this.enemies.applyDetail(...args);
  }
  updateEnemies(...args) {
    return this.enemies.updateEnemies(...args);
  }
  applySharedInteraction(...args) {
    return this.interactions.applySharedInteraction(...args);
  }
  interact(...args) {
    return this.interactions.interact(...args);
  }
  requestExtraction(...args) {
    return this.interactions.requestExtraction(...args);
  }
  receiveWeapon(...args) {
    return this.interactions.receiveWeapon(...args);
  }
  interactionCost(...args) {
    return this.interactions.interactionCost(...args);
  }
  nearInteraction(...args) {
    return this.interactions.nearInteraction(...args);
  }
  interactionText(...args) {
    return this.interactions.interactionText(...args);
  }
  drop(...args) {
    return this.effects.drop(...args);
  }
  collect(...args) {
    return this.effects.collect(...args);
  }
  updateEffects(...args) {
    return this.effects.updateEffects(...args);
  }
  beginWave(...args) {
    return this.survival.beginWave(...args);
  }
  restReward(...args) {
    return this.survival.restReward(...args);
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.menu();
    this.hiddenClock.run(false);
    this.controls.dispose();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.idleFrame);
    this.view.dispose();
  }
}
