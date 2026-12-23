// How the infected die: caught in the middle of a step, the muscles let go
// one group after the other and ragdoll.mjs does the rest.
import { buildGait } from "./gaits.mjs";
import { RAG_FPS, letGo } from "./ragdoll.mjs";
import { place, poseFrame, toPose } from "./floor.mjs";
import { B, ease } from "./takes.mjs";

const GROUPS = [
  ["hips", /thigh/],
  ["knees", /calf|foot/],
  ["spine", /belly|chest/],
  ["neck", /head/],
  ["arms", /upper|fore|hand/],
];

// from: the gait it dies in, and where in its loop; tone: when each group of
// muscles starts to fail and when nothing is left [from, to, how much of its
// strength it had]; pushes, drift: see letGo().
export const DEATHS = {
  // Shot through the brain: everything goes at once, it folds where it was.
  death_collapse: {
    from: ["walk_shamble", 0.3],
    seconds: 2.2,
    tone: {
      hips: [0, 0.08, 0.3],
      knees: [0, 0.08, 0.3],
      spine: [0, 0.2, 0.3],
      neck: [0, 0.05, 0.3],
      arms: [0, 0.1, 0.3],
    },
  },
  // The same, but it sits down on its heels and tips over backwards.
  death_heap: {
    from: ["walk_twist", 0.75],
    seconds: 2.4,
    drift: [0, 0, -0.7],
    tone: {
      hips: [0, 0.1, 0.3],
      knees: [0, 0.1, 0.2],
      spine: [0.1, 0.5, 0.4],
      neck: [0, 0.05, 0.3],
      arms: [0, 0.1, 0.3],
    },
  },
  // Its legs stop, the rest keeps walking: down on its face, arms trailing.
  death_face: {
    from: ["walk_drunk", 0.2],
    seconds: 2.4,
    drift: [0, 0, 0.25],
    tone: {
      hips: [0, 0.25, 0.6],
      knees: [0, 0.25, 0.6],
      spine: [0.2, 0.7, 0.6],
      neck: [0, 0.3, 0.6],
      arms: [0, 0.1, 0.3],
    },
  },
  // Drops to its knees, stays there swaying, then goes over.
  death_knees: {
    from: ["walk_hurt", 0.4],
    seconds: 3,
    tone: {
      hips: [0.75, 1.15, 0.9],
      knees: [0, 0.16, 0.4],
      spine: [0.85, 1.25, 1],
      neck: [0.2, 0.7, 1],
      arms: [0, 0.2, 0.4],
    },
  },
  // Hit in the chest: rocked back on its heels, over it goes.
  death_back: {
    from: ["walk_slouch", 0.2],
    seconds: 2.3,
    pushes: [
      { at: 0, part: "chest", impulse: [8, 0, -115], where: [0, 0.07, 0] },
    ],
    tone: {
      hips: [0.1, 0.4, 0.9],
      knees: [0.2, 0.5, 1],
      spine: [0.1, 0.5, 0.7],
      neck: [0, 0.2, 0.4],
      arms: [0, 0.1, 0.3],
    },
  },
  // Spun round by a shot in the shoulder, down on its side.
  death_side: {
    from: ["walk_limp", 0.6],
    seconds: 2.4,
    pushes: [
      { at: 0, part: "chest", impulse: [-32, 0, -42], where: [0.17, 0.12, 0] },
    ],
    tone: {
      hips: [0.05, 0.35, 0.7],
      knees: [0.05, 0.35, 0.7],
      spine: [0.1, 0.5, 0.7],
      neck: [0, 0.2, 0.4],
      arms: [0, 0.1, 0.3],
    },
  },
  // Thrown off its feet.
  death_blast: {
    from: ["walk_fast", 0.1],
    seconds: 2.3,
    pushes: [
      { at: 0, part: "chest", impulse: [14, 40, -150], where: [0.03, 0.05, 0] },
      { at: 0, part: "hips", impulse: [0, 45, -110] },
    ],
    tone: {
      hips: [0, 0.3, 0.4],
      knees: [0, 0.3, 0.4],
      spine: [0, 0.4, 0.5],
      neck: [0, 0.2, 0.3],
      arms: [0, 0.2, 0.2],
    },
  },
  // Cut down in full flight: the front leg folds, the rest goes over it.
  death_tumble: {
    from: ["run_crazed", 0.1],
    seconds: 2.6,
    drift: [0, 0, -0.9],
    tone: {
      hips: [0, 0.2, 0.5],
      knees: [0, 0.1, 0.4],
      spine: [0, 0.4, 0.6],
      neck: [0, 0.2, 0.4],
      arms: [0, 0.2, 0.3],
    },
  },
};

/**
 * thud: when the trunk hits the floor; pace: how fast it was walking (m/s);
 * ahead: how far in front of it the head ever gets (m).
 */
export function buildDeath(target, probes, name, sources) {
  const { from, tone, seconds, ...options } = DEATHS[name];
  const t = buildGait(target, from[0], sources);
  const n = t.frames.length,
    i = Math.round(from[1] * n) % (n - 1);
  const [pose, next] = [i, i + 1].map((k) => {
    const p = toPose(target, t.frames[k]);
    p.root.z -= (t.stride * i) / n;
    return p;
  });
  const { poses, thud } = letGo(target, probes, [pose, next, 1 / t.fps], {
    seconds,
    ...options,
    tone: (part, at) => {
      const [group] = GROUPS.find(([, test]) => test.test(part));
      const [start, end, strength] = tone[group];
      return strength * (1 - ease(start, end, at)) + 0.004;
    },
  });
  return {
    fps: RAG_FPS,
    rootName: target.joints[0].name,
    frames: poses.map((p) => poseFrame(target, p)),
    poses,
    thud: +thud.toFixed(2),
    pace: +((t.stride * t.fps) / n + (options.drift?.[2] || 0)).toFixed(2),
    ahead: +Math.max(
      ...poses.map((p) => place(target, p).get(B("Head")).z),
    ).toFixed(2),
  };
}
