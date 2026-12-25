import * as T from "three";

const BANK_URL = "/audio/place/manifest.json";
/** Recordings kept per kind of sound on phones. */
const MOBILE_TAKES = 2;

/**
 * What a place sounds like when nobody touches it: its ambience, and single
 * sounds set somewhere in space, dulled by walls and answered by the room.
 */
export class PlaceAudio {
  constructor(sound, mobile = false) {
    this.sound = sound;
    this.mobile = mobile;
    this.buffers = new Map();
    this.last = new Map();
    this.beds = new Map();
    this.live = new Set();
    this.ready = false;
  }
  get ctx() {
    return this.sound.ctx;
  }
  async decode(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return this.ctx.decodeAudioData(await response.arrayBuffer());
  }
  load() {
    this.loading ||= (async () => {
      const manifest = await (await fetch(BANK_URL)).json();
      const jobs = Object.entries(manifest).flatMap(([name, files]) => {
        this.buffers.set(name, []);
        return (this.mobile ? files.slice(0, MOBILE_TAKES) : files).map(
          (file) => [
            name,
            new URL(file, new URL(BANK_URL, location.href)).href,
          ],
        );
      });
      const worker = async () => {
        for (let job; (job = jobs.shift());)
          try {
            this.buffers.get(job[0]).push(await this.decode(job[1]));
          } catch (error) {
            console.warn("Place sound unavailable", job[1], error);
          }
      };
      await Promise.all(Array.from({ length: this.mobile ? 3 : 6 }, worker));
      this.ready = true;
    })();
    return this.loading;
  }
  /** Ambience of a map: `{file, gain, loop: [from, to]}`. Kept once decoded. */
  async prepareBed(bed) {
    if (this.beds.has(bed.file)) return;
    this.beds.set(bed.file, await this.decode(bed.file));
  }
  attach(run, camera, bed) {
    this.run = run;
    this.camera = camera;
    this.output = this.ctx.createGain();
    this.output.connect(this.sound.master);
    this.bed = bed;
    this.offset = 0;
    // Outside, all of it; behind walls, only what goes through them.
    this.wall = this.ctx.createBiquadFilter();
    this.wall.type = "lowpass";
    this.wall.frequency.value = 18000;
    this.level = this.ctx.createGain();
    this.level.gain.value = bed.gain;
    this.wall.connect(this.level);
    this.level.connect(this.output);
    this.setPaused(false);
  }
  setPaused(paused) {
    const buffer = this.beds.get(this.bed?.file),
      { ctx } = this;
    if (paused)
      this.drone?.volume.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    if (paused && this.source) {
      this.offset += ctx.currentTime - this.started;
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    } else if (!paused && buffer && !this.source) {
      const [from, to] = this.bed.loop || [0, buffer.duration];
      this.source = ctx.createBufferSource();
      Object.assign(this.source, {
        buffer,
        loop: true,
        loopStart: from,
        loopEnd: to,
      });
      this.source.connect(this.wall);
      this.started = ctx.currentTime;
      this.source.start(0, from + (this.offset % (to - from)));
    }
  }
  /** `open`: how much sky the listener stands under, 0 to 1. */
  shelter(open) {
    if (!this.wall) return;
    const at = this.ctx.currentTime;
    this.wall.frequency.setTargetAtTime(700 + 9000 * open * open, at, 0.5);
    this.level.gain.setTargetAtTime(
      this.bed.gain * (0.5 + 0.5 * open),
      at,
      0.5,
    );
  }
  pick(name) {
    const takes = this.buffers.get(name);
    if (!takes?.length) return null;
    let i = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && i === this.last.get(name))
      i = (i + 1) % takes.length;
    this.last.set(name, i);
    return takes[i];
  }
  /**
   * Plays one sound, at `position` or on the wearer. `echo`: how much of it
   * the room returns. Returns its length in seconds, 0 when unavailable.
   */
  play(
    name,
    { position, gain = 1, rate = 1, delay = 0, echo = 0.3, dull = 0 } = {},
  ) {
    const buffer = this.output && !this.sound.asleep && this.pick(name);
    if (!buffer) return 0;
    const { ctx } = this,
      nodes = [];
    const chain = (node) => {
      nodes.at(-1)?.connect(node);
      nodes.push(node);
      return node;
    };
    const source = chain(ctx.createBufferSource());
    source.buffer = buffer;
    source.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    const volume = chain(ctx.createGain());
    volume.gain.value = gain;
    const ear = this.camera.position;
    const far = position ? position.distanceTo(ear) : 0;
    const wall = position && !this.run.world.site.clear(ear, position);
    if (position || dull) {
      const filter = chain(ctx.createBiquadFilter());
      filter.type = "lowpass";
      filter.frequency.value = dull || (wall ? 950 : 16000 / (1 + far * 0.16));
    }
    const { reverb } = this.sound.armory || {};
    if (reverb && echo) {
      // The room answers even when the source itself is far away.
      const send = ctx.createGain();
      send.gain.value = echo / (1 + far * 0.055);
      nodes.at(-1).connect(send);
      send.connect(reverb);
      source.addEventListener("ended", () => send.disconnect());
    }
    if (position) {
      const panner = chain(ctx.createPanner());
      panner.panningModel = this.mobile ? "equalpower" : "HRTF";
      panner.refDistance = 3.2;
      panner.rolloffFactor = 0.9;
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
    }
    nodes.at(-1).connect(this.output);
    this.live.add(source);
    source.addEventListener("ended", () => {
      nodes.forEach((node) => node.disconnect());
      this.live.delete(source);
    });
    source.start(ctx.currentTime + delay);
    return buffer.duration / rate;
  }
  /**
   * Current in old coils, from the machine nearest to the wearer. `level`:
   * what it receives, 0 to 1.
   */
  hum({ position, level }) {
    if (!this.output || (!level && !this.drone)) return;
    const { ctx } = this,
      at = ctx.currentTime;
    if (!this.drone) {
      const volume = ctx.createGain(),
        dull = ctx.createBiquadFilter(),
        panner = ctx.createPanner();
      volume.gain.value = 0;
      dull.type = "lowpass";
      dull.frequency.value = 420;
      panner.refDistance = 1.3;
      panner.rolloffFactor = 1.7;
      dull.connect(volume).connect(panner).connect(this.output);
      // The mains, and two windings slightly out of tune with each other.
      const tones = [
        [50, "sine", 0.5],
        [100, "sawtooth", 0.34],
        [100.6, "sawtooth", 0.24],
      ].map(([pitch, type, share]) => {
        const tone = ctx.createOscillator(),
          part = ctx.createGain();
        tone.type = type;
        tone.frequency.value = pitch;
        part.gain.value = share;
        tone.connect(part).connect(dull);
        tone.start();
        return tone;
      });
      this.drone = { volume, panner, tones };
    }
    const { volume, panner } = this.drone;
    volume.gain.setTargetAtTime(level * 0.16, at, 0.25);
    for (const axis of ["X", "Y", "Z"])
      panner["position" + axis].value = position[axis.toLowerCase()];
  }
  detach() {
    if (!this.output) return;
    this.setPaused(true);
    for (const tone of this.drone?.tones || []) tone.stop();
    this.drone?.panner.disconnect();
    this.drone = null;
    for (const source of this.live) source.stop();
    for (const node of [this.wall, this.level, this.output]) node.disconnect();
    this.output = this.run = this.bed = this.wall = null;
  }
}

/** The ears are the camera's. */
const ahead = new T.Vector3();
export function listenFrom(ctx, camera) {
  const { listener } = ctx,
    { x, y, z } = camera.position;
  camera.getWorldDirection(ahead);
  if (!listener.positionX) {
    listener.setPosition(x, y, z);
    listener.setOrientation(ahead.x, ahead.y, ahead.z, 0, 1, 0);
    return;
  }
  const at = ctx.currentTime;
  for (const [name, value] of [
    ["positionX", x],
    ["positionY", y],
    ["positionZ", z],
    ["forwardX", ahead.x],
    ["forwardY", ahead.y],
    ["forwardZ", ahead.z],
    ["upX", 0],
    ["upY", 1],
    ["upZ", 0],
  ])
    listener[name].setValueAtTime(value, at);
}
