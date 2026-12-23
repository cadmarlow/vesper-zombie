import { $, icon } from "./dom.js";

/**
 * The names of the other players, laid over each of them. Receives where they
 * are on the picture, in fractions of it, never the game itself:
 *  id, name, color, x, y, opacity, distance;
 *  call: seconds left to somebody on the ground, or null;
 *  turn: angle toward them when they are out of the picture, or null.
 */
export function createNameplates() {
  const plates = new Map();
  function create({ id, name, color }) {
    const root = document.createElement("div");
    root.className = "nameplate";
    root.style.setProperty("--team", color);
    root.innerHTML = `<i>${icon("cross")}</i><span></span><small></small>`;
    root.querySelector("span").textContent = name;
    $("#nameplates").append(root);
    const plate = { root, name, detail: root.querySelector("small"), text: "" };
    plates.set(id, plate);
    return plate;
  }
  return function renderNameplates(list) {
    for (const [id, plate] of plates)
      if (!list.some((p) => p.id === id && p.name === plate.name)) {
        plate.root.remove();
        plates.delete(id);
      }
    for (const p of list) {
      const plate = plates.get(p.id) || create(p),
        { root, detail } = plate,
        { style, classList } = root;
      style.opacity = p.opacity.toFixed(2);
      if (p.opacity < 0.01) continue;
      style.left = `${(p.x * 100).toFixed(2)}%`;
      style.top = `${(p.y * 100).toFixed(2)}%`;
      classList.toggle("down", p.call !== null);
      classList.toggle("away", p.turn !== null);
      if (p.turn !== null)
        style.setProperty("--turn", `${p.turn.toFixed(2)}rad`);
      const text =
        p.call === null
          ? ""
          : `${Math.ceil(p.call)} s · ${Math.round(p.distance)} m`;
      if (text !== plate.text) detail.textContent = plate.text = text;
    }
  };
}
