import { WorldReplica } from "./network/replica.js";
import { TeammateView } from "./network/teammates.js";
import { snapshot } from "./network/snapshot.js";
import { Rescue } from "./network/rescue.js";
import { keepKit, recallKit } from "./network/kit.js";

import {
  HOST_EVENTS,
  PLAYER_FLAGS as FLAGS,
  PEER_EVENTS,
  validEvent,
  validPlayer,
  validSnapshot,
} from "../server/protocol.js";

// Co-op session on top of the relay. The host runs the simulation the solo
// game already has and streams compact snapshots; peers own their movement,
// aim and health, detect their own hits and ask the host to apply them.
import * as T from "three";
import { animatePickup } from "./maps/drops.js";
import { LIFE } from "./content/drops.js";
import { REMEDY } from "./content/services.js";
import { beginAssaultWave } from "./game/assault-director.js";
import { deathDuration } from "./game/enemy-presentation.js";
import { armed, aside, running } from "./game/condition.js";
import { EYES, sunken } from "./game/footing.js";
import { aimHeld, fireHeld } from "./game/input.js";
import { releaseZombie } from "./creatures.js";

import { ENEMIES, WEAPONS } from "./config.js";
import { canStand, Navigation } from "./logic.js";

import { disposeModel } from "./resources.js";

const SNAPSHOT_INTERVAL = 1 / 20;
const MAX_DAMAGE_PRESENTATION_DELAY = 0.4;
/** Seconds a purchase may stay unanswered before another one is allowed. */
const PURCHASE_PATIENCE = 4;
/** Seconds during which somebody who was standing may still come back. */
const GRACE = 25;
/** The same, when they are only behind their menu. */
const PATIENCE = 90;
const KIT_INTERVAL = 2;

/** The others are gone, or never came: loading again would change nothing. */
const failure = (code) =>
  Object.assign(new Error(code), { name: "SessionError" });

