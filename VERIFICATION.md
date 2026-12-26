# NÉCROSE — Vérification

Les rapports et captures mentionnés dans l’historique sont des fichiers de travail locaux, exclus de Git. Les scripts conservés dans `scripts/` permettent de générer de nouveaux rapports dans `artifacts/`.

## Version 7.0.1 — La main sur la pierre

Vérifié le 26 décembre 2026 sous Node.js 24, dans un conteneur Linux sans carte graphique.

- 356 tests unitaires et réseau réussis, imports, formatage et compilation de production.
- Sauts lancés trop tôt vers les obstacles des deux cartes. À l’Abbaye, 226 essais sur 3 226 laissaient le joueur bloqué devant l’obstacle ; il en reste 13. Au Pavillon 13, on passe de 118 à 42 sur 3 988. Les cas suivis un par un sont des murs.
- Main visible à l’écran pendant au moins cinq images : dans tous les franchissements mesurés, y compris collé à l’obstacle, où elle manquait auparavant une fois sur deux à l’Abbaye.
- Recherche de l’appui : 0,2 ms en médiane à l’Abbaye et 0,4 ms au Pavillon 13 sur cette machine, 1,1 ms au plus dans 95 % des cas. Sur 2 383 franchissements, elle donne le même point que la recherche exhaustive.
- Images regardées en WebGL, avec un rendu logiciel : les six armes tenues d’une main, stèles, bancs, gravats, chariot, matelas et chaises, et le format d’un téléphone.
- Le geste joué par les vraies règles sur un banc d’essai WebGPU, avec une stèle et un pistolet : la paume tombe sur la pierre et y reste, sans erreur de compilation ni de rendu.
- 26 audits du navigateur réussis sur la même compilation : les 23 cités pour la 7.0.0, dont les 80 vagues, plus `updates-check`, `smoke` et `input-check`. Même réglage que pour la 7.0.0 (`VESPER_GL=1 VESPER_BLIND=1`) : ils valident les règles, les commandes et les ressources, pas l’image.
- `release-check` et `thermal-check`, qui échouaient pour la 7.0.0, passent sur une machine environ deux fois plus rapide. Comme rien n’est dessiné, `thermal-check` saute sa comparaison d’images.

Non vérifié : une partie entière en WebGPU, la fluidité sur une vraie carte graphique, WebKit, un téléphone physique.

## Version 7.0.0 — La terre s’ouvre

Vérifié le 25 décembre 2026 sous Node.js 24, dans un conteneur Linux sans carte graphique, puis sur le site public avec le vrai relais.

- 344 tests unitaires et réseau réussis, imports, formatage et compilation de production. La CI de GitHub est passée sur `main`.
- `waves-check` : 80 vagues terminées à l’Abbaye, sans apparition invalide ni vague bloquée.
- `coop-check` (35 contrôles), `coop-ward-check` (18) et `foundation-check` (20) jouent des parties à plusieurs navigateurs : pause de chacun, reprise de la partie par un coéquipier, achats, relance.
- `ward-check` joue toute la mission du Pavillon 13. `tonic-check` (129), `supplies-check` (39), `armory-check` (51), `feel-check` (26), `touch-native-check` (38), `pacing-check` (22), `stability-check` (18), `graphics-lifecycle-check` (33), `blood-check` (39), `reliquary-check` (10), `assault-check` (11), `locomotion-check`, `crawler-check`, `zombie-check`, `remaster-check` et `menu-check` passent aussi.
- Ces suites ont tourné avec le repli WebGL et des appels de dessin neutralisés (`VESPER_GL=1 VESPER_BLIND=1`) : elles valident les règles, les commandes et les ressources, pas l’image.
- Images regardées en WebGL, avec un rendu logiciel. Les nouveaux matériaux WebGPU ont été compilés sans erreur dans un banc d’essai ; le sérum et la terre sur l’objectif y ont aussi été regardés.
- Après la mise en ligne, sur le site public : une partie à deux à l’Abbaye, une au Pavillon 13 et les commandes d’un téléphone émulé.

Deux suites échouent dans ce conteneur. `release-check` attend l’affichage de la partie en moins de 30 secondes : il en faut 52 ici avec un rendu logiciel, et 48 pour la 6.3.1. `thermal-check` demande 30 images par seconde, que cette machine ne tient pas ; la 6.3.1 n’a pas été mesurée.

Non vérifié pour cette version : une partie entière en WebGPU, la fluidité sur une vraie carte graphique, WebKit, un téléphone physique. Les nouveaux sons ont été contrôlés par leurs mesures, sans être écoutés.

## Version 6.3.0 — Personne ne reste derrière

Vérifié le 24 décembre 2026 sous Node.js 24, dans un conteneur Linux sans carte graphique.

- 267 tests unitaires et réseau réussis, imports, formatage et compilation de production, aussi depuis un clone neuf.
- `coop-ward-check` joue une partie entière au Pavillon 13 avec deux puis trois navigateurs : circuit actionné par l’invité, coupure, page rechargée, départ définitif de l’hôte, arrivée d’un ami en cours de partie, badge, alarme et sortie commune. La même partie passe avec le moteur WebGPU.
- `coop-check` et `foundation-check` couvrent l’Abbaye jusqu’à quatre joueurs, dont la reprise de la partie par un coéquipier.
- Trois départs difficiles joués dans de vraies pages : la connexion de l’hôte coupée pendant le chargement, un hôte trop lent remplacé puis de retour, un hôte qui recharge sa page. L’équipe finit réunie à chaque fois.
- Les 27 suites de `verify:full` ont été lancées, appels de dessin WebGL neutralisés pour tenir la cadence sans carte graphique : elles valident les règles, les commandes et les ressources, pas l’image. Seule la comparaison de pixels de `thermal-check` n’a pas pu être faite.
- Images regardées avec un vrai rendu logiciel : Pavillon 13 et Abbaye en WebGPU et en WebGL, salon aux formats iPhone 13, iPhone SE et Pixel 7 émulés.
- `relay-load-check` : 1 000 joueurs dans 250 salons sur une machine locale, aucun message perdu.

Poids sur un téléphone émulé (Pixel 7 en paysage, WebGL 2), 6.2.0 puis 6.3.0 : 27 puis 28 Mo téléchargés avant de jouer au Pavillon 13, 27 puis 33 Mo à l’Abbaye ; mémoire graphique estimée de 220 à 290 Mo et de 205 à 370 Mo.

Non vérifié pour cette version : WebKit, un téléphone physique, et la fluidité sur une vraie carte graphique.

Sur une machine sans carte graphique, `VESPER_GL=1` masque WebGPU et `VESPER_BLIND=1` saute le dessin pour les contrôles de règles.

## Version 6.2.0 — NÉCROSE

Pour rejouer les contrôles du menu et des deux modes, lancer `npm run verify -- menu-check updates-check ward-check coop-check smoke waves-check foundation-check`.

- 153 tests unitaires et réseau réussis, contrôle des imports, du formatage et compilation de production.
- 391 tailles de fenêtre testées sur trois écrans sous Chromium (1 173 combinaisons). Les contrôles couvrent l’accueil, les réglages de chaque mode, le retour par Échap, la conservation de chaque difficulté pendant la session, les anciens records et les six illustrations de l’Arsenal. Le journal des versions a été vérifié sous Chrome et WebKit tactile.
- Pavillon 13 testé avec WebGPU et en repli WebGL 2, de l’entrée à l’extraction puis au retour dans l’Abbaye.
- 42 contrôles d’intégration réussis. Sur les six parcours de l’Abbaye, les 60 vagues simulées se terminent sans apparition invalide. Les achats d’atouts et le Reliquaire restent disponibles.
- Relais local testé entre deux et quatre navigateurs, avec difficulté du salon, changement d’orientation, relance et déconnexion. Les changements de difficulté de l’hôte sont visibles chez les invités. Leur préférence solo est conservée à la sortie du salon.

Les contrôles tactiles utilisent des navigateurs émulés sur ordinateur.

## Version 5.4.0 — Ateliers et Rituels

Vérification locale du 3 novembre 2026 sous Node.js 25.5.0. Le générateur, le ravitailleur et la Transfiguration utilisent trois nouveaux modèles originaux, complets et mobiles, avec atlas d’usure et pièces mobiles. Les quatre atouts déclenchent une animation de 2,75 s : abaissement, prise de bouteille, ouverture de capsule, gorgées puis reprise de l’arme. Les mains articulées suivent des cibles réelles ; la capsule reste dans la main pendant son retrait et le goulot est creux. Les bruits suivent les gestes. L’effet est appliqué une fois à 1,52 s ; pause, interruption, remboursement avant consommation et achat pendant un changement d’arme sont couverts.

**149 tests unitaires/réseau**, formatage et architecture valides (111 modules), build de production réussi. **117 contrôles des objets et machines** : sept modèles sur les quatre cartes en Chrome ordinateur/mobile, et sur l’Abbaye/LACUNA en WebKit mobile ; courant coupé/rétabli, levier, ventilation, tiroirs, prix, ravitaillement et amélioration réels. Les quatre bonus conservent leurs effets ; 24 exemplaires simultanés et des créations/expirations répétées restent stables.

**181 contrôles des toniques** en Chrome ordinateur, Chrome mobile émulé et WebKit mobile émulé : quatre étiquettes, prises des deux mains, capsule, contact du goulot avec la bouche à la consommation, reprise des six armes, commandes bloquées pendant le rituel, déplacement toujours possible, pause et remboursement avant gorgée. L’achat pendant une sélection d’arme rend bien l’arme sélectionnée. En coopération, l’invité achète, tient et consomme son tonique une seule fois, puis reprend son arme. Les essais de combat, commandes à la molette, tactile, coopération, fondation, durée de vie graphique, cadence/mise au repos, journal de versions et sensations passent également. L’ancien montage du test d’attaque coop dépendait du ciblage et de l’action accumulés pendant les essais précédents : il attend maintenant le retour réel de l’invité, puis prépare une attaque en face de cette cible et attend les dégâts reçus.

Les nouveaux fichiers ajoutent environ **2,8 Mo sur ordinateur** et **2,2 Mo sur mobile**, atlas compris, hors normale de métal et polices déjà présentes. Les modèles et quatre variantes de bouteille sont préparés derrière le chargement ; la capsule et le liquide sont animés sans reconstruction par image. Le protocole reste en version 4. Les essais mobiles sont émulés, sans téléphone physique ni mesure de température/consommation.

Rapports : `artifacts/upgrade-1793666031878.json` confirme combat, commandes, toniques, objets et tactile ; sa suite coop a révélé la dépendance du montage d’attaque décrite ci-dessus. Après correction du montage et du retrait de capsule : `artifacts/upgrade-1793666393165.json` (huit suites réussies), `artifacts/tonics-1793666211709/report.json` (181 contrôles), `artifacts/supplies-1793665888358/report.json` (117 contrôles). Le goulot creux final est confirmé par le test géométrique de rayon dans le GLB et par `artifacts/upgrade-1793666521649.json` / `artifacts/tonics-1793666502989/report.json` (149 tests puis 181 contrôles réussis, aucun message d’erreur navigateur, shader ou ressource). Le laboratoire passe ses onze sélections, courant et éclairage de nuit sans erreur : `artifacts/service-lab/report.json` ; les trois nouvelles vues d’atelier sont dans le même dossier.

Contrôle avant publication sous **Node.js 24.22.2**, conforme à la version majeure de production : 149 tests unitaires/réseau, formatage, architecture, build, menu et livraison réussis ; **260 manches terminées sur les quatre cartes**, sans apparition invalide ni manche bloquée. Rapport : `artifacts/upgrade-1793667832381.json`, détail des manches : `artifacts/waves-regression-1793667832216.json`. La revue confirme que le protocole 4, le format des sauvegardes, les dépendances et la configuration de déploiement restent compatibles.

Pour reproduire : `npm run verify -- smoke input-check tonic-check supplies-check touch-native-check coop-check foundation-check graphics-lifecycle-check thermal-check updates-check feel-check`. Le laboratoire de développement permet de regarder les onze bonus et machines dans `/scripts/supplies/lab.html`.

## Version 5.3.0 — Reliques et Toniques

Vérification locale du 3 novembre 2026. Les quatre bonus utilisent des modèles originaux : trousse médicale, caisse à cartouches, médaillons ×2 et crâne dans son reliquaire. Les quatre distributeurs d’atouts ont des carrosseries, vitrines, emblèmes et plaques de prix distincts. L’Œil du Veilleur possède une lentille convexe réfléchissante. Leurs témoins suivent le courant et leurs petites sources lumineuses respectent le budget du monde. Les modèles complets et mobiles, les atlas d’usure et les sources Blender sont inclus dans le dépôt ; les textures et programmes des bonus sont préparés derrière le chargement.

