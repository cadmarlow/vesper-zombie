# Colours, roughness and material index of the high meshes, point by point.
# Everything is linear. Index: 0 skin, 0.3 smooth plastic, 0.5 leather, 1 cloth.
# No blood here: both hands share this paint, the shader stains each arm.
import numpy as np
from .fields import F, bell, fbm, mix, noise, step

KNIT = (0.027, 0.029, 0.025)
KNIT_FADED = (0.070, 0.070, 0.060)
SUEDE = (0.078, 0.054, 0.034)
SUEDE_WORN = (0.170, 0.124, 0.082)
HIDE = (0.056, 0.036, 0.022)
HIDE_WORN = (0.135, 0.090, 0.056)
GREASE = (0.021, 0.014, 0.009)
STRAP = (0.016, 0.017, 0.016)
RUBBER = (0.012, 0.012, 0.012)
RESIN = (0.014, 0.015, 0.015)
PLAIN = 0.3
THREAD = (0.165, 0.140, 0.100)
CLOTH_THREAD = (0.105, 0.108, 0.070)
MUD = (0.100, 0.080, 0.058)
SKIN = (0.335, 0.198, 0.130)
SKIN_RED = (0.330, 0.112, 0.075)
SKIN_PALE = (0.390, 0.262, 0.185)
VEIN = (0.215, 0.165, 0.150)
NAIL = (0.400, 0.245, 0.180)
GRIME = (0.036, 0.026, 0.018)
CLOTH = (0.040, 0.042, 0.026)
CLOTH_FADED = (0.098, 0.097, 0.066)


def c(rgb):
    return np.asarray(rgb, F)[None]


def lay(base, colour, amount):
    a = np.clip(amount, 0, 1)[:, None]
    return base + (colour - base) * a


def relief_wear(h, fine, wide):
    """Rubbed crests and dirty hollows from the height and its averages."""
    crest = np.clip((h - wide) * 1.1, 0, 1) + np.clip((h - fine) * 2.2, 0, 1)
    hollow = np.clip((wide - h) * 0.9, 0, 1) + np.clip((fine - h) * 2.4, 0, 1)
    return np.clip(crest, 0, 1), np.clip(hollow, 0, 1)


def pack(rough, index):
    return np.stack([np.clip(rough, 0, 1), index, 0 * index], 1).astype(F)


def glove(p, h, fine, wide, m):
    """Tint (n, 3) and data (roughness, index, 0) of the glove."""
    crest, hollow = relief_wear(h, fine, wide)
    broad = fbm(p, 38, 3, seed=401)
    patchy = fbm(p, 13, 3, seed=403)
    mottle = fbm(p, 5.5, 3, seed=404)
    speck = fbm(p, 1.7, 2, seed=405)
    # Wear is never an outline: it comes and goes along an edge.
    rubbed = np.clip(crest * (0.55 + 1.3 * patchy + 0.7 * mottle), 0, 1)

    knit = c(KNIT) * (1 + 0.40 * broad + 0.25 * mottle + 0.2 * speck)[:, None]
    knit = lay(knit, c(KNIT_FADED), 0.75 * rubbed + 0.30 * step(0.05, 0.6, patchy + 0.4 * mottle))
    # Dried sweat: a pale bloom that ends on a faint line.
    salt = fbm(p, 31, 3, seed=407)
    tide = 0.5 * bell(salt - 0.12, 0.03) + 0.4 * step(0.12, 0.05, salt) * step(-0.25, 0.05, salt)
    knit = lay(knit, c((0.085, 0.082, 0.070)), tide * step(-0.1, 0.5, patchy) * 0.55)

    suede = c(SUEDE) * (1 + 0.55 * broad + 0.38 * patchy + 0.22 * mottle + 0.16 * speck)[:, None]
    suede = lay(suede, c(SUEDE_WORN), rubbed * 0.80 + 0.30 * step(0.10, 0.6, patchy + 0.5 * mottle))
    # The nap is crushed dark and shiny where it is handled most.
    crushed = step(0.05, 0.45, fbm(p, 17, 3, seed=409) + 0.35 * mottle)
    suede = lay(suede, c(GREASE) * 1.7, crushed * 0.55)
    hide = c(HIDE) * (1 + 0.50 * broad + 0.32 * patchy + 0.2 * mottle + 0.10 * speck)[:, None]
    hide = lay(hide, c(HIDE_WORN), rubbed * 0.72)
    polish = m["hide"] * (1 - m["suede"]) * step(-0.30, 0.40, broad + 0.7 * patchy + 0.15)
    hide = lay(hide, c(GREASE), polish * 0.74)

    tint = lay(knit, hide, m["hide"])
    rough = mix(0.90 + 0 * h, 0.64 - 0.22 * polish + 0.10 * mottle, m["hide"])
    index = mix(np.ones_like(h), 0.5, m["hide"])
    tint = lay(tint, suede, m["suede"])
    rough = mix(rough, 0.88 - 0.30 * crushed - 0.06 * rubbed, m["suede"])
    webbing = np.maximum(m["strap"], m["tape"])
    tint = lay(tint, lay(c(STRAP) * (1 + 0.5 * speck)[:, None], c(KNIT_FADED), 0.5 * rubbed), webbing)
    rough = mix(rough, 0.78, webbing)
    index = mix(index, 1.0, webbing)
    tint = lay(tint, lay(c(RUBBER) * np.ones((len(p), 1), F), c(KNIT_FADED), 0.45 * rubbed), m["tab"])
    rough = mix(rough, 0.52 + 0.2 * rubbed, m["tab"])
    index = mix(index, PLAIN, m["tab"])

    # Grime settles in the creases; mud dried on the knuckles and the edge.
    tint = tint * (1 - 0.42 * hollow)[:, None]
    soil = step(0.10, 0.55, fbm(p, 19, 4, seed=411) + 0.35 * hollow - 0.2 * crest)
    tint = lay(tint, c(MUD) * (0.8 + 0.6 * speck + 0.4 * mottle)[:, None], soil * 0.30)
    rough = mix(rough, 0.95, soil * 0.5)
    return tint.astype(F), pack(rough, index)


