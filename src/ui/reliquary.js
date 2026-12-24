import { WEAPONS } from "../content/weapons.js";
import { RELIQUARY } from "../content/reliquary.js";
import { escapeHtml } from "./dom.js";
import "./reliquary.css";

/** What is known of it at each moment: a title, and one line under it. */
const WORDS = {
  idle: ["Il donne. Il ne choisit pas.", "Une arme, contre une offrande."],
  awakening: ["Les sceaux ont cédé.", "Quelque chose remue sous la terre."],
  cycling: ["Il cherche.", "Des mains passent les armes des morts."],
  binding: ["Il a trouvé.", "Les cierges faiblissent."],
};

/** What the chest answers, data only. Its timer never rebuilds the content. */
export function createReliquaryHUD() {
  const panel = document.createElement("section");
  panel.id = "reliquary-card";
  panel.className = "reliquary-card hidden";
  panel.setAttribute("aria-label", "Le Reliquaire");
  panel.innerHTML = `<div class="reliquary-content" aria-live="polite" aria-atomic="true"></div><div class="reliquary-meter"><i></i></div><div class="reliquary-footer"><span></span><b></b></div>`;
  const feedback = document.querySelector(".hud-feedback");
  feedback.insertBefore(panel, document.querySelector("#interaction"));
  const content = panel.querySelector(".reliquary-content");
  const fill = panel.querySelector(".reliquary-meter i");
  const footer = panel.querySelector(".reliquary-footer span");
  const number = panel.querySelector(".reliquary-footer b");
  let last = "";
  return (data) => {
    panel.classList.toggle("hidden", !data);
    feedback.classList.toggle("has-reliquary", !!data);
    if (!data) return;
    const weapon = WEAPONS[data.weapon],
      idle = data.phase === "idle",
      urgent = data.phase === "offered" && data.remaining <= 5;
    const accent = RELIQUARY.colors[weapon?.rarity] ?? 0xcfd3cb;
    panel.style.setProperty(
      "--relic-color",
      `#${accent.toString(16).padStart(6, "0")}`,
    );
    panel.dataset.phase = data.phase;
    panel.classList.toggle("is-expiring", urgent);
    const signature = [data.phase, data.weapon, data.replaces].join("/");
    if (signature !== last) {
      last = signature;
      if (weapon) {
        const { rarity, name, description, damage, pellets, mag, reserve } =
          weapon;
        content.innerHTML = `<div class="reliquary-rarity">${escapeHtml(rarity)} · ${escapeHtml(weapon.class)}</div><h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p><div class="reliquary-specs"><span><b>${damage}${pellets > 1 ? ` × ${pellets}` : ""}</b>DÉGÂTS</span><span><b>${mag}</b>CHARGEUR</span><span><b>${reserve}</b>RÉSERVE</span></div><div class="reliquary-exchange">${data.replaces ? `Remplace <b>${escapeHtml(WEAPONS[data.replaces].name)}</b>` : "Rejoint votre emplacement libre"}</div>`;
      } else {
        const [title, line] = WORDS[data.phase];
        content.innerHTML = `<div class="reliquary-rarity">LE RELIQUAIRE</div><h3>${title}</h3><p>${line}</p>`;
      }
    }
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, data.progress))})`;
    footer.textContent = weapon
      ? urgent
        ? "IL REPREND SON DON"
        : "IL VOUS LA TEND"
      : idle
        ? data.affordable
          ? "OFFRANDE"
          : "ESSENCES INSUFFISANTES"
        : "OFFRANDE ACCEPTÉE";
    number.textContent = weapon
      ? `${data.remaining} s`
      : idle
        ? `${data.cost}`
        : "";
  };
}
