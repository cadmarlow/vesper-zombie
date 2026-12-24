# Architecture de NÉCROSE

La base reste une application JavaScript avec Three.js et un relais WebSocket. Cette organisation conserve les décors, les règles et les optimisations existants. Elle donne un emplacement explicite aux évolutions du jeu, sans introduire de moteur générique ou de services supplémentaires.

## Où intervenir

| Besoin                                        | Modules                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| Écrans, paramètres, salons, lancement         | `src/main.js`, `src/app/`, `src/ui/`                                             |
| Ordre d’une image, commandes publiques        | `src/game.js`                                                                    |
| Chargement, relance, libération d’une partie  | `src/game/lifecycle.js`                                                          |
| Déplacement, santé, état à terre              | `src/game/player.js`                                                             |
| Tirs, couteau, dégâts, grenades               | `src/game/combat.js`                                                             |
| Armes à la première personne, bras, sons      | `src/armory/`, `scripts/armory/`                                                 |
| Apparition, navigation, attaques ennemies     | `src/game/enemies.js`, `way.js`, `enemy-behaviors.js`                            |
| Composition des assauts et intentions         | `src/game/assault-director.js`, `enemy-intentions.js`, `src/content/assaults.js` |
| Corps, animations et voix des zombies         | `src/horde/`, `src/content/horde.js`                                             |
| Corps couchés, sorties de terre, relevés      | `src/game/arrival.js`                                                            |
| Peur : bruits, lampes, parasites de l’image   | `src/game/dread.js`                                                              |
| Rampants et démembrement                      | `src/game/crawlers.js`, `src/horde/dismember.js`, `gibs.js`                      |
| Impacts, sang, fumée, débris, étuis           | `src/combat-effects.js`, `src/blood-effects.js`, `src/effects/`                  |
| Couteau, grenade, main d’appui                | `src/armory/offhand.js`, `src/armory/gear.js`, `src/effects/grenade.js`          |
| Zombie procédural de repli                    | `src/creature-motion.js`, `creatures.js`                                         |
| Construction des ressources de la horde       | `scripts/horde/`                                                                 |
| Contacts d'attaque et volumes touchables      | `src/game/enemy-actions.js`, `enemy-hitboxes.js`                                 |
| Vagues, récompenses de transition, extraction | `src/game/survival.js`                                                           |
| Achats et machines                            | `src/game/interactions.js`, `interaction-rules.js`                               |
| Machines, objets laissés par les morts        | `src/maps/machines.js`, `src/maps/drops.js`, `scripts/decor/machines/`           |
| Statistiques, réglages par défaut             | `src/content/`                                                                   |
| Métadonnées, plan et règles d’une carte       | `src/maps/<carte>/` (`definition.js`, `plan.js`, `layout.js`)                    |
| Construction d’un décor à partir d’un plan    | `src/site/`                                                                      |
| Kits de décor, textures, ciel, ambiances      | `scripts/decor/`, `scripts/surfaces/`, `scripts/sky/`, `scripts/ambience/`       |
| Monde commun, matériaux, modèles procéduraux  | `src/world.js`, `assets.js`, `creatures.js`, `weapons.js`                        |
| Rendu WebGPU (voie principale)                | `src/gpu/`                                                                       |
| Rendu WebGL 2 (repli), effets communs         | `src/game/presentation.js`, `rendering.js`, `*-effects.js`                       |
| Caméra embarquée : portée, balancement, lampe | `src/game/body-camera.js`, `src/game/player.js` (`GAITS`)                        |
| Session coopérative                           | `src/multiplayer.js`, `src/network/`                                             |
| Connexion et protocole                        | `src/net.js`, `server/protocol.js`, `server/index.js`                            |

Les modèles sont compressés par gzip pendant le build (`vite.config.js`), car un hébergeur statique les enverrait tels quels ; `src/model-file.js` les lit dans les deux formes.

Les longs fichiers de géométrie décrivent des décors et modèles. Une extraction supplémentaire se justifie par un élément réutilisable ou une responsabilité distincte, pas par un nombre arbitraire de lignes.

## Limites entre modules

`Game` assemble les systèmes et leur transmet un contexte explicite :

- `run` : état d’une partie, joueur, progression, entités, monde et session ;
- `input` : intentions clavier, souris et tactile ;
- `view` : renderer, scènes, caméras, effets et caches graphiques ;
- `sound` et `emit` : son et notifications vers l’application ;
- `commands` : les opérations précises dont un système a besoin chez un autre.

Les systèmes ne reçoivent pas l’objet `Game` entier et ne doivent pas importer `main.js` ou l’interface. Certains objets de `run` possèdent encore un modèle Three.js : il s’agit d’une séparation des responsabilités, pas d’une simulation entièrement indépendante du rendu.

Le HUD reçoit des données, sans pointeur vers le joueur, les scènes ou les modèles. Les commandes tactiles reçoivent `inputPort`. Le code de diagnostic traduit l’ancienne interface d’observation pour les scripts ; il ne doit pas devenir une API utilisée par le gameplay. `window.__vesper` n’est installé automatiquement qu’en développement. Les tests de production instrumentent uniquement leur propre page.

`npm run lint` vérifie la syntaxe, les imports manquants ou inutilisés, les cycles et les principales directions de dépendance. `src/config.js` conserve les imports publics historiques ; les définitions sont maintenant rangées dans leurs modules dédiés.

## Ajouter une carte

