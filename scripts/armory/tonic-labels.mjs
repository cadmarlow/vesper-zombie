// The four labels of the tonics, set like those of a French pharmacy around
// 1940: one black plate and one plate in the colour of the tonic. Blender
// presses them into the maps of the bottle (blender/weapon_tonic.py), which
// adds the paper, the stains and the wear.
import fs from "node:fs";
import sharp from "sharp";

/** Millimetres, and pixels per millimetre. */
export const LABEL = { wide: 76, high: 68, fine: 10 };

// Pictograms of the medallion, white on black, in a circle of radius 10.
const PICTURES = {
  // A drop, and the anvil of the smith in it.
  health: `<path d="M0-8.4C3.4-3.4 6-.5 6 2.6A6 6 0 0 1-6 2.6C-6-.5-3.4-3.4 0-8.4Z"/>
    <path fill="#000" d="M-4.2.6H4.4C3.9 2.2 2.6 2.7 1.5 2.9V4.3L3 5.4V6.3H-3V5.4L-1.5 4.3V2.9C-3 2.8-4 2-4.2.6Z"/>`,
  // A nerve cell that throws a spark.
  speed: `<path d="M1.6-9 -4.6.9H-.7L-2.2 9 4.8-2.1H.7L3.4-9Z"/>
    <path fill="none" stroke="#fff" stroke-width=".8" stroke-linecap="round" d="M-4.4-.4C-6-1-6.6-2.6-8.4-2.4M-4.2 1.2C-6 1.8-6.3 3.4-8 4M4.4-1.6C6-1 6.4.6 8.3.3M3 .9C4.8 2 5 3.8 7 4.5M-3-3.2C-4.4-4.2-4.2-5.8-5.8-6.6M2.4 3.4C3.6 4.6 3.4 6 4.8 6.9"/>`,
  // The gauntlet, closed.
  rate: `<path d="M-5.6-5.6C-5.6-7-3.2-7-3.1-5.7-2.9-7.5-.4-7.4-.3-5.9-.1-7.4 2.4-7.3 2.5-5.7 2.8-6.9 5-6.6 5-5.2V.4C5 3 3.8 4 3.5 5V8.4H-3.9V5C-5 0-5.6 1.8-5.6-.4Z"/>
    <path fill="none" stroke="#000" stroke-width=".7" d="M-3.1-5.6V-1.6M-.3-5.8V-1.8M2.5-5.6V-1.8M-5.6-1.4C-3-2.4-1.4-1.2-.4-.6 .8.2 .2 2-1.4 1.8L-3.4 1.4M-3.9 5.3H3.5M-3.9 6.8H3.5"/>`,
  // An eye that does not close.
  focus: `<path d="M-8.6 0C-5.4-4.6-2.6-5.8 0-5.8S5.4-4.6 8.6 0C5.4 4.6 2.6 5.8 0 5.8S-5.4 4.6-8.6 0Z"/>
    <circle r="4.1" fill="#000"/><circle r="3.2"/><circle r="1.9" fill="#000"/>
    <path stroke="#fff" stroke-width=".7" stroke-linecap="round" d="M0-7.4V-9.3M-3.7-6.7-4.6-8.4M3.7-6.7 4.6-8.4M0 7.4V9.3M-3.7 6.7-4.6 8.4M3.7 6.7 4.6 8.4"/>`,
};
/** Both lines of the title with their sizes, the ward, what is in it. */
const TEXTS = {
  health: {
    title: [
      ["SANG", 18],
      ["DE FER", 16.4],
    ],
    ward: "HÉMATOLOGIE · VF–01",
    made: "Sang total défibriné, citrate de fer, noix vomique.",
    lot: "113 — 4 nov. 43",
  },
  speed: {
    title: [
      ["NERFS", 17],
      ["D’ACIER", 15.6],
    ],
    ward: "NEUROLOGIE · VF–02",
    made: "Moelle fraîche, éther, glycérophosphate, strychnine.",
    lot: "87 — 19 déc. 43",
  },
  rate: {
    title: [
      ["MAIN", 18],
      ["DE FER", 16.4],
    ],
    ward: "BALISTIQUE · VF–03",
    made: "Suc musculaire, huile camphrée, limaille porphyrisée.",
    lot: "9 — 2 fév. 44",
  },
  focus: {
    title: [
      ["ŒIL DU", 16.4],
      ["VEILLEUR", 14.6],
    ],
    ward: "OPTIQUE · VF–04",
    made: "Humeur vitrée, belladone, eau du Pavillon 9.",
    lot: "131 — 30 oct. 43",
  },
};
export const KINDS = Object.keys(TEXTS);

