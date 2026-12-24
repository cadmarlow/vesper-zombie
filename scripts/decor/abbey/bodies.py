# The dead: bodies sewn in sackcloth, on the ground, against the walls and at
# the end of a rope; the dried ones of the crypt; the gibbet.
#
# A body is a distance field built on its joints. The shroud is the same field
# swollen by the slack of the cloth, drawn tight wherever a rope goes round.
import math, random
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import clay
import forge as f
from bones import a_skull, long_bone
from light import chain, hoop
from relief import drape, folds, hewn
from stone import M, PALETTE, done, gather, loft, noise_at, quad, stain, tint_faces, uv_box

NEEDS = ("bones", "light", "relief")
TAU = math.pi * 2
# Winding sheets (scripts/surfaces/sets/shroud.mjs): sackcloth, linen, and what
# is left of it after a few centuries.
PALETTE.update({
    "shroud": ((0.6, 0.52, 0.4), 0.9, 1.0),
    "shroud.linen": ((0.72, 0.68, 0.6), 0.9, 1.0),
    "shroud.rot": ((0.42, 0.33, 0.23), 0.95, 1.0),
})


# ------------------------------------------------------------------ anatomy
def basis(up, front):
    """Rows: right, front, up of a body part."""
    u = np.array(Vector(up).normalized(), dtype=np.float32)
    w = Vector(front)
    w = w - Vector(up).normalized() * w.dot(Vector(up).normalized())
    w = np.array(w.normalized(), dtype=np.float32)
    return np.stack([np.cross(w, u), w, u])


def egg(p, c, axes, radii):
    q = (p - np.asarray(c, dtype=np.float32)) @ axes.T
    return clay.blob(q, (0, 0, 0), radii)


def skull_shape(p, c, axes, gape=1.0):
    """Head with the face still to be guessed under a cloth."""
    q = (p - np.asarray(c, dtype=np.float32)) @ axes.T
    s = np.stack([np.abs(q[..., 0]), q[..., 1], q[..., 2]], axis=-1)
    d = clay.blob(q, (0, -0.014, 0.03), (0.076, 0.096, 0.086))
    d = clay.smin(d, clay.blob(q, (0, 0.036, -0.045), (0.056, 0.056, 0.066)), 0.04)
    d = clay.smin(d, clay.blob(q, (0, 0.066 - 0.012 * gape, -0.104 - 0.012 * gape), (0.026, 0.024, 0.02)), 0.03)
    d = clay.smin(d, clay.limb(s, (0, 0.08, 0.014), (0.045, 0.066, 0.012), 0.017), 0.02)
    d = clay.smin(d, clay.limb(s, (0.05, 0.05, -0.03), (0.062, 0.01, -0.035), 0.016), 0.02)
    d = clay.smin(d, clay.limb(q, (0, 0.092, 0.0), (0, 0.113, -0.034), 0.008, 0.014), 0.012)
    d = clay.smax(d, -clay.blob(s, (0.032, 0.105, -0.01), (0.021, 0.026, 0.015)), 0.016)
    d = clay.smax(d, -clay.blob(q, (0, 0.108, -0.072), (0.022, 0.03, 0.012 + 0.01 * gape)), 0.014)
    return d


def body(p, j, k=0.06, arms=True, legs=True, head=True, thin=1.0):
    """Distance to a human body. j: joints, pairs for the two sides, and the
    axes `up`, `front` of the trunk and `crown`, `face` of the head."""
    trunk = basis(j["up"], j["front"])
    low = basis(j.get("up2", j["up"]), j.get("front2", j["front"]))
    d = egg(p, j["chest"], trunk, (0.15 * thin, 0.105 * thin, 0.21))
    d = clay.smin(d, egg(p, j["pelvis"], low, (0.16 * thin, 0.105 * thin, 0.125)), 0.1)
    middle = [(a + b) / 2 for a, b in zip(j["chest"], j["pelvis"])]
    d = clay.smin(d, egg(p, middle, low, (0.125 * thin, 0.08 * thin, 0.19)), 0.05)
    a, b = j["shoulder"]
    d = clay.smin(d, clay.limb(p, a, b, 0.058), 0.05)
    d = clay.smin(d, clay.limb(p, j["neck"], [(q + w) / 2 for q, w in zip(a, b)], 0.05, 0.07), 0.05)
    d = clay.smin(d, clay.limb(p, j["head"], j["neck"], 0.045, 0.05), 0.04)
    if head:
        d = clay.smin(d, skull_shape(p, j["head"], basis(j["crown"], j["face"])), 0.025)
    for e in (0, 1):
        if arms:
            d = clay.smin(d, clay.limb(p, j["shoulder"][e], j["elbow"][e], 0.05 * thin, 0.04 * thin), k)
            d = clay.smin(d, clay.limb(p, j["elbow"][e], j["hand"][e], 0.04 * thin, 0.03 * thin), k * 0.8)
        if legs:
            d = clay.smin(d, clay.limb(p, j["hip"][e], j["knee"][e], 0.083 * thin, 0.056 * thin), k)
            d = clay.smin(d, clay.limb(p, j["knee"][e], j["ankle"][e], 0.056 * thin, 0.038 * thin), k * 0.8)
            d = clay.smin(d, clay.limb(p, j["ankle"][e], j["toe"][e], 0.036, 0.026), k * 0.6)
    return d


def ridge(n, sharp=1.6):
    """Crests of cloth: rounded on top, meeting in narrow valleys."""
    return np.clip(1 - np.abs(n) * 2.1, 0, 1) ** sharp


def slack(p, ropes, along, seed, loose=0.02, tight=0.004, grain=1.0, seam=None):
    """How far the cloth stands off the body. ropes: (centre, axis, reach).
    along: direction the folds follow. seam: distance to the free edge of the
    sheet, positive on the side where it lies double."""
    t = np.array(Vector(along).normalized(), dtype=np.float32)
    a = np.array(Vector(along).orthogonal().normalized(), dtype=np.float32)
    b = np.cross(t, a)
    s, u, v = p @ t, p @ a, p @ b
    free = np.ones(p.shape[:-1], dtype=np.float32)
    pleat = np.zeros_like(free)
    for c, n, reach in ropes:
        c, n = np.asarray(c, dtype=np.float32), np.array(Vector(n).normalized(), dtype=np.float32)
        q = p - c
        away = np.abs(q @ n)
        near = np.linalg.norm(q - (q @ n)[..., None] * n, axis=-1) < reach
        free = np.where(near, np.minimum(free, 1 - np.exp(-(away / 0.075) ** 2)), free)
        # Gathers fanning out of the knot.
        x, y = np.array(Vector(n).orthogonal().normalized(), dtype=np.float32), None
        y = np.cross(n, x)
        ang = np.arctan2(q @ y, q @ x)
        wave = np.cos(ang * 13 + 3.4 * clay.noise3(np.stack([np.cos(ang), np.sin(ang), q @ n * 3], axis=-1) * 1.7, seed)) * 0.5 + 0.5
        pleat = np.where(near, np.maximum(pleat, wave * np.exp(-away / 0.085) * np.clip(away / 0.018, 0, 1)), pleat)
    q1 = np.stack([s * 2.1 * grain, u * 13 * grain + s * 1.9, v * 13 * grain - s * 1.2], axis=-1)
    q2 = np.stack([s * 5.2 * grain + u * 7, u * 8 * grain - s * 4.4, v * 8 * grain], axis=-1)
    q3 = np.stack([s * 6 * grain - u * 5, u * 25 * grain + s * 5, v * 25 * grain], axis=-1)
    long_, cross, fine = ridge(clay.noise3(q1, seed)), ridge(clay.noise3(q2, seed + 5), 2.0), ridge(clay.noise3(q3, seed + 7), 1.4)
    where = np.clip(0.5 + 1.1 * clay.noise3(p * 3.1, seed + 9), 0, 1)
    off = tight + loose * (0.25 + 0.75 * free) * (0.12 + 0.8 * long_ * where + 0.55 * cross * (1 - 0.7 * where) + 0.2 * fine)
    if seam is not None:
        off = off + 0.0085 * np.clip(seam / 0.004, 0, 1) * np.exp(-np.clip(seam, 0, 9) / 0.09)
    return off + 0.0095 * pleat - 0.008 * (1 - free)