1. Créer `src/maps/<id>/definition.js` en prenant une carte existante comme modèle : identifiant stable, libellés du menu, illustration, graine, ambiance froide, kits de décor et liste `vanguard`, les corps chargés avant la première image (les autres arrivent pendant la partie).
2. Dessiner la carte dans `plan.js` (voir « Du plan au décor »). Un plan se construit sans moteur de rendu : les tests et les outils le lisent tel quel.
3. Créer `layout.js`. Il reçoit `World` et le plan, puis place ce qui agit : portes achetables, machines, armoires, leviers, objectifs. L’Abbaye sert d’exemple pour les vagues, le Pavillon 13 pour une mission.
4. Enregistrer les métadonnées dans `maps/catalog.js` et le constructeur dans `maps/builders.js`. Le catalogue contient toutes les cartes dans `MAPS` et filtre les cartes sans mission dans `WAVE_MAPS` pour les salons et le record de vagues. Associer la carte à son mode dans `src/ui/menu.js` et au lancement dans `src/main.js`. Pour la coopération, vérifier aussi les cartes acceptées par le relais dans `server/index.js`.
5. Pour le mode par vagues, fournir un point de départ, des ancres ennemies, un générateur, un Reliquaire et une extraction. `validateWorld` refuse les données manquantes et les interactions avec le même identifiant. Donner un `id` explicite aux interactions lorsque leurs positions sont amenées à changer.
6. Compléter `tests/site.test.js` : toutes les salles, machines et ancres doivent rester accessibles, porte par porte, et aucun recoin ne doit enfermer le joueur. Pour les vagues, le même parcours est vérifié avec le dégagement des grands corps (0,6 m). Ajouter ensuite des positions représentatives à `scripts/waves-check.mjs`.

Ne pas enregistrer les cartes dans le protocole : il transporte leurs identifiants. Le client vérifie qu’il sait construire la carte choisie.

## Du plan au décor

Les deux cartes passent par la même chaîne. Aucun décor n’est propre à un mode.

**Le plan.** `site/plan.js` décrit un niveau en données : `room` (sol, murs, plafond, hauteur, teintes, brume), `wall` et ses ouvertures, `prop`, `copies`, `lamp`, `mark` (sang, suie, inscriptions), `pool` et `stain`, `path`, `door`, `machine`, `sign`, `anchor`. Les unités sont des mètres ; +Z est au sud, vers l’arrivée ; un objet de `yaw` nul regarde le sud. Les collisions d’un objet viennent de ses dimensions réelles, mesurées à la fabrication du kit (`src/content/decor/<kit>.js`). Un objet tourné est couvert par plusieurs rectangles alignés sur les axes, seule forme connue des collisions. `plan.missing` liste les objets nommés que le kit ne fournit pas.

**La navigation.** La grille a des cellules d’un mètre centrées sur les demi-mètres. Une porte se place donc sur un demi-mètre et mesure au moins 1,2 m. Un obstacle de moins de 1,3 m de haut et de 1,1 m d’épaisseur se franchit. Une brute ou un Archonte demande 0,6 m de dégagement : laisser à chaque salle une allée de 1,2 m centrée sur un demi-mètre. `tests/site.test.js` le vérifie porte par porte. Pour les cas imprévus, `game/way.js` prévoit trois issues : un géant sans chemin à sa taille se faufile sur celui des autres, un corps à cheval sur un obstacle en descend du côté de sa proie, et un infecté figé neuf secondes hors de vue revient par une autre entrée.

**La construction.** `site/prepare.js` charge les seuls kits, textures, marques et panneaux dont le plan a besoin. `site/site.js` élève ensuite l’ensemble : `shell.js` les murs, sols, plafonds, plinthes, gravats et terrains ; `decor.js` les objets, regroupés par matière dans des lots dessinés en un appel ; `marks.js` toutes les marques dans un seul maillage ; `signs.js` les panneaux ; `sky.js` le ciel, la lune et les étoiles ; `climate.js` la brume et la nappe au sol de chaque salle ; `audio.js` les sources sonores posées dans le décor.

**Les surfaces.** `site/surfaces.js` est la table unique des matières : jeu de textures, taille réelle d’un motif, usure des arêtes, poussière, humidité, mousse. L’emplacement d’un kit porte un nom comme `painted.green` : la matière, puis la teinte. `site/material.js` (GLSL) et `gpu/site.js` (WGSL) vieillissent ces matières à partir de leur position dans le monde ; une modification va dans les deux. Une lampe collée à l’objectif rend grise toute surface à demi brillante : le sang est donc soit franchement mat, soit franchement net, et ce qui est sec ne renvoie presque rien (`dull()` dans `dull.js` : marques, tenues, armes posées dans le décor).

**La lumière.** Un niveau contient des dizaines de lampes mais n’en allume que quelques-unes à la fois, les plus utiles à l’image. `site/ground.js` dessine le niveau vu du dessus (distance aux murs, eau, salissures) et `site/glow.js` y étale la lumière renvoyée par chaque lampe, scintillement compris : les lampes lointaines continuent d’éclairer leurs murs. Ouvrir une porte met à jour les deux cartes autour d’elle.

**Les kits.** `node scripts/decor/build.mjs <kit>` (`--pack` pour refaire la seule compression) lance Blender sur `scripts/decor/<kit>/kit.py`, qui modélise les objets avec les outils de `forge.py` : profils, tissus simulés, usure et salissures cuites dans les couleurs de sommets, UV en mètres. Le résultat est quantifié, compressé (meshopt) et accompagné de sa table de dimensions. `--only a,b` et `--sheet dossier` servent à travailler un objet et à en sortir des planches. `node scripts/surfaces/build.mjs [nom]` fabrique les textures à partir de champs de hauteur et des relevés CC0 ; `scripts/surfaces/preview.mjs` les montre sous une lampe rasante. Un jeu peut aussi livrer ses hauteurs au modeleur (`relief` dans la recette) : `ossuary` écrit `scripts/decor/abbey/ossuary.png`, que `bones.py` transforme en vrais murs d’ossements. Une telle surface garde les normales du mur plat, car sa texture porte déjà les bosses.

