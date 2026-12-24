import * as T from "three";
import {
  survivorModel,
  survivorWeapon,
  animateSurvivor,
  TEAM_COLORS,
  releaseSurvivor,
} from "../survivor.js";
import { setSurfaceQuality } from "../surfaces.js";
import { PLAYER_FLAGS as FLAGS } from "../../server/protocol.js";
import { WEAPONS } from "../content/weapons.js";
import { reseedFlash, shapeFlash } from "../armory/effects.js";
import { TeammateLight } from "./teammate-light.js";
import { TeammateName } from "./teammate-name.js";
const muzzle = new T.Vector3();

export class TeammateView {
  constructor(context, roster, players, seats) {
    Object.assign(this, { context, roster, players, seats });
  }
  /**
   * While a teammate holds the trigger, their weapon reports at its own
   * rate: a filtered, panned shot and a muzzle flash on the model.
   */
  teammateFire(p, gun, model, dt) {
    const g = this.context;
    const firing = !!(p.flags & FLAGS.FIRING);
    const def = WEAPONS[p.weapon];
    p.shotAge = (p.shotAge ?? 1) + dt;
    if (firing && def && g.run.time >= (p.nextShot || 0)) {
      p.nextShot = g.run.time + def.rate * (0.95 + Math.random() * 0.1);
      p.shotAge = 0;
      model.userData.motion.kick = 1;
      reseedFlash(gun.userData.flash);
      const armory = g.sound?.armory;
      if (armory?.ready) {
        const dx = model.position.x - g.view.camera.position.x,
          dz = model.position.z - g.view.camera.position.z;
        const distance = Math.hypot(dx, dz);
        const yaw = g.input.yaw;
        const pan = T.MathUtils.clamp(
          (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(4, distance),
          -1,
          1,
        );
        armory.shot(def.look || p.weapon, {
          remote: true,
          distance,
          pan,
          level: p.level || 0,
        });
      }
    }
    const flash = gun.userData.flash;
    if (flash?.userData.flash) shapeFlash(flash, p.shotAge, false);
    else if (flash) flash.visible = firing && Math.random() < 0.5;
  }
  /** Heard where they are: right behind you, sometimes. */
  teammateSounds(p, { position, userData }) {
    const { world } = this.context.run,
      { x, z } = position,
      { landed, run } = userData.motion,
      down = !!(p.flags & FLAGS.DOWN);
    const say = (name, gain, rate, y) =>
      world.noises.push({
        name,
        position: new T.Vector3(x, y, z),
        gain,
        rate,
        echo: 0.4,
      });
    if (landed)
      say(
        { earth: "mud", wet: "wade" }[world.site?.underfoot(x, z)] || "foot",
        p.flags & FLAGS.CROUCH ? 0.2 : run > 0.5 ? 1 : 0.6,
        0.94,
        0.1,
      );
    if (down && !p.fallen) say("gasp", 1, 0.84, 0.9);
    p.fallen = down;
  }
  ensurePlayerModel(p) {
    if (p.model || !this.context?.run.world) return;
    const seat = this.seats.get(p.id) ?? 0,
      color = TEAM_COLORS[Math.max(0, seat) % TEAM_COLORS.length];
    const model = survivorModel(color);
    setSurfaceQuality(model, this.context.run.settings.quality);
    model.position.set(p.tx, 0, p.tz);
    this.context.view.scene.add(model);
    p.model = model;
    p.light = new TeammateLight(this.context, model);
    p.tag = new TeammateName(p, color);
  }
  removePlayerModel(p) {
    if (!p.model) return;
    p.light.dispose();
    this.context.view.scene.remove(p.model);
    releaseSurvivor(p.model);
    p.model = p.gun = p.light = p.tag = null;
    this.context.emit?.("mates", this.plates());
  }
  /** What the interface writes over each of them. */
  plates() {
    return [...this.players.values()].flatMap((p) => p.tag?.plate || []);
  }
  updateRemotePlayers(dt) {
    const g = this.context;
    for (const p of this.players.values()) {
      this.ensurePlayerModel(p);
      if (!p.model) continue;
      const m = p.model;
      m.position.x = T.MathUtils.damp(m.position.x, p.tx, 14, dt);
      m.position.z = T.MathUtils.damp(m.position.z, p.tz, 14, dt);
      m.position.y = T.MathUtils.damp(
        m.position.y,
        Math.max(0, p.ty - 1.7),
        14,
        dt,
      );
      // Character faces +Z; the first-person camera looks down -Z.
      let delta = p.tyaw + Math.PI - m.rotation.y;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      m.rotation.y += delta * Math.min(1, dt * 14);
      const down = !!(p.flags & FLAGS.DOWN),
        dead = !!(p.flags & FLAGS.DEAD),
        crouch = !!(p.flags & FLAGS.CROUCH);
      const rescue = down && g.run.session?.rescue?.status(p.id);
      p.tag.update(
        g,
        m.position,
        down ? 0.7 : crouch ? 1.62 : 2.02,
        { dead, call: down ? (rescue?.remaining ?? 45) : null },
        dt,
      );
      const gun = (p.gun = survivorWeapon(
        m,
        p.weapon,
        p.level > 0,
        p.level || 0,
      ));
      const firing = p.flags & FLAGS.FIRING;
      if (firing) p.firedAt = g.run.time;
      animateSurvivor(m, g.run.time + p.seed, {
        crouch,
        pitch: p.pitch,
        sprint: !firing && !!(p.flags & FLAGS.SPRINT),
        raised: !!(p.flags & FLAGS.AIM) || g.run.time - (p.firedAt ?? -9) < 1.4,
        down,
        dead,
        reviving: !!(p.flags & FLAGS.REVIVING),
      });
      if (gun) this.teammateFire(p, gun, m, dt);
      this.teammateSounds(p, m);
      p.light.update(
        {
          down,
          dead,
          shotAge: p.shotAge ?? 1,
          muzzle: gun?.visible
            ? gun.userData.flash.getWorldPosition(muzzle)
            : null,
        },
        dt,
      );
    }
    g.emit?.("mates", this.plates());
  }
}
