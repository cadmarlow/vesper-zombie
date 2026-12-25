import { renderMenu } from "./menu.js";
import { $, icon } from "./dom.js";
export function mountShell() {
  const app = $("#app");
  app.innerHTML = `
 <canvas id="game-canvas" aria-label="Jeu de survie Nécrose en trois dimensions"></canvas>
 ${renderMenu()}
 <section id="panel" class="overlay hidden" role="dialog" aria-modal="true" aria-label="Informations"><div class="panel-shell"><div class="panel-top"><a class="wordmark" href="#">${icon("brand")}<span>NÉCROSE</span></a><button class="close-button" id="close-panel">FERMER ${icon("close")}</button></div><div id="panel-content"></div></div></section>
 <section id="loading" class="screen loading-screen hidden"><div class="loading-symbol">${icon("brand")}</div><div class="eyebrow">CHARGEMENT</div><h2 id="loading-map">L’Abbaye des Cendres</h2><div class="loading-track"><span></span></div><p>Gardez vos munitions. Faites compter chaque balle.</p></section>
 <section id="hud" class="screen hud hidden" aria-label="Interface de partie">
  <div class="hud-top-left"><div id="recording"><i></i> REC <span id="record-time">00:00:00</span><b id="hud-map"></b></div><div class="wave-line"><span class="wave-number" id="wave-number">00</span><div><span class="eyebrow">VAGUE</span><span id="wave-status">LA NUIT COMMENCE</span></div></div></div><div id="grip" class="hidden"></div>
  <div id="crosshair" class="crosshair"><i></i><i></i><i></i><i></i><b></b></div><div id="hitmarker" class="hitmarker" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div id="damage-arcs" class="damage-arcs" aria-hidden="true"></div><div id="nameplates" aria-hidden="true"></div><div id="bonus" role="status"></div>
  <div id="link-status" class="link-status hidden" role="status"><span class="live-dot"></span>Connexion perdue · Reconnexion en cours</div>
  <div id="downed" class="downed hidden" role="status"><span class="eyebrow">À TERRE</span><b id="downed-title"></b><div class="downed-life"><i></i></div><p id="downed-status"></p></div>
  <div id="rescue-progress" class="rescue-progress hidden"><span></span><div><b></b></div></div>
  <div id="boss-bar" class="boss-bar hidden"><span class="tiny" id="boss-name">L’ARCHONTE</span><div class="boss-track"><span id="boss-fill"></span></div></div>
  <div class="hud-bottom-left"><div id="team-list" class="team-list"></div><div id="perk-slots" class="perk-slots"></div><div id="essences" class="essence-row"><strong id="points-value">650</strong><span>ESSENCES</span><div id="score-feed" class="score-feed"></div></div><div id="health" class="health"><div class="health-row">${icon("cross")}<strong id="health-value">100</strong><span id="movement-state">DEBOUT</span></div><div class="health-track"><span id="health-fill"></span></div><div class="stamina-track"><span id="stamina-fill"></span></div></div></div>
  <div class="hud-bottom-center"><div id="powerup-row"></div><div id="leap-hint" class="breath-hint hidden"></div><div id="breath-hint" class="breath-hint hidden"></div><div id="reload-bar" class="reload-bar hidden"><span>RECHARGEMENT</span><div><i></i></div></div><div id="quick-controls"></div></div>
  <div class="hud-bottom-right"><div id="weapon-label" class="weapon-label"><div class="weapon-name" id="weapon-name">VIGILE .45</div><div class="weapon-slots" id="weapon-slots"></div></div><div class="ammo-row"><span id="ammo-value">12</span><span id="reserve-value">84</span></div><div class="grenade-row"><kbd>G</kbd>${icon("grenade")}<span id="grenade-count">3</span></div></div>
 </section>
  <aside id="hud-feedback" class="hud-feedback hidden"><div id="objective" class="hud-objective"><div class="tiny" id="power-state">COURANT COUPÉ</div><div class="objective-title" id="objective-title">Survivre à la première vague</div><div id="objective-subtitle">Éliminez les présences pour gagner des essences.</div><div class="hud-tools"><button id="hud-help" aria-label="Guide de survie">?</button><button id="hud-pause" aria-label="Mettre en pause">${icon("pause")}</button></div></div>
  <div id="interaction" class="interaction hidden"><kbd>E</kbd><span></span></div>
  <button data-action="interact" id="mobile-interact" class="mobile-interact hidden">${icon("target")}<span></span></button>
  </aside>
 <div id="touch-controls" class="touch-controls hidden" aria-label="Commandes tactiles">
  <div id="touch-move" class="mobile-move-zone" aria-label="Joystick de déplacement"><div id="touch-stick" class="mobile-stick"><span class="stick-sprint">${icon("sprint")}</span><span class="stick-knob"></span></div><span class="mobile-move-tip">GLISSE POUR BOUGER<br><b>POUSSE POUR COURIR</b></span></div>
  <div id="touch-look" class="mobile-look-zone" aria-label="Glisser pour regarder"></div>
  <button data-action="fire" class="mobile-button mobile-fire" aria-label="Tirer et glisser pour viser">${icon("bullet")}<small>TIRER</small></button>
  <span class="mobile-fire-tip">MAINTIENS ET GLISSE POUR VISER</span>
  <button data-action="aim" class="mobile-button mobile-aim" aria-label="Viser" aria-pressed="false">${icon("target")}</button>
  <button data-action="jump" class="mobile-button mobile-jump" aria-label="Sauter">${icon("jump")}</button>
  <button data-action="crouch" class="mobile-button mobile-crouch" aria-label="S’accroupir" aria-pressed="false">${icon("crouch")}</button>
  <button data-action="grenade" class="mobile-button mobile-grenade" aria-label="Lancer une grenade">${icon("grenade")}<b id="mobile-grenades">3</b></button>
  <button data-action="melee" class="mobile-button mobile-melee" aria-label="Coup de couteau">${icon("knife")}</button>
  <div class="mobile-weapon"><button data-action="reload" aria-label="Recharger"><span id="mobile-weapon-name">VIGILE .45</span><span><b id="mobile-ammo">12</b><i id="mobile-reserve">/ 84</i>${icon("magazine")}</span></button><button data-action="light" aria-label="Allumer ou éteindre la lampe">${icon("flashlight")}<small>LAMPE</small></button><button data-action="switch" aria-label="Changer d’arme">${icon("arrow")}<small>1 / 2</small></button></div>
 </div>
 <section id="mobile-orientation" class="mobile-orientation hidden" role="dialog" aria-modal="true" aria-labelledby="orientation-title"><div class="orientation-art"></div><div class="orientation-card">${icon("phone")}<span class="eyebrow">NÉCROSE · ÉDITION TACTILE</span><h2 id="orientation-title">Toute la nuit.<br>Entre tes mains.</h2><p>Tourne ton téléphone pour jouer en paysage.</p><div class="orientation-controls"><span><b>POUCE GAUCHE</b>Déplacer · courir</span><span><b>POUCE DROIT</b>Viser · tirer</span></div><small id="orientation-status">La partie commencera après la rotation.</small><button id="orientation-back" class="text-button">RETOUR AU MENU</button></div></section>
 <section id="pause" class="screen pause-screen hidden"><div class="pause-content"><div class="eyebrow" id="pause-eyebrow"></div><h2 id="pause-title"></h2><p id="pause-text" role="status"></p><button class="primary-button" id="resume-button">REPRENDRE ${icon("arrow")}</button><button class="secondary-button" id="pause-settings">PARAMÈTRES</button><button class="text-button mobile-pause-help" id="pause-help">GUIDE TACTILE</button><button class="text-button" id="pause-fullscreen">PLEIN ÉCRAN</button><button class="text-button" id="quit-button">QUITTER LA PARTIE</button><div class="pause-hint">ÉCHAP OU MENU ☰ POUR REPRENDRE</div><button class="build-version" id="pause-version" aria-label="Journal des versions">NÉCROSE · v${__APP_VERSION__} · NOTES DE VERSION</button></div></section>
 <aside id="update-notice" class="update-notice" role="status" hidden><span id="update-message"></span><button id="update-notes" class="text-button">NOUVEAUTÉS</button><button id="update-now" class="secondary-button">METTRE À JOUR</button></aside>
 <section id="gameover" class="screen gameover-screen hidden"><div class="gameover-content"><div class="eyebrow" id="end-eyebrow">TRANSMISSION INTERROMPUE</div><h2 id="end-title">La nuit vous a pris.</h2><p id="end-subtitle">D’autres entendront le signal.</p><div class="end-stats" id="end-stats"></div><div class="end-details" id="end-details"></div><button class="primary-button" id="retry-button">RETOURNER DANS LA NUIT ${icon("arrow")}</button><button class="text-button" id="end-menu">RETOUR AU MENU</button></div></section>
 <div id="toast-container" role="status" aria-live="polite" aria-atomic="true"></div>`;
}