**Les kits des téléphones.** `node scripts/decor/lighten.mjs [kit]` (lancé aussi par `build.mjs`) tire de chaque kit sa version `<kit>-mobile.glb` : moins de triangles de près, et un second modèle de chaque pièce pour ce qui se trouve à plus de 16 mètres. `simplify.mjs` règle l’écart permis en millimètres et selon l’épaisseur de la pièce, puis reprend l’éclairage, l’usure et la texture sur la surface complète. Sur téléphone, `site/batch.js` remplace le lot de three.js : il choisit le modèle selon la distance et n’envoie rien pendant le dessin. `sendAhead()` (`rendering.js`) envoie de même les poses et les lueurs avant l’image. Une puce de téléphone dessine par tuiles : une donnée qui arrive au milieu l’oblige à ranger l’image inachevée puis à la reprendre.

**Le moteur d’image.** Un ordinateur passe à WebGPU quand il le peut ; un téléphone reste sur WebGL 2. `?renderer=webgl` et `?renderer=webgpu` forcent l’un ou l’autre.

## La caméra embarquée

Tout ce que voit le joueur passe par une petite caméra de poitrine. `game/body-camera.js` place l’objectif, son grand-angle, son retard sur le regard et la lampe ; les allures (`GAITS` dans `game/player.js`) lui donnent des pas, des impacts et un souffle.

**WebGPU** est la voie principale, y compris sur Safari. `gpu/renderer.js` crée le rendu ; `gpu/sensor.js` enchaîne les étapes : scène en lumière linéaire, relevé des normales et des profondeurs, occlusion et brume à demi-résolution (`air.js`), puis l’image finale (`film.js`) : reflets dans l’eau, exposition mesurée comme celle d’un capteur, bavures des hautes lumières, distorsion, bruit, compression. L’alpha de la scène transporte la sécheresse des surfaces, dont les reflets ont besoin. `gpu/lights.js` réunit toutes les lampes nues en une seule lumière dont les données sont des uniformes : en ajouter une ne recompile rien. Son ombre se lit dans la carte du niveau. Une lampe y est nue, ou dirigée si elle porte `aim` et `angle` ; celles de `world.torches` éclairent aussi la brume, en faisceaux. `gpu/afloat.js` fond les fumées et les poussières dans ce qu’elles touchent, d’après les profondeurs relevées à l’image précédente.

Three.js compile un programme pour tous les matériaux de même forme, autour des textures du premier. Une texture placée à la main dans un nœud doit donc passer par `ownTexture` (`gpu/own.js`), et la forme du matériau par `make()` dans `gpu/surfaces.js`. Un uniforme animé appartient à `renderGroup`. Un `ShaderMaterial` n’est pas pris en charge : son équivalent s’écrit dans `gpu/effects.js`. Un objet immobile n’est pas relu à chaque image : quand une image intermédiaire est remplacée (taille d’écran, ombre), `gpu/surfaces.js` fait relire les siennes à tout le monde. Sans cela, un jeu en pause lirait une image détruite et Safari refuserait de dessiner. L’alpha de l’image a un sens pour la caméra : ce qui ne fait qu’ajouter de la lumière utilise le mélange `ADDED` (`effects/added.js`), qui n’y touche pas.

**WebGL 2** prend le relais sans WebGPU, ou avec `?renderer=webgl`. Il partage la géométrie, les matières, les lampes, l’exposition et l’image de caméra (`cinematicShader` dans `rendering.js`), sans brume volumétrique ni reflets d’écran.

La lampe du joueur est un réflecteur, pas un point : `NEAR` (`light-pool.js`) borne sa lumière de près, sans quoi un visage à bout portant partirait au blanc.

Une carte règle sa lumière dans `layout.js` : `world.torchPower` pour la lampe du joueur, `world.pool.power` pour toutes ses sources, `world.sensor` pour les limites du gain automatique. Un gain plafonné garde ses noirs à une scène de nuit ; ce qui doit se voir est alors éclairé, pas amplifié. Avec WebGPU, une salle peut avoir ses propres `torchPower`, `echo` et `exposure` : les zones de `layout.js` les donnent et `site/climate.js` glisse de l’une à l’autre au passage d’une porte. L’Abbaye distingue les deux rendus, car WebGL n’a pas de mesure automatique. Une retouche se vérifie sur les deux : `openGameAudit(page, mode, { gl: true })` dans `scripts/game-audit.mjs`.

## La pression

`game/dread.js` écoute la partie et choisit quand le bâtiment répond : pas derrière un mur, porte qui claque, pleurs, chaîne, lampe qui faiblit. Plus le calme dure, plus les événements se rapprochent ; les sources sont hors de vue et les trois derniers événements ne reviennent pas. Ces présences ne changent aucune règle : ni dégâts, ni apparition. Le module pilote aussi la perte d’image (`loss`) à l’approche d’un Rémanent, que la caméra ne parvient pas à enregistrer.

`game/arrival.js` décide de l’entrée des infectés. Là où il y a de la terre, ils en sortent ; sur un sol pavé, ils y étaient couchés et se relèvent. Au Pavillon 13, certains corps attendent que le joueur passe. La pose se déduit de l’identifiant de l’ennemi : l’hôte et les invités voient la même, sans donnée réseau supplémentaire.

