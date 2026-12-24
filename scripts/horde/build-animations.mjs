// Builds public/models/horde/horde-anims.glb: the shared zombie animation
// library: CMU motion capture retargeted onto the reduced Rocketbox Biped, then
// impaired, balanced and planted; deaths come from a simulated body. Every clip
// carries its own metadata (loop, natural speed, contacts) in glTF extras.
//
//   node scripts/horde/build-animations.mjs
import fs from "node:fs";
import * as T from "three";
import path from "node:path";
import {
  readTargetSkeleton,
  readBVH,
  retarget,
  buildReference,
  sliceFrames,
  alignStart,
  makeInPlace,
  closeLoop,
  smooth,
  findLoop,
  removeDrift,
  writeLibrary,
} from "./retarget.mjs";
import { CMU_MAP } from "./sources.mjs";
import { GAITS, buildGait, gaitClip } from "./gaits.mjs";
import { STANDS, buildStand, clipOf } from "./stands.mjs";
import { BLOWS, buildBlow, standsOf } from "./blows.mjs";
import { DEATHS, buildDeath } from "./deaths.mjs";
import { GETUPS, buildGetup } from "./getups.mjs";
import { readProbes } from "./floor.mjs";
import {
  cloneClip,
  offset,
  poseClip,
  retime,
  footAnalysis,
  groundClip,
  keyed,
  lockFeet,
  lockLimbs,
  kneesDown,
  kneeClearance,
  ARMS as ARM_CHAINS,
} from "./compose.mjs";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../..",
);
const CACHE = path.join(ROOT, ".cache");
const SOURCES = path.join(CACHE, "horde-sources");
const FPS = 30;
const REFERENCE_CHARACTER = path.join(
  CACHE,
  "horde-build/characters/civilian-08.glb",
);
const OUT =
  process.env.OUT || path.join(ROOT, "public/models/horde/horde-anims.glb");

const REFERENCE = fs.existsSync(REFERENCE_CHARACTER)
  ? REFERENCE_CHARACTER
  : path.join(CACHE, "horde-build/Male_Adult_08.glb");
const target = await readTargetSkeleton(REFERENCE);
{
  // Height of the sole joints above the floor in the bind pose.
  const foot = target.byName.get("Bip01 L Foot").restWorldP.y;
  const toe = target.byName.get("Bip01 L Toe0").restWorldP.y;
  target.soleOffset = Math.min(foot, toe);
}

// ---------------------------------------------------------------------------
// Sources

const bvhCache = new Map();
function cmu(id) {
  if (!bvhCache.has(id)) {
    const source = readBVH(path.join(SOURCES, "cmu", `${id}.bvh`), FPS);
    source.frames.shift(); // frame 0 is the added T-pose
    const result = retarget(target, source, CMU_MAP);
    bvhCache.set(id, {
      fps: FPS,
      frames: result.frames,
      rootName: result.rootName,
      reference: buildReference(target, source, CMU_MAP),
    });
  }
  const c = bvhCache.get(id);
  return cloneClip(c);
}

// Captures read by the recipes of the other modules (gaits, stands, blows,
// get-ups): fetch-sources.mjs looks for these calls.
//   cmu("09_01") cmu("16_35") cmu("35_18") cmu("77_19") cmu("91_17")
//   cmu("91_25") cmu("91_26") cmu("104_19") cmu("104_37") cmu("104_53")
//   cmu("120_22") cmu("132_18") cmu("137_16") cmu("137_33") cmu("137_42")
//   cmu("139_02") cmu("139_17") cmu("139_18") cmu("140_01") cmu("140_02")
//   cmu("140_03") cmu("140_06") cmu("140_08") cmu("142_07") cmu("142_12")
//   cmu("143_01")

// ---------------------------------------------------------------------------
// Clip recipes

const LEG_WEIGHTS = new Map([
  ["Bip01 Pelvis", 1],
  ["Bip01 L Thigh", 1.5],
  ["Bip01 R Thigh", 1.5],
  ["Bip01 L Calf", 1],
  ["Bip01 R Calf", 1],
  ["Bip01 L Foot", 0.5],
  ["Bip01 R Foot", 0.5],
  ["Bip01 Spine1", 0.4],
  ["Bip01 L UpperArm", 0.4],
  ["Bip01 R UpperArm", 0.4],
  ["Bip01 Head", 0.2],
]);