def wound(ob, spine, back, r=0.17):
    """Texture wound around the body: its folds follow the `spine`, a line of
    points, and it closes on the side of `back`, where nobody looks."""
    P = [np.array(q, dtype=np.float32) for q in spine]
    co = clay.coords(ob)
    best, along, turn = np.full(len(co), 1e9), np.zeros(len(co)), np.zeros(len(co))
    run = 0.0
    for a, b in zip(P, P[1:]):
        length = float(np.linalg.norm(b - a))
        t = (b - a) / length
        s = np.clip((co - a) @ t, 0 if run else -9, length if b is not P[-1] else 9)
        out = co - a - s[:, None] * t
        y = np.array(back, dtype=np.float32)
        y = y - t * (y @ t)
        y /= np.linalg.norm(y)
        x = np.cross(t, y)
        d = np.linalg.norm(out, axis=1)
        near = d < best
        best = np.where(near, d, best)
        along = np.where(near, run + s, along)
        turn = np.where(near, np.arctan2(out @ x, -(out @ y)), turn)
        run += length
    me = ob.data
    loops = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", loops)
    a = turn[loops]
    for q in me.polygons:
        own = slice(q.loop_start, q.loop_start + q.loop_total)
        if a[own].max() - a[own].min() > math.pi:
            a[own] = np.where(a[own] < 0, a[own] + TAU, a[own])
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = np.stack([a * r + random.random(), along[loops] + random.random()], axis=-1).astype(np.float32)
    me.uv_layers.new(name="uv").data.foreach_set("uv", uv.ravel())
    return ob


# -------------------------------------------------------------------- ropes
class Skin:
    """Surface of a wrapped body, to lay ropes on it."""

    def __init__(self, ob):
        me = ob.data
        co = [v.co.copy() for v in me.vertices]
        self.tree = BVHTree.FromPolygons(co, [tuple(q.vertices) for q in me.polygons])

    def toward(self, start, end, lift=0.004, floor=None):
        a, b = Vector(start), Vector(end)
        hit = self.tree.ray_cast(a, (b - a).normalized(), (b - a).length)
        q = hit[0] - (b - a).normalized() * lift if hit[0] else b
        if floor is not None:
            q.z = max(q.z, floor)
        return q


def rope_round(skin, c, n, turns=2, r=0.0065, steps=15, floor=None, pitch=2.1, slot="burlap.rope"):
    """Cord wound tight around the body, axis n through c."""
    c, n = Vector(c), Vector(n).normalized()
    x = n.orthogonal().normalized()
    y = n.cross(x)
    start = random.random() * TAU
    pts = []
    count = int(steps * turns)
    for i in range(count + 1):
        a = start + TAU * i / steps
        off = n * (r * pitch * (i / steps - turns / 2) + random.uniform(-0.002, 0.002))
        pts.append(skin.toward(c + off + (x * math.cos(a) + y * math.sin(a)) * 0.6, c + off, r * 0.4, floor))
    return uv_box(f.tube(M(slot), pts, r, 5)), pts


def knot(at, size=0.017, r=0.006, slot="burlap.rope"):
    pts = []
    for i in range(10):
        t = TAU * i / 10
        pts.append(Vector(((2 + math.cos(3 * t)) * math.cos(2 * t), (2 + math.cos(3 * t)) * math.sin(2 * t), 1.4 * math.sin(3 * t))) * size / 3)
    ob = f.tube(M(slot), pts, r, 4, closed=True)
    return uv_box(f.place(ob, at, [random.uniform(0, 360) for _ in range(3)]))


def tail(points, r=0.0058, slot="burlap.rope"):
    """Loose end of a cord, frayed."""
    pts = f.rounded([Vector(q) for q in points], 0.05, steps=3)
    n = len(pts)
    return uv_box(f.tube(M(slot), pts, r, 5, radii=[r * (1 if i < n - 1 else 0.45) for i in range(n)]))


def hand(side=1, curl_=0.5, slot="leather.skin", triangles=330, arm=0.0):
    """Hand of a dead man hanging along -Z: palm toward -Y, thumb on +X for
    side 1. arm: length of bare forearm above the wrist (z = 0)."""
    g = clay.Grid((-0.075, -0.095, -0.21), (0.075, 0.055, max(0.02, arm)), 0.0036 if not arm else 0.0048)
    p = g.p.copy()
    p[..., 0] *= side
    d = clay.slabbox(p, (0.0, 0.0, -0.055), (0.038, 0.012, 0.045), 0.011)
    d = clay.smin(d, clay.limb(p, (0, 0, 0.0), (0, 0, -0.03), 0.024, 0.027), 0.015)
    if arm:
        d = clay.smin(d, clay.limb(p, (0, 0.004, arm + 0.05), (0, 0, 0), 0.041, 0.024), 0.012)
    c = curl_
    for i, (x, l) in enumerate(((0.029, 0.075), (0.0095, 0.083), (-0.01, 0.077), (-0.028, 0.06))):
        w = 0.0083 - 0.0006 * i
        a = (x, 0.0, -0.095)
        k = c * (0.85 + 0.12 * i)
        b = (x * 1.08, -l * 0.42 * math.sin(k * 0.7), -0.095 - l * 0.45 * math.cos(k * 0.7))
        e = (x * 1.1, b[1] - l * 0.32 * math.sin(k * 1.6), b[2] - l * 0.32 * math.cos(k * 1.6))
        t = (x * 1.1, e[1] - l * 0.26 * math.sin(k * 2.2), e[2] - l * 0.26 * math.cos(k * 2.2))
        for u, v, r0, r1 in ((a, b, w * 1.08, w), (b, e, w, w * 0.92), (e, t, w * 0.92, w * 0.74)):
            d = clay.smin(d, clay.limb(p, u, v, r0, r1), 0.0045)
    d = clay.smin(d, clay.limb(p, (0.03, -0.004, -0.028), (0.053, -0.02, -0.062), 0.0135, 0.0105), 0.012)
    d = clay.smin(d, clay.limb(p, (0.053, -0.02, -0.062), (0.05, -0.036, -0.094), 0.0102, 0.0078), 0.005)
    # Tendons under a skin that dries.
    d = d + 0.0009 * np.cos(p[..., 0] * 330) * np.clip(p[..., 1] * 90, 0, 1) + 0.0007 * clay.fbm(p * 60, 2, side)
    ob = g.mesh(d, M(slot))
    if arm:
        open_top(ob, arm - 0.004)
    return uv_box(clay.reduce(ob, triangles, angle=75))


