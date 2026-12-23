# Dead vegetation: three old trees, a stump, creeping roots, tufts of grass.
#
# A tree is drawn by hand where it matters: the trunk is sculpted, the main
# limbs follow chosen points (bodies hang from some of them, see plan.js),
# and everything finer grows by itself, forking and recoiling at each fork.
import math, random
import bmesh
import numpy as np
from mathutils import Quaternion, Vector, noise
import clay
import forge as f
from craft import M, TAU, Blades, close, done, drop_faces, rand, shaded
from stone import build, gather, stain, uv_box


class Tubes:
    """Many tapering tubes in one mesh, bark or fibre along their length."""

    def __init__(self, slot):
        self.slot, self.verts, self.faces, self.uvs, self.tones = slot, [], [], [], []

    def add(self, points, radii, sides, tip=False, base=False, tone=0.0, ridge=0.0, seed=0.0):
        n = len(points)
        rings, up, v = [], None, random.random() * 2
        u0, run = random.random() * 2, 0.0
        girth = TAU * sum(radii) / n
        for i, p in enumerate(points):
            a, c = points[max(0, i - 1)], points[min(n - 1, i + 1)]
            d = (c - a).normalized()
            up = d.orthogonal() if up is None else up - d * up.dot(d)
            up = up.normalized() if up.length > 1e-6 else d.orthogonal().normalized()
            side = d.cross(up)
            if i:
                run += (p - points[i - 1]).length
            if tip and i == n - 1:
                rings.append(([self._vert(p)], run))
                continue
            ring = []
            for k in range(sides):
                t = TAU * k / sides
                r = radii[i]
                if ridge:
                    r *= 1 + ridge * noise.noise(Vector((math.cos(t) * 1.3 + seed, math.sin(t) * 1.3, run * 2.2 + seed)))
                ring.append(self._vert(p + (up * math.cos(t) + side * math.sin(t)) * r))
            rings.append((ring, run))
        for (a, va), (b, vb) in zip(rings, rings[1:]):
            for k in range(sides):
                j = (k + 1) % sides
                ua, ub = u0 + girth * k / sides, u0 + girth * (k + 1) / sides
                if len(b) == 1:
                    self._face([a[k], a[j], b[0]], [(ua, v + va), (ub, v + va), ((ua + ub) / 2, v + vb)], tone)
                else:
                    self._face([a[k], a[j], b[j], b[k]], [(ua, v + va), (ub, v + va), (ub, v + vb), (ua, v + vb)], tone)
        if base:
            self._cap(rings[0][0][::-1], tone)
        if not tip:
            self._cap(rings[-1][0], tone)
        return self

    def _vert(self, p):
        self.verts.append(p)
        return len(self.verts) - 1

    def _face(self, q, uv, tone):
        self.faces.append(q)
        self.uvs += uv
        self.tones.append(tone)

    def _cap(self, ring, tone):
        self._face(ring, [(self.verts[i].x + 0.3, self.verts[i].y + self.verts[i].z) for i in ring], tone)

    def done(self, angle=75):
        ob = build(self.verts, self.faces, M(self.slot), self.uvs, tone=self.tones)
        return f.shade(ob, angle)

    def count(self):
        return sum(len(q) - 2 for q in self.faces)


def spline(knots, step=0.3):
    """Catmull-Rom through (x, y, z, r) knots, resampled about every step."""
    P = [Vector(k[:3]) for k in knots]
    R = [k[3] for k in knots]
    P = [P[0] * 2 - P[1], *P, P[-1] * 2 - P[-2]]
    R = [R[0], *R, R[-1]]
    pts, rad = [], []
    for i in range(1, len(P) - 2):
        n = max(1, round((P[i + 1] - P[i]).length / step))
        for k in range(n + (i == len(P) - 3)):
            t = k / n
            a, b, c, d = P[i - 1:i + 3]
            pts.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
            rad.append(R[i] + (R[i + 1] - R[i]) * t)
    return pts, rad


