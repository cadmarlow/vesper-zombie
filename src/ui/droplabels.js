import { DROPS } from "../content/drops.js";
import { $, icon } from "./dom.js";

/** A light as the interface writes with it: paler, to be read on the dark. */
const ink = (color) =>
  `rgb(${[16, 8, 0]
    .map((shift) => Math.round(255 - (255 - ((color >> shift) & 255)) * 0.72))
    .join(",")})`;

/**
 * What hangs in the air says its name. Receives where each object is on the
 * picture, in fractions of it: id, type, x, y, opacity, near (0 to 1).
 */
export function createDropLabels() {
  const labels = new Map();
  function create({ id, type }) {
    const { name, gift, color, icon: sign } = DROPS[type],
      root = document.createElement("div");
    root.className = "droplabel";
    root.style.setProperty("--light", ink(color));
    root.innerHTML = `${icon(sign)}<b>${name}</b><small>${gift}</small>`;
    $("#nameplates").append(root);
    const label = { root, type };
    labels.set(id, label);
    return label;
  }
  return function renderDropLabels(list) {
    for (const [id, label] of labels)
      if (!list.some((d) => d.id === id && d.type === label.type)) {
        label.root.remove();
        labels.delete(id);
      }
    for (const d of list) {
      const { style } = (labels.get(d.id) || create(d)).root;
      style.opacity = d.opacity.toFixed(2);
      if (d.opacity < 0.01) continue;
      style.left = `${(d.x * 100).toFixed(2)}%`;
      style.top = `${(d.y * 100).toFixed(2)}%`;
      style.setProperty("--near", d.near.toFixed(2));
    }
  };
}

let timer = 0;
/** What was just taken, for as long as it takes to read two words. */
export function announceDrop(type) {
  const root = $("#bonus"),
    { name, gift, color, icon: sign } = DROPS[type];
  root.style.setProperty("--light", ink(color));
  root.innerHTML = `${icon(sign)}<b>${name}</b><small>${gift}</small>`;
  root.classList.remove("shown");
  void root.offsetWidth;
  root.classList.add("shown");
  clearTimeout(timer);
  timer = setTimeout(() => root.classList.remove("shown"), 2600);
}
