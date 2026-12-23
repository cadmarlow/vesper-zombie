# Crypt: squat romanesque piers, groin vaults of rubble, wall arches, stairs.
# Bays of 3.6 m; everything here is older and rougher than the church above.
import math, random
import bmesh
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from nave import Vault, closing, damp, rib
from stone import (M, arch_loft, Arch, bond, build, chip, clean, done, gather, masonry, moulding, quad, stain, tint_faces, uv_box)

NEEDS = ("nave", "carving")
BAY, SPRING, CROWN = 1.8, 1.6, 2.95
REST = 1.52  # half distance between the faces of two piers, where the web lands


class Groin(Vault):
    """Two round barrels crossing, a little depressed, sagging with age."""

    def height(self, x, y):
        u, v = min(1, abs(x) / self.a), min(1, abs(y) / self.b)
        lo = min(u, v)
        return self.z + self.h * math.sqrt(max(0.0, 1 - lo ** 2.15))


def crypt_pier():
    S = M("limestone")
    g = clay.Grid((-0.33, -0.33, -0.03), (0.33, 0.33, SPRING + 0.02), 0.0125)
    p = g.p
    x, y, z = np.abs(p[..., 0]), np.abs(p[..., 1]), p[..., 2]
    r = np.hypot(x, y)
    # Plinth, crude attic base with a claw on each corner, swelling shaft.
    d = clay.slabbox(p, (0, 0, 0.065), (0.3, 0.3, 0.075), 0.015)
    d = np.minimum(d, np.hypot(r - 0.235, z - 0.185) - 0.05)
    d = np.minimum(d, np.maximum(r - 0.235, np.abs(z - 0.17) - 0.05))
    d = clay.smin(d, np.hypot(r - 0.222, z - 0.262) - 0.03, 0.015)
    d = np.minimum(d, np.maximum(r - 0.222, np.abs(z - 0.25) - 0.04))
    claw = clay.limb(np.stack([x, y, z], axis=-1), (0.17, 0.17, 0.2), (0.262, 0.262, 0.145), 0.05, 0.026)
    d = clay.smin(d, claw, 0.02)
    shaft = np.maximum(r - (0.212 + 0.012 * np.sin((z - 0.25) / 0.95 * math.pi)), np.abs(z - 0.72) - 0.5)
    d = clay.smin(d, shaft, 0.012)
    d = np.minimum(d, np.hypot(r - 0.213, z - 1.165) - 0.026)
    # Cushion capital: a cube cut by a sphere, its lunettes sunk by a ring.
    cube = np.maximum(np.maximum(x, y) - 0.275, np.maximum(1.17 - z, z - 1.47))
    ball = np.sqrt(r ** 2 + ((z - 1.52) * 1.02) ** 2) - 0.375
    cap = clay.smax(cube, ball, 0.012)
    face = np.maximum(x, y)
    side = np.minimum(x, y)
    lune = np.hypot(side, z - 1.475)
    cap = cap + np.where((face > 0.2) & (z < 1.475), 0.011 * np.exp(-((lune - 0.19) / 0.014) ** 2) + 0.009 * np.exp(-((lune - 0.15) / 0.012) ** 2), 0)
    d = np.minimum(d, cap)
    # Abacus: a slab with a chamfer.
    d = np.minimum(d, np.maximum(np.maximum(x, y) - np.interp(z, [1.46, 1.525, 1.53], [0.268, 0.3, 0.3]), np.maximum(1.465 - z, z - SPRING)))
    seed = 9.0
    wear = 0.005 + 0.007 * np.clip(1 - z / 0.7, 0, 1)
    d = d + wear * (0.4 + 1.5 * clay.fbm(p * 5, 4, seed) + 0.8 * np.abs(clay.fbm(p * 16, 3, seed + 3)))
    d = d + 0.05 * np.clip((clay.fbm(p * 3.1, 2, seed + 5) - 0.32) * 6, 0, 1)
    d = np.maximum(d, np.maximum(-0.012 - z, z - SPRING))
    ob = g.mesh(d, S)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    # The top stays: at eye level the abacus shows around the springers.
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.normal.z < -0.95 and q.calc_center_median().z < 0.0], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    clay.reduce(ob, 1800, angle=45)
    uv_box(ob)
    stain(ob, damp(0.7, 0.75, (SPRING + 0.1, 0.5, 0.4)))
    return done(ob, "crypt-pier", ao=0.4)