export class Session {
  constructor(net, { hostId, players, runId = net.room?.run }) {
    this.net = net;
    this.runId = runId;
    this.nextRequest = 1;
    /** The last purchase answered, whichever way. */
    this.settled = 0;
    this.kitTimer = KIT_INTERVAL;
    /** In the run, not on the way in. */
    this.entered = false;
    this.pendingPurchase = null;
    this.pendingDamage = [];
    /** Everybody in the run has their menu open: the world waits. */
    this.frozen = false;
    /** Since when nobody who still stands is at the controls. */
    this.unmannedAt = undefined;
    this.id = net.id;
    this.hostId = hostId;
    this.host = hostId === net.id;
    this.peer = !this.host;
    this.roster = new Map(players.map((p) => [p.id, p.name]));
    /** Their place around the table: it gives the colour. */
    this.seats = new Map(players.map((p, i) => [p.id, p.seat ?? i]));
    this.players = new Map(); // remote players (everyone but me)
    this.fields = new Map(); // host: flow fields per player id
    this.remoteEnemies = new Map(); // peer: enemy id → entry in game.enemies
    this.remotePickups = new Map();
    this.remoteProjectiles = new Map();
    this.snapshotTimer = 0;
    this.inputTimer = 0;
    /** Pictures of the world sent so far. */
    this.tick = 0;
    this.lastSnapshotTick = -1;
    this.unsubscribe = [];
    this.context = null;
    this.ended = false;
  }
  attach(game) {
    this.context = game;
    this.net.run = this.runId;
    if (this.net.room) this.lead(this.net.room.host);
    this.rescue = new Rescue(this);
    this.teammates = new TeammateView(
      game,
      this.roster,
      this.players,
      this.seats,
    );
    this.replica = new WorldReplica(
      game,
      {
        id: this.id,
        remoteEnemies: this.remoteEnemies,
        remotePickups: this.remotePickups,
        remoteProjectiles: this.remoteProjectiles,
      },
      {
        ensurePlayer: (...args) => this.ensurePlayer(...args),
        applyPlayerState: (...args) => this.applyPlayerState(...args),
      },
    );
    const on = (type, handler) =>
      this.unsubscribe.push(this.net.on(type, handler));
    on("state", (m) => this.peer && this.applySnapshot(m));
    on("stop", () => {
      this.pendingDamage.length = 0;
      this.context?.commands.sessionLost();
    });
    on("ev", (m) => this.onEvent(m));
    on("left", (m) => this.onLeft(m));
    on("out", (m) => this.onLeft(m));
    on("close", () => this.onClose());
    on("last", (m) => m.run === this.runId && this.openOn(m.state));
    on("host", (m) => m.run === this.runId && this.changeHost(m.id));
    on("room", (m) => this.onRoom(m));
    on("joined", (m) => m.run === this.runId && this.onJoined(m));
    on("away", (m) => this.onAway(m, true));
    on("back", (m) => this.onAway(m, false));
    on("interrupted", () => this.tellLink(true));
    on("resumed", (m) => this.onResumed(m));
    for (const [id, name] of this.roster)
      if (id !== this.id) this.ensurePlayer(id, name);
  }
  detach() {
    this.cancelReady?.();
    this.tellLink(false);
    // The others go on: the seat stays, only the run is left.
    if (this.context) this.net.out?.(this.runId);
    if (this.net.run === this.runId) this.net.run = 0;
    this.pendingDamage.length = 0;
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    for (const p of this.players.values()) this.removePlayerModel(p);
    this.players.clear();
    this.remoteEnemies.clear();
    for (const p of this.remotePickups.values()) {
      this.context.view.scene.remove(p.mesh);
      disposeModel(p.mesh);
    }
    this.remotePickups.clear();
    for (const p of [
      ...this.remoteProjectiles.values(),
      ...(this.replica?.launched ?? []),
    ]) {
      this.context.view.scene.remove(p.mesh);
      disposeModel(p.mesh);
    }
    this.remoteProjectiles.clear();
    this.fields.clear();
  }
  // ---------- roster ----------
  ensurePlayer(id, name) {
    if (this.players.has(id)) return this.players.get(id);
    const p = {
      id,
      name: name || this.roster.get(id) || "Survivant",
      model: null,
      label: null,
      gun: null,
      points: 650,
      grenades: 3,
      lastRequest: 0,
      lastGrenade: -Infinity,
      x: 0,
      y: 1.7,
      z: 0,
      yaw: 0,
      pitch: 0,
      tx: 0,
      ty: 1.7,
      tz: 0,
      tyaw: 0,
      speed: 0,
      weapon: "vigil",
      level: 0,
      health: 100,
      maxHealth: 100,
      flags: 0,
      seen: -1,
      seed: Math.random() * 10,
    };
    this.players.set(id, p);
    return p;
  }
  ensurePlayerModel(...args) {
    this.teammates.ensurePlayerModel(...args);
  }
  removePlayerModel(...args) {
    this.teammates.removePlayerModel(...args);
  }
  // Positions of every player (me first), for targeting and pickups.
  everyone() {
    const g = this.context;
    const list = [
      {
        id: this.id,
        position: g.run.player.position,
        alive:
          !g.run.downed &&
          !g.run.burial &&
          g.run.player.health > 0 &&
          !aside(g.run),
        local: true,
        crouched: g.run.player.crouched,
        sprinting: g.run.player.sprinting,
      },
    ];
    for (const p of this.players.values())
      list.push({
        id: p.id,
        position: new T.Vector3(p.tx, p.ty, p.tz),
        alive: this.standing(p) && !this.absent(p) && !sunken(p.ty),
        local: false,
        yaw: p.tyaw,
        pitch: p.pitch,
        crouched: !!(p.flags & FLAGS.CROUCH),
        sprinting: !!(p.flags & FLAGS.SPRINT),
        firing: !!(p.flags & FLAGS.FIRING),
        light: !!(p.flags & FLAGS.LIGHT),
      });
    return list;
  }
  nearest(position) {
    let best = null,
      bestDistance = Infinity;
    for (const p of this.everyone()) {
      if (!p.alive) continue;
      const d = Math.hypot(
        p.position.x - position.x,
        p.position.z - position.z,
      );
      if (d < bestDistance) {
        bestDistance = d;
        best = p;
      }
    }
    return best;
  }
  field(id, large) {
    const g = this.context;
    if (id === this.id) return large ? g.run.largeNavigation : g.run.navigation;
    if (!this.fields.has(id))
      this.fields.set(id, {
        small: new Navigation(
          g.run.world.obstacles,
          g.run.navigation.size,
          1,
          g.run.navigation.clearance,
        ),
        large: new Navigation(
          g.run.world.obstacles,
          g.run.largeNavigation.size,
          1,
          g.run.largeNavigation.clearance,
        ),
      });
    const f = this.fields.get(id);
    return large ? f.large : f.small;
  }
  updateFields(rebuild) {
    for (const p of this.players.values()) {
      if (!p.model) continue;
      for (const field of [this.field(p.id, false), this.field(p.id, true)]) {
        if (rebuild) field.rebuild();
        field.update(p.tx, p.tz, Math.max(0, p.ty - EYES));
      }
    }
  }
  standing(p) {
    return !(p.flags & FLAGS.DOWN) && p.health > 0;
  }
  /** Cut off: nothing comes from them any more. */
  lost(p) {
    const { AWAY, PAUSED } = FLAGS;
    return !!p.away || (p.flags & (AWAY | PAUSED)) === AWAY;
  }
  /** Nobody at the controls: cut off, or behind their menu for a while. */
  absent(p) {
    return !!p.away || !!(p.flags & FLAGS.AWAY);
  }
  /** Follows whether somebody who stands is at the controls. */
  watch() {
    const { run } = this.context;
    const manned =
      (run.state !== "paused" && !run.downed && run.player.health > 0) ||
      [...this.players.values()].some(
        (p) => this.standing(p) && !this.lost(p) && !(p.flags & FLAGS.PAUSED),
      );
    if (manned) this.unmannedAt = undefined;
    else this.unmannedAt ??= run.time;
  }
  get unmanned() {
    return this.unmannedAt === undefined
      ? 0
      : this.context.run.time - this.unmannedAt;
  }
  /** Nobody is left to stand up to the horde: it comes for idle bodies. */
  get deserted() {
    return this.unmanned >= GRACE;
  }
  /** Lost for good, unless somebody who was standing may still come back. */
  allDown() {
    const { run } = this.context;
    this.watch();
    const upright = [...this.players.values()].filter((p) => this.standing(p));
    // Behind their menu, their teammates call them back for a while.
    const waited =
      (!run.downed && run.player.health > 0) ||
      upright.some((p) => !this.lost(p));
    if (!waited && !upright.length) return true;
    return this.unmanned >= (waited ? PATIENCE : GRACE);
  }
  // ---------- pause ----------
  /** Whoever is in the run and has not opened their menu. */
  playing() {
    const { run } = this.context;
    const mates = [...this.players.values()]
      .filter((p) => !this.lost(p) && !(p.flags & FLAGS.PAUSED))
      .map((p) => ({ name: p.name, down: !this.standing(p) }));
    if (run.state !== "paused")
      mates.unshift({ name: this.roster.get(this.id), down: !!run.downed });
    return mates;
  }
  /**
   * Somebody has opened or closed their menu. The host alone decides whether
   * the world waits; the others read it in the snapshots.
   */
  judge() {
    const g = this.context;
    if (!this.host || !g?.run.world || this.ended) return;
    const frozen = this.entered && !this.playing().length;
    if (frozen === this.frozen) return;
    this.frozen = frozen;
    // The last picture says so: nothing more will come until somebody is back.
    if (frozen) this.net.relay("all", this.snapshot());
    g.commands.wake();
  }
  /** This player's own menu: the others hear of it at once. */
  tellPause() {
    if (this.host) this.judge();
    else this.toHost({ k: "input", ...this.myState() });
  }
  /** A teammate opens their menu, falls or stands up: whoever waits is told. */
  notice(p, before) {
    const { PAUSED, DOWN } = FLAGS,
      changed = before ^ p.flags,
      g = this.context;
    if (!(changed & (PAUSED | DOWN))) return;
    if (changed & p.flags & PAUSED && this.entered && g.run.state === "playing")
      g.emit("toast", {
        title: `${p.name} est en pause`,
        text: "Pour vous, la partie continue.",
      });
    g.commands.tellPause();
  }
  // ---------- messaging ----------
  send(to, ev) {
    this.net.relay(to, { t: "ev", ...ev });
  }
  broadcast(ev) {
    this.net.relay("all", { t: "ev", ...ev });
  }
  toHost(ev) {
    this.net.relay("host", { t: "ev", ...ev });
  }
  // Peer → host: my hit on an enemy (damage already includes my perks).
  sendHit(enemy, damage, head, hit) {
    this.toHost({
      k: "hit",
      id: enemy.id,
      d: Math.round(damage),
      h: head ? 1 : 0,
      p: hit?.position
        ? hit.position.toArray().map((v) => +v.toFixed(2))
        : null,
      v: hit?.direction
        ? hit.direction.toArray().map((v) => +v.toFixed(3))
        : null,
    });
  }
  // ---------- per-frame ----------
  update(dt) {
    const g = this.context;
    this.watch();
    this.rescue.update(dt);
    this.updateRemotePlayers(dt);
    this.updateKit(dt);
    if (
      this.pendingPurchase?.at !== undefined &&
      g.run.time - this.pendingPurchase.at > PURCHASE_PATIENCE
    )
      this.pendingPurchase = null;
    if (this.host) {
      this.snapshotTimer -= dt;
      if (this.snapshotTimer <= 0) {
        this.snapshotTimer = Math.max(
          0,
          this.snapshotTimer + SNAPSHOT_INTERVAL,
        );
        this.net.relay("all", this.snapshot());
      }
      this.collectForPeers();
    } else {
      this.inputTimer -= dt;
      if (this.inputTimer <= 0) {
        this.inputTimer = Math.max(0, this.inputTimer + SNAPSHOT_INTERVAL);
        this.toHost({ k: "input", ...this.myState() });
      }
      // Grenades retain their immediate presentation and explosion events;
      // acid follows the zombie's delayed release pose in WorldReplica.
      this.replica.updateGrenades(dt);
      for (const p of this.remotePickups.values())
        animatePickup(p.mesh, g.run.time);
    }
  }
  myState() {
    const g = this.context,
      p = g.run.player;
    const rescueTarget = this.rescue?.intent() || 0;
    const flags =
      (p.crouched ? FLAGS.CROUCH : 0) |
      (p.sprinting ? FLAGS.SPRINT : 0) |
      (armed(g.run) && fireHeld(g.input) && g.run.shotTimer > 0
        ? FLAGS.FIRING
        : 0) |
      (g.run.downed ? FLAGS.DOWN : 0) |
      (armed(g.run) && aimHeld(g.input) && !(g.run.meleeTimer > 0)
        ? FLAGS.AIM
        : 0) |
      (g.run.eliminated ? FLAGS.DEAD : 0) |
      (rescueTarget ? FLAGS.REVIVING : 0) |
      (g.run.bodyCamera?.lightOn ? FLAGS.LIGHT : 0) |
      (g.run.state === "paused" ? FLAGS.PAUSED : 0) |
      (aside(g.run) ? FLAGS.AWAY : 0) |
      (g.run.tonic?.kind === REMEDY ? FLAGS.HEALING : 0);
    return {
      x: +p.position.x.toFixed(2),
      y: +p.position.y.toFixed(2),
      z: +p.position.z.toFixed(2),
      yaw: +g.input.yaw.toFixed(3),
      pitch: +g.input.pitch.toFixed(3),
      w: g.run.weapons[g.run.slot].id,
      points: Math.max(0, Math.floor(p.points)),
      grenades: p.grenades,
      l: g.run.weapons[g.run.slot].level || 0,
      hp: Math.round(p.health),
      mhp: p.maxHealth,
      f: flags,
      r: rescueTarget,
    };
  }
  applyInput(m) {
    if (
      !this.host ||
      !this.accepts(m) ||
      !validPlayer(m) ||
      !Object.hasOwn(WEAPONS, m.w)
    )
      return;
    const p = this.ensurePlayer(m.from);
    this.applyPlayerState(p, m);
    this.judge();
  }
  applyPlayerState(p, m) {
    if (p.seen < 0) {
      p.x = p.tx = m.x;
      p.z = p.tz = m.z;
      p.yaw = p.tyaw = m.yaw;
    }
    p.seen = this.context.run.time;
    p.tx = m.x;
    p.ty = m.y;
    p.tz = m.z;
    p.tyaw = m.yaw;
    p.pitch = m.pitch;
    p.weapon = m.w;
    p.points = m.points;
    p.grenades = m.grenades;
    p.level = m.l || 0;
    p.health = m.hp;
    p.maxHealth = m.mhp || 100;
    const before = p.flags;
    p.flags = m.f || 0;
    this.notice(p, before);
    p.rescueTarget = m.r || 0;
    // A late downed input cannot undo the host's confirmed elimination.
    if (p.flags & FLAGS.DOWN && this.rescue?.status(p.id)?.dead)
      p.flags |= FLAGS.DEAD;
    // Ignore already-in-flight downed inputs until the revived peer acknowledges.
    if (p.reviveUntil > this.context.run.time && p.flags & FLAGS.DOWN) {
      p.flags &= ~(FLAGS.DOWN | FLAGS.DEAD);
      p.health = Math.max(p.health, Math.ceil(p.maxHealth * 0.5));
    } else if (!(p.flags & FLAGS.DOWN)) p.reviveUntil = 0;
  }
  updateRemotePlayers(...args) {
    this.teammates.updateRemotePlayers(...args);
  }
  teamStatus() {
    return [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      health: p.health,
      maxHealth: p.maxHealth,
      down: !!(p.flags & FLAGS.DOWN),
      dead: !!(p.flags & FLAGS.DEAD),
      buried: this.standing(p) && sunken(p.ty),
      healing: !!(p.flags & FLAGS.HEALING),
      away: this.lost(p),
      paused: !!(p.flags & FLAGS.PAUSED) && !this.lost(p),
      rescue: this.rescue?.status(p.id),
      distance: Math.round(
        Math.hypot(
          p.tx - this.context.run.player.position.x,
          p.tz - this.context.run.player.position.z,
        ),
      ),
      weapon: WEAPONS[p.weapon]?.name || "",
    }));
  }
  // ---------- host: snapshot ----------
  /** Each picture has its own number: two may leave within one frame. */
  snapshot() {
    return snapshot(
      this.context,
      this.players,
      this.id,
      ++this.tick,
      this.myState(),
    );
  }
  // Host: hand pickups to whoever stands on them, local or remote.
  collectForPeers() {
    const g = this.context;
    for (const pickup of g.run.pickups) {
      if (pickup.life <= 0) continue;
      for (const p of this.players.values()) {
        if (!p.model || p.flags & FLAGS.DOWN || this.absent(p)) continue;
        if (
          new T.Vector3(p.tx, p.ty, p.tz).distanceTo(pickup.mesh.position) < 1.8
        ) {
          this.send(p.id, { k: "collect", type: pickup.type });
          pickup.life = 0;
          pickup.taken = true;
          break;
        }
      }
    }
  }
  // ---------- peer: apply ----------
  applySnapshot(s) {
    const g = this.context;
    if (
      !this.peer ||
      !this.accepts(s) ||
      s.from !== this.hostId ||
      !validSnapshot(s) ||
      s.e.some((row) => !Object.hasOwn(ENEMIES, row[1])) ||
      s.p.some((row) => !Object.hasOwn(WEAPONS, row[6])) ||
      s.box?.slice(1).some((id) => id !== null && !Object.hasOwn(WEAPONS, id))
    )
      return;
    if (s.n <= this.lastSnapshotTick || g.run.state === "menu" || !g.run.world)
      return;
    this.lastSnapshotTick = s.n;
    const { frozen } = this;
    // Whoever plays knows better than a picture taken before they came back.
    this.frozen = s.paused && g.run.state === "paused";
    this.show(s);
    if (frozen !== this.frozen) g.commands.wake();
  }
  show(s) {
    this.rescue.receive(s.rescue);
    // The list of players is the relay's: it may be a moment ahead.
    this.replica.apply({ ...s, p: s.p.filter(([id]) => this.roster.has(id)) });
  }
  // Peer: move and animate the mirrored horde.
  updateRemoteEnemies(dt) {
    this.replica.updateRemoteEnemies(dt);
    this.updatePendingDamage(dt);
  }
  /** Where the zombie that landed a blow stands in this peer's replica. */
  attackerPosition(id) {
    if (id === undefined) return null;
    return (
      this.context.run?.enemies?.find((e) => e.id === id)?.model.position ||
      null
    );
  }
  /** The host names the zombie behind a blow; bile comes from nobody. */
  takeDamage({ amount, src }) {
    this.context.commands.hurt(amount, this.attackerPosition(src), {
      bile: src === undefined,
    });
  }
  queueDamage(message) {
    const g = this.context;
    if (
      running(g.run) &&
      (message.time === undefined || message.time <= this.replica?.renderTime)
    ) {
      this.takeDamage(message);
      return;
    }
    this.pendingDamage.push({
      amount: message.amount,
      src: message.src,
      time: message.time,
      run: this.runId,
      waited: 0,
    });
  }
  updatePendingDamage(dt) {
    const g = this.context;
    if (!g || this.ended || !["playing", "paused"].includes(g.run.state)) {
      this.pendingDamage.length = 0;
      return;
    }
    if (!running(g.run)) return;
    // The impact flash/health change follows the same clock as the visible
    // swing. Missing snapshots may delay presentation, never damage forever.
    for (let i = 0; i < this.pendingDamage.length;) {
      const event = this.pendingDamage[i];
      if (event.run !== this.runId) {
        this.pendingDamage.splice(i, 1);
        continue;
      }
      event.waited += Math.max(0, dt);
      if (
        event.time === undefined ||
        event.time <= this.replica?.renderTime ||
        event.waited >= MAX_DAMAGE_PRESENTATION_DELAY
      ) {
        this.pendingDamage.splice(i, 1);
        this.takeDamage(event);
      } else i++;
    }
  }
  // ---------- events ----------
  onEvent(m) {
    const g = this.context;
    if (!g || this.ended || !this.accepts(m) || !validEvent(m)) return;
    if (
      this.peer
        ? m.from !== this.hostId || !HOST_EVENTS.has(m.k)
        : !PEER_EVENTS.has(m.k)
    )
      return;
    if (!["playing", "paused"].includes(g.run.state)) return;
    switch (m.k) {
      case "input":
        if (this.host) this.applyInput(m);
        break;
      case "hit": {
        if (!this.host) break;
        const enemy = g.run.enemies.find((e) => e.id === m.id);
        if (!enemy || enemy.dead) break;
        const hit = m.p
          ? {
              position: new T.Vector3(...m.p),
              direction: m.v ? new T.Vector3(...m.v) : null,
            }
          : null;
        g.commands.damageEnemy(enemy, m.d, !!m.h, hit, m.from);
        break;
      }
      case "damage":
        if (this.peer) this.queueDamage(m);
        break;
      case "revived":
        if (this.peer) g.commands.revive();
        break;
      case "eliminated":
        if (this.peer) g.commands.eliminate();
        break;
      case "score":
        if (this.peer) g.commands.creditKill(m.points, m.head, m.type);
        break;
      case "reward":
        if (this.peer) g.commands.restReward(m.reward, m.grenades ?? 1);
        break;
      case "collect":
        if (this.peer) g.commands.collect({ type: m.type, life: 0 });
        break;
      case "weapon":
        if (this.peer) g.commands.receiveWeapon(m.id);
        break;
      case "purchase":
        // A slow answer still counts, once.
        if (m.request <= this.settled || m.request >= this.nextRequest) break;
        this.settled = m.request;
        if (this.pendingPurchase?.request === m.request)
          this.pendingPurchase = null;
        g.run.player.points = Math.max(0, g.run.player.points - m.cost);
        if (m.weapon) g.commands.receiveWeapon(m.weapon);
        if (m.cost) g.sound.purchase();
        g.commands.updateHUD();
        break;
      case "return":
        if (this.peer) g.commands.respawn({ x: m.x, z: m.z });
        break;
      case "announce":
        if (this.peer) g.emit("announce", m.a);
        break;
      case "toast":
        if (this.peer) g.emit("toast", m.a);
        break;
      case "wave":
        if (this.peer) {
          g.sound.wave();
          if (g.run.downed) g.commands.respawn();
        }
        break;
      case "explode":
        if (this.peer)
          g.commands.explosionEffects(new T.Vector3(m.x, m.y, m.z), true);
        break;
      case "end":
        if (this.peer && !this.ended) {
          this.ended = true;
          this.pendingDamage.length = 0;
          if (m.wave !== undefined) g.run.wave = m.wave;
          g.commands.end(!!m.victory, { remote: true });
        }
        break;
      case "interact":
        if (this.host) this.hostInteract(m);
        break;
      case "grenade":
        if (this.host && this.validGrenade(m))
          g.commands.throwGrenade(
            new T.Vector3(m.x, m.y, m.z),
            new T.Vector3(m.vx, m.vy, m.vz),
            m.from,
          );
        break;
    }
  }
  // Host applies world interactions on behalf of peers.
  hostInteract(m) {
    const g = this.context,
      actor = this.players.get(m.from),
      interaction = g.run.world.interactions.find((i) => i.id === m.id);
    if (!actor || m.request <= actor.lastRequest) return;
    actor.lastRequest = m.request;
    if (!interaction)
      return this.send(m.from, { k: "purchase", request: m.request, cost: 0 });
    const result = g.commands.applySharedInteraction(
      interaction,
      {
        id: m.from,
        position: { x: actor.tx, z: actor.tz },
        alive: !(actor.flags & FLAGS.DOWN) && actor.health > 0,
        points: actor.points,
      },
      !!m.take,
    );
    if (!result) {
      this.send(m.from, { k: "purchase", request: m.request, cost: 0 });
      return;
    }
    actor.points -= result.cost;
    this.send(m.from, { k: "purchase", request: m.request, ...result });
  }
  requestInteraction(interaction, take = false) {
    if (this.pendingPurchase) return;
    const request = this.nextRequest++;
    this.pendingPurchase = { request, at: this.context.run.time };
    this.toHost({ k: "input", ...this.myState() });
    this.toHost({
      k: "interact",
      id: interaction.id,
      request,
      ...(take ? { take: 1 } : {}),
    });
  }
  accepts(message) {
    return (
      !!message &&
      message.run === this.runId &&
      message.from !== this.id &&
      this.roster.has(message.from)
    );
  }
  validGrenade(m) {
    const player = this.players.get(m.from),
      now = this.context.run.time;
    if (
      !player ||
      player.flags & FLAGS.DOWN ||
      now - player.lastGrenade < 0.2 ||
      Math.hypot(m.x - player.tx, m.z - player.tz) > 2.5
    )
      return false;
    player.lastGrenade = now;
    return true;
  }
  ready() {
    const open = () => {
      const { room } = this.net;
      return !!room && room.run === this.runId && room.started !== false;
    };
    if (!open()) return Promise.reject(failure("session-lost"));
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        for (const off of offs) off();
        this.cancelReady = null;
        error ? reject(error) : resolve();
      };
      const say = () => this.net.ready(this.runId, !!this.context?.run.touch);
      const offs = [
        this.net.on("go", (m) => {
          if (m.run !== this.runId) return;
          this.late ||= !!m.late;
          this.enter(m.players);
          finish();
        }),
        // The signal may have gone by while the line was cut.
        this.net.on("resumed", (m) => m.live && say()),
        // Over before this page came in: no signal will ever come.
        this.net.on("room", () => open() || finish(failure("session-lost"))),
      ];
      const timer = setTimeout(
        () => finish(failure("players-not-ready")),
        90000,
      );
      this.cancelReady = () => finish(failure("session-lost"));
      say();
    });
  }
  // ---------- who is there ----------
  /** The run begins, or was already on, with those who are in it. */
  enter(present) {
    this.entered = true;
    if (present)
      for (const id of [...this.players.keys()])
        if (!present.includes(id)) this.forget(id);
    const g = this.context;
    if (!g || !this.late) return;
    // Beside a teammate rather than alone behind closed shutters.
    const mate = this.everyone().find((p) => p.alive && !p.local);
    if (mate) this.standBeside(mate.position);
    g.run.player.invulnerable = g.run.time + 4;
  }
  standBeside({ x, z }) {
    const { player, world } = this.context.run;
    for (const reach of [1.1, 0.8, 0])
      for (let turn = 0; turn < 8; turn++) {
        const a = (turn * Math.PI) / 4,
          px = x + Math.sin(a) * reach,
          pz = z + Math.cos(a) * reach;
        if (!canStand(px, pz, world.obstacles, 0.38)) continue;
        const under = world.ground?.height(px, pz) ?? 0;
        player.position.set(px, EYES + under, pz);
        return;
      }
  }
  /** The run as it stands, for whoever comes in or takes it up again. */
  openOn(state) {
    const g = this.context;
    if (!g?.run.world || this.entered || !validSnapshot(state)) return;
    this.late = true;
    // The clock of the run goes on where it stood.
    g.run.time = state.time ?? g.run.time;
    const { host } = this;
    if (host) this.lead(0);
    this.show(state);
    const kit = recallKit(this.net, this.runId);
    if (kit) this.wear(kit);
    if (host) {
      this.lead(this.id);
      this.takeOver();
    }
  }
  /** What this player carried before the page was loaded again. */
  wear({ player, weapons, slot, used, position }) {
    const { run, commands } = this.context;
    Object.assign(run.player, player);
    run.player.health = Math.max(35, run.player.health);
    const known = weapons.filter((w) => Object.hasOwn(WEAPONS, w.id));
    if (known.length) {
      run.weapons = known;
      run.slot = Math.min(slot, known.length - 1);
      commands.setGun?.();
    }
    for (const i of run.world.interactions)
      if (i.supply && used.includes(i.id)) {
        i.used = true;
        i.signal.level = 0.04;
      }
    if (canStand(position[0], position[2], run.world.obstacles, 0.3))
      run.player.position.fromArray(position);
  }
  updateKit(dt) {
    this.kitTimer -= dt;
    if (this.kitTimer > 0) return;
    this.kitTimer = KIT_INTERVAL;
    keepKit(this.net, this.runId, this.context.run);
  }
  onRoom(m) {
    if (m.run !== this.runId || !m.started) return;
    this.changeHost(m.host);
    if (!this.entered) return;
    for (const id of [...this.players.keys()])
      if (!m.players.find((p) => p.id === id)?.in) this.forget(id);
  }
  onJoined({ id, name, seat }) {
    if (id === this.id) return;
    this.roster.set(id, name);
    this.seats.set(id, seat);
    this.forgetPlayer(id);
    this.ensurePlayer(id, name);
    this.judge();
    this.context?.emit("toast", {
      title: `${name} vous rejoint`,
      text: "Un survivant de plus.",
    });
  }
  onAway({ id }, away) {
    const p = this.players.get(id);
    if (!p) return;
    p.away = away;
    this.judge();
    this.context?.emit("toast", {
      title: away
        ? `${p.name} a perdu la connexion`
        : `${p.name} est de retour`,
      text: away
        ? id === this.hostId
          ? "Si l’hôte ne revient pas, un autre joueur prend le relais."
          : "Sa place est gardée."
        : "La connexion est rétablie.",
    });
  }
  tellLink(lost) {
    this.context?.emit("link", { lost });
  }
  onResumed({ live }) {
    this.tellLink(false);
    // This page's run ended, or the relay gave the place up.
    if (!live && !this.ended) {
      this.ended = true;
      this.context?.commands.sessionLost();
    }
  }
  /** Players on the ground stand again when the team reaches an objective. */
  returnFallen({ x, z }) {
    const g = this.context;
    if (!this.host) return;
    if (g.run.downed) g.commands.respawn({ x, z });
    for (const p of this.players.values()) {
      if (!(p.flags & FLAGS.DOWN)) continue;
      p.flags &= ~(FLAGS.DOWN | FLAGS.DEAD);
      p.health = p.maxHealth;
      p.reviveUntil = g.run.time + 3;
      this.rescue.states.delete(p.id);
      this.send(p.id, { k: "return", x, z });
    }
  }
  // ---------- the host ----------
  lead(id) {
    this.hostId = id;
    this.host = id === this.id;
    this.peer = !this.host;
  }
  /** The run goes on under somebody else. */
  changeHost(id) {
    if (!id || id === this.hostId || this.ended) return;
    const was = this.host,
      g = this.context;
    this.lead(id);
    this.lastSnapshotTick = -1;
    this.pendingDamage.length = 0;
    this.pendingPurchase = null;
    if (!g?.run.world) return;
    // Before the run begins there is nothing to take over: it starts here.
    if (this.host) this.entered && this.takeOver();
    else if (was) this.stepDown();
    else this.replica.rebase();
    if (!this.entered) return;
    g.emit("toast", {
      title: this.host
        ? "Vous menez la partie"
        : `${this.roster.get(id) || "Un coéquipier"} mène la partie`,
      text: "L’hôte précédent s’est absenté. Rien n’est perdu.",
    });
    this.judge();
    g.commands.wake();
  }
  /** What was only shown here so far is now simulated here. */
  takeOver() {
    const g = this.context,
      { run } = g,
      { replica } = this,
      { highest } = replica;
    run.nextEnemyId = Math.max(run.nextEnemyId || 1, highest.e + 20);
    run.nextPickupId = Math.max(run.nextPickupId || 1, highest.k + 20);
    run.nextProjectileId = Math.max(run.nextProjectileId || 1, highest.j + 20);
    for (const e of run.enemies) {
      if (!e.remote) continue;
      if (!e.dead && (e.health <= 0 || e.removeAt !== undefined)) {
        e.dead = true;
        e.deathTime = e.removeAt === undefined ? deathDuration(e) : 0;
        e.fallSide = 1;
      } else if (!e.dead) {
        e.model.position.x = e.tx;
        e.model.position.z = e.tz;
      }
      Object.assign(e, {
        remote: false,
        samples: [],
        removeAt: undefined,
        action: null,
        intent: null,
        tactical: null,
        assault: null,
        attacking: false,
        attack: 1,
        spit: 3,
        stagger: 0,
        staggerUntil: 0,
        nextDetailCheck: 0,
        nextBloodFx: 0,
        targetYaw: e.targetYaw ?? e.model.rotation.y,
        arrivalUntil: run.time + 0.8,
      });
    }
    this.remoteEnemies.clear();
    for (const [id, { mesh, type }] of this.remotePickups)
      run.pickups.push({ id, mesh, type, life: LIFE / 2 });
    this.remotePickups.clear();
    replica.clearProjectiles();
    for (const p of this.players.values()) {
      p.lastRequest = 0;
      p.lastGrenade = -Infinity;
    }
    run.enemyTactics = null;
    if (run.phase === "wave") beginAssaultWave(run);
    this.snapshotTimer = 0;
    if (run.world.definition.mission) run.mapGameplay.takeOver();
    else g.commands.updateNavigation(true);
  }
  /** Back in a run that somebody else has carried on: only show it. */
  stepDown() {
    const { run, view } = this.context;
    for (const e of run.enemies) {
      view.scene.remove(e.model);
      releaseZombie(e.model);
    }
    for (const { mesh } of [...run.pickups, ...run.projectiles]) {
      view.scene.remove(mesh);
      disposeModel(mesh);
    }
    run.enemies = [];
    run.pickups = [];
    run.projectiles = [];
    this.remoteEnemies.clear();
    this.replica.rebase();
    run.mapGameplay?.giveUp?.();
  }
  forgetPlayer(id) {
    const p = this.players.get(id);
    if (!p) return null;
    this.removePlayerModel(p);
    this.players.delete(id);
    this.fields.delete(id);
    this.rescue?.states.delete(id);
    return p;
  }
  /** Out of the run without a word: they reload, or never came in. */
  forget(id) {
    this.forgetPlayer(id);
    this.roster.delete(id);
  }
  onLeft(m) {
    // Whoever takes over is named right after this: nothing ends here.
    if (m.id === this.hostId) this.pendingDamage.length = 0;
    this.roster.delete(m.id);
    const p = this.forgetPlayer(m.id);
    if (!p) return;
    this.judge();
    this.context?.emit("toast", {
      title: `${p.name} a quitté la nuit`,
      text: "La partie continue.",
    });
  }
  onClose() {
    this.pendingDamage.length = 0;
    if (this.ended) return;
    this.ended = true;
    this.context?.emit("toast", {
      title: "Connexion au relais perdue",
      text: "La partie s’arrête ici.",
    });
    this.context?.commands.sessionLost();
  }
}