**143 tests unitaires/réseau réussis**, formatage et architecture valides (108 modules), build de production réussi. Les nouveaux tests inspectent réellement les GLB complets et mobiles : finitions sémantiques, conservation des deux jeux d’UV, données finies, dimensions compatibles avec les collisions et budgets. La vérification comprend **77 contrôles des objets**, **41 de combat**, **15 de commandes**, **78 tactiles**, **29 de durée de vie graphique**, **22 de cadence/mise au repos** et **34 de version**, **34 de fondation**, ainsi que les sensations et la coopération. Chrome ordinateur et mobile émulé couvrent les quatre cartes ; WebKit mobile émulé couvre les nouveaux objets sur l’Abbaye et LACUNA. Les invités voient les quatre modèles et peuvent ramasser un bonus de l’hôte avec son effet réel, une seule fois.

Essai de 24 bonus simultanés, suivi de 160 créations/expirations : les compteurs GPU reviennent exactement à leur niveau de départ. Les quatre effets, le retrait à expiration et la protection des géométries partagées passent sur chaque carte/profil testé. Les cycles répétés de hordes et les changements de qualité passent également sans croissance des textures. Il s’agit de compteurs locaux ; aucun essai sur téléphone physique ni mesure de température ou de consommation n’a été fait.

Coût du premier chargement des nouveaux modèles et atlas : environ **3,8 Mo sur ordinateur** et **2,7 Mo sur mobile**, hors polices et normale de métal déjà présentes dans le jeu. Les versions mobiles réduisent la géométrie et la résolution des cartes d’usure ; les fichiers sont ensuite servis depuis le cache normal du navigateur.

Rapports : `artifacts/upgrade-1793660428987.json` (neuf suites), puis `artifacts/upgrade-1793660771574.json` (confirmation des objets, combat, ressources graphiques et cadence après retouche de la lentille) ; détail des objets dans `artifacts/supplies-1793661475455/report.json`. La finition du crâne est confirmée par `artifacts/upgrade-1793661235880.json` (objets et durée de vie graphique), puis `artifacts/upgrade-1793661507401.json` (apparence finale), et les relances/chargements annulés par `artifacts/upgrade-1793661312813.json`. Le laboratoire `scripts/supplies/lab.html` a aussi été contrôlé sous Chrome : huit sélections, rotation, zoom, éclairage atelier/nuit et courant, sans erreur navigateur ni ressource manquante (`artifacts/supply-lab/report.json`). Les vues antérieures à la refonte sont conservées dans `artifacts/supplies-before/`.

Pour reproduire : `npm run verify -- supplies-check smoke input-check feel-check coop-check touch-native-check graphics-lifecycle-check thermal-check updates-check`. Pour examiner les modèles, lancer `npm run dev` puis ouvrir `/scripts/supplies/lab.html`. Aucun déploiement effectué.

## Version 5.2.1 — changement d’arme à la molette

Signalement sur Mac avec une souris Logitech : changement occasionnel d’arme en marchant avec deux armes. L’ancien gestionnaire basculait le slot à chaque événement `wheel`, sans vérifier axe, amplitude ou capture de la souris. Reproduction sur Chrome installé sur ce Mac, avec des événements natifs envoyés par Playwright : une impulsion verticale de 1 pixel changeait d’arme, un défilement horizontal aussi, et une séquence verticale suivie de sa traînée de six événements provoquait six changements. La marche seule n’a produit aucun changement. Ces essais identifient un défaut reproductible du jeu ; ils ne mesurent pas les événements émis par la souris physique de l’utilisateur.

Le correctif accumule les mouvements verticaux cohérents jusqu’à 12 pixels CSS, normalise les modes lignes/pages et écarte les gestes horizontaux ou de zoom. Un geste sélectionne une seule arme ; 180 ms sans défilement vertical séparent deux gestes. Les changements de focus et de capture effacent l’accumulation. Les commandes sont vérifiées en marchant et en courant, avec les deux sens de défilement et les touches 1/2.

Les cinq tests unitaires de régression échouent sur l’ancien code et passent sur le correctif ; l’audit navigateur passe de sept échecs à **15 contrôles réussis**. **140 tests unitaires/réseau réussis**, formatage et architecture valides, build de production réussi, **41 contrôles de combat**, **78 tactiles Chrome/WebKit** et **34 de mise à jour/version** réussis. Rapports avant/après : `artifacts/input-1793656199177/report.json` et `artifacts/input-1793656327979/report.json` ; passe complète : `artifacts/upgrade-1793656433721.json`. Pour reproduire : `npm run verify -- input-check smoke touch-native-check updates-check`. Correctif local, sans essai avec la souris Logitech physique ni déploiement.

## Version 5.2.0 — La Horde vivante

Vérification locale du 2 novembre 2026, sous Node.js 25.5.0. Le directeur compose les renforts en fronts, pinces et harcèlement, avec des arrivées groupées et de courtes respirations. Les quotas de vague et les statistiques des ennemis sont conservés. Les intentions ajoutent interceptions bornées, détours latéraux, appuis temporaires, cibles stables et budgets de bonds/crachats. L’hôte prend les décisions ; les invités présentent leurs avertissements avec le champ facultatif `ai` du protocole 4. Les portes, le carillon, les rampants et les deux derniers zombies gardent leurs règles propres.

**135 tests unitaires/réseau réussis**, formatage et architecture valides (107 modules), build de production réussi. La vérification courante a été couverte par passes successives : menu, nouveautés, combat, rythme, assauts, armurerie, tactile, coopération, relances, stabilité, rampants, mise au repos et longues manches. Les contrôles comprennent **41 pour les assauts**, **78 tactiles Chrome/WebKit**, **34 de fondation**, **18 de stabilité**, **22 de cadence/mise au repos** et **51 pour LACUNA**, dont le carillon et les purges en solo ainsi que les mécanismes partagés en coopération. Les essais à quatre navigateurs couvrent la chute de l’hôte, le dernier survivant et les déconnexions. La coopération vérifie les intentions effectivement reçues par l’invité et l’absence de directeur local chez celui-ci.

La confirmation finale reconstruit le jeu et repasse assauts, combat, coopération et **260 manches terminées sur les quatre cartes**, avec les cinq types ordinaires et l’Archonte, sans apparition invalide ni manche bloquée. Rapport global : `artifacts/upgrade-1793652838917.json` ; détail des manches : `artifacts/waves-regression-1793652838668.json`.

Deux cas limites ont été reproduits puis corrigés : la poussée cumulée d’un amas de corps est bornée, et une équipe dispersée qui couvre toutes les entrées à plus de 10 m dispose d’un repli à plus de 7 m de chaque survivant, avec 2,8 secondes avant toute attaque du nouvel arrivant. Les détours cessent sur blocage ou changement de topologie. Même les deux derniers ennemis espacent leurs nouvelles actions spéciales.

Comparaison au commit `d6af769` (5.1.3), sur ce Mac avec Chrome : même population de 28 ennemis, même trajet à pied et 45 secondes simulées par carte. Les trois intentions apparaissent sur les quatre cartes ; le maximum de préparations simultanées de bonds/crachats passe de 3 à 1 sur l’Abbaye, Boréal et Néréide (LACUNA reste à 1). Le temps CPU médian d’`updateEnemies` est de 0,4 à 0,7 ms, contre 0,4 à 0,6 ms avant ; le 95e percentile est de 0,6 à 1,0 ms, contre 0,6 à 0,8 ms. Ce sont des mesures locales courtes de l’IA, pas une mesure de cadence globale ou de consommation. Chrome mobile émulé couvre les quatre cartes ; WebKit mobile émulé couvre l’Abbaye et LACUNA. Aucun essai sur téléphone physique ni déploiement effectué.

Rapports : `artifacts/assaults-1793652619569/report.json`, `artifacts/upgrade-1793652580883.json`, `artifacts/foundation.json`, `artifacts/stability-1793652355479/report.json`, `artifacts/thermal-check-1793652404863/report.json` et `artifacts/lacuna-1793652537400/report.json`. Les contrôles tactiles et d’armurerie sont dans `artifacts/touch-native-1793651780045/` et `artifacts/armory-1793651733418/`.

Pour reproduire avec les serveurs isolés : `npm run verify -- assault-check smoke pacing-check touch-native-check coop-check foundation-check stability-check crawler-check thermal-check waves-check lacuna-check`. Pour la comparaison, construire aussi un checkout de la version de référence et le désigner par `VESPER_BASELINE_DIR` lors d’`assault-check`.

## Version 5.1.3 — rythme des manches et messages

Vérification locale du 2 novembre 2026. Les deux derniers ennemis debout courent une fois toutes les apparitions terminées, dès la première vague ; les boss et rampants gardent leur déplacement propre. Le passage marche/course est animé chez l’hôte et les invités, sans modification du protocole 4. Les annonces et notifications partagent une petite carte en haut à droite, affichée 2,1 secondes par défaut et 2,6 secondes au maximum. Les invites d’interaction et le guidage de LACUNA occupent la même colonne ; le bouton tactile conserve une cible de 44 px.

Un essai sur Néréide a révélé une brute immobilisée juste avant un angle d’obstacle : le déplacement non normalisé à moins de 1 mm réduisait la distance sans jamais atteindre le point de passage. La normalisation est corrigée et un test reproduit cette géométrie, vérifie le passage exact et la poursuite sans traverser les obstacles.

Résultats : formatage et architecture valides, **117 tests unitaires/réseau réussis**, build de production réussi ; **20 contrôles de rythme et notifications**, **41 de combat**, **78 tactiles Chrome/WebKit**, coopération (y compris la course des deux derniers zombies chez les deux joueurs), et **260 manches terminées sur les quatre cartes**, sans apparition invalide ni manche bloquée. Les **23 contrôles des aides de LACUNA** passent aussi, sur Chrome et WebKit iPhone : fermeture, pause, paramètres, réinitialisation et persistance.

Rapports et captures : `artifacts/pacing-1793645072348/report.json`, `artifacts/verification-1793644747058/`, `artifacts/touch-native-1793644779134/`, `artifacts/waves-regression-1793645203503.json` et `artifacts/lacuna-hints-1793645204027/report.json`. Pour reproduire : `npm run verify -- pacing-check smoke touch-native-check coop-check waves-check`, puis `node scripts/lacuna-hints-check.mjs`. Mobile émulé ; aucun essai sur téléphone physique ni déploiement effectué.

## Version 5.0.0 — l’armurerie

Mise à jour du 26 septembre 2026, avant publication : prises des mains refaites (poignet limité à 15° au repos, 40° pendant une action ; prises conçues depuis la direction de l’avant-bras puis refermées au contact), carte d’usure du Spectre 9 recuite (elle était vide et l’arme s’affichait noire), Espace pour courir et Maj pour sauter, boutons viser et sauter réduits sur mobile, journal des versions et annonce des nouveautés. `armory-check` vérifie désormais que chaque main atteint sa prise, poignet droit et doigts refermés vers la paume ; `updates-check` couvre le journal, la carte « Nouveau » et l’annonce d’une version à venir. **Les 20 suites de `verify:full` passent** sur le build final, 105 tests unitaires compris. Rapport : `artifacts/upgrade-1790379142837.json`.

Ajouts : six armes modélisées par script dans Blender (pièces mobiles, organes de visée, carte d’usure cuite), bras Rocketbox posés par cinématique inverse (torsion de l’avant-bras, doigts fléchis sur la prise), actions à images clés (rechargements visibles avec chute du chargeur, arrêtoir de culasse, levier d’armement, claque HK, cartouches du fusil à pompe une par une, pompe et verrou après chaque tir), sortie à la première prise, changement d’arme, course, inspection (T), couteau porté par la main. Réticules projetés à l’infini, lunette du Longinus dans la passe finale (distorsion, franges, ombre de l’œil, souffle retenu). Recul réel avec récupération et dispersion à la hanche, pénétration (le Marauder traverse un corps, le Longinus jusqu’à trois), dégâts dégressifs avec la distance, marqueurs de coups. Flammes de bouche, étuis par la vraie fenêtre d’éjection, fumée ; banque de 81 sons CC0, basse synthétique et réverbération propre à chaque carte ; tirs des coéquipiers spatialisés. Coéquipiers et Reliquaire utilisent les vrais modèles ; camouflages animés de la Transfiguration. **Le protocole reste en version 4** : aucune donnée réseau ajoutée.