const { wide: W, high: H } = LABEL,
  MID = W / 2;
const FUTURA = `font-family="Futura" font-weight="500"`,
  BOLD = `font-family="Futura" font-weight="700"`,
  HEAVY = `font-family="Futura" font-weight="800" font-stretch="condensed"`,
  DIDOT = `font-family="Didot" font-weight="700"`,
  PEN = `font-family="Savoye LET"`;
const text = (x, y, size, words, style, spacing = 0) =>
  `<text x="${x}" y="${y}" font-size="${size}" letter-spacing="${spacing}" text-anchor="middle" ${style}>${words}</text>`;
/** Outline with hollow corners, `d` inside the edge. */
const frame = (d, r, line) =>
  `<path fill="none" stroke="#fff" stroke-width="${line}" d="M${d + r} ${d}H${W - d - r}A${r} ${r} 0 0 0 ${W - d} ${d + r}V${H - d - r}A${r} ${r} 0 0 0 ${W - d - r} ${H - d}H${d + r}A${r} ${r} 0 0 0 ${d} ${H - d - r}V${d + r}A${r} ${r} 0 0 0 ${d + r} ${d}Z"/>`;
const plate = (...parts) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * LABEL.fine}" height="${H * LABEL.fine}"><rect width="${W}" height="${H}"/><g fill="#fff">${parts.join("")}</g></svg>`,
  );

function colour(kind) {
  const band = (y, h) =>
    `<rect x="4.6" y="${y}" width="${W - 9.2}" height="${h}"/>`;
  const hollow = PICTURES[kind]
    .replaceAll("#000", "#swap")
    .replaceAll("#fff", "#000")
    .replaceAll("#swap", "#fff");
  return plate(
    frame(1.7, 3.2, 0.8),
    band(6.4, 7.8),
    `<g fill="#000">`,
    text(16.9, 11.4, 2.75, "LABORATOIRES", BOLD),
    text(W - 16.2, 11.9, 4.2, "VESPER", BOLD, 0.6),
    `<circle cx="${MID}" cy="10.4" r="9.3"/></g>`,
    `<circle cx="${MID}" cy="10.4" r="8.5"/>`,
    `<g fill="#000" transform="translate(${MID} 10.4) scale(.74)">${hollow}</g>`,
    band(57.2, 4.7),
    `<g fill="#000">${text(MID, 60.8, 3.3, "USAGE INTERNE — 25 cl", BOLD, 0.9)}</g>`,
  );
}

function black(kind) {
  const { title, ward, made, lot } = TEXTS[kind],
    [[first, large], [second, small]] = title,
    middle = 20.4 + large * 0.71;
  return plate(
    frame(3.1, 2.8, 0.22),
    `<circle cx="${MID}" cy="10.4" r="9.05" fill="none" stroke="#fff" stroke-width=".25"/>`,
    text(17.4, 18.1, 2.3, "TONIQUE", FUTURA, 0.5),
    text(W - 17.4, 18.1, 2.3, "OPOTHÉRAPIQUE", FUTURA, 0.15),
    text(MID, middle, large, first, HEAVY),
    text(MID, middle + 1.5 + small * 0.71, small, second, HEAVY),
    `<path stroke="#fff" stroke-width=".3" d="M9 48.3H${W - 9}"/>`,
    text(23, 51.7, 2.4, ward, FUTURA, 0.1),
    text(43, 51.7, 2.4, "Lot", FUTURA),
    text(58, 51.9, 5, lot, PEN, 0.1),
    text(MID, 55.5, 2, made, DIDOT),
    text(MID, 64, 1.55, "SÉRIE NOCTURNE — NE PAS DÉPASSER UN FLACON", FUTURA),
    // The stamp of the ward, struck in a hurry.
    `<g opacity=".45" transform="translate(65.5 37.5) rotate(17)"><circle r="6.8" fill="none" stroke="#fff" stroke-width=".7"/><circle r="5.2" fill="none" stroke="#fff" stroke-width=".3"/>`,
    text(0, -0.3, 2.3, "PAVILLON", FUTURA),
    text(0, 3.4, 4, "9", HEAVY),
    `</g>`,
  );
}

/** Writes the plates, black then colour, one label after the other. */
export async function drawLabels(file) {
  const sheets = [];
  for (const kind of KINDS)
    for (const draw of [black, colour])
      sheets.push(await sharp(draw(kind)).extractChannel(0).raw().toBuffer());
  fs.writeFileSync(file, Buffer.concat(sheets));
}
