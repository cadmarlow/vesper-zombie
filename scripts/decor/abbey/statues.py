# Statues: the hooded monk, the woman who weeps, the abbot on his tomb.
#
# Drapery is built the way a carver thinks: a mass, then each fold laid on it
# as a roll of its own, then five centuries of rain.
import math, random
import numpy as np
import clay
import forge as f
from church import arcade_front, climbing, table_edge
from relief import flat, hewn
from stone import M, done, gather, noise_at, stain, uv_box

NEEDS = ("church", "relief", "light", "bones", "portal", "carving", "joinery", "nave", "walls")
TAU = math.pi * 2


# ----------------------------------------------------------------- drapery
def taper(z, stations):
    """Half widths (x, y) of the figure at every height."""
    hs = [s[0] for s in stations]
    return np.interp(z, hs, [s[1] for s in stations]), np.interp(z, hs, [s[2] for s in stations])


def mass(p, stations, axis=lambda z: 0.0):
    """Body of elliptic sections; approximate distance."""
    z = p[..., 2]
    rx, ry = taper(z, stations)
    x, y = p[..., 0], p[..., 1] - axis(z)
    rho = np.hypot(x / rx, y / ry)
    d = (rho - 1) * np.minimum(rx, ry) * np.clip(np.hypot(x, y) / np.maximum(rho, 1e-4) / np.minimum(rx, ry), 1, 1.4)
    return np.maximum(d, np.maximum(stations[0][0] - z, z - stations[-1][0]))


def limbs(p, points, r0, r1):
    """Distance to a chain of capsules, thinner or thicker toward its end."""
    n = len(points) - 1
    d = None
    for i, (a, b) in enumerate(zip(points, points[1:])):
        e = clay.limb(p, a, b, r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n)
        d = e if d is None else np.minimum(d, e)
    return d


def roll(p, d, points, r0, r1, k=0.022):
    """One fold: a soft roll laid along points."""
    return clay.smin(d, limbs(p, points, r0, r1), k)


def skirt(p, d, stations, angles, top, r0, r1, rng, axis=lambda z: 0.0, sway=0.16, k=0.014, furrow=0.0):
    """Folds falling from a belt at height top. angles: degrees, or
    (degrees, start height) for the ones that begin lower. furrow: how deep
    the chisel went between two of them, at the hem."""
    folds = []
    for a in angles:
        a, start = a if isinstance(a, tuple) else (a, top)
        folds.append((math.radians(a), start, rng.uniform(-sway, sway)))

    def line(a, start, turn, out):
        pts = []
        for t in (0, 0.25, 0.5, 0.75, 1):
            z = start * (1 - t) + stations[0][0] * t
            rx, ry = (float(v) for v in taper(z, stations))
            b = a + turn * t * t
            pts.append((rx * out * math.cos(b), float(axis(z)) + ry * out * math.sin(b), z))
        return pts

    for a, start, turn in folds:
        d = roll(p, d, line(a, start, turn, 0.99), r0 * rng.uniform(0.7, 1.1), r1 * rng.uniform(0.75, 1.2), k)
    if furrow:
        folds.sort()
        for (a, s, t), (b, u, v) in zip(folds, folds[1:] + [(folds[0][0] + TAU, *folds[0][1:])]):
            d = clay.smax(d, -limbs(p, line((a + b) / 2, min(s, u) - 0.06, (t + v) / 2, 1.015), 0.002, furrow), 0.008)
    return d


def sleeve(p, elbow, wrist, r, hang, waves, seed):
    """Forearm in a wide monk's sleeve, the cloth hanging down from it to the
    open mouth at the wrist. hang: drop at the elbow and at the wrist."""
    a, b = np.array(elbow), np.array(wrist)
    long = math.hypot(b[0] - a[0], b[1] - a[1])
    ux, uy = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    x, y, z = p[..., 0] - a[0], p[..., 1] - a[1], p[..., 2]
    along = (x * ux + y * uy) / long
    t = np.clip(along, 0, 1)
    arm = a[2] + (b[2] - a[2]) * t
    low = np.clip((arm - z) / hang[1], 0, 1)
    off = x * -uy + y * ux + 0.014 * low * np.sin(waves * t + 2.2 * low + seed)
    sheet = np.abs(off) - (0.036 - 0.013 * low)
    foot = arm - hang[0] - (hang[1] - hang[0]) * t ** 1.4 + 0.012 * np.sin(waves * t + seed)
    sheet = clay.smax(sheet, np.maximum(np.maximum(along - 1.03, -along - 0.05) * long, np.maximum(foot - z, z - arm)), 0.012)
    d = clay.smin(clay.limb(p, elbow, wrist, r, r * 0.9), sheet, 0.03)
    # The mouth: a slit between two lips.
    return clay.smax(d, -np.maximum(np.abs(off) - 0.012 * (1 - 0.6 * low), np.maximum((0.9 - along) * long, np.maximum(foot + 0.07 - z, z - arm - 0.03))), 0.007)