Vérification locale sous Node.js 25.5.0 : formatage et architecture valides (89 modules), **103 tests unitaires/réseau réussis**, dont 8 nouveaux pour l’armurerie (catalogue des six armes : poses, prises, pistes ordonnées et finies, pièces et points d’attache présents dans les modèles construits, chaque bruit d’action relié à un enregistrement, échantillonnage des pistes, ressorts stables à 30 et 144 images/s). Nouvelle suite `armory-check` (45 contrôles, ajoutée à `verify`) : dans une vraie partie, chaque arme charge son modèle et les bras, touche et marque, traverse le nombre de corps prévu, fait monter le recul, vise, recharge par sa propre animation et se recharge ; changement d’arme et camouflage de la Transfiguration contrôlés, sans erreur. La même suite passe en profil mobile tactile (844 × 390) sur le build de production. **Les 20 suites de `verify:full` passent d’un seul tenant sur le build final**, sans erreur JavaScript, shader ni ressource manquante : 391 combinaisons de dimensions du menu, 22 contrôles de mise à jour (dont l’affichage de la version 5.0.0), 41 de combat, 45 de l’armurerie, 35 de sensations, 78 tactiles Chrome/WebKit, 21 de livraison (dont la lunette dessinée par la passe finale), les 190 vagues simulées, 267 parcours Chrome/WebKit, 16 de coopération, 34 de fondation, 18 de stabilité réseau, 29 de durée de vie graphique, 22 de cadence et mise au repos, les audits zombies, locomotion, Néréide (41), rendu, sang (60) et rampants. Rapport : `artifacts/upgrade-1790295186710.json`.

Passe dans le vrai Chrome de l’utilisateur (build de production puis serveur de développement) : menu avec la version 5.0.0, lancement de partie, tir, rechargement (chargeur visible qui tombe), inspection (T), visée du Vigile, couteau, fin de partie et relance, lunette du Longinus avec l’indication de souffle et le souffle retenu, visée du Marauder, du Spectre et de l’Éclipse. Aucune erreur JavaScript en jeu (deux exceptions venaient d’événements clavier synthétiques envoyés sur `window` par l’outil de test, impossibles avec un vrai clavier). Cette passe a révélé la visée du Requiem-12 (la crosse, presque dans l’axe du canon, occupait le bas de l’écran) : crosse remodelée avec une vraie chute et œil rapproché de l’œilleton, puis vérifiée en partie. La passe s’est arrêtée quand la fenêtre de Chrome est passée derrière une autre (Chrome suspend alors le rendu).

Performance, Chrome sur ce Mac, vue à la première personne seule : le modèle de vue (ressorts, actions, cinématique inverse des deux bras) coûte 0,16 à 0,22 ms par image, la passe de la vue 17 à 20 appels de rendu et 34 000 à 55 000 triangles selon l’arme ; les images restent à 16,7 ms (vsync) sur ordinateur et en mobile émulé. Pendant un combat réel, l’armurerie représente 2,5 % des allocations mémoire du jeu ; la cinématique inverse n’alloue plus rien par image (résultat identique à 4·10⁻¹⁶ près à l’ancienne version). Triangles par arme : Vigile 30 556, Spectre 28 704, Marauder 28 078, Requiem 32 531, Longinus 37 482, Éclipse 22 776 ; bras 10 680. Premier chargement de toute l’armurerie : environ 6,7 Mo sur ordinateur (cartes d’usure 1024 px) et 5,0 Mo sur téléphone (512 px), sons compris.

Corrections apportées pendant la vérification : pose de course (armes presque hors champ) remplacée par un port en travers et un pistolet relevé ; manœuvre du verrou du Longinus (l’avant-bras passait devant l’œil) avec épaule ramenée à sa place et arme écartée ; rechargements du Spectre, du Marauder et du Longinus qui se faisaient hors champ, désormais basculés pour montrer le puits de chargeur ; coup de couteau recentré sur le réticule ; arme du Reliquaire trop petite ; souffle retenu allongé à environ quatre secondes et signalé sous la lunette (« MAJ · RETENIR SON SOUFFLE ») ; lunette moins instable au tactile, faute de touche de souffle ; recul borné sous la verticale ; pas de bruit d’étui quand on arme un fusil à pompe vide ; bouclier thermique du Requiem et tourelles de la lunette allégés (4 à 10 % de triangles en moins). Les tests `feel-check`, `release-check` et `graphics-lifecycle-check` visaient l’ancien couteau, l’ancien calque HTML de la lunette et un nombre exact de textures : ils vérifient maintenant le couteau des bras, la lunette de la passe finale et, à part, la résolution des textures de détail des armes ; le calque HTML inutilisé est supprimé.

Observations hors armurerie, non modifiées : sur l’Abbaye, les bannières recalculent leurs normales à chaque image (environ 4 Mo/s de mémoire temporaire) et quelques matières du décor partagées entre maillages instanciés et simples relancent la sélection de programme six fois par image. Deux pistes pour une prochaine passe de performance.

Limites : essais mobiles sur appareils émulés (Chrome et WebKit), pas de téléphone physique ; les mesures courtes ne mesurent ni température ni consommation. Les armes sont des créations originales inspirées de familles réelles, sans marquage de fabricant.

## Version 4.1.0 — corps à corps et démembrement

Ajouts : encerclement à bout de bras et horde solide (on ne la traverse plus, les bustes restent hors de la caméra) ; bras arrachés au coude ou à l'épaule, mâchoire emportée, bas des jambes arraché, avec membres projetés (gibs) et moignons ; sang projeté sur l'écran lors des mises à mort proches ; blessures propres à chaque zombie ; recul des survivants d'une explosion ; bond des coureurs dès la vague 4 ; enjambement des bancs et caisses (≤ 1,3 m) près de la proie ; traînées lumineuses des yeux rapides (ordinateur) ; bras rejeté en arrière à l'impact. Les invités reçoivent bras, mâchoire et bonds par des champs facultatifs (`x`, `lp`) ; le protocole reste en version 4. L'enjambement se déduit des positions et n'ajoute aucune donnée.

Vérification locale sous Node.js 25.5.0 : **95 tests unitaires/réseau réussis** (dont bond d'un coureur de 3 m à 1,1 m avec un seul coup, franchissement d'un banc de 1,1 m puis attaque, bras, mâchoire, masques réseau, traînées des yeux), formatage et architecture valides. **Les 19 suites de `verify:full` passent** sur le build final, y compris les 190 vagues simulées avec l'enjambement, la coopération (rampants répliqués chez l'invité) et l'audit de démembrement (grenade → rampants et gibs, avant-bras arraché par deux vraies balles puis intouchable, sang à l'écran sur un tir à la tête proche), sur ordinateur et mobile émulé. Rapport : `artifacts/upgrade-1790249164466.json`.

Pendant l'encerclement par six zombies, le buste le plus proche reste à 0,91 m de la caméra et les corps à 1,04 m du joueur.

Chargement d'une première partie sur mobile émulé (844 × 390, cache désactivé) : 12,5 s en 4G simulée (12 Mb/s, 70 ms), 32,7 s en 3G+ simulée (4 Mb/s, 150 ms), environ 22 Mo pour tout le jeu dont environ 9 Mo pour la horde ; le menu s'affiche en 0,9 s et 2,4 s. Les parties suivantes utilisent le cache du navigateur.

La mesure de cadence de cette version n'est pas comparable : le Mac était sur batterie en mode économie d'énergie, qui plafonne Chrome à 30 images/s même sur une page vide. Elle reste à refaire sur secteur. Aucune vérification sur téléphone physique n'a été faite ; un test sur iPhone via le réseau local est proposé à l'utilisateur.

## Version 4.0.0 — la horde

Les zombies procéduraux et la tentative de modèles générés (3.3–3.5, non publiée) sont remplacés par 18 corps Microsoft Rocketbox repeints en cadavres, une bibliothèque de 46 clips issus de la capture de mouvement CMU et des bibliothèques Quaternius, et une banque de sons tirée de 81 enregistrements CC0. Le corps, la démarche et les gestes de chaque zombie dépendent de son identifiant réseau : hôte et invités voient le même zombie. Nouveautés de jeu : volumes touchables des jambes, rampants (grenade proche ou dégâts cumulés aux jambes), trébuchement sur balle lourde à la jambe, terre projetée à la sortie du sol, flaques sous les cadavres, moignons de cou et de jambes. **Le protocole reste en version 4** : les nouveaux champs (`c` des instantanés, `src` des dégâts) sont facultatifs et ignorés par les anciens clients.

Vérification locale sous Node.js 25.5.0 : formatage valide, 75 modules sans import inutilisé ni cycle, **90 tests unitaires/réseau réussis**, build de production réussi. Les tests de la horde contrôlent les 36 packs réels (squelette de 23 os, niveaux de détail, budgets de triangles, matières, repères du visage), chaque clip de chaque réserve et ses métadonnées, la vitesse de marche adaptée à la navigation pour chaque type et chaque vague, la banque de sons et ses licences, l'injection dans le shader standard de Three.js, les règles des rampants et la validation du champ `c`.

`npm run verify` passe sur ce build : 391 combinaisons de dimensions du menu, 22 contrôles de mise à jour (y compris l'affichage de la version 4.0.0), 41 de combat, 78 tactiles Chrome/WebKit, 16 de coopération (dont les rampants créés par l'hôte qui rampent chez l'invité et l'attaque d'un zombie de l'hôte qui blesse l'invité), 34 de fondation, 18 de stabilité réseau, 8 de rampants, 22 de cadence et mise au repos, et les 190 vagues simulées sur les trois cartes avec les cinq types et l'Archonte. Sous paquets retardés, la vitesse articulaire maximale des zombies répliqués est de 6,3 rad/s (limite 12) et les chevilles plantées restent à 0,1 mm de leur ancrage. Rapports : `artifacts/stability-1790203265359/report.json`, `artifacts/waves-regression-1790203410043.json`.

Les 19 suites de `verify:full` passent ensuite d'un seul tenant sur le build final, sans erreur JavaScript, shader ni ressource manquante : elles ajoutent notamment 35 contrôles de sensations, 21 de livraison et 267 parcours Chrome/WebKit. Rapport : `artifacts/upgrade-1790204488057.json`.

Audits de la horde (build de production, Chrome desktop et mobile émulé, WebKit mobile pour le sang) :

- **Zombies** : 22 contrôles ; les cinq types en studio, gueule ouverte et en combat sur l'Abbaye et Boréal, qualités haute et basse ; tirs à la tête visés au centre du crâne réussis sur tous les types. Pleine géométrie de 6 400 à 8 300 triangles par zombie (contre 32 000 à 42 000 pour l'ancien modèle procédural). Rapport : `artifacts/zombies-1790202907744/`.
- **Locomotion** : six types, deux profils ; semelles réellement déformées entre −0,6 et +0,6 cm du sol, pied verrouillé à moins de 1 mm de son ancrage, 12 tirs à la tête sur 12. Rapport : `artifacts/locomotion-1790202329526/`.
- **Sang** : 60 contrôles (impacts, projections au sol et au mur, tête détruite sans toucher le voisin, moignon du cou, absence de double récompense). Rapport : `artifacts/blood-1790202696405/`.
- **Rampants** : 8 contrôles ; grenade → quatre rampants, chute terminée, reptation à 0,44 m/s vers le joueur, attaques au sol, morts à plat, estropiés par tirs dans les jambes. Rapport : `artifacts/crawlers-1790202836531/`. La coopération vérifie que les rampants créés par l'hôte rampent chez l'invité.
- **Rendu et mémoire** : 28 contrôles de rendu, 41 sur Néréide, 29 de durée de vie des ressources, 2 de rendu visuel, sans erreur JavaScript, shader ou ressource manquante.

Comparaison avec la 3.2.0 sur ce Mac (Chrome, 1440 × 900, DPR 1,5, qualité haute, 28 ennemis, quatre secondes par scène, `npm run profile:thermal`) :

| Carte   | Images/s 3.2.0 → 4.0.0 | Simulation ennemis, ms/image | Rendu du monde côté CPU, ms/image | Appels de rendu | Triangles       | Processus GPU   |
| ------- | ---------------------- | ---------------------------- | --------------------------------- | --------------- | --------------- | --------------- |
| Abbaye  | 60,18 → 60,25          | 0,66 → 1,38                  | 3,12 → 2,41                       | 590 → 353       | 1,55 M → 0,49 M | 36,8 % → 30,8 % |
| Boréal  | 59,73 → 59,99          | 0,49 → 1,16                  | 3,24 → 2,36                       | 606 → 370       | 1,47 M → 0,40 M | 35,8 % → 30,1 % |
| Néréide | 59,99 → 59,97          | 0,56 → 1,07                  | 3,42 → 2,18                       | 659 → 421       | 1,60 M → 0,54 M | 36,3 % → 29,4 % |

Les mélangeurs d'animation et la cinématique inverse ajoutent 0,5 à 0,7 ms de calcul ; le rendu en économise autant, avec trois fois moins de triangles et 40 % d'appels de rendu en moins. Un corps complet compte 6 400 à 8 300 triangles, contre 32 000 à 42 000 pour l'ancien modèle procédural. Les textures des 18 corps sont envoyées au GPU pendant le chargement (180 textures en partie contre 116). Rapport : `artifacts/thermal-horde-4/report.json`.

