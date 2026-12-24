# Field watch on the left wrist: a scuffed resin case with a liquid crystal
# display, worn on the back of the arm. Its own axes: u toward the hand, v
# toward the thumb (six o'clock), w out of the wrist.
import math
import numpy as np
from .anatomy import BIND, Hand, limb
from .fields import F, bell, fbm, noise, smax, smin, step, unit
from .glove import edge

AT = -49.0                    # x of its centre
MID, AXIS = (float(c) for c in limb(AT))  # centre of the arm there (y, z)
BACK = AXIS - 23.0            # z of the skin under it
HALF, CORNER = (15.5, 18.5), 6.0
TOP = 10.2                    # height of the bezel
GLASS = (10.8, 9.0, 2.0)      # half sizes and corner of the crystal
SINK = 1.3                    # depth of the crystal under the bezel
SCREWS = (11.6, 14.0)
STRAP = 3.1                   # how far the strap stands off the skin
SEGMENTS = {
    "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc",
    "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg",
    "A": "abcefg", "S": "afgcd",
}


def panel(u, v, half_u, half_v, corner):
    """Distance to a rounded rectangle."""
    a, b = np.abs(u) - half_u + corner, np.abs(v) - half_v + corner
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - corner


def slab(d, w, low, high, r):
    """A flat shape given height, with rounded edges."""
    z = np.abs(w - (low + high) / 2) - (high - low) / 2
    a, b = d + r, z + r
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