class Tree:
    def __init__(self, seed, finest=0.0058, lift=0.05, wild=0.3, stride=0.27):
        self.rng = random.Random(seed)
        self.finest, self.lift, self.wild, self.stride = finest, lift, wild, stride
        self.wood = []

    def _wander(self):
        g = self.rng.gauss
        return Vector((g(0, 1), g(0, 1), g(0, 0.8)))

    def _twig(self, p, d, r, length, parent):
        """Three triangles are enough for a twig against the sky."""
        q = p + (d + self._wander() * 0.12).normalized() * length
        self.wood.append(([p - d * 0.01, q], [r, r], 5, parent))

    def shoot(self, p, d, r, length, level, lift=None, fork=0.5, parent=None):
        """One branch and all it carries. At a fork both arms open: the
        thinner one more, the other recoils, which makes old wood crooked."""
        rng, me = self.rng, len(self.wood)
        self.wood.append(None)
        lift = self.lift if lift is None else lift
        count = max(1, round(length / (self.stride * rng.uniform(0.85, 1.2))))
        step = length / count
        pts, rad = [p], [r]
        turn = rng.random() * TAU
        for i in range(count):
            d = (d + self._wander() * self.wild * 0.62 + Vector((0, 0, lift))).normalized()
            p = p + d * step * rng.uniform(0.8, 1.2)
            t = (i + 1) / count
            pts.append(p)
            rad.append(max(self.finest, r * (1 - 0.72 * t)))
            if i == count - 1:
                break
            turn += 2.5 + rng.uniform(-0.5, 0.5)
            axis = Quaternion(d, turn) @ d.orthogonal().normalized()
            angle, left = rng.uniform(0.55, 1.2), length * (1 - t)
            out = Quaternion(axis, angle) @ d
            if level < 4 and left > self.stride * 0.9 and rng.random() < fork:
                self.shoot(p, out, max(self.finest, rad[-1] * rng.uniform(0.6, 0.85)), left * rng.uniform(0.65, 1.1), level + 1, lift, fork * 0.7, me)
                d = Quaternion(axis, -angle * 0.38) @ d
            else:
                self._twig(p, out, self.finest * rng.uniform(0.8, 1.1), rng.uniform(0.2, 0.55), me)
                d = Quaternion(axis, -angle * 0.2) @ d
        self.wood[me] = (pts, rad, level, parent)

    def limb(self, knots, crook=0.07, first=0.25, every=0.27, kids=(0.45, 0.72), reach=(0.9, 1.9), snapped=False, lift=None, bare=(), stout=0.05):
        """Main limb through chosen points; its side shoots grow by chance.
        bare: (lo, hi) stretches left without shoots."""
        rng = self.rng
        pts, rad = spline(knots, 0.26)
        seed = rng.random() * 90
        last = len(pts) - 1
        for i in range(1, len(pts)):
            k = min(1, i / 3) * crook
            pts[i] = pts[i] + Vector([noise.noise(Vector((i * 0.9, seed + 9 * a, 0))) * k for a in range(3)]) + self._wander() * k * 0.22
        turn, due = rng.random() * TAU, every * rng.uniform(0.3, 1)
        for i in range(1, last + 1):
            t = i / last
            due -= (pts[i] - pts[i - 1]).length
            if t < first or due > 0 or any(a < t < b for a, b in bare):
                continue
            due = every * rng.uniform(0.6, 1.45)
            d = (pts[i] - pts[i - 1]).normalized()
            turn += 2.4 + rng.uniform(-0.7, 0.7)
            axis = Quaternion(d, turn) @ d.orthogonal().normalized()
            out = Quaternion(axis, rng.uniform(0.6, 1.25)) @ d
            self.shoot(pts[i], out, min(rad[i] * rng.uniform(*kids), stout), rng.uniform(*reach) * (1.15 - 0.4 * t), 2, lift, 0.62)
        if not snapped:
            d = (pts[-1] - pts[-2]).normalized()
            self.shoot(pts[-1], d, rad[-1] * 0.96, rng.uniform(*reach), 2, lift, 0.75)
        self.wood.append((pts, rad, 0, None))
        return pts, rad

    def mesh(self, budget, far=False):
        """Over budget, whole shoots are left out, with all they carry."""
        if far:
            budget *= 0.38
        def sides(r):
            if far:
                return 5 if r > 0.15 else 4 if r > 0.06 else 3
            return 9 if r > 0.15 else 7 if r > 0.085 else 5 if r > 0.04 else 4 if r > 0.026 else 3
        def runs(rad):
            # A tube loses sides as it gets thin.
            out, start = [], 0
            for i in range(1, len(rad)):
                if sides(rad[i]) != sides(rad[start]) and i - start > 1:
                    out.append((start, i))
                    start = i
            return [*out, (start, len(rad) - 1)] if start < len(rad) - 1 else out
        def cost(w):
            cuts = runs(w[1])
            return sum((b - a) * 2 * sides(w[1][a]) for a, b in cuts) - (sides(w[1][cuts[-1][0]]) if w[2] else 0)
        kept, used = {i for i, w in enumerate(self.wood) if w[2] == 0}, 0
        used = sum(cost(self.wood[i]) for i in kept)
        whole = used
        # Families of shoots: a level 2 shoot, its forks and its twigs.
        root, family = {}, {}
        for i, w in enumerate(self.wood):
            if w[2]:
                root[i] = i if w[3] is None else root[w[3]]
                family.setdefault(root[i], []).append(i)
        heads = list(family)
        self.rng.shuffle(heads)
        for h in heads:
            c = sum(cost(self.wood[i]) for i in family[h])
            whole += c
            if used + c <= budget:
                used += c
                kept.update(family[h])
        print("NOTE tree", used, "of", budget, "for", whole, "in", len(heads), "shoots", flush=True)
        tubes = Tubes("bark.dead")
        for i in sorted(kept):
            pts, rad, level, _ = self.wood[i]
            for a, b in runs(rad):
                tubes.add(pts[a:b + 1], rad[a:b + 1], sides(rad[a]), tip=level > 0 and b == len(pts) - 1, ridge=0.28 if rad[a] > 0.05 else 0, seed=i)
        return tubes.done()


