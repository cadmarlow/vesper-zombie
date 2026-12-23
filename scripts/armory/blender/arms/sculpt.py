# Dense meshes of one arm, painted: what the bakes are taken from.
import numpy as np
import bpy
from mathutils.kdtree import KDTree
from . import paint
from . import sleeve as cloth
from . import thread
from .fields import (F, fbm, gradient, normals_of, paint as layer, points_of, project, refine, relax,
                     set_points, spread, surface, to_mesh, unit)
from .glove import Glove, STITCH
from .skin import Tip, Wrist
from .watch import AT, Watch

BOX = ((-40, -85, -50), (205, 105, 120))


def coat(ob, tint, data):
    layer(ob, "tint", tint)
    layer(ob, "data", data)


def merge_threads(name, parts, colour):
    points = np.concatenate([p for p, _ in parts])
    start = np.cumsum([0] + [len(p) for p, _ in parts[:-1]])
    quads = np.concatenate([q + s for (_, q), s in zip(parts, start)])
    ob = to_mesh(name, points, quads)
    coat(ob, *colour(points))
    return ob


def glove(cell=1.0, level=2):
    g = Glove()
    pts, quads = surface(g.distance, *BOX, cell)
    base = to_mesh("base", pts, quads)
    _, _, rows = g.relief(pts, normals_of(base))
    bpy.data.objects.remove(base)
    rng = np.random.default_rng(5)
    parts = []
    for field, at, live in rows:
        for line in thread.trace(pts, quads, field, at, live):
            s = thread.spread(line, STITCH, 2.05, rng)
            if not len(s):
                continue
            flat = project(g.distance, s.reshape(-1, 3), 2)
            n = unit(gradient(g.distance, flat))
            up = flat + n * g.relief(flat, n)[0][:, None]
            parts.append(thread.sew(up.reshape(s.shape), n.reshape(s.shape), radius=0.33, lean=0.12))
    merge_threads("glove-thread", parts, paint.thread)

    ob = to_mesh("glove", pts, quads)
    refine(ob, level)
    p = spread(lambda q: project(g.distance, q, 1), points_of(ob))
    set_points(ob, p)
    n = normals_of(ob)
    names = ("hide", "strap", "tab", "tape", "suede")

    def work(q, m):
        h, k, _ = g.relief(q, m)
        return (h,) + tuple(k[name] for name in names)

    h, *masks = spread(work, p, n)
    fine, wide = relax(ob, h, 6), relax(ob, h, 60)
    set_points(ob, p + n * h[:, None])
    coat(ob, *paint.glove(p, h, fine, wide, dict(zip(names, masks))))
    return g


def skin(g):
    names = ("nail", "lunula", "white", "dirt", "red", "hair", "vein")
    for name in ("index", "thumb", "wrist"):
        if name == "wrist":
            part, lo, hi, cell = Wrist(), (-92, -48, -40), (-8, 48, 48), 1.2
        else:
            part = Tip(g, name)
            c = part.finger.joints[2]
            lo, hi, cell = c - 32, c + 38, 0.6
        pts, quads = surface(part.distance, lo, hi, cell)
        ob = to_mesh("skin-" + name, pts, quads)
        refine(ob, 2)
        p = spread(lambda q: project(part.distance, q, 1), points_of(ob))
        set_points(ob, p)
        n = normals_of(ob)

        def work(q, m):
            h, k = part.relief(q, m)
            return (h,) + tuple(k[key] for key in names)

        h, *masks = spread(work, p, n)
        fine, wide = relax(ob, h, 6), relax(ob, h, 60)
        set_points(ob, p + n * h[:, None])
        coat(ob, *paint.skin(p, h, fine, wide, dict(zip(names, masks))))


def watch():
    part = Watch()
    pts, quads = surface(part.distance, (AT - 20, -40, -34), (AT + 20, 40, 40), 0.7)
    ob = to_mesh("watch", pts, quads)
    refine(ob, 2)
    p = spread(lambda q: project(part.distance, q, 2), points_of(ob))
    set_points(ob, p)
    n = normals_of(ob)
    names = ("glass", "screw", "crack", "top", "nick")

    def work(q, m):
        h, k = part.relief(q, m)
        return (h,) + tuple(k[key] for key in names)

    h, *masks = spread(work, p, n)
    fine, wide = relax(ob, h, 6), relax(ob, h, 60)
    set_points(ob, p + n * h[:, None])
    dial = part.display(*part.local(p)[:2])
    coat(ob, *paint.watch(p, h, fine, wide, dict(zip(names, masks)), dial))


def sleeve(points):
    sheet = cloth.Sleeve(points)
    pts, quads, angle, v = sheet.lattice(360, np.arange(0, cloth.LENGTH + 0.1, 1.0))
    ob = to_mesh("coarse", pts, quads)
    n = normals_of(ob)
    # Broad curvature: where the cloth sticks out it is rubbed and faded.
    soft = np.stack([relax(ob, pts[:, a], 90) for a in range(3)], 1)
    fold = ((pts - soft) * n).sum(1) / 1.6
    bpy.data.objects.remove(ob)
    _, _, rows = cloth.sleeve_relief(pts, angle, v)
    tree = KDTree(len(pts))
    for i, p in enumerate(pts):
        tree.insert(p, i)
    tree.balance()
    rng = np.random.default_rng(7)
    parts = []
    for field, at, live in rows:
        for line in thread.trace(pts, quads, field, at, live):
            s = thread.spread(line, 3.1, 2.2, rng)
            if not len(s):
                continue
            flat = s.reshape(-1, 3)
            near = np.array([tree.find(p)[1] for p in flat])
            m = n[near]
            h = cloth.sleeve_relief(flat, angle[near], v[near])[0]
            up = flat - m * ((flat - pts[near]) * m).sum(1, keepdims=True) + m * h[:, None]
            parts.append(thread.sew(up.reshape(s.shape), m.reshape(s.shape), radius=0.34, lean=0.1))
    merge_threads("sleeve-thread", parts, lambda q: paint.thread(q, 9, paint.CLOTH_THREAD))

    sides, stepv = 720, 0.36
    p, quads, a, w = sheet.lattice(sides, np.arange(0, cloth.LENGTH + 0.1, stepv))
    ob = to_mesh("sleeve", p, quads)
    n = normals_of(ob)
    names = ("button", "hole", "fray")

    def work(q, b, u):
        h, k, _ = cloth.sleeve_relief(q, b, u)
        return (h,) + tuple(k[key] for key in names)

    h, *masks = spread(work, p, a, w)
    fine, wide = relax(ob, h, 6), relax(ob, h, 60)
    grid = fold.reshape(-1, 360)
    row = np.clip(np.round(w).astype(int), 0, len(grid) - 1)
    column = np.arange(len(p)) % sides // 2
    set_points(ob, p + n * h[:, None])
    coat(ob, *paint.sleeve(cloth.unroll(a, w), h, fine, wide, grid[row, column], dict(zip(names, masks)), w))
    # UVs of the sheet itself: the bake needs no rays, texels follow the cloth.
    return sheet