def open_top(ob, z):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.calc_center_median().z > z], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


def foot(side=1, slot="leather.skin", triangles=300, leg=0.2):
    """Bare foot hanging, toes toward -Y and down; ankle at the origin."""
    g = clay.Grid((-0.07, -0.2, -0.17), (0.07, 0.07, leg), 0.0046)
    p = g.p.copy()
    p[..., 0] *= side
    d = clay.limb(p, (0, 0.012, leg + 0.05), (0, 0, 0), 0.043, 0.031)
    d = clay.smin(d, clay.blob(p, (0, 0.025, -0.045), (0.029, 0.031, 0.035)), 0.02)
    d = clay.smin(d, clay.limb(p, (0.002, -0.005, -0.03), (0.004, -0.095, -0.1), 0.034, 0.024), 0.025)
    d = clay.smin(d, clay.limb(p, (0.022, -0.075, -0.088), (-0.028, -0.07, -0.092), 0.019, 0.016), 0.02)
    for i, x in enumerate((0.026, 0.007, -0.007, -0.02, -0.032)):
        r = 0.0125 if not i else 0.0085 - 0.0005 * i
        d = clay.smin(d, clay.limb(p, (x, -0.098 + 0.005 * i, -0.105), (x * 1.05, -0.128 + 0.009 * i, -0.137 + 0.004 * i), r, r * 0.9), 0.005)
    d = clay.smin(d, clay.ball(p, (0.024, 0.0, -0.005), 0.014), 0.01)
    d = clay.smin(d, clay.ball(p, (-0.025, 0.004, -0.012), 0.013), 0.01)
    d = d + 0.0009 * clay.fbm(p * 50, 2, side + 4)
    ob = g.mesh(d, M(slot))
    open_top(ob, leg - 0.004)
    return uv_box(clay.reduce(ob, triangles, angle=75))


def blood(*spots, drip=None):
    """Free mask on cloth. spots: (x, y, z, radius, strength). Soaked in the
    middle, a dry brown border torn by the weave around it."""
    def fn(c):
        v = 0.0
        for x, y, z, r, s in spots:
            q = math.dist((c.x, c.y, c.z), (x, y, z)) / r
            q += 0.55 * noise_at(c.x * 9 + x, c.y * 9, c.z * 9) + 0.3 * noise_at(c.x * 23, c.y * 23, c.z * 23 + y)
            v = max(v, s * min(1.0, max(0.0, 1.05 - q) * 1.15))
        if drip:
            v = max(v, drip(c))
        return v
    return fn


# ------------------------------------------------------------ on the ground
LYING = dict(up=(0, 1, 0), front=(0, 0, 1), chest=(0, 0.35, 0.118), pelvis=(0, -0.03, 0.108), neck=(0, 0.55, 0.095), head=(0.0, 0.695, 0.107),
             crown=(0.06, 1, 0.02), face=(0.16, 0.06, 1), shoulder=((-0.155, 0.47, 0.085), (0.155, 0.47, 0.085)), elbow=((-0.205, 0.2, 0.095), (0.205, 0.2, 0.095)),
             hand=((0.035, 0.24, 0.235), (-0.045, 0.29, 0.245)), hip=((-0.085, -0.09, 0.1), (0.085, -0.09, 0.1)), knee=((-0.072, -0.47, 0.112), (0.072, -0.46, 0.12)),
             ankle=((-0.05, -0.82, 0.068), (0.05, -0.81, 0.07)), toe=((-0.06, -0.875, 0.185), (0.075, -0.865, 0.175)))


def on_floor(p, d, spread, seed):
    """Cloth lying on the floor around the body, and the flat of its back."""
    plan = d.min(axis=2)[:, :, None]
    n = clay.fbm(p * np.array((6, 6, 0), dtype=np.float32), 3, seed)
    skirt = clay.smax(plan - spread * (0.5 + 1.3 * np.clip(n + 0.2, 0, 1)), p[..., 2] - 0.012 - 0.03 * ridge(clay.fbm(p * np.array((9, 5, 0), dtype=np.float32), 2, seed + 3)) * np.clip(1 - plan / 0.06, 0, 1), 0.012)
    d = clay.smin(d, skirt, 0.03)
    return np.maximum(d, -p[..., 2] - 0.003)


def sleeve(p, d, c, axis, length, r, seed):
    """Cloth gathered past the last rope: a twisted tuft."""
    a = np.asarray(c, dtype=np.float32)
    n = np.array(Vector(axis).normalized(), dtype=np.float32)
    q = p - a
    s = q @ n
    x = np.array(Vector(axis).orthogonal().normalized(), dtype=np.float32)
    y = np.cross(n, x)
    ang, rad = np.arctan2(q @ y, q @ x), np.linalg.norm(q - s[..., None] * n, axis=-1)
    t = np.clip(s / length, 0, 1)
    wide = r * (0.55 + 0.9 * t ** 0.7) * (1 + 0.26 * np.cos(ang * 7 + s * 30 + seed) * (0.4 + t))
    tuft = clay.smax(rad - wide, np.maximum(-s - 0.03, s - length * (0.86 + 0.22 * np.cos(ang * 3 + seed))), 0.008)
    return clay.smin(d, tuft * 0.8, 0.014)


def shroud_a():
    """On its back, arms crossed, the mouth open under the sackcloth."""
    random.seed("shroud-a")
    B = M("shroud")
    j = LYING
    g = clay.Grid((-0.34, -1.06, -0.012), (0.34, 0.96, 0.33), 0.0078)
    p = g.p
    ropes = [((0, 0.565, 0.1), (0, 1, 0), 0.4), ((0, 0.07, 0.1), (0.1, 1, 0), 0.4), ((0, -0.42, 0.1), (-0.08, 1, 0), 0.4), ((0, -0.775, 0.07), (0, 1, 0), 0.4)]
    skin = body(p, j, 0.085)
    seam = p[..., 0] - 0.05 - 0.05 * np.sin(p[..., 1] * 4 + 0.6) - 0.012 * clay.noise3(p * 9, 3)
    d = skin - slack(p, ropes, (0, 1, 0), 3.0, loose=0.034, seam=np.where(p[..., 2] > 0.1, seam, -1))
    d = sleeve(p, d, (0, 0.8, 0.09), (0.1, 1, -0.15), 0.1, 0.04, 1.0)
    d = on_floor(p, d, 0.035, 2.0)
    cloth = g.mesh(d, B)
    s = Skin(cloth)
    parts = []
    for c, n, _ in ropes:
        cord, pts = rope_round(s, c, n, 2, floor=0.005)
        top = max(pts, key=lambda q: q.z)
        parts += [cord, knot(top + Vector((0, 0, 0.004)))]
        side = random.choice((-1, 1))
        parts.append(tail([top, *(s.toward((top.x + side * dx, top.y + dy, 0.5), (top.x + side * dx, top.y + dy, 0), 0.004, 0.006) for dx, dy in ((0.04, 0.02), (0.085, 0.05), (0.12, 0.045)))]))
    cloth = wound(clay.reduce(cloth, 2000, angle=65), [(0, -1.0, 0.1), (0, 0.9, 0.1)], (0, 0, -1))
    ob = gather([cloth, *parts])
    stain(ob, blood((0.02, 0.66, 0.22, 0.09, 0.8), (-0.05, 0.27, 0.24, 0.13, 0.75), (-0.17, 0.05, 0.06, 0.13, 0.6), (0.06, 0.56, 0.0, 0.17, 0.75), (0.07, -0.5, 0.14, 0.07, 0.45)))
    return done(f.place(ob, (0, 0.04, 0), scale=0.95), "shroud-a", ao=0.2, wear=0.3, dirt=0.75, least=0.3)