def splintered(at, d, r, long=0.35, spikes=13, slot="oldwood.pale"):
    """Torn end of a broken limb: a crown of splinters round a dark heart."""
    side = d.orthogonal().normalized()
    other = d.cross(side)
    verts, faces = [], []
    seed = rand(0, 90)
    rim = []
    for k in range(spikes * 2):
        a = TAU * k / (spikes * 2)
        o = side * math.cos(a) + other * math.sin(a)
        h = long * (0.25 + 0.75 * abs(noise.noise(Vector((math.cos(a) + seed, math.sin(a), 0)))) * 1.8) if k % 2 else long * rand(-0.05, 0.12)
        rim.append((o, h))
    for o, h in rim:
        verts.append(at + o * r * 1.01 - d * 0.03)
    for o, h in rim:
        verts.append(at + o * r * (0.9 if h > 0.1 * long else 0.96) + d * h)
    verts.append(at - d * 0.02 * long)
    n = len(rim)
    for k in range(n):
        j = (k + 1) % n
        faces += [[k, j, n + j, n + k], [n + k, n + j, 2 * n]]
    ob = build(verts, faces, M(slot))
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    f.shade(ob, 30)
    return uv_box(ob)


def bole(line, arms=(), roots=(), burrs=(), hollows=(), seed=1.0, triangles=1500, twist=0.9, voxel=0.022, rugged=1.0, foot=-0.05):
    """Sculpted trunk. line, arms: lists of (x, y, z, r). roots: (bearing,
    reach, radius). burrs: (x, y, z, r). hollows: (centre, radii, rot)."""
    knots = [*line, *[q for a in arms for q in a]]
    top = max(q[2] + q[3] for q in knots) + 0.08
    lo = [min([q[i] - q[3] for q in knots] + [-r[1] if roots else 0 for r in roots]) - 0.1 for i in (0, 1)]
    hi = [max([q[i] + q[3] for q in knots] + [r[1] for r in roots]) + 0.1 for i in (0, 1)]
    g = clay.Grid((*lo, foot - 0.04), (*hi, top), voxel)
    p = g.p
    d = None
    for run, k in [(line, 0.05), *[(a, 0.16) for a in arms]]:
        for a, b in zip(run, run[1:]):
            q = clay.limb(p, a[:3], b[:3], a[3], b[3])
            d = q if d is None else clay.smin(d, q, k)
    for bearing, far, r in roots:
        a = math.radians(bearing)
        c, s = math.cos(a), math.sin(a)
        turn = rand(-0.35, 0.35)
        mid = (c * far * 0.5 - s * turn * 0.2, s * far * 0.5 + c * turn * 0.2, r * 0.55)
        end = (c * far - s * turn * far * 0.5, s * far + c * turn * far * 0.5, -0.05)
        base = line[0]
        d = clay.smin(d, clay.limb(p, (base[0] + c * base[3] * 0.45, base[1] + s * base[3] * 0.45, 0.42), mid, r * 1.25, r), 0.16)
        d = clay.smin(d, clay.limb(p, mid, end, r, r * 0.45), 0.05)
    for x, y, z, r in burrs:
        d = clay.smin(d, clay.blob(p, (x, y, z), (r, r, r * 1.35)), 0.11)
    for c, radii, rot in hollows:
        d = clay.smax(d, -clay.blob(p, c, radii, rot), 0.035)

    def bark(q):
        # Old wood turns on itself: the grain climbs in a helix.
        a = q[:, 2] * twist
        x, y = q[:, 0] * np.cos(a) + q[:, 1] * np.sin(a), q[:, 1] * np.cos(a) - q[:, 0] * np.sin(a)
        rope = 1 - 2.2 * np.abs(clay.noise3(np.stack([x * 5.2, y * 5.2, q[:, 2] * 0.75], axis=-1), seed))
        plates = 1 - 2 * np.abs(clay.noise3(np.stack([x * 15, y * 15, q[:, 2] * 3.4], axis=-1), seed + 5))
        return -rugged * (0.034 * rope + 0.012 * plates + 0.03 * clay.fbm(q * 2.6, 2, seed + 9))
    d = close(d, p, 0.16, bark)
    d = np.maximum(d, foot - p[..., 2])
    ob = g.mesh(d, M("bark.dead"))
    drop_faces(ob, lambda c, n: (c[:, 2] < foot + 0.012) & (n[:, 2] < -0.5))
    clay.crumbs(ob, 0.12)
    clay.reduce(ob, triangles, angle=60, spare=lambda c: c[:, 2] < 1.9)
    return uv_box(ob)