def thread(p, seed=0, colour=THREAD):
    """Waxed thread, blackened in places and broken to a paler fibre in others."""
    dirt = step(-0.45, 0.35, fbm(p, 12, 3, seed=421 + seed))
    fresh = step(0.1, 0.5, fbm(p, 7, 2, seed=423 + seed))
    tint = lay(c(colour) * np.ones((len(p), 1), F), c(colour) * 0.30, dirt * 0.9)
    tint = lay(tint, c(colour) * 1.15, fresh * 0.4)
    return tint.astype(F), pack(np.full(len(p), 0.8, F), np.full(len(p), 0.5, F))


def skin(p, h, fine, wide, m):
    _, hollow = relief_wear(h, fine, wide)
    mottle = fbm(p, 7, 3, seed=431)
    pores = fbm(p, 1.1, 2, seed=433)
    tint = c(SKIN) * (1 + 0.14 * mottle + 0.10 * pores)[:, None]
    tint = lay(tint, c(SKIN_RED), m["red"] * 0.42 + 0.30 * step(0.0, 0.6, mottle))
    tint = lay(tint, c(SKIN_PALE), 0.35 * step(0.05, 0.5, fbm(p, 4.4, 3, seed=434)) * (1 - m["red"]))
    tint = lay(tint, c(VEIN), m["vein"] * 0.42)
    # Freckles and small scabs.
    spot = step(0.52, 0.66, fbm(p, 3.1, 2, seed=436))
    tint = lay(tint, c((0.150, 0.075, 0.045)), spot * 0.45 * (1 - m["nail"]))
    tint = lay(tint, c(NAIL), m["nail"] * 0.85)
    tint = lay(tint, c((0.47, 0.33, 0.265)), m["lunula"] * 0.7)
    tint = lay(tint, c((0.40, 0.335, 0.245)), m["white"])
    smear = step(-0.05, 0.55, fbm(p, 9, 4, seed=435))
    grime = np.clip(m["dirt"] + 0.45 * hollow + 0.42 * smear + 0.35 * np.clip(pores, 0, 1) * smear, 0, 1)
    tint = lay(tint, c(GRIME), grime * 0.76)
    tint = lay(tint, c((0.032, 0.020, 0.013)), m["hair"] * 0.72)
    rough = 0.50 + 0.10 * mottle + 0.24 * grime - 0.20 * m["nail"] * (1 - grime)
    return tint.astype(F), pack(rough, 0 * h)


