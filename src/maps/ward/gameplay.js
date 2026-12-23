import { WARD_DIFFICULTY } from "./definition.js";
import * as T from "three";
import { surfaceTexture } from "../../surfaces.js";
import { canStand, inside } from "../../logic.js";

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dir = new T.Vector3(),
  eye = new T.Vector3(),
  target = new T.Vector3();

// Every ambush starts on the floor, out of sight and on the player's connected
// side of the shutter. A missed spawn is deferred rather than forced on screen.
export function ambushPoint(
  run,
  view,
  obstacleDistance,
  random = Math.random,
  warningSide = 0,
) {
  const p = run.player.position,
    cam = view.camera;
  cam.getWorldDirection(dir);
  let best = -Infinity,
    at = null;
  for (const [x, z] of run.world.spawnPoints) {
    const pos = new T.Vector3(x, 0, z),
      d = distance(pos, p);
    if (d < 5.4 || d > 23 || !canStand(x, z, run.world.obstacles, 0.4))
      continue;
    if (
      !run.navigation
        .nearby(x, z, 1.3)
        .some(
          (i) =>
            run.navigation.distance[i] >= 0 &&
            run.navigation.clear(pos, run.navigation.point(i)),
        )
    )
      continue;
    if (
      run.enemies.some((e) => !e.dead && distance(e.model.position, pos) < 1.9)
    )
      continue;
    target.set(x, 1.62, z).sub(cam.position);
    const len = target.length();
    target.normalize();
    const dot = target.dot(dir);
    // Wide bodycam and peripheral vision: prefer a real intervening wall.
    const hidden = obstacleDistance(cam.position, target, len) < len - 0.65;
    if (!hidden && dot > -0.1) continue;
    const cue = warningSide && x * warningSide > 0 && z === 10.5 ? 7 : 0;
    const score =
      cue + (hidden ? 4 : 0) + random() * 3 - Math.abs(d - 9) * 0.54;
    if (score > best) {
      best = score;
      at = pos;
    }
  }
  return at;
}