def _trunk(triangles, far):
    return {"triangles": 190, "voxel": 0.045} if far else {"triangles": triangles}


# Twins that only stand against the sky, thirty metres away behind the walls:
# same skeleton, a third of the triangles, twigs too thick to shimmer.
FAR = {"finest": 0.011}


def _finish(name, parts, ao=0.55):
    ob = gather(parts)
    seed = Vector((rand(0, 50), rand(0, 50), 0))
    # The foot stays wet, and one side of the bark never dries.
    stain(ob, lambda c: 0.8 * max(0, min(1, 1.1 - c.z / 1.3 + 0.5 * noise.noise(c * 1.7 + seed))) + 0.35 * max(0, noise.noise(c * 0.9 + seed)))
    return done(ob, name, ao=ao, samples=24)


def tree_a(far=False):
    """Old oak: a heavy leaning trunk, one long limb held out like an arm."""
    random.seed("tree-a")
    t = Tree(11, wild=0.38, **(FAR if far else {}))
    line = [(0.0, 0.0, -0.1, 0.4), (-0.05, 0.02, 0.6, 0.345), (-0.2, 0.05, 1.3, 0.315), (-0.24, 0.0, 2.0, 0.3), (-0.08, -0.06, 2.65, 0.27)]
    arm = [(-0.08, -0.06, 2.6, 0.25), (0.42, -0.1, 3.25, 0.175), (1.05, 0.02, 4.05, 0.135), (2.11, 0.1, 4.58, 0.1), (3.0, -0.25, 4.62, 0.07), (3.75, -0.1, 5.0, 0.045)]
    back = [(-0.12, 0.0, 2.55, 0.2), (-0.38, 0.55, 3.35, 0.15), (-0.4, 1.3, 4.25, 0.115), (-0.55, 2.12, 4.88, 0.08), (-1.0, 2.9, 5.2, 0.05)]
    lead = [(-0.1, -0.05, 2.6, 0.24), (-0.32, -0.28, 3.5, 0.2), (-0.12, -0.42, 4.5, 0.165), (-0.42, -0.2, 5.5, 0.125), (-0.2, 0.1, 6.45, 0.085), (-0.55, 0.0, 7.1, 0.05)]
    west = [(-0.3, -0.25, 3.45, 0.13), (-0.95, -0.55, 4.15, 0.105), (-1.65, -0.5, 4.95, 0.075), (-2.35, -0.95, 5.35, 0.05)]
    south = [(-0.14, -0.42, 4.4, 0.1), (0.25, -1.05, 5.1, 0.08), (0.2, -1.75, 5.85, 0.055), (0.6, -2.2, 6.3, 0.036)]
    top = [(-0.38, -0.2, 5.4, 0.085), (0.25, 0.1, 6.1, 0.07), (0.8, -0.05, 6.9, 0.045), (1.15, 0.2, 7.5, 0.028)]
    t.limb(arm, first=0.28, reach=(1.1, 2.2), bare=((0.5, 0.6),))
    t.limb(back, first=0.32, reach=(1.0, 2.0))
    t.limb(lead, first=0.4, reach=(1.0, 2.0))
    t.limb(west, first=0.2, reach=(1.0, 1.9))
    t.limb(south, first=0.2, reach=(1.0, 1.8))
    t.limb(top, first=0.15, reach=(0.9, 1.6))
    # A limb torn off by its own weight.
    stub = [(-0.24, 0.0, 2.0, 0.2), (-0.62, 0.16, 2.35, 0.15), (-0.98, 0.2, 2.62, 0.13)]
    d = (Vector(stub[2][:3]) - Vector(stub[1][:3])).normalized()
    parts = [bole(line, [arm[:2], back[:2], lead[:2], stub], [(20, 0.95, 0.12), (95, 0.8, 0.1), (160, 1.0, 0.13), (235, 0.85, 0.11), (300, 0.95, 0.12)],
                  [(0.14, -0.16, 1.05, 0.15), (-0.46, 0.0, 1.62, 0.12), (0.08, 0.16, 2.1, 0.11)], [((0.02, -0.36, 1.62), (0.1, 0.17, 0.24), (12, 0, 14))], 1.0, **_trunk(1350, far)),
             splintered(Vector(stub[2][:3]) + d * 0.1, d, 0.125, 0.4, 5 if far else 13), t.mesh(4330, far)]
    return _finish("tree-far-a" if far else "tree-a", parts)