Comparaison A/B sur le même build, 24 zombies à l'écran, horde contre repli procédural (packs bloqués) : sur mobile émulé (844 × 390, DPR 3, processeur ralenti ×4), 60,0 contre 57,5 images/s, 3,6 contre 2,2 ms de simulation et 9,0 contre 11,0 ms de rendu CPU ; sur ordinateur, 57,9 contre 45,8 images/s. Sur mobile, chaque type charge ses packs allégés (6,8 Mo pour les 18 corps) et 90 des 186 sons (1,4 Mo à télécharger, 28 Mo décodés au lieu de 51 Mo) ; sur ordinateur, les packs pèsent 16 Mo et la banque complète 2,6 Mo. Ces fichiers passent par le cache HTTP normal après la première partie.

Corrections apportées pendant la vérification : la texture de surface stockait la lueur des yeux dans un alpha presque transparent, que l'encodeur WebP effaçait avec la rugosité et le sang (aspect plastique, reflets parasites) ; l'alpha est maintenant opaque hors des yeux. Le relais réécrit `from` sur chaque message : l'identifiant du zombie attaquant voyage dans `src`. Les pieds en course ne s'enfoncent plus lors des fondus entre démarches (pivot du talon, compensation du bassin, flexion des orteils).

Limites : essais tactiles et WebKit sur appareils émulés, sans téléphone physique ; les mesures courtes ne mesurent ni température ni consommation. Les corps restent des avatars Rocketbox modifiés (visages humains repeints, pas de sculpture de chair arrachée) ; les rampants utilisent une capture de reptation à quatre pattes accélérée, pas une capture dédiée. Aucun déploiement n'est effectué par ces vérifications.

## Version 3.2.0 — démarches et articulation des zombies

Le squelette passe de 18 à 42 os, avec clavicules, orteils et deux articulations par doigt. Six profils de démarche originaux coordonnent bassin, colonne, épaules, bras et mains. Les pieds gardent un appui dans le monde grâce à une cinématique inverse analytique ; cadence et longueur de pas suivent le déplacement après collisions et la taille du personnage. Les arrêts terminent le pas engagé. Les volumes de tir suivent les os et les chutes partent de la dernière pose vivante. Aucun asset payant ni nouvelle dépendance.

Les marqueurs d'attaque pilotent à la fois le geste, le contact unique et le départ des projectiles. La réplication présente positions, gestes, morts et acide sur la même horloge ; les dégâts reçus attendent cette présentation avec une limite de rattrapage en cas de perte d'instantanés. Les grenades conservent leur fonctionnement antérieur. **Client 3.2.0 et relais doivent être publiés ensemble, avec le protocole 4.**

Vérification locale sous Node.js 25.5.0 : formatage valide, 67 modules sans import inutilisé ni cycle, **77 tests unitaires/réseau réussis**, build de production réussi. Les 77 tests et le build passent également sous **Node.js 24.20.0**, version majeure utilisée en production. Les nouveaux tests vérifient les vrais os et sommets déformés : appuis dès le premier pas, sortie du sol, arrêts/reprises, virages, vitesses élevées, variations individuelles, 30/60 Hz, sessions longues, changement de détail, attaques esquivées, tirs à la tête et corps au contact du sol.

Les parcours de jeu passent : 41 contrôles de combat, 35 de sensations, 78 tactiles Chrome/WebKit, 21 de livraison, 22 de mise à jour et 391 combinaisons de dimensions du menu. Les 190 vagues des 19 scénarios se terminent sur les trois cartes sans apparition invalide ni blocage. La coopération à quatre, les achats concurrents, les relances et la déconnexion de l'hôte passent.

La stabilité réseau passe 18 contrôles avec un invité Chrome puis 18 avec WebKit. Les paquets arrivent avec 40 à 130 ms de retard, l'invité est limité à 30 Hz et la simulation dépasse dix minutes. La continuité articulaire se mesure par seconde de simulation, et non par image affichée ; la transition initiale depuis la pose de construction est sous le sol. Maximum observé : 6,80 rad/s dans Chrome, 8,25 rad/s dans WebKit, pour une limite de 12 rad/s. L'erreur des chevilles plantées reste à la précision numérique. Rapports : `artifacts/stability-1790025559871/report.json` et `artifacts/stability-1790025578198/report.json`.

Les contrôles graphiques passent : 29 vérifications de durée de vie des ressources, 22 de cadence et mise au repos, 41 sur Néréide. Trois cycles de hordes par profil ne laissent pas de textures supplémentaires. Les optimisations de matrices conservent exactement les pixels du rendu sur les trois cartes. La locomotion couvre les six types en pleine géométrie et en géométrie mobile : 42 os finis par modèle, semelles déformées mesurées sur 21 points, 12 tirs à la tête réussis sur 12. Les six cas passent également dans WebKit mobile. Rapports et galeries : `artifacts/locomotion-1790025722826/` et `artifacts/locomotion-1790026330770/`.

Les 18 suites de `verify:full` ont été exécutées successivement, avec reprise des suites après les corrections de leurs mesures décrites ci-dessous. Les derniers rapports valident 28 contrôles de rendu, 60 de sang/impacts/cadavres et 267 de parcours Chrome/WebKit, sans erreur JavaScript, shader, texture ni ressource manquante. Rapports : `artifacts/remaster-1790025835651/report.json`, `artifacts/blood-1790025999678/report.json`, `artifacts/online-1790026056919/report.json` et `artifacts/upgrade-1790026193666.json`. Le refus de capture souris du WebKit automatisé sur ordinateur reste hors validation ; Chrome couvre la souris et WebKit couvre les équivalents tactiles.

Comparaison isolée avant/après sur ce Mac, Chrome, 1440 × 900, DPR 1,5, qualité haute fixe, 28 ennemis et quatre secondes mesurées par scène :

| Carte   | Images/s avant → après | Calcul de simulation, ms/image avant → après | Rendu côté CPU, ms/image avant → après |
| ------- | ---------------------- | -------------------------------------------- | -------------------------------------- |
| Abbaye  | 60,24 → 60,18          | 0,54 → 0,91                                  | 4,85 → 5,11                            |
| Boréal  | 59,74 → 59,73          | 0,48 → 0,75                                  | 4,21 → 4,81                            |
| Néréide | 59,98 → 59,99          | 0,50 → 0,77                                  | 4,84 → 5,13                            |

La cadence reste donc stable dans ce scénario, avec un coût CPU supplémentaire mesuré ; aucun gain de performances global n'est revendiqué. Les appels de rendu restent du même ordre, autour de 1 000 à 1 120 par image. La pause et la fin de partie restent à zéro image 3D/s. Rapports : `artifacts/thermal-locomotion-before/report.json` et `artifacts/thermal-locomotion-after/report.json`. Ces échantillons courts ne mesurent ni température, ni consommation, ni comportement d'un téléphone physique.

Les tests existants de combat et ressources ont été rendus moins dépendants de l'horloge murale et des particularités du navigateur : le Reliquaire attend son état offert dans un délai borné ; les annulations de flux musicaux `cancelled` de WebKit sont conservées dans le rapport, séparément des erreurs de chargement. Les réponses HTTP en erreur et les autres échecs réseau restent bloquants.

Limites : les essais tactiles et WebKit utilisent des appareils émulés sur Mac, sans téléphone physique. Le contrôleur de contacts cible le sol horizontal des cartes actuelles, pas un terrain arbitraire. Les animations sont écrites et corrigées procéduralement, sans capture de mouvement. Aucun déploiement n'est effectué par ces vérifications.

## Version 3.1.0 — mise à jour de l'app installée

Version affichée sur petit écran, dans la pause et dans les paramètres. Métadonnées de publication générées au build ; vérification au retour dans l'app et avant le lancement, sans rechargement d'une partie en cours. Les en-têtes HTTP empêchent la conservation d'un ancien document HTML ou fichier de version, sans purger les ressources ni les données du joueur.

44 tests unitaires/réseau réussis. `updates-check` valide 22 contrôles sur Chrome et WebKit : tailles de 320 × 568 à 1280 × 720, reprise d'une ancienne page, report de la mise à jour pendant une partie, navigation avant une nouvelle partie, conservation des données et endpoint indisponible. Rapport : `artifacts/updates-1789427326129/report.json`. Les 41 contrôles de combat repassent après l'ajout du contrôle avant lancement.

La sélection du navigateur de test laisse désormais Playwright utiliser son navigateur headless prévu pour la CI, au lieu de forcer l'exécutable Chromium complet. Les essais locaux sur Mac continuent d'utiliser Chrome installé. La capture de souris de secours est exercée par un clic natif.

La première CI de livraison a échoué sur la capture de souris. La reproduction avec le navigateur headless en rendu logiciel n'avance que d'environ deux secondes de simulation pendant les dizaines de secondes d'attente : ces tests en temps réel ne sont pas adaptés à cet environnement. La CI couvre donc explicitement règles, relais, build, menus et vagues simulées. Les contrôles de combat, de coopération navigateur, de mises à jour et de rendu restent dans `npm run verify` et doivent être exécutés sur une machine graphique avant publication ; ils ne sont pas annoncés comme couverts par la CI hébergée.

## Stabilisation, réanimation et bande-son — livraison du 15 septembre 2026

Validation locale effectuée le 14 septembre : 40 tests unitaires et réseau réussis, compilation et formatage valides, 63 modules sans import inutilisé ni cycle. La livraison utilise le protocole **3** et nécessite la publication du client et du relais ensemble.

`stability-check` réussit 17 contrôles avec un invité Chrome tactile et 17 avec WebKit : surfaces des tables et raccords de murs, personnage animé, réanimation dans les deux sens, interruptions, élimination et retour, messages retardés après dix minutes de simulation, suppression des cadavres et choix musical. Un ancien message « à terre » ne peut plus annuler une élimination confirmée. Rapports finaux : `artifacts/stability-1789419766423/report.json` et `artifacts/stability-1789419799936/report.json`.

Les parcours de coopération à quatre, relances, combat, commandes tactiles, trois cartes et 190 vagues simulées passent. Mesure Chrome sur ce Mac, qualité haute et 28 ennemis : environ 60 images/s sur les trois cartes ; le rendu 3D s'arrête en pause et en fin de partie. Rapport : `artifacts/thermal-stabilization/report.json`. Ces résultats ne mesurent pas la température et ne valident pas un téléphone physique ni une installation sur son écran d'accueil.

Les sections suivantes conservent les résultats historiques des versions précédentes.

## Mesure CPU et rendu — 14 septembre 2026

Comparaison du build avant/après, Chrome isolé sur Apple M1 Pro, 1440 × 900, DPR 1,5, qualité élevée et adaptation désactivée. Chaque scénario mesure quatre secondes après préchauffage. Rapports : `artifacts/thermal-baseline/report.json` et `artifacts/thermal-optimized/report.json`.

| Situation                        | Images 3D/s avant → après | CPU du processus de rendu avant → après |
| -------------------------------- | ------------------------- | --------------------------------------- |
| Pause                            | 51,7 → 0                  | 28,1 % → 6,2 %                          |
| Fin de partie                    | 60 → 0                    | 40,6 % → 6,4 %                          |
| Partie, 28 ennemis, trois cartes | environ 60 → 60           | pas de baisse générale établie          |

Les pourcentages CPU utilisent un cœur comme 100 %. Le rendu s'arrête au repos, les rappels audio passent à 10 Hz et le plafond 30/60 images/s est maintenant respecté sur les écrans rapides. La passe d'occlusion évite un second recalcul des matrices. Aucune réduction de résolution, d'effet ou de niveau graphique par défaut. Les mesures en partie fluctuent de quelques pourcents : aucun gain global de FPS ou de CPU en partie à 60 Hz n'est revendiqué.

`thermal-check` réussit 22 contrôles : cadence réelle, pause/reprise, visibilité, réglages, relance et destruction ; comparaison strictement identique des pixels avec/sans réutilisation des matrices sur les trois cartes. Deux tests unitaires couvrent les écrans de 60 à 240 Hz, les interruptions et changements de cadence. Rapport : `artifacts/thermal-check-1789412378941/report.json`.

Les compteurs du processus GPU représentent son usage **CPU**, pas le taux d'occupation du GPU physique. Les requêtes de temps WebGL/ANGLE-Metal sont conservées brutes et ne sont pas utilisées pour annoncer un gain GPU, car leur chronométrage inclut des effets du pilote. Aucune mesure de température ni de puissance électrique. Les performances d'un téléphone physique restent à vérifier.

## Base modulaire — 14 septembre 2026