def shroud_b():
    """In linen, turned on its side, one arm slipped out of the sheet."""
    random.seed("shroud-b")
    L = M("shroud.linen")
    j = dict(LYING, front=(0.62, 0, 0.78), front2=(0.8, 0, 0.6), chest=(-0.02, 0.35, 0.128), pelvis=(-0.02, -0.03, 0.125), neck=(0.0, 0.54, 0.12), head=(0.035, 0.68, 0.115), crown=(0.22, 1, 0.0), face=(0.9, -0.12, 0.42),
             shoulder=((-0.13, 0.46, 0.19), (0.11, 0.47, 0.075)), elbow=((-0.05, 0.2, 0.25), (0.19, 0.24, 0.06)), hand=((0.09, 0.09, 0.2), (0.3, 0.05, 0.05)),
             hip=((-0.06, -0.09, 0.185), (0.02, -0.09, 0.08)), knee=((0.1, -0.42, 0.19), (0.14, -0.45, 0.075)), ankle=((-0.03, -0.77, 0.11), (0.0, -0.8, 0.05)), toe=((0.08, -0.84, 0.12), (0.12, -0.86, 0.045)))
    g = clay.Grid((-0.33, -1.02, -0.012), (0.37, 0.92, 0.36), 0.0078)
    p = g.p
    ropes = [((0.01, 0.545, 0.11), (0.1, 1, 0), 0.4), ((0.0, 0.03, 0.12), (-0.12, 1, 0), 0.4), ((0.05, -0.66, 0.1), (0.2, 1, 0), 0.4)]
    skin = body(p, j, 0.08)
    seam = p[..., 0] + 0.04 - 0.06 * np.sin(p[..., 1] * 3.4) - 0.012 * clay.noise3(p * 9, 5)
    d = skin - slack(p, ropes, (0.1, 1, 0), 11.0, loose=0.034, grain=1.05, seam=np.where(p[..., 2] > 0.1, seam, -1))
    d = sleeve(p, d, (-0.02, -0.86, 0.06), (-0.1, -1, 0.0), 0.12, 0.05, 2.0)
    d = on_floor(p, d, 0.06, 6.0)
    cloth = g.mesh(d, L)
    s = Skin(cloth)
    parts = []
    for c, n, _ in ropes:
        cord, pts = rope_round(s, c, n, 2, floor=0.005)
        top = max(pts, key=lambda q: q.z)
        parts += [cord, knot(top + Vector((0, 0, 0.004)))]
    arm = hand(1, 0.75, arm=0.13, triangles=420)
    f.place(arm, rot=(90, 0, 0))
    f.place(arm, rot=(0, 0, 232))
    parts.append(f.place(arm, (0.3, 0.04, 0.034)))
    cloth = wound(clay.reduce(cloth, 2000, angle=65), [(0, -1.0, 0.1), (0, 0.9, 0.1)], (0, 0, -1))
    ob = gather([cloth, *parts])
    stain(ob, blood((0.12, 0.66, 0.15, 0.1, 0.85), (0.12, 0.2, 0.2, 0.13, 0.8), (0.2, 0.14, 0.02, 0.12, 0.7), (-0.05, -0.12, 0.03, 0.17, 0.5), (0.36, -0.01, 0.03, 0.05, 0.4)))
    return done(f.place(ob, (0, 0.05, 0), scale=0.95), "shroud-b", ao=0.2, wear=0.3, dirt=0.75, least=0.3)


def shroud_c():
    """Left sitting against a wall, the head fallen on the chest. The wall is
    behind it, toward +Y."""
    random.seed("shroud-c")
    B = M("shroud")
    j = dict(up=(0.05, 0.22, 1), front=(0, -1, 0.1), up2=(0, 0.5, 0.8), front2=(0, -0.8, 0.5), chest=(0.01, 0.19, 0.46), pelvis=(0, 0.13, 0.125), neck=(0.02, 0.2, 0.66), head=(0.065, 0.085, 0.765),
             crown=(0.35, -0.42, 0.9), face=(0.12, -0.9, -0.5), shoulder=((-0.16, 0.22, 0.575), (0.165, 0.2, 0.56)), elbow=((-0.21, 0.08, 0.33), (0.215, 0.06, 0.32)), hand=((-0.03, -0.09, 0.25), (0.05, -0.1, 0.235)),
             hip=((-0.085, 0.05, 0.11), (0.085, 0.05, 0.11)), knee=((-0.12, -0.34, 0.27), (0.13, -0.38, 0.12)), ankle=((-0.06, -0.62, 0.06), (0.08, -0.77, 0.06)), toe=((-0.07, -0.7, 0.16), (0.12, -0.8, 0.17)))
    g = clay.Grid((-0.36, -0.95, -0.012), (0.36, 0.42, 0.95), 0.0088)
    p = g.p
    ropes = [((0.03, 0.17, 0.675), (0.1, -0.35, 1), 0.2), ((0, 0.13, 0.33), (0, 0.1, 1), 0.34), ((0.0, -0.58, 0.08), (0, 1, 0), 0.25)]
    d = body(p, j, 0.085)
    seam = p[..., 0] - 0.03 - 0.05 * np.sin(p[..., 2] * 5) - 0.012 * clay.noise3(p * 9, 5)
    off = np.where(p[..., 2] + p[..., 1] * 0.55 > 0.26, slack(p, ropes, (0, 0.15, 1), 21.0, loose=0.034, seam=np.where(p[..., 1] < 0.12, seam, -1)),
                   slack(p, ropes, (0, 1, 0.1), 21.0, loose=0.04))
    d = d - off
    # The sheet hangs between the arms and the lap.
    d = clay.smin(d, clay.blob(p, (0, -0.02, 0.2), (0.15, 0.13, 0.09)) - 0.4 * (off - 0.01), 0.06)
    d = sleeve(p, d, (0.03, -0.77, 0.05), (0.1, -1, -0.05), 0.12, 0.055, 4.0)
    d = on_floor(p, d, 0.05, 9.0)
    cloth = g.mesh(d, B)
    s = Skin(cloth)
    parts = []
    for c, n, _ in ropes:
        cord, pts = rope_round(s, c, n, 2, floor=0.005)
        front = min(pts, key=lambda q: q.y - (q.z if c[2] < 0.2 else 0))
        parts += [cord, knot(front)]
    parts.append(tail([(0.05, -0.02, 0.335), *(s.toward((x, -0.9, z), (x, 0.3, z), 0.004) for x, z in ((0.06, 0.29), (0.09, 0.25)))]))
    cloth = wound(clay.reduce(cloth, 2100, angle=65), [(0.02, -0.85, 0.06), (0, -0.36, 0.17), (0, 0.06, 0.15), (0.01, 0.19, 0.46), (0.06, 0.1, 0.8)], (0, 0.7, -0.7))
    ob = gather([cloth, *parts])
    stain(ob, blood((0.07, 0.0, 0.7, 0.1, 0.85), (0.05, 0.05, 0.5, 0.14, 0.75), (0.0, -0.1, 0.26, 0.14, 0.65), (0.0, 0.1, 0.0, 0.3, 0.6)))
    return done(f.place(ob, (0, 0.2, 0), scale=0.97), "shroud-c", ao=0.22, wear=0.3, dirt=0.75, least=0.25)


