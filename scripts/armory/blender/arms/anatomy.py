# The hand: joints, bind pose and the smooth volume under the glove.
#
# Canonical frame, shared with src/armory/arms.js: millimetres, origin at the
# wrist, x toward the middle knuckle, y toward the index side, z out of the
# palm. For a left hand this frame is right-handed; the right hand is its
# mirror image. Wrist, knuckles and hand axes are those of the Rocketbox
# skeleton; phalanges get the lengths of a real hand.
import math
import numpy as np
from .fields import F, bell, cone, ellipsoid, segment, sheet, smin, smax, step, unit

FINGERS = ("index", "middle", "ring", "pinky")
KNUCKLE = {
    "index": (94.0, 23.3, 5.0),
    "middle": (95.6, 0.0, 0.0),
    "ring": (90.2, -22.0, -0.7),
    "pinky": (80.6, -40.5, 5.0),
}
# Proximal, middle and distal phalanx; the last one ends at the finger tip.
LENGTH = {
    "index": (39.5, 23.5, 24.5),
    "middle": (44.0, 27.5, 25.5),
    "ring": (40.5, 26.0, 25.5),
    "pinky": (32.0, 18.5, 23.0),
    "thumb": (0.0, 32.5, 31.5),
}
# Natural flexion of each joint at rest, and sideways lean, in degrees.
REST = {
    "index": ((13.0, 11.0, 8.0), -1.5),
    "middle": ((17.5, 8.0, 8.0), -3.5),
    "ring": ((21.0, 7.0, 8.0), -3.5),
    "pinky": ((29.0, 5.0, 8.0), -4.0),
}
# A closing hand gathers its fingers toward the thumb: tilt of each flexion
# plane around the forward axis, in degrees.
GATHER = {"index": 5.0, "middle": 0.0, "ring": -5.0, "pinky": -11.0}
THUMB_BASE = (13.0, 21.0, 9.0)
THUMB_KNUCKLE = (47.5, 43.0, 29.0)
THUMB_DIR = (0.815, 0.24, 0.527)
THUMB_NAIL = (-0.3, 0.92, -0.25)

# The volume is modelled half closed: every pose of the game is then a small
# deformation of it. Curls are those of the runtime (radians past rest); the
# fingers are fanned out so that no two of them touch in the bakes.
BIND = {
    "index": (0.30, 0.42, 0.30),
    "middle": (0.46, 0.56, 0.36),
    "ring": (0.52, 0.60, 0.38),
    "pinky": (0.52, 0.58, 0.38),
    "thumb": (0.12, 0.1, 0.12, 0.3),
    "fan": {"index": 0.32, "middle": 0.08, "ring": -0.17, "pinky": -0.42},
}


def rotation(axis, angle):
    x, y, z = unit(axis)
    c, s = math.cos(angle), math.sin(angle)
    k = 1 - c
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s],
                     [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
                     [z * x * k - y * s, z * y * k + x * s, c + z * z * k]], F)


def flex_axis(name):
    """Axis whose negative rotation closes the finger (hand frame, at rest)."""
    if name == "thumb":
        d = unit(THUMB_DIR)
        nail = np.asarray(THUMB_NAIL, F)
        nail = unit(nail - d * (nail @ d))
        return np.cross(d, nail)
    a = math.radians(GATHER[name])
    return np.array([0, math.cos(a), math.sin(a)], F)


class Digit:
    """Joint positions and phalanx frames of one finger in a given pose."""

    def __init__(self, name, pose=None):
        self.name = name
        axis = flex_axis(name)
        zero = (0, 0, 0, 0)
        curls = (pose or {}).get(name, zero)
        fan = (pose or {}).get("fan", {}).get(name, 0.0)
        if name == "thumb":
            d = [unit(np.subtract(THUMB_KNUCKLE, THUMB_BASE)), unit(THUMB_DIR), unit(THUMB_DIR)]
            lengths = (float(np.linalg.norm(np.subtract(THUMB_KNUCKLE, THUMB_BASE))),) + LENGTH[name][1:]
            base = rotation((1, 0, 0), curls[0]) @ rotation((0, 0, 1), curls[1])
            turns = [base, rotation(axis, -curls[2]), rotation(axis, -curls[3])]
            joint = np.asarray(THUMB_BASE, F)
        else:
            flex, lean = REST[name]
            total = np.cumsum(np.radians(flex))
            side = rotation((0, 0, 1), math.radians(lean))
            d = [side @ rotation(axis, -a) @ np.array([1, 0, 0], F) for a in total]
            lengths = LENGTH[name]
            turns = [rotation(axis, -curls[0]) @ rotation((0, 0, 1), fan),
                     rotation(axis, -curls[1]), rotation(axis, -curls[2])]
            joint = np.asarray(KNUCKLE[name], F)
        self.lengths = lengths
        self.joints = [joint]
        self.turns = []
        self.dirs, self.lats, self.backs = [], [], []
        turn = np.eye(3, dtype=F)
        for k in range(3):
            turn = turn @ turns[k]
            along = unit(turn @ d[k])
            lat = turn @ axis
            lat = unit(lat - along * (lat @ along))
            self.turns.append(turn)
            self.dirs.append(along)
            self.lats.append(lat)
            self.backs.append(np.cross(lat, along))
            self.joints.append(self.joints[-1] + along * lengths[k])
        self.starts = [0.0, lengths[0], lengths[0] + lengths[1]]
        self.total = sum(lengths)