def rain(p, seed, amount=1.0):
    """Erosion of a statue that stood outside: runnels, pits, lost skin."""
    runs = clay.noise3(p * np.array((34, 34, 2.2), dtype=np.float32), seed)
    pits = np.clip(clay.noise3(p * 46, seed + 1) - 0.45, 0, 1)
    bite = np.clip((clay.fbm(p * 4.2, 2, seed + 4) - 0.24) * 6, 0, 1)
    return amount * (0.0016 * runs + 0.008 * pits + 0.0065 * bite * (0.6 + clay.noise3(p * 24, seed + 6)) + 0.003 * clay.fbm(p * 11, 3, seed + 2))


def plinth(half, h, seed, triangles=190):
    def shape(p, d):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        out = np.maximum(np.abs(x) - half, np.abs(y) - half)
        t = (z + h / 2) / h
        return clay.smax(d, out + np.where(t > 0.32, 0.028 + 0.012 * np.cos(np.clip((t - 0.32) * 9, 0, math.pi)), 0) - 0.016 * (t > 0.86), 0.006)
    return hewn((half * 2, half * 2, h), (0, 0, h / 2), seed=seed, triangles=triangles, worn=1.2, shape=shape)


def lichen(c):
    """Damp and moss: up from the foot, and on whatever faces the sky."""
    return max(climbing(0.5, 0.75)(c), 0.75 * max(0, 1.7 * noise_at(c.x * 3.4 + 4, c.y * 3.4, c.z * 2.1) + 0.1))


def gloom(ob, dark):
    """Deepen the occlusion where dark(position) says so: a lamp held in front
    must not light the bottom of a hood that five centuries have blackened."""
    me = ob.data
    layer = me.color_attributes["Col"]
    k = [min(1.0, max(0.0, dark(v.co))) for v in me.vertices]
    for loop in me.loops:
        c = layer.data[loop.index].color
        q = k[loop.vertex_index]
        layer.data[loop.index].color = (c[0] * (1 - q), c[1] * (1 - q), c[2] + (1 - c[2]) * q, c[3])
    return ob


# -------------------------------------------------------------------- monk
def worn_face():
    """What the rain left of a face: sockets, a ridge, a mouth."""
    g = clay.Grid((-0.09, -0.2, 1.42), (0.09, 0.0, 1.69), 0.0056)
    p = g.p
    s = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], axis=-1)
    d = clay.blob(p, (0, -0.07, 1.562), (0.064, 0.074, 0.104))
    d = clay.smin(d, clay.blob(p, (0, -0.112, 1.482), (0.032, 0.034, 0.03)), 0.02)
    d = clay.smin(d, clay.limb(s, (0.0, -0.137, 1.59), (0.043, -0.118, 1.592), 0.013), 0.012)
    d = clay.smax(d, -clay.blob(s, (0.0265, -0.15, 1.563), (0.0195, 0.034, 0.0175), (0, 12, 0)), 0.007)
    d = clay.smax(d, -clay.blob(s, (0.056, -0.12, 1.512), (0.02, 0.03, 0.034)), 0.014)
    d = clay.smin(d, clay.limb(p, (0, -0.138, 1.572), (0.001, -0.153, 1.541), 0.0075, 0.0105), 0.008)
    d = clay.smax(d, -clay.limb(p, (-0.017, -0.143, 1.502), (0.019, -0.143, 1.499), 0.0075), 0.007)
    d = d + 0.0035 * clay.fbm(p * 30, 3, 4) + 0.012 * np.clip(clay.fbm(p * 15, 2, 9) - 0.3, 0, 1)
    return uv_box(clay.reduce(g.mesh(d, M("limestone")), 520, angle=70, spare=lambda co: co[:, 1] < -0.09))


