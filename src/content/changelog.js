// Player-facing release notes, newest first. The first entry must match the
// version in package.json (tests/changelog.test.js); its title and highlights
// are also published in version.json so an open game can announce them.
export const RELEASES = [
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