/** Extract a clean in-place loop from a locomotion capture. */
function loopFrom(clip, window, { smoothRadius = 1, cycles } = {}) {
  const found = window.loop
    ? { start: window.loop[0], end: window.loop[1], score: 0 }
    : findLoop(clip, {
        start: window.start,
        end: window.end,
        min: window.min ?? 0.8,
        max: window.max ?? 2.4,
        weights: LEG_WEIGHTS,
      });
  let c = sliceFrames(clip, found.start, found.end);
  c = makeInPlace(c);
  c = closeLoop(c);
  c = smooth(c, smoothRadius, { loop: true });
  c.loopScore = found.score;
  c.window = [found.start, found.end];
  return c;
}

function oneShot(clip, start, end, { align = true, smoothRadius = 1 } = {}) {
  let c = sliceFrames(clip, start, end);
  if (align) c = alignStart(c, target);
  return smooth(c, smoothRadius);
}

const hunch = (amount, head = -amount * 0.7) => ({
  "Bip01 Spine": [amount * 0.35, 0, 0],
  "Bip01 Spine1": [amount * 0.35, 0, 0],
  "Bip01 Spine2": [amount * 0.3, 0, 0],
  "Bip01 Neck": [head * 0.5, 0, 0],
  "Bip01 Head": [head * 0.5, 0, 0],
});

const clips = [];
const report = [];
function add(name, clip, meta = {}) {
  const grounded =
    meta.ground === false
      ? clip
      : groundClip(clip, target, {
          mode: meta.groundMode || "clip",
          radii: meta.radii,
        });
  const out = { ...grounded, name, rootName: target.joints[0].name };
  const extras = {
    loop: !!meta.loop,
    speed: +(clip.speed ?? meta.speed ?? 0).toFixed(3),
    ...meta.extras,
  };
  // Footfalls (normalized times) drive footstep sounds on locomotion loops.
  if (meta.loop && extras.speed > 0 && !extras.steps) {
    const { steps } = footAnalysis(out, target);
    extras.steps = [...steps[0], ...steps[1]]
      .map((v) => +v.toFixed(3))
      .sort((a, b) => a - b);
  }
  out.extras = extras;
  clips.push(out);
  const lows = footAnalysis(out, target).lows;
  const xs = out.frames.map((f) => f.root.x),
    zs = out.frames.map((f) => f.root.z),
    ys = out.frames.map((f) => f.root.y);
  const range = (v) =>
    `${Math.min(...v).toFixed(2)}..${Math.max(...v).toFixed(2)}`;
  const knees = /crawl/.test(name)
    ? ` knee ${range(kneeClearance(target, out))}`
    : "";
  report.push({
    name,
    root: `x ${range(xs)} y ${range(ys)} z ${range(zs)} sole ${range(lows)}${knees}`,
    seconds: +((out.frames.length - 1) / FPS).toFixed(2),
    ...extras,
    window: clip.window,
    loopScore: clip.loopScore && +clip.loopScore.toFixed(3),
  });
}

// --- Idles -------------------------------------------------------------------
for (const [name, { jaw }] of Object.entries(STANDS))
  add(name, clipOf(target, buildStand(target, name, SOURCES), { loop: true }), {
    loop: true,
    ground: false,
    extras: { jaw },
  });

// --- Walks and runs -----------------------------------------------------------
// The feet already stand on the floor. The game makes the mirror image of
// every clip itself: the good leg of one body is the bad leg of another.
for (const name of Object.keys(GAITS)) {
  const clip = gaitClip(target, buildGait(target, name, SOURCES), FPS);
  add(name, clip, {
    loop: true,
    ground: false,
    extras: {
      feet: clip.feet,
      steps: clip.feet
        .flat()
        .map(([down]) => down)
        .sort((a, b) => a - b),
    },
  });
}