## Ajouter un ennemi

Une variante se définit dans `content/enemies.js`. `look` permet de reprendre un modèle existant, `behavior` choisit son attaque spéciale, `attackInterval` sa cadence. Les statistiques de santé, vitesse, dégâts, score et rayon restent ici. Un nouveau modèle se construit dans `creatures.js` et doit conserver les niveaux de détail et la libération des ressources.

Les attaques spéciales s’enregistrent dans `game/enemy-behaviors.js`. Le déplacement, le choix de cible, les collisions et les dégâts au contact restent communs dans `EnemySystem`. L’attaque `spitter` fournit un exemple complet. Une nouvelle attaque doit prévoir son effet local et sa représentation chez les invités.

`spawn.wave` indique la première vague admissible. Les renforts ordinaires suivent les compositions de `content/assaults.js` et respectent ce déblocage. `spawn.below` conserve le tirage historique de repli : c’est un **seuil cumulatif**, dans l’intervalle `[0, 1]`. Les entrées admissibles sont triées par seuil ; le premier seuil supérieur au tirage gagne. Adapter les seuils ensemble et vérifier leurs limites dans `tests/logic.test.js` ou `tests/runtime.test.js`. Les boss ont leur calendrier explicite dans `SurvivalMode`.

Les ennemis utilisent leur identifiant texte sur le réseau. Ajouter une variante n’exige pas de maintenir un second tableau d’indices dans la coopération. Les propriétés visuelles communes des morts et des Rémanents sont partagées entre hôte et invité dans `enemy-presentation.js`.

Les zombies sont des corps Rocketbox (`public/models/horde/`) animés par une bibliothèque de clips partagée. `content/horde.js` associe à chaque type ses corps (`HORDE_CAST`), ses réserves de clips (`HORDE_MOTION`) et les constantes de sortie de terre, de cadavre et de rampants. Un nouveau type réutilise un `look` existant ou déclare ses packs et réserves ; un nouveau corps s'ajoute dans `scripts/horde/roster.mjs` puis `npm run horde:characters`.

`horde/library.js` charge clips et packs, prépare un modèle par corps et niveau de détail, et clone des instances légères : géométries, textures et clips sont partagés ; os, poses et uniformes de matière appartiennent à chaque zombie. L’écran de chargement n’attend que l’avant-garde de la carte ; `streamHorde` amène les autres pendant la partie, un par un ; en attendant les siens, un type emprunte un corps déjà chargé. `zombieModel(type, detail, seed)` reçoit l'identifiant réseau : le corps, les variations, la démarche et les gestes restent identiques chez l'hôte et les invités. `setZombieDetail` change seulement la géométrie (tête détruite et jambes perdues comprises). Les volumes touchables (tête, torse, bassin, cuisses, mollets) sont mesurés une fois par corps.

`horde/animator.js` compose chaque pose lui-même, sans `AnimationMixer`. `pose.js` échantillonne les clips dans des tableaux et en fournit le miroir ; l’animateur mélange une attente et une démarche, superpose une action entière (relevé, coup, franchissement) lue à l’instant défini par `enemy-actions.js`, puis applique les réflexes. La démarche avance avec la distance parcourue, pas avec le temps : un pied posé recule dans le clip aussi vite que le corps avance. `feet.js` décide où et quand chaque pied se pose, le verrouille au sol jusqu’à son départ et résout les jambes ; un corps qui pivote ou qu’on pousse fait de vrais pas. `reflexes.js` donne à chaque corps sa posture, ses membres ballants, ses spasmes, et propage l’élan des balles dans le squelette. Ce que l’on voit suit la position de jeu comme une masse au bout d’un ressort ; portée, vitesse et instant des coups n’en dépendent pas. Au-delà de 18 m (13 m sur mobile), les corps gardent les clips simples, à 20 Hz.

`horde/material.js` ajoute à la matière standard le sang frais, les impacts de balle en espace de liaison et la décomposition propre à chaque corps (`infected.js`, réglage général `SHADE`) ; son équivalent WebGPU est `gpu/skin.js`. `horde/voice.js` spatialise voix, pas, impacts et rumeur de la horde.

Les clips viennent de `scripts/horde/build-animations.mjs` : captures CMU découpées (`takes.mjs`, `stride.mjs`), démarches altérées (`gaits.mjs`, `impair.mjs`), coups, attentes, morts et corps au sol simulés (`ragdoll.mjs`, `deaths.mjs`, `floor.mjs`, `getups.mjs`). Un clip et le code qui le lit se publient ensemble.

`horde/dismember.js` décrit les membres détachables (jambes, avant-bras, bras, mâchoire) et fabrique, avec un cache par géométrie source et par masque, les maillages découpés et la position des moignons ; `horde/gibs.js` cuit les triangles perdus dans leur dernière pose et les projette. `game/crawlers.js` décide des mutilations chez l'hôte (bras, mâchoire, jambes) ; les invités reçoivent le masque facultatif `x` des instantanés et rejouent les mêmes coupes. `game/vaulting.js` marque les obstacles bas (hauteur ≤ 1,3 m, épaisseur ≤ 1,1 m) : à moins de 7 m de sa proie, un zombie dont la ligne droite n'est barrée que par eux les franchit. Hauteur du corps et phase de l'animation `vault_over` se déduisent de la position au-dessus de l'obstacle, chez l'hôte comme chez les invités, sans donnée réseau. Les bonds des coureurs (`LEAP` dans `content/horde.js`) sont décidés par l'hôte, qui porte le corps vers sa proie entre l'élan et le contact ; la liste facultative `lp` des instantanés indique aux invités quelles attaques sont des bonds. `game/crawlers.js` décide des rampants chez l'hôte (explosion proche, dégâts cumulés aux jambes) ; les invités reçoivent la liste facultative `c` des instantanés et rejouent la même transformation. Le repli procédural de `creatures.js` et `creature-motion.js` (42 os, démarches originales) sert seulement si un pack ne peut pas être chargé.