class Watch:
    def __init__(self):
        self.hand = Hand(BIND, 0.0)

    def local(self, p):
        return p[:, 0] - AT, p[:, 1] - MID, BACK - p[:, 2]

    def width(self, v, w):
        """Half width of the strap: it narrows on its way under the wrist."""
        return np.interp(-w, (-4, 30, 48), (11.2, 9.2, 8.4)).astype(F)

    def distance(self, p):
        u, v, w = self.local(p)
        plan = panel(u, v, *HALF, CORNER)
        case = slab(plan, w, -1.0, TOP, 1.3)
        case = smax(case, 0.62 * plan + 0.78 * (w - TOP + 2.6), 1.0)
        # Guards on both sides, and the four pushers between them.
        for at in (-9.0, 9.0):
            push = np.hypot(v - at, w - 5.0) - 2.1
            case = smin(case, smax(push, np.abs(u) - HALF[0] - 1.1, 0.5), 0.35)
        case = smax(case, -smax(panel(u, v, *GLASS), TOP - SINK - w, 0.25), 0.3)
        skin = self.hand.wrist(p)
        band = smax(np.abs(skin - STRAP / 2 - 0.1) - STRAP / 2, np.abs(u) - self.width(v, w), 0.9)
        return smin(band, case, 1.6)

    def around(self, p):
        """Length along the strap from the middle of the case."""
        turn = np.arctan2(p[:, 1] - MID, AXIS - p[:, 2])
        return turn * 28.5

    def relief(self, p, n):
        u, v, w = self.local(p)
        arc = self.around(p)
        top = step(0.6, 0.85, -n[:, 2]) * step(TOP - 4, TOP - 2, w)
        glass = panel(u, v, *GLASS)
        inside = step(0.05, -0.15, glass) * step(0.8, 0.95, -n[:, 2])
        case = step(-1, 1, w - 3.2) * step(HALF[1] + 1.5, HALF[1] - 0.5, np.abs(v))
        h = 0.05 * fbm(p, 1.4, 2, seed=501) * (1 - inside)
        # Line around the crystal, sunk screws with a cross slot.
        h = h - 0.30 * top * bell(glass - 1.5, 0.22)
        a, b = np.abs(u) - SCREWS[0] * 0.98, np.abs(v) - SCREWS[1]
        r = np.hypot(a, b)
        screw = top * step(1.75, 1.6, r)
        h = h - 0.45 * top * bell(r - 1.72, 0.18) - 0.12 * screw
        slot = np.minimum(np.abs(a * 0.9 + b * 0.44), np.abs(b * 0.9 - a * 0.44))
        h = h - 0.42 * screw * step(0.32, 0.18, slot) * step(1.35, 1.1, r)
        # Strap: ribs next to the case, a channel, holes, two keepers.
        strap = 1 - case
        far = np.abs(arc)
        ribs = strap * step(20, 21.5, far) * step(37, 35, far) * step(8.6, 7.8, np.abs(u))
        h = h - 0.75 * ribs * step(0.15, 0.7, np.cos((far - 21) * 2 * math.pi / 3.6))
        run = strap * step(39, 41, far)
        h = h - 0.5 * run * step(5.2, 4.6, np.abs(u)) * step(3.4, 4.0, np.abs(u))
        near = (far + 2.6) % 5.2 - 2.6
        h = h - 0.9 * run * step(1.15, 0.85, np.hypot(near, u))
        for at, wide in ((62.0, 3.0), (74.0, 3.0)):
            h = h + strap * 1.25 * edge(wide - np.abs(arc - at), 0.8)
        # Dings along the bezel.
        nick = np.clip(fbm(p, 2.4, 3, seed=503) - 0.34, 0, 1) * bell(w - TOP + 1.2, 1.3) * (1 - inside)
        h = h - 0.9 * nick
        crack = self.cracks(u, v) * inside
        h = h - 0.10 * crack
        return h, dict(glass=inside, screw=screw, crack=crack, top=top, nick=np.clip(nick * 4, 0, 1))

    def cracks(self, u, v):
        """Two long cracks from one corner of the crystal and a short branch."""
        out = np.zeros_like(u)
        for x, y, angle, bend, reach in ((-10.4, -5.2, 0.34, 0.012, 19.0), (-8.0, -8.6, 1.22, -0.020, 12.0),
                                         (-1.6, -1.6, 0.95, 0.03, 8.0)):
            a, b = u - x, v - y
            along = a * math.cos(angle) + b * math.sin(angle)
            off = -a * math.sin(angle) + b * math.cos(angle) - bend * along * along
            off = off + 0.5 * noise(np.stack([along, 0 * u, 0 * u], 1), 2.6, int(reach))
            thin = 0.11 * step(reach, 0, along) + 0.03
            out = np.maximum(out, step(thin, 0.4 * thin, np.abs(off)) * step(0, 0.4, along) * step(reach, reach - 5, along))
        return out

    def display(self, u, v):
        """Print and segments of the dial: (window, ink, line)."""
        y = -v
        window = step(0.05, -0.1, panel(u, y + 0.6, 9.0, 4.9, 0.8))
        ink = np.zeros_like(u)
        for text, x, base, high, wide, thick in (("03", -6.8, -1.3, 5.6, 2.45, 0.60), ("17", 0.3, -1.3, 5.6, 2.45, 0.60),
                                                 ("42", 6.5, -3.0, 2.2, 1.0, 0.30), ("SA", -7.2, 3.0, 1.9, 1.1, 0.30),
                                                 ("13", 6.2, 3.0, 1.9, 1.1, 0.30)):
            for i, digit in enumerate(text):
                at = x + i * wide * 1.42
                ink = np.maximum(ink, segments(u - at, y - base, wide, high, thick, digit))
        dots = np.minimum(np.hypot(u + 1.45, y + 0.2), np.hypot(u + 1.45, y + 2.4))
        ink = np.maximum(ink, step(0.42, 0.3, dots))
        frame = np.abs(panel(u, y + 0.6, 9.75, 5.7, 1.1))
        line = step(0.22, 0.10, frame)
        line = np.maximum(line, step(0.2, 0.1, np.abs(y - 7.0)) * step(6.5, 6.2, np.abs(u)))
        return window, ink * window, line


def segments(x, y, wide, high, thick, digit):
    """One seven-segment figure centred on the origin."""
    w, q = wide / 2, high / 4
    bars = {
        "a": (0, 2 * q, w, 0), "d": (0, -2 * q, w, 0), "g": (0, 0, w, 0),
        "f": (-w, q, 0, q), "b": (w, q, 0, q), "e": (-w, -q, 0, q), "c": (w, -q, 0, q),
    }
    # Slanted like every cheap display.
    x = x - 0.07 * y
    out = np.zeros_like(x)
    for name in SEGMENTS[digit]:
        cx, cy, lx, ly = bars[name]
        a, b = np.abs(x - cx), np.abs(y - cy)
        # Pointed ends that leave a hairline between two bars.
        d = np.maximum(b - thick / 2, a + b - lx) if lx else np.maximum(a - thick / 2, a + b - ly)
        out = np.maximum(out, step(0.05, -0.06, d))
    return out