def watch(p, h, fine, wide, m, dial):
    window, ink, line = dial
    crest, hollow = relief_wear(h, fine, wide)
    patchy = fbm(p, 6, 3, seed=451)
    speck = fbm(p, 1.0, 2, seed=453)
    ones = np.ones((len(p), 1), F)
    # Black resin goes grey where it rubs.
    worn = np.clip(crest * (0.6 + patchy) + 0.4 * m["nick"] + 0.35 * step(0.1, 0.6, patchy + 0.4 * speck), 0, 1)
    tint = lay(c(RESIN) * ones, c((0.062, 0.062, 0.058)), worn * 0.7)
    dirt = np.clip(hollow + 0.6 * step(-0.1, 0.5, fbm(p, 9, 4, seed=455)), 0, 1)
    tint = lay(tint, c(MUD), dirt * 0.34)
    rough = 0.56 + 0.16 * dirt + 0.08 * speck
    tint = lay(tint, c((0.165, 0.160, 0.150)), m["screw"] * 0.85 * (1 - 0.7 * hollow))
    rough = mix(rough, 0.36, m["screw"])
    # The dial shows through the crystal.
    face = lay(c((0.010, 0.011, 0.012)) * ones, c((0.180, 0.170, 0.140)), line * 0.7)
    lcd = lay(c((0.110, 0.122, 0.092)) * (1 + 0.12 * patchy)[:, None], c((0.012, 0.014, 0.012)), ink * 0.94)
    face = lay(face, lcd, window)
    face = lay(face, c((0.30, 0.31, 0.30)), m["crack"] * 0.55)
    film = np.clip(0.18 + 0.5 * step(0.0, 0.5, fbm(p, 5, 4, seed=457)) + 0.3 * speck, 0, 1)
    face = lay(face, c((0.075, 0.066, 0.052)), film * 0.30)
    tint = lay(tint, face, m["glass"])
    rough = mix(rough, 0.10 + 0.22 * film + 0.3 * m["crack"], m["glass"])
    return tint.astype(F), pack(rough, np.full(len(p), PLAIN, F))


def sleeve(q, h, fine, wide, fold, m, v):
    """q: the sheet rolled as a cylinder. fold: broad curvature of the draped
    cloth, positive on the crests."""
    crest, hollow = relief_wear(h, fine, wide)
    broad = fbm(q, 60, 3, seed=441)
    patchy = fbm(q, 17, 4, seed=443)
    speck = fbm(q, 2.2, 2, seed=445)
    tint = c(CLOTH) * (1 + 0.34 * broad + 0.24 * patchy + 0.16 * speck)[:, None]
    rubbed = np.clip(crest * (0.8 + 0.9 * patchy) + np.clip(fold, 0, 1) * 0.42 + 0.7 * m["fray"], 0, 1)
    tint = lay(tint, c(CLOTH_FADED), rubbed * (0.78 + 0.3 * patchy))
    tint = tint * (1 - 0.42 * np.clip(hollow + 0.7 * np.clip(-fold, 0, 1), 0, 1))[:, None]
    # Soaked from below, and dirtier near the hand.
    wet = step(-0.10, 0.34, broad + 0.7 * patchy + 0.25 * step(90, 0, v) - 0.05)
    tint = tint * (1 - 0.34 * wet)[:, None]
    rough = 0.93 - 0.18 * wet
    edge = bell(broad + 0.7 * patchy + 0.25 * step(90, 0, v) - 0.17, 0.03)
    tint = lay(tint, c((0.105, 0.100, 0.076)), edge * 0.14)
    soil = step(0.06, 0.50, fbm(q, 26, 5, seed=447) + 0.28 * step(60, 0, v) + 0.25 * hollow)
    tint = lay(tint, c(MUD) * (0.75 + 0.5 * speck)[:, None], soil * 0.46)
    # Black finger marks on the band.
    grease = step(0.12, 0.5, fbm(q, 12, 3, seed=449) + 0.45 * step(34, 12, v) - 0.2)
    tint = lay(tint, c((0.020, 0.018, 0.013)), grease * 0.55)
    index = np.ones_like(h)
    tint = lay(tint, c((0.026, 0.023, 0.017)), m["button"])
    tint = lay(tint, c((0.004, 0.004, 0.004)), m["hole"])
    rough = mix(rough, 0.40, m["button"])
    index = mix(index, PLAIN, m["button"])
    return tint.astype(F), pack(rough, index)
