# Bare skin that shows out of the glove: the last phalanges of the index and
# of the thumb with their nails, and a strip of wrist under the sleeve.
import math
import numpy as np
from .anatomy import BIND, Hand, around as turn_of, limb
from .fields import F, bell, fbm, mix, noise, segment, smax, smin, step, unit
from .glove import CUFF

# Nail plate: half width, length, and how far it stops before the tip.
NAIL = {"index": (5.7, 12.0, 0.4), "thumb": (7.4, 14.5, 0.6)}


class Tip:
    """End of one digit, from just inside the glove to the finger tip."""

    def __init__(self, glove, name):
        self.name = name
        self.glove = glove
        self.finger = Hand(BIND, 0.0).fingers[name]
        self.at, self.along = glove.cut[name]

    def depth(self, p):
        return (p - self.at) @ self.along

    def distance(self, p):
        d = self.finger.locate(p)[0]
        # Pulp fuller than the nail side, and a slightly squared end.
        return smax(d - 0.15, -(self.depth(p) + 7.0), 1.0)

    def frame(self, p):
        """Station, signed angle, distance across the nail, up the nail."""
        f = self.finger
        near = None
        for k in (1, 2):
            a = f.joints[k]
            b = f.joints[k + 1] - (f.dirs[k] * f.tip if k == 2 else 0)
            rho, t = segment(p, a, b)
            v = p - a - t[:, None] * (b - a)
            u, w = v @ f.backs[k], v @ f.lats[k]
            s = f.starts[k] + t * float(np.linalg.norm(b - a))
            d = rho - f.radius(s, *turn_of(u, w, rho))
            over = np.maximum((p - b) @ f.dirs[k], 0) if k == 2 else 0
            one = [d, s + over, np.arctan2(w, u), w, u]
            near = one if near is None else [np.where(d < near[0], x, y) for x, y in zip(one, near)]
        s = near[1]
        # Around the bent joint the station stalls: measure across the bend.
        bend = (p - f.joints[2]) @ unit(f.dirs[1] + f.dirs[2])
        s = mix(f.starts[2] + bend, s, step(4, 9, np.abs(bend)))
        return s, near[2], near[3], near[4]

    def relief(self, p, n):
        """Height and masks: nail, lunula, dirt under the nail, redness."""
        f = self.finger
        s, th, across, up = self.frame(p)
        half, length, short = NAIL[self.name]
        end = f.total - short
        cos = np.cos(th)
        back, belly = np.clip(cos, 0, 1), np.clip(-cos, 0, 1)
        wob = 0.4 * noise(p, 4.0, 201)
        joint = f.starts[2]
        ds = s - joint
        h = 0.12 * fbm(p, 6, 3, seed=203)

        # Knuckle of the last joint: transverse wrinkles that bow and fork.
        bow = ds * (1 + 0.10 * np.square(across / 6.0)) + 1.3 * wob
        fold = np.abs(np.sin(bow * math.pi / 2.1 + 1.5 * noise(p, 2.8, 205)))
        fine = np.abs(np.sin(bow * math.pi / 0.83 + 2.2 * noise(p, 1.9, 206) + across * 0.3))
        area = step(0.2, 0.75, back) * bell(ds, 3.6)
        # Wrinkles stop and start: none of them crosses the whole knuckle.
        broken = np.clip(0.75 + 1.1 * noise(p * np.array([1, 1, 1], F), 2.3, 204), 0.1, 1.4)
        crack = ((1 - fold) ** 2.6 + 0.4 * (1 - fine) ** 3) * broken
        h = h - area * 0.27 * crack + area * 0.3 * bell(ds, 4.0)
        # Belly: flexion creases between the pads.
        soft = step(0.0, 0.5, belly + 0.1)
        for at, deep in ((-0.7, 0.8), (1.5, 0.4), (-12.5, 0.35)):
            h = h - soft * deep * bell(ds - at + wob, 0.4)
        # Everywhere else, faint rings of dry skin.
        ring = np.abs(np.sin(s * math.pi / 1.25 + 2.4 * noise(p, 3.1, 207) + across * 0.25))
        dry = (1 - ring) ** 3 * step(0.0, 0.6, noise(p, 4.4, 208) + 0.3) * mix(1.0, 0.35, step(5, 13, np.abs(ds)))
        h = h - 0.06 * dry * (1 - 0.6 * belly)

        # Nail plate, sunk between its folds, thicker free edge.
        root = end - length
        t = (s - root) / length
        q = np.abs(across) / half
        side = (half - np.abs(across)) * 1.0
        cuticle = (s - root) - 3.4 * q ** 2.6
        plate = smin(side, cuticle, 1.6)
        top = step(0.05, 0.35, back)
        inside = step(-0.12, 0.12, plate) * top
        bed = step(-1.5, -0.1, plate) * (1 - inside) * top * step(root - 2.5, root + 0.5, s + 1.5)
        h = h + 0.40 * bed * step(end + 0.5, end - 3.0, s)
        ridge = 0.02 * noise(np.stack([across, s * 0.04, 0 * s], 1), 0.55, 209)
        h = mix(h, -0.12 + 0.36 * step(0.0, 1.1, plate) + ridge, inside)
        # The free edge overhangs the pulp: a dark slit under it.
        tip = s - (end - 0.9 + 0.5 * q ** 2 + 0.3 * noise(p, 2.4, 211))
        under = step(-0.15, 0.35, tip) * step(half + 0.8, half - 0.8, np.abs(across)) * step(-0.35, 0.1, up / f.tip)
        h = h - 0.45 * under * step(2.4, 0.5, tip)
        slit = under * step(1.5, 0.2, tip)
        white = inside * step(-1.6, -1.0, tip)
        lunula = inside * step(3.6, 2.9, cuticle + 1.2 * q ** 2)
        rim = bell(plate, 0.3) * top * step(end, end - 1.0, s)
        red = np.clip(area * 0.45 + bed * 0.7 + belly * step(joint + 5, joint + 14, s) * 0.5, 0, 1)
        grime = step(-0.2, 0.6, noise(p, 7.0, 213))
        dirt = np.clip(slit + 0.7 * rim + area * crack * 0.7 + dry * 0.5 + 0.22 * grime, 0, 1)
        zero = np.zeros_like(h)
        return h, dict(nail=inside, lunula=lunula, white=white, dirt=dirt, red=red, hair=zero, vein=zero)