# ------------------------------------------------------------- game mesh


def outline(half_u, half_v, corner, shift=0.0, steps=4):
    """Sixteen points around a rounded rectangle, u toward v."""
    out = []
    for k, (su, sv) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(steps):
            a = (k + i / (steps - 1)) * math.pi / 2
            out.append((su * (half_u - corner) + corner * math.cos(a), sv * (half_v - corner) + corner * math.sin(a) + shift))
    return np.array(out, F)


def low_mesh():
    """Points, faces and flat coordinates (mm) of every corner. Pieces that
    meet at a sharp edge do not share points, so that each keeps its normals."""
    points, faces, flat = [], [], []

    def piece(p, f, t):
        # (u, v, w) is a mirrored frame of the hand: turn the faces around.
        base = len(points)
        points.extend(np.asarray(p, F).tolist())
        faces.extend([[i + base for i in q[::-1]] for q in f])
        flat.extend(q[::-1] for q in t)

    def world(ring, w):
        return [(AT + u, MID + v, BACK - w) for u, v in ring]

    def strip(rings, shift, planar):
        n = len(rings[0][0])
        p = [q for ring, w in rings for q in world(ring, w)]
        f, t = [], []
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([rings[0][0], rings[0][0][:1]]), axis=0), axis=1))])
        for r in range(len(rings) - 1):
            for i in range(n):
                j = (i + 1) % n
                f.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
                if planar:
                    t.append([(rings[a][0][b][0] + shift, rings[a][0][b][1]) for a, b in ((r, i), (r, j), (r + 1, j), (r + 1, i))])
                else:
                    t.append([(run[i] + shift, rings[r][1]), (run[i + 1] + shift, rings[r][1]),
                              (run[i + 1] + shift, rings[r + 1][1]), (run[i] + shift, rings[r + 1][1])])
        piece(p, f, t)

    full = outline(*HALF, CORNER)
    shoulder = outline(HALF[0] - 0.4, HALF[1] - 0.4, CORNER - 0.3)
    bezel = outline(HALF[0] - 2.9, HALF[1] - 2.9, CORNER - 1.6)
    rim, floor = outline(*GLASS), outline(GLASS[0] - 0.15, GLASS[1] - 0.15, GLASS[2])
    strip([(full, -0.6), (shoulder, TOP - 2.7)], 0.0, False)
    strip([(shoulder, TOP - 2.7), (bezel, TOP), (rim, TOP)], 160.0, True)
    strip([(rim, TOP), (floor, TOP - SINK)], 220.0, False)
    n = len(floor)
    piece(world(floor, TOP - SINK), [tuple(range(n))], [[(u + 320.0, v) for u, v in floor]])

    # Strap: a flat band and its two edges around the wrist.
    watch = Watch()
    turns = np.radians(np.linspace(30, 330, 15))
    ray = np.stack([0 * turns, np.sin(turns), -np.cos(turns)], 1).astype(F)
    rows = []
    for lift in (0.0, STRAP):
        r = np.full(len(turns), 15.0, F)
        center = np.array([AT, MID, AXIS], F)
        for _ in range(60):
            r = r - (watch.hand.wrist(center + ray * r[:, None]) - lift) * 0.8
        rows.append(center + ray * r[:, None])
    half = watch.width(0, BACK - rows[1][:, 2])
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows[1], axis=0), axis=1))])
    side = np.array([1, 0, 0], F)
    count = len(turns)
    lines = {
        "top": [(rows[1] - side * half[:, None], -half), (rows[1] + side * half[:, None], half)],
        "left": [(rows[0] - side * half[:, None], -half - STRAP), (rows[1] - side * half[:, None], -half)],
        "right": [(rows[1] + side * half[:, None], half), (rows[0] + side * half[:, None], half + STRAP)],
    }
    for k, (a, b) in enumerate(lines.values()):
        i = np.arange(count - 1)
        p = np.concatenate([a[0], b[0]])
        f = np.stack([i, i + count, i + count + 1, i + 1], 1)
        t = [[(arc[m], a[1][m] + 400), (arc[m], b[1][m] + 400), (arc[m + 1], b[1][m + 1] + 400), (arc[m + 1], a[1][m + 1] + 400)] for m in i]
        piece(p, f.tolist(), t)
    return points, faces, flat