// --- Crawl -------------------------------------------------------------------
// Crawlers rest on their stumps: the knee joints sit right on the floor.
// Their lost feet and toes never touch it.
const STUMPS = {
  "L Calf": 0.02,
  "R Calf": 0.02,
  "L Foot": -Infinity,
  "R Foot": -Infinity,
  "L Toe0": -Infinity,
  "R Toe0": -Infinity,
};
const crawlElbows = (limb) =>
  new T.Vector3(limb.side === "L" ? 0.6 : -0.6, 0, -1);
{
  // Crawlers drag themselves twice as fast as the captured crawl, knees and
  // stumps on the floor, head up toward their prey.
  const captured = loopFrom(cmu("111_03"), { start: 3.0, end: 11.0, max: 3.0 });
  const raw = offset(retime(captured, 2), target, {
    "Bip01 Neck": [-0.25, 0, 0],
    "Bip01 Head": [-0.3, 0, 0],
  });
  // On this body the captured palms meet the floor before the knees: drop
  // the knees (the stumps) to the floor and bend the elbows back and out so
  // the palms stay planted, a low predatory prowl.
  const onHands = groundClip(raw, target, { mode: "frame" });
  const c = lockLimbs(
    kneesDown(onHands, target, { radius: 0.02 }),
    onHands,
    target,
    {
      limbs: ARM_CHAINS,
      bend: crawlElbows,
    },
  );
  c.speed = captured.speed * 2;
  add("crawl", c, {
    loop: true,
    groundMode: "frame",
    radii: STUMPS,
    speed: c.speed,
  });
  const pose = poseClip(c, 0.2, 1.2);
  // Resting on the stumps: slow breaths, the head hunting for a target.
  const idle = keyed(pose, target, {
    duration: 2.6,
    keys: [
      { t: 0 },
      {
        t: 0.3,
        bones: {
          "Bip01 Spine2": [-0.06, 0.04, 0.02],
          "Bip01 Neck": [-0.05, 0.1, 0],
          "Bip01 Head": [-0.08, 0.22, 0.05],
        },
        root: [0, 0.015, 0],
      },
      {
        t: 0.65,
        bones: {
          "Bip01 Spine2": [-0.03, -0.05, -0.02],
          "Bip01 Neck": [-0.02, -0.12, 0],
          "Bip01 Head": [-0.05, -0.25, -0.04],
        },
        root: [0, 0.005, 0],
      },
      { t: 1 },
    ],
  });
  idle.speed = 0;
  add("crawl_idle", idle, { loop: true, groundMode: "frame", radii: STUMPS });
  // Ground attack: rear up on one arm and rake at the legs, jaws first.
  const crawlAttack = keyed(pose, target, {
    duration: 1.1,
    keys: [
      { t: 0 },
      {
        t: 0.25,
        bones: {
          "Bip01 Spine2": [-0.35, 0.1, 0],
          "Bip01 Spine1": [-0.2, 0, 0],
          "Bip01 R UpperArm": [-1.2, -0.2, -0.3],
          "Bip01 R Forearm": [-1.1, 0, 0],
          "Bip01 Head": [-0.25, 0, 0],
        },
        root: [0, 0.06, -0.05],
      },
      {
        t: 0.42,
        bones: {
          "Bip01 Spine2": [0.1, -0.2, 0],
          "Bip01 Spine1": [0.05, -0.1, 0],
          "Bip01 R UpperArm": [-0.3, 0.5, 0.1],
          "Bip01 R Forearm": [-0.2, 0, 0],
          "Bip01 Neck": [0.2, 0, 0],
          "Bip01 Head": [0.15, 0, 0],
        },
        root: [0, 0.03, 0.17],
      },
      {
        t: 0.7,
        bones: {
          "Bip01 Spine2": [0.05, -0.05, 0],
          "Bip01 R UpperArm": [-0.1, 0.2, 0],
        },
        root: [0, 0, 0.06],
      },
      { t: 1 },
    ],
  });
  add("attack_crawl", crawlAttack, {
    groundMode: "frame",
    radii: STUMPS,
    extras: { contact: 0.42 },
  });
  // Dying crawler: the arms give way and the body slumps flat.
  const crawlDeath = keyed(pose, target, {
    duration: 1.4,
    keys: [
      { t: 0 },
      {
        t: 0.3,
        bones: {
          "Bip01 Spine2": [-0.2, 0, 0.1],
          "Bip01 Head": [-0.35, 0.2, 0],
        },
      },
      {
        t: 0.65,
        bones: {
          "Bip01 L UpperArm": [1.1, 0, 0.5],
          "Bip01 R UpperArm": [1.0, 0, -0.6],
          "Bip01 L Forearm": [0.3, 0, 0],
          "Bip01 R Forearm": [0.2, 0, 0],
          "Bip01 Spine2": [0.25, 0, 0.1],
          "Bip01 Spine1": [0.2, 0, 0],
          "Bip01 Head": [0.2, 0.5, 0.2],
        },
        root: [0, -0.28, 0.12],
      },
      {
        t: 1,
        bones: {
          "Bip01 L UpperArm": [1.25, 0, 0.6],
          "Bip01 R UpperArm": [1.15, 0, -0.7],
          "Bip01 L Forearm": [0.3, 0, 0],
          "Bip01 R Forearm": [0.2, 0, 0],
          "Bip01 Spine2": [0.3, 0, 0.1],
          "Bip01 Spine1": [0.22, 0, 0],
          "Bip01 Head": [0.25, 0.6, 0.25],
        },
        root: [0, -0.3, 0.14],
      },
    ],
  });
  add("death_crawl", crawlDeath, {
    groundMode: "frame",
    radii: STUMPS,
    extras: { death: true },
  });
}
// Legs blown off: the body drops to its knees and falls onto its hands, in
// place (the stumps no longer show the feet the drift removal slides).
{
  // Legs blown off: the stumps come down while the palms reach the floor,
  // the elbows give under the weight, then the crawl's low stance.
  const fall = groundClip(
    removeDrift(oneShot(cmu("133_01"), 3.0, 4.6)),
    target,
    {
      mode: "frame",
    },
  );
  const drop = (t) => Math.min(1, Math.max(0, (t - 0.12) / 0.5)) ** 1.5;
  const low = lockLimbs(
    kneesDown(fall, target, { loop: false, weight: drop, radius: 0.02 }),
    fall,
    target,
    {
      limbs: ARM_CHAINS,
      bend: crawlElbows,
      // Only palms pushed under the floor move (back onto it).
      goal: (limb, end) => (end.y < 0.035 ? end.setY(0.035) : null),
    },
  );
  add("fall_to_crawl", low, {
    groundMode: "frame",
    radii: STUMPS,
    extras: { next: "crawl" },
  });
}

