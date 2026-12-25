import { createReliquaryHUD } from "./reliquary.js";
import { MAPS, WEAPONS, PERKS, UPGRADE } from "../config.js";
import { $, icon, escapeHtml, formatTime } from "./dom.js";

/** Seconds on the ground before nobody can help any more. */
const BLEEDOUT = 45;
/** The film's own clock: hours, minutes, seconds since the recording began. */
const timecode = (t) =>
  `${String(Math.floor(t / 3600)).padStart(2, "0")}:${formatTime(t % 3600)}`;

/** What a teammate is up to, in the words of the list. */
function conditionOf(p, ward) {
  if (p.away) return "ABSENT · PLACE GARDÉE";
  if (p.dead) return `ÉLIMINÉ · PROCHAIN${ward ? " OBJECTIF" : "E VAGUE"}`;
  if (p.down)
    return `À TERRE · ${Math.ceil(p.rescue?.remaining ?? BLEEDOUT)} S`;
  if (p.buried) return "DANS LA FOSSE";
  if (p.paused) return "EN PAUSE";
  return p.healing ? "SE SOIGNE" : p.weapon;
}

/** Receives serializable HUD data; never reaches into the game or Three.js. */
export function createHUD() {
  const reliquary = createReliquaryHUD();
  // Rewriting innerHTML thirteen times a second re-creates identical nodes.
  const lastHtml = new Map();
  function setHtml(selector, html) {
    if (lastHtml.get(selector) === html) return;
    lastHtml.set(selector, html);
    $(selector).innerHTML = html;
  }
  // A block that says nothing new steps back after a while.
  const watched = new Map();
  function settle(selector, key, seconds, now) {
    const seen = watched.get(selector);
    if (!seen || seen.key !== key || now < seen.at)
      watched.set(selector, { key, at: now });
    $(selector).classList.toggle(
      "quiet",
      now - watched.get(selector).at > seconds,
    );
  }
  let wave = null;
  return function renderHUD(h) {
    const map = MAPS.find((m) => m.id === h.map);
    const ward = map.mission ? h.mapStatus : null;
    reliquary(h.reliquary);
    document.body.classList.toggle("locked", !!document.pointerLockElement);
    document.body.classList.toggle("buried", !!h.buried);
    $("#record-time").textContent = timecode(h.time);
    $("#hud-map").textContent = [map.short, h.sector?.toUpperCase()]
      .filter(Boolean)
      .join(" / ");
    if (h.wave !== wave) {
      const number = $("#wave-number");
      number.textContent = String(h.wave).padStart(2, "0");
      number.classList.remove("struck");
      void number.offsetWidth;
      number.classList.toggle("struck", h.wave > 0 && wave !== null);
      wave = h.wave;
    }
    $("#wave-status").textContent =
      h.phase === "rest"
        ? `PROCHAINE DANS ${h.timer} S${h.touch || h.peer ? "" : h.gamepad ? " · [↑]" : " · [N]"}`
        : `${h.remaining} PRÉSENCE${h.remaining > 1 ? "S" : ""}`;
    const fallen = h.downed && !h.buried,
      out = !!h.rescue?.dead;
    $("#downed").classList.toggle("hidden", !fallen);
    $("#hud").classList.toggle("crawling", fallen && !out);
    if (fallen) {
      const left = Math.ceil(h.rescue?.remaining ?? BLEEDOUT);
      $("#downed").classList.toggle("out", out);
      $("#downed .eyebrow").textContent = out
        ? "ÉLIMINÉ"
        : `À TERRE · ${left} S`;
      $("#downed-title").textContent = out
        ? "Votre équipe continue le combat"
        : h.rescue?.rescuer
          ? `${h.rescue.rescuer} vous relève`
          : h.weapon.ammo
            ? "Rampez. Tirez. Tenez."
            : "Chargeur vide. Rampez vers les vôtres.";
      $("#downed .downed-life i").style.width = `${(left / BLEEDOUT) * 100}%`;
      $("#downed-status").textContent = out
        ? `Vous reviendrez ${ward ? "au prochain objectif" : "à la prochaine vague"}`
        : h.rescue?.rescuer
          ? "Ne bougez plus."
          : "Un coéquipier peut vous relever.";
    }
    const rescuing = h.rescue?.progress > 0;
    $("#rescue-progress").classList.toggle("hidden", !rescuing);
    if (rescuing) {
      $("#rescue-progress > span").textContent = h.rescue.helping
        ? `Réanimation de ${h.rescue.helping}`
        : "Réanimation en cours";
      $("#rescue-progress b").style.width = `${h.rescue.progress * 100}%`;
    }
    setHtml(
      "#team-list",
      (h.team || [])
        .map(
          (p) =>
            `<div class="${p.away ? "away" : p.down || p.buried ? "down" : p.paused ? "paused" : ""}"><span>${escapeHtml(p.name)}</span><i><b style="width:${Math.max(0, Math.min(100, (p.health / p.maxHealth) * 100))}%"></b></i><small>${conditionOf(p, ward)}</small></div>`,
        )
        .join(""),
    );
    const health = Math.ceil(h.health),
      low = h.health < h.maxHealth * 0.35;
    $("#health-value").textContent = health;
    $("#health-fill").style.width = `${(h.health / h.maxHealth) * 100}%`;
    $("#health-fill").classList.toggle("low", low);
    $("#health").classList.toggle("hurt", low);
    $("#health").classList.toggle("mending", !!h.mending);
    $("#stamina-fill").style.width =
      h.stamina > 99 && !h.sprinting ? "0" : h.stamina + "%";
    $("#movement-state").textContent = h.crouched
      ? "ACCROUPI"
      : h.sprinting
        ? "COURSE"
        : h.exhausted
          ? "ESSOUFFLÉ"
          : "";
    const strained = h.health < h.maxHealth || h.stamina < 99;
    settle("#health", strained ? h.time : "well", 3, h.time);
    for (const [action, selected] of [
      ["crouch", h.crouched],
      ["aim", h.aim],
    ]) {
      const button = $(`[data-action="${action}"]`);
      button.classList.toggle("selected", !!selected);
      button.setAttribute("aria-pressed", String(!!selected));
    }
    $("#mobile-weapon-name").textContent = h.definition.name;
    $("#mobile-ammo").textContent = String(h.weapon.ammo).padStart(2, "0");
    // On the ground nothing comes after this magazine.
    $("#mobile-reserve").textContent = h.downed
      ? "/ —"
      : `/ ${h.weapon.reserve}`;
    $("#mobile-grenades").textContent = h.grenades;
    $(".mobile-weapon").classList.toggle("reloading", h.reload !== null);
    $("[data-action='switch']").disabled = h.slots.length < 2;
    $("#mobile-interact").classList.toggle("hidden", !h.interaction);
    $("#mobile-interact span").textContent = h.interaction || "";
    $("#points-value").textContent = h.points.toLocaleString("fr-FR");
    // In the ward they only buy serum: shown when they change, or are asked.
    if (ward) settle("#essences", h.priced ? h.time : h.points, 4, h.time);
    setHtml(
      "#weapon-name",
      h.definition.name +
        (h.weapon.level
          ? ` <i class="tier"></i>${UPGRADE.names[h.weapon.level]}`
          : ""),
    );
    settle("#weapon-label", `${h.weapon.id}|${h.weapon.level}`, 5, h.time);
    $("#ammo-value").textContent = String(h.weapon.ammo).padStart(2, "0");
    $("#ammo-value").classList.toggle("low", h.weapon.ammo < 4);
    $("#reserve-value").textContent = h.downed ? "DERNIER" : h.weapon.reserve;
    $("#grenade-count").textContent = h.grenades;
    setHtml(
      "#weapon-slots",
      h.slots.length < 2
        ? ""
        : h.slots
            .map(
              (w, i) =>
                `<span class="${i === h.slot ? "selected" : ""}"><kbd>${i + 1}</kbd>${WEAPONS[w.id].name}</span>`,
            )
            .join(""),
    );
    $("#crosshair").style.display = h.settings.reticle && !h.aim ? "" : "none";
    // Gap from the real cone: half-angle over the vertical field of view.
    if (h.spread != null && h.fov) {
      const half = Math.tan((h.fov * Math.PI) / 360);
      const gap = Math.max(
        3,
        Math.min(90, (h.spread / 2 / half) * (window.innerHeight / 2)),
      );
      $("#crosshair").style.setProperty("--gap", gap.toFixed(1) + "px");
    }
    // What a jump would clear: always for a hole, a few times for the rest.
    const leap = $("#leap-hint");
    leap.classList.toggle("hidden", !h.obstacle);
    leap.classList.toggle("out", h.obstacle === "gap");
    $("[data-action='jump']").classList.toggle("called", !!h.obstacle);
    if (h.obstacle)
      setHtml(
        "#leap-hint",
        (h.touch ? "" : `<kbd>${h.gamepad ? "A" : "MAJ"}</kbd> `) +
          (h.obstacle === "gap" ? "SAUTER LA FOSSE" : "FRANCHIR"),
      );
    // A magnified sight shows the current input for steadying the aim.
    const breath = h.scoped && !h.touch ? h.breath : null;
    const hint = $("#breath-hint");
    hint.classList.toggle("hidden", !breath);
    hint.classList.toggle("out", breath === "out");
    if (breath)
      setHtml(
        "#breath-hint",
        breath === "hold"
          ? "SOUFFLE RETENU"
          : breath === "out"
            ? "À BOUT DE SOUFFLE"
            : `<kbd>${h.gamepad ? "STICK G" : "ESPACE"}</kbd> RETENIR SON SOUFFLE`,
      );
    const boss = h.boss?.[0];
    $("#boss-bar").classList.toggle("hidden", !boss);
    if (boss) {
      $("#boss-name").textContent =
        h.boss.length > 1
          ? `${boss.name.toUpperCase()} · ${h.boss.length}`
          : boss.name.toUpperCase();
      $("#boss-fill").style.width =
        `${(h.boss.reduce((a, b) => a + b.health, 0) / h.boss.reduce((a, b) => a + b.max, 0)) * 100}%`;
    }
    $("#interaction").classList.toggle("hidden", !h.interaction || rescuing);
    $("#interaction kbd").textContent = h.gamepad ? "X" : "E";
    $("#interaction span").textContent = h.interaction || "";
    $("#reload-bar").classList.toggle("hidden", h.reload === null);
    $("#reload-bar i").style.width = (h.reload || 0) * 100 + "%";
    setHtml(
      "#perk-slots",
      h.perks
        .map(
          (p) =>
            `<span title="${PERKS[p]?.name || p}">${icon(PERKS[p]?.icon || "bolt")}</span>`,
        )
        .join(""),
    );
    setHtml(
      "#powerup-row",
      [
        h.double ? `<span>×2 ESSENCES <b>${h.double}s</b></span>` : "",
        h.insta ? `<span>MORT SUBITE <b>${h.insta}s</b></span>` : "",
        h.numb ? `<span>SÉRUM <b>${h.numb}s</b></span>` : "",
      ].join(""),
    );
    $("#quick-controls").classList.toggle("faded", h.time > 24);
    const move = h.settings.layout === "azerty" ? "ZQSD" : "WASD";
    setHtml(
      "#quick-controls",
      (h.gamepad
        ? [
            ["STICK G", "DÉPLACEMENT"],
            ["LT", "VISER"],
            ["RT", "TIRER"],
            ["X", "RECHARGER / INTERAGIR"],
            ["A", "SAUTER"],
            ["Y", "CHANGER D’ARME"],
            ["RB", "GRENADE"],
            ["MENU", "PAUSE"],
          ]
        : [
            [move, "DÉPLACEMENT"],
            ["ESPACE", "COURIR"],
            ["MAJ", "SAUTER"],
            ["F", "LAMPE"],
            ["R", "RECHARGER"],
            ["C", "S’ACCROUPIR"],
            ["V", "COUTEAU"],
            ["G", "GRENADE"],
            ["ÉCHAP", "PAUSE"],
          ]
      )
        .map(([key, action]) => `<span><kbd>${key}</kbd> ${action}</span>`)
        .join(""),
    );
    $(".grenade-row kbd").textContent = h.gamepad ? "RB" : "G";
    $("#grip").classList.toggle("hidden", !ward?.grip);
    if (ward?.grip)
      $("#grip").textContent =
        (h.touch ? "COUTEAU" : h.gamepad ? "STICK D" : "[ V ]") +
        "   DÉGAGEZ-VOUS";
    const state = $("#power-state");
    state.textContent = ward?.alarm
      ? "ALARME · CONFINEMENT"
      : h.power
        ? "SOUS TENSION"
        : "COURANT COUPÉ";
    state.classList.toggle("powered", h.power && !ward?.alarm);
    state.classList.toggle("alarm", !!ward?.alarm);
    let title, sub, distance;
    if (ward) {
      ({ title, sub, distance } = ward);
    } else if (h.extraction !== null) {
      title = `Extraction · ${h.extraction} s`;
      sub = "Restez près de la balise (rayon de 4,5 m)";
    } else if (!h.door) {
      title = "Ouvrir un passage";
      sub = map.gateHint;
    } else if (!h.power) {
      title = "Rétablir le courant";
      sub = map.powerHint;
    } else if (h.wave < 10 || (h.wave === 10 && h.phase === "wave")) {
      title = "Survivre à dix vagues";
      sub = map.surviveHint;
    } else {
      title = "Partir, ou rester";
      sub = map.leaveHint;
    }
    $("#objective-title").textContent = title;
    $("#objective-subtitle").textContent =
      sub + (distance === undefined ? "" : ` · ${distance} m`);
    settle(
      "#objective",
      h.extraction !== null || ward?.alarm ? h.time : title + sub,
      9,
      h.time,
    );
  };
}