# ------------------------------------------------------------- hanged
def cord(points, r=0.0115, slot="burlap.rope", strands=3, pitch=0.05):
    """Laid rope: a section with three lobes that turns as it goes."""
    P = [Vector(q) for q in points]
    total = sum((b - a).length for a, b in zip(P, P[1:]))
    n = max(4, round(total / (pitch * 0.45)))
    rings = []

    def at(s):
        for a, b in zip(P, P[1:]):
            l = (b - a).length
            if s <= l or b is P[-1]:
                return a + (b - a) * min(1, s / l), (b - a).normalized()
            s -= l
    up = None
    for i in range(n + 1):
        c, t = at(total * i / n)
        up = (t.orthogonal() if up is None else up - t * up.dot(t)).normalized()
        side = t.cross(up)
        turn = total * i / n / pitch * TAU / strands
        rings.append([c + (up * math.cos(a) + side * math.sin(a)) * r * (1 + 0.2 * math.cos(strands * (a - turn))) for a in (TAU * k / (strands * 2) for k in range(strands * 2))])
    return uv_box(loft(M(slot), rings, cap=(True, True), smooth=50))


def hanged_a():
    """By the neck, a sack over the head, bare feet under the hem."""
    random.seed("hanged-a")
    B = M("shroud")
    top = -0.5
    j = dict(up=(0, 0, 1), front=(0, -1, 0), chest=(0.0, 0.0, top - 0.43), pelvis=(0.005, 0.005, top - 0.81), neck=(0.0, 0.01, top - 0.22), head=(0.05, -0.045, top - 0.1),
             crown=(0.52, -0.42, 0.9), face=(0.1, -1, -0.45), shoulder=((-0.132, 0.015, top - 0.36), (0.135, 0.015, top - 0.385)), elbow=((-0.175, 0.03, top - 0.64), (0.178, 0.03, top - 0.67)),
             hand=((-0.165, -0.03, top - 0.88), (0.165, -0.03, top - 0.9)), hip=((-0.082, 0.005, top - 0.87), (0.082, 0.005, top - 0.87)), knee=((-0.07, -0.02, top - 1.28), (0.075, -0.025, top - 1.27)),
             ankle=((-0.055, 0.03, top - 1.62), (0.065, 0.025, top - 1.6)), toe=((-0.06, -0.05, top - 1.7), (0.07, -0.06, top - 1.68)))
    hem = top - 1.42
    g = clay.Grid((-0.31, -0.25, hem - 0.1), (0.31, 0.25, top + 0.12), 0.0085)
    p = g.p
    ropes = [((0.012, -0.005, top - 0.205), (0.35, -0.3, 1), 0.16), ((0, 0, top - 0.66), (0.05, 0, 1), 0.4), ((0, 0, top - 1.2), (-0.06, 0, 1), 0.4)]
    d = body(p, j, 0.09)
    z = p[..., 2]
    # Everything hangs: the folds run down and widen below the last cord.
    flare = np.clip((top - 1.16 - z) / 0.3, 0, 1)
    ang = np.arctan2(p[..., 1], p[..., 0])
    skirt = np.hypot(p[..., 0] / 1.25, p[..., 1]) - 0.105 - 0.035 * flare - 0.024 * flare * np.cos(ang * 8 + 2.2 * np.sin(ang * 2 + 1) + z * 2)
    d = np.where(z < top - 0.95, clay.smin(d, np.maximum(skirt, z - (top - 0.98)), 0.05), d)
    seam = p[..., 0] + 0.05 - 0.04 * np.sin(z * 4) - 0.01 * clay.noise3(p * 9, 5)
    d = d - slack(p, ropes, (0, 0, 1), 31.0, loose=0.036, seam=np.where(p[..., 1] < 0, seam, -1))
    edge = hem + 0.05 * clay.noise3(np.stack([ang * 1.4, ang * 0, ang * 0], axis=-1), 3) + 0.018 * clay.fbm(p * 16, 2, 8)
    d = np.maximum(d, edge - z)
    # Open underneath: one looks into the dark of the sack.
    d = clay.smax(d, -np.maximum(skirt + 0.02, z - (hem + 0.16)), 0.004)
    cloth = g.mesh(d, B)
    s = Skin(cloth)
    parts = []
    for i, (c, n, _) in enumerate(ropes):
        ring, pts = rope_round(s, c, n, 2, r=0.0095 if not i else 0.0065)
        parts.append(ring)
        if i:
            front = min(pts, key=lambda q: q.y)
            parts += [knot(front), tail([front, front + Vector((0.01, -0.012, -0.05)), front + Vector((0.004, -0.006, -0.12))])]
    # The noose: its knot behind the ear pushes the head over.
    ear = s.toward((-0.4, 0.05, top - 0.15), (0.02, 0.0, top - 0.17), -0.01)
    parts.append(cord([ear + Vector((0.012, 0, -0.03)), ear + Vector((-0.006, 0, 0.05)), (-0.018, 0.006, top + 0.12), (0, 0, 0)], 0.0115))
    for k in range(6):
        # Turns of the hangman's knot.
        z = ear.z - 0.005 + k * 0.021
        parts.append(uv_box(f.tube(M("burlap.rope"), [(ear.x - 0.004 + 0.021 * math.cos(t), ear.y + 0.021 * math.sin(t), z + 0.004 * math.sin(t)) for t in (TAU * i / 7 for i in range(7))], 0.0098, 4, closed=True)))
    for e, side in ((0, -1), (1, 1)):
        a = j["ankle"][e]
        leg = foot(side, leg=0.3)
        parts.append(f.place(leg, (a[0], a[1] - 0.01, a[2] + 0.02), (random.uniform(-4, 8), side * 3, side * random.uniform(4, 14))))
    cloth = wound(clay.reduce(cloth, 2100, angle=65), [(0, 0, -2.1), (0, 0, -0.4)], (0, 1, 0))
    ob = gather([cloth, *parts])
    run = lambda c: 0.75 * max(0, min(1, 1.2 - abs(c.x - 0.03 - 0.03 * math.sin(c.z * 9)) / 0.07)) * (0.7 + 0.8 * noise_at(c.x * 22, c.y * 9, c.z * 2.2)) * (c.y < 0.02) * max(0, min(1, (c.z - top + 1.05) / 0.5)) * (c.z < top - 0.05)
    stain(ob, blood((0.07, -0.13, top - 0.15, 0.08, 0.8), (0.0, -0.1, top - 0.9, 0.12, 0.6), (0.0, 0.0, hem, 0.16, 0.5), drip=run))
    return done(ob, "hanged-a", ao=0.22, ground=False, wear=0.3, dirt=0.75, least=0.15)