def crypt_vault():
    S, R = M("limestone"), M("masonry")
    v = Groin(BAY, BAY, REST, REST, SPRING, CROWN, (0, 0))
    seed = random.random() * 60
    rows, cols = 9, 7
    verts, faces, uvs = [], [], []

    def spot(front, sx, sy, s, t):
        r = s + (1 - s) * t
        across, along = REST * s, (BAY + 0.03 if t == 1 else REST * r)
        x, y = (across, along) if front else (along, across)
        z = v.height(x, y)
        # Laid by hand on a mound of earth: nothing in it is a true curve.
        e = (1 - t) * 0.6 + 0.4
        k = noise.fractal(Vector((sx * x * 1.4, sy * y * 1.4, seed)), 1, 2, 3) * 0.05 * e * min(1, (1 - s) * 5)
        return Vector((sx * x, sy * y, z + k))

    arcs = [0.0]
    pts = [Vector((REST * i / rows, 0, v.height(REST * i / rows, 2))) for i in range(rows + 1)]
    for a, b in zip(pts, pts[1:]):
        arcs.append(arcs[-1] + (b - a).length)
    for front in (True, False):
        for sx in (1, -1):
            for sy in (1, -1):
                base = len(verts)
                turned = (sx * sy > 0) == front
                # Courses run along the barrel: u follows its axis, v the curve.
                side = sx if front else sy
                shift = 0.0 if front else 1.13
                for i in range(rows + 1):
                    verts += [spot(front, sx, sy, i / rows, j / cols) for j in range(cols + 1)]
                for i in range(rows):
                    for j in range(cols):
                        q = [base + i * (cols + 1) + j, base + i * (cols + 1) + j + 1, base + (i + 1) * (cols + 1) + j + 1, base + (i + 1) * (cols + 1) + j]
                        ij = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                        if i == rows - 1:
                            q, ij = q[:3], ij[:3]
                            q[2] = base + rows * (cols + 1)
                        if not turned:
                            # Facing down, into the crypt.
                            q.reverse()
                            ij.reverse()
                        faces.append(q)
                        for (a, _), k in zip(ij, q):
                            along = verts[k].y if front else verts[k].x
                            uvs.append((along + shift, side * arcs[a]))
    web = clean(build(verts, faces, R, uvs), 2e-3)
    f.shade(web, 48)
    parts = [web]
    # Transverse arches: plain bands of voussoirs, half of each in this bay.
    band = [(-0.21, -0.06), (-0.21, 0.09), (-0.185, 0.115), (0.0, 0.115), (0.185, 0.115), (0.21, 0.09), (0.21, -0.06)]
    n = 6
    for along_x in (True, False):
        for sx in (1, -1):
            for sy in (1, -1):
                pts = []
                for i in range(n + 1):
                    a = math.pi / 2 * i / n
                    q = REST * math.cos(a) ** (2 / 2.15)
                    z = SPRING + (CROWN - SPRING) * math.sin(a)
                    pts.append(Vector((sx * q, sy * BAY, z)) if along_x else Vector((sx * BAY, sy * q, z)))
                half = 1 if (sx * sy > 0) == along_x else -1
                parts += rib(S, pts, profile=band, half=half, gap=0.016, tone=0.35)
    ob = gather(parts)

    def soot(c):
        q = noise.fractal(Vector((c.x * 0.7 + seed, c.y * 0.7, c.z * 0.6)), 1, 2, 4)
        return 0.75 * max(0, min(1, 0.15 + 0.75 * (c.z - SPRING) / (CROWN - SPRING) + q))
    stain(ob, soot)
    return done(ob, "crypt-vault", ao=0.7, ground=False)


