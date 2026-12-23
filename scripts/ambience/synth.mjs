// Small physical-modelling kit for the sounds of a place: struck objects,
// things that stick and slip, air through gaps. Everything runs offline.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export const RATE = 44100;
const root = resolve(import.meta.dirname, "../..");
const local = resolve(
  root,
  ".cache/tools/ffmpeg/node_modules/ffmpeg-static/ffmpeg",
);
const FFMPEG = process.env.FFMPEG || (existsSync(local) ? local : "ffmpeg");

export function dice(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (low, high) => low + (high - low) * next();
  return next;
}
export const tape = (seconds) => new Float32Array(Math.ceil(seconds * RATE));
export const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** Smooth random curve, `rate` turns a second, 0 to 1. `loop`: its period. */
export function wander(random, rate, loop = 0) {
  const n = loop ? Math.max(4, Math.round(loop * rate)) : 512;
  const values = Array.from({ length: n }, random);
  const pace = loop ? n / loop : rate;
  return (t) => {
    const x = t * pace,
      i = Math.floor(x),
      f = x - i,
      s = f * f * (3 - 2 * f);
    const at = (k) => values[((k % n) + n) % n];
    return at(i) + (at(i + 1) - at(i)) * s;
  };
}

/** Rings the modes of a struck body: [hertz, seconds to fall 60 dB, gain]. */
export function strike(out, at, modes, gain = 1, random = Math.random) {
  const start = Math.floor(at * RATE);
  for (const [hz, fall, level] of modes) {
    const step = (2 * Math.PI * hz) / RATE,
      decay = Math.exp(-6.9 / (fall * RATE)),
      count = Math.min(out.length - start, Math.ceil(fall * RATE * 1.1));
    let a = gain * level,
      phase = random() * 0.6;
    // A blow is not a step: the lower the mode, the softer its attack.
    const attack = Math.min(220, RATE / hz / 2);
    for (let i = 0; i < count; i++) {
      out[start + i] += Math.sin(phase) * a * Math.min(1, i / attack);
      phase += step;
      a *= decay;
    }
  }
  return out;
}
/** Modes of an irregular body between two pitches. */
export function body(random, low, high, count, fall, bright = 1) {
  return Array.from({ length: count }, (_, i) => {
    const hz = low * (high / low) ** ((i + random() * 0.9) / count);
    return [
      hz,
      fall * (low / hz) ** 0.55 * random.range(0.6, 1.4),
      random.range(0.3, 1) * (low / hz) ** (1 / bright - 0.4),
    ];
  });
}

/** Noise through a resonant filter whose shape follows the clock. */
export function air(
  out,
  random,
  { at = 0, seconds, level, hz, q = 0.7, kind = "low" },
) {
  const start = Math.floor(at * RATE),
    count = Math.min(out.length - start, Math.floor(seconds * RATE));
  let low = 0,
    band = 0;
  for (let i = 0; i < count; i++) {
    const t = i / RATE;
    const f = 2 * Math.sin((Math.PI * Math.min(9000, hz(t))) / (RATE * 2)),
      damping = 1 / (typeof q === "function" ? q(t) : q);
    const white = random() * 2 - 1;
    // Two passes a sample keep this filter stable up to the top octave.
    for (let k = 0; k < 2; k++) {
      low += f * band;
      band += f * (white - low - damping * band);
    }
    out[start + i] += (kind === "low" ? low : band) * level(t);
  }
  return out;
}

/** Loose dirt crushed under a sole: many tiny bursts, denser at first. */
export function grit(out, random, count, seconds, level, [low, high]) {
  for (let i = 0; i < count; i++) {
    const at = random() ** 1.5 * seconds,
      length = random.range(0.003, 0.009),
      hz = random.range(low, high),
      gain = level * random.range(0.3, 1) * (1 - at / seconds / 1.4);
    air(out, random, {
      at,
      seconds: length,
      kind: "band",
      q: 1.6,
      level: (t) => gain * Math.sin((Math.PI * t) / length),
      hz: () => hz,
    });
  }
}

/** A drop falling in shallow water, sometimes with a second one behind it. */
export function droplet(random) {
  const out = tape(0.5),
    base = random.range(620, 1450),
    drops = random() < 0.4 ? 2 : 1;
  for (let k = 0; k < drops; k++) {
    const start = Math.floor(k * random.range(0.09, 0.19) * RATE);
    let phase = 0;
    for (let i = 0; i < 0.2 * RATE; i++) {
      const t = i / RATE;
      phase += (2 * Math.PI * base * (1 + 0.75 * ramp(t, 0, 0.03))) / RATE;
      out[start + i] +=
        Math.sin(phase) * Math.exp(-t * 48) * Math.min(1, i / 30) * 0.8;
    }
  }
  return out;
}

