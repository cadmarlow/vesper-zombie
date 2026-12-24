// Paints the night sky of the abbey: node scripts/sky/build.mjs
import sharp from "sharp";
import { rng } from "../../src/logic.js";
import { FIRE, MOON, SKY_FLOOR, SKY_GAIN } from "../../src/content/sky.js";

const W = 2048,
  H = 1070;

/** Endless value noise on a small wrapped lattice. */
function noise(random, n = 64) {
  const values = Float32Array.from({ length: n * n }, () => random());
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const at = (p, q) => values[(((q % n) + n) % n) * n + (((p % n) + n) % n)];
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
      (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    );
  };
}
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Night sky as one picture: a ceiling of torn clouds in true perspective, lit
 * from behind by the moon, a fire somewhere beyond the hills, a line of firs.
 * `moon`: direction toward it.
 */
function paint(moon, fire) {
  const random = rng(5113),
    field = noise(random);
  const OCTAVES = 6;
  const billow = (x, y) => {
    let sum = 0,
      weight = 0.5,
      scale = 1;
    for (let i = 0; i < OCTAVES; i++) {
      sum += field(x * scale + i * 17.3, y * scale - i * 9.1) * weight;
      weight *= 0.52;
      scale *= 2.07;
    }
    return sum;
  };
  const firs = Float32Array.from({ length: 1400 }, () => random());
  // The ceiling of clouds, seen flat from above.
  const REACH = 2.3;
  const flatten = (x, up, z) => [
    (x / (Math.max(0, up) + 0.15)) * REACH + 11,
    (z / (Math.max(0, up) + 0.15)) * REACH + 5,
  ];
  const [mx, mz] = flatten(moon.x, moon.y, moon.z);
  const cloud = (px, pz) => {
    const wx = billow(px * 0.6 + 3.1, pz * 0.6) - 0.5,
      wz = billow(px * 0.6, pz * 0.6 + 7.7) - 0.5;
    return billow(px + wx * 1.7, pz + wz * 1.7);
  };
  const data = new Uint8Array(W * H * 3);
  const encode = (light) => {
    const v = light * SKY_GAIN,
      s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, s * 255 + (random() - 0.5) * 1.6));
  };
  for (let y = 0; y < H; y++) {
    // First row at the zenith, last one below the horizon.
    const elevation = Math.PI / 2 - ((y + 0.5) / H) * (Math.PI / 2 - SKY_FLOOR),
      up = Math.sin(elevation),
      flat = Math.cos(elevation),
      lift = Math.max(0, up);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W,
        angle = (u - 0.5) * Math.PI * 2;
      const dx = Math.sin(angle) * flat,
        dz = -Math.cos(angle) * flat;
      const toMoon = Math.max(0, dx * moon.x + up * moon.y + dz * moon.z);
      const [px, pz] = flatten(dx, up, dz);
      const mass = cloud(px, pz);
      // Relief: a billow is bright on the side it turns to the moon.
      const off = Math.hypot(mx - px, mz - pz) || 1,
        step = Math.min(0.22, off);
      const ahead = cloud(
        px + ((mx - px) / off) * step,
        pz + ((mz - pz) / off) * step,
      );
      // Right before the disc there is no such side.
      const relief =
        0.6 + (smooth(-0.11, 0.13, mass - ahead) - 0.6) * smooth(0.1, 0.7, off);
      // Thickness toward the moon: thin edges glow, deep bellies stay dark.
      const thick = smooth(0.43, 0.6, mass),
        edge = smooth(0.4, 0.49, mass) * (1 - smooth(0.49, 0.62, mass));
      const halo = toMoon ** 90,
        glow = toMoon ** 14,
        wide = toMoon ** 3;
      const haze = Math.exp(-lift * 7);
      let r = 0.0011 + haze * 0.0034,
        g = 0.0017 + haze * 0.0044,
        b = 0.0033 + haze * 0.0058;
      const clear = 1 - smooth(0.4, 0.56, mass);
      r += clear * (halo * 0.1 + glow * 0.006);
      g += clear * (halo * 0.11 + glow * 0.0068);
      b += clear * (halo * 0.125 + glow * 0.0085);
      const lining = 0.0016 + wide * 0.011 + glow * 0.08 + halo * 0.17;
      const body = 0.0011 + wide * 0.0062 + glow * 0.03 + halo * 0.03;
      const light =
        edge * lining * (0.45 + 0.75 * relief) +
        thick * body * (0.18 + 1.5 * relief * relief);
      r += light * 0.95;
      g += light * 0.99;
      b += light * 1.06;
      if (clear > 0.9 && lift > 0.12 && random() < 0.0012) {
        const star = 0.012 + random() ** 7 * 0.5;
        r += star;
        g += star;
        b += star * 1.08;
      }
      if (fire) {
        const toward = Math.max(0, dx * fire.x + dz * fire.z) ** 12;
        const flare = toward * Math.exp(-lift * 11) * (0.5 + thick);
        r += flare * 0.075;
        g += flare * 0.026;
        b += flare * 0.006;
      }
      const at = u * 1400,
        spire = 1 - Math.abs((at % 1) - 0.5) * 2;
      const hills =
        0.035 +
        field(u * 7 + 0.3, 4.2) * 0.075 * (1 - Math.abs(u - 0.5) * 0.2) +
        field(u * 23, 9.4) * 0.018;
      if (up < hills + firs[Math.floor(at)] * 0.016 * spire) {
        const near = up < hills * 0.55;
        const tint = near ? 0.001 : 0.0023;
        r = tint;
        g = tint * 1.12;
        b = tint * 1.3;
      }
      const i = (y * W + x) * 3;
      data[i] = encode(r);
      data[i + 1] = encode(g);
      data[i + 2] = encode(b);
    }
  }
  return data;
}

const unit = ([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
};
const picture = sharp(Buffer.from(paint(unit(MOON), unit(FIRE))), {
  raw: { width: W, height: H, channels: 3 },
});
for (const width of [2048, 1024])
  await picture
    .clone()
    .resize(width)
    .webp({ quality: 95, effort: 6 })
    .toFile(`public/textures/architecture/night-${width}.webp`);