def crypt_arch():
    """Wall arch framing a panel of bones; half of it is buried in the wall."""
    S = M("limestone")
    a = Arch(1.4, 1.1, SPRING)
    a.c, a.r = 0.12, 1.52  # nearly round, with a hint of a point
    a.a = a.r - a.c
    p = [(0.33, -0.25), (0.325, -0.272), (0.3, -0.275), (0.02, -0.275), (0.0, -0.255), (0.0, 0.25)]
    top = a.at(0)[1]
    a.z += 2.7 - top
    parts = [arch_loft(S, a, p, stones=7, gap=0.016, jitter=0.012, tone=0.35)]
    edge = (-BAY, 0, BAY, 3.12)
    low = a.z
    hole = [(-1.4, -0.1)] + [(-1.4, low - 0.01)] + a.outline(0.24, low, 9)[1:-1] + [(1.4, low - 0.01), (1.4, -0.1)]
    parts.append(masonry(S, bond(-BAY, BAY, 0, 3.12, (0.24, 0.36), (0.36, 0.8)), -0.25, holes=[hole], border=edge, worn=0.25, missing=0.03, relief=0.011, chips=0.25, tone=0.4))
    # Reveals of the jambs, and a rough impost under the arch.
    for s in (-1, 1):
        z = 0.0
        while z < low - 0.02:
            h = min(random.uniform(0.26, 0.4), low - z)
            if low - z - h < 0.12:
                h = low - z
            q = [(s * 1.4, -0.25, z + 0.006), (s * 1.4, 0.25, z + 0.006), (s * 1.4, 0.25, z + h - 0.006), (s * 1.4, -0.25, z + h - 0.006)]
            parts.append(tint_faces(quad(S, q if s < 0 else q[::-1]), random.random() * 0.35))
            z += h
        imp = f.box(S, (0.5, 0.56, 0.13), (s * 1.6, -0.02, low - 0.065), b=0.02, segments=1)
        parts.append(chip(uv_box(imp), 0.4, 0.035))
    parts.append(chip(uv_box(f.box(S, (3.6, 0.1, 0.2), (0, -0.26, 0.1), b=0.03, segments=1)), 0.3, 0.04))
    parts += closing(S, BAY, -0.25, 0.25, 0, 3.12)
    ob = gather(parts)
    stain(ob, damp(1.0, 0.8, (3.4, 1.5, 0.7)))
    return done(ob, "crypt-arch", ao=0.5)


def stair_block():
    """Eight steps hollowed by eight centuries of feet."""
    S = M("limestone")
    rise, run, w = 0.18, 0.32, 1.2
    parts = []
    for k in range(8):
        y0 = -1.28 + run * k
        cut = [-w, random.uniform(-0.5, 0.4), w]
        for a, b in zip(cut, cut[1:]):
            s = f.box(S, (b - a - 0.008, 1.28 - y0 if k == 7 else run + 0.12, rise - 0.006), b=0.02, segments=1)
            f.dense(s, 0.26)
            f.place(s, ((a + b) / 2, y0 + ((1.28 - y0) if k == 7 else run + 0.12) / 2, rise * (k + 0.5)))
            for v in s.data.vertices:
                # Worn in the middle, most at the nosing.
                hollow = math.exp(-((v.co.x + 0.12) / 0.62) ** 2) * max(0, 1 - (v.co.y - y0) / 0.26)
                if v.co.z > rise * (k + 0.5):
                    v.co.z -= 0.042 * hollow
                    v.co.y += 0.014 * hollow
            f.rough(s, 0.006, 5, k)
            chip(s, 0.05, 0.03, angle=20)
            uv_box(s)
            parts.append(tint_faces(s, random.random() * 0.3))
    for s in (-1, 1):
        # Rough flanks under the treads.
        pts = [(s * (w - 0.012), 1.28, 0.0)] + [(s * (w - 0.012), 1.28, rise * 8 - 0.02)]
        for k in range(7, -1, -1):
            y0 = -1.28 + run * k
            pts += [(s * (w - 0.012), y0 + 0.015, rise * (k + 1) - 0.02), (s * (w - 0.012), y0 + 0.015, rise * k)]
        parts.append(quad(S, pts if s > 0 else pts[::-1]))
    parts.append(quad(S, [(-w, 1.27, 0), (-w, 1.27, 1.42), (w, 1.27, 1.42), (w, 1.27, 0)]))
    # Dark core behind the joints between the treads.
    line = [(y, rise * k + h) for k, y in enumerate(-1.28 + run * k + 0.03 for k in range(8)) for h in (0.0, rise - 0.03)] + [(1.27, rise * 8 - 0.03)]
    parts.append(tint_faces(moulding(S, line, -w + 0.02, w - 0.02, 3.0, smooth=None), 0.7))
    ob = gather(parts)
    stain(ob, damp(1.5, 0.5))
    return done(ob, "stair-block", ao=0.4)


PROPS = {
    "crypt-pier": crypt_pier,
    "crypt-vault": crypt_vault,
    "crypt-arch": crypt_arch,
    "stair-block": stair_block,
}
