// Player-facing release notes, newest first. The first entry must match the
// version in package.json (tests/changelog.test.js); its title and highlights
// are also published in version.json so an open game can announce them.
export const RELEASES = [
  {
    version: "7.0.1",
    date: "2026-12-26",
    title: "La main sur la pierre",
    tagline: "Une main sur la stèle, et vous êtes de l’autre côté.",
    art: "/art/abbey.webp",
    highlights: [
      "La main gauche prend appui sur ce que vous franchissez",
      "Un saut lancé trop tôt ne vous laisse plus bloqué devant une stèle",
    ],
    sections: [
      {
        title: "Franchir",
        items: [
          "La main gauche lâche l’arme, se pose sur la pierre, le banc ou le lit, et pousse. L’autre garde l’arme prête.",
          "Une main déjà prise par un rechargement, le couteau ou une grenade ne s’appuie pas : on passe quand même.",
          "Un saut qui allait buter contre un obstacle s’y agrippe au passage. Sur les deux cartes, on reste beaucoup moins souvent coincé.",
        ],
      },
    ],
  },
  {
    version: "7.0.0",
    date: "2026-12-25",
    title: "La terre s’ouvre",
    tagline: "Sautez par-dessus les tombes. Ou restez-y.",
    art: "/art/abbey.webp",
    highlights: [
      "On saute les tombes ouvertes, on marche sur la terre remuée, on passe par-dessus les pierres",
      "En coopération, le jeu ne s’arrête que si toute l’équipe est en pause",
    ],
    sections: [
      {
        title: "Le cimetière",
        items: [
          "Les tombes ouvertes sont de vrais trous, profonds d’un homme. Un saut les franchit, en marchant comme en courant.",
          "Tombez dedans, et vous saurez pourquoi elles sont ouvertes.",
          "Les tombes fermées, les dalles et les tas de terre se montent à pied. Les stèles, les bancs et les charrettes se passent d’un saut.",
          "Le corps contourne les angles au lieu de s’y accrocher. Le Pavillon 13 suit les mêmes règles.",
        ],
      },
      {
        title: "Chaque balle laisse sa trace",
        items: [
          "Pierre, plâtre, bois, métal, terre, os ou tissu : chaque matière casse à sa façon, et chaque arme y laisse son propre trou.",
          "Les impacts sont creux. Approchez la lampe et regardez dedans.",
          "Les murs de l’ossuaire sont faits de vrais crânes, du sol à la voûte.",
        ],
      },
      {
        title: "Se soigner, ramasser",
        items: [
          "Des postes de secours vendent une dose de sérum, trois à l’Abbaye et deux au Pavillon 13. L’aiguille, c’est pour vous.",
          "Premiers secours, munitions, essences et mort subite flottent au-dessus du sol. Chacun a sa lumière et son nom.",
          "Les premiers secours rendent maintenant toute la santé.",
        ],
      },
      {
        title: "À plusieurs",
        items: [
          "La pause d’un joueur n’arrête plus les autres. Un joueur absent est vite oublié par la horde.",
          "À terre, vous rampez et vous pouvez vider un dernier chargeur en attendant de l’aide.",
          "Une tombe rend sa victime à terre, sur le bord : un coéquipier peut encore la relever.",
        ],
      },
    ],
  },
  {
    version: "6.3.1",
    date: "2026-12-24",
    title: "Le téléphone tient la cadence",
    tagline: "La même Abbaye, bien plus légère à porter.",
    art: "/art/abbey.webp",
    highlights: [
      "Sur téléphone, l’image est bien plus légère et le début de partie plus fluide",
      "La partie garde sa vitesse, même quand l’image ralentit",
    ],
    sections: [
      {
        title: "Sur téléphone",
        items: [
          "Les décors demandent moins de la moitié du travail à la puce, avec le même aspect à l’écran.",
          "Les téléphones retrouvent le moteur d’image d’avant la 6.3.0 : il évite les longs arrêts des premières secondes.",
          "Certains téléphones Android affichaient un écran noir. C’est corrigé.",
        ],
      },
      {
        title: "Partout",
        items: [
          "Quand l’image ralentit, les infectés et le chronomètre avancent quand même à vitesse normale.",
        ],
      },
    ],
  },
  {
    version: "6.3.0",
    date: "2026-12-24",
    title: "Personne ne reste derrière",
    tagline: "À quatre dans l’hôpital. Et plus personne n’est mis dehors.",
    art: "/art/ward.webp",
    highlights: [
      "Survival se joue aussi en coopération, de 2 à 4, au Pavillon 13",
      "Une connexion coupée ou une page rechargée ne fait plus perdre sa place",
    ],
    sections: [
      {
        title: "Survival à plusieurs",
        items: [
          "Les circuits, le badge et l’alarme comptent pour toute l’équipe. La sortie ne s’ouvre que lorsque tous les survivants debout sont devant.",
          "Un coéquipier à terre peut être réanimé. S’il est éliminé, il revient au prochain objectif atteint.",
          "Chacun trouve ses propres soins et munitions dans les armoires.",
        ],
      },
      {
        title: "Rester ensemble",
        items: [
          "Votre place vous attend pendant dix minutes. Le jeu se reconnecte seul, et une page rechargée propose de rentrer dans la partie avec votre équipement.",
          "Un ami peut entrer avec le code du salon, même si la partie a déjà commencé.",
          "Quand l’hôte s’en va, un autre joueur mène la partie et elle continue.",
          "Un chargement trop long ne bloque plus l’équipe : la partie commence, et le retardataire la rejoint dès qu’il est prêt.",
          "Un invité qui change de fenêtre ne met plus toute l’équipe en pause.",
        ],
      },
      {
        title: "Une nuit plus dense",
        items: [
          "L’Abbaye et le Pavillon 13 ont un nouveau décor. À l’Abbaye, les morts sortent de terre ou se relèvent du pavé.",
          "Nouveau Reliquaire, nouvelles machines, et une balise d’extraction qui répond à partir de la vague 10.",
        ],
      },
      {
        title: "En main",
        items: [
          "Sur téléphone, le salon tient en paysage : le code, l’équipe et le lancement restent visibles.",
          "Les commandes répondent dès la première seconde, même après un long chargement.",
          "À la souris, la visée maintenue pendant un coup de couteau reprend aussitôt après.",
        ],
      },
    ],
  },
  {
    version: "6.2.0",
    date: "2026-12-23",
    title: "NÉCROSE",
    tagline: "Deux façons de survivre.",
    art: "/art/necrose.webp",
    highlights: [
      "Survival au Pavillon 13 en solo",
      "Par vagues à l’Abbaye des Cendres, en solo ou en coopération",
    ],
    sections: [
      {
        title: "Le nouvel accueil",
        items: [
          "Choisissez votre mode, puis sa difficulté. Chaque mode garde son réglage tant que le jeu reste ouvert. En coopération, l’hôte décide pour l’équipe.",
          "Vos réglages et vos anciens records sont conservés sur cet appareil.",
        ],
      },
    ],
  },
  {
    version: "6.1.0",
    date: "2026-12-23",
    title: "Pavillon 13 · Panne générale",
    tagline: "Les néons lâchent un à un. Quelque chose respire encore.",
    art: "/art/ward.webp",
    highlights: [
      "WebGPU dans le pavillon, avec des flaques qui reflètent la scène et une caméra sensible aux impacts",
      "Une panne progressive, des bruits dans le couloir et un coureur qui réagit à votre lampe",
    ],
    sections: [
      {
        title: "Quand les néons lâchent",
        items: [
          "Écoutez les portes et les brancards. Le premier disjoncteur rend la lumière à son aile. Le second rétablit le courant dans tout le pavillon.",
          "Face à certains coureurs, votre lampe vous offre un bref répit. Préparez votre tir avant de détourner le faisceau.",
        ],
      },
      {
        title: "Caméra embarquée",
        items: [
          "Sur les appareils compatibles, le pavillon utilise WebGPU. Le menu de pause indique le mode actif. Le jeu sélectionne automatiquement WebGL 2 si nécessaire.",
          "En qualité élevée sur ordinateur, la lumière des néons et des balises se reflète dans les flaques. Les impacts projettent des gouttes sur l’objectif.",
        ],
      },
    ],
  },
  {
    version: "6.0.0",
    date: "2026-12-23",
    title: "Pavillon 13",
    tagline: "La dernière sortie est verrouillée. Le badge est à la morgue.",
    art: "/art/ward.webp",
    highlights: [
      "Une mission solo en caméra embarquée, dans un hôpital sous confinement",
      "Des infectés qui bondissent et vous agrippent, des soins et munitions limités",
    ],
    sections: [
      {
        title: "Retrouvez la sortie",
        items: [
          "Activez les deux circuits, récupérez le badge de la chambre froide et tenez jusqu’au déverrouillage de la sortie.",
          "Au premier disjoncteur, des volets isolent les ailes. Repassez par l’accueil.",
        ],
      },
      {
        title: "Restez à l’écoute",
        items: [
          "Les tirs, la course et la lumière peuvent alerter un infecté. Sans radar, fiez-vous aux pas et aux respirations. Écartez-vous pendant un bond ou frappez au couteau dès la saisie.",
          "La santé ne se régénère pas. Les armoires murales de soins et de munitions ne servent qu’une fois.",
        ],
      },
    ],
  },
];