def tree_b(far=False):
    """Tall ash, wrung like a cloth: three limbs strong enough for a rope."""
    random.seed("tree-b")
    t = Tree(23, wild=0.4, lift=0.07, **(FAR if far else {}))
    dense = 0.25
    line = [(0.0, 0.0, -0.1, 0.33), (0.08, -0.03, 0.7, 0.275), (0.2, 0.06, 1.5, 0.25), (0.05, 0.14, 2.4, 0.225), (-0.12, 0.0, 3.2, 0.2)]
    north = [(-0.08, 0.05, 3.0, 0.16), (-0.02, 0.6, 3.6, 0.135), (-0.3, 1.2, 4.05, 0.11), (-0.54, 1.7, 4.38, 0.085), (-0.7, 2.5, 4.35, 0.055), (-0.4, 3.1, 4.7, 0.036)]
    fork = [(0.0, 0.65, 3.62, 0.11), (0.45, 1.25, 4.35, 0.095), (0.735, 2.076, 4.98, 0.075), (1.3, 2.7, 5.5, 0.045)]
    south = [(-0.1, 0.0, 3.1, 0.15), (0.2, -0.6, 3.75, 0.125), (-0.05, -1.3, 4.4, 0.1), (0.19, -1.91, 4.68, 0.08), (0.05, -2.75, 5.2, 0.05)]
    lead = [(-0.12, 0.0, 3.15, 0.19), (-0.35, -0.12, 4.2, 0.165), (-0.1, -0.3, 5.3, 0.135), (-0.4, 0.05, 6.4, 0.1), (-0.1, 0.25, 7.4, 0.07), (-0.35, 0.1, 8.1, 0.042)]
    east = [(-0.3, -0.15, 4.3, 0.105), (0.45, -0.35, 5.0, 0.085), (1.25, -0.15, 5.9, 0.062), (1.9, -0.5, 6.35, 0.04)]
    west = [(-0.15, -0.28, 5.2, 0.095), (-0.85, -0.55, 5.9, 0.075), (-1.6, -0.3, 6.75, 0.05), (-2.1, -0.6, 7.2, 0.032)]
    t.limb(north, first=0.3, every=dense, reach=(0.9, 1.9), bare=((0.52, 0.66),))
    t.limb(fork, first=0.2, every=dense, reach=(0.9, 1.8), bare=((0.55, 0.72),))
    t.limb(south, first=0.3, every=dense, reach=(0.9, 1.9), bare=((0.62, 0.76),))
    t.limb(lead, first=0.35, every=dense, reach=(1.0, 2.0))
    t.limb(east, first=0.15, every=dense, reach=(0.9, 1.8))
    t.limb(west, first=0.15, every=dense, reach=(0.9, 1.8))
    stub = [(0.12, 0.12, 2.05, 0.13), (0.42, 0.02, 2.3, 0.1), (0.62, -0.06, 2.55, 0.09)]
    d = (Vector(stub[2][:3]) - Vector(stub[1][:3])).normalized()
    parts = [bole(line, [north[:2], south[:2], lead[:2], stub], [(50, 0.85, 0.1), (130, 0.95, 0.11), (205, 0.8, 0.1), (285, 0.9, 0.1), (350, 0.75, 0.09)],
                  [(-0.02, -0.14, 1.25, 0.13), (0.24, 0.2, 1.9, 0.11), (-0.14, 0.1, 2.75, 0.11)], [((0.18, -0.28, 0.75), (0.09, 0.2, 0.42), (-6, 0, 4))], 4.0, twist=1.9, **_trunk(1350, far)),
             splintered(Vector(stub[2][:3]) + d * 0.07, d, 0.085, 0.24, 5 if far else 13), t.mesh(4300, far)]
    return _finish("tree-far-b" if far else "tree-b", parts)