Refactorisation locale, sous Node.js 24.20.0. Les règles, statistiques, décors, matériaux et animations existants sont conservés. Les gros coordinateurs ont été répartis par responsabilité : `game.js` passe de 2 553 à 697 lignes ; les cartes, définitions de contenu, systèmes de jeu, HUD et réplication réseau ont leurs modules dédiés. Le guide de reprise est [ARCHITECTURE.md](ARCHITECTURE.md).

Les corrections couvrent les chargements concurrents/annulés/en échec, la rotation pendant un lancement coopératif, l’attente de tous les joueurs, la pause commune, l’état à terre, les achats concurrents, les événements d’anciens runs ou du mauvais émetteur, les paramètres corrompus, le nettoyage des modèles/instances GPU et le nouvel essai des textures après un chargement échoué. Une trame WebSocket trop volumineuse est désormais limitée à la connexion fautive ; la régression a été reproduite avant correction puis vérifiée. La cadence de 30 images/s ne fait plus baisser indûment la résolution adaptative. Le menu court défile pour rendre le bouton coopératif accessible.

| Vérification                         | Résultat                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| Formatage, syntaxe et dépendances    | 60 modules, aucun import manquant/inutilisé ni cycle détecté                                |
| Tests unitaires et réseau réel local | 28 tests réussis                                                                            |
| Combat, économie, armes, transitions | 41 contrôles d’intégration réussis                                                          |
| Progression et navigation            | 190 vagues terminées, trois cartes, aucun spawn invalide ni vague bloquée                   |
| Menu                                 | 391 combinaisons de dimensions sans chevauchement des actions                               |
| Tactile Chrome/WebKit                | 75 contrôles réussis, dont deux contacts simultanés et rotation                             |
| Parcours du build Chrome/WebKit      | 267 contrôles réussis, aucune erreur ni ressource en échec                                  |
| Sensations et livraison              | 34 + 21 contrôles réussis                                                                   |
| Durée de vie graphique               | 29 contrôles réussis ; géométries et textures stables sur trois cycles de hordes par profil |
| Ennemis, Néréide, rendu, sang        | 22 + 41 + 28 + 60 contrôles réussis                                                         |

La coopération couvre impacts et crédits des invités, armes des coéquipiers, achats partagés, chute/réapparition, fin commune, relance du même salon, rotation mobile et perte de l’hôte. Les scénarios de reprise se trouvent dans `scripts/foundation-check.mjs` ; ils combinent ordinateur et mobile sur les trois cartes et comprennent également un salon de quatre navigateurs.

**Charge du relais :** 1 000 clients synthétiques dans 250 salons, 28 ennemis par instantané, 100 cycles par salon. Les 75 000 instantanés et 75 000 entrées attendus ont été reçus, sans déconnexion imprévue. Environ 25 500 messages livrés/s, latence médiane 33 ms et 95e percentile 39 ms. Cet essai dure environ six secondes sur la boucle locale, avec clients et relais dans le même processus ; il ne certifie pas la capacité d’un hébergement public.

Rapports de référence :

- `artifacts/verification-1789405639615/test-results.json`
- `artifacts/waves-regression-1789396365655.json`
- `artifacts/foundation.json`
- `artifacts/online-1789404154312/report.json`
- `artifacts/graphics-lifecycle-1789404325371/report.json`
- `artifacts/remaster-1789404476470/report.json`
- `artifacts/relay-load.json`

Les captures de l’Abbaye avant/après ont été inspectées : mêmes éléments de décor, matériaux et interface ; les tirages d’armes et poses animées varient entre captures. La suite de rendu couvre les trois cartes dans les trois qualités, sur ordinateur et mobile émulé. Les mesures élevées avec 28 ennemis vont de 53 à 61 images/s sur ce Mac ; elles ne constituent pas une promesse de performance sur téléphone.

Reproduction : `npm run verify:full`, puis `npm run test:relay-load`. Les suites complètes ont été exécutées successivement ; le contrôle Archives attendait encore cinq entrées avant l’ajout historique de l’Archonte et a été corrigé. Après les derniers correctifs d’achats/relais, les tests unitaires, le build, le combat et la coopération ont été revérifiés. La CI est configurée pour `npm run verify` ; aucun déploiement n’a été effectué pendant ce chantier.

**Limites :** mobile émulé sur ce Mac, sans appareil physique ; le WebKit automatisé refuse la capture souris sur ordinateur, couverte par Chrome. La coopération reste une simulation hébergée par le joueur hôte, sans migration de cette simulation ni autorité serveur anti-triche. Client et relais doivent être livrés ensemble avec le protocole **2**. Les sections suivantes constituent l’historique des vérifications antérieures.

## Version 3.0.0 — jouer entre amis

### Parties complètes aux commandes réelles (10 septembre 2026)

`npm run test:deep` fait jouer un pilote automatique qui n’emploie que les commandes du joueur : clavier (ZQSD, Maj, R, E, G, V, N, 1/2), souris capturée (deltas de visée, clic pour tirer), boutons et formulaires de l’interface (cartes, difficulté, salon coopératif). Il lit l’état du jeu comme un joueur lit l’écran (radar, munitions, prix) pour décider de ses actions ; il n’écrit jamais dans le moteur. Résultats, difficulté Survivant :

- **Solo, Abbaye, 6 vagues** : grille, générateur, Reliquaire (Spectre), Sang de fer, munitions achetés par la touche E ; Archonte apparu à la vague 5 avec sa barre de vie, tué ; HUD (vague, essences) conforme au moteur ; 11/11 contrôles. Un premier essai s’était terminé par une mort à la vague 4 : le pilote avait vidé son pistolet-mitrailleur sans changer d’arme ni racheter de munitions, mort légitime et écran de fin cohérent (44 éliminations, 37 tirs à la tête, précision 31 %, nouveau record).
- **Solo, Boréal, 8 vagues** : les quatre atouts, deux paliers de Transfiguration (HUD « MARAUDER ✦II »), munitions rachetées, boss vaincu, 11/11 contrôles, 60 images/s constantes.
- **Solo, Néréide, 6 vagues, sur la compilation de production** : deux sas et générateur achetés, boss de la vague 5 vaincu au pistolet seul (environ deux minutes), 15 525 essences, aucune erreur. Le pilote n’a pas retrouvé le chemin du Reliquaire sur le quai (limite de son propre guidage, non du jeu).
- **Coopération, Abbaye, 6 vagues, deux navigateurs sur le relais local** : l’hôte achète grille, générateur, Reliquaire, Sang de fer, Transfiguration I et Nerfs d’acier ; l’invité achète le Reliquaire (Requiem) et des munitions via l’hôte ; boss de la vague 5 vaincu à deux ; numéros de vague et effectifs identiques sur les deux écrans ; liste d’équipe affichée des deux côtés ; 13/13 contrôles, aucune erreur. Même parcours sur la compilation de production jusqu’à la vague 3 : 12/13 (l’invité n’a pas eu le temps d’acheter en deux répits).

Vérifiée le 9 septembre 2026 sur le serveur de développement avec un relais local (`npm run relay`). `scripts/coop-check.mjs` ouvre deux navigateurs Chrome : **13 contrôles réussis** — code de salon, deux joueurs dans le salon, démarrage simultané sur Boréal avec rôles hôte/invité, position et nom de l’invité vus par l’hôte, quatre ennemis reflétés chez l’invité, impact de l’invité appliqué par l’hôte, élimination créditée à l’invité et reflétée des deux côtés, grille achetée par l’invité ouverte pour les deux, courant propagé, attaque simulée par l’hôte blessant l’invité, invité à terre puis de retour à la vague suivante, fin de partie commune quand tout le monde est à terre. Les suites solo (`smoke`, `waves`, `feel`) restent vertes.

Limites : les tests emploient un relais local sur la même machine, sans latence réelle ; la migration d’hôte n’existe pas (si l’hôte part, la partie s’arrête pour les autres) ; le serveur ne valide pas les achats des invités (jeu entre amis).

## Version 2.6.0 — progression et Archonte

Vérifiée le 9 septembre 2026. `scripts` de session : vague 5 avec Archonte, barre de vie, mort avec récompenses, deux atouts et trois paliers achetés par la vraie boucle d’interaction, cadence de tir réduite de 20 % avec Main de fer. `npm run test:waves` : 190 vagues sur trois cartes avec l’Archonte des vagues 5 et 10, aucune apparition invalide. Les nouvelles machines ont été placées sur des positions vérifiées libres et atteignables dans les trois cartes (captures de contrôle).

## Version 2.5.0 — correctifs et allègement du rendu

Vérifiée le 9 septembre 2026 sur la compilation locale servie sur `http://localhost:4173`, Node.js 25.5.0. Les captures avant/après des trois cartes (décor et horde, ordinateur et mobile émulé) ont été comparées pixel à pixel : les différences se limitent aux particules animées, aux caustiques et à la résolution adaptative ; aucune géométrie, ombre ou matière ne manque. Galerie : `artifacts/remaster-1788970132579/gallery.html` (référence : `artifacts/remaster-1788797399714/`).

- **Travail GPU par image**, qualité élevée, mesuré avec un script de profil hors dépôt qui compte les triangles et appels de dessin par passe (image, normales pour l’occlusion, arme, plein écran) et estime la passe d’ombres :

| Scène                           | Triangles avant | Triangles après | Appels avant | Appels après | Images/s |
| ------------------------------- | --------------- | --------------- | ------------ | ------------ | -------- |
| Abbaye desktop, décor           | 757 000         | 404 000         | 285          | 488          | 51 → 60  |
| Abbaye desktop, 28 ennemis      | 2 795 000       | 2 299 000       | 711          | 933          | 47 → 60  |
| Boréal desktop, décor           | 707 000         | 239 000         | 343          | 507          | 59 → 60  |
| Néréide desktop, décor          | 866 000         | 507 000         | 456          | 605          | 60       |
| Abbaye mobile émulé, 28 ennemis | 1 359 000       | 890 000         | 489          | 558          | 60       |
| Boréal mobile émulé, décor      | 465 000         | 118 000         | 240          | 250          | 60       |
| Néréide mobile émulé, décor     | 538 000         | 254 000         | 315          | 296          | 60       |

Les appels de dessin augmentent sur ordinateur à cause du découpage en cellules (chaque cellule visible est un appel) ; les triangles, qui dominent le coût GPU, baissent. Le passage d’ombres n’est pas multiplié : il utilise un maillage par matériau sur une couche réservée. La horde de ce scénario reste à moins de 14 mètres, donc sans niveau lointain ; en partie réelle, les ennemis apparaissent à plus de 10 mètres et en bénéficient.

- **Zombies** par niveau de détail (triangles) : complet 32 000 à 42 000, allégé 15 600 à 19 000, lointain 6 000 à 7 600. À 20 mètres, les trois niveaux sont indiscernables sur une capture 1440 × 900 en 1,5×.
- **Suites rejouées** sur la nouvelle compilation : 12 tests unitaires, `smoke` (41 contrôles), `waves` (190 vagues, aucune apparition invalide), `feel`, `zombies`, `blood`, `abyss`, `mobile` (multitactile CDP), `graphics-lifecycle`, `remaster` (28 contrôles de rendu et de libération). Rapports : `artifacts/verification-1788971176366/`, `artifacts/waves-regression-1788971155115.json`, `artifacts/blood-1788970623252/`, `artifacts/abyss-1788970896160/`, `artifacts/touch-native-1788970995538/`, `artifacts/graphics-lifecycle-1788971056904/`.
- Limites : les mesures sont faites sur un Mac avec Chrome headless ; elles quantifient le travail demandé (triangles, appels, passes) et non la chauffe d’un iPhone physique. L’option 30 images/s n’a pas de mesure de température associée.

## Version 2.4.0 — sang et headshots

Vérifiée le 7 septembre 2026 sur la compilation locale avec Node.js 24.20.0. Les captures montrent les effets dans le jeu, avec situations préparées par l’outil de diagnostic. Aucun déploiement Vercel effectué.