def statue_monk():
    """Hands lost in the sleeves, head bowed, a hood too deep for the lamp."""
    random.seed("statue-monk")
    rng = random.Random(4)
    lean = lambda z: -0.055 * np.clip((z - 0.6) / 1.0, 0, 1) ** 1.6
    robe = [(0.0, 0.292, 0.245), (0.12, 0.27, 0.225), (0.45, 0.235, 0.195), (0.8, 0.205, 0.168), (1.0, 0.195, 0.158), (1.2, 0.215, 0.158), (1.36, 0.222, 0.145), (1.44, 0.165, 0.12), (1.52, 0.09, 0.09)]
    g = clay.Grid((-0.38, -0.4, -0.03), (0.38, 0.32, 1.81), 0.0088)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    s = np.stack([np.abs(x), y, z], axis=-1)
    d = mass(p, robe, lean)
    d = skirt(p, d, robe, [-90, (-68, 0.75), -48, (-25, 0.6), -4, 20, (41, 0.8), 63, 90, (113, 0.7), 136, 158, 184, (205, 0.66), 229, (-111, 0.68)], 0.95, 0.012, 0.037, rng, lean, furrow=0.021)
    # Arms folded, the left hand gone into the right sleeve.
    d = clay.smin(d, clay.limb(s, (0.185, -0.03, 1.34), (0.25, -0.085, 1.075), 0.073, 0.074), 0.035)
    d = clay.smin(d, sleeve(p, (0.258, -0.085, 1.06), (-0.05, -0.178, 1.08), 0.064, (0.1, 0.25), 15, 1.0), 0.014)
    d = np.minimum(d, sleeve(p, (-0.262, -0.095, 1.055), (0.095, -0.268, 1.115), 0.066, (0.1, 0.35), 19, 0.4))
    # Mantle over the shoulders.
    cape = [(1.12, 0.285, 0.21), (1.24, 0.275, 0.198), (1.36, 0.235, 0.17), (1.46, 0.15, 0.13), (1.56, 0.09, 0.1)]
    turn = np.arctan2(y, x)
    edge = 1.18 + 0.022 * np.sin(turn * 5 + 1) - 0.035 * np.clip(-y * 5, 0, 1) + 0.03 * np.clip(y * 5, 0, 1)
    mantle = np.maximum(mass(p, cape, lean), edge - z)
    mantle = skirt(p, mantle, cape, [-90, -58, -30, -2, 28, 60, 92, 120, 152, 181, 211, 238], 1.45, 0.012, 0.022, rng, lean, 0.05, furrow=0.012)
    mantle = np.maximum(mantle, edge - z - 0.012)
    d = clay.smin(d, mantle, 0.006)
    # Hood: a deep shell with a peak, a point falling back, a slack collar.
    hood = clay.blob(p, (0, -0.085, 1.588), (0.124, 0.165, 0.168), (14, 0, 0))
    hood = clay.smin(hood, clay.limb(p, (0, -0.17, 1.738), (0, 0.0, 1.69), 0.028, 0.045), 0.05)
    hood = clay.smin(hood, clay.limb(p, (0, 0.01, 1.64), (0, 0.13, 1.47), 0.07, 0.03), 0.06)
    hood = clay.smin(hood, clay.limb(p, (0, -0.02, 1.5), (0, -0.05, 1.42), 0.115, 0.135), 0.04)
    for a in (0.35, 0.8, 1.25):
        hood = clay.smin(hood, clay.limb(s, (0.115 * math.sin(a), -0.09, 1.6 + 0.13 * math.cos(a)), (0.09 * math.sin(a), 0.05, 1.49 + 0.08 * math.cos(a)), 0.012, 0.018), 0.02)
    d = clay.smin(d, hood, 0.012)
    for r, q in ((0.021, 0.0), (0.017, 0.055), (0.013, 0.105)):
        d = roll(s, d, [(0.1 + q * 0.3, 0.05, 1.46 - q * 0.8), (0.132 + q * 0.3, -0.03, 1.455 - q * 0.9), (0.105 + q * 0.3, -0.125 - q * 0.1, 1.425 - q), (0.0, -0.182 - q * 0.12, 1.383 - q * 1.15)], r * 0.6, r * 1.15, 0.014)
    # The opening faces a little down: its peak throws the shadow.
    lip = -0.226 - 0.34 * (z - 1.58)
    shell = np.interp(z, [1.41, 1.44, 1.49, 1.54, 1.59, 1.64, 1.69, 1.73, 1.758], [-0.01, 0.062, 0.095, 0.107, 0.104, 0.086, 0.058, 0.029, -0.01])
    d = clay.smin(d, np.maximum(np.abs(x) - shell, np.maximum(lip - 0.012 - y, y + 0.04)), 0.03)
    wide = np.interp(z, [1.425, 1.445, 1.49, 1.54, 1.59, 1.64, 1.685, 1.712], [-0.01, 0.036, 0.066, 0.078, 0.075, 0.056, 0.027, -0.01])
    hollow = np.maximum(np.abs(x) - wide * np.interp(y, [-0.24, -0.1, -0.03], [1.0, 0.96, 0.6]), y + 0.02)
    rim = np.maximum(np.abs(np.abs(x) - wide - 0.006) - 0.0135, np.abs(y - lip) - 0.022)
    d = clay.smin(d, np.where((z > 1.43) & (z < 1.722), rim, 9), 0.014)
    d = clay.smax(d, np.where(z > 1.43, lip - 0.02 - y, -9), 0.01)
    d = clay.smax(d, -np.where(y < 0, hollow, 9), 0.008)
    # Cord with its knots, falling on one side.
    ring = np.hypot(np.maximum(mass(p, robe, lean) - 0.006, -0.02), z - 0.93) - 0.0125
    d = clay.smin(d, ring, 0.006)
    d = roll(p, d, [(0.135, -0.149, 0.935), (0.137, -0.148, 0.8), (0.134, -0.159, 0.6), (0.133, -0.17, 0.42)], 0.0125, 0.0135, 0.006)
    for h in (0.8, 0.62, 0.44):
        d = clay.smin(d, clay.ball(p, (0.135, -0.151 - 0.05 * (0.8 - h), h), 0.021), 0.006)
    # Toes under the hem.
    for q in (-0.085, 0.1):
        d = clay.smin(d, clay.blob(p, (q, -0.235, 0.028), (0.05, 0.085, 0.034)), 0.01)
    # A shell of stone broken off the mantle.
    d = clay.smax(d, -(clay.blob(p, (0.26, -0.1, 1.3), (0.1, 0.12, 0.09)) + 0.03 * clay.fbm(p * 12, 2, 3)), 0.006)
    d = np.maximum(d + rain(p, 6.0), 0.002 - z)
    figure = uv_box(clay.reduce(g.mesh(d, M("limestone")), 4500, angle=60, spare=lambda co: (co[:, 2] > 0.78) & (co[:, 1] < 0.02)))
    parts = [f.place(q, (0, 0.02, 0.235)) for q in (figure, worn_face())] + [plinth(0.33, 0.24, 3.0)]
    ob = gather(parts)
    stain(ob, lichen)
    ob = done(ob, "statue-monk", ao=0.3, dirt=0.9)

    def deep(c):
        h = c.z - 0.235
        behind = c.y - 0.02 - (-0.226 - 0.34 * (h - 1.58))
        return 0.0 if h < 1.43 or h > 1.73 or abs(c.x) > 0.088 or c.y > 0.02 else 0.86 * min(1.0, max(0.0, (behind - 0.012) / 0.06))

    return gloom(ob, deep)