// --- Attacks (contact marker = normalized time of the hit) ---------------------
for (const [name, recipe] of Object.entries(BLOWS))
  add(name, clipOf(target, buildBlow(target, name, SOURCES)), {
    ground: false,
    extras: { contact: recipe.contact, feet: standsOf(recipe) },
  });
// Authored zombie attacks keyed over a living, breathing hunched base; the
// feet stay planted through lunges and crouches (two-bone IK).
const attackBase = groundClip(
  offset(
    closeLoop(
      removeDrift(oneShot(cmu("137_15"), 1.5, 4.5, { smoothRadius: 2 })),
    ),
    target,
    hunch(0.26),
  ),
  target,
);
const R = (s) => `Bip01 R ${s}`,
  Lh = (s) => `Bip01 L ${s}`;
// Pounce for sprinters: a coiled crouch, the leap with both claws out, a
// crouched landing. The game carries the body forward (the root only rises
// and falls here), so the contact lands wherever the victim stands. Feet are
// pinned by IK while on the floor; in the air the legs tuck.
{
  const tuck = (thigh, calf) => ({
    [R("Thigh")]: [thigh, 0, 0],
    [Lh("Thigh")]: [thigh, 0, 0],
    [R("Calf")]: [calf, 0, 0],
    [Lh("Calf")]: [calf, 0, 0],
  });
  const keys = [
    { t: 0 },
    {
      t: 0.14,
      bones: {
        "Bip01 Spine1": [0.25, 0, 0],
        "Bip01 Spine2": [0.2, 0, 0],
        "Bip01 Neck": [-0.3, 0, 0],
        "Bip01 Head": [-0.25, 0, 0],
        [R("UpperArm")]: [0.5, 0, -0.2],
        [Lh("UpperArm")]: [0.5, 0, 0.2],
        [R("Forearm")]: [-0.7, 0, 0],
        [Lh("Forearm")]: [-0.7, 0, 0],
      },
      root: [0, -0.24, -0.05],
    },
    {
      t: 0.27,
      bones: {
        "Bip01 Spine1": [0.12, 0, 0],
        "Bip01 Spine2": [0.1, 0, 0],
        "Bip01 Neck": [-0.25, 0, 0],
        "Bip01 Head": [-0.15, 0, 0],
        [R("UpperArm")]: [-1.15, 0.15, -0.15],
        [Lh("UpperArm")]: [-1.15, -0.15, 0.15],
        [R("Forearm")]: [-0.25, 0, 0],
        [Lh("Forearm")]: [-0.25, 0, 0],
        [R("Hand")]: [-0.35, 0, 0],
        [Lh("Hand")]: [-0.35, 0, 0],
        ...tuck(0.35, -1.1),
      },
      root: [0, 0.3, 0],
    },
    {
      t: 0.38,
      bones: {
        "Bip01 Spine1": [0.16, 0, 0],
        "Bip01 Spine2": [0.2, 0, 0],
        "Bip01 Neck": [0.05, 0, 0],
        "Bip01 Head": [0.05, 0, 0],
        [R("UpperArm")]: [-1.0, 0.4, 0],
        [Lh("UpperArm")]: [-1.0, -0.4, 0],
        [R("Forearm")]: [-0.45, 0, 0],
        [Lh("Forearm")]: [-0.45, 0, 0],
        [R("Hand")]: [0.4, 0, 0],
        [Lh("Hand")]: [0.4, 0, 0],
        ...tuck(0.5, -0.8),
      },
      root: [0, 0.14, 0],
    },
    {
      t: 0.56,
      bones: {
        "Bip01 Spine1": [0.32, 0, 0],
        "Bip01 Spine2": [0.24, 0, 0],
        "Bip01 Neck": [-0.18, 0, 0],
        [R("UpperArm")]: [-0.55, 0.2, -0.1],
        [Lh("UpperArm")]: [-0.55, -0.2, 0.1],
        [R("Forearm")]: [-0.85, 0, 0],
        [Lh("Forearm")]: [-0.85, 0, 0],
      },
      root: [0, -0.24, 0.02],
    },
    {
      t: 0.8,
      bones: {
        "Bip01 Spine1": [0.12, 0, 0],
        "Bip01 Spine2": [0.08, 0, 0],
      },
      root: [0, -0.07, 0],
    },
    { t: 1 },
  ];
  const leap = keyed(attackBase, target, { duration: 1.0, keys });
  const standing = keyed(attackBase, target, {
    duration: 1.0,
    keys: [{ t: 0 }, { t: 1 }],
  });
  // Feet on the floor through the coil and the landing, free in the air.
  const onFloor = (t) => {
    const s = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
    return 1 - s(0.17, 0.22, t) + s(0.44, 0.52, t);
  };
  const pinned = lockFeet(leap, standing, target, { weight: onFloor });
  // One constant floor for the whole clip: the leap keeps its arc.
  add("attack_leap", smooth(pinned, 1), {
    groundMode: "clip",
    extras: { contact: 0.38, leap: true },
  });
}
// Vault over a low obstacle (pews, crates): hands planted on the top, the
// knees tucked up and over, a heavy drop on the far side. The game raises
// the body along the obstacle's height and plays this by crossing progress.
{
  const legs = (right, left) => ({
    [R("Thigh")]: [right[0], 0, 0],
    [R("Calf")]: [right[1], 0, 0],
    [Lh("Thigh")]: [left[0], 0, 0],
    [Lh("Calf")]: [left[1], 0, 0],
  });
  const vault = keyed(attackBase, target, {
    duration: 1.0,
    keys: [
      { t: 0 },
      {
        t: 0.2,
        bones: {
          "Bip01 Spine1": [0.4, 0, 0],
          "Bip01 Spine2": [0.3, 0, 0],
          "Bip01 Neck": [-0.35, 0, 0],
          "Bip01 Head": [-0.2, 0, 0],
          [R("UpperArm")]: [-0.55, 0, -0.3],
          [Lh("UpperArm")]: [-0.55, 0, 0.3],
          [R("Forearm")]: [-0.15, 0, 0],
          [Lh("Forearm")]: [-0.15, 0, 0],
          ...legs([1.15, -1.4], [0.25, -0.4]),
        },
      },
      {
        t: 0.45,
        bones: {
          "Bip01 Spine1": [0.55, 0, 0],
          "Bip01 Spine2": [0.35, 0, 0],
          "Bip01 Neck": [-0.4, 0, 0],
          "Bip01 Head": [-0.2, 0, 0],
          [R("UpperArm")]: [0.25, 0, -0.35],
          [Lh("UpperArm")]: [0.25, 0, 0.35],
          [R("Forearm")]: [-0.3, 0, 0],
          [Lh("Forearm")]: [-0.3, 0, 0],
          ...legs([1.35, -1.7], [1.2, -1.6]),
        },
      },
      {
        t: 0.7,
        bones: {
          "Bip01 Spine1": [0.3, 0, 0],
          "Bip01 Spine2": [0.2, 0, 0],
          "Bip01 Neck": [-0.2, 0, 0],
          [R("UpperArm")]: [-0.8, 0.2, -0.2],
          [Lh("UpperArm")]: [-0.8, -0.2, 0.2],
          [R("Forearm")]: [-0.5, 0, 0],
          [Lh("Forearm")]: [-0.5, 0, 0],
          ...legs([0.35, -0.5], [0.6, -0.9]),
        },
      },
      {
        t: 0.88,
        bones: {
          "Bip01 Spine1": [0.35, 0, 0],
          "Bip01 Spine2": [0.25, 0, 0],
          ...legs([0.65, -1.05], [0.55, -0.95]),
        },
        root: [0, -0.12, 0],
      },
      { t: 1 },
    ],
  });
  // Poses relative to the body: the game carries it over the obstacle.
  add("vault_over", smooth(vault, 1), {
    ground: false,
    extras: { vault: true },
  });
}
// --- Deaths -------------------------------------------------------------------
const probes = await readProbes(REFERENCE, target);
for (const name of Object.keys(DEATHS)) {
  const { thud, pace, ahead, ...clip } = buildDeath(
    target,
    probes,
    name,
    SOURCES,
  );
  add(name, clip, {
    ground: false,
    extras: { death: true, thud, pace, ahead },
  });
}

// --- Emergence / get-ups --------------------------------------------------------
// They start as a corpse on the floor and end standing on the origin.
// `emergeFrom`: where a body that climbs out of the ground joins in.
for (const [name, recipe] of Object.entries(GETUPS))
  add(name, buildGetup(target, probes, recipe, SOURCES), {
    ground: false,
    extras: { emergeFrom: recipe.emergeFrom },
  });

fs.mkdirSync(path.dirname(OUT), { recursive: true });
await writeLibrary(target, clips, OUT, {
  generator: "vesper horde build-animations",
});
fs.writeFileSync(
  path.join(CACHE, "horde-build/anims-report.json"),
  JSON.stringify(report, null, 1),
);
for (const r of report)
  console.log(
    r.name.padEnd(22),
    String(r.seconds).padStart(5) + "s",
    r.loop ? `loop speed ${r.speed}` : "",
    r.window ? `window ${r.window.map((v) => v.toFixed(2)).join("-")}` : "",
    r.loopScore !== undefined ? `score ${r.loopScore}` : "",
    r.root,
  );
console.log("wrote", OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + " KiB");