`enemy-actions.js` définit l'horloge et le contact unique des attaques. L'animation, les dégâts et le départ du projectile utilisent le même marqueur. Les volumes touchables suivent leurs os ; ils sont actualisés une fois par tir, puis réutilisés entre les plombs. Un geste plus ample doit garder ce raccord au combat.

`npm run test:locomotion` inspecte les modèles du build, les semelles réellement déformées, les appuis, les gestes d'attaque et les tirs à la tête ; `npm run test:crawlers` suit un rampant de la grenade à sa mort. Il produit un rapport et une galerie dans `artifacts/`. `node scripts/locomotion-check.mjs --webkit` ajoute le profil mobile WebKit. Les tests unitaires couvrent les appuis en espace monde, les arrêts, les virages, les vitesses et la synchronisation des contacts.

## Assauts et intentions

`SurvivalMode.beginWave` initialise `run.assault` avec le quota habituel. `assault-director.js` choisit des groupes de 4 ennemis au début, puis 5 à 7 : front, pince ou harcèlement, sans répéter deux compositions disponibles à la suite. Un essai d’apparition raté ne consomme ni membre ni quota. Les plafonds simultanés des spécialistes et les courtes respirations modulent la composition et la cadence ; santé, dégâts et progression de vitesse restent dans `content/enemies.js`.

Les entrées privilégient un axe d’approche et pénalisent les apparitions proches dans le regard des survivants. `Navigation.spawnPosition` vérifie l’accès à la cible et l’éloignement de tous les joueurs debout. Si une équipe dispersée couvre toutes les entrées à plus de 10 m, le repli cherche à plus de 7 m de chacun et interdit toute attaque du nouvel arrivant pendant 2,8 secondes. Il conserve la sortie de terre normale. Aucun essai invalide n’utilise une ancre brute.

`enemy-intentions.js` partage un relevé des survivants par image et échantillonne leur vitesse toutes les 0,3 seconde. L’aggro reste verrouillée brièvement, puis compare distance et charge avant de changer de cible. Quelques coureurs visent une position anticipée bornée ; les Rémanents et certains coureurs de pince prennent un détour latéral. Les Porte-peste peuvent tenir leur position 1,65 seconde, puis reprennent la poursuite. Les bonds et crachats ont un budget par cible et un court intervalle de récupération ; les dégâts ou une mise à terre ouvrent 2,5 secondes de répit pour les nouvelles actions spéciales.

Les détours utilisent une recherche bornée sur le graphe de navigation existant, avec deux recherches au maximum par image. Les points restent soumis aux collisions. Un changement de porte, de cible, un blocage, un déséquilibre, un carillon ou la fin de manche annulent le détour. Les champs de navigation ordinaires restent le repli. Les mémoires de cible et les compositions sont propres à la partie et libérées par `Lifecycle`.

L’hôte seul décide. Le champ facultatif `ai` des instantanés contient `[id, rôle, séquence, instant]` ; les invités présentent l’intention et son avertissement spatial sur leur horloge retardée, sans exécuter le directeur. Le protocole reste en version 4 et les instantanés sans `ai` sont acceptés.

`npm run test:assaults` utilise le build de `dist/` avec son propre serveur temporaire : poursuite de 28 ennemis à l’Abbaye, Chrome ordinateur/mobile et WebKit mobile, intentions, budgets d’attaques et quotas. `VESPER_BASELINE_DIR` peut désigner un autre checkout déjà construit pour comparer la même population et le même trajet. Les tests unitaires couvrent notamment l’annulation des détours, le carillon, les portes, les entrées encombrées, l’aggro et le répit ; `coop-check` vérifie les intentions à travers le vrai relais.

## Machines et objets laissés au sol

Les machines appartiennent au décor. `content/machines.js` décrit chacune d’elles : le corps, les pièces mobiles et leur pivot, le témoin, la lampe, la plaque émaillée, les traces. `maps/machines.js` pose les corps dans le plan (`furnish`) avant la construction du niveau, puis anime les pièces et suit le courant. Les modèles viennent du kit `machines` (`node scripts/decor/build.mjs machines`), avec les mêmes matières que les murs : une machine vieillit comme la pièce où elle se trouve. Deux machines d’un même genre peuvent différer (`twins`), et une machine à `battery` éclaire sans courant. Seule la bouteille d’atout reste construite par `supplies.js`.

Le Reliquaire est un cercueil dont les pièces viennent du même kit. `reliquary.js` en joue le rituel à partir du temps écoulé depuis le paiement : le couvercle qui saute, les mains, l’arme tendue, les bougies qui s’éteignent une à une avec la patience de l’occupant. L’hôte et les invités calculent la même scène, sans donnée réseau supplémentaire. Une machine ajoute un son à `world.noises` et une projection de terre ou d’étincelles à `world.bursts` ; les deux listes sont vidées à chaque image.