# ----------------------------------------------------------- weeping woman
def hands():
    """Both hands pressed on the face, sculpted finer than the rest."""
    g = clay.Grid((-0.125, -0.3, 1.24), (0.125, -0.13, 1.6), 0.0048)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    # The two hands do not meet quite level.
    s = np.stack([np.abs(x), y, z - np.where(x > 0, 0.0, 0.011)], axis=-1)
    d = limbs(s, [(0.115, -0.19, 1.25), (0.071, -0.228, 1.352), (0.052, -0.238, 1.39)], 0.034, 0.024)
    d = clay.smin(d, clay.blob(s, (0.041, -0.243, 1.428), (0.034, 0.0165, 0.047), (6, 0, 0)), 0.014)
    for x0, x1, tall in ((0.0125, 0.0095, 0.062), (0.0315, 0.0285, 0.081), (0.0505, 0.0465, 0.088), (0.069, 0.0635, 0.077)):
        root, tip = (x0, -0.246, 1.455), (x1, -0.226, 1.458 + tall)
        d = roll(s, d, [root, ((x0 + x1) / 2, -0.2545, 1.458 + tall * 0.5), tip], 0.0098, 0.0072, 0.004)
    d = roll(s, d, [(0.066, -0.236, 1.405), (0.084, -0.226, 1.438), (0.086, -0.205, 1.476)], 0.0125, 0.0085, 0.008)
    # Two fingers broken at the joint, the rest gnawed.
    d = clay.smax(d, -clay.blob(p, (0.05, -0.245, 1.54), (0.016, 0.03, 0.024), (0, 18, 0)), 0.003)
    d = clay.smax(d, -clay.blob(p, (-0.011, -0.25, 1.54), (0.012, 0.03, 0.02), (0, -12, 0)), 0.003)
    d = d + 0.0016 * clay.fbm(p * 45, 3, 3) + 0.006 * np.clip(clay.fbm(p * 22, 2, 9) - 0.3, 0, 1)
    return uv_box(clay.reduce(g.mesh(d, M("limestone")), 1250, angle=70, spare=lambda co: co[:, 2] > 1.4))