def tree_c(far=False):
    """Hollow willow bent by the west wind; a third of it came down and still
    hangs by its bark."""
    random.seed("tree-c")
    t = Tree(37, wild=0.42, lift=0.02, **(FAR if far else {}))
    dense = 0.23
    line = [(0.0, 0.0, -0.1, 0.42), (0.1, 0.02, 0.5, 0.36), (0.32, -0.04, 1.1, 0.33), (0.62, 0.05, 1.75, 0.31), (0.8, 0.12, 2.25, 0.27)]
    crest = [(0.78, 0.1, 2.15, 0.22), (1.15, 0.28, 2.95, 0.175), (1.2, 0.1, 3.8, 0.14), (1.75, 0.35, 4.6, 0.1), (2.6, 0.2, 5.1, 0.065), (3.35, 0.45, 5.2, 0.04)]
    wind = [(0.82, 0.08, 2.2, 0.17), (1.35, -0.5, 2.75, 0.13), (1.7, -1.05, 3.5, 0.1), (2.5, -1.3, 4.05, 0.07), (3.3, -1.7, 4.2, 0.042)]
    rear = [(0.7, 0.15, 2.1, 0.15), (0.75, 0.75, 2.8, 0.115), (1.15, 1.35, 3.5, 0.085), (1.9, 1.7, 4.1, 0.055), (2.6, 1.95, 4.3, 0.035)]
    spire = [(1.2, 0.12, 3.7, 0.1), (0.95, -0.1, 4.6, 0.08), (1.3, 0.05, 5.4, 0.055), (1.7, -0.1, 6.0, 0.032)]
    # The fallen limb: torn at the fork, its head on the ground.
    down = [(0.62, 0.02, 2.2, 0.15), (0.2, -0.12, 2.42, 0.135), (-0.45, -0.35, 2.05, 0.115), (-1.1, -0.55, 1.2, 0.09), (-1.65, -0.8, 0.42, 0.062), (-2.3, -0.95, 0.13, 0.036)]
    t.limb(crest, first=0.3, every=dense, reach=(1.0, 2.0))
    t.limb(wind, first=0.25, every=dense, reach=(0.9, 1.9))
    t.limb(rear, first=0.25, every=dense, reach=(0.9, 1.8))
    t.limb(spire, first=0.15, every=dense, reach=(0.8, 1.6))
    t.limb(down, first=0.45, every=0.3, reach=(0.7, 1.3), lift=-0.02)
    parts = [bole(line, [crest[:2], wind[:2], rear[:2]], [(15, 0.8, 0.12), (85, 0.9, 0.12), (150, 1.0, 0.14), (200, 0.95, 0.12), (290, 0.85, 0.12)],
                  [(0.02, 0.2, 0.95, 0.16), (0.5, -0.26, 1.35, 0.13)], [((0.2, -0.36, 1.0), (0.13, 0.26, 0.55), (0, 20, 10)), ((0.62, 0.0, 2.6), (0.17, 0.17, 0.5), (0, 14, 0))], 7.0, twist=1.3, **_trunk(1400, far)),
             splintered(Vector((0.66, 0.0, 2.24)), Vector((-0.5, -0.1, 0.8)).normalized(), 0.16, 0.42, 5 if far else 13), t.mesh(4400, far)]
    ob = _finish("tree-far-c" if far else "tree-c", parts)
    low = [v for v in ob.data.vertices if v.co.z < -0.055]
    for v in low:
        v.co.z = -0.055
    return ob


def grass_a():
    """Tuft of dead grass: stiff old stems, bent blades, a flattened mat."""
    random.seed("grass-a")
    g = Blades("linen.straw")
    for k in range(13):
        # Tall stems, some of them snapped.
        yaw, r = rand(0, TAU), 0.055 * math.sqrt(random.random())
        root = Vector((r * math.cos(yaw), r * math.sin(yaw), -0.015))
        fold = rand(0.45, 0.8) if k % 4 == 1 else None
        g.blade(root, yaw + random.gauss(0, 0.6), rand(2, 26), rand(0.34, 0.6), rand(0.005, 0.0075), rand(0.25, 0.95), 3, fold, rand(0, 0.35))
    for k in range(20):
        yaw, r = TAU * k / 20 + rand(-0.3, 0.3), rand(0.01, 0.085)
        root = Vector((r * math.cos(yaw), r * math.sin(yaw), -0.012))
        g.blade(root, yaw, rand(14, 44), rand(0.18, 0.4), rand(0.0055, 0.0085), rand(0.6, 1.35), 2, None, rand(0.1, 0.55))
    for k in range(20):
        yaw, r = TAU * (k + rand(-0.4, 0.4)) / 20, rand(0.0, 0.06)
        root = Vector((r * math.cos(yaw), r * math.sin(yaw), rand(0.004, 0.02)))
        g.blade(root, yaw, rand(58, 86), rand(0.12, 0.27), rand(0.007, 0.011), 0.1, 1, None, rand(0.35, 0.65))
    return done(gather([g.done()]), "grass-a", ao=0.12, wear=0.0, samples=24)


def _nettle(stem, leaf, root, height, lean, yaw):
    """Dry nettle: pairs of folded leaves hanging along a bent stem."""
    out = Vector((math.cos(yaw), math.sin(yaw), 0))
    pts, p, a = [Vector(root)], Vector(root), math.radians(lean)
    for k in range(3):
        p = p + (out * math.sin(a) + Vector((0, 0, math.cos(a)))) * height / 3
        a += rand(0.0, 0.2)
        pts.append(p.copy())
    stem.strip(pts, [0.0085, 0.007, 0.005, 0], Vector((-out.y, out.x, 0)), 0.4)
    for k in range(6):
        t = 0.24 + 0.72 * k / 5
        i = min(2, int(t * 3))
        at = pts[i].lerp(pts[i + 1], t * 3 - i)
        for s in (0, 1):
            if random.random() < 0.22:
                continue
            c = yaw + k * math.pi / 2 + s * math.pi + rand(-0.35, 0.35)
            d, side = Vector((math.cos(c), math.sin(c), 0)), Vector((-math.sin(c), math.cos(c), 0))
            size = rand(0.055, 0.1) * (1.2 - 0.6 * t)
            drop = rand(0.25, 1.1)
            mid = at + d * size * 0.42 + Vector((0, 0, size * (0.12 - 0.3 * drop)))
            tip = at + d * size * rand(0.7, 1.0) - Vector((0, 0, size * drop))
            n, w = len(leaf.verts), size * rand(0.2, 0.3)
            leaf.verts += [at, mid + side * w + Vector((0, 0, w * 0.5)), mid - side * w + Vector((0, 0, w * 0.5)), tip]
            up = (Vector((0, 0, 1)) + d * drop).normalized()
            leaf.normals += [up, (up - side * 0.6).normalized(), (up + side * 0.6).normalized(), up]
            u, v = random.random(), random.random()
            leaf.uvs += [(u, v), (u + 0.05, v + 0.05), (u - 0.05, v + 0.05), (u, v + 0.1)]
            leaf.faces += [[n, n + 3, n + 1], [n, n + 2, n + 3]]
            leaf.tones += [rand(0.0, 0.35)] * 2