export class WardMission {
  constructor(context, commands) {
    Object.assign(this, context, { commands });
    const { run, view, sound } = context;
    run.phase = "mission";
    run.wave = 0;
    run.phaseTimer = 0;
    const loadout = WARD_DIFFICULTY[run.difficultyId];
    run.player.grenades = loadout.grenades;
    run.weapons[0].reserve = loadout.reserve;
    this.lightOn = true;
    this.leapReach = 0.71;
    this.nextPounce = 0;
    this.nextPulse = 0;
    this.nextBreath = 5;
    this.nextSpawn = 5.1 + Math.random() * 1.8;
    this.queue = ["runner", "walker"];
    this.knockAt = 1.86 + Math.random() * 0.61;
    this.tripStep = 0;
    this.circuits = 0;
    this.key = false;
    this.unlockTime = Infinity;
    this.shots = 0;
    this.firstRun = true;
    this.nearest = 30;
    this.beam = new T.Vector3(0, 0, -1);
    this.lastYaw = 0;
    this.roll = 0;
    this.impact = 0;
    view.viewScene.environmentIntensity = 0.22;
    this.fill = run.world.bounce;
    // Use the AudioContext unlocked by the launch gesture. WebKit may refuse
    // a separate media element created after the world finishes loading.
    this.bus = sound.ctx.createGain();
    this.bus.gain.value = 0.64;
    this.bus.connect(sound.master);
    this.bedOffset = 0;
    this.paused = false;
    this.loadingBed = new AbortController();
    this.loadAmbience(this.loadingBed.signal);
  }
  async loadAmbience(signal) {
    try {
      const response = await fetch("/audio/ward.mp3", { signal });
      if (!response.ok) throw Error("HTTP " + response.status);
      const buffer = await this.sound.ctx.decodeAudioData(
        await response.arrayBuffer(),
      );
      if (signal.aborted) return;
      this.bed = buffer;
      this.setPaused(this.paused);
    } catch (error) {
      if (!signal.aborted) console.warn("Ward ambience unavailable", error);
    }
  }
  setPaused(paused) {
    this.paused = paused;
    const ctx = this.sound.ctx;
    if (paused && this.source) {
      this.bedOffset = (ctx.currentTime - this.bedStart) % this.bed.duration;
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    } else if (!paused && this.bed && !this.source) {
      this.source = ctx.createBufferSource();
      this.source.buffer = this.bed;
      this.source.loop = true;
      this.source.connect(this.bus);
      this.bedStart = ctx.currentTime - this.bedOffset;
      this.source.start(0, this.bedOffset);
    }
  }
  dispose() {
    this.fill.intensity = 0;
    this.view.viewModel?.root.rotation.set(0, 0, 0);
    this.loadingBed.abort();
    this.setPaused(true);
    this.bus.disconnect();
    this.bed = null;
  }
  cast(type, id) {
    if (id === this.patientId) return ["spitter-nurse"];
    if (id === 1) return ["spitter-doctor"];
    return type === "runner"
      ? [
          "runner-10",
          "spitter-nurse",
          "civilian-05",
          "runner-04",
          "spitter-doctor",
        ]
      : undefined;
  }
  spawnAnchors() {
    return this.run.world.spawnPoints;
  }
  movementScale() {
    const p = this.run.player;
    return this.grappler && !this.grappler.dead
      ? 0.14
      : p.sprinting
        ? 0.81
        : 0.91;
  }
  // Crouching with the beam off lets the player slip past an idle infected.
  // Once alerted, it follows the flow field even after losing sight.
  pace(e, d, blocked) {
    if (e === this.grappler) return 0;
    if (e.stalking && !this.hunt(e, d, blocked)) return 0;
    const { player, time } = this.run;
    const watching = !blocked && d < 14 && this.illuminates(e);
    if (
      d < 2.8 ||
      d < (player.sprinting ? 14 : player.crouched ? 2 : 6) ||
      time < this.noiseUntil ||
      watching ||
      e.health < e.maxHealth ||
      this.key
    )
      e.awake = true;
    if (!e.awake) return 0;
    if (e.type === "runner") return d > 6 && !blocked ? 1.26 : 1.12;
    return d < 4.6 && !blocked ? 1.6 : 1.12;
  }
  // A hunter advances when the player looks away. A sustained view only
  // buys a moment. Wounding it or getting too close breaks the stand-off.
  hunt(e, d, blocked) {
    const t = this.run.time;
    const exposed = !blocked && this.illuminates(e);
    const startled =
      e.health < e.maxHealth ||
      d < 4.2 ||
      this.key ||
      this.run.player.shots !== e.heardShots;
    if (!startled && exposed && e.stareUntil === undefined) {
      e.stareUntil = t + 0.65 + (e.id % 5) * 0.16;
      this.sound.horde?.vocal(e.model, "breath", 0.97);
    }
    if (!startled && e.stareUntil === undefined) return true;
    if (!startled && exposed && t < e.stareUntil) return false;
    e.stalking = false;
    this.sound.horde?.vocal(e.model, "scream", 0.92);
    return true;
  }
  toggleLight() {
    // Preserve the spotlight in the lighting pass. Changing the number of
    // lights would recompile every lit surface on the first toggle.
    this.lightOn = !this.lightOn;
    this.view.flashlight.intensity = this.lightOn ? 24 : 0;
    this.sound.click();
  }
  illuminates(e) {
    this.view.camera.getWorldDirection(dir);
    target
      .copy(e.model.position)
      .setY(1.38)
      .sub(this.view.camera.position)
      .normalize();
    return this.lightOn && dir.dot(target) > 0.86;
  }
  canPounce(e, d) {
    return (
      e.type === "runner" &&
      !e.stalking &&
      e.stagger <= 0 &&
      this.run.time >= this.nextPounce &&
      !this.grappler &&
      d >= 2.25 &&
      d <= 4.45 &&
      this.run.navigation.clear(
        e.model.position,
        this.run.player.position,
        0.32,
      )
    );
  }
  commit(e, prey) {
    e.action.destination = prey.clone();
    this.nextPounce = this.run.time + 2.35;
    this.sound.horde?.vocal(e.model, "scream", 0.98);
  }
  strike(e, damage, reach) {
    const { run } = this;
    if (run.time < run.player.invulnerable || this.grappler) return;
    if (e.action?.leap) {
      // A lateral dodge or a solid screen between the two bodies breaks the hold.
      if (
        reach > 1.3 ||
        !run.navigation.clear(e.model.position, run.player.position, 0)
      )
        return;
      this.grappler = e;
      this.biteAt = run.time + 1.18;
      this.impact = 1;
      this.sound.horde?.vocal(e.model, "eat", 0.84);
      this.commands.hurt(17, e.model.position);
    } else this.commands.hurt(Math.round(damage * 1.52), e.model.position);
  }
  grip() {
    const { run } = this,
      e = this.grappler;
    if (!e) return;
    if (
      e.dead ||
      e.crawler ||
      distance(run.player.position, e.model.position) > 1.65 ||
      !run.navigation.clear(e.model.position, run.player.position, 0)
    ) {
      this.grappler = null;
      return;
    }
    if (run.time >= this.biteAt) {
      this.grappler = null;
      e.attack = 0.94;
      this.commands.hurt(33, e.model.position);
      this.impact = 1;
      this.sound.horde?.play("flesh", { gain: 0.9 });
    }
  }
  interactionText(i) {
    if (i.id === "key" && !this.run.world.power) return null;
    if (i.id === "exit" && this.key && this.run.time < this.exitTime)
      return "Déverrouillage en cours";
    if (i.id === "exit")
      return this.key
        ? "Déverrouiller la sortie"
        : "Sortie verrouillée · Badge requis";
    if (i.id.startsWith("aid"))
      return this.run.player.health >= 100
        ? "Santé maximale"
        : "Utiliser les soins · +50 PV";
    if (i.id.startsWith("ammo")) return "Prendre 12 cartouches";
    return i.id === "key"
      ? "Prendre le badge de sortie"
      : "Enclencher le circuit " + i.id;
  }
  interact(i) {
    const { run, sound, commands } = this;
    if (
      i.used ||
      distance(run.player.position, i.position) >= 1.94 ||
      this.grappler
    )
      return false;
    if (i.id === "exit") {
      if (!this.key || run.time < this.exitTime) {
        sound.click();
        return false;
      }
      run.wave = 4;
      commands.end(true);
      return true;
    }
    if (i.supply) {
      if (i.id.startsWith("aid")) {
        if (run.player.health >= 100) return false;
        run.player.health = Math.min(100, run.player.health + 50);
        run.lastHurtEffect = 0;
      } else run.weapons[0].reserve += 12;
      sound.weaponCue("raise", "vigil");
    } else {
      if (i.id === "key") {
        if (!run.world.power) return false;
        this.key = true;
        run.world.alarm = true;
        this.exitTime = run.time + WARD_DIFFICULTY[run.difficultyId].alarm;
        i.card.visible = false;
        this.queue.unshift("runner");
        this.queue.push("walker", "runner", "walker", "runner");
        this.surge(1.12);
      } else {
        this.circuits++;
        run.world.liveWing = i.id === "A" ? -1 : 1;
        if (this.circuits === 2) this.unlockTime = run.time + 1.45;
        this.lockdown();
        this.queue.push(
          this.circuits === 1 ? "hunter" : "runner",
          "walker",
          this.circuits === 2 ? "runner" : "sleeper",
        );
        this.surge(0.69);
      }
      run.wave++;
    }
    if (i.lever) i.lever.rotation.x = -0.58;
    i.used = true;
    i.lamp.emissiveIntensity = 0.08;
    i.lamp.color.set(0x393e3d);
    sound.click();
    return true;
  }
  // Isolation doors close after the first circuit. Postpone an occupied
  // threshold until both player and crowd have cleared it, then rebuild once.
  lockdown() {
    const { run } = this;
    const closing = this.circuits === 1;
    let changed = false;
    this.shuttersPending = false;
    for (const { obstacle: o } of run.world.shutters) {
      if (o.active === closing) continue;
      // inside() ignores inactive obstacles. Test the proposed closed shape.
      const threshold = { ...o, active: true };
      if (
        closing &&
        (inside(
          run.player.position.x,
          run.player.position.z,
          threshold,
          0.42,
        ) ||
          run.enemies.some(
            (e) =>
              !e.dead &&
              inside(e.model.position.x, e.model.position.z, threshold, 0.42),
          ))
      ) {
        this.shuttersPending = true;
        continue;
      }
      o.active = closing;
      changed = true;
    }
    if (changed) {
      this.commands.updateNavigation(true);
      this.sound.noise(0.76, 0.38, 1650);
      this.sound.noise(0.37, 0.45, 210, 0.48);
      this.sound.tone(116, 0.48, 0.23, "triangle", 31, 0.47);
    }
  }
  surge(length) {
    const t = this.run.time;
    this.run.world.outageUntil = t + length;
    this.noiseUntil = t + 5;
    this.nextSpawn = t + 0.54;
    this.sound.noise(0.68, 0.24, 420);
    this.sound.tone(159, 0.39, 0.2, "triangle", 31);
    this.sound.horde?.play("roar", {
      position: new T.Vector3(0, 1.6, -7.8),
      gain: 1.2,
      rate: 0.76,
      delay: 0.35,
    });
  }
  styleInfected(e, runner) {
    const { run } = this;
    e.speedFactor = runner ? 1.22 : 1.06;
    e.maxHealth = e.health = (runner ? 77 : 95) * run.difficulty.health;
    e.dirtStage = 3;
    if (runner) e.model.scale.multiplyScalar(1.125);
    for (const body of e.model.userData.horde?.body || []) {
      const u = body.material.userData.hordeUniforms;
      const { eyeL, eyeR } = e.model.userData.horde.pack.landmarks;
      if (eyeL && eyeR) {
        const [left, right] = eyeL[0] > eyeR[0] ? [eyeL, eyeR] : [eyeR, eyeL];
        u.wardEyes.value.set(left[0], left[1], right[0], right[1]);
      }
      u.hordeEye.value.setRGB(0.001, 0.001, 0.001);
      u.hordeTint.value.setRGB(0.95, 0.94, 0.87);
      u.hordeBlood.value = 0.54 + Math.random() * 0.22;
      u.wardFace.value = surfaceTexture("infectedFace") ?? null;
      u.wardSkin.value = u.wardFace.value
        ? runner
          ? 0.97
          : 0.58 + (e.id % 3) * 0.153
        : 0;
    }
  }
  // The door is still shut during placement. The body can be shot before
  // the alarm. Get up in place, then enter the same AI as every other runner.
  coldRoom() {
    const { run } = this;
    this.patientId = run.nextEnemyId;
    if (!this.commands.spawnEnemy("runner", new T.Vector3(-1.48, 0, -14.5)))
      return;
    const e = run.enemies.at(-1);
    this.styleInfected(e, true);
    e.awake = false;
    e.prone = !!e.model.userData.horde;
    e.model.rotation.y = Math.PI + 0.13;
    e.targetYaw = e.model.rotation.y;
    e.attack = 0.22;
  }
  wakeProgress(e) {
    const { run } = this;
    if (
      e.riseStart === undefined &&
      (this.key ||
        e.health < e.maxHealth ||
        distance(e.model.position, run.player.position) < 1.17)
    ) {
      e.riseStart = run.time;
      this.sound.horde?.play("fall", {
        position: e.model.position,
        gain: 0.81,
        rate: 1.28,
      });
      this.sound.horde?.vocal(e.model, "breath", 0.97);
    }
    if (e.riseStart === undefined) return 0;
    const phase = Math.min(1, (run.time - e.riseStart) / 1.52);
    if (phase === 1 || e.crawler) {
      e.prone = false;
      e.awake = true;
      return 1;
    }
    return phase;
  }
  release() {
    const { run, view } = this,
      t = run.time;
    const room =
      run.difficultyId === "nightmare"
        ? 6
        : run.difficultyId === "story"
          ? 3
          : 4;
    if (run.enemies.filter((e) => !e.dead).length >= room) {
      this.nextSpawn = t + 1;
      return;
    }
    const at = ambushPoint(
      run,
      view,
      this.commands.obstacleDistance,
      Math.random,
      this.firstRun ? this.warningSide : 0,
    );
    if (!at) {
      this.nextSpawn = t + 0.6;
      return;
    }
    const scripted = this.queue.length > 0;
    const sleeper = this.queue[0] === "sleeper";
    const hunter = this.queue[0] === "hunter";
    const type = hunter
      ? "runner"
      : sleeper
        ? "walker"
        : this.queue[0] ||
          (Math.random() < (this.key ? 0.78 : 0.4) ? "runner" : "walker");
    if (!this.commands.spawnEnemy(type, at)) {
      this.nextSpawn = t + 1;
      return;
    }
    const e = run.enemies.at(-1),
      runner = type === "runner";
    this.queue.shift();
    e.stalking = hunter;
    e.heardShots = run.player.shots;
    e.awake = !sleeper && (scripted || runner);
    e.attack = 0.8;
    this.styleInfected(e, runner);
    if (this.firstRun) {
      run.world.tripAt = Math.min(run.world.tripAt, t - 0.89);
      this.surge(1.13);
      this.firstRun = false;
    }
    if (e.awake && !hunter)
      this.sound.horde?.play(runner ? "run" : "moan", {
        position: at.clone().setY(0.95),
        gain: 1.05,
        rate: 0.83,
      });
    const pace = run.difficulty.count;
    this.nextSpawn =
      t +
      (this.queue.length
        ? 2.45 + Math.random() * 1.7
        : this.key
          ? 3.9
          : 8 + Math.random() * 6) /
        pace;
  }
  tension() {
    const { run, sound, view } = this,
      t = run.time,
      w = run.world;
    if (!this.firstRun || w.power) return;
    if (
      w.knockAt < 0 &&
      (t >= this.knockAt ||
        distance(run.player.position, w.sheet.position) < 2.33)
    ) {
      w.knockAt = t;
      const spot = w.sheet.position.clone().setY(1.2);
      sound.horde?.play("breath", { position: spot, gain: 0.81, rate: 0.66 });
      // The metal strike is panned relative to the camera, so turning to
      // face the stretcher leaves the knock behind the player's left ear.
      view.camera.getWorldDirection(dir);
      target
        .copy(w.locker.position)
        .sub(view.camera.position)
        .setY(0)
        .normalize();
      const pan = target.z * dir.x - target.x * dir.z;
      sound.noise(0.17, 0.38, 1650, 0, pan);
      sound.noise(0.31, 0.18, 510, 0.136, pan);
      for (const [hz, gain] of [
        [134, 0.11],
        [333, 0.059],
        [483, 0.027],
        [741, 0.017],
      ])
        sound.tone(hz, 0.51, gain, "sine", hz * 0.96);
    }
    w.tripAt = Math.min(w.tripAt, this.nextSpawn - 1.11);
    if (this.tripStep < 3 && t >= w.tripAt + [0, 0.43, 0.87][this.tripStep]) {
      sound.noise(0.091, 0.09 + 0.045 * this.tripStep, 1030);
      sound.tone(148, 0.19, 0.076, "triangle", 46);
      this.tripStep++;
    }
  }
  update(dt) {
    const { run, view, sound } = this,
      t = run.time,
      p = run.player;
    if (
      this.firstRun &&
      (p.position.z < 12.5 || Math.abs(p.position.x) > 2.1)
    ) {
      this.nextSpawn = Math.min(this.nextSpawn, t + 0.26);
    }
    this.tension();
    if (this.firstRun && !this.warningSide && t > 1.3) {
      this.warningSide = Math.random() < 0.5 ? -1 : 1;
      const source = new T.Vector3(this.warningSide * 3.1, 1.55, 10.5);
      sound.horde?.play("breath", { position: source, gain: 0.76, rate: 0.76 });
      sound.horde?.play("fall", {
        position: source,
        gain: 0.7,
        rate: 0.63,
        delay: 0.65,
      });
    }
    if (this.shuttersPending) this.lockdown();
    if (t >= this.unlockTime) {
      if (!run.world.power) {
        this.coldRoom();
        sound.noise(0.92, 0.24, 860);
        sound.tone(88, 1.25, 0.12, "triangle", 46);
      }
      run.world.power = true;
      if (t >= this.unlockTime + 1.32) {
        run.world.bulkhead.obstacle.active = false;
        this.commands.updateNavigation(true);
        this.unlockTime = Infinity;
      }
    }
    if (p.shots !== this.shots) {
      this.shots = p.shots;
      this.noiseUntil = t + 3.8;
      this.nextSpawn = Math.min(this.nextSpawn, t + 2.6);
    }
    if (t >= this.nextSpawn) this.release();
    this.grip();
    if (run.state !== "playing") return;
    let nearest = 30;
    for (const e of run.enemies)
      if (!e.dead && e.awake)
        nearest = Math.min(nearest, distance(e.model.position, p.position));
    const panic = Math.max(
      1 - p.health / 100,
      1 - p.stamina / 100,
      1 - Math.min(1, nearest / 9),
    );
    if (t >= this.nextPulse && panic > 0.29) {
      sound.tone(71, 0.17, panic * 0.095, "sine", 32);
      sound.tone(56, 0.15, panic * 0.072, "sine", 31, 0.145);
      this.nextPulse = t + 0.96 - panic * 0.54;
    }
    if (t >= this.nextBreath) {
      sound.horde?.play("breath", {
        gain: 0.09 + panic * 0.29,
        rate: 0.97 + panic * 0.22,
      });
      this.nextBreath = t + 5.9 - panic * 3.9;
    }
    if (this.key && run.world.alarm && t >= this.exitTime) {
      run.world.alarm = false;
      const panel = run.world.interactions.find((i) => i.id === "exit");
      panel.lamp.color.set(0x54f1b3);
      panel.lamp.emissive.set(0x54f1b3);
      sound.tone(1024, 0.27, 0.12);
      sound.tone(1024, 0.28, 0.1, "sine", 1024, 0.3);
    }
    if (run.world.alarm && t >= (this.nextAlarm || 0)) {
      sound.tone(680, 0.36, 0.038, "sine", 640);
      this.nextAlarm = t + 2;
    }
    this.nearest = 30;
    if (this.lightOn)
      for (const e of run.enemies) {
        const d = distance(e.model.position, p.position);
        if (d >= 4) continue;
        if (e.dead || e.prone || e.crawler) {
          // Follow the chest as a body falls. A bright gown at arm's length
          // should not flash white the instant a fatal hit lands.
          const torso = e.model.userData.horde?.bones.chest;
          if (!torso) continue;
          torso.getWorldPosition(target).sub(view.camera.position);
          const range = target.length();
          if (target.normalize().dot(this.beam) > 0.69)
            this.nearest = Math.min(this.nearest, Math.max(1.05, range * 0.81));
        } else if (this.illuminates(e))
          this.nearest = Math.min(this.nearest, d);
      }
    this.impact = Math.max(0, this.impact - dt * 1.9);
    view.film.uniforms.impact.value = run.settings.shake ? this.impact : 0;
    this.camera(dt, panic);
  }
  camera(dt, panic) {
    const { run, view, input } = this,
      cam = view.camera,
      lamp = view.flashlight;
    const t = run.time,
      p = run.player,
      aim = run.aiming;
    const delta = input.yaw - this.lastYaw;
    this.lastYaw = input.yaw;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    const weight = aim ? 0.08 : p.sprinting ? 1 : 0.53;
    this.roll = T.MathUtils.damp(
      this.roll,
      T.MathUtils.clamp((turn / Math.max(0.001, dt)) * 0.027, -0.085, 0.085),
      9,
      dt,
    );
    if (run.settings.shake) {
      cam.rotation.z +=
        weight *
          (this.roll +
            Math.sin(t * 1.46) * 0.008 +
            Math.sin(t * 8.5) * (p.sprinting ? 0.026 : 0.0)) +
        this.impact * 0.066;
      cam.rotation.x +=
        weight * Math.sin(t * (1.9 + panic)) * (0.005 + panic * 0.008);
      cam.position.y -= aim ? 0.02 : 0.097;
      this.pull = T.MathUtils.damp(
        this.pull || 0,
        this.grappler ? 1 : 0,
        12,
        dt,
      );
      cam.position.y -= this.pull * 0.19;
    }
    cam.getWorldDirection(dir);
    // The light hangs slightly below the lens. During a grapple the
    // impact knocks its mount to one side before the harness settles.
    if (run.settings.shake && this.impact > 0) {
      const shake = this.impact * this.impact;
      dir
        .add(
          eye
            .set(0.27 * shake, -0.2 * shake, 0)
            .applyQuaternion(cam.quaternion),
        )
        .normalize();
    }
    this.beam.lerp(dir, 1 - Math.exp(-dt * (aim ? 29 : 13))).normalize();
    lamp.position
      .copy(cam.position)
      .add(eye.set(0.135, -0.105, 0).applyQuaternion(cam.quaternion));
    lamp.target.position.copy(lamp.position).addScaledVector(this.beam, 14);
    // Let the exposure settle as the beam moves from a near wall to a dark room.
    if (t >= (this.meterAt || 0)) {
      this.meterAt = t + 0.084;
      this.range = this.commands.obstacleDistance(cam.position, dir, 12);
    }
    const glare = this.lightOn
      ? 1 - T.MathUtils.smoothstep(this.range, 0.85, 5.6)
      : 0;
    const close = T.MathUtils.smoothstep(this.nearest, 0.84, 3.75);
    // Broad reflected light from the chest harness, below the chin.
    this.fill.position
      .copy(cam.position)
      .add(eye.set(-0.19, -0.19, 0.04).applyQuaternion(cam.quaternion));
    this.fill.intensity = (1 - close) * (this.lightOn ? 0.58 : 0.084);
    if (view.viewModel?.root)
      view.viewModel.root.rotation.x =
        -(run.settings.shake ? this.pull : 0) *
        0.24 *
        (aim || run.meleeTimer ? 0 : 1);
    lamp.intensity = this.lightOn
      ? Math.min(72 - glare * 52, 0.67 + close * 50) * (1 - this.impact * 0.36)
      : 0;
    const dark = !run.world.power && t > run.world.tripAt + 0.87;
    const gain = dark ? 0.24 : 0;
    const exposure = this.lightOn
      ? 1.25 + gain * close - glare * 0.35 - (1 - close) * 0.23
      : 1.62 + gain;
    view.renderer.toneMappingExposure = T.MathUtils.damp(
      view.renderer.toneMappingExposure,
      exposure,
      glare > 0.4 ? 9 : 2.4,
      dt,
    );
    view.weaponAmbient.intensity = this.lightOn ? 0.34 : 0.105;
    view.weaponKey.intensity = this.lightOn ? 0.58 : 0.19;
    view.weaponBounce.intensity =
      Math.min(0.46, view.weaponBounce.intensity) + run.recoil * 5;
  }
  hud() {
    const { run } = this;
    const need = run.world.interactions.filter(
      (i) =>
        !i.used &&
        !i.supply &&
        (i.id === "exit"
          ? this.key
          : i.id === "key"
            ? this.circuits === 2
            : true),
    );
    need.sort(
      (a, b) =>
        distance(a.position, run.player.position) -
        distance(b.position, run.player.position),
    );
    const goal = need[0];
    const title = this.key
      ? run.world.alarm
        ? "Sortie dans " + Math.ceil(this.exitTime - run.time) + " s"
        : "Rejoindre la sortie"
      : this.circuits === 2
        ? "Prendre le badge"
        : "Rétablir les circuits · " + this.circuits + "/2";
    const crossing =
      this.circuits === 1 &&
      (goal.id === "A"
        ? run.player.position.x > -2.35
        : run.player.position.x < 2.35);
    const sub = this.key
      ? "Revenez à l’entrée du pavillon"
      : this.circuits === 2
        ? "Chambre froide · Au fond du couloir"
        : this.circuits === 0
          ? "Aile A à gauche · Aile B à droite"
          : crossing
            ? "Passez par l’accueil vers l’aile " + goal.id
            : goal.id === "A"
              ? "Soins · Aile A"
              : "Radiologie · Aile B";
    return {
      title,
      sub,
      distance: Math.round(distance(goal.position, run.player.position)),
      grip: !!this.grappler,
      alarm: !!run.world.alarm,
    };
  }
}
