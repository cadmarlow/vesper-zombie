// Procedural effects and the creator's locally hosted soundtrack.
import { Score } from "./music.js";
export class Sound {
  constructor() {
    this.ctx = null;
    this.volume = 0.65;
    this.stepIndex = 0;
  }
  async init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      // Everything goes through the wearer's ears: a blast shuts them.
      this.ears = this.ctx.createBiquadFilter();
      this.ears.type = "lowpass";
      this.ears.frequency.value = this.ctx.sampleRate / 2;
      // The microphone of the camera turns itself down when it is too loud.
      this.limiter = this.ctx.createDynamicsCompressor();
      Object.entries({
        threshold: -9,
        knee: 6,
        ratio: 14,
        attack: 0.002,
        release: 0.32,
      }).forEach(([name, value]) => (this.limiter[name].value = value));
      this.master.connect(this.ears);
      this.ears.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);
      this.score = new Score(this.ctx, this.master);
      this.score.selection = this.musicSelection || "random";
      const length = this.ctx.sampleRate * 4;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.ambient();
      // The drone and reverb otherwise keep the audio thread busy while the
      // tab is hidden; the music bus already mutes itself there.
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          this.score.audio.pause();
          this.ctx.suspend().catch(() => {});
        } else {
          this.ctx.resume().catch(() => {});
          this.score.unlock();
        }
      });
    }
    this.score.unlock();
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }
  /** Its clock is stopped: what starts now would all come out at once later. */
  get asleep() {
    return !!this.ctx?.state && this.ctx.state !== "running";
  }
  setVolume(v) {
    this.volume = v;
    if (this.master)
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }
  setMusicVolume(v) {
    this.musicVolume = v;
    this.score?.setVolume(v);
  }
  setMusicTrack(selection = "random") {
    this.musicSelection = selection;
    this.score?.select(selection);
  }
  music(state) {
    if (!this.score) return;
    this.score.setVolume(this.musicVolume ?? 0.75);
    this.score.tick(state);
  }
  tone(
    freq,
    duration = 0.2,
    volume = 0.15,
    type = "sine",
    endFreq = 0,
    delay = 0,
  ) {
    if (!this.ctx || this.asleep) return;
    const t = this.ctx.currentTime + delay,
      o = this.ctx.createOscillator(),
      g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq)
      o.frequency.exponentialRampToValueAtTime(
        Math.max(10, endFreq),
        t + duration,
      );
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    o.connect(g);
    g.connect(this.master);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
    o.start(t);
    o.stop(t + duration + 0.02);
  }
  noise(duration = 0.15, volume = 0.2, cutoff = 1500, delay = 0, pan = 0) {
    if (!this.ctx || this.asleep) return;
    const t = this.ctx.currentTime + delay,
      s = this.ctx.createBufferSource(),
      f = this.ctx.createBiquadFilter(),
      g = this.ctx.createGain(),
      p = this.ctx.createStereoPanner();
    s.buffer = this.noiseBuffer;
    // Long swells (wave call, generator) outlast the random offset: loop.
    s.loop = true;
    f.type = "lowpass";
    f.frequency.value = cutoff;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    p.pan.value = pan;
    s.connect(f);
    f.connect(g);
    g.connect(p);
    p.connect(this.master);
    s.onended = () => {
      s.disconnect();
      f.disconnect();
      g.disconnect();
      p.disconnect();
    };
    s.start(t, Math.random() * 2);
    s.stop(t + duration);
  }
  ambient() {
    const ctx = this.ctx;
    this.ambience = ctx.createGain();
    this.ambience.gain.value = 0.5;
    this.ambience.connect(this.master);
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = [36.7, 55.1, 73.6][i];
      g.gain.value = 0.027;
      o.connect(g);
      g.connect(this.ambience);
      o.start();
    }
    const s = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    s.buffer = this.noiseBuffer;
    s.loop = true;
    filter.type = "lowpass";
    filter.frequency.value = 280;
    const g = ctx.createGain();
    g.gain.value = 0.09;
    s.connect(filter);
    filter.connect(g);
    g.connect(this.ambience);
    s.start();
  }
  /** Weapon report; recordings once the armory bank is decoded. */
  shot(def, options = {}) {
    if (this.armory?.ready) {
      this.armory.shot(def.look || "marauder", options);
      return;
    }
    // A few percent of pitch drift keeps automatic fire from sounding looped.
    const drift = 0.94 + Math.random() * 0.12;
    this.noise(0.15 + def.recoil, 0.28, (def.energy ? 3300 : 1900) * drift);
    this.tone(def.sound * drift, 0.19, 0.32, "triangle", 35);
    this.noise(0.24, 0.1, 800, 0.055);
    if (def.energy) {
      this.tone(970, 0.28, 0.12, "sawtooth", 130);
      this.tone(1440, 0.3, 0.07, "sine", 480);
    } else this.tone(2100, 0.035, 0.065, "square", 1300);
  }
  /** The wearer's boots. `ground`: "earth", "wet" or a hard floor. */
  step(sprint, crouch = false, ground = "hard") {
    const name = { earth: "mud", wet: "wade" }[ground] || "foot";
    const gain = crouch ? 0.09 : sprint ? 0.46 : 0.25;
    if (
      this.place?.play(name, { gain, rate: sprint ? 1.05 : 0.95, echo: 0.22 })
    ) {
      if (!crouch) this.place.play("gear", { gain: gain * 0.3, echo: 0 });
      return;
    }
    this.noise(
      0.065,
      crouch ? 0.025 : sprint ? 0.13 : 0.057,
      450,
      0,
      this.stepIndex++ % 2 ? 0.25 : -0.25,
    );
    this.tone(70, 0.08, 0.035, "sine", 35);
  }
  hit(head = false) {
    this.noise(0.07, 0.07, 2800);
    this.tone(head ? 1400 : 850, 0.065, 0.05, "triangle", 450);
  }
  flesh(headKill = false, pan = 0) {
    this.noise(
      headKill ? 0.18 : 0.075,
      headKill ? 0.12 : 0.045,
      headKill ? 1050 : 720,
      0,
      pan,
    );
    this.tone(
      headKill ? 110 : 150,
      headKill ? 0.12 : 0.06,
      headKill ? 0.09 : 0.025,
      "triangle",
      38,
    );
    if (headKill) this.noise(0.055, 0.065, 2400, 0.025, pan);
  }
  hurt() {
    this.place?.play("gasp", { gain: 0.5, rate: 0.92, echo: 0.1 });
    this.noise(0.28, 0.26, 380);
    this.tone(65, 0.27, 0.26, "sine", 29);
  }
  reload(duration) {
    this.noise(0.06, 0.14, 2600);
    this.tone(350, 0.06, 0.04, "square", 120);
    this.noise(0.08, 0.14, 2200, duration * 0.65);
    this.noise(0.09, 0.18, 3100, duration * 0.9);
  }
  /** The bell nobody rings. Synthesized until the place is loaded. */
  wave() {
    if (this.place?.play("bell", { gain: 0.8, dull: 2600, echo: 0.5 })) {
      this.place.play("bell", {
        gain: 0.5,
        rate: 0.97,
        delay: 3.1,
        dull: 1500,
        echo: 0.6,
      });
      return;
    }
    for (const [i, hz] of [73.4, 110, 146.8, 155.5].entries())
      this.tone(hz, 2.5, 0.085, "triangle", 0, i * 0.14);
    this.noise(2, 0.11, 220);
  }
  /** A bottle taken in hand, its wax, its cork, two gulps, a breath, and what
   * becomes of it once it is thrown away. */
  tonicCue(cue) {
    const { place } = this;
    if (cue === "take") {
      this.noise(0.12, 0.075, 700);
      place?.play("hit-ceramic", { gain: 0.16, rate: 1.2, echo: 0.1 });
    } else if (cue === "crack")
      place?.play("hit-ceramic", { gain: 0.2, rate: 1.65, echo: 0.05 });
    else if (cue === "open") {
      this.noise(0.07, 0.16, 4600);
      this.tone(1300, 0.045, 0.045, "sine", 2200);
      this.noise(0.16, 0.04, 2400, 0.04);
      place?.play("hit-wood", { gain: 0.14, rate: 1.7, dull: 2600, echo: 0.1 });
    } else if (cue === "sip") {
      this.noise(0.15, 0.07, 650);
      this.tone(190, 0.12, 0.035, "sine", 115, 0.025);
      this.tone(280, 0.08, 0.02, "sine", 155, 0.11);
    } else if (cue === "breathe")
      place?.play("gasp", { gain: 0.3, rate: 0.96, echo: 0.1 });
    else if (cue === "toss" && place) {
      // It breaks on the left, lower down.
      const { camera } = place,
        position = camera.position.clone().set(-3, -1.4, -2.6);
      camera.localToWorld(position);
      place.play("glass", { gain: 0.55, position, echo: 0.5 });
    }
  }
  /** A syringe out of its clip, the rubber off, the air chased, the needle, the
   * push, the way out, and the glass that breaks where it lands. */
  serumCue(cue) {
    const { place } = this,
      say = (name, how) => place?.play(name, { echo: 0.06, ...how });
    if (cue === "unclip") say("unclip", { gain: 0.42 });
    else if (cue === "uncap") say("uncap", { gain: 0.5 });
    else if (cue === "purge") {
      this.noise(0.07, 0.03, 5200);
      say("drip", { gain: 0.16, rate: 1.7, delay: 0.16 });
    } else if (cue === "prick") {
      say("prick", { gain: 0.62 });
      say("gasp", { gain: 0.26, rate: 1.12, delay: 0.05 });
    } else if (cue === "push") {
      say("plunge", { gain: 0.5 });
      say("heart", { gain: 0.75, rate: 0.9, delay: 0.35, echo: 0 });
      say("heart", { gain: 0.6, rate: 0.96, delay: 1.05, echo: 0 });
    } else if (cue === "pull") {
      say("prick", { gain: 0.24, rate: 1.4 });
      say("breath", { gain: 0.4, rate: 0.9, delay: 0.12 });
    } else if (cue === "toss" && place) {
      // On the right, against the wall.
      const { camera } = place,
        position = camera.position.clone().set(2.4, -1.5, -2);
      camera.localToWorld(position);
      say("tinkle", { gain: 0.5, position, echo: 0.5 });
    }
  }
  /** Essence is what is left of the dead: spending it is heard. */
  purchase() {
    if (this.place?.play("whisper", { gain: 0.34, rate: 1.22, echo: 0.9 })) {
      this.place.play("heart", { gain: 0.6, rate: 0.7, echo: 0.6 });
      return;
    }
    [440, 554, 660].forEach((f, i) =>
      this.tone(f, 0.25, 0.08, "sine", 0, i * 0.09),
    );
  }
  reliquary(cue, gain = 1, rarity = "RARE", cycle = 0) {
    if (gain < 0.005) return;
    const tone = (f, d, v, type = "sine", end = 0, delay = 0) =>
      this.tone(f, d, v * gain, type, end, delay);
    const noise = (d, v, cutoff, delay = 0, pan = 0) =>
      this.noise(d, v * gain, cutoff, delay, pan);
    if (cue === "open") {
      // Two heavy locks, timber strain, then the resonant chamber wakes.
      noise(0.18, 0.16, 1600, 0, -0.25);
      noise(0.14, 0.12, 2200, 0.12, 0.25);
      tone(78, 0.55, 0.15, "triangle", 32);
      noise(0.65, 0.07, 480, 0.18);
      tone(146.83, 0.8, 0.055, "sine", 73.42, 0.25);
      tone(220, 0.7, 0.025, "sine", 293.66, 0.32);
    } else if (cue === "tick") {
      const notes = [293.66, 349.23, 440, 523.25, 587.33];
      const f = notes[Math.max(0, cycle) % notes.length];
      noise(0.04, 0.045, 2600);
      tone(f, 0.16 + Math.max(0, cycle - 10) * 0.04, 0.043, "triangle");
      tone(f * 2.01, 0.12, 0.012);
      tone(55 + cycle * 3, 0.17, 0.035, "sine", 40);
    } else if (cue === "reveal") {
      const legendary = rarity === "LÉGENDAIRE";
      tone(56, 0.9, 0.2, "sine", 28);
      noise(0.75, 0.14, 1300);
      const chord = legendary
        ? [293.66, 440, 587.33, 739.99, 880]
        : rarity === "ÉPIQUE"
          ? [293.66, 440, 698.46]
          : [293.66, 440, 587.33];
      chord.forEach((f, i) => {
        tone(f, legendary ? 1.45 : 0.9, 0.055, "sine", 0, i * 0.075);
        tone(f * 2.003, 0.65, 0.012, "sine", 0, i * 0.075);
      });
    } else if (cue === "take") {
      noise(0.22, 0.1, 2400);
      [440, 587.33, 880].forEach((f, i) =>
        tone(f, 0.25, 0.065, "sine", 0, i * 0.055),
      );
      tone(65, 0.3, 0.1, "triangle", 30, 0.15);
    } else if (cue === "warning") {
      tone(880, 0.09, 0.035, "sine", 660);
    } else if (cue === "expire") {
      tone(220, 0.6, 0.06, "triangle", 55);
      noise(0.3, 0.12, 650, 0.2);
      tone(48, 0.3, 0.09, "sine", 25, 0.25);
    }
  }
  /** Something hung in the air, and was taken. Each kind sounds like itself. */
  pickup(type) {
    const { place } = this;
    if (!place?.play("gather", { gain: 0.8, echo: 0.5 })) {
      this.tone(650, 0.12, 0.08);
      this.tone(980, 0.23, 0.06, "sine", 0, 0.1);
      return;
    }
    if (type === "health") {
      place.play("gasp", { gain: 0.42, rate: 0.94, delay: 0.3, echo: 0.1 });
      place.play("heart", { gain: 0.7, rate: 0.9, delay: 0.34, echo: 0.2 });
    } else if (type === "ammo") {
      place.play("hit-metal", { gain: 0.5, rate: 0.7, delay: 0.27, echo: 0.3 });
      place.play("slam", { gain: 0.4, rate: 2.1, delay: 0.42, echo: 0.3 });
      this.weaponCue("raise", "vigil");
    } else if (type === "double") {
      place.play("tinkle", { gain: 0.6, rate: 1.2, delay: 0.26, echo: 0.7 });
      place.play("whisper", { gain: 0.32, rate: 1.25, delay: 0.3, echo: 0.9 });
    } else if (type === "insta") {
      place.play("bell", { gain: 0.42, rate: 0.62, delay: 0.26, echo: 0.8 });
      place.play("whisper", { gain: 0.5, rate: 0.72, delay: 0.3, echo: 0.9 });
    }
  }
  /** A grenade at `position`. `near`: 1 at the wearer's feet, 0 far away. */
  explosion(position = null, near = 0) {
    const { place } = this;
    if (place?.play("blast", { position, gain: 1.7, echo: 0.8 })) {
      place.play("rubble", { position, gain: 0.9, delay: 0.3, echo: 0.4 });
      // Pressure is felt before it is heard.
      if (near > 0.1)
        place.play("blast", { gain: near * 0.6, dull: 150, echo: 0 });
    } else {
      this.noise(0.85, 0.6, 700);
      this.tone(85, 0.8, 0.55, "sine", 22);
      this.noise(0.3, 0.3, 3500);
    }
    if (near > 0.2) this.deafen(near);
  }
  /** The world goes dull, a thin whistle stays, then the hearing comes back. */
  deafen(force) {
    if (!this.ears || this.asleep) return;
    const { ctx } = this,
      at = ctx.currentTime,
      seconds = 1.2 + 3.2 * force,
      open = ctx.sampleRate / 2,
      { frequency } = this.ears;
    frequency.cancelScheduledValues(at);
    frequency.setValueAtTime(open, at);
    // The report itself gets through.
    frequency.setTargetAtTime(520 - 260 * force, at + 0.09, 0.05);
    frequency.setTargetAtTime(open, at + 0.3 + seconds * 0.35, seconds * 0.4);
    const whistle = ctx.createGain();
    whistle.gain.setValueAtTime(0.0001, at);
    whistle.gain.linearRampToValueAtTime(
      0.034 * force * this.volume,
      at + 0.25,
    );
    whistle.gain.setTargetAtTime(0, at + 0.4, seconds * 0.38);
    // Past the ears: nothing dulls what rings inside them.
    whistle.connect(ctx.destination);
    for (const [i, hz] of [5870, 5893, 7420].entries()) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.value = hz;
      g.gain.value = [0.5, 0.5, 0.22][i];
      o.connect(g);
      g.connect(whistle);
      o.start(at);
      o.stop(at + 0.4 + seconds * 2.4);
      o.onended = () => {
        o.disconnect();
        g.disconnect();
        if (!i) whistle.disconnect();
      };
    }
  }
  melee() {
    this.noise(0.12, 0.06, 3300);
    this.tone(1700, 0.11, 0.025, "triangle", 700);
  }
  knifeSwing() {
    this.noise(0.18, 0.24, 3100, 0, -0.4);
    this.noise(0.12, 0.12, 1500, 0.045, 0.35);
  }
  knifeImpact(wall = false) {
    this.noise(wall ? 0.1 : 0.16, 0.3, wall ? 4800 : 850);
    this.tone(wall ? 2100 : 115, 0.14, 0.14, "triangle", wall ? 850 : 38);
  }
  powerOn() {
    this.noise(0.18, 0.35, 1900);
    this.tone(32, 2.6, 0.22, "sawtooth", 110);
    for (let i = 0; i < 4; i++) {
      this.noise(0.1, 0.13, 2400, 0.35 + i * 0.6);
      this.tone(73.4 * (i + 1), 2.2, 0.1, "triangle", 0, 0.8 + i * 0.45);
    }
    this.noise(2.2, 0.18, 180, 1.5);
  }
  /** Mechanical cue from a weapon action; false when nothing played. */
  weaponCue(name, id) {
    // The spent vial of the eclipse breaks somewhere behind.
    if (name === "cast")
      this.place?.play("glass", { gain: 0.4, delay: 0.45, echo: 0.5 });
    return this.armory?.ready ? this.armory.cue(name, id) : false;
  }
  click() {
    if (this.weaponCue("dryfire", "vigil")) return;
    this.tone(700, 0.025, 0.035, "sine", 400);
  }
  growl(distance, pan, type) {
    const v = Math.max(0, 1 - distance / 27) * 0.07;
    if (!v) return;
    this.noise(0.55, v, 250 + Math.random() * 250, 0, pan);
    this.tone(
      type === "archon" ? 27 : type === "brute" ? 38 : 63,
      type === "archon" ? 0.8 : 0.55,
      type === "archon" ? v * 1.4 : v,
      "sawtooth",
      30,
    );
  }
  death() {
    this.tone(110, 2.6, 0.22, "sawtooth", 28);
    this.noise(2, 0.16, 500);
  }
}