def grass_b():
    """Dead nettles standing in a little grass."""
    random.seed("grass-b")
    leaves, straw = Blades("linen.nettle"), Blades("linen.straw")
    for root, h, lean, yaw in (((0.05, 0.03, -0.02), 0.56, 4, 0.4), ((-0.08, 0.01, -0.02), 0.45, 9, 2.7), ((0.01, -0.07, -0.02), 0.5, 7, 4.6), ((0.03, 0.09, -0.02), 0.33, 12, 1.5)):
        _nettle(leaves, leaves, root, h, lean, yaw)
    for k in range(14):
        yaw = TAU * k / 14 + rand(-0.3, 0.3)
        root = Vector((0.08 * math.cos(yaw), 0.08 * math.sin(yaw), -0.012))
        straw.blade(root, yaw, rand(14, 66), rand(0.15, 0.34), rand(0.0055, 0.008), rand(0.4, 1.2), 2, None, rand(0.1, 0.5))
    return done(gather([leaves.done(), straw.done()]), "grass-b", ao=0.12, wear=0.0, samples=24)


def _root(t, start, bearing, length, r, seed, sides=6, depth=0):
    """A root that swims through the earth: it dives, comes back, forks."""
    a, p, n = math.radians(bearing), Vector(start), max(3, round(length / 0.13))
    pts, rad = [], []
    for i in range(n + 1):
        k = i / n
        q = r * (1 - 0.78 * k)
        z = q * 0.35 + 0.045 * noise.noise(Vector((i * 0.55, seed, 0))) * (0.4 + k) - 0.05 * k * k
        if depth == 0 and i < 2:
            z = (-r * 1.1, r * 0.75)[i]
        elif i == 0:
            z = p.z
        pts.append(Vector((p.x, p.y, z)))
        rad.append(q)
        if depth < 2 and 0 < i < n - 1 and random.random() < (0.42 if depth == 0 else 0.25):
            _root(t, pts[-1], math.degrees(a) + random.choice((-1, 1)) * rand(28, 62), length * (1 - k) * rand(0.5, 0.85), q * rand(0.5, 0.72), seed + i * 3.1, 5 if q > 0.02 else 4, depth + 1)
        a += 0.55 * noise.noise(Vector((i * 0.7, seed + 40, 0))) + rand(-0.12, 0.12)
        p = p + Vector((math.cos(a), math.sin(a), 0)) * length / n
    t.add(pts, rad, sides, tip=True, ridge=0.35, seed=seed)


def roots():
    """Roots of an old tree breaking the ground over two metres."""
    random.seed("roots")
    t = Tubes("bark.dead")
    for k, (bearing, length, r) in enumerate(((8, 1.0, 0.07), (52, 0.85, 0.055), (97, 0.95, 0.075), (140, 0.8, 0.05), (186, 1.0, 0.07), (232, 0.9, 0.06), (275, 0.95, 0.065), (322, 0.85, 0.055))):
        b = math.radians(bearing)
        _root(t, (0.16 * math.cos(b), 0.16 * math.sin(b), 0), bearing + rand(-10, 10), length, r, k * 7.7)
    ob = t.done()
    parts = [ob]
    for k in range(9):
        a, r = rand(0, TAU), rand(0.4, 0.9)
        x, y = r * math.cos(a), r * math.sin(a)
        clod = f.lathe(M("mud"), [(0, 0.05), (0.06, 0.035), (0.1, 0.0), (0.12, -0.02)], 7, smooth=70)
        f.rough(clod, 0.03, 7, k)
        parts.append(uv_box(f.place(clod, (x, y, -0.004), (0, 0, rand(0, 360)), rand(0.8, 1.5))))
    ob = gather(parts)
    for v in ob.data.vertices:
        v.co.z = max(v.co.z, -0.05)
    stain(ob, lambda c: 0.55 + 0.4 * noise.noise(c * 2.3))
    return done(ob, "roots", ao=0.2, samples=24)