# ---------------------------------------------------------------- volume

FOREARM = (0.059, -0.037)  # slope of the forearm in y and z against x


def limb(x):
    """Centre of the forearm (y, z) behind the wrist: the elbow sits lower."""
    back = np.minimum(x, 0)
    return FOREARM[0] * back, 4.4 + FOREARM[1] * back


# Half-width of the bare fingers at MCP, mid, PIP, mid, DIP, mid, tip.
GIRTH = {
    "index": (11.2, 10.0, 10.2, 9.2, 8.9, 8.5, 7.9),
    "middle": (11.5, 10.3, 10.5, 9.5, 9.1, 8.7, 8.1),
    "ring": (10.9, 9.7, 9.9, 9.0, 8.6, 8.2, 7.7),
    "pinky": (9.8, 8.5, 8.7, 7.9, 7.6, 7.3, 6.9),
    "thumb": (13.4, 12.6, 11.6, 10.9, 11.1, 11.0, 9.6),
}


def curve(x, xs, ys):
    """Smooth interpolation through anchors (monotone Hermite)."""
    xs, ys = np.asarray(xs, F), np.asarray(ys, F)
    h = np.diff(xs)
    s = np.diff(ys) / h
    m = np.concatenate([[s[0]], np.where(s[:-1] * s[1:] > 0, 2 * s[:-1] * s[1:] / (s[:-1] + s[1:] + 1e-9), 0), [s[-1]]])
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(h) - 1)
    t = np.clip((x - xs[i]) / h[i], 0, 1)
    t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
            + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1]).astype(F)


def around(u, w, rho):
    """Cosine and sine around a finger, fading to zero at the caps' poles."""
    size = np.maximum(np.sqrt(u * u + w * w), 1e-4)
    fade = step(0.0, 0.55, size / np.maximum(rho, 1e-4)) / size
    return u * fade, w * fade


class Finger(Digit):
    """A digit with its girth: distances and surface coordinates."""

    def __init__(self, name, pose=None, cover=0.0):
        super().__init__(name, pose)
        self.cover = cover
        g = np.asarray(GIRTH[name], F)
        s = self.starts
        L = self.lengths
        self.tip = g[6]
        self.stations = [0, L[0] * 0.5, s[1], s[1] + L[1] * 0.5, s[2], s[2] + L[2] * 0.5, self.total - g[6]]
        self.girth = g
        if name == "thumb":
            # The metacarpal lies inside the palm: only its far half shows.
            self.stations[1] = L[0] * 0.55

    def radius(self, s, cos, sin):
        """Radius at station s, for a direction around the finger."""
        r = curve(s, self.stations, self.girth) + self.cover
        s1, s2 = self.starts[1], self.starts[2]
        back = np.maximum(cos, 0)
        belly = np.maximum(-cos, 0)
        # Fingers are a little wider than deep, flat over the last phalanx.
        r = r * (1 - 0.035 * (2 * cos * cos - 1) * step(self.stations[-1], self.stations[-1] - 5, s))
        end = self.stations[-1]
        r = r - 1.1 * back * back * step(s2 - 3, s2 + 7, s) * step(end, end - 4, s)
        # Fat pads between the creases of the palm side.
        L = self.lengths
        for a, b, h in ((0.12 * L[0], s1, 0.9), (s1, s2, 0.8), (s2, self.stations[-1], 1.1)):
            t = np.clip((s - a) / (b - a), 0, 1)
            r = r + h * belly * belly * np.sin(np.pi * t)
        # The heads of the phalanges under the skin of the back.
        r = r + 0.8 * back * back * (bell(s - s1, 5.0) + 0.45 * bell(s - s2, 3.6))
        return r

    def locate(self, p, phalanges=3):
        """(signed distance, station, cos, sin) against the nearest phalanx."""
        best = None
        out = []
        for k in range(phalanges):
            a = self.joints[k]
            b = self.joints[k + 1]
            if k == 2:
                b = b - self.dirs[k] * self.tip
            rho, t = segment(p, a, b)
            v = p - a - t[:, None] * (b - a)
            length = float(np.linalg.norm(b - a))
            s = self.starts[k] + t * length
            cos, sin = around(v @ self.backs[k], v @ self.lats[k], rho)
            d = rho - self.radius(s, cos, sin)
            out.append(d)
            if best is None:
                best = [d.copy(), s, cos, sin]
            else:
                near = d < best[0]
                for i, value in enumerate((d, s, cos, sin)):
                    best[i] = np.where(near, value, best[i])
        first = 1 if self.name == "thumb" else 0
        d = out[first]
        for k in range(first + 1, phalanges):
            d = smin(d, out[k], 1.6)
        return d, best[1], best[2], best[3]