- **60 contrôles spécifiques réussis**, sur Chrome ordinateur/mobile émulé et WebKit mobile émulé : tirs réels au corps, headshots non mortels et mortels, destruction de la tête sur les cinq types sans toucher aux voisins, récompenses attribuées une fois, protection des murs, projections sur une surface visible, exclusion des limites invisibles, trois cartes, expiration et libération des ressources. Rapport : `artifacts/blood-1788809175027/report.json`.
- **Charge de 28 zombies**, avec un effet de sang toutes les 80 ms pendant 12 secondes à Néréide : médiane arrondie de 60 images/s, 95e percentile de 18 ms sur ordinateur et 17,9 ms sur mobile émulé. Résolution adaptative active, ratios observés 1,35 et 2. Cette charge déclenche les effets et conserve les ennemis pour maintenir la horde ; elle ne simule pas 28 éliminations simultanées. Ces chiffres sont mesurés sur ce Mac et ne mesurent pas un téléphone physique.
- **600 projections consécutives par profil** sans croissance des allocations GPU après chauffe. Réserves : 180 gouttes/fragments, 12 brumes et 80 traces sur ordinateur ; 96, 6 et 40 sur mobile. Trois géométries et deux textures réutilisées ; les traces durent 18–26 secondes et s’effacent progressivement. Toutes les ressources propres au sang sont libérées au menu.
- **29 contrôles de mémoire/effets** et **34 contrôles de combat/audio** réussis : headshots répétés, disparition des corps, changements de qualité, couteau, collisions et commandes tactiles. Les textures GPU restent à 84 sur ordinateur et 78 sur mobile après chacun des trois cycles de horde. Rapports : `artifacts/graphics-lifecycle-1788809244154/` et `artifacts/feel-1788809273836/`.
- Une erreur WebKit de texture d’ombre pendant le chargement a été corrigée : la boucle d’affichage attend désormais que la scène soit prête. Aucun message d’erreur JavaScript ou shader dans les rapports finaux. Les captures WebKit attendent trois images rendues pour éviter de photographier l’image précédente après un changement diagnostic ; **20 contrôles WebKit rejoués** avec ces captures : `artifacts/blood-1788809539855/`.
- Compilation finale **2.4.0**, **12 tests unitaires**, formatage des fichiers de code modifiés et `git diff --check` réussis. Aucun ajout de dépendance ou d’asset externe. Le module du jeu passe à environ 54 Ko compressés ; l’avertissement de taille du module Three.js préexistant reste présent.

Reproduction : `npm run build`, `npm start`, puis `npm run test:blood`. `VESPER_BLOOD_PROFILE=webkit-mobile npm run test:blood` limite le contrôle à WebKit. Les suites GPU se lancent séquentiellement.

## Version 2.3.0 — architecture, matières et fluidité

Vérifiée le 7 septembre 2026 sur la compilation locale, construite avec Node.js 24.20.0 et servie sur `http://localhost:4173`. Les captures montrent le rendu WebGL du jeu. Galerie des trois cartes et de la horde : `artifacts/remaster-1788797399714/gallery.html` ; gros plans des personnages : `artifacts/zombies-1788797322619/gallery.html`.

### Rendu et charge

Le nouveau contrôle `npm run test:remaster` couvre **18 scénarios**, soit trois cartes × trois qualités × ordinateur/mobile émulé, avec 28 ennemis de cinq types, portes ouvertes et électricité rétablie. Les mesures portent sur 90 images, après 12 secondes de charge en qualité élevée. La résolution adaptative est active : ses ratios effectifs figurent dans le rapport, ce ne sont pas des mesures à résolution fixe.

| Carte   | Ordinateur élevé | Ordinateur équilibré / performance | Mobile émulé élevé / équilibré / performance |
| ------- | ---------------- | ---------------------------------- | -------------------------------------------- |
| Abbaye  | 56 images/s      | 60 / 60                            | 60 / 60 / 60                                 |
| Boréal  | 53 images/s      | 60 / 60                            | 60 / 60 / 60                                 |
| Néréide | 60 images/s      | 60 / 60                            | 61 / 61 / 60                                 |

Valeurs médianes arrondies sur ce Mac. Ordinateur : 1440 × 900 CSS, DPR 1,5, ratios élevés observés 1,13 / 1,27 / 1,42, GTAO actif. Mobile : 844 × 390 CSS, DPR 3, rendu plafonné à 2× en élevé, GTAO désactivé. Le 95e percentile atteint **22,3 ms** sur ordinateur élevé et **18,6 ms** sur mobile émulé. Le mode élevé ne tient donc pas constamment 60 images/s sur les deux premières cartes dans cette charge ; les modes équilibré et performance restent à environ 60.

En élevé, environ 740 / 804 / 915 appels de dessin et 3,27 / 3,26 / 3,40 millions de triangles par image sur ordinateur ; 368 / 389 / 449 appels et 0,96 / 0,93 / 1,02 million de triangles sur mobile. Les chiffres incluent les différentes passes. Les lampes sont plafonnées à dix sur les deux premières cartes, huit à Néréide et six sur mobile. Les géométries de zombies sont indexées : environ 23 500–29 700 sommets sur ordinateur et 13 700–15 900 sur mobile, soit environ 70–75 % de sommets en moins à animer que les mêmes modèles non indexés. Les triangles et les attributs des coutures restent conservés.

**28 contrôles de rendu réussis** : sonde de reflet propre à chaque carte, exclusion et restauration des sprites dans l’occlusion, regroupement des grilles, calcul unique des ombres par image, réponse de la résolution adaptative desktop, désactivation volontaire de celle-ci, libération de la sonde et des ombres de contact au retour au menu. Aucune erreur JavaScript ou shader dans ce rapport.

### Personnages, mémoire et jeu

- **22 contrôles des zombies** réussis sur la compilation finale, avec 50 captures : cinq modèles, ordinateur/mobile, gros plans, poses d’attaque et captures de combat. Mâchoires indépendantes, ouverture pendant l’attaque, impacts à la tête et chargement des textures dans les qualités élevée et performance. Les yeux, dents, silhouette, semelles et plusieurs vues de combat ont été inspectés visuellement. Rapport : `artifacts/zombies-1788797322619/report.json`.
- **29 contrôles de mémoire et effets** réussis sur la compilation finale : trois cycles de dix zombies sur chaque profil, disparition des corps, squelettes indépendants, 8 000 particules réutilisant les réserves, tir réel avec douille et impact au sol, changements de qualité. Après chaque cycle : 198 géométries / 82 textures GPU sur ordinateur ; 163 / 76 sur mobile. Rapport : `artifacts/graphics-lifecycle-1788797370872/report.json`.
- **190 vagues terminées**, dans 19 scénarios couvrant les trois cartes, sans apparition invalide ni blocage : `artifacts/waves-regression-1788796547200.json`.
- **75 contrôles tactiles**, dont déplacement/caméra/tir simultanés sur les trois cartes, annulation des contacts, rotation, actions et profils WebKit iPhone/iPad : `artifacts/touch-native-1788796401878/report.json`.
- **34 contrôles de sensations et audio**, **21 contrôles de livraison** et **41 contrôles de Néréide** réussis. Rapports : `artifacts/feel-1788796381646/`, `artifacts/release-1788796548235/`, `artifacts/abyss-1788796765874/`. Le contrôle des changements de carte chauffe les deux ensembles de textures avant la première mesure ; leur premier chargement ne constitue pas une fuite. Après trois retours à Néréide : 105 textures sur ordinateur et 99 sur mobile, sans progression.
- Compilation, **12 tests unitaires**, formatage des sources/scripts et `git diff --check` réussis. L’avertissement Vite sur le module Three.js reste présent : environ 589 Ko minifiés, 149 Ko compressés. Aucun ajout de dépendance.

Les contrôles de vagues, commandes, audio, livraison et Néréide ont été exécutés pendant la refonte. Les suites de personnages, mémoire et charge ont été rejouées après les dernières retouches de géométrie, l’indexation et le réglage des lumières.

### Ressources et limites

Quatre matériaux scannés supplémentaires et un vitrail original sont fournis localement, en 512px et 1024px selon le profil. Les nouveaux fichiers publics occupent ensemble environ 4 Mio pour les deux résolutions ; seuls ceux nécessaires à la carte et au profil sont chargés. Sources, licences et prompt imagegen : `ASSETS.md` et `artwork/architecture/PROMPTS.md`.

Les personnages et armes restent des modèles procéduraux : cette version ne constitue pas une production photoréaliste AAA équivalente à Call of Duty. Les reflets du décor proviennent d’une capture au chargement, sans mise à jour des ennemis ou de l’électricité ; il ne s’agit pas de ray tracing. Les essais mobiles sont des émulations sur Mac, sans validation de chauffe ou de fluidité sur téléphone physique. Les contrôles de cette version portent sur le build local ; **aucun commit, push ou déploiement Vercel n’a été effectué**.

## Contrôle avant mise en ligne — 7 septembre 2026

La compilation 2.2.0 a été reconstruite avec Node.js 24.20.0 puis testée sur `http://localhost:4173`, avec les commandes et interfaces de production, sans accès de diagnostic au moteur. La suite `scripts/online-check.mjs` couvre maintenant les trois cartes.

- **267 contrôles réussis**, soit 21 démarrages (trois cartes × sept profils) : Chrome ordinateur et Pixel 7 émulé ; WebKit ordinateur, iPhone SE, iPhone 13, iPhone paysage et iPad émulés. Tir/recharge/visée lorsque la capture souris ou le tactile est disponible, grenades, accroupissement, audio, pause, réglages graphiques, rotation, retour au menu et sauvegarde. Rapport : `artifacts/online-1788788810917/report.json`.
- Aucune erreur JavaScript/WebGL, aucune ressource en échec et aucune requête tierce. Compilation, douze tests unitaires, formatage du script et `git diff --check` réussis.
- **Limites** : WebKit automatisé refuse la capture souris sur ordinateur ; le tir et la visée à la souris sur Safari desktop restent à confirmer. Les téléphones/tablettes sont émulés sur Mac : fluidité, chauffe et comportement prolongé sur appareils physiques restent à vérifier. Ces essais portent sur la compilation locale et ne valident pas encore une URL publique déployée.

Le dépôt contient encore des fichiers nouveaux non suivis, notamment les modules 3D et les textures sous `src/` et `public/`. Ils doivent être inclus avec les modifications existantes dans le commit envoyé. Aucun commit, push ou déploiement public n’a été effectué pendant ce contrôle.

## Version 2.2.0 — Néréide, Les Jardins Abyssaux

Vérifiée le 7 septembre 2026 sur la compilation locale avec Node.js 24.20.0. La troisième carte est intégrée au menu, à la progression, aux archives et aux commandes ordinateur/mobile. Emprise : 72 × 88 mètres contre 48 × 58 pour chacune des deux cartes existantes ; cinq secteurs, trois sas et trois journaux facultatifs.

- **41 contrôles spécifiques et 24 captures**, sur ordinateur Retina et mobile paysage émulé : sélection et illustration, grille de navigation élargie à 96 cellules, achats des trois sas, refus si le solde est insuffisant, collisions, points d’apparition, accès à toutes les machines et archives pour les deux tailles d’ennemis, allumage des quatre circuits, extraction à la balise propre à Néréide, victoire enregistrée et retour au menu. Captures des différents secteurs inspectées. Rapport final : `artifacts/abyss-1788780535161/report.json`.
- **190 vagues terminées**, soit 19 scénarios de dix vagues sur les trois cartes, dont sept scénarios de Néréide. Les cinq types de zombies sont couverts ; aucune apparition invalide, aucun blocage et aucun ennemi restant. Le défenseur de test élimine uniquement les ennemis à moins de 3,2 mètres avec une ligne de tir libre. Les configurations comprennent les secteurs fermés, l’Atelier ouvert et le Belvédère ouvert avec l’Atelier fermé. Rapport : `artifacts/waves-regression-1788779996665.json`.
- **75 contrôles tactiles** : déplacements, caméra et tirs simultanés par événements CDP sur les trois cartes, relâchement, annulation système, saut, course, accroupissement, recharge et rotation avec pause. Néréide démarre et répond au tir, à la recharge, à la pause et à l’aide sur WebKit aux formats iPhone SE, iPhone 13 et iPad. Rapport : `artifacts/touch-native-1788780032648/report.json`.
- **391 formats de menu** validés après correction des textes dans les cartes : aucun débordement horizontal, aucun chevauchement entre lancement, destinations et pied de page, titres contenus dans les cartes et numéros dégagés. Rapport final : `artifacts/menu-audit-1788780528465/report.json`.
- **Horde mixte de 28 ennemis**, six scénarios (trois qualités × ordinateur/mobile émulé). Sur ce Mac : médianes de 58 / 60 / 60 images/s sur ordinateur, 60 / 60 / 60 sur mobile émulé. Temps au 95e percentile : 19 ms au maximum sur ordinateur, 17,7 ms sur mobile émulé. En qualité élevée, environ 4,41 millions de triangles toutes passes incluses sur ordinateur et 1,32 million sur mobile ; plafonds respectifs de huit et six lumières ponctuelles. Les spécimens sont regroupés par matériau et le feuillage est instancié. Ces valeurs proviennent du rapport final Néréide ci-dessus.
- **Mémoire stable après changements de carte** : trois chargements de Néréide alternés avec le Complexe Boréal, sur chaque profil. Après chaque retour : 197 géométries / 76 textures GPU sur ordinateur ; 200 / 71 sur mobile. Le contrôle a permis de corriger la libération des cibles de rendu des ombres lorsque l’ancienne carte est détruite. Aucune erreur JavaScript, shader ou ressource lors du contrôle final.
- **41 contrôles d’intégration et 34 de sensations/audio** réussis : `artifacts/verification-1788780004713/test-results.json`, `artifacts/feel-1788780097011/report.json`. Les trois musiques ont été rendues hors ligne et sont différentes. La nouvelle composition a un signal non nul et une crête de 0,482 avant volume général ; ce contrôle numérique ne remplace pas une écoute sur téléphone.
- Compilation de production, douze tests unitaires, formatage et `git diff --check` réussis. L’illustration WebP de Néréide ajoute 259 Kio aux fichiers publics ; sa source et son prompt sont dans `artwork/abyss/`. Les textures PBR et de personnages sont réutilisées. L’avertissement de taille du module Three.js demeure. Aucun déploiement public effectué.

