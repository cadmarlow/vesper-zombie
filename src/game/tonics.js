import { PERKS } from "../content/rules.js";
import { REMEDY, SERUM, TONIC } from "../content/services.js";
import { standing } from "./condition.js";
import { inject } from "./serum.js";

/** A bottle: its clock, what is heard, what the first gulp changes. */
const DRINK = {
    times: TONIC,
    voice: "tonicCue",
    cues: [
      [TONIC.grasp, "take"],
      [TONIC.crack, "crack"],
      [TONIC.open, "open"],
      [TONIC.consume, "sip"],
      [TONIC.secondSip, "sip"],
      [TONIC.breathe, "breathe"],
      [TONIC.shatter, "toss"],
    ],
    take({ owner, kind }, { emit }) {
      if (!owner.perks.includes(kind)) owner.perks.push(kind);
      if (kind === "health") owner.health = owner.maxHealth = 180;
      emit("toast", {
        title: PERKS[kind].name,
        text: PERKS[kind].description,
      });
    },
  },
  /** A syringe: the same, from the push of the thumb. */
  SHOT = {
    times: SERUM,
    voice: "serumCue",
    cues: [
      [SERUM.grasp, "unclip"],
      [SERUM.uncap, "uncap"],
      [SERUM.purge, "purge"],
      [SERUM.prick, "prick"],
      [SERUM.consume, "push"],
      [SERUM.pull, "pull"],
      [SERUM.shatter, "toss"],
    ],
    /** What the body makes of it, besides. */
    feel: { prick: "sting", push: "rush" },
    take: (_, { run }) => inject(run),
  };

/** What goes with a kind that can be taken; null for anything else. */
const courseOf = (kind) =>
  kind === REMEDY ? SHOT : PERKS[kind] ? DRINK : null;

/**
 * Owns what was paid for at a machine, a tonic or a dose of serum, until it is
 * taken; then lets the hands recover. Both keep `run.tonic`: while it is there
 * the hands are busy.
 */
export class TonicSystem {
  constructor({ run, view, input, sound, emit }, { updateHUD, setGun }) {
    Object.assign(this, { run, view, input, sound, emit });
    this.updateHUD = updateHUD;
    this.setGun = setGun;
  }
  start(kind, cost) {
    if (
      !courseOf(kind) ||
      this.run.state !== "playing" ||
      !standing(this.run) ||
      this.run.tonic
    )
      return false;
    // A switch changes the slot before the old weapon has finished lowering.
    // Settle that selection before the drink replaces its pending draw.
    if (this.run.pendingDraw > 0) {
      // One still on its way asks for another draw, after the drink.
      this.run.pendingDraw = 0;
      this.setGun?.();
    }
    const state = (this.run.tonic = {
      kind,
      cost,
      elapsed: 0,
      consumed: false,
      owner: this.run.player,
    });
    this.run.reloadTime = 0;
    this.run.shellReload = null;
    this.input.mouse.fire = this.input.mouse.aim = false;
    this.view.viewModel?.startTonic(state);
    return true;
  }
  update(dt) {
    const state = this.run.tonic;
    if (!state || this.run.state === "paused") return;
    if (
      this.run.state !== "playing" ||
      !standing(this.run) ||
      this.run.player !== state.owner
    ) {
      this.cancel();
      return;
    }
    const { times, cues, voice, feel, take } = courseOf(state.kind),
      prev = state.elapsed;
    state.elapsed = Math.min(times.duration, state.elapsed + Math.max(0, dt));
    for (const [time, cue] of cues)
      if (prev < time && state.elapsed >= time) {
        this.sound[voice]?.(cue);
        if (feel?.[cue]) this.run.bodyCamera?.[feel[cue]]();
      }
    if (!state.consumed && state.elapsed >= times.consume) {
      state.consumed = true;
      take(state, this);
      this.updateHUD();
    }
    if (state.elapsed >= times.duration) {
      this.run.tonic = null;
      this.view.viewModel?.finishTonic();
      this.run.shotTimer = Math.max(this.run.shotTimer || 0, 0.1);
      this.updateHUD();
    }
  }
  /** Dropped before it was taken, it is given back. */
  cancel() {
    const state = this.run.tonic;
    if (!state) return;
    this.run.tonic = null;
    if (!state.consumed && this.run.player === state.owner)
      state.owner.points += state.cost;
    this.view.viewModel?.finishTonic();
    if (this.run.state === "playing" || this.run.state === "paused")
      this.updateHUD();
  }
}