class Hand:
    """Volume of the hand in the bind pose, `cover` mm thicker than bare."""

    def __init__(self, pose=BIND, cover=0.0):
        self.cover = cover
        self.fingers = {n: Finger(n, pose, cover) for n in FINGERS + ("thumb",)}

    def palm(self, p):
        c = self.cover
        th = self.fingers["thumb"]
        rays = {
            "index": ((16, 13, 3.6), 12.2, 11.6),
            "middle": ((14, 3, 2.4), 13.0, 12.0),
            "ring": ((14, -7, 2.8), 12.4, 11.4),
            "pinky": ((16, -15, 4.6), 11.6, 10.2),
        }
        d = None
        for name, (root, ra, rb) in rays.items():
            one = cone(p, root, np.asarray(KNUCKLE[name]) - (4, 0, 0), ra, rb)
            d = one if d is None else smin(d, one, 9.0)
        # Pads: under the knuckles, heel of the hand, ball of the thumb.
        d = smin(d, cone(p, (82, 21, 12.5), (71, -34, 14.5), 9.0, 8.0), 10.0)
        d = smin(d, cone(p, (20, -17, 12), (62, -36, 13), 12.0, 10.8), 11.0)
        d = smin(d, cone(p, (18, 15, 13), th.joints[1] * 0.94, 13.0, 12.4), 11.0)
        d = smin(d, ellipsoid(p, (37, 21, 21), (25, 14.5, 13.0)), 9.0)
        # First web: skin stretched from the thumb to the index.
        web = np.array([[52, 40, 27], [80, 27, 9], [44, 24, 9]], F)
        d = smin(d, sheet(p, web, 6.2), 8.0)
        return d - c

    def wrist(self, p):
        """Forearm end: an oval that widens slowly toward the elbow."""
        x = p[:, 0]
        t = np.clip(-x / 150, 0, 1)
        a = 27.0 + 13.0 * t + 1.4 * bell(x + 16, 9.0)
        b = 18.6 + 14.0 * t + 0.6 * bell(x + 16, 9.0)
        q = p[:, 1:] - np.stack(limb(x), 1)
        r = np.stack([a, b], 1) + self.cover
        k0 = np.sqrt(np.square(q / r).sum(1))
        k1 = np.sqrt(np.square(q / (r * r)).sum(1))
        d = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        return smax(d, x - 12, 10.0)

    def distance(self, p):
        """Union: fingers stay apart from each other, webs join the palm."""
        palm = smin(self.palm(p), self.wrist(p), 9.0)
        fingers = None
        for name in FINGERS:
            d = self.fingers[name].locate(p)[0]
            fingers = d if fingers is None else np.minimum(fingers, d)
        body = smin(palm, fingers, 6.5)
        th = self.fingers["thumb"].locate(p)[0]
        return smin(body, th, 9.0)

    def coordinates(self, p):
        """Nearest digit (0-3 fingers, 4 thumb), station, cos and sin."""
        best = None
        for i, name in enumerate(FINGERS + ("thumb",)):
            d, s, c, w = self.fingers[name].locate(p)
            if best is None:
                best = [d, np.zeros(len(p), np.int8), s, c, w]
                continue
            near = d < best[0]
            best[0] = np.where(near, d, best[0])
            best[1] = np.where(near, i, best[1]).astype(np.int8)
            for j, value in enumerate((s, c, w)):
                best[j + 2] = np.where(near, value, best[j + 2])
        return best
