import { disposeModel } from "../resources.js";
import { LIFE } from "../content/drops.js";
import { animatePickup, createPickup, restingPlace } from "../maps/drops.js";
import { reserveCapacity, canStand } from "../logic.js";
import { flyBile } from "../effects/bile.js";
import { standing } from "./condition.js";
import {
  burstPoint,
  clank,
  flyGrenade,
  fuseSmoke,
} from "../effects/grenade.js";

/** effects owns its rules; commands are the explicit cross-system operations. */
export class EffectsSystem {
  constructor({ run, view, input, sound, emit }, { hurt, explode }) {
    Object.assign(this, { run, view, input, sound, emit });
    this.commands = { hurt, explode };
  }
  drop(position, forced) {
    const r = Math.random(),
      type =
        forced ||
        (r < 0.3
          ? "health"
          : r < 0.57
            ? "ammo"
            : r < 0.82
              ? "double"
              : "insta");
    const id = this.run.nextPickupId++;
    const { world } = this.run;
    const model = createPickup(
      world,
      type,
      id,
      restingPlace(position, id, world.obstacles),
    );
    this.view.scene.add(model);
    this.run.pickups.push({
      id,
      mesh: model,
      type,
      life: LIFE,
    });
  }
  collect(p) {
    this.sound.pickup();
    switch (p.type) {
      case "health":
        this.run.player.health = Math.min(
          this.run.player.maxHealth,
          this.run.player.health + 50,
        );
        break;
      case "ammo":
        for (const w of this.run.weapons) w.reserve = reserveCapacity(w);
        break;
      case "double":
        this.run.powerups.double = this.run.time + 25;
        break;
      case "insta":
        this.run.powerups.insta = this.run.time + 18;
        break;
    }
    const names = {
      health: "Vitalité +50",
      ammo: "Munitions maximales",
      double: "Essences doubles · 25 s",
      insta: "Mort instantanée · 18 s",
    };
    this.emit("toast", { title: names[p.type], text: "Anomalie récupérée" });
    p.life = 0;
  }
  updateEffects(dt) {
    this.view.combatEffects.update(dt);
    for (const e of this.run.effects) {
      e.life -= dt;
      if (e.velocity) {
        e.velocity.y -= dt * 7;
        e.mesh.position.addScaledVector(e.velocity, dt);
      }
      if (e.mesh.material)
        e.mesh.material.opacity =
          Math.max(0, e.life / e.max) * (e.type === "flash" ? 0.6 : 1);
    }
    for (const p of this.run.projectiles) {
      p.life -= dt;
      if (p.type === "grenade") {
        const knock = flyGrenade(p, dt, this.run.world, this.view);
        clank(this.sound, p.mesh.position, knock);
        fuseSmoke(p, dt, this.view.combatEffects.smoke);
        if (p.life <= 0)
          this.commands.explode(burstPoint(p, this.run.world), p.owner ?? null);
        continue;
      }
      const prev = p.mesh.position.clone();
      p.velocity.y -= dt * (p.weight || 0);
      p.mesh.position.addScaledVector(p.velocity, dt);
      flyBile(p.mesh, p.velocity, this.run.time);
      this.view.combatEffects.trail(p, dt);
      if (p.mesh.position.y < 0.11) {
        p.mesh.position.y = 0.11;
        p.velocity.y = Math.abs(p.velocity.y) * 0.35;
        p.velocity.x *= 0.72;
        p.velocity.z *= 0.72;
      }
      if (
        !canStand(
          p.mesh.position.x,
          p.mesh.position.z,
          this.run.world.obstacles,
          0.12,
        )
      ) {
        p.mesh.position.copy(prev);
        p.velocity.x *= -0.5;
        p.velocity.z *= -0.5;
        if (p.type === "acid") p.life = 0;
      }
      if (
        p.type === "acid" &&
        p.mesh.position.distanceTo(this.view.camera.position) <
          (this.run.player.crouched ? 0.43 : 0.65)
      ) {
        this.commands.hurt(13, null, { bile: true });
        p.life = 0;
      }
      if (p.type === "acid" && p.life > 0 && this.run.session?.host)
        for (const other of this.run.session.players.values()) {
          if (!other.model || other.flags & 8) continue;
          const dy = p.mesh.position.y - (other.ty || 1.7);
          if (
            Math.hypot(
              p.mesh.position.x - other.model.position.x,
              dy,
              p.mesh.position.z - other.model.position.z,
            ) < 0.65
          ) {
            this.run.session.send(other.id, {
              k: "damage",
              amount: 13,
              time: this.run.time,
            });
            p.life = 0;
          }
        }
      if (p.life <= 0 && p.type === "acid")
        this.view.combatEffects.splatter(p.mesh.position, p.velocity);
    }
    for (const p of this.run.pickups) {
      p.life -= dt;
      animatePickup(p.mesh, this.run.time);
      if (
        standing(this.run) &&
        p.mesh.position.distanceTo(this.run.player.position) < 1.8
      )
        this.collect(p);
    }
    for (const list of [
      this.run.effects,
      this.run.projectiles,
      this.run.pickups,
    ]) {
      for (let i = list.length - 1; i >= 0; i--)
        if (list[i].life <= 0) {
          this.view.scene.remove(list[i].mesh);
          disposeModel(list[i].mesh);
          list.splice(i, 1);
        }
    }
    // Cap transient visuals during high-volume automatic fire.
    while (this.run.effects.length > 260) {
      const e = this.run.effects.shift();
      this.view.scene.remove(e.mesh);
      disposeModel(e.mesh);
    }
  }
}
