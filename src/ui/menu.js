import { DIFFICULTIES } from "../content/rules.js";
import { WARD_DIFFICULTY } from "../maps/ward/definition.js";
import { mapDefinition } from "../maps/catalog.js";
import { $, $$, icon } from "./dom.js";

function modeCard(id, title, objective) {
  const map = mapDefinition(id);
  return `<article class="mode-card" data-map="${id}" aria-labelledby="mode-${id}">
    <img class="mode-scene" src="${map.art}" alt="" />
    <h2 id="mode-${id}">${title}<span>${map.short}</span></h2>
    <p>${objective}</p>
    <div class="mode-entry">
      <span class="mode-players">${icon(map.mission ? "solo" : "coop")}${map.mission ? "Solo" : "Solo ou coop · 2–4"}</span>
      <button data-mode="${id}" aria-label="Choisir ${title} · ${map.name}" aria-controls="mode-setup">Choisir ${icon("arrow")}</button>
    </div>
  </article>`;
}

export function renderMenu() {
  return `<main id="menu" class="screen start-screen">
    <div class="cover-art" aria-hidden="true"></div>
    <header class="start-header">
      ${icon("brand")}
      <nav aria-label="Navigation principale">
        <button data-panel="home" aria-current="page">Jouer</button>
        <button data-panel="arsenal">Arsenal</button>
        <button data-panel="archives">Archives</button>
        <button id="controls-button">Guide</button>
      </nav>
      <div class="start-tools">
        <button id="sound-button" aria-label="Couper le son">${icon("sound")}</button>
        <button id="fullscreen-button" aria-label="Plein écran" title="Plein écran">${icon("fullscreen")}</button>
        <button id="settings-button" aria-label="Paramètres" title="Paramètres">${icon("gear")}</button>
      </div>
    </header>
    <div class="start-content">
      <h1><img src="/necrose.webp" alt="NÉCROSE" width="1508" height="488" fetchpriority="high"/></h1>
      <div class="mode-heading">
        <h2 id="mode-prompt">Choisir un mode</h2>
        <button id="mode-back" hidden>${icon("arrow")}Changer de mode</button>
      </div>
      <section class="mode-list" aria-label="Modes de jeu">
        ${modeCard("ward", "Survival", "Trouvez le badge et échappez-vous de l’hôpital.")}
        ${modeCard("abbey", "Par vagues", "Tenez sans limite ou évacuez après 10 vagues.")}
      </section>
      <section id="mode-setup" hidden>
        <h2 id="challenge-title">Choisir la difficulté</h2>
        <div role="group" aria-labelledby="challenge-title" class="challenge">
          ${Object.entries(DIFFICULTIES)
            .map(
              ([id, d], i) =>
                `<button data-difficulty="${id}" aria-pressed="false" aria-describedby="challenge-hint-${id}"><i aria-hidden="true">${"<b></b>".repeat(i + 1)}</i>${d.name}</button>`,
            )
            .join("")}
        </div>
        <div id="challenge-hint" aria-live="polite">
          ${Object.entries(DIFFICULTIES)
            .map(
              ([id, d]) =>
                `<span id="challenge-hint-${id}" hidden>${d.desc}</span>`,
            )
            .join("")}
        </div>
        <div class="mode-actions">
          <button id="play-button">${icon("play")}Jouer solo</button>
          <button id="coop-button" aria-describedby="coop-rule">${icon("coop")}Coop <span>2–4</span></button>
        </div>
        <p id="coop-rule">En coop, l’hôte choisit la difficulté pour toute l’équipe.</p>
      </section>
    </div>
    <footer class="start-footer">
      <button id="version-button" aria-label="Journal des versions"><span class="live-dot"></span> <b class="app-version">v${__APP_VERSION__}</b><span id="version-news" hidden>Nouveau</span></button>
      <span>${icon("headphones")} Casque recommandé</span>
    </footer>
  </main>`;
}

// Remember each mode's last choice while the page is open. A guest's
// preferences stay independent of the difficulty received from the host.
export function bindModeMenu() {
  const choices = new Map();
  let selected = null;
  const cards = $$(".mode-card");
  const levels = $$("[data-difficulty]");
  const difficulty = () => choices.get(selected) ?? "normal";

  function chooseDifficulty(id) {
    choices.set(selected, id);
    for (const button of levels) {
      const current = button.dataset.difficulty === id;
      button.setAttribute("aria-pressed", String(current));
      $("#challenge-hint-" + button.dataset.difficulty).hidden = !current;
    }
  }

  function showMode(id, focus = true) {
    const previous = selected;
    selected = id;
    const choosing = !id;
    $("#menu").classList.toggle("configuring", !choosing);
    $("#mode-back").hidden = choosing;
    $("#mode-prompt").hidden = !choosing;
    $("#mode-setup").hidden = choosing;
    for (const card of cards) {
      card.hidden = !choosing && card.dataset.map !== id;
      card.querySelector("[data-mode]").hidden = !choosing;
    }
    if (choosing) {
      if (focus) $(`[data-mode="${previous || "ward"}"]`).focus();
      return;
    }
    const map = mapDefinition(id);
    $("#mode-setup").setAttribute("aria-labelledby", "mode-" + id);
    $("#coop-button").hidden = $("#coop-rule").hidden = !!map.mission;
    for (const [level, rules] of Object.entries(DIFFICULTIES)) {
      const hint = $("#challenge-hint-" + level);
      if (id === "ward") {
        const { reserve, grenades, alarm } = WARD_DIFFICULTY[level];
        hint.textContent =
          reserve +
          " balles en réserve · " +
          grenades +
          (grenades === 1 ? " grenade" : " grenades") +
          " · Alarme de " +
          alarm +
          " s";
      } else hint.textContent = rules.desc;
    }
    chooseDifficulty(difficulty());
    if (focus) $('.challenge [aria-pressed="true"]').focus();
  }

  for (const button of $$("[data-mode]"))
    button.onclick = () => showMode(button.dataset.mode);
  for (const button of levels)
    button.onclick = () => chooseDifficulty(button.dataset.difficulty);
  $("#mode-back").onclick = () => showMode(null);

  return {
    selection: () => ({ map: selected, difficulty: difficulty() }),
    chooseDifficulty,
    showMode,
  };
}