def statue_virgin():
    """A mourner under her veil, both hands over her face."""
    random.seed("statue-virgin")
    rng = random.Random(9)
    lean = lambda z: -0.075 * np.clip((z - 0.7) / 0.85, 0, 1) ** 1.7
    robe = [(0.0, 0.272, 0.235), (0.14, 0.245, 0.212), (0.5, 0.2, 0.172), (0.85, 0.168, 0.142), (1.0, 0.148, 0.124), (1.12, 0.156, 0.126), (1.26, 0.168, 0.118), (1.34, 0.125, 0.1), (1.42, 0.07, 0.075)]
    g = clay.Grid((-0.36, -0.39, -0.03), (0.36, 0.33, 1.72), 0.0086)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    s = np.stack([np.abs(x), y, z], axis=-1)
    d = mass(p, robe, lean)
    d = skirt(p, d, robe, [-90, (-70, 0.8), -52, (-34, 0.55), -16, (4, 0.6), (-108, 0.62), -126, (-146, 0.7), -164, (176, 0.5)], 0.98, 0.01, 0.035, rng, lean, furrow=0.02)
    # Bodice gathered into the high belt.
    for q in (-0.075, -0.045, -0.014, 0.018, 0.05, 0.08):
        top = 1.27 - 1.2 * abs(q)
        ry = [float(taper(h, robe)[1]) * math.sqrt(1 - (w / float(taper(h, robe)[0])) ** 2) for h, w in ((top, q * 1.5), (1.14, q * 1.25), (1.0, q))]
        d = roll(p, d, [(q * 1.5, float(lean(top)) - ry[0], top), (q * 1.25, float(lean(1.14)) - ry[1], 1.14), (q, float(lean(1.0)) - ry[2], 1.0)], 0.006, 0.0105, 0.009)
    belt = np.hypot(np.maximum(mass(p, robe, lean) - 0.007, -0.02), (z - 0.985) * 0.7) - 0.0115
    d = clay.smin(d, belt, 0.005)
    # One knee pushes through the cloth.
    d = clay.smin(d, clay.limb(p, (0.08, -0.1, 0.72), (0.085, -0.178, 0.46), 0.072, 0.064), 0.05)
    # Bowed head, forearms raised.
    d = clay.smin(d, clay.blob(p, (0, -0.115, 1.505), (0.078, 0.095, 0.108), (16, 0, 0)), 0.02)
    d = clay.smin(d, clay.limb(p, (0, -0.02, 1.33), (0, -0.08, 1.45), 0.052, 0.05), 0.03)
    d = clay.smin(d, clay.limb(s, (0.155, -0.04, 1.27), (0.188, -0.135, 1.075), 0.055, 0.054), 0.03)
    d = clay.smin(d, clay.limb(s, (0.188, -0.135, 1.075), (0.092, -0.215, 1.3), 0.053, 0.043), 0.02)
    # Wide sleeves slipping back to the elbows, a slack fold at the wrist.
    for a, b in (((0.15, -0.17, 1.13), (0.14, -0.15, 0.92)), ((0.17, -0.12, 1.1), (0.185, -0.1, 0.86)), ((0.125, -0.2, 1.22), (0.15, -0.178, 1.0))):
        d = clay.smin(d, clay.limb(s, a, b, 0.034, 0.019), 0.014)
    for t in (0.0, 0.33, 0.62):
        a = np.array((0.092, -0.215, 1.3)) * (1 - t) + np.array((0.188, -0.135, 1.075)) * t
        d = roll(s, d, [a + (0.03, 0.03, 0.03), a + (-0.012, -0.044, -0.006), a + (-0.04, 0.012, -0.034)], 0.0125, 0.0125, 0.01)
    # Veil: over the head, open on the hands, down to the knees at the back.
    veil = [(0.42, 0.262, 0.225), (0.7, 0.248, 0.206), (1.0, 0.232, 0.186), (1.2, 0.226, 0.172), (1.31, 0.198, 0.158), (1.41, 0.137, 0.152), (1.5, 0.117, 0.162), (1.585, 0.098, 0.15), (1.635, 0.062, 0.105), (1.665, 0.014, 0.03)]
    over = lambda h: lean(h) * 1.12 + 0.012
    gap = np.interp(z, [0.4, 0.8, 1.1, 1.3, 1.42, 1.52, 1.555, 1.585], [0.215, 0.18, 0.145, 0.112, 0.094, 0.084, 0.06, -0.03]) + 0.008 * np.sin(z * 17)
    front = np.where(y < over(z) + 0.01, gap - np.abs(x), -0.2)
    low = 0.5 + 0.26 * np.clip(-y * 5 + 0.4, 0, 1) + 0.03 * np.sin(np.arctan2(y, x) * 6)
    cloth = clay.smax(np.maximum(mass(p, veil, over), low - z), front, 0.014)
    folds = []
    for a in (-6, 12, 32, 51, 70, 90, 111, 129, 148, 168, 186):
        turn = rng.uniform(-0.1, 0.1)
        folds.append((math.radians(a), turn))

    def fall(b, out):
        pts = []
        for t in (0, 0.2, 0.4, 0.6, 0.8, 1):
            h = 1.6 * (1 - t) + 0.5 * t
            rx, ry = (float(v) for v in taper(h, veil))
            pts.append((rx * out * math.cos(b(t)), float(over(h)) + ry * out * math.sin(b(t)), h))
        return pts

    for a, turn in folds:
        cloth = roll(p, cloth, fall(lambda t: a + turn * t, 1.0), 0.005, 0.025 * rng.uniform(0.7, 1.2), 0.014)
    for (a, t0), (b, t1) in zip(folds, folds[1:]):
        cloth = clay.smax(cloth, -limbs(p, fall(lambda t: (a + b) / 2 + (t0 + t1) / 2 * t, 1.02), 0.001, 0.017), 0.008)
    cloth = np.maximum(cloth, low - z - 0.006)
    # Its front edges fall in a zigzag, the hem turning over itself.
    zig = gap + 0.012 + 0.014 * np.abs(((z * 5.2) % 1) * 2 - 1) * np.clip((1.3 - z) * 3, 0, 1)
    edge = np.where((y < over(z)) & (z > low) & (z < 1.59), np.hypot(np.abs(x) - zig, np.maximum(np.abs(mass(p, veil, over) + 0.004), 0)) - 0.0145, 9)
    d = np.minimum(d, clay.smin(cloth, edge, 0.01))
    # Time: an arm of the veil gone.
    d = clay.smax(d, -(clay.blob(p, (-0.24, -0.05, 0.86), (0.075, 0.1, 0.15)) + 0.03 * clay.fbm(p * 11, 2, 3)), 0.006)
    d = np.maximum(d + rain(p, 15.0, 0.85), 0.002 - z)
    figure = uv_box(clay.reduce(g.mesh(d, M("limestone")), 4100, angle=60, spare=lambda co: (co[:, 2] > 0.95) & (co[:, 1] < 0.0)))
    parts = [f.place(q, (0, 0.03, 0.315)) for q in (figure, hands())] + [plinth(0.31, 0.32, 8.0)]
    ob = gather(parts)
    # Black runs under the hands: it does look like weeping.
    stain(ob, lambda c: 1.1 * max(0, 1 - abs(abs(c.x) - 0.045 + 0.012 * math.sin(c.z * 14)) / 0.034) * max(0, min(1, (c.z - 0.86) / 0.5)) * (c.y < -0.09) * (c.z < 1.74))
    stain(ob, lichen)
    ob = done(ob, "statue-virgin", ao=0.3, dirt=0.9)
    # Between the hands and the veil the lamp finds nothing.
    return gloom(ob, lambda c: 0.75 * (abs(c.x) < 0.1) * (1.7 < c.z < 1.9) * min(1.0, max(0.0, (c.y + 0.19) / 0.05)) * (c.y < 0.0))


