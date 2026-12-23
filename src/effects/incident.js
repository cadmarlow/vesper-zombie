import { Color, MathUtils } from "three";
import { NEAR } from "../light-pool.js";

const { smoothstep } = MathUtils;
// Share of the light a cloud or a droplet sends back to the lens: near 1/π,
// what a matt surface of the same colour would.
const BACK = 0.2,
  // WebGL keeps the raw colours of the lamp: the same share would glow.
  BACK_GL = 0.15;

/**
 * Light received by what is too thin for the renderer to light: smoke, spray,
 * droplets. Read once a frame, then asked for each particle.
 */
export class Incident {
  /** `gpu`: lit for the sensor of the body camera (src/gpu/sensor.js). */
  constructor(gpu) {
    this.back = gpu ? BACK : BACK_GL;
    this.color = new Color();
    this.sources = [];
    this.torch = null;
  }
  /** `lamps`: lights of the fixtures the lens can see. `flash`: any blast. */
  gather(torch, lamps, flash, ambient = 0.012) {
    this.ambient = ambient;
    this.sources.length = 0;
    for (const light of lamps)
      if (light.intensity > 0.01) this.sources.push(light);
    if (flash?.intensity > 0) this.sources.push(flash);
    this.torch = torch?.intensity > 0 ? torch : null;
    if (!this.torch) return;
    const a = torch.target.position,
      p = torch.position,
      l = Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) || 1;
    this.aim = [(a.x - p.x) / l, (a.y - p.y) / l, (a.z - p.z) / l];
    this.outer = Math.cos(torch.angle);
    this.inner = Math.cos(torch.angle * (1 - torch.penumbra));
  }
  /** Linear colour of the light at a point. The result is reused. */
  at(x, y, z) {
    const { color, torch } = this;
    color.setRGB(this.ambient, this.ambient, this.ambient * 1.1);
    if (torch) {
      const p = torch.position,
        dx = x - p.x,
        dy = y - p.y,
        dz = z - p.z,
        s = dx * dx + dy * dy + dz * dz,
        l = Math.sqrt(s) || 1,
        [ax, ay, az] = this.aim;
      const cone = smoothstep(
        (dx * ax + dy * ay + dz * az) / l,
        this.outer,
        this.inner,
      );
      const k = (cone * torch.intensity * this.back) / (NEAR + s);
      color.r += torch.color.r * k;
      color.g += torch.color.g * k;
      color.b += torch.color.b * k;
    }
    for (const { position: p, color: c, intensity, distance } of this.sources) {
      const s = (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2;
      if (distance > 0 && s > distance * distance) continue;
      const k = (intensity * this.back) / (0.4 + s);
      color.r += c.r * k;
      color.g += c.g * k;
      color.b += c.b * k;
    }
    return color;
  }
}