def hanged_b():
    """By the feet, bound from the ankles to the neck, the arms fallen out."""
    random.seed("hanged-b")
    L = M("shroud.linen")
    j = dict(up=(0, 0, -1), front=(0, -1, 0), chest=(0.0, 0.0, -1.55), pelvis=(0.0, 0.0, -1.17), neck=(0.0, 0.0, -1.765), head=(0.01, -0.03, -1.89),
             crown=(0.08, 0.1, -1), face=(0.12, -1, -0.12), shoulder=((-0.15, 0.0, -1.69), (0.15, 0.0, -1.69)), elbow=((-0.165, -0.02, -1.86), (0.165, -0.02, -1.86)), hand=((-0.15, -0.03, -1.98), (0.15, -0.03, -1.98)),
             hip=((-0.08, 0.0, -1.1), (0.08, 0.0, -1.1)), knee=((-0.065, -0.02, -0.72), (0.065, -0.015, -0.72)), ankle=((-0.045, 0.02, -0.37), (0.045, 0.02, -0.37)), toe=((-0.045, -0.07, -0.29), (0.055, -0.075, -0.3)))
    g = clay.Grid((-0.3, -0.24, -2.1), (0.3, 0.24, -0.14), 0.0085)
    p = g.p
    ropes = [((0, 0.02, -0.375), (0, 0, 1), 0.4), ((0, 0, -0.76), (0.12, 0, 1), 0.4), ((0, 0, -1.16), (-0.12, 0.05, 1), 0.4), ((0, 0, -1.46), (0.1, 0, 1), 0.4), ((0, 0, -1.79), (0, 0, 1), 0.16)]
    d = body(p, j, 0.085, arms=False)
    for e in (0, 1):
        d = clay.smin(d, clay.limb(p, j["shoulder"][e], j["elbow"][e], 0.05, 0.047), 0.06)
    d = sleeve(p, d, (0, 0.0, -0.33), (0.1, -0.1, 1), 0.16, 0.055, 7.0)
    seam = p[..., 0] - 0.04 - 0.05 * np.sin(p[..., 2] * 4) - 0.01 * clay.noise3(p * 9, 2)
    d = d - slack(p, ropes, (0, 0, 1), 41.0, loose=0.033, seam=np.where(p[..., 1] < 0, seam, -1))
    # The sleeves of the sheet end at the elbows.
    cuff = np.maximum(-1.875 - p[..., 2] + 0.01 * clay.noise3(p * 25, 2), 0.105 - np.abs(p[..., 0]))
    d = np.maximum(d, np.where(np.abs(p[..., 0]) > 0.1, cuff, -1))
    cloth = g.mesh(d, L)
    s = Skin(cloth)
    parts = []
    for i, (c, n, _) in enumerate(ropes):
        ring, pts = rope_round(s, c, n, 3 if not i else 2, r=0.0095 if not i else 0.0065)
        parts.append(ring)
        front = min(pts, key=lambda q: q.y)
        parts.append(knot(front, 0.022 if not i else 0.017, 0.0085 if not i else 0.006))
    parts.append(cord([(0.0, 0.012, -0.4), (0.0, 0.004, -0.3), (0.0, 0, -0.1), (0, 0, 0)], 0.0115))
    for e, side in ((0, 1), (1, -1)):
        x = j["elbow"][e][0]
        fore = hand(side, 0.35, arm=0.24, triangles=430)
        parts.append(f.place(fore, (x * 0.98, -0.035, -2.06), (random.uniform(-9, -3), random.uniform(-5, 5), side * random.uniform(-40, 30))))
    cloth = wound(clay.reduce(cloth, 2100, angle=65), [(0, 0, -2.1), (0, 0, -0.2)], (0, 1, 0))
    ob = gather([cloth, *parts])
    # Everything that left the body ran toward the head, in threads.
    down = lambda c: 0.75 * max(0, min(1, (-1.2 - c.z) / 0.6)) * max(0, min(1, 0.25 + 2.4 * noise_at(c.x * 26, c.y * 26, c.z * 1.8)))
    stain(ob, blood((0.02, -0.08, -1.92, 0.1, 0.9), (0.03, -0.1, -1.52, 0.1, 0.75), drip=down))
    return done(ob, "hanged-b", ao=0.22, ground=False, wear=0.3, dirt=0.75, least=0.15)


# --------------------------------------------------------------- old bones
def orient(ob, crown, face, at, scale=1.0):
    """Turn a skull (crown +Z, face -Y) the way it came to rest."""
    right, front, up = basis(crown, face)
    m = Matrix([[-right[i], -front[i], up[i]] for i in range(3)]).to_4x4()
    if m.determinant() < 0:
        m = Matrix([[right[i], -front[i], up[i]] for i in range(3)]).to_4x4()
    f.place(ob, scale=scale)
    ob.data.transform(m)
    return f.place(ob, at)


def between(kind, a, b, roll=0.0, triangles=88):
    """Long bone stretched from one joint to the next."""
    a, b = Vector(a), Vector(b)
    length = {"femur": 0.44, "tibia": 0.37, "humerus": 0.31, "radius": 0.24}[kind]
    ob = f.place(long_bone(kind, triangles), rot=(roll, 0, 0), scale=(b - a).length / length)
    ob.data.transform((b - a).to_track_quat("X", "Z").to_matrix().to_4x4())
    return tint_faces(f.place(ob, (a + b) / 2), random.random() * 0.3)


def spine(points, r=0.017, n=11):
    """Column of vertebrae along a curve, with the thorns of the back."""
    pts = f.rounded([Vector(q) for q in points], 0.25, steps=6)
    total = sum((b - a).length for a, b in zip(pts, pts[1:]))
    P, radii, thorns = [], [], []

    def at(s):
        for a, b in zip(pts, pts[1:]):
            l = (b - a).length
            if s <= l or b is pts[-1]:
                return a + (b - a) * min(1, s / l), (b - a).normalized()
            s -= l
    for i in range(n):
        for k, w in ((0.08, 1.0), (0.42, 0.74), (0.78, 1.0)):
            P.append(at(total * (i + k) / n)[0])
            radii.append(r * w * (0.8 + 0.4 * i / n) * random.uniform(0.92, 1.08))
        c, t = at(total * (i + 0.5) / n)
        back = Vector((0, 1, 0)) - t * t.y
        q = c + back.normalized() * r * 3.0 - t * 0.012
        thorns.append(f.tube(M("bone"), [c + back.normalized() * r * 0.5, q], 0.006, 4, radii=[0.007, 0.003]))
    return gather([uv_box(f.tube(M("bone"), P, r, 6, radii=radii))] + [uv_box(o) for o in thorns])


def ribs(top, bottom, count=7, wide=0.125, deep=0.095, lost=()):
    """Cage of the chest between two points of the spine, front toward -Y."""
    parts = []
    top, bottom = Vector(top), Vector(bottom)
    for i in range(count):
        t = i / (count - 1)
        c = top.lerp(bottom, t)
        w = wide * (0.62 + 0.38 * math.sin(math.pi * min(1, 0.25 + t * 0.75)) ** 0.7)
        for s in (-1, 1):
            if (i, s) in lost:
                continue
            drop = 0.05 + 0.035 * t + random.uniform(-0.006, 0.006)
            end = 150 if i < 5 else 105
            pts = []
            for k in range(7):
                a = math.radians(end * k / 6)
                pts.append(c + Vector((s * w * math.sin(a), -deep * (1 - math.cos(a)), -drop * k / 6)))
            rings = []
            for k, q in enumerate(pts):
                d = (pts[min(6, k + 1)] - pts[max(0, k - 1)]).normalized()
                out = Vector((q.x - c.x, q.y - c.y + deep, 0)).normalized() if k else Vector((0, 1, 0))
                up = d.cross(out).normalized()
                h = 0.0075 if 0 < k < 6 else 0.005
                rings.append([q + out * 0.003, q + up * h, q - out * 0.003, q - up * h])
            parts.append(uv_box(f.shade(loft(M("bone"), rings, cap=(True, True), smooth=80), 80)))
    return parts