`content/drops.js` et `maps/drops.js` s’occupent de ce que les morts laissent : sacoche, caisse, ampoules, crâne. Un objet tombe de la ceinture du corps, rebondit une fois et reste au sol ; on le repère à la lumière qu’il porte, qui vacille avant de s’éteindre. Sa place se déduit de son identifiant réseau, chez l’hôte comme chez les invités. Sa petite lampe passe par le budget de lumières du monde.

`EffectsSystem` conserve les effets et la durée des bonus. Le tuple réseau reste `[id, type, x, z]`.

`npm run test:supplies` couvre l’Abbaye avec Chrome ordinateur/mobile et avec WebKit mobile, les quatre effets, l’expiration, 24 bonus simultanés et les ressources partagées. `coop-check` vérifie aussi le ramassage d’un bonus de l’hôte par l’invité. Le laboratoire de développement est dans `scripts/supplies/lab.html`.

Le rituel d’atout appartient à `game/tonics.js` : achat réservé, horloge suspendue en pause, effet unique au premier contact de consommation, restitution avant ce contact si le joueur tombe ou quitte. Combat, rechargement, changements d’arme et réanimation respectent cette action ; les déplacements restent disponibles. Le joueur qui possède la transaction est conservé pour éviter de créditer la partie suivante. `armory/tonic.js` place bouteille, capsule, liquide et cibles des deux mains, puis passe la main à la reprise normale de l’arme. Les repères temporels communs sont dans `content/services.js`. Les quatre variantes de bouteille sont préparées et compilées avant le démarrage. Aucun champ réseau n’est ajouté ; chaque invité consomme son propre atout. `tonic-check` vérifie les prises, le contact à la bouche, les six armes, les commandes et l’interruption ; `coop-check` couvre la consommation d’un invité.

## L’armurerie

Les armes vues à la première personne sont de vrais modèles à l’échelle, tenus par des bras animés par cinématique inverse. Tout est préparé hors ligne ; le jeu ne fait que charger des GLB, des WebP et des MP3.

**Fabrication.** `scripts/armory/blender/weapon_<id>.py` modélise chaque arme avec le kit `gunkit.py`. Les pièces mobiles sont des nœuds vides porteurs de l’extra `part` (culasse, glissière, pompe, levier, chargeur, détente, marteau…) placés sur leur pivot ; les points d’attache sont des nœuds `socket_*` (bouche, fenêtre d’éjection, organes de visée). Les verres de visée portent l’extra `reticle` (`dot`, `holo`, `eclipse`) ou `scope`. `node scripts/armory/build-weapons.mjs [id…]` lance Blender, déplie l’arme dans un atlas unique, cuit son relief et sa carte d’usure (R occlusion, V métal nu, B crasse, A tonalité) et écrit un GLB quantifié et compressé (meshopt). `build-arms.mjs` sculpte gants et manches (`blender/arms/`), `build-gear.mjs` le couteau et la grenade, `build-textures.mjs` les textures de détail, `build-sounds.mjs` la banque sonore. Blender 4.5 LTS est attendu dans `.cache/tools/` ou désigné par `BLENDER`. Une carte d’usure et le code qui la lit se publient ensemble.

**Exécution.** `armory/models.js` charge un modèle par arme et en clone les instances (géométries et matières partagées). `armory/material.js` lit la carte d’usure, ajoute le grain des matières, les empreintes et le sang, et porte le camouflage animé des transfigurations : un seul programme de shader pour toutes les finitions. `gpu/metal.js` en est l’équivalent WebGPU ; une modification va dans les deux. Le verre de l’Éclipse a son propre dessin : `armory/vessel.js` (et `gpu/vessel.js`) calcule derrière la paroi ce qui y vit, `effects/discharge.js` les arcs qui en sortent. Les réticules des viseurs sont projetés à l’infini ; la lunette du Longinus est une passe de post-traitement (distorsion, franges, ombre de l’œil, réticule gravé). `armory/viewmodel.js` compose chaque image : poses de hanche, de visée (calculée depuis les organes de visée et le dégagement oculaire `relief`) et de course, ressorts de balancement, de pas, de respiration, de réception et de recul, sortie et rangement, puis les actions à images clés de `armory/timeline.js`. `armory/arms.js` place chaque main sur sa prise (articulation médiane, direction des doigts, axe latéral), résout le bras en deux segments avec torsion de l’avant-bras et fléchit les doigts. Le poignet reste droit : l’avant-bras ne s’écarte pas de plus de 28° de l’axe de la main (`WRIST_LIMIT`, 40° pendant une action). Au-delà, le coude se replace derrière la main et l’épaule suit le bras. Les prises partent donc de la direction naturelle de l’avant-bras (bas-gauche vers le garde-main, arrière-bas vers la poignée), puis la main s’enroule sur l’arme. Les angles des doigts et du pouce sont écrits pour la main gauche et inversés pour la droite, dont les axes sont en miroir. `armory/offhand.js` détache la main d’appui de l’arme pour le couteau et la grenade : le geste est un calque sur cette seule main, l’arme continue dessous. Un coup de couteau interrompt un rechargement ; les cartouches déjà glissées restent acquises. Un changement d’arme abaisse celle qui est en main puis lève la suivante, même si son modèle arrive en retard ; la première fois, elle se montre. `armory/warmup.js` prépare un modèle encore caché pour sa première image (décodage, copie, programmes), un peu à chaque image. `preloadArmory` y passe toutes les armes en début de partie, et `foresee` celle que le Reliquaire propose ou la finition que l’autel donnerait. `armory/effects.js` gère flammes de bouche et fumée par réserves fixes ; `armory/audio.js` superpose aux enregistrements une basse synthétique et une réverbération propre à chaque carte.