Les tests de progression, gestes et musique précèdent les derniers ajustements du menu, le regroupement des spécimens et la correction de libération des ombres ; les contrôles du menu, de rendu, d’interaction et de changement de carte ont été rejoués sur la compilation finale. Les mesures mobiles sont des émulations sur Mac, pas des mesures sur iPhone ou Android physique. Les visuels du menu sont des illustrations ; les captures de `artifacts/abyss-1788780535161/` montrent le rendu 3D du jeu.

Reproduction : `npm run build`, `npm start`, puis `npm run test:abyss`. Le regroupement `npm run test:upgrade` inclut maintenant Néréide. Les contrôles GPU sont exécutés séquentiellement.

## Version 2.1.0 — correction et refonte des zombies

Vérifiée le 6 septembre 2026 sur la compilation locale avec Node.js 24.20.0. Le défaut signalé était réel : les dents et la cavité étaient partiellement enfouies dans le crâne fermé. Les anciennes captures de groupe ne constituaient pas un contrôle suffisant des visages.

- **50 captures des cinq types**, sur ordinateur et mobile émulé : face, trois quarts avec mâchoire ouverte, corps entier et distance de combat dans les deux cartes. Les images rapprochées et les captures en jeu ont été inspectées ; une excroissance du Porte-peste qui empiétait sur la bouche a été déplacée après inspection. Galerie finale : `artifacts/zombies-1788711826390/gallery.html`, résultats : `artifacts/zombies-1788711826390/report.json`.
- **20 scénarios spécifiques**, cinq types × deux qualités (élevée/Performance) × ordinateur/mobile : l’attaque ouvre la mâchoire, un tir dirigé vers la tête visible produit un headshot, et les deux textures de personnage sont présentes à la bonne résolution. Les cinq mâchoires bougent indépendamment pendant le jeu. Aucune erreur JavaScript, shader ou ressource.
- **41 contrôles d’intégration**, **60 contrôles tactiles** (Chrome et WebKit émulant iPhone/iPad) et **29 contrôles de mémoire/effets** réussis. Rapports : `artifacts/verification-1788711635537/`, `artifacts/touch-native-1788711664411/`, `artifacts/graphics-lifecycle-1788711609241/`. Ces suites ont précédé l’ultime déplacement des excroissances du Porte-peste ; les captures, attaques/headshots des cinq types et mesures de charge ont été rejoués après ce déplacement.
- **Mémoire stable** après trois cycles de dix zombies : 62 textures GPU sur ordinateur et 56 sur mobile à chaque cycle après disparition des corps/bonus. Les squelettes sont indépendants et libérés. Les matériaux et les deux nouvelles textures restent partagés dans la horde.
- **12 scènes avec 28 ennemis de types mélangés** : deux cartes × trois qualités × ordinateur/mobile émulé. Médianes arrondies de **60–61 images/s**, 95e percentile de **18,5 ms au maximum** sur ce Mac. Rapport : `artifacts/visual-1788711863330/report.json`. En qualité élevée, environ 4,00 / 3,94 millions de triangles par image sur ordinateur et 1,14 / 1,08 million sur mobile (abbaye/station, toutes passes incluses). Le scénario contient maintenant une horde mixte, ce qui diffère du remplissage surtout composé d’Égarés utilisé auparavant.
- **Géométries mobiles** : environ 14 300–17 800 triangles par personnage contre 29 500–39 700 sur ordinateur, six surfaces regroupées par personnage. Les bouches, dents et textures de visage sont conservées dans les variantes légères.
- **Chargement local** : dix-sept cartes de texture par profil, dont les deux albedos des personnages. Leur ajout représente 132 Kio en 512px sur mobile ou 546 Kio en 1024px sur ordinateur. Les images originales et prompts se trouvent dans `artwork/creatures/`, hors du dossier public.
- Compilation, douze tests unitaires, formatage des sources modifiées et `git diff --check` réussis. Version du menu et des manifestes : **2.1.0**. Aucun déploiement public effectué.

Les performances mobiles ci-dessus sont des émulations sur Mac, pas des mesures sur téléphone physique. Le rendu utilise toujours les modèles procéduraux du jeu ; les textures générées ne constituent pas des personnages scannés. Les portraits de contrôle emploient un éclairage de studio, explicitement distingué des captures de combat dans la galerie.

## Version 2.0.0 — refonte graphique

Vérifiée le 6 septembre 2026 sur la compilation locale, construite avec **Node.js 24.20.0**. Les ressources 3D, shaders et textures sont ceux du build distribué, avec observation dans la page de test uniquement. Aucun déploiement public n’a été effectué.

- **383 contrôles** au total : 12 tests unitaires, 41 contrôles d’intégration, 33 de sensations, 60 tactiles, 21 de livraison, 187 Chrome/WebKit et 29 de mémoire/effets. Les suites gameplay/tactile/progression ont été validées pendant la refonte ; l’intégration, Chrome/WebKit et la mémoire ont été rejoués après la dernière optimisation des matériaux et du modèle du Reliquaire.
- **120 vagues** terminées sur les deux cartes, grille ouverte/fermée et plusieurs positions du joueur : aucune apparition invalide ou vague bloquée. Rapport : `artifacts/waves-regression-1788707928339.json`.
- **12 scénarios graphiques avec 28 ennemis**, deux cartes × trois qualités × ordinateur/mobile émulé. Ordinateur : 1440 × 900 CSS, DPR 2, rendu élevé plafonné à 2,6 millions de pixels, GTAO à demi-résolution. Mobile : 844 × 390 CSS, DPR 3, rendu élevé à 2×, textures de 512px, géométrie réduite, six lumières ponctuelles et GTAO désactivé. Résultats : médianes arrondies de **60–61 images/s**, temps d’image au 95e percentile de **18,7 ms au maximum**, sans erreur de shader. Rapport : `artifacts/visual-1788708374166/report.json`.
- En qualité élevée, environ **734 000 / 692 000 triangles** par image pour les scènes mobiles de l’abbaye/station, contre environ 1,74 million avant l’allégement de cette refonte. Le regroupement des teintes des personnages réduit également les appels de dessin. Ces valeurs incluent les passes de rendu du scénario testé.
- **Mémoire GPU stable après les hordes** : trois cycles de dix zombies sur chaque profil. Après disparition des corps et bonus, 61 textures GPU sur ordinateur et 55 sur mobile à chaque cycle. 8 000 éclats par profil réutilisent les géométries existantes. Tirs vers le sol, douilles, marques d’impact, indépendance des squelettes et changements de qualité validés. Rapport : `artifacts/graphics-lifecycle-1788708133881/report.json`.
- **Ressources locales** : quinze cartes de texture chargées par profil ; 896 Kio de WebP en 512px sur mobile et 3 777 Kio en 1024px sur ordinateur. Aucune requête tierce ni ressource en échec pendant les 187 contrôles finaux. Provenance CC0 documentée dans `ASSETS.md`.
- **Commandes tactiles** : deux contacts CDP simultanés pour marcher, regarder et tirer ; annulation système, rotation, sprint, accroupissement, rechargement et reprise vérifiés. Cibles accessibles de 568 × 320 à 1080 × 810, encoche et indicateur d’accueil simulés. WebKit couvre les formats iPhone SE, iPhone 13 et iPad. Rapport : `artifacts/touch-native-1788707825454/report.json`.
- Six armes et animations de chargeur capturées sur ordinateur/mobile, deux cartes inspectées. Le fusil de précision disparaît correctement dans la lunette ; le modèle proposé par le Reliquaire n’inclut pas les mains du joueur.
- Galerie finale, qualité élevée explicitement rétablie avant chaque carte : `artifacts/visual-1788708745298/` (ordinateur Retina et mobile paysage, six armes, rechargement et cinq types d’ennemis).
- Compilation de production, contrôle de formatage et `git diff --check` réussis. L’avertissement Vite sur la taille du module Three.js demeure (environ 149 Ko compressés), sans erreur de build. Les outils d’audit ne sont pas distribués.

Rapports complémentaires : `artifacts/verification-1788708163079/test-results.json`, `artifacts/feel-1788707810158/report.json`, `artifacts/release-1788707878569/report.json`, `artifacts/online-1788708191813/report.json`.

**Limites de mesure :** les performances sont celles de Chrome sur ce Mac, avec émulation pour le mobile. Elles ne mesurent pas un GPU de téléphone, la chauffe ou une partie prolongée sur appareil physique. Le WebKit automatisé refuse toujours la capture souris sur ordinateur : tir/visée à la souris y restent non validés, mais sont couverts par Chrome ; les équivalents tactiles passent sur WebKit. Les corps utilisent une animation de chute, les ombres de contact au sol sont simulées et les flaques utilisent l’environnement ; il ne s’agit pas de ragdolls physiques, de lumière globale temps réel ou de reflets SSR.

Reproduction : `npm run build`, serveurs `node scripts/serve.mjs` et `npm run dev`, puis `npm run test:upgrade` et `npm run test:visual` (séquentiellement pour les mesures GPU).

## Correctif 1.2.1 — lumières de l’abbaye

- Réduction de 14 % du facteur d’intensité des sources alimentées de l’abbaye ; éclairage ambiant et réglage du Complexe Boréal conservés. Captures de l’abbaye avant/après inspectées.
- Compilation Node.js 24 et 33 contrôles de `test:feel` réussis sur la compilation de production : activation du générateur, allumage des quatre circuits, machines, déplacements, couteau et audio sur les deux cartes. Rapport : `artifacts/feel-1788643476795/report.json`.

## Version 1.2.0 — refonte de l’expérience tactile

Le retour sur téléphone a montré que les anciens contrôles de dimensions ne suffisaient pas à valider le confort de jeu. Cette version remplace les commandes et le HUD mobiles, impose le paysage en partie, corrige le tampon de rendu Retina et ajoute le lancement autonome depuis l’écran d’accueil.

Vérification locale de la compilation de production, le 5 septembre 2026 :

- **60 contrôles tactiles** réussis (`artifacts/touch-native-1788632702075/report.json`). Événements CDP avec deux contacts simultanés sur les deux cartes : déplacement, caméra et tir maintenu ; relâchement, annulation système, absence de dérive au bord de la zone, course, saut, accroupissement et rechargement. Portrait avant lancement sans départ de vague ; rotation en partie avec pause, libération des actions et reprise explicite.
- Commandes et boutons de pause d’au moins 44 pixels sur sept formats paysage, de 568 × 320 à 1080 × 810. Zones d’encoche et d’indicateur d’accueil simulées. Captures inspectées ; guide opaque et lisible, sans texte de pause superposé.
- WebKit avec profils iPhone SE, iPhone 13 et iPad : rotation, tir, rechargement, pause, guide. Manifeste et deux icônes présents. L’installation effective depuis l’écran d’accueil nécessite encore une vérification sur appareil physique.
- Les deux scènes alimentées avec 28 ennemis gardent leur rendu à 2× dans cet essai Mac : environ 60 images/s médianes. Le ralentissement CPU artificiel à 8× déclenche la réduction progressive de résolution ; sa désactivation rétablit le rendu maximal. Sensibilité et options tactiles persistantes. **Ces chiffres ne mesurent pas les performances d’un téléphone.**
- **187 contrôles Chrome/WebKit** réussis sur le build (`artifacts/online-1788631934228/report.json`) : deux cartes, commandes normales, audio, réglages, rotation, archives et ressources ; aucune erreur JavaScript/WebGL ni requête en échec. Le contrôle supplémentaire final des boutons de pause tablette est inclus dans la suite tactile ci-dessus.
- **41 contrôles d’intégration**, **33 contrôles de sensations** et **21 contrôles de livraison** réussis : combat, économie, Reliquaire, courant, animations, musique, progression, lunette et interface ordinateur. Rapports : `artifacts/verification-1788631535375/`, `artifacts/feel-1788631520694/`, `artifacts/release-1788631564203/`.
- **120 vagues** terminées dans douze scénarios sur les deux cartes, cinq types d’ennemis, aucun spawn invalide ni blocage (`artifacts/waves-regression-1788632785306.json`). Scénarios assistés par un défenseur invulnérable : ce test vérifie la progression et la navigation, pas l’équilibrage pour un humain.
- Compilation Node.js 24 et 12 tests unitaires réussis. Les outils d’observation et rapports ne sont pas distribués avec le jeu.