def pelvis(triangles=260):
    g = clay.Grid((-0.16, -0.1, -0.13), (0.16, 0.09, 0.12), 0.006)
    s = np.stack([np.abs(g.p[..., 0]), g.p[..., 1], g.p[..., 2]], axis=-1)
    wing = np.maximum(clay.blob(s, (0.075, 0.0, 0.035), (0.072, 0.075, 0.082), (0, 0, -28)), -clay.blob(s, (0.052, -0.022, 0.05), (0.07, 0.075, 0.085), (0, 0, -28)))
    d = clay.smin(wing, clay.blob(s, (0.0, 0.045, 0.01), (0.05, 0.024, 0.06)), 0.02)
    d = clay.smin(d, clay.limb(s, (0.085, 0.0, -0.02), (0.02, -0.055, -0.065), 0.024, 0.014), 0.02)
    d = clay.smin(d, clay.limb(s, (0.085, 0.0, -0.02), (0.05, 0.01, -0.1), 0.024, 0.015), 0.015)
    return uv_box(clay.reduce(g.mesh(d + 0.002 * clay.fbm(g.p * 20, 2, 3), M("bone")), triangles, angle=70))


def loculus():
    """Niche cut for one body, its closing slab broken away on the head side."""
    random.seed("loculus")
    S = M("limestone")
    edge = lambda p, d: clay.smax(d, -np.maximum(np.abs(p[..., 1] + 0.31) - 0.035, np.abs(p[..., 2] - 0.02) - 0.012), 0.006)
    parts = [hewn((2.1, 0.6, 0.12), (0, 0, 0.06), triangles=230, shape=edge), hewn((2.1, 0.6, 0.12), (0, 0, 0.69), triangles=230),
             hewn((0.15, 0.56, 0.52), (-0.965, 0.012, 0.375), triangles=120), hewn((0.15, 0.56, 0.52), (0.965, 0.012, 0.375), triangles=120)]
    parts.append(tint_faces(f.dense(quad(S, [(-0.92, 0.25, 0.1), (0.92, 0.25, 0.1), (0.92, 0.25, 0.65), (-0.92, 0.25, 0.65)]), 0.3), 0.45))
    parts.append(quad(S, [(1.03, 0.285, 0.01), (-1.03, 0.285, 0.01), (-1.03, 0.285, 0.74), (1.03, 0.285, 0.74)]))

    def broken(p, d):
        line = p[..., 0] + 0.1 + 0.35 * p[..., 2] + 0.05 * clay.fbm(p * 5, 3, 3)
        cross = np.minimum(np.maximum(np.abs(p[..., 0] - 0.16) - 0.014, np.abs(p[..., 2]) - 0.15), np.maximum(np.abs(p[..., 2] - 0.045) - 0.014, np.abs(p[..., 0] - 0.16) - 0.1))
        d = np.maximum(d, -line)
        return clay.smax(d, -np.maximum(cross, np.abs(p[..., 1] + 0.035) - 0.013), 0.004)
    parts.append(hewn((0.84, 0.07, 0.51), (0.47, -0.215, 0.375), seed=4.0, triangles=300, shape=broken))
    parts.append(hewn((0.3, 0.06, 0.2), (-0.2, -0.225, 0.15), (84, 5, 14), triangles=90))
    for o in parts:
        stain(o, lambda c: 0.6 * max(0, 0.7 + 1.2 * noise_at(c.x * 4, c.y * 4, c.z * 4) - abs(c.z - 0.12) * 2.4))
    # The body dried where it lay.
    j = dict(LYING, elbow=((-0.17, 0.22, 0.08), (0.17, 0.22, 0.08)), hand=((0.02, 0.12, 0.19), (-0.02, 0.17, 0.2)), ankle=((-0.045, -0.8, 0.055), (0.045, -0.8, 0.055)), toe=((-0.05, -0.85, 0.14), (0.06, -0.85, 0.13)))
    g = clay.Grid((-0.24, -0.96, -0.01), (0.24, 0.6, 0.26), 0.0085)
    p = g.p
    ropes = [((0, 0.04, 0.09), (0.1, 1, 0), 0.4), ((0, -0.38, 0.09), (-0.1, 1, 0), 0.4), ((0, -0.72, 0.06), (0, 1, 0), 0.4)]
    d = body(p, j, 0.05, head=False, thin=0.8) - slack(p, ropes, (0, 1, 0), 51.0, loose=0.027, grain=1.5)
    # The cloth rotted off the ribs: one looks into an empty chest.
    lie = basis((0, 1, 0), (0, 0, 1))
    torn = clay.blob(p, (0.025, 0.4, 0.205), (0.088, 0.13, 0.075)) + 0.035 * clay.fbm(p * 13, 3, 6)
    hollow = np.maximum(egg(p, (0, 0.37, 0.115), lie, (0.1, 0.07, 0.17)), clay.blob(p, (0.02, 0.39, 0.14), (0.13, 0.18, 0.13)))
    d = clay.smax(d, -np.minimum(torn, hollow), 0.006)
    d = np.maximum(d, -p[..., 2] - 0.003)
    cloth = wound(clay.reduce(g.mesh(d, M("shroud.rot")), 1900, angle=60), [(0, -0.95, 0.09), (0, 0.6, 0.09)], (0, 0, -1), 0.14)
    dead = [cloth]
    s = Skin(cloth)
    for c, n, _ in ropes[1:]:
        ring, pts = rope_round(s, c, n, 2, 0.006, floor=0.004)
        dead += [ring, knot(max(pts, key=lambda q: q.z))]
    # From standing to lying: the front of the chest turns to the sky.
    dead += [f.place(o, (0, 0.52, 0.043), (-90, 0, 0)) for o in ribs((0, 0, 0), (0, 0, -0.23), 6, 0.111, 0.076, lost=((0, -1), (0, 1)))]
    dead.append(orient(a_skull(2, 440, jaw=True), (0.1, 1, 0.18), (0.5, 0.05, 1), (0.01, 0.66, 0.105), 0.96))
    for side, at, turn, dip in ((1, (-0.02, 0.17, 0.207), 100, 14), (-1, (0.02, 0.115, 0.2), -118, 16)):
        h = hand(side, 0.55, "leather.mummy", 230)
        dead.append(f.place(f.place(h, rot=(90 - dip, 0, 0), scale=0.92), at, (0, 0, turn)))
    parts += [f.place(o, (0.06, 0.015, 0.118), (0, 0, 90)) for o in dead]
    return done(gather(parts), "loculus", ao=0.3, ground=False, wear=0.7, least=0.1)