**Données d’une arme.** `armory/catalog.js` décrit dans `RIGS` : poses `hip` et `sprint`, épaules virtuelles `shoulders` et `shouldersAim` (décalages de l’épaule réelle qui gardent les avant-bras hors des organes de visée), `relief`, recul `kick`, prises `grips`, pièces animées `parts` et `spin`, style de flamme et actions (`reload`, `reloadEmpty`, `pump`, `bolt`, `inspect`). Une action est normalisée sur sa durée : pistes de position et de rotation de l’arme, clés de main (`space` : arme, vue ou pièce), états du chargeur (`in`, `drop`, `hand`, `hidden`), pistes des pièces, décalages d’épaule `shoulders` et événements sonores (`magout`, `magin`, `release`, `eject`…). Le jeu adapte la durée aux atouts ; les clés restent en place.

**Outils.** `/scripts/armory/lab.html?w=<id>` (serveur de développement) affiche la vue à la première personne sous l’éclairage du jeu ; `window.lab` permet de modifier le catalogue en direct (`patch`), de figer une action (`scrub`) et de changer de caméra (`view`). `lab.fit` (`scripts/armory/grip-fit.js`) mesure la pénétration des gants dans l’arme phalange par phalange (`report`), assoit la paume (`seat`) et referme chaque doigt jusqu’au contact de la surface (`fingers`) ; les prises de repos du catalogue en sont issues, puis vérifiées sous six angles. `/scripts/armory/model.html?w=<id>` montre un modèle seul. `node scripts/armory-check.mjs` (`--mobile` pour le profil téléphone) tire, vise, recharge et traverse des cibles avec chaque arme dans une vraie partie.

## Ce que laisse un combat

`combat-effects.js` répond à un tir, une lame, un éclat, un rayon ou une explosion. `strike(origine, direction)` est mis en file : quelques points d’arrivée sont calculés par image, deux sur mobile. `site/strike.js` cherche la surface touchée dans la géométrie réelle du décor et en donne la matière (pierre, plâtre, métal, bois, tissu, terre, verre…) ; la table `MATTER` de `combat-effects.js` choisit alors l’impact, la poussière, les éclats et le son. Les familles de particules sont dans `src/effects/` : `marks` (impacts, sang, suie), `clouds`, `streaks`, `debris`, `cartridges`, `beams`, `bile`. Toutes ont des réserves fixes.

`blood-effects.js` projette le sang d’une blessure, le fait retomber sur ce qui se trouve derrière, étale les flaques sous les corps et les traînées des rampants. Fumée, brume et gouttes n’ont pas de surface à éclairer : `effects/incident.js` calcule une fois par image la lumière qu’elles reçoivent de la lampe et des luminaires visibles.

Le sang et la bile reçus sur l’objectif sont dessinés par l’image finale, sur les deux rendus (`gpu/film.js` et `cinematicShader`). `splashLens(force, bile)` les déclenche ; `presentation.js` les fait couler et sécher.

Les bruits de combat (impacts par matière, ricochets, chute des étuis, explosions près et loin) sont synthétisés hors ligne : `node scripts/ambience/build.mjs <nom…>` écrit les fichiers et leur manifeste dans `public/audio/place/`. Un limiteur en sortie (`audio.js`) empêche une explosion de saturer.

## Ajouter une arme ou une interaction

Une arme se définit dans `content/weapons.js`. `look` choisit son modèle, `adsHeight` règle la position en visée du modèle de repli, `scopeFov` active la lunette et `splash` décrit les dégâts de zone. `boxBelow` est le seuil cumulatif du Reliquaire. Pour un nouveau modèle : écrire `scripts/armory/blender/weapon_<id>.py` sur le modèle d’une arme proche (pièces, prises et organes de visée nommés), l’ajouter à `WEAPON_IDS` et le construire, puis décrire son rig dans `armory/catalog.js` en partant d’une arme de la même famille et le régler dans le laboratoire. Tant que le modèle n’est pas chargé, ou s’il échoue, le constructeur procédural de `weapons.js` sert de repli. Vérifier tir, recharge, changement d’arme, Reliquaire et représentation chez un coéquipier, puis lancer `armory-check`.

Les machines partagées passent toutes par `InteractionSystem.applySharedInteraction` et `sharedInteractionCost`. Le solo et l’hôte appliquent ainsi les mêmes conditions de distance, état du joueur, prix et disponibilité. Les atouts et améliorations personnelles restent locaux. Pour un nouveau type partagé, compléter aussi les événements et la réplication du réseau, puis tester deux joueurs qui essaient d’acheter simultanément.

## Coopération et messages

Le relais gère les salons de quatre joueurs, la version de protocole, le rôle de l’émetteur, les limites de messages et la présence des clients. L’hôte simule ennemis, vagues, objets et interactions partagées. Chaque joueur contrôle son déplacement, sa santé et ses impacts. Cette autorité est adaptée à la coopération entre amis ; elle ne constitue pas un serveur de simulation anti-triche.

Le démarrage crée un numéro de partie `run`. Chaque client construit sa scène puis envoie `ready`. Le relais envoie `go` seulement après les réponses de tous les participants encore présents. Les messages de gameplay portent leur émetteur et ce numéro ; les messages d’une ancienne partie et les commandes réservées à l’hôte émises par un invité sont rejetés.

Un achat partagé suit `demande → validation par l’hôte → confirmation`. La demande possède un numéro unique, le prix provient des règles de l’hôte, et le débit chez l’invité arrive à confirmation. Une demande répétée ne répète pas l’achat. Les instantanés emploient des identifiants stables pour armes, ennemis et interactions. Les formats de tuples sont décrits par `network/snapshot.js` et validés dans `server/protocol.js`.

