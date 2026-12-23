import { WARD_DIFFICULTY } from "./definition.js";
import * as T from "three";
import { canStand, inside } from "../../logic.js";
import { lie, riseProgress, settleBody } from "../../game/arrival.js";

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const LIVE = 0x4dffa6;
/** The first scare comes through one of the two doorways of the corridor. */
const DOORWAY = 14.5;
/** Those who were already there: asleep on their feet, away from the door. */
const DORMANT = [
  [-10.4, 10.4],
  [20.6, 16],
  [-19.4, -13.6],
  [20.4, -0.2],
  [-13.4, -4.2],
  [9.4, -17.6],
  [4, 20.4],
  [-18.6, 5.8],
];
const dir = new T.Vector3(),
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
    if (d < 5.4 || d > 24 || !canStand(x, z, run.world.obstacles, 0.4))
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
    const cue =
      warningSide &&
      x * warningSide > 0 &&
      Math.abs(x) < 7 &&
      Math.abs(z - DOORWAY) < 1
        ? 7
        : 0;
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
    this.body = run.bodyCamera;
    this.leapReach = 0.71;
    this.nextPounce = 0;
    this.nextSpawn = 26 + Math.random() * 6;
    this.queue = ["runner", "walker"];
    this.knockAt = 15 + Math.random() * 4;
    this.tripStep = 0;
    this.circuits = 0;
    this.key = false;
    this.unlockTime = Infinity;
    this.shots = 0;
    this.firstRun = true;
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
  illuminates(e) {
    return this.body.illuminates(e);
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
      this.body.impact = 1;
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
      this.body.impact = 1;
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
        const breach = run.world.breach?.();
        if (breach) {
          commands.updateNavigation(true);
          sound.horde?.play("fall", { position: breach, gain: 1.2, rate: 0.6 });
          sound.noise(0.5, 0.42, 900);
          sound.noise(0.8, 0.3, 240, 0.12);
        }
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
    i.used = true;
    if (i.id === "A" || i.id === "B") i.signal.color.set(LIVE);
    else i.signal.level = 0.04;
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
      position: new T.Vector3(0, 1.6, -16),
      gain: 1.2,
      rate: 0.76,
      delay: 0.35,
    });
  }
  /** Fills the rooms before the player walks in. */
  settle() {
    const { run } = this;
    const count =
      run.difficultyId === "nightmare"
        ? 6
        : run.difficultyId === "story"
          ? 3
          : 4;
    const spots = [...DORMANT].sort(() => Math.random() - 0.5).slice(0, count);
    for (const [x, z] of spots) {
      if (!this.commands.spawnEnemy("walker", new T.Vector3(x, 0, z))) continue;
      const e = run.enemies.at(-1);
      this.styleInfected(e, false);
      e.awake = false;
      e.attack = 0.8;
      e.model.rotation.y = e.targetYaw = Math.random() * Math.PI * 2;
      if (e.id % 2 && e.model.userData.horde) {
        lie(e, Infinity);
        settleBody(e, run.world.obstacles);
      }
    }
  }
  styleInfected(e, runner) {
    const { run } = this;
    e.speedFactor = runner ? 1.22 : 1.06;
    e.maxHealth = e.health = (runner ? 77 : 95) * run.difficulty.health;
    e.dirtStage = 3;
  }
  // The door is still shut during placement. The body can be shot before
  // the alarm. Get up in place, then enter the same AI as every other runner.
  coldRoom() {
    const { run } = this;
    this.patientId = run.nextEnemyId;
    if (!this.commands.spawnEnemy("runner", new T.Vector3(1.3, 0, -26.2)))
      return;
    const e = run.enemies.at(-1);
    this.styleInfected(e, true);
    e.awake = false;
    if (e.model.userData.horde) {
      lie(e, Infinity);
      e.getup = "getup_back";
    }
    e.model.rotation.y = Math.PI + 0.13;
    e.targetYaw = e.model.rotation.y;
    e.attack = 0.22;
  }
  wakeProgress(e) {
    if (e.riseAt === Infinity && this.stirs(e)) e.riseAt = e.age;
    const phase = riseProgress(e);
    if (!e.prone) e.awake = true;
    return phase;
  }
  // A body on the floor looks like all the others until the player has
  // walked past it and looks elsewhere.
  stirs(e) {
    const { run } = this,
      { position } = run.player,
      d = distance(e.model.position, position);
    if (this.key || e.health < e.maxHealth) return true;
    if (e.id === this.patientId) return d < 1.17;
    if (d < 1.05 || (run.time < this.noiseUntil && d < 8)) return true;
    e.passed ||= d < 2.7;
    if (!e.passed || d < 1.7 || d > 6) return false;
    const ahead =
      Math.sin(run.playerYaw) * (position.x - e.model.position.x) +
      Math.cos(run.playerYaw) * (position.z - e.model.position.z);
    return ahead < d * 0.2;
  }
  release() {
    const { run, view } = this,
      t = run.time;
    const room =
      run.difficultyId === "nightmare"
        ? 8
        : run.difficultyId === "story"
          ? 4
          : 6;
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
        distance(run.player.position, w.sheet.position) < 2.9)
    ) {
      w.knockAt = t;
      const spot = w.sheet.position.clone().setY(1.2);
      sound.horde?.play("breath", { position: spot, gain: 0.81, rate: 0.66 });
      // The blow is panned relative to the camera, so turning to face the
      // stretcher leaves the cupboard behind the player's ear.
      view.camera.getWorldDirection(dir);
      target
        .copy(w.cupboard.position)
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
    const { run, sound } = this,
      t = run.time,
      p = run.player;
    if (this.firstRun && (p.position.z < 21.5 || Math.abs(p.position.x) > 9.2))
      this.nextSpawn = Math.min(
        this.nextSpawn,
        // Past the doorways, or in a wing already: at once.
        t + (p.position.z < 16.5 || Math.abs(p.position.x) > 9.2 ? 0.26 : 7),
      );
    this.tension();
    if (this.firstRun && !this.warningSide && p.position.z < 21) {
      this.warningSide = Math.random() < 0.5 ? -1 : 1;
      const source = new T.Vector3(this.warningSide * 3.1, 1.55, DOORWAY);
      sound.horde?.play("breath", { position: source, gain: 0.76, rate: 0.76 });
      sound.horde?.play("fall", {
        position: source,
        gain: 0.7,
        rate: 0.63,
        delay: 0.65,
      });
    }
    if (!this.settled) {
      this.settled = true;
      this.settle();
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
    if (this.key && run.world.alarm && t >= this.exitTime) {
      run.world.alarm = false;
      const panel = run.world.interactions.find((i) => i.id === "exit");
      panel.signal.color.set(LIVE);
      sound.tone(1024, 0.27, 0.12);
      sound.tone(1024, 0.28, 0.1, "sine", 1024, 0.3);
    }
    if (run.world.alarm && t >= (this.nextAlarm || 0)) {
      sound.tone(680, 0.36, 0.038, "sine", 640);
      this.nextAlarm = t + 2;
    }
    this.body.held = this.grappler;
    run.world.dark = !run.world.power && t > run.world.tripAt + 0.87;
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
            ? "Volets fermés · Contournez par les galeries"
            : goal.id === "A"
              ? "Pédiatrie · Aile A"
              : "Chaufferie · Aile B";
    return {
      title,
      sub,
      distance: Math.round(distance(goal.position, run.player.position)),
      grip: !!this.grappler,
      alarm: !!run.world.alarm,
    };
  }
}