/** Wood or iron that sticks, then slips: a run of tiny blows on one body. */
export function creak(out, random, { at = 0, seconds, pace, level, modes }) {
  const pulses = tape(seconds + 0.02);
  for (let t = 0; t < seconds;) {
    pulses[Math.floor(t * RATE)] += level(t) * random.range(0.55, 1);
    t += 1 / Math.max(3, pace(t) * random.range(0.86, 1.16));
  }
  const start = Math.floor(at * RATE);
  for (const [hz, fall, gain] of modes) {
    const r = Math.exp(-6.9 / (fall * RATE)),
      c = 2 * r * Math.cos((2 * Math.PI * hz) / RATE);
    let y1 = 0,
      y2 = 0;
    const scale = gain * Math.sin((2 * Math.PI * hz) / RATE);
    for (let i = 0; start + i < out.length; i++) {
      const y = (pulses[i] || 0) + c * y1 - r * r * y2;
      out[start + i] += y1 * scale;
      y2 = y1;
      y1 = y;
    }
  }
  return out;
}

/** Eight crossed delay lines: a room, as `[left, right]`. */
export function room(input, { seconds, tone = 0.4, size = 1, tail = seconds }) {
  const lengths = [1687, 1931, 2203, 2521, 2897, 3323, 3797, 4337].map((n) =>
    Math.round(n * size),
  );
  const lines = lengths.map((n) => ({
    data: new Float32Array(n),
    at: 0,
    low: 0,
    gain: 10 ** ((-3 * n) / (seconds * RATE)),
  }));
  const count = input.length + Math.floor(tail * RATE);
  const left = new Float32Array(count),
    right = new Float32Array(count);
  const taps = new Float32Array(8);
  for (let i = 0; i < count; i++) {
    const dry = input[i] || 0;
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const line = lines[k];
      line.low += (line.data[line.at] - line.low) * tone;
      taps[k] = line.low * line.gain;
      sum += taps[k];
    }
    for (let k = 0; k < 8; k++) {
      const line = lines[k];
      line.data[line.at] = dry + taps[k] - sum / 4;
      line.at = (line.at + 1) % line.data.length;
    }
    left[i] = taps[0] + taps[2] - taps[5] + taps[7];
    right[i] = taps[1] - taps[3] + taps[4] + taps[6];
  }
  return [left, right];
}
export function mix(out, source, { at = 0, gain = 1, rate = 1 } = {}) {
  const start = Math.floor(at * RATE);
  for (let i = 0; start + i < out.length; i++) {
    const x = i * rate,
      k = Math.floor(x);
    if (k + 1 >= source.length) break;
    if (start + i < 0) continue;
    out[start + i] +=
      (source[k] + (source[k + 1] - source[k]) * (x - k)) * gain;
  }
  return out;
}
export function finish(channels, { peak = 0.9, fade = 0.02 } = {}) {
  let top = 0;
  for (const c of channels) for (const v of c) top = Math.max(top, Math.abs(v));
  const n = Math.floor(fade * RATE);
  for (const c of channels)
    for (let i = 0; i < c.length; i++) {
      const edge = n ? Math.min(1, i / 60, (c.length - 1 - i) / n) : 1;
      c[i] *= (peak / (top || 1)) * edge;
    }
  return channels;
}
export function read(file) {
  const { stdout, status } = spawnSync(
    FFMPEG,
    ["-v", "error", "-i", file, "-ac", "1", "-ar", RATE, "-f", "f32le", "-"],
    { maxBuffer: 1 << 28 },
  );
  if (status) throw new Error("Unreadable sound: " + file);
  return new Float32Array(
    stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length),
  );
}
export function write(file, channels, quality = "96k") {
  const n = channels[0].length,
    data = new Float32Array(n * channels.length);
  channels.forEach((c, k) => {
    for (let i = 0; i < n; i++) data[i * channels.length + k] = c[i];
  });
  const { status, stderr } = spawnSync(
    FFMPEG,
    // prettier-ignore
    ["-v", "error", "-y", "-f", "f32le", "-ar", RATE, "-ac", channels.length,
     "-i", "-", "-map_metadata", "-1", "-b:a", quality, file].map(String),
    { input: Buffer.from(data.buffer), maxBuffer: 1 << 28 },
  );
  if (status) throw new Error(String(stderr));
}
