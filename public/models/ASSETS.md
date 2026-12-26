# Survivor character

`survivor.glb` is the teammate of co-op games, new in version 7.0.0. It is a modified [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatar, Professions/Police_Male_02 (MIT license, © 2020 Microsoft; notice in `public/licenses/ROCKETBOX-MIT.txt`): markings painted out, clothes darkened, hands closed on a weapon. The helmet lamp, the chest camera, the light sticks and the arm bands are original models. `scripts/survivor/build.mjs` builds it.

Walks and runs come from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, funded by NSF EIA-0196217), trials 132_18, 35_18 and 104_37. Idles, the kneel and the fall come from the Quaternius Universal Animation Library 1 (CC0 1.0); on the ground a teammate borrows the clips of the horde. The aim, the grip of both hands and the feet are computed in game.

The Mixamo character used until version 6.2.0 is no longer shipped. Keep the asset part of the game; do not redistribute it as a standalone asset library.

# Decor — version 7.0.0

`decor/` holds the kits both maps are built from: `abbey`, `annex`, `ward`, `yard`, `machines`, `remains` (open graves, walls of the ossuary) and `relief` (what the dead let go of, first-aid posts). They are original models authored for this project by the Blender scripts in `scripts/decor/`. Their dimensions and shapes, read by the collisions and by the feet, are in `src/content/decor/`. Phones load the `-mobile` files, computed from the full kits by `scripts/decor/lighten.mjs`.

# Zombie horde — versions 4.0.0 and 7.0.0

`horde/` holds 18 zombie characters and the shared animation library `horde-anims.glb`. Each character exists as a desktop pack (`<id>.glb`: full/lite/far levels, 2048×1024 colour atlas) and a mobile pack (`<id>-mobile.glb`: lite/far, 1024×512). Every pack keeps the same 23-bone Rocketbox Biped skeleton, so one clip library animates all of them.

The bodies are modified [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars (MIT license, © 2020 Microsoft; notice in `public/licenses/ROCKETBOX-MIT.txt`). Their textures are repainted offline as decayed, bloodied corpses by `scripts/horde/build-characters.mjs`. The 53 clips are retargeted from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, funded by NSF EIA-0196217) by `scripts/horde/build-animations.mjs`, then altered, with authored blows and crawls and simulated falls.

| Type    | Packs                                                                                                  |
| ------- | ------------------------------------------------------------------------------------------------------ |
| Walker  | civilian-08, civilian-05, civilian-13, civilian-12, worker-01, business-01, civilian-f08, civilian-f04 |
| Runner  | runner-04, runner-10, runner-sports, runner-f12                                                        |
| Brute   | brute-swat, brute-fire                                                                                 |
| Spitter | spitter-doctor, spitter-nurse                                                                          |
| Wraith  | wraith-hood                                                                                            |
| Archon  | archon-soldier                                                                                         |

The avatar behind each pack, the motion-capture trials and all tools are listed in the root `ASSETS.md`. Keep these files part of the game; do not redistribute them as a standalone asset library.

# First-person armory — version 5.0.0

`armory/` holds the six first-person weapons (`<id>.glb` with baked wear maps `<id>-wear-{1024,512}.webp`) and the first-person arms (`arms.glb`, `arms.json` landmarks, colour, normal and roughness maps at 1024 and 512 px).

The knife, the grenade, the tonic bottle and the syringe of the aid posts (7.0.0) are there too, built by `scripts/armory/build-gear.mjs`. All these objects are original models authored for this project by the Blender scripts in `scripts/armory/blender/`. The arms are a modified [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatar, Professions/Military_Male_01 (MIT license, © 2020 Microsoft; notice in `public/licenses/ROCKETBOX-MIT.txt`): sleeves and gloves only, textures recoloured by `scripts/armory/build-arms.mjs`. Keep these files part of the game; do not redistribute them as a standalone asset library.

# Supply objects and service machines — versions 5.3.0 / 5.4.0

`supplies/` holds four pickups, seven machines and a tonic bottle, each with full/mobile GLBs and baked wear maps. Only the bottle is still loaded: what replaced the others is in the kits `machines` and `relief`. These are original Vesper designs authored in `scripts/supplies/build.py` and exported with the project’s Blender modelling kit. Labels and signs are original Canvas compositions using the bundled Barlow Condensed font. Runtime materials reuse the credited Poly Haven metal normal map. The first-person drinking animation uses the armory’s credited Rocketbox-derived hands; see the root `ASSETS.md`.
