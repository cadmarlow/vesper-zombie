import { WARD_DIFFICULTY } from "./definition.js";
import * as T from "three";
import { canStand, inside } from "../../logic.js";
import { lie, riseProgress, settleBody } from "../../game/arrival.js";
import { running, standing } from "../../game/condition.js";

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
/** How near the exit the team gathers before anybody leaves. */
const GATHER = 7;
/** A hold is known late on the other side of the network. */
const HOLD = 1.18,
  REMOTE_HOLD = 1.55;
const bits = (list, test) =>
  list.reduce((mask, item, i) => mask | (test(item) ? 1 << i : 0), 0);
/** What a member of the team sees: from where, and which way. */
function outlook(person, camera) {
  if (person.local) {
    camera.getWorldDirection(dir);
    return { eye: camera.position, way: dir.clone() };
  }
  const { yaw = 0, pitch = 0, position } = person,
    flat = Math.cos(pitch);
  return {
    eye: position,
    way: new T.Vector3(
      -Math.sin(yaw) * flat,
      Math.sin(pitch),
      -Math.cos(yaw) * flat,
    ),
  };
}

// Every ambush starts on the floor, out of sight and on the player's connected
// side of the shutter. A missed spawn is deferred rather than forced on screen.
export function ambushPoint(
  run,
  view,
  obstacleDistance,
  random = Math.random,
  warningSide = 0,
  people = [{ local: true, position: run.player.position }],
  prey = people[0],
) {
  const p = prey.position,
    views = people.map((person) => outlook(person, view.camera)),
    navigation =
      (!prey.local && run.session?.field(prey.id, false)) || run.navigation;
  let best = -Infinity,
    at = null;
  for (const [x, z] of run.world.spawnPoints) {
    const pos = new T.Vector3(x, 0, z),
      d = distance(pos, p);
    if (d > 24 || !canStand(x, z, run.world.obstacles, 0.4)) continue;
    if (people.some((other) => distance(pos, other.position) < 5.4)) continue;
    if (
      !navigation
        .nearby(x, z, 1.3)
        .some(
          (i) =>
            navigation.distance[i] >= 0 &&
            navigation.clear(pos, navigation.point(i)),
        )
    )
      continue;
    if (
      run.enemies.some((e) => !e.dead && distance(e.model.position, pos) < 1.9)
    )
      continue;
    // Wide bodycam and peripheral vision: prefer a real intervening wall.
    let hidden = true,
      seen = false;
    for (const { eye, way } of views) {
      target.set(x, 1.62, z).sub(eye);
      const len = target.length();
      target.normalize();
      if (obstacleDistance(eye, target, len) < len - 0.65) continue;
      hidden = false;
      seen ||= target.dot(way) > -0.1;
    }
    if (seen) continue;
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
    run.player.points = loadout.essences;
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
  /** Those on their feet: whoever can be hunted, heard or waited for. */
  people() {
    const { session, player } = this.run;
    if (session) return session.everyone().filter((p) => p.alive);
    return [this.wearer(player)];
  }
  wearer({ position, crouched, sprinting } = this.run.player) {
    return { local: true, position, crouched, sprinting };
  }
  /** Room for more of them when more survivors share the building. */
  get crowd() {
    return Math.max(0, (this.run.session?.everyone().length || 1) - 1);
  }
  /** The infected that holds somebody, wherever that player is. */
  holding(e) {
    if (e === this.grappler) return true;
    for (const { enemy } of this.holds?.values() || [])
      if (enemy === e) return true;
    return false;
  }
  held(prey) {
    return !prey || prey.local ? this.grappler : this.holds?.get(prey.id);
  }
  /** Who holds whom, for the others. */
  gripped() {
    const rows = [...(this.holds || [])].map(([id, { enemy }]) => [
      enemy.id,
      id,
    ]);
    if (this.grappler) rows.push([this.grappler.id, this.run.session.id]);
    return rows;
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
  pace(e, d, blocked, prey = this.wearer()) {
    if (this.holding(e)) return 0;
    if (e.stalking && !this.hunt(e, d, blocked, prey)) return 0;
    const { time } = this.run;
    const walker = !prey || prey.local ? this.run.player : prey;
    const watching = !blocked && d < 14 && this.illuminates(e, prey);
    if (
      d < 2.8 ||
      d < (walker.sprinting ? 14 : walker.crouched ? 2 : 6) ||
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
  hunt(e, d, blocked, prey) {
    const t = this.run.time;
    const exposed = !blocked && this.illuminates(e, prey);
    const startled =
      e.health < e.maxHealth ||
      d < 4.2 ||
      this.key ||
      this.run.player.shots !== e.heardShots ||
      (this.volleys || 0) !== (e.heardVolleys || 0);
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
  illuminates(e, prey) {
    if (!prey || prey.local) return this.body.illuminates(e);
    if (!prey.light) return false;
    const { eye, way } = outlook(prey, this.view.camera);
    target.copy(e.model.position).setY(1.38).sub(eye).normalize();
    return way.dot(target) > 0.86;
  }
  canPounce(e, d, prey) {
    return (
      e.type === "runner" &&
      !e.stalking &&
      e.stagger <= 0 &&
      this.run.time >= this.nextPounce &&
      !this.held(prey) &&
      d >= 2.25 &&
      d <= 4.45 &&
      this.run.navigation.clear(
        e.model.position,
        (prey || this.run.player).position,
        0.32,
      )
    );
  }
  commit(e, prey) {
    e.action.destination = prey.clone();
    this.nextPounce = this.run.time + 2.35;
    this.sound.horde?.vocal(e.model, "scream", 0.98);
  }
  /** The same blows for a teammate, who takes them in their own page. */
  strikeRemote(e, damage, reach, prey) {
    const { run } = this;
    if (this.holds?.has(prey.id)) return;
    const hit = (amount) =>
      run.session.send(prey.id, {
        k: "damage",
        amount,
        time: +run.time.toFixed(3),
        src: e.id,
      });
    if (!e.action?.leap) return hit(Math.round(damage * 1.52));
    if (
      reach > 1.3 ||
      !run.navigation.clear(e.model.position, prey.position, 0)
    )
      return;
    (this.holds ||= new Map()).set(prey.id, {
      enemy: e,
      biteAt: run.time + REMOTE_HOLD,
    });
    this.sound.horde?.vocal(e.model, "eat", 0.84);
    hit(17);
  }
  strike(e, damage, reach, prey) {
    const { run } = this;
    if (prey && !prey.local) return this.strikeRemote(e, damage, reach, prey);
    if (run.time < run.player.invulnerable || this.grappler) return;
    if (e.action?.leap) {
      // A lateral dodge or a solid screen between the two bodies breaks the hold.
      if (
        reach > 1.3 ||
        !run.navigation.clear(e.model.position, run.player.position, 0)
      )
        return;
      this.grappler = e;
      this.biteAt = run.time + HOLD;
      this.body.impact = 1;
      this.sound.horde?.vocal(e.model, "eat", 0.84);
      this.commands.hurt(17, e.model.position);
    } else this.commands.hurt(Math.round(damage * 1.52), e.model.position);
  }
  gripRemote() {
    const { run } = this;
    for (const [id, { enemy: e, biteAt }] of this.holds || []) {
      const prey = this.people().find((p) => p.id === id);
      if (
        prey &&
        !e.dead &&
        !e.crawler &&
        distance(prey.position, e.model.position) <= 1.9 &&
        run.navigation.clear(e.model.position, prey.position, 0) &&
        run.time < biteAt
      )
        continue;
      this.holds.delete(id);
      if (!prey || e.dead || run.time < biteAt) continue;
      e.attack = 0.94;
      run.session.send(id, {
        k: "damage",
        amount: 33,
        time: +run.time.toFixed(3),
        src: e.id,
      });
      this.sound.horde?.vocal(e.model, "eat", 0.9);
    }
  }
  grip() {
    this.gripRemote();
    const { run } = this,
      e = this.grappler;
    if (!e) return;
    if (!standing(run)) {
      this.grappler = null;
      return;
    }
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
    if (i.id === "exit") {
      if (!this.key) return "Sortie verrouillée · Badge requis";
      const { ready, all } = this.gathered(i);
      return ready < all
        ? `Attendez votre équipe · ${ready}/${all}`
        : "Déverrouiller la sortie";
    }
    if (i.id.startsWith("aid"))
      return this.run.player.health >= 100
        ? "Santé maximale"
        : "Utiliser les soins · +50 PV";
    if (i.id.startsWith("ammo")) return "Prendre 12 cartouches";
    return i.id === "key"
      ? "Prendre le badge de sortie"
      : "Enclencher le circuit " + i.id;
  }
  /** Nobody leaves while a teammate who can walk is somewhere else. */
  gathered(exit) {
    const people = this.people();
    return {
      ready: people.filter((p) => distance(p.position, exit.position) < GATHER)
        .length,
      all: people.length,
    };
  }
  /** Free of charge, but only when it would do something. */
  interactionCost(i, actor) {
    if (i.used || i.supply || this.held({ id: actor.id })) return null;
    if (distance(actor.position, i.position) >= 2.7) return null;
    if (i.id === "key") return this.run.world.power ? 0 : null;
    if (i.id !== "exit") return 0;
    const { ready, all } = this.gathered(i);
    return this.key && this.run.time >= this.exitTime && ready === all
      ? 0
      : null;
  }
  /** `actor`: the teammate who does it; the wearer of the camera otherwise. */
  interact(i, actor = null) {
    const { run, sound, commands } = this;
    if (actor) {
      if (this.interactionCost(i, actor) === null) return false;
    } else if (
      i.used ||
      distance(run.player.position, i.position) >= 1.94 ||
      this.grappler
    )
      return false;
    // Each survivor finds their own supplies: a cabinet is not a race.
    if (run.session?.peer && !i.supply) {
      sound.click();
      run.session.requestInteraction(i);
      return true;
    }
    if (i.id === "exit") {
      const { ready, all } = this.gathered(i);
      if (!this.key || run.time < this.exitTime || ready < all) {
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
        for (let n = 0; n < this.crowd; n++) this.queue.push("runner");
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
        for (let n = 0; n < this.crowd; n++) this.queue.push("walker");
        this.surge(0.69);
      }
      run.wave++;
      // An objective brings back whoever had fallen.
      run.session?.returnFallen(actor?.position || run.player.position);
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
        (this.present().some(({ position: { x, z } }) =>
          inside(x, z, threshold, 0.42),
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
      this.slam();
    }
  }
  /** Standing or not, a body under a shutter stops it. */
  present() {
    return this.run.session?.everyone() || [this.wearer()];
  }
  slam() {
    this.sound.noise(0.76, 0.38, 1650);
    this.sound.noise(0.37, 0.45, 210, 0.48);
    this.sound.tone(116, 0.48, 0.23, "triangle", 31, 0.47);
  }
  surge(length) {
    const t = this.run.time;
    this.run.world.outageUntil = t + length;
    this.noiseUntil = t + 5;
    this.nextSpawn = t + 0.54;
    this.howl();
  }
  howl() {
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
  /** How a body seen from another page moves: see styleInfected(). */
  pose(e) {
    e.speedFactor = e.type === "runner" ? 1.22 : 1.06;
    e.dirtStage = 3;
    if (e.id === this.patientId) e.getup = "getup_back";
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
      { x, z } = e.model.position;
    if (this.key || e.health < e.maxHealth) return true;
    const people = this.people(),
      gaps = people.map((p) => distance(e.model.position, p.position)),
      d = Math.min(...gaps);
    if (e.id === this.patientId) return d < 1.17;
    if (d < 1.05 || (run.time < this.noiseUntil && d < 8)) return true;
    e.passed ||= d < 2.7;
    if (!e.passed || d < 1.7 || d > 6) return false;
    // Nobody close by has it in front of them.
    return people.every(({ position, local, yaw }, i) => {
      if (gaps[i] > 6) return true;
      const facing = local ? run.playerYaw : yaw,
        ahead =
          Math.sin(facing) * (position.x - x) +
          Math.cos(facing) * (position.z - z);
      return ahead < gaps[i] * 0.2;
    });
  }
  release() {
    const { run, view } = this,
      t = run.time;
    const room =
      (run.difficultyId === "nightmare"
        ? 8
        : run.difficultyId === "story"
          ? 4
          : 6) +
      this.crowd * 2;
    if (run.enemies.filter((e) => !e.dead).length >= room) {
      this.nextSpawn = t + 1;
      return;
    }
    const people = this.people();
    if (!people.length) {
      this.nextSpawn = t + 1;
      return;
    }
    const at = ambushPoint(
      run,
      view,
      this.commands.obstacleDistance,
      Math.random,
      this.firstRun ? this.warningSide : 0,
      people,
      people[Math.floor(Math.random() * people.length)],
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
    e.heardVolleys = this.volleys || 0;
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
    const pace = run.difficulty.count * (1 + this.crowd * 0.3);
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
    const { run } = this,
      t = run.time,
      w = run.world;
    if (!this.firstRun || w.power) return;
    if (
      w.knockAt === -Infinity &&
      (t >= this.knockAt ||
        this.people().some((p) => distance(p.position, w.sheet.position) < 2.9))
    ) {
      w.knockAt = t;
      this.knock();
    }
    w.tripAt = Math.min(w.tripAt, this.nextSpawn - 1.11);
    this.trip();
  }
  knock() {
    const { run, sound, view } = this,
      w = run.world;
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
  /** The breakers go one after the other, from north to south. */
  trip() {
    const { run, sound } = this;
    if (
      this.tripStep < 3 &&
      run.time >= run.world.tripAt + [0, 0.43, 0.87][this.tripStep]
    ) {
      sound.noise(0.091, 0.09 + 0.045 * this.tripStep, 1030);
      sound.tone(148, 0.19, 0.076, "triangle", 46);
      this.tripStep++;
    }
  }
  update(dt) {
    if (this.run.session?.peer) return this.follow();
    const { run, sound } = this,
      t = run.time,
      p = run.player;
    if (run.session?.allDown()) return this.commands.end(false);
    const people = this.people(),
      beyond = (z) =>
        people.some(
          ({ position }) => position.z < z || Math.abs(position.x) > 9.2,
        );
    if (this.firstRun && beyond(21.5))
      this.nextSpawn = Math.min(
        this.nextSpawn,
        // Past the doorways, or in a wing already: at once.
        t + (beyond(16.5) ? 0.26 : 7),
      );
    this.tension();
    if (
      this.firstRun &&
      !this.warningSide &&
      people.some(({ position }) => position.z < 21)
    ) {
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
    if (people.some((other) => other.firing)) {
      if (t >= (this.noiseUntil || 0) - 3.3)
        this.volleys = (this.volleys || 0) + 1;
      this.noiseUntil = t + 3.8;
      this.nextSpawn = Math.min(this.nextSpawn, t + 2.6);
    }
    if (t >= this.nextSpawn) this.release();
    this.grip();
    if (!running(run)) return;
    if (this.key && run.world.alarm && t >= this.exitTime) this.unlock();
    this.ambience();
  }
  unlock(quiet = false) {
    const { run, sound } = this;
    run.world.alarm = false;
    const panel = run.world.interactions.find((i) => i.id === "exit");
    panel.signal.color.set(LIVE);
    if (quiet) return;
    sound.tone(1024, 0.27, 0.12);
    sound.tone(1024, 0.28, 0.1, "sine", 1024, 0.3);
  }
  ambience() {
    const { run, sound } = this,
      t = run.time;
    if (run.world.alarm && t >= (this.nextAlarm || 0)) {
      sound.tone(680, 0.36, 0.038, "sine", 640);
      this.nextAlarm = t + 2;
    }
    this.body.held = this.grappler;
    run.world.dark = !run.world.power && t > run.world.tripAt + 0.87;
  }
  // ---------- the same building, in several pages ----------
  /** Times travel as ages: every page has a clock of its own. */
  snapshot() {
    const { run } = this,
      { world: w, time: t } = run,
      used = (id) => (w.interactions.find((i) => i.id === id)?.used ? 1 : 0),
      age = (at) =>
        Number.isFinite(at) && at <= t ? +(t - at).toFixed(2) : -1;
    return {
      id: "ward",
      revision: 1,
      data: [
        used("A"),
        used("B"),
        this.key ? 1 : 0,
        w.liveWing + 1,
        this.key ? +Math.max(0, this.exitTime - t).toFixed(2) : -1,
        bits(w.shutters, ({ obstacle }) => obstacle.active),
        w.bulkhead.obstacle.active === false ? 1 : 0,
        +Math.max(0, w.outageUntil - t).toFixed(2),
        age(w.knockAt),
        age(w.tripAt),
        this.patientId || 0,
      ],
    };
  }
  /** What the host says of the building. Late to come in, nothing sounds. */
  applySnapshot(state) {
    if (state?.id !== "ward" || state.data.length < 11) return;
    const { run, sound } = this,
      { world: w, time: t } = run,
      quiet = !this.synced,
      item = (id) => w.interactions.find((i) => i.id === id);
    this.synced = true;
    const [a, b, key, wing, exitIn, shut, open, outage, knock, trip, patient] =
      state.data;
    this.patientId = patient || undefined;
    w.liveWing = wing - 1;
    for (const [id, used] of [
      ["A", a],
      ["B", b],
    ]) {
      const i = item(id);
      if (!used || i.used) continue;
      i.used = true;
      i.signal.color.set(LIVE);
      if (!quiet) this.howl();
    }
    this.circuits = a + b;
    if (outage) w.outageUntil = t + outage;
    let moved = false;
    w.shutters.forEach(({ obstacle }, n) => {
      const active = !!(shut & (1 << n));
      if (active === obstacle.active) return;
      obstacle.active = active;
      moved = true;
    });
    if (moved && !quiet) this.slam();
    if (open) w.bulkhead.obstacle.active = false;
    if (key) {
      // Two clocks a breath apart: only a real difference counts.
      const exitTime = t + exitIn;
      if (!(Math.abs(exitTime - this.exitTime) < 0.4)) this.exitTime = exitTime;
      if (!this.key) {
        this.key = true;
        w.alarm = exitIn > 0;
        const i = item("key");
        i.used = true;
        i.card.visible = false;
        i.signal.level = 0.04;
        const breach = w.breach?.();
        if (breach && !quiet) {
          sound.horde?.play("fall", { position: breach, gain: 1.2, rate: 0.6 });
          sound.noise(0.5, 0.42, 900);
          this.howl();
        }
        if (!exitIn) this.unlock(quiet);
      } else if (w.alarm && !exitIn) this.unlock(quiet);
    }
    if (knock >= 0 && w.knockAt === -Infinity) {
      w.knockAt = t - knock;
      if (!quiet) this.knock();
    }
    if (trip >= 0 && w.tripAt === Infinity) {
      w.tripAt = t - trip;
      this.firstRun = false;
      if (quiet) this.tripStep = 3;
    }
  }
  /** The part of update() that a guest plays: what is seen and heard. */
  follow() {
    this.trip();
    this.ambience();
  }
  /** The host has left: this page goes on with the building as it stands. */
  takeOver() {
    const { run } = this,
      { world: w, time: t } = run;
    this.settled = true;
    this.firstRun = w.tripAt === Infinity;
    this.holds = new Map();
    this.grappler = null;
    this.nextPounce = t + 2;
    this.nextSpawn = t + 5;
    this.noiseUntil = 0;
    this.queue = this.firstRun ? ["runner", "walker"] : [];
    this.shots = run.player.shots;
    if (this.circuits === 2 && w.bulkhead.obstacle.active !== false)
      this.unlockTime = t + 0.5;
    for (const e of run.enemies) {
      e.stalking = false;
      e.heardShots = run.player.shots;
      if (e.prone) {
        e.riseAt = e.lying > 0 ? e.age : Infinity;
        e.awake = false;
      } else e.awake = true;
    }
    if (this.circuits) this.lockdown();
    this.commands.updateNavigation(true);
  }
  /** Back among the others, after somebody else has taken the run over. */
  giveUp() {
    this.holds = new Map();
    this.grappler = null;
    this.unlockTime = Infinity;
    this.shuttersPending = false;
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