# ------------------------------------------------------------------- tomb
def recumbent():
    """The abbot at rest, z = 0 on the lid, head toward +Y."""
    g = clay.Grid((-0.35, -1.09, -0.02), (0.35, 1.08, 0.42), 0.0098)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    s = np.stack([np.abs(x), y, z], axis=-1)
    d = clay.slabbox(p, (0, 0.74, 0.05), (0.215, 0.15, 0.055), 0.045) + 0.012 * np.exp(-(x / 0.13) ** 2 - ((y - 0.74) / 0.1) ** 2)
    for e in (-1, 1):
        for h in (0.6, 0.88):
            d = clay.smin(d, clay.ball(p, (e * 0.215, h, 0.045), 0.026), 0.012)
    # Trunk under the chasuble, legs under the alb.
    d = clay.smin(d, clay.blob(p, (0, 0.36, 0.1), (0.205, 0.31, 0.128)), 0.02)
    d = clay.smin(d, clay.blob(p, (0, 0.02, 0.1), (0.182, 0.34, 0.112)), 0.06)
    d = clay.smin(d, clay.limb(s, (0.075, 0.0, 0.095), (0.07, -0.84, 0.085), 0.098, 0.074), 0.05)
    hem = np.maximum(clay.slabbox(p, (0, -0.45, 0.055), (0.2, 0.42, 0.06), 0.05), -0.87 - y)
    d = clay.smin(d, hem, 0.04)
    for k, u in enumerate((-0.17, -0.12, -0.065, -0.012, 0.045, 0.098, 0.15)):
        lift = 0.165 * math.sqrt(max(0.05, 1 - (u / 0.21) ** 2))
        d = roll(p, d, [(u * 0.7, -0.08, lift * 1.12 + 0.02), (u * 0.95 + 0.006 * math.sin(k * 2.1), -0.45, lift + 0.004), (u * 1.12, -0.86, lift - 0.004)], 0.006, 0.0185, 0.018)
    for k in range(6):
        # Nested folds of the chasuble, one V under the other.
        v = 0.36 - 0.095 * k
        for e in (-1, 1):
            d = roll(p, d, [(0.0, v - 0.09, 0.224 - 0.007 * k), (e * 0.09, v, 0.212 - 0.006 * k), (e * 0.185, v + 0.16, 0.12)], 0.0105, 0.008, 0.012)
    d = clay.smin(d, np.maximum(np.abs(clay.blob(p, (0, 0.03, 0.1), (0.195, 0.4, 0.128))) - 0.009, np.maximum(y + 0.08 + 1.6 * np.abs(x) ** 1.5 - 0.0, -0.31 - y + 1.9 * np.abs(x) ** 1.6)), 0.01)
    # Arms, and the hands that lost their fingers.
    d = clay.smin(d, clay.limb(s, (0.2, 0.5, 0.1), (0.228, 0.2, 0.095), 0.066, 0.062), 0.03)
    d = clay.smin(d, clay.limb(s, (0.228, 0.2, 0.095), (0.035, 0.235, 0.262), 0.055, 0.037), 0.025)
    d = clay.smin(d, clay.limb(s, (0.014, 0.245, 0.262), (0.011, 0.36, 0.345), 0.022, 0.0155), 0.01)
    # Head and mitre; the face was hammered flat.
    d = clay.smin(d, clay.limb(p, (0, 0.54, 0.13), (0, 0.63, 0.155), 0.062, 0.056), 0.02)
    d = clay.smin(d, clay.blob(p, (0, 0.705, 0.182), (0.079, 0.112, 0.094)), 0.014)
    d = clay.smin(d, clay.limb(p, (0, 0.69, 0.268), (0, 0.655, 0.281), 0.012, 0.015), 0.012)
    for e in (-1, 1):
        d = clay.smax(d, -clay.blob(p, (e * 0.031, 0.712, 0.272), (0.02, 0.014, 0.014)), 0.01)
        d = clay.smin(d, clay.limb(p, (e * 0.012, 0.73, 0.268), (e * 0.052, 0.727, 0.252), 0.0085), 0.008)
    d = clay.smax(d, -clay.limb(p, (-0.022, 0.628, 0.268), (0.022, 0.628, 0.268), 0.0055), 0.006)
    mitre = flat(x, y, [(-0.092, 0.755), (0.092, 0.755), (0.112, 0.89), (0.0, 1.04), (-0.112, 0.89)])
    d = clay.smin(d, np.maximum(mitre, np.abs(z - 0.17 + 0.25 * (y - 0.76)) - 0.088 + 0.22 * np.clip(y - 0.8, 0, 1)), 0.012)
    d = clay.smin(d, np.maximum(np.abs(y - 0.775) - 0.017, clay.blob(p, (0, 0.77, 0.17), (0.106, 0.2, 0.112))), 0.005)
    # Feet on a little lion.
    for e in (-1, 1):
        d = clay.smin(d, clay.limb(p, (e * 0.068, -0.88, 0.075), (e * 0.085, -0.93, 0.185), 0.05, 0.036), 0.02)
    d = clay.smin(d, clay.blob(p, (-0.02, -1.0, 0.075), (0.19, 0.072, 0.078)), 0.012)
    d = clay.smin(d, clay.ball(p, (0.165, -1.01, 0.115), 0.062), 0.02)
    d = clay.smin(d, clay.blob(p, (0.215, -1.02, 0.095), (0.035, 0.034, 0.028)), 0.015)
    d = d - 0.004 * np.cos(p[..., 0] * 120) * np.exp(-(((x - 0.13) / 0.06) ** 2 + ((y + 1.0) / 0.08) ** 2))
    # Crosier along his left side, snapped below the crook.
    staff = np.minimum(clay.limb(p, (0.262, -0.82, 0.012), (0.251, 0.1, 0.015), 0.0165), clay.limb(p, (0.25, 0.135, 0.034), (0.245, 0.56, 0.06), 0.0165))
    d = clay.smin(d, np.maximum(staff, 0.018 - np.abs(y - 0.12 - 0.3 * (x - 0.25))), 0.008)
    curl = np.hypot(np.hypot(x - 0.262, y - 0.66) - 0.052, z - 0.06) - 0.0165
    d = clay.smin(d, clay.smin(curl, clay.ball(p, (0.262, 0.66, 0.06), 0.024), 0.008), 0.008)
    d = np.maximum(d, -z - 0.012)
    hurt = clay.smax(d, -(clay.blob(p, (0.0, 0.4, 0.4), (0.06, 0.07, 0.065)) + 0.02 * clay.fbm(p * 18, 2, 5)), 0.004)
    hurt = clay.smax(hurt, -(clay.blob(p, (0.03, 0.665, 0.305), (0.045, 0.04, 0.03)) + 0.012 * clay.fbm(p * 26, 2, 7)), 0.004)
    hurt = clay.smax(hurt, -(clay.blob(p, (-0.13, 0.93, 0.18), (0.06, 0.07, 0.08)) + 0.02 * clay.fbm(p * 15, 2, 8)), 0.004)
    return uv_box(clay.reduce(g.mesh(hurt + 0.6 * rain(p[..., [0, 2, 1]], 22.0), M("limestone")), 2900, angle=60, spare=lambda co: co[:, 1] > 0.18))