class Wrist:
    """Sleeve of skin between the glove and the jacket."""

    def __init__(self, end=-82.0):
        self.hand = Hand(BIND, 0.0)
        self.end = end

    def across(self, p):
        """Position in the section of the arm."""
        cy, cz = limb(p[:, 0])
        return p[:, 1] - cy, p[:, 2] - cz

    def distance(self, p):
        d = self.hand.wrist(p)
        # Tendons of the inside, the bone on the little finger side.
        y, z = self.across(p)
        inner = step(4, 12, z)
        d = d - 1.1 * inner * (bell(y - 2.5, 1.9) + 0.7 * bell(y + 5.0, 1.7))
        d = d - 2.4 * bell(np.sqrt((p[:, 0] + 34) ** 2 + (y + 20) ** 2 + (z + 14) ** 2), 9.0)
        return smax(smax(d, p[:, 0] - (CUFF + 14), 1.0), self.end - p[:, 0], 1.0)

    def relief(self, p, n):
        y, z = self.across(p)
        inner = step(2, 10, z)
        h = 0.22 * fbm(p, 9, 3, seed=221)
        # Two bracelet creases, then veins that wander toward the elbow.
        for at, deep in ((-37.0, 0.5), (-42.5, 0.3)):
            h = h - inner * deep * bell(p[:, 0] - at + 1.5 * noise(p, 9, 223), 0.5)
        path = y - 7.0 + 4.5 * noise(np.stack([p[:, 0], 0 * y, 0 * y], 1), 17.0, 225)
        other = y + 9.0 + 5.0 * noise(np.stack([p[:, 0], 0 * y, 0 * y], 1), 21.0, 227)
        vein = bell(path, 1.1) + 0.7 * bell(other, 1.0)
        h = h + 0.42 * vein * step(2, -6, z) + 0.28 * inner * bell(path + 9, 0.9)
        ring = np.abs(np.sin(p[:, 0] * math.pi / 1.7 + 2.6 * noise(p, 4.0, 229)))
        dry = (1 - ring) ** 3 * step(-0.1, 0.5, noise(p, 6.0, 230) + 0.3)
        h = h - 0.06 * dry
        dirt = np.clip(step(CUFF - 9, CUFF - 1, p[:, 0]) * 0.55 + dry * 0.35 + 0.3 * step(-0.1, 0.7, noise(p, 15.0, 232)), 0, 1)
        red = 0.25 + 0.25 * noise(p, 12, 231)
        zero = np.zeros_like(h)
        # Hairs of the back of the arm, lying toward the little finger.
        turn = np.arctan2(y, -z)
        sheet = np.stack([p[:, 0], turn * 25.0], 1)
        hair = strands(sheet, 1.9, 8.0, -0.5, 233) * step(-9, 1, -z + 5) * step(CUFF - 2, CUFF - 6, p[:, 0])
        h = h + 0.05 * hair
        return h, dict(nail=zero, lunula=zero, white=zero, dirt=dirt, red=np.clip(red, 0, 1), hair=hair, vein=vein * step(2, -6, z))


def strands(q, cell, length, slope, seed):
    """Fine curved strokes scattered over a plane, 0 to 1."""
    best = np.zeros(len(q), F)
    home = np.floor(q / cell).astype(np.int64)
    reach = int(length / cell) + 1
    for i in range(-reach, reach + 1):
        for j in range(-2, 3):
            c = home + np.array([i, j])
            r = [rand(c, seed + k) for k in range(5)]
            at = (c + np.stack([r[0], r[1]], 1)) * cell
            d = q - at
            way = slope + (r[2] - 0.5) * 0.9
            t = d[:, 0] / (length * (0.6 + 0.5 * r[3]))
            off = d[:, 1] - way * d[:, 0] - (r[4] - 0.5) * 2.4 * t * t
            thin = 0.085 * (1 - np.clip(t, 0, 1))+ 0.03
            on = np.where((t > 0) & (t < 1), np.clip(1.6 - np.abs(off) / thin, 0, 1), 0)
            best = np.maximum(best, on * (0.55 + 0.45 * r[3]))
    return best.astype(F)


def rand(cells, seed):
    """Hash of integer cells to [0, 1)."""
    x = cells[:, 0] * 73856093 ^ cells[:, 1] * 19349663 ^ seed * 83492791
    x = (x ^ (x >> 13)) * 1274126177
    return ((x ^ (x >> 16)) & 0xFFFFF).astype(F) / 1048576.0