`network/rescue.js` fait progresser la réanimation sur l’hôte : intention maintenue, distance et ligne de vue, interruption sur dégâts, expiration à 45 secondes. Les invités reçoivent les jauges dans les instantanés et les confirmations réservées à l’hôte. Les drapeaux distinguent à terre, éliminé et en train de réanimer. Les positions des zombies utilisent deux instantanés horodatés avec 100 ms de retard de présentation ; leur phase de marche s’intègre dans le temps au lieu de multiplier la durée totale de partie par une vitesse variable.

Une pause voulue s’applique à l’équipe. Un invité dont la fenêtre passe à l’arrière-plan s’écarte seul (`run.aside`).

**Places.** Une place survit à la connexion : `net.js` garde un jeton et reprend la même place pendant dix minutes. Le relais numérote les événements durables (`seq`) et renvoie ceux qui manquent. Une page rechargée a perdu sa partie ; elle y entre à nouveau avec `enter`, reçoit le dernier instantané (`last`), et `network/kit.js` lui rend son équipement.

**Hôte.** Si l’hôte quitte la partie, ou reste injoignable quinze secondes, le relais en désigne un autre (`host`). `Session.takeOver()` transforme alors ce qui n’était que montré en simulation : ennemis, objets et mission gardent leur état, et les nouveaux identifiants repartent au-dessus des anciens. `stepDown()` fait l’inverse pour un ancien hôte qui revient.

**Mission.** Au Pavillon 13, l’hôte décide des circuits, du badge, de l’alarme et de la sortie. `mapState` transporte cet état dans les instantanés, avec une révision ; `applySnapshot()` le montre chez les invités. Les armoires restent propres à chaque joueur.

Les salons restent en mémoire du relais ; leur distribution sur plusieurs serveurs demanderait un travail distinct.

Toute évolution du format des messages doit adapter émetteur, validation et lecteur. Une rupture de compatibilité augmente `PROTOCOL_VERSION` et exige de publier client et relais ensemble. Les bornes du protocole, notamment santé et nombre d’entités, doivent être revues si de nouvelles règles dépassent les valeurs actuelles.

## Ressources et durée de vie

`FrameClock` plafonne les images à 30 ou 60 Hz indépendamment de l'écran. La simulation utilise le temps écoulé entre les images acceptées. En pause et en fin de partie, le rendu s'arrête après la dernière image ; `view.needsRender` et `requestFrame()` permettent un nouveau rendu lors d'un redimensionnement ou d'un changement de réglage. Le menu et la pause conservent seulement un rappel audio à 10 Hz. Un onglet masqué suspend rendu et simulation ; le retour affiche la pause avant reprise explicite.

La passe d'occlusion réutilise les matrices calculées par la passe du monde qui la précède. Conserver cet ordre de rendu. `thermal-check` compare les pixels avec la passe d'origine à l’Abbaye et vérifie pause, reprise, réglages, visibilité et destruction.

`RunLifecycle` possède la construction et le nettoyage des ressources de partie. Un seul chargement peut être actif ; chaque étape asynchrone vérifie que la demande est encore valide. Échec, annulation et retour au menu libèrent les ressources déjà créées. `Game.destroy()` arrête aussi la boucle et les contrôles de la vue.

`survivor.js` charge une seule fois le personnage GLB, puis clone son squelette et ses ressources possédées pour chaque coéquipier. Les textures restent partagées ; `releaseSurvivor` libère le modèle. `survivor-motion.js` l’anime : les jambes viennent de captures calées sur la vitesse réelle, le buste et l’arme suivent la visée reçue, puis chaque main rejoint sa poignée sur l’arme portée. Ses pas s’entendent là où il est. `network/teammate-light.js` lui donne sa lampe de casque et ses éclairs de tir, `network/teammate-name.js` place son nom sur l’image, corrigé de la distorsion de l’objectif (`lens.js`). Les coéquipiers portent les modèles de l’armurerie dès qu’ils sont chargés, le modèle procédural avant. Les attributions des fichiers sont conservées à côté des ressources dans `public/models/ASSETS.md` et `public/music/ASSETS.md`.

La bande-son utilise un unique élément audio branché au bus de musique Web Audio. `content/music.js` contient le catalogue. Le geste de lancement ou d’entrée dans le salon débloque l’audio avant les opérations asynchrones, notamment sur Safari. Les changements de morceau réutilisent ce même lecteur ; masquer la page suspend la lecture.

Les modèles possédés sont libérés via `resources.disposeModel` ; les instances GPU, squelettes, géométries, matériaux et textures propres au modèle sont concernés. Les textures marquées `sharedSurface` appartiennent au cache partagé et restent réutilisables entre parties. Un remplacement de modèle doit libérer l’ancien. Les particules, sang et zombies conservent leurs réserves existantes ; ne pas les reconstruire dans chaque image.

## Étendre au-delà de la survie

Pour un prochain mode, commencer par sa progression dans un module voisin de `SurvivalMode`, puis le sélectionner lors de l’assemblage de `Game`. Un nouveau mode doit définir ses règles de démarrage/fin, ses exigences de carte et les données à répliquer. Les armes, déplacements et présentation peuvent alors être réutilisés là où les règles restent communes.

Une future console multi-jeux mérite son propre point d’entrée quand un second jeu existe. Les systèmes de combat de VESPER n’ont pas besoin de devenir des abstractions universelles dès maintenant.
