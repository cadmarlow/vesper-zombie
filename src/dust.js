import * as T from "three";
import { Billboards, grainTexture } from "./billboards.js";
import { rng } from "./logic.js";

const REACH = 5.2;
const { smoothstep, euclideanModulo } = T.MathUtils;

/**
 * Suspended dust around the lens. A grain only exists for the camera while
 * the lamp or a fixture strikes it: walking through the beam makes the air
 * visible, switching the lamp off empties it.
 */
export class Dust {
  constructor(
    parent,
    count,
    { wind = 0.05, sink = 0.012, size = 1, glow = 1 } = {},
  ) {
    Object.assign(this, { wind, sink, size, glow, active: count });
    this.cards = new Billboards(count, { map: grainTexture() });
    this.cards.name = "dust";
    this.cards.renderOrder = 4;
    parent.add(this.cards);
    const random = rng(9071);
    this.grains = Array.from({ length: count }, () => ({
      x: random() * REACH * 2,
      y: random() * REACH * 2,
      z: random() * REACH * 2,
      size: 0.0022 + random() ** 4 * 0.0085,
      phase: random() * 6.28,
      speed: 0.4 + random(),
    }));
  }
  limit(count) {
    this.active = Math.min(count, this.grains.length);
    this.cards.count = this.active;
  }
  /** `torch`: the player's spot light. `lamps`: lit fixtures nearby. */
  update(dt, t, camera, torch, lamps = []) {
    const eye = camera.position,
      at = torch.position,
      aim = torch.target.position;
    const ax = aim.x - at.x,
      ay = aim.y - at.y,
      az = aim.z - at.z,
      al = Math.hypot(ax, ay, az) || 1;
    const outer = Math.cos(torch.angle),
      inner = Math.cos(torch.angle * (1 - torch.penumbra));
    const { color, intensity } = torch;
    this.cards.face(camera.quaternion);
    for (let i = 0; i < this.active; i++) {
      const g = this.grains[i];
      const sway = Math.sin(t * 0.31 * g.speed + g.phase);
      g.x += dt * (this.wind + sway * 0.05);
      g.y -= dt * (this.sink * g.speed - Math.cos(t * 0.23 + g.phase) * 0.02);
      g.z += dt * Math.cos(t * 0.27 * g.speed + g.phase) * 0.05;
      // The cloud wraps around the lens: same density everywhere in the map.
      const x = eye.x + euclideanModulo(g.x - eye.x, REACH * 2) - REACH,
        y = eye.y + euclideanModulo(g.y - eye.y, REACH * 2) - REACH,
        z = eye.z + euclideanModulo(g.z - eye.z, REACH * 2) - REACH;
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      const fade =
        smoothstep(d, 0.28, 0.7) * (1 - smoothstep(d, REACH * 0.6, REACH));
      let r = 0,
        gr = 0,
        b = 0;
      if (fade > 0 && y > 0.02) {
        const lx = x - at.x,
          ly = y - at.y,
          lz = z - at.z,
          l = Math.hypot(lx, ly, lz) || 1;
        const cone = smoothstep(
          (lx * ax + ly * ay + lz * az) / (l * al),
          outer,
          inner,
        );
        const k = (cone * intensity * 0.05 * this.glow) / (0.5 + l * l);
        r = color.r * k;
        gr = color.g * k;
        b = color.b * k;
        for (const lamp of lamps) {
          const q = lamp.position,
            s = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2;
          if (s > 7) continue;
          const f = (lamp.intensity * 0.02 * this.glow) / (0.35 + s);
          r += lamp.color.r * f;
          gr += lamp.color.g * f;
          b += lamp.color.b * f;
        }
      }
      const glint =
        fade * (0.55 + 0.45 * Math.sin(t * 1.7 * g.speed + g.phase));
      const lit = r + gr + b > 0.004;
      // Out-of-focus grains near the lens spread into pale discs: the wider,
      // the fainter, or one of them would hang there like a lamp.
      const spread = 1 + 1.6 / (0.35 + d * d),
        shine = glint / (spread * spread);
      this.cards.set(
        i,
        x,
        y,
        z,
        lit ? g.size * this.size * spread : 0,
        r * shine,
        gr * shine,
        b * shine,
      );
    }
    this.cards.commit();
  }
  dispose() {
    this.cards.removeFromParent();
    this.cards.geometry.dispose();
    this.cards.material.dispose();
    this.cards.dispose();
  }
}