def stump():
    """Felled in a hurry: a saw cut on one side, a torn hinge on the other."""
    random.seed("stump")
    r, cut = 0.33, 0.52
    g = clay.Grid((-0.85, -0.85, -0.09), (0.85, 0.85, 0.86), 0.017)
    p = g.p
    d = clay.limb(p, (0, 0, -0.2), (0.02, 0.0, 0.95), r * 1.03, r * 0.95)
    for k in range(6):
        a = TAU * k / 6 + rand(-0.25, 0.25)
        c, s, far = math.cos(a), math.sin(a), rand(0.58, 0.76)
        d = clay.smin(d, clay.limb(p, (c * 0.2, s * 0.2, 0.3), (c * far * 0.7, s * far * 0.7, 0.05), 0.13, 0.08), 0.13)
        d = clay.smin(d, clay.limb(p, (c * far * 0.7, s * far * 0.7, 0.05), (c * far, s * far, -0.05), 0.08, 0.04), 0.05)
    def bark(q):
        rope = 1 - 2.2 * np.abs(clay.noise3(q * (6, 6, 0.9), 3))
        plates = 1 - 2 * np.abs(clay.noise3(q * (17, 17, 4), 8))
        return -(0.026 * rope + 0.012 * plates + 0.02 * clay.fbm(q * 3, 2, 5))
    d = close(d, p, 0.14, bark)
    # The saw came from the front, the trunk tore off behind.
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    fibre = clay.noise3(np.stack([x * 26, y * 26, z * 0.6], axis=-1), 21)
    torn = cut + np.clip((y - 0.1) * 6, 0, 1) * (0.1 + 0.17 * np.abs(fibre) + 0.08 * clay.noise3(np.stack([x * 7, y * 7, z * 0], axis=-1), 9))
    kerf = 0.004 * np.sin(y * 190) + 0.07 * y * 0.3
    top = np.where(y < 0.1, cut + kerf, torn)
    d = np.maximum(d, z - top)
    # Rot has eaten the heart; an axe was left to fall twice.
    d = clay.smax(d, -clay.blob(p, (0.03, 0.02, cut + 0.02), (0.1, 0.085, 0.16)) + 0.012 * clay.fbm(p * 20, 2, 3), 0.02)
    for ang, at in ((14, (-0.12, -0.19)), (-9, (0.12, -0.14))):
        d = np.maximum(d, -clay.slabbox(p, (*at, cut + 0.02), (0.075, 0.011, 0.055), 0.004, (18, 0, ang)))
    d = np.maximum(d, -0.05 - z)
    ob = g.mesh(d, M("bark.dead"))
    drop_faces(ob, lambda c, n: (c[:, 2] < -0.036) & (n[:, 2] < -0.5))
    clay.crumbs(ob, 0.08)
    clay.reduce(ob, 1500, angle=48, spare=lambda c: c[:, 2] > 0.44)
    uv_box(ob)
    # The cut faces are bare wood.
    ob.data.materials.append(M("oldwood.rot"))
    rim = lambda c: math.hypot(c.x - 0.01, c.y)
    for q in ob.data.polygons:
        if (q.center.z > cut - 0.05 and q.normal.z > 0.3) or (q.center.z > cut - 0.2 and rim(q.center) < r * 0.6) or q.center.z > cut + 0.06:
            q.material_index = 1
    parts = [ob]
    # Tinder brackets on the damp side.
    for a, z, s in ((205, 0.3, 0.1), (214, 0.22, 0.075), (196, 0.17, 0.06), (30, 0.24, 0.08)):
        b = math.radians(a)
        shelf = f.lathe(M("bone"), [(0, 0.02), (0.55, 0.035), (0.95, 0.0), (1.0, -0.12), (0.7, -0.2), (0, -0.34)], 11, smooth=60, arc=180)
        for v in shelf.data.vertices:
            v.co.x *= 1 + 0.12 * math.sin(v.co.y * 5)
        f.place(shelf, scale=(s, s * 0.85, s))
        f.place(shelf, rot=(0, 0, a - 90))
        near = 0.315
        parts.append(uv_box(shaded(f.place(shelf, (near * math.cos(b), near * math.sin(b), z)), 0.35)))
    ob = gather(parts)
    stain(ob, lambda c: 0.75 * max(0, min(1, 1.15 - c.z / 0.5 + 0.6 * noise.noise(c * 2.2))) if c.z < 0.5 else 0.45 + 0.4 * noise.noise(c * 5))
    return done(ob, "stump", ao=0.3, samples=32)


PROPS = {
    "tree-a": tree_a,
    "tree-b": tree_b,
    "tree-c": tree_c,
    "tree-far-a": lambda: tree_a(far=True),
    "tree-far-b": lambda: tree_b(far=True),
    "tree-far-c": lambda: tree_c(far=True),
    "grass-a": grass_a,
    "grass-b": grass_b,
    "roots": roots,
    "stump": stump,
}