def cage():
    """Gibbet: the condemned was left in it until nothing held together."""
    random.seed("cage")
    R, I = M("rust"), M("iron")
    # A collar gathers the straps; the last link hangs on its pin.
    parts = chain(I, [(0, 0, -0.005), (0, 0, -0.202)])
    parts += [hoop(R, 0.025, -0.214, 0.026, 0.008, 10), uv_box(f.tube(I, [(0, -0.03, -0.199), (0, 0.03, -0.199)], 0.0065, 5))]
    outline = [(0.03, -0.2), (0.12, -0.235), (0.165, -0.34), (0.16, -0.5), (0.262, -0.66), (0.275, -0.95), (0.235, -1.28), (0.245, -1.62), (0.2, -1.78)]
    r_at = lambda z: float(np.interp(-z, [-q[1] for q in outline], [q[0] for q in outline]))
    for k in range(8):
        a = TAU * k / 8 + 0.2
        c, s = math.cos(a), math.sin(a)
        path = [Vector((r * c, r * s, z)) for r, z in outline]
        if k == 6:
            # One strap torn open from the inside.
            path = path[:4] + [path[4] * 1.0 + Vector((0.1 * c, 0.1 * s, 0.02)), path[5] + Vector((0.16 * c, 0.16 * s, 0.05))]
        rings = []
        for i, q in enumerate(path):
            d = (path[min(len(path) - 1, i + 1)] - path[max(0, i - 1)]).normalized()
            side = Vector((-s, c, 0))
            out = side.cross(d).normalized()
            rings.append([q + side * u * 0.014 + out * v * 0.003 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        parts.append(uv_box(loft(R, rings, cap=(True, True), smooth=30)))
    for z, high in ((-0.5, 0.032), (-0.95, 0.036), (-1.3, 0.032), (-1.64, 0.036)):
        parts.append(hoop(R, r_at(z) + 0.001, z, high, 0.0045, 18))
        for k in range(8):
            a = TAU * k / 8 + 0.2
            q = Vector(((r_at(z) + 0.0065) * math.cos(a), (r_at(z) + 0.0065) * math.sin(a), z + high / 2))
            parts.append(uv_box(f.place(f.lathe(I, [(0.008, -0.002), (0.006, 0.004), (0, 0.006)], 5), q, (0, 90, math.degrees(a)))))
    parts.append(hoop(R, 0.19, -1.79, 0.012, 0.012, 18))
    for k in range(5):
        x = -0.15 + 0.075 * k
        l = math.sqrt(max(0.001, 0.196 ** 2 - x * x))
        parts.append(uv_box(f.tube(R, [(x, -l, -1.782), (x, l, -1.782)], 0.0065, 4)))
    # The skeleton slid down and sits on the bars, folded over its knees.
    low = -1.775
    parts.append(f.place(pelvis(), (0.01, 0.06, low + 0.12), (-24, 4, 8)))
    back = [(0.012, 0.09, low + 0.17), (0.02, 0.13, low + 0.36), (0.035, 0.1, low + 0.58), (0.06, 0.02, low + 0.74), (0.083, -0.042, low + 0.812)]
    parts.append(spine(back, 0.017, 14))
    chest = ribs((0, 0, 0), (0.0, 0.03, -0.23), 7, 0.122, 0.095, lost=((3, 1), (6, -1)))
    for o in chest:
        parts.append(tint_faces(f.place(o, (0.045, 0.085, low + 0.63), (20, 6, 5)), random.random() * 0.25))
    parts.append(uv_box(f.place(f.tube(M("bone"), [(0, 0, 0), (0, -0.006, -0.05), (0, 0.004, -0.15)], 0.013, 6, radii=[0.017, 0.012, 0.01]), scale=(1, 0.45, 1))))
    f.place(parts[-1], (0.045, -0.098, low + 0.615), (14, 0, 4))
    for x in (-0.112, 0.168):
        parts.append(uv_box(f.tube(M("bone"), [(0.05, -0.085, low + 0.625), ((x + 0.05) / 2, -0.07, low + 0.655), (x, 0.03, low + 0.672)], 0.0065, 5)))
    head = a_skull(3, 520, jaw=True)
    parts.append(orient(head, (0.3, -0.55, 0.85), (0.25, -0.9, -0.5), (0.088, -0.06, low + 0.815)))
    hips = ((-0.085, 0.03, low + 0.1), (0.1, 0.02, low + 0.1))
    knees = ((-0.115, -0.29, low + 0.31), (0.15, -0.255, low + 0.36))
    feet = ((-0.13, -0.235, low - 0.06), (0.17, -0.19, low - 0.005))
    for e in (0, 1):
        parts.append(between("femur", knees[e], hips[e], 90 * e))
        parts.append(between("tibia", (knees[e][0], knees[e][1] - 0.012, knees[e][2] - 0.02), feet[e], 40))
        parts.append(between("radius", (knees[e][0] + 0.03, knees[e][1], knees[e][2] - 0.03), (feet[e][0] + 0.03, feet[e][1] + 0.01, feet[e][2] + 0.01), 0, 60))
    # One arm reaches out between the bars.
    a, b, c = (-0.11, 0.03, low + 0.66), (-0.25, -0.14, low + 0.5), (-0.4, -0.25, low + 0.335)
    parts += [between("humerus", a, b), between("radius", b, c, 0), between("radius", (b[0] + 0.02, b[1] + 0.015, b[2] - 0.01), (c[0] + 0.022, c[1] + 0.012, c[2] - 0.008), 180, 60)]
    paw = hand(-1, 0.7, "leather.mummy", 260)
    parts.append(f.place(paw, c, (-24, -38, 20)))
    a, b, c = (0.17, 0.05, low + 0.65), (0.2, 0.01, low + 0.36), (0.09, -0.13, low + 0.21)
    parts += [between("humerus", a, b, 60), between("radius", b, c, 0), between("radius", (b[0], b[1] + 0.02, b[2] - 0.012), (c[0] + 0.015, c[1] + 0.02, c[2] - 0.01), 90, 60)]

    def shirt(u, t):
        # Hung on the shoulders, open on the empty chest, sucked in at the waist.
        a = math.radians(-38 + 262 * u)
        yoke = min(1.0, t / 0.17)
        fall = max(0.0, (t - 0.17) / 0.83)
        wide = 0.05 + 0.128 * yoke ** 0.6 - 0.035 * math.sin(math.pi * min(1, fall * 1.2)) + 0.02 * fall
        deep = 0.05 + 0.07 * yoke ** 0.6 - 0.02 * math.sin(math.pi * min(1, fall * 1.2))
        k = 1 + (0.05 + 0.2 * fall) * folds(u, 1.0, 11)
        z = low + 0.735 - 0.06 * yoke ** 1.6 - (0.56 + 0.12 * noise_at(u * 5, 3, 1)) * fall
        return (0.035 + wide * k * math.cos(a), 0.035 + 0.035 * fall + deep * k * math.sin(a) + 0.025 * (1 - yoke), z)

    def cloth(u, t):
        # Loincloth, caught in the bars and hanging through them.
        s = u - 0.5
        lap = min(1.0, t / 0.3)
        fall = max(0.0, (t - 0.3) / 0.7)
        w = 0.24 * (1 - 0.35 * lap - 0.15 * fall)
        return (0.03 + s * w + 0.02 * math.sin(fall * 3), 0.05 - 0.21 * lap + (0.02 + 0.012 * lap) * folds(u, 4.0, 7) + 0.02 * fall,
                low + 0.2 - 0.05 * lap + 0.04 * abs(s) * (1 - lap) - (0.36 + 0.1 * noise_at(u * 6, 1, 7)) * fall)
    parts += [drape(shirt, 13, 24, seed=1.0, rot=0.3), drape(cloth, 9, 10, seed=5.0, rot=0.2)]
    return done(gather(parts), "cage", ao=0.16, ground=False, wear=0.7, dirt=0.8, least=0.08)


PROPS = {
    "loculus": loculus,
    "cage": cage,
    "shroud-a": shroud_a,
    "shroud-b": shroud_b,
    "shroud-c": shroud_c,
    "hanged-a": hanged_a,
    "hanged-b": hanged_b,
}
