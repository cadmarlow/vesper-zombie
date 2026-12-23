import * as T from "three";
import { rng } from "../logic.js";
import { signMaterial } from "./material.js";

/** Units the plates are drawn in; a phone gets half the pixels. */
const ATLAS = 2048,
  RATIO = 6,
  THICK = 0.012;
/** Enamel colours: ground, lettering, edge line. */
const COATS = {
  green: ["#1d3a37", "#d8d5c3", "#d8d5c3"],
  cream: ["#cfc7ad", "#1f2422", "#54564c"],
  red: ["#6b1c15", "#e8dfcb", "#e8dfcb"],
  yellow: ["#b98a1c", "#17150f", "#17150f"],
  orange: ["#95400f", "#f0e2c4", "#f0e2c4"],
  teal: ["#0f4148", "#e2d3a0", "#e2d3a0"],
  violet: ["#2b1d42", "#dcc88e", "#dcc88e"],
};

let scale = 1;
/** The lettering is drawn with a face the page may not have used yet. */
export function prepareSigns(plan, mobile) {
  scale = mobile ? 0.5 : 1;
  return (
    plan.signs.length &&
    globalThis.document?.fonts
      ?.load('700 96px "Barlow Condensed"')
      .catch(() => null)
  );
}

/** One plate, then thirty winters: chipped edges, rust, runs of dirt. */
function paint(color, arm, { text, coat, matt }, [x, y, w, h], random) {
  const [ground, ink, line] = COATS[coat] || COATS.green;
  color.save();
  color.beginPath();
  color.rect(x, y, w, h);
  color.clip();
  color.translate(x, y);
  color.fillStyle = ground;
  color.fillRect(0, 0, w, h);
  color.strokeStyle = line;
  color.lineWidth = h * 0.022;
  color.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
  color.fillStyle = ink;
  color.textAlign = "center";
  color.textBaseline = "middle";
  color.font = `700 ${Math.floor(h * 0.6)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  color.fillText(text, w / 2, h * 0.52, w - h * 0.5);
  arm.save();
  arm.beginPath();
  arm.rect(x, y, w, h);
  arm.clip();
  arm.translate(x, y);
  // Occlusion, roughness, metal. A share of it takes the white mirror away
  // from dark enamel, for plates read in a lamp from arm's length.
  arm.fillStyle = matt ? "rgb(255,210,150)" : "rgb(255,74,0)";
  arm.fillRect(0, 0, w, h);
  const spot = (cx, cy, size) => {
    const steps = 9,
      radii = Array.from({ length: steps }, () => size * (0.55 + random()));
    const trace = (c, grow) => {
      c.beginPath();
      radii.forEach((r, i) => {
        const a = (i / steps) * Math.PI * 2;
        c.lineTo(
          cx + Math.cos(a) * r * grow * 1.25,
          cy + Math.sin(a) * r * grow,
        );
      });
      c.closePath();
      c.fill();
    };
    color.fillStyle = "rgba(96,48,20,.5)";
    trace(color, 1.7);
    color.fillStyle = "#e6e0d2";
    trace(color, 1.16);
    color.fillStyle = random() < 0.6 ? "#2a1a12" : "#3f2313";
    trace(color, 1);
    arm.fillStyle = "rgb(210,225,0)";
    trace(arm, 1.1);
    // Rust carried down by the damp.
    if (size > h * 0.02 && random() < 0.7) {
      const run = h * (0.15 + random() * 0.5),
        fade = color.createLinearGradient(0, cy, 0, cy + run);
      fade.addColorStop(0, "rgba(92,46,18,.55)");
      fade.addColorStop(1, "rgba(92,46,18,0)");
      color.fillStyle = fade;
      color.fillRect(cx - size * 0.5, cy, size * (0.5 + random()), run);
    }
  };
  for (const sx of [h * 0.13, w - h * 0.13])
    for (const sy of [h * 0.16, h * 0.84]) {
      spot(sx, sy, h * (0.03 + random() * 0.035));
      color.fillStyle = "#5b564c";
      color.beginPath();
      color.arc(sx, sy, h * 0.024, 0, 7);
      color.fill();
    }
  const wounds = 7 + random() * 12;
  for (let i = 0; i < wounds; i++) {
    const edge = random() < 0.72,
      size = h * (0.012 + 0.07 * random() ** 3);
    if (!edge) spot(random() * w, random() * h, size);
    else if (random() < 0.7)
      spot(random() * w, random() < 0.5 ? 0 : h, size * 1.4);
    else spot(random() < 0.5 ? 0 : w, random() * h, size * 1.4);
  }
  // Scratches, then the film every surface of the place has caught.
  for (let i = 0; i < 16; i++) {
    const sx = random() * w,
      sy = random() * h,
      a = (random() - 0.5) * 1.2,
      long = h * (0.1 + random() * 0.8);
    color.strokeStyle = `rgba(214,206,188,${0.05 + random() * 0.16})`;
    color.lineWidth = 0.6 + random();
    color.beginPath();
    color.moveTo(sx, sy);
    color.lineTo(sx + Math.cos(a) * long, sy + Math.sin(a) * long);
    color.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const cx = random() * w,
      cy = random() * h,
      r = h * (0.12 + random() * 0.6),
      film = color.createRadialGradient(cx, cy, 0, cx, cy, r),
      force = random() * 0.13;
    film.addColorStop(0, `rgba(44,34,22,${force})`);
    film.addColorStop(1, "rgba(44,34,22,0)");
    color.fillStyle = film;
    color.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  for (let i = 0; i < 9; i++) {
    const cx = random() * w,
      fade = color.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, `rgba(38,30,20,${0.12 + random() * 0.22})`);
    fade.addColorStop(1, "rgba(38,30,20,0)");
    color.fillStyle = fade;
    color.fillRect(cx, 0, h * (0.02 + random() * 0.1), h);
  }
  color.restore();
  arm.restore();
}

/** Every plate of the level: one mesh, one atlas drawn at load. */
export function buildSigns(parent, signs) {
  if (!signs.length || !globalThis.document) return null;
  const canvas = () => {
    const c = document.createElement("canvas");
    c.width = c.height = ATLAS * scale;
    c.getContext("2d").scale(scale, scale);
    return c;
  };
  const colorCanvas = canvas(),
    armCanvas = canvas(),
    color = colorCanvas.getContext("2d"),
    arm = armCanvas.getContext("2d"),
    random = rng(1970);
  // Shelves: two long boards or three plates a row.
  const cells = new Map();
  const keyOf = (s) => `${s.coat}|${s.matt}|${s.width >= 1.9}|${s.text}`;
  let top = 0;
  for (const [long, across] of [
    [true, 2],
    [false, 3],
  ]) {
    const width = Math.floor(ATLAS / across),
      height = Math.floor(width / RATIO);
    let i = 0;
    for (const sign of signs) {
      const key = keyOf(sign);
      if (sign.width >= 1.9 !== long || cells.has(key)) continue;
      const rect = [
        (i % across) * width,
        top + Math.floor(i / across) * height,
        width,
        height,
      ];
      paint(color, arm, sign, rect, random);
      cells.set(key, rect);
      i++;
    }
    top += Math.ceil(i / across) * height;
  }
  const position = [],
    normal = [],
    uv = [],
    tint = [],
    index = [];
  const n = new T.Vector3(),
    across = new T.Vector3(),
    up = new T.Vector3(0, 1, 0),
    at = new T.Vector3();
  for (const sign of signs) {
    const [cx, cy, cw, ch] = cells.get(keyOf(sign));
    n.set(Math.sin(sign.face), 0, Math.cos(sign.face));
    across.crossVectors(up, n);
    const w = sign.width / 2,
      h = sign.width / RATIO / 2,
      tone = Math.round(255 * (sign.tone ?? 1)),
      rough = sign.matt ? 255 : 0;
    const corner = (a, b, depth) =>
      at
        .set(sign.x, sign.y, sign.z)
        .addScaledVector(across, a * w)
        .addScaledVector(up, b * h)
        .addScaledVector(n, -depth);
    const quad = (corners, look, place) => {
      const first = position.length / 3;
      corners.forEach(([a, b, depth], i) => {
        const p = corner(a, b, depth);
        position.push(p.x, p.y, p.z);
        normal.push(look.x, look.y, look.z);
        const [u, v] = place(a, b, i);
        uv.push((cx + u * cw) / ATLAS, 1 - (cy + v * ch) / ATLAS);
        tint.push(tone, tone, tone, rough);
      });
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    };
    quad(
      [
        [-1, -1, 0],
        [1, -1, 0],
        [1, 1, 0],
        [-1, 1, 0],
      ],
      n,
      (a, b) => [(a + 1) / 2, (1 - b) / 2],
    );
    // The thickness of the sheet: a dark line that throws its own shadow.
    for (const [a1, b1, a2, b2, side] of [
      [-1, 1, 1, 1, up.clone()],
      [1, -1, -1, -1, up.clone().negate()],
      [-1, -1, -1, 1, across.clone().negate()],
      [1, 1, 1, -1, across.clone()],
    ])
      quad(
        [
          [a1, b1, 0],
          [a2, b2, 0],
          [a2, b2, THICK],
          [a1, b1, THICK],
        ],
        side,
        () => [0.004, 0.02],
      );
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const count = position.length / 3,
    fill = (values) =>
      new T.BufferAttribute(
        Uint8Array.from({ length: count * 4 }, (_, i) => values[i % 4]),
        4,
        true,
      );
  geometry.setAttribute("wear", fill([255, 0, 40, 0]));
  geometry.setAttribute(
    "tint",
    new T.BufferAttribute(Uint8Array.from(tint), 4, true),
  );
  geometry.setIndex(index);
  const texture = (source, srgb) => {
    const map = new T.CanvasTexture(source);
    if (srgb) map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  };
  const mesh = new T.Mesh(
    geometry,
    signMaterial(texture(colorCanvas, true), texture(armCanvas, false)),
  );
  mesh.name = "signs";
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