Les essais tactiles sont émulés sur Mac. Ils vérifient les événements et le rendu, mais ne remplacent pas un test ergonomique avec les pouces sur l’iPhone de l’utilisateur. Le refus de capture souris dans le WebKit d’automatisation reste la limite décrite ci-dessous ; Chrome couvre les tirs et la visée sur ordinateur.

## Correctif 1.1.3 — audit du déploiement Vercel

Audit du 5 septembre 2026 sur `https://vesper-zombie.vercel.app/`. Les 29 fichiers de l’application et ressources principales téléchargés correspondaient octet pour octet au build 1.1.2 attendu, soit environ 5,26 Mo.

- Sur l’URL publique : 361 contrôles tactiles sur neuf formats × deux cartes (`artifacts/mobile-1788628199632/report.json`), 40 contrôles d’intégration (`artifacts/verification-1788628418660/test-results.json`) et 33 contrôles des sensations (`artifacts/feel-1788628737059/report.json`) réussis.
- 120 vagues terminées avec le module réellement déployé : douze scénarios de dix vagues, cinq types d’ennemis, aucun spawn invalide ni blocage (`artifacts/waves-regression-1788628645158.json`). Les scénarios utilisent un défenseur invulnérable qui élimine uniquement les ennemis arrivés à portée et en ligne de tir ; les achats et l’extraction utilisent également des situations préparées dans la page de test.
- Deux défauts reproduits : chevauchement du menu sur certaines fenêtres intermédiaires/courtes et commandes tactiles absentes dans WebKit quand `maxTouchPoints` vaut zéro malgré un pointeur tactile.
- Après correction locale : aucun chevauchement sur 391 combinaisons de dimensions (`artifacts/menu-audit-1788628914130/report.json`). Captures inspectées, notamment en 900 × 780 et sur les formats mobiles.
- La compilation 1.1.3 passe 173 contrôles Chrome/WebKit : ordinateur, profil Android, iPhone SE, iPhone 13 portrait/paysage et iPad, sur les deux cartes (`artifacts/online-1788629088587/report.json`). Signal audio réel non nul après le geste de lancement, commandes, réglages, pause, rotation, retour au menu et sauvegardes ; aucune erreur JavaScript/WebGL ni requête de ressource en échec.
- Compilation et 12 tests unitaires réussis. Les scripts d’audit sont exclus du bundle de jeu ; l’accès de diagnostic reste absent de la version publique normale.

Limites : essais mobiles émulés sur Mac, sans mesure sur téléphone physique. Le navigateur WebKit d’automatisation refuse la capture de souris même sur une page minimale indépendante du jeu, en mode visible comme sans fenêtre. Le tir et la visée à la souris n’y sont donc pas validés ; ils passent sur Chrome et leurs équivalents tactiles passent sur WebKit. Cela ne constitue pas une validation complète de Safari sur Mac.

## Correctif 1.1.2 — éclairage et dépôt de production

Vérifié le 5 septembre 2026 depuis le dépôt `vesper-zombie`, après une installation propre des dépendances.

- `npm ci`, les 12 tests unitaires et la compilation de production réussissent sous Node.js 24.20.0. L’audit npm ne signale aucune vulnérabilité dans les dépendances installées.
- 33 contrôles de sensations réussis sur les deux cartes, dont l’activation réelle du générateur, la séquence des quatre circuits, les déplacements, le couteau, la musique et les commandes tactiles. Rapport local : `artifacts/feel-1788627751615/report.json`.
- Captures avant/après alimentation inspectées : les sources électriques et halos du Complexe Boréal sont légèrement atténués ; les décors restent lisibles et l’allumage nettement visible.
- 21 contrôles de livraison réussis : menu sur 12 formats, lancement du build, tir, vague, pause, lunette et ressources locales ; aucune erreur navigateur. Rapport local : `artifacts/release-1788627786586/report.json`.
- Les archives, dépendances, builds et captures sont exclus de Git. La configuration Vercel publie le dossier `dist`, avec Node 24 et installation depuis le fichier de verrouillage.

Ces essais utilisent Chrome sur Mac, avec émulation tactile pour les commandes mobiles. Ils ne remplacent pas un test sur téléphone physique ni la vérification du futur déploiement Vercel. La compilation conserve un avertissement de taille pour le module Three.js (environ 146 Ko compressés), sans échec de build.

## Correctif 1.1.1 — chevauchement du menu

Le chevauchement signalé a été reproduit en 1489 × 855 : les destinations commençaient environ 34 pixels avant la fin du bloc de lancement. Il était plus marqué en 1600 × 900. Les blocs étaient positionnés indépendamment depuis le haut et le bas de la fenêtre.

Le menu utilise maintenant un flux commun pour le titre et les destinations sur les formats ordinateur concernés, avec un écart minimal de 32 pixels. Les grands titres sont compactés quand la hauteur est limitée. L’illustration de fond n’introduit pas de défilement supplémentaire. Les métadonnées du bouton sont masquées en paysage très court pour libérer le pied de page.

- Vérification sur 25 formats, dont les seuils 780/781, 850/851 et 1000/1001 pixels : aucun chevauchement entre le lancement, les destinations et le pied de page, aucun débordement horizontal. Rapport : `artifacts/menu-spacing-1788626735742/report.json`.
- 21 contrôles de livraison réussis : démarrage du jeu, tir, vague, pause, lunette de précision et absence d’erreurs. Rapport : `artifacts/release-1788626691690/report.json`.
- Compilation de production réussie ; captures du menu inspectées.

## Version 1.1.0 — musique, électricité, déplacements et couteau

Vérifiée le 5 septembre 2026 sur ce Mac, Chrome/WebGL 2. Aucun déploiement en ligne effectué.

- 33 contrôles des nouveautés réussis : activation réelle du générateur sur les deux cartes, allumage séquentiel, écrans, absence de redémarrage lors d'une deuxième activation, vitesses marche/course/accroupi, consommation et récupération d'endurance, hauteur de caméra, clavier C, lame visible et arme masquée pendant le coup, contact différé, une seule frappe, retour de l'arme et obstacle bloquant le couteau. Rapport : `artifacts/feel-1788625693432/report.json`.
- Deux compositions rendues hors ligne sur 20 secondes chacune avec le même synthétiseur que le jeu. Signal non nul, crête inférieure à 0,49 avant le volume général, variations différentes. Les extraits et mesures sont dans `artifacts/feel-1788625693432/`. Ce contrôle numérique ne remplace pas une écoute sur les haut-parleurs du téléphone.
- Course, accroupissement et couteau vérifiés par gestes tactiles simulés ; la pause réinitialise la course. Réglage de musique indépendant, enregistré et restauré après rechargement. Le contexte sonore s'ouvre dès le clic/toucher de lancement, avant le chargement du moteur 3D.
- 361 contrôles mobiles réussis : neuf formats × deux cartes, boutons d'au moins 44 pixels CSS, points de contact accessibles, tir, rechargement, pause, aide, rotation. Rapport : `artifacts/mobile-1788625165629/report.json`.
- 40 contrôles d'intégration réussis : `artifacts/verification-1788624965327/test-results.json`.
- 12 tests unitaires réussis. La régression des vagues repasse sur 12 scénarios de 10 vagues : aucune apparition invalide ou vague bloquée. Rapport : `artifacts/waves-regression-1788625488314.json`.
- 17 contrôles de livraison réussis sur la compilation finale : `artifacts/release-1788625686611/report.json`.
- Charge avec 28 zombies, courant rétabli, 1440 × 900 et qualité élevée : environ 59,9 images/s médianes, 17,8 ms au 95e percentile, environ 1 148 appels de dessin par image sur ce Mac.
- Compilation de production réussie. Les ressources restent locales. Vérification visuelle des deux cartes avant/après courant et des poses du couteau, y compris en portrait tactile.

Les mesures de fluidité concernent ce Mac. Les contrôles mobiles utilisent l'émulation Chrome et ne constituent pas une validation sur un iPhone ou Android physique.

## Correctif 1.0.2 — mobile

Audit du 5 septembre 2026, Chrome sur Mac avec écran et gestes tactiles émulés.

- Défaut reproduit : la zone tactile de rotation de la caméra interceptait les boutons Pause et Aide sur les petits écrans et en paysage. Leur ordre de superposition est corrigé.
- Boutons de jeu tactiles et boutons Pause/Aide agrandis à au moins 44 × 44 pixels CSS.
- Menu compacté en paysage très court : le pied de page ne recouvre plus le bouton de lancement en 568 × 320.
- 325 contrôles réussis sur la version compilée : neuf formats × deux cartes, de 320 × 568 à 932 × 430 et tablette 820 × 1180. Débordement horizontal, guide du menu, zones tactiles réellement accessibles, tir, rechargement, pause, aide en partie et rotation de l'écran. Rapport : `artifacts/mobile-1788618890956/report.json`.
- Déplacement et caméra simultanés vérifiés par deux contacts tactiles via Chrome DevTools ; le relâchement arrête le déplacement.
- Compilation de production réussie.

Les gestes sont simulés par le navigateur. Aucun iPhone ou Android physique n'a été testé ; ce bilan ne valide ni Safari iOS, ni la chauffe, ni la fluidité du GPU d'un téléphone, ni les découpes d'écran. Le petit format portrait reste dense.

## Correctif 1.0.1 — blocage des vagues

Le blocage a été reproduit : certains points d’apparition de l’abbaye chevauchaient les colonnes. Le repli vers les coordonnées initiales introduisait un ennemi physiquement coincé, conservé dans le compteur de vague. Des trajectoires calculées pour un point pouvaient également coincer les ennemis aux coins.

- Validation de la position réelle d’apparition et de son accès au joueur.
- Navigation adaptée aux deux tailles d’ennemis, trajets tenant compte des collisions et possibilité de recul pour se dégager.
- Impacts limités par les collisions.
- 12 tests unitaires réussis, dont les régressions des colonnes, coins, positions du joueur proches des murs et zones scellées.
- 12 scénarios × 10 vagues terminées, sur les deux cartes, grille ouverte et fermée, aux points d’arrivée, d’achat et dans la seconde zone. Les cinq types d’ennemis sont couverts. Aucune apparition invalide ou vague bloquée. Rapport : `artifacts/waves-regression-1788617215857.json`.
- Le défenseur de test est invulnérable et élimine uniquement les ennemis qui parviennent à moins de 3,2 mètres avec une ligne de tir libre. La simulation s’exécute à pas fixe ; les ennemis distants ne sont pas supprimés pour finir les vagues.

- Les 40 contrôles d’intégration repassent après correction : `artifacts/verification-1788617438019/test-results.json`.
- Version compilée 1.0.1 : des zombies apparus naturellement atteignent et attaquent le joueur immobile, sans interface de diagnostic.
- Le test de charge conserve environ 60 images/s médianes sur ce Mac avec 28 ennemis.

## Livraison initiale 1.0

Vérifié le 5 septembre 2026 sur ce Mac, avec Chrome et WebGL 2.

- Compilation de production : réussie.
- Tests de logique : 6 réussis (navigation, collisions, rechargement, progression, tirage et génération reproductible).
- Tests d’intégration : 40 réussis, sans erreur JavaScript ou console. Rapport : `artifacts/verification-1788615150621/test-results.json`.
- Contrôles de livraison : 17 réussis. Huit formats d’écran, démarrage du build, tir, vague, pause, ressources locales, absence d’API de diagnostic en production et visée au fusil de précision. Rapport : `artifacts/release-1788615408713/report.json`.
- Écran mobile court (375 × 667) : défilement jusqu’au pied de page et ouverture du guide vérifiés.
- Horde de 28 ennemis, 1440 × 900, qualité élevée : environ 60 images/s médianes sur 100 images mesurées. Le regroupement des éléments des personnages réduit les appels de dessin d’environ 4 889 à 1 152 par image dans cette scène. Ces mesures concernent ce Mac et ce scénario, sans garantie pour d’autres appareils.
- Dépendances de production : aucun avis de sécurité signalé par `npm audit --omit=dev` à la vérification.

Les tests fonctionnels préparent certains états via une interface de diagnostic réservée au développement, puis vérifient les actions et les transitions. Ils ne remplacent pas une campagne exhaustive de tests humains sur tous les navigateurs et matériels.

La compilation signale la taille du module Three.js (environ 572 Ko avant compression, 144 Ko compressés). Le moteur est chargé séparément du menu.
