import { ENEMY_ACTIONS } from "../game/enemy-actions.js";
import { risen } from "../game/arrival.js";
import { PLAYER_FLAGS } from "../../server/protocol.js";

const PICKUP_TYPES = ["health", "ammo", "double", "insta"];
// Tuple ordering is part of the wire contract, independent from registry order.
export function snapshot(context, players, id, tick, me) {
  const g = context;
  const box = g.run.world.interactions.find((i) => i.kind === "box");
  return {
    t: "state",
    paused: g.run.state === "paused",
    rescue: g.run.session?.rescue.snapshot() || [],
    n: tick,
    time: +g.run.time.toFixed(3),
    wave: g.run.wave,
    phase: g.run.phase,
    timer: +g.run.phaseTimer.toFixed(1),
    remaining: g.run.remaining,
    power: g.run.world.power ? 1 : 0,
    ...(g.run.mapGameplay
      ? {
          mapState: g.run.mapGameplay.snapshot(),
          g: g.run.mapGameplay.gripped(),
          l: g.run.enemies
            .filter((e) => e.prone && !e.dead)
            .map((e) => [e.id, +risen(e).toFixed(3)]),
        }
      : {}),
    doors: g.run.world.doors.map((d) => [d.id, d.open ? 1 : 0]),
    box: box
      ? [
          box.busy ? 1 : 0,
          box.offered || null,
          box.display?.userData.weaponId || null,
        ]
      : null,
    // Optional extension leaves the original three-field box tuple compatible.
    ...(box
      ? {
          relic: [
            +(box.timer || 0).toFixed(3),
            +(box.offerTimer || 0).toFixed(3),
            box.sequence || 0,
            box.outcome || 0,
          ],
        }
      : {}),
    extraction: g.run.extraction ? Math.ceil(g.run.extractionTimer) : -1,
    // Crawlers (legs lost). Optional: older peers ignore it.
    c: g.run.enemies.filter((e) => e.crawler).map((e) => e.id),
    // Torn limbs (bit mask, see horde/dismember.js). Optional as well.
    x: g.run.enemies
      .filter((e) => e.model.userData.cuts)
      .map((e) => [e.id, e.model.userData.cuts]),
    // Attacks that are pounces (enemy id, action sequence). Optional.
    lp: g.run.enemies
      .filter((e) => e.action?.leap)
      .map((e) => [e.id, e.action.sequence]),
    // Tactical presentation only. Guests never simulate the director.
    ai: g.run.enemies
      .filter((e) => !e.dead && e.intent)
      .map((e) => [
        e.id,
        e.intent.role,
        e.intent.sequence,
        +e.intent.since.toFixed(3),
      ]),
    e: g.run.enemies.map((e) => [
      e.id,
      e.type,
      +e.model.position.x.toFixed(2),
      +e.model.position.z.toFixed(2),
      +e.model.rotation.y.toFixed(2),
      Math.max(0, Math.round(e.health)),
      e.dead ? 1 : 0,
      e.attacking ? 1 : 0,
      e.model.userData.headDestroyed ? 1 : 0,
      e.stagger > 0 ? 1 : 0,
      e.maxHealth,
      ENEMY_ACTIONS[e.action?.kind || "none"].code,
      +(e.action?.startTime || 0).toFixed(3),
      e.action?.sequence || 0,
      +(e.targetYaw ?? e.model.rotation.y).toFixed(3),
      +(e.staggerUntil || 0).toFixed(3),
    ]),
    p: [
      [
        id,
        me.x,
        me.y,
        me.z,
        me.yaw,
        me.pitch,
        me.w,
        me.l,
        me.hp,
        me.mhp,
        me.f,
        me.points,
        me.grenades,
      ],
      ...[...players.values()].map((p) => [
        p.id,
        p.tx,
        p.ty,
        p.tz,
        p.tyaw,
        p.pitch,
        p.weapon,
        p.level,
        p.health,
        p.maxHealth,
        p.flags | (p.away ? PLAYER_FLAGS.AWAY : 0),
        p.points,
        p.grenades,
      ]),
    ],
    k: g.run.pickups.map((p) => [
      p.id,
      PICKUP_TYPES.indexOf(p.type),
      +p.mesh.position.x.toFixed(2),
      +p.mesh.position.z.toFixed(2),
    ]),
    j: g.run.projectiles.map((p) => [
      p.id,
      p.type === "grenade" ? 0 : 1,
      +p.mesh.position.x.toFixed(2),
      +p.mesh.position.y.toFixed(2),
      +p.mesh.position.z.toFixed(2),
    ]),
  };
}