def effigy():
    """Tomb of an abbot: a chest with its mourners, the dead man on the lid."""
    random.seed("effigy")
    parts = []
    mourner = lambda i: dict(halo=False, headless=random.random() < 0.3, turn=random.uniform(-28, 28), tall=random.uniform(0.76, 0.84))
    for side, turn in ((1, 90), (-1, -90)):
        o = arcade_front(1.98, 0.58, 6, mourner, 1350, seed=20.0 + side, thick=0.15, foot=0.075)
        parts.append(f.place(o, (side * 0.385, 0, 0.11), (0, 0, turn)))
    for side, turn in ((-1, 0), (1, 180)):
        o = arcade_front(0.77, 0.58, 2, mourner, 480, seed=30.0 + side, thick=0.15, foot=0.075)
        parts.append(f.place(o, (0, side * 1.0, 0.11), (0, 0, turn)))
    parts.append(hewn((0.93, 2.18, 0.12), (0, 0, 0.06), seed=41.0, triangles=260))
    parts.append(hewn((0.95, 2.2, 0.11), (0.012, 0.0, 0.735), (0, 0, 0.7), seed=43.0, triangles=420, shape=table_edge((0.475, 1.1, 0.055), 0.05, 0.035)))
    parts.append(f.place(recumbent(), (0.012, 0, 0.785), (0, 0, 0.7)))
    ob = gather(parts)
    stain(ob, lambda c: max(climbing(0.35)(c), 0.6 * max(0, 1.6 * noise_at(c.x * 2.6 + 9, c.y * 2.6, c.z * 2.6))))
    return done(ob, "effigy", ao=0.35, dirt=0.9)


PROPS = {
    "statue-monk": statue_monk,
    "statue-virgin": statue_virgin,
    "effigy": effigy,
}
