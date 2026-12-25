import { RELIQUARY, reliquaryCycle } from "../content/reliquary.js";
import { WEAPONS } from "../content/weapons.js";
import {
  animateDeath,
  climbDirt,
  corpseBlood,
  deathDuration,
  emergenceDirt,
  presentEnemyIntent,
  updateEnemyVisibility,
} from "../game/enemy-presentation.js";
import * as T from "three";
import {
  zombieModel,
  animateZombie,
  releaseZombie,
  destroyZombieHead,
} from "../creatures.js";
import { setSurfaceQuality } from "../surfaces.js";
import { disposeModel } from "../resources.js";
import { createBile, flyBile } from "../effects/bile.js";
import {
  clank,
  createGrenade,
  flyGrenade,
  followGrenade,
  fuseSmoke,
} from "../effects/grenade.js";
import { LIFE } from "../content/drops.js";
import { createPickup } from "../maps/drops.js";
import {
  enemyActionFromSnapshot,
  enemyActionPresentation,
  enemySpeed,
  enemyVariation,
  isWaveCleanup,
  riseRate,
} from "../game/enemy-actions.js";
import {
  arrive,
  climbFrom,
  climbOut,
  lie,
  riseProgress,
} from "../game/arrival.js";
import { hordeGait } from "../content/horde.js";
import { FLAT, levelUnder } from "../ground.js";
import { crippleEnemy, severArm, tearJaw } from "../game/crawlers.js";
import { LIMBS } from "../horde/dismember.js";
import {
  canVault,
  vaultCrossing,
  vaultHeight,
  vaultPhase,
  vaultWorld,
} from "../game/vaulting.js";
const PICKUP_TYPES = ["health", "ammo", "double", "insta"];
/** Seconds by which the pictures of a guest trail what the host has sent. */
const RENDER_DELAY = 0.1;
export class WorldReplica {
  constructor(
    context,
    { id, remoteEnemies, remotePickups, remoteProjectiles },
    commands,
  ) {
    Object.assign(this, {
      context,
      id,
      remoteEnemies,
      remotePickups,
      remoteProjectiles,
      commands,
    });
    /** Grenades of one's own that the host has not shown yet. */
    this.launched = [];
    /** The highest number seen of each: whoever takes over counts on. */
    this.highest = { e: 0, k: 0, j: 0 };
  }
  /** A grenade just thrown here flies at once; the host then takes it over. */
  launch(position, velocity, quaternion) {
    const mesh = createGrenade();
    mesh.position.copy(position);
    mesh.quaternion.copy(quaternion);
    this.context.view.scene.add(mesh);
    const thrown = {
      mesh,
      velocity: velocity.clone(),
      start: position.clone(),
      age: 0,
    };
    this.launched.push(thrown);
    return thrown;
  }
  /** The one a new grenade of the host stands for: it left from the same place. */
  recognize(x, y, z) {
    const i = this.launched.findIndex(
      ({ start }) => Math.hypot(x - start.x, y - start.y, z - start.z) < 1.8,
    );
    if (i < 0) return null;
    const [p] = this.launched.splice(i, 1);
    p.target = new T.Vector3(x, y, z);
    p.lead = p.mesh.position.clone().sub(p.target);
    return p;
  }
  updateGrenades(dt) {
    const { run, view, sound } = this.context,
      smoke = view.combatEffects?.smoke;
    for (const p of [...this.launched, ...this.remoteProjectiles.values()]) {
      if (!p.start && !p.target) continue;
      const fly = p.target ? followGrenade : flyGrenade;
      const knock = fly(p, dt, run.world, view);
      clank(sound, p.mesh.position, knock);
      fuseSmoke(p, dt, smoke);
    }
    // The host never heard of it.
    this.launched = this.launched.filter((p) => {
      p.age += dt;
      if (p.age < 1) return true;
      this.discard(p);
      return false;
    });
  }
  /** Another player simulates the run from here on: their clock is not this. */
  rebase() {
    this.renderTime = this.latestTime = undefined;
    for (const e of this.remoteEnemies.values()) {
      e.samples = [];
      e.removeAt = undefined;
      e.action = e.intent = null;
    }
    this.clearProjectiles();
  }
  clearProjectiles() {
    for (const p of [...this.launched, ...this.remoteProjectiles.values()])
      this.discard(p);
    this.launched = [];
    this.remoteProjectiles.clear();
  }
  discard({ mesh }) {
    this.context.view.scene.remove(mesh);
    disposeModel(mesh);
  }
  apply(s) {
    const g = this.context;
    const time = s.time ?? g.run.time;
    for (const list of ["e", "k", "j"])
      for (const [id] of s[list])
        if (id > this.highest[list]) this.highest[list] = id;
    this.latestTime = time;
    this.renderTime ??= time - RENDER_DELAY;
    if (s.wave !== g.run.wave) g.run.wave = s.wave;
    g.run.phase = s.phase;
    g.run.phaseTimer = s.timer;
    g.run.remaining = s.remaining;
    if (s.power && !g.run.world.power) {
      g.run.world.setPower();
      g.sound.powerOn();
    }
    s.doors.forEach(([id, open]) => {
      const door = g.run.world.doors.find((door) => door.id === id);
      if (open && door && !door.open) g.run.world.openDoor(door);
    });
    const mission = g.run.world.definition?.mission ? g.run.mapGameplay : null;
    g.run.mapGameplay?.applySnapshot(s.mapState);
    const lying = new Map(s.l || []);
    this.grips = new Set((s.g || []).map(([id]) => id));
    const box = g.run.world.interactions.find((i) => i.kind === "box");
    if (box && s.box) {
      const [busy, offered, display] = s.box;
      const wasBusy = box.busy,
        previousOffer = box.offered,
        previousCycle = box.cycle;
      const previousSecond = Math.ceil(box.offerTimer || 0);
      const distance = box.position.distanceTo(g.run.player.position);
      const gain = Math.max(0, 1 - distance / 22) ** 2;
      const cue = (name, id = offered) =>
        g.sound.reliquary?.(name, gain, WEAPONS[id]?.rarity, box.cycle);
      const [timer, offerTimer, sequence, outcome] = s.relic || [
        busy && !offered ? RELIQUARY.drawDuration : 0,
        offered ? RELIQUARY.offerDuration : 0,
        0,
        0,
      ];
      const newDraw = busy && (!wasBusy || sequence !== box.sequence);
      Object.assign(box, {
        busy: !!busy,
        offered,
        timer,
        offerTimer,
        sequence,
        outcome,
      });
      box.cycle = reliquaryCycle(RELIQUARY.drawDuration - timer);
      if (newDraw) cue("open");
      else if (
        busy &&
        !offered &&
        box.cycle >= 0 &&
        previousCycle !== box.cycle
      )
        cue("tick");
      if (offered && (newDraw || offered !== previousOffer)) cue("reveal");
      if (
        offered &&
        offerTimer > 0 &&
        offerTimer <= 5 &&
        Math.ceil(offerTimer) !== previousSecond
      )
        cue("warning");
      if (wasBusy && !busy)
        cue(outcome === 1 ? "take" : "expire", previousOffer);
      if (display && box.display?.userData.weaponId !== display)
        g.run.world.showBoxWeapon(display);
      else if (!display && box.display) {
        box.display.removeFromParent();
        box.display = null;
      }
    }
    g.run.extraction = s.extraction >= 0;
    g.run.extractionTimer = Math.max(0, s.extraction);
    // players
    for (const row of s.p) {
      const [id, x, y, z, yaw, pitch, w, l, hp, mhp, f, points, grenades] = row;
      if (id === this.id) continue;
      const p = this.commands.ensurePlayer(id);
      this.commands.applyPlayerState(p, {
        x,
        y,
        z,
        yaw,
        pitch,
        w,
        l,
        hp,
        mhp,
        f,
        points,
        grenades,
      });
    }
    // enemies
    const seen = new Set();
    const crawlers = new Set(s.c || []);
    const cuts = new Map(s.x || []);
    const leaps = new Set((s.lp || []).map(([id, seq]) => `${id}:${seq}`));
    const intents = new Map(
      (s.ai || []).map(([id, role, sequence, since]) => [
        id,
        { role, sequence, since },
      ]),
    );
    for (const row of s.e) {
      const [
        id,
        typeIndex,
        x,
        z,
        yaw,
        hp,
        dead,
        ,
        headGone,
        ,
        maxHealth,
        actionCode,
        actionStart,
        actionSequence,
        targetYaw,
        staggerUntil,
      ] = row;
      seen.add(id);
      let e = this.remoteEnemies.get(id);
      if (!e) {
        const type = typeIndex;
        const variation = enemyVariation(id);
        const model = zombieModel(
          type,
          g.run.touch || g.run.settings.quality === "low" ? "lite" : "full",
          id,
          mission?.cast?.(type, id),
        );
        setSurfaceQuality(model, g.run.settings.quality);
        model.position.set(x, 0, z);
        model.rotation.y = yaw;
        g.view.scene.add(model);
        const gait = hordeGait(type, id, g.run.wave);
        e = {
          id,
          model,
          type,
          health: hp,
          maxHealth: maxHealth || hp,
          dead: false,
          deathTime: 2.4,
          stagger: 0,
          age: 0,
          seed: variation * 12,
          tx: x,
          tz: z,
          tyaw: yaw,
          attacking: false,
          speed: 0,
          remote: true,
          samples: [],
          speedFactor: gait.factor,
          gait: gait.gait,
        };
        // A mission says who lies on its floor. Elsewhere, those already up
        // when this survivor joined do not rise again.
        if (mission) {
          mission.pose(e);
          if (lying.has(id)) {
            lie(e, Infinity);
            mission.pose(e);
          }
        } else if (this.joined) arrive(e, g.run.world || {});
        this.remoteEnemies.set(id, e);
        g.run.enemies.push(e);
      }
      e.tx = x;
      e.tz = z;
      e.tyaw = yaw;
      e.action = enemyActionFromSnapshot(
        actionCode,
        actionStart,
        actionSequence,
        leaps.has(`${id}:${actionSequence}`),
      );
      e.samples.push({
        time,
        x,
        z,
        yaw,
        targetYaw,
        action: e.action,
        staggerUntil,
        dead: !!dead,
        headGone: !!headGone,
        crawler: crawlers.has(id),
        cuts: cuts.get(id) || 0,
        intent: intents.get(id) || null,
      });
      if (e.samples.length > 8) e.samples.shift();
      e.health = hp;
      e.removeAt = undefined;
      if (mission && e.prone) {
        e.lying = lying.get(id) ?? 1;
        e.awake = !lying.has(id);
        if (e.awake) e.prone = false;
      }
    }
    if (mission) {
      const held = (s.g || []).find(([, player]) => player === this.id);
      mission.grappler = held ? this.remoteEnemies.get(held[0]) || null : null;
    }
    this.joined = true;
    for (const [id, e] of this.remoteEnemies)
      if (!seen.has(id)) e.removeAt ??= time;
    // pickups
    const pickupsSeen = new Set();
    for (const [id, typeIndex, x, z] of s.k) {
      pickupsSeen.add(id);
      if (!this.remotePickups.has(id)) {
        const type = PICKUP_TYPES[typeIndex] || "health";
        const model = createPickup(g.run.world, type, id, { x, z });
        g.view.scene.add(model);
        this.remotePickups.set(id, { mesh: model, type });
      }
    }
    for (const [id, p] of this.remotePickups)
      if (!pickupsSeen.has(id)) {
        const { born } = p.mesh.userData.pickup;
        g.commands.release(p.mesh, g.run.time - born > LIFE - 0.6);
        this.remotePickups.delete(id);
      }
    // projectiles
    const projSeen = new Set();
    for (const [id, kind, x, y, z] of s.j) {
      projSeen.add(id);
      let p = this.remoteProjectiles.get(id);
      if (!p && kind === 0) {
        p = this.recognize(x, y, z);
        if (p) this.remoteProjectiles.set(id, p);
      }
      if (!p) {
        const model = kind === 0 ? createGrenade() : createBile();
        model.position.set(x, y, z);
        model.visible = kind === 0;
        g.view.scene.add(model);
        p =
          kind === 0
            ? {
                mesh: model,
                target: new T.Vector3(x, y, z),
                velocity: new T.Vector3(),
              }
            : {
                mesh: model,
                bornAt: time,
                samples: [],
                velocity: new T.Vector3(),
              };
        this.remoteProjectiles.set(id, p);
      }
      if (p.target) {
        p.target.set(x, y, z);
        continue;
      }
      p.samples.push({ time, x, y, z });
      if (p.samples.length > 8) p.samples.shift();
      p.removeAt = undefined;
    }
    for (const [id, p] of this.remoteProjectiles)
      if (!projSeen.has(id)) {
        if (p.target) {
          this.discard(p);
          this.remoteProjectiles.delete(id);
        } else p.removeAt ??= time;
      }
  }
  updateRemoteEnemies(dt) {
    const g = this.context;
    this.step = dt;
    if (this.renderTime !== undefined) {
      const drift = this.latestTime - RENDER_DELAY - this.renderTime;
      // Slow hosts must slow this clock too, never rewind an already shown
      // pose. A long interruption may require a forward resynchronization.
      if (drift > 0.5) this.renderTime = this.latestTime - RENDER_DELAY;
      else this.renderTime += dt * T.MathUtils.clamp(1 + drift * 8, 0, 1.5);
    }
    const clock = this.renderTime ?? g.run.time;
    const removed = [];
    const cleanup = isWaveCleanup(g.run);
    const { ground = FLAT } = g.run.world || {};
    for (const e of g.run.enemies) {
      e.hurrying = cleanup;
      e.age += dt;
      if (e.dead) {
        animateDeath(e, dt, ground);
        corpseBlood(e, g.view, ground);
        if (e.deathTime <= 0) e.model.visible = false;
        if (e.removeAt <= clock && e.deathTime <= 0) removed.push(e);
        continue;
      }
      if (e.removeAt <= clock) {
        removed.push(e);
        continue;
      }
      const level = levelUnder(e, ground, e.model.position, dt);
      e.model.position.y = Math.min(
        level,
        e.model.position.y + dt * riseRate(e.model),
      );
      emergenceDirt(e, g.view);
      e.stagger -= dt;
      const m = e.model,
        bx = m.position.x,
        bz = m.position.z;
      const samples = e.samples;
      while (samples.length > 2 && samples[1].time <= this.renderTime)
        samples.shift();
      const a = samples[0],
        b = samples[1] || a;
      const mix =
        a && b.time > a.time
          ? T.MathUtils.clamp(
              (this.renderTime - a.time) / (b.time - a.time),
              0,
              1,
            )
          : 1;
      m.position.x = a ? T.MathUtils.lerp(a.x, b.x, mix) : e.tx;
      m.position.z = a ? T.MathUtils.lerp(a.z, b.z, mix) : e.tz;
      const bodyYaw = a
        ? a.yaw +
          Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * mix
        : e.tyaw;
      let delta = bodyYaw - m.rotation.y;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      // Host turns are already gradual. Interpolate once, without adding a
      // second facing lag that makes the body crabwalk around a corner.
      m.rotation.y += delta;
      const moved = Math.hypot(m.position.x - bx, m.position.z - bz);
      e.speed = T.MathUtils.damp(e.speed, dt > 0 ? moved / dt : 0, 8, dt);
      e.velocityX = dt > 0 ? (m.position.x - bx) / dt : 0;
      e.velocityZ = dt > 0 ? (m.position.z - bz) / dt : 0;
      e.turnRate = dt > 0 ? delta / dt : 0;
      const actionState =
        b?.action && b.action.startTime <= clock ? b.action : a?.action;
      const observation = b?.time <= clock ? b : a?.time <= clock ? a : null;
      e.intent = observation?.intent || null;
      presentEnemyIntent(e, clock);
      const motion = enemyActionPresentation(
        actionState,
        clock,
        e.type,
        e.id,
        (e.motion ||= {}),
      );
      e.attacking = motion.action !== "none";
      const staggerUntil =
        b?.staggerUntil && b.staggerUntil - 0.16 <= clock
          ? b.staggerUntil
          : a?.staggerUntil || 0;
      e.stagger = Math.max(e.stagger, Math.min(0.16, staggerUntil - clock));
      const lookA = a?.targetYaw ?? a?.yaw ?? bodyYaw;
      const lookB = b?.targetYaw ?? b?.yaw ?? bodyYaw;
      e.targetYaw =
        lookA +
        Math.atan2(Math.sin(lookB - lookA), Math.cos(lookB - lookA)) * mix;
      motion.dt = dt;
      motion.velocityX = e.velocityX;
      motion.velocityZ = e.velocityZ;
      motion.targetYaw = e.targetYaw;
      motion.turnRate = e.turnRate;
      motion.clock = clock;
      const climb = this.climb(e, ground);
      motion.isGrounded = climb !== null || m.position.y >= level - 0.001;
      motion.ground = ground;
      motion.ward = !!g.run.world?.definition?.mission;
      motion.gripping = !!this.grips?.has(e.id);
      motion.expectedSpeed = enemySpeed(e, g.run.wave);
      motion.hurrying = e.hurrying;
      motion.viewer = g.view?.camera?.position;
      // Crossing a low obstacle: derived from the position, as on the host.
      if (g.run.world) vaultWorld(g.run.world);
      const over =
        g.run.world && canVault(e) && motion.isGrounded && climb === null
          ? vaultCrossing(
              m.position.x,
              m.position.z,
              g.run.world.obstacles || [],
            )
          : null;
      if (motion.isGrounded && climb === null)
        m.position.y = Math.max(level, vaultHeight(over));
      motion.vault = climb ?? vaultPhase(over, e.velocityX, e.velocityZ);
      const d = Math.hypot(
        m.position.x - g.run.player.position.x,
        m.position.z - g.run.player.position.z,
      );
      if (g.run.time >= (e.nextDetailCheck || 0)) {
        e.nextDetailCheck = g.run.time + 0.4;
        g.commands.applyDetail(e, d);
      }
      // The host has moved it: whatever this clock says, it is up.
      if (e.prone && Math.hypot(e.tx - m.position.x, e.tz - m.position.z) > 0.2)
        e.prone = false;
      if (e.prone)
        animateZombie(m, clock, 0, false, 0, {
          dt,
          patient:
            e.lying === undefined
              ? riseProgress(e)
              : (e.shownRise = T.MathUtils.damp(
                  e.shownRise ?? e.lying,
                  e.lying,
                  12,
                  dt,
                )),
          getup: e.getup,
        });
      else
        animateZombie(
          m,
          clock + e.seed,
          e.speed / 1.65,
          e.attacking,
          Math.min(0.16, e.stagger),
          motion,
        );
      updateEnemyVisibility(e, clock, d);
      // Flags are observations, just like positions: a future snapshot must
      // not interrupt a swing whose contact has not yet been presented.
      if (observation?.headGone && !m.userData.headDestroyed) {
        const at = new T.Vector3();
        destroyZombieHead(m, at);
        g.view.combatEffects.blood.hit(at, new T.Vector3(0, 1, 0), true);
        const near = g.view.camera
          ? at.distanceTo(g.view.camera.position)
          : Infinity;
        if (near < 3.2)
          g.emit?.("gore", { strength: Math.min(1, 1.25 - near / 3.2) });
      }
      if (observation?.crawler && !e.crawler) crippleEnemy(e, g.view, clock);
      // Arms torn by the host: replay each new cut in order (elbow first).
      const missing = (observation?.cuts || 0) & ~(m.userData.cuts || 0);
      if (missing) {
        for (const key of ["forearmL", "armL", "forearmR", "armR"])
          if (missing & LIMBS[key].bit)
            severArm(e, key.slice(-1), key.startsWith("arm"), g.view);
        if (missing & LIMBS.jaw.bit) tearJaw(e, g.view);
      }
      if (observation?.dead) {
        e.dead = true;
        e.attacking = false;
        e.deathTime = deathDuration(e);
        e.fallSide = enemyVariation(e.id) < 0.5 ? -1 : 1;
      }
    }
    // Wait for both the host's removal observation and the complete local
    // collapse. Packet quantization must not shorten the corpse's lifetime.
    for (const e of removed) {
      g.view.scene.remove(e.model);
      releaseZombie(e.model);
      this.remoteEnemies.delete(e.id);
    }
    if (removed.length)
      g.run.enemies = g.run.enemies.filter((e) => !removed.includes(e));
    this.updateRemoteProjectiles(clock);
  }
  /**
   * Phase of the climb of a body out of an open grave, or null. Nobody else is
   * ever met inside one, so its place alone tells.
   */
  climb(e, ground) {
    const { x, z } = e.model.position;
    if (!e.climb) {
      const pit = ground.pitAt(x, z, -0.05);
      if (!pit) return null;
      e.climb = climbFrom(pit, e, this.context.run.world.obstacles);
    } else if (
      Math.hypot(e.tx - e.climb.to.x, e.tz - e.climb.to.z) > 1.4 &&
      !ground.pitAt(e.tx, e.tz, 0.1)
    )
      e.climb = null;
    const phase = climbOut(e, RENDER_DELAY);
    if (phase !== null) climbDirt(e, this.context.view);
    return phase;
  }
  updateRemoteProjectiles(clock = this.renderTime) {
    if (!this.remoteProjectiles) return;
    for (const [id, p] of this.remoteProjectiles) {
      if (p.target) continue;
      if (p.removeAt <= clock) {
        if (p.mesh.visible)
          this.context.view.combatEffects?.splatter(
            p.mesh.position,
            p.velocity,
          );
        this.context.view.scene.remove(p.mesh);
        disposeModel(p.mesh);
        this.remoteProjectiles.delete(id);
        continue;
      }
      p.mesh.visible = clock >= p.bornAt;
      if (!p.mesh.visible) continue;
      while (p.samples.length > 2 && p.samples[1].time <= clock)
        p.samples.shift();
      const a = p.samples[0],
        b = p.samples[1] || a;
      const mix =
        b.time > a.time
          ? T.MathUtils.clamp((clock - a.time) / (b.time - a.time), 0, 1)
          : 1;
      p.mesh.position.set(
        T.MathUtils.lerp(a.x, b.x, mix),
        T.MathUtils.lerp(a.y, b.y, mix),
        T.MathUtils.lerp(a.z, b.z, mix),
      );
      if (b.time > a.time)
        p.velocity
          .set(b.x - a.x, b.y - a.y, b.z - a.z)
          .divideScalar(b.time - a.time);
      flyBile(p.mesh, p.velocity, clock);
      this.context.view.combatEffects?.trail(p, this.step || 0);
    }
  }
}
