# Game mesh of one arm: quads around the sculpt, UV charts cut like the
# pieces of a real glove, one atlas, and skin weights.
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from . import sleeve as cloth
from .anatomy import FINGERS, limb
from .fields import F, normals_of, points_of, set_points, spread, step, surface, to_mesh, unit
from .glove import CUFF, Glove
from .sculpt import BOX
from .skin import Tip, Wrist
from .watch import low_mesh

FACES = {"glove": 1960, "index": 150, "thumb": 190}
# Texels per millimetre relative to the glove.
DENSITY = {"glove": 1.0, "rim": 0.55, "tip-index": 1.45, "tip-thumb": 1.35, "wrist": 0.72, "sleeve": 0.60, "watch": 0.95}
SIDES = 20
WRIST_X = (-24.0, -32.0, -41.0, -50.0, -60.0, -72.0)
RIM = 20  # first chart index of the inner rims of the glove
BONES = ["UpperArm", "Forearm", "Hand"] + [f"Finger{d}{j}" for d in range(5) for j in ("", "1", "2")]


def only(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def remesh(name, pts, quads, faces, seed=2):
    """Even quads over a closed surface."""
    # QuadriFlow refuses edges under a tenth of a millimetre: work enlarged.
    ob = to_mesh(name, pts, quads, 0.1)
    only(ob)
    done = bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=faces, use_preserve_sharp=False,
                                            use_preserve_boundary=False, smooth_normals=True, seed=seed)
    if "FINISHED" not in done:
        raise RuntimeError(f"quadriflow failed on {name}")
    ob.data.transform(Matrix.Scale(0.01, 4))
    # Back onto the source: the solver rounds the rims off.
    tree = BVHTree.FromPolygons([Vector(p) for p in (pts * 0.001).tolist()], quads.tolist())
    p = np.array([tree.find_nearest(v.co)[0] for v in ob.data.vertices], F)
    set_points(ob, p, 1.0)
    return ob


def smooth_shell(distance, relief, box, cell, rounds):
    """Sculpt without its fine detail: what the game mesh should follow."""
    pts, quads = surface(distance, *box, cell)
    ob = to_mesh("shell", pts, quads)
    n = normals_of(ob)
    h = spread(lambda q, m: relief(q, m)[0], pts, n)
    set_points(ob, pts + n * h[:, None] * 0.95)
    mod = ob.modifiers.new("smooth", "SMOOTH")
    mod.factor, mod.iterations = 0.5, rounds
    only(ob)
    bpy.ops.object.modifier_apply(modifier="smooth")
    out = points_of(ob)
    bpy.data.objects.remove(ob)
    return out, quads


def centers(ob):
    me = ob.data
    c = np.empty(len(me.polygons) * 3, F)
    me.polygons.foreach_get("center", c)
    return c.reshape(-1, 3) * 1000


def lining(g, ob):
    """Faces of the inner wall of the glove: within the hand, or against the
    skin and turned to it. Over a crease the outside comes as close to the
    skin, but looks away."""
    c = centers(ob)
    n = np.empty(len(ob.data.polygons) * 3, F)
    ob.data.polygons.foreach_get("normal", n)
    n = n.reshape(-1, 3) * 0.4
    away = g.bare.distance(c + n) - g.bare.distance(c - n)
    gap = g.bare.distance(c)
    return (gap < 0) | ((gap < 1.05) & (away < 0.4))


def drop(ob, faces):
    """Remove the flagged faces and the points they leave behind."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(faces)[0]], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


def tidy(ob, label, rounds=2):
    """Majority vote of neighbouring faces: cleaner chart outlines."""
    me = ob.data
    links = {}
    for poly in me.polygons:
        for key in poly.edge_keys:
            links.setdefault(key, []).append(poly.index)
    near = [[] for _ in me.polygons]
    for pair in links.values():
        if len(pair) == 2:
            near[pair[0]].append(pair[1])
            near[pair[1]].append(pair[0])
    label = label.copy()
    for _ in range(rounds):
        for i, others in enumerate(near):
            around = [label[j] for j in others]
            best = max(set(around), key=around.count)
            if around.count(best) >= 3 and best != label[i]:
                label[i] = best
    return label


def cut(ob, label):
    """Seams between charts, stored for the unwrap; labels kept on faces."""
    me = ob.data
    links = {}
    for poly in me.polygons:
        for key in poly.edge_keys:
            links.setdefault(key, []).append(poly.index)
    for e in me.edges:
        pair = links.get(tuple(sorted(e.vertices)), [])
        e.use_seam = len(pair) != 2 or label[pair[0]] != label[pair[1]]
    layer = me.attributes.new("chart", "INT", "FACE")
    layer.data.foreach_set("value", np.asarray(label, np.int32))


def unwrap(ob):
    ob.data.uv_layers.new(name="atlas")
    only(ob)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", iterations=60, no_flip=True, margin=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")


def glove(g):
    pts, quads = smooth_shell(g.distance, g.relief, BOX, 1.5, 4)
    ob = remesh("low-glove", pts, quads, FACES["glove"])
    c = centers(ob)
    deep = c[:, 0] - CUFF
    deep = np.where(c[:, 0] < 20, deep, 99)
    for name in g.cut:
        past = -g.opening(c, name)
        near = g.shell.fingers[name].locate(c, 2)[0] < 3
        deep = np.where(near & (c[:, 0] > 20), np.minimum(deep, past), deep)
    drop(ob, lining(g, ob) & (deep > 5.0) & (deep < 40))
    c = centers(ob)
    fields, frame = g.pieces(c)
    # Back and palm of the hand, then both sides of every finger: small charts
    # lie flat and pack well.
    piece = np.where(frame["share"][:, 0] > 0.55, frame["finger"] + 1, 0)
    piece = np.where(frame["tness"] > 0.5, 5, piece)
    label = tidy(ob, piece * 2 + (fields["seam"] > 0), 4)
    inner = tidy(ob, lining(g, ob).astype(int), 3) > 0
    label[inner] = RIM + (c[inner, 0] > 20) + (c[inner, 2] > 40)
    cut(ob, label)
    unwrap(ob)
    return ob


def tip(g, name):
    part = Tip(g, name)
    c = part.finger.joints[2]
    pts, quads = smooth_shell(part.distance, part.relief, (c - 32, c + 38), 0.8, 3)
    ob = remesh("low-tip-" + name, pts, quads, FACES[name])
    c = centers(ob)
    drop(ob, part.depth(c) < -6.2)
    c = centers(ob)
    angle = part.frame(c)[1]
    label = tidy(ob, (np.abs(angle) > math.radians(105)).astype(int), 2)
    cut(ob, label)
    unwrap(ob)
    return ob


def wrist():
    part = Wrist()
    a = np.arange(SIDES) * 2 * math.pi / SIDES - math.pi
    rows = np.asarray(WRIST_X, F)
    ray = np.stack([0 * a, np.cos(a), np.sin(a)], 1)
    pts = []
    for x in rows:
        r = np.full(SIDES, 10.0, F)
        for _ in range(40):
            r = r - part.distance(np.array([x, *limb(x)], F) + ray * r[:, None]) * 0.8
        pts.append(np.array([x, *limb(x)], F) + ray * r[:, None])
    ob = to_mesh("low-wrist", np.concatenate(pts).astype(F), cloth.tube(len(rows), SIDES))
    grid_uv(ob, len(rows), rows[0] - rows, 160.0)
    return ob


def watch():
    points, faces, flat = low_mesh()
    me = bpy.data.meshes.new("low-watch")
    me.from_pydata([[x * 0.001 for x in p] for p in points], [], faces)
    me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    ob = bpy.data.objects.new("low-watch", me)
    bpy.context.scene.collection.objects.link(ob)
    layer = me.uv_layers.new(name="atlas")
    layer.data.foreach_set("uv", np.concatenate([np.asarray(t, F) for t in flat]).ravel() * 0.001)
    return ob


def grid_uv(ob, rows, v, width):
    """Rectangular chart of a tube, in millimetres."""
    layer = ob.data.uv_layers.new(name="atlas")
    out = np.empty((len(ob.data.loops), 2), F)
    for poly in ob.data.polygons:
        ids = [ob.data.loops[i].vertex_index for i in poly.loop_indices]
        columns = [i % SIDES for i in ids]
        wrap = max(columns) - min(columns) > SIDES / 2
        for i, vertex, column in zip(poly.loop_indices, ids, columns):
            u = column + (SIDES if wrap and column < SIDES / 2 else 0)
            out[i] = (u / SIDES * width, v[vertex // SIDES])
    layer.data.foreach_set("uv", (out * 0.001).ravel())


def sleeve_rows():
    """Rings of the sleeve: tight behind the cuff, looser on the forearm."""
    at = (0, 1.5, cloth.BAND - 5, cloth.BAND + 2, 100, 150, 230, cloth.LENGTH)
    pace = lambda v: np.interp(v, at, (1.5, 12, 12, 4.6, 6.2, 9.0, 8.5, 9.0))
    v, rows = 0.0, [0.0]
    while v < cloth.LENGTH:
        v += float(pace(v))
        rows.append(min(v, cloth.LENGTH))
    if rows[-1] - rows[-2] < 3:
        rows.pop(-2)
    return np.asarray(rows, F)


def sleeve(sheet):
    rows = sleeve_rows()
    pts, quads, angle, v = sheet.lattice(SIDES, rows)
    ob = to_mesh("low-sleeve", pts, quads)
    lift = np.where(v < cloth.BAND + 1, 1.0, 0.5)[:, None]
    set_points(ob, pts + normals_of(ob) * lift)
    grid_uv(ob, len(rows), rows, 306.0)
    return ob


def pack(parts, margin=0.0022):
    """One atlas for every part, each at its own density."""
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    for ob in parts:
        me = ob.data
        uv = np.empty(len(me.loops) * 2, F)
        layer = me.uv_layers["atlas"].data
        layer.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        key = ob.name.replace("low-", "")
        scale = np.full(len(me.polygons), DENSITY[key], F)
        if key == "glove":
            chart = np.empty(len(me.polygons), np.int32)
            me.attributes["chart"].data.foreach_get("value", chart)
            scale[chart >= RIM] = DENSITY["rim"]
        size = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get("loop_total", size)
        layer.foreach_set("uv", (uv * np.repeat(scale, size)[:, None]).ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="ANY", scale=True, margin_method="FRACTION",
                            margin=margin, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")


def uvs(ob):
    out = np.empty(len(ob.data.loops) * 2, F)
    ob.data.uv_layers["atlas"].data.foreach_get("uv", out)
    return out.reshape(-1, 2)


def smooth_weights(ob, w, rounds, keep=0.0):
    me = ob.data
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    a, b = e[::2], e[1::2]
    n = len(w)
    degree = (np.bincount(a, minlength=n) + np.bincount(b, minlength=n))[:, None]
    for _ in range(rounds):
        total = np.zeros_like(w)
        np.add.at(total, a, w[b])
        np.add.at(total, b, w[a])
        w = 0.5 * w + 0.5 * total / np.maximum(degree, 1)
    return w


def weights(g, key, ob):
    """Bone weights (n, len(BONES)) of the points of a part."""
    p = points_of(ob)
    n = len(p)
    out = np.zeros((n, len(BONES)), F)
    x = p[:, 0]
    if key == "sleeve":
        along = (p - np.array([-270.4, -16.0, 14.4], F)) @ np.array([0.998, 0.059, -0.037], F)
        up = step(38, -38, along)
        out[:, 0], out[:, 1] = up, 1 - up
        return out
    if key == "watch":
        out[:, 1] = 1
        return out
    hold = step(-48, 4, x)
    if key == "wrist":
        out[:, 1], out[:, 2] = 1 - hold, hold
        return out
    hand = g.bare
    digits = {"tip-index": ("index",), "tip-thumb": ("thumb",)}.get(key, FINGERS + ("thumb",))
    near, each = [], []
    for name in digits:
        f = hand.fingers[name]
        best, k = None, None
        for j in range(3):
            a = f.joints[j]
            b = f.joints[j + 1]
            t = np.clip((p - a) @ f.dirs[j] / f.lengths[j], 0, 1)
            d = np.linalg.norm(p - a - (t * f.lengths[j])[:, None] * f.dirs[j], axis=1)
            d = d - f.radius(f.starts[j] + t * f.lengths[j], 0 * t, 0 * t)
            k = np.zeros(n, int) if best is None else np.where(d < best, j, k)
            best = d if best is None else np.minimum(best, d)
        w = g.weights(p, f, k, 3, name)
        near.append(best)
        each.append(w)
    near = np.stack(near)
    # Smooth partition between digits; the thumb claims its own mound.
    share = np.exp((near.min(0) - near) / 1.6)
    if len(digits) == 5:
        fingers = share[:4] / share[:4].sum(0)
        thumb = step(-5, 7, near[:4].min(0) - near[4])
        share = np.concatenate([fingers * (1 - thumb), thumb[None]])
    else:
        share = share / share.sum(0)
    for name, s, w in zip(digits, share, each):
        d = 0 if name == "thumb" else FINGERS.index(name) + 1
        base = 3 + d * 3
        first = w[:, 0] * s
        out[:, base] += first * (1 - w[:, 1])
        out[:, base + 1] += first * w[:, 1] * (1 - w[:, 2])
        out[:, base + 2] += first * w[:, 1] * w[:, 2]
    if key == "glove":
        out = smooth_weights(ob, out, 4)
    rest = np.clip(1 - out.sum(1), 0, 1)
    out[:, 2] += rest * hold
    out[:, 1] += rest * (1 - hold)
    return out / out.sum(1, keepdims=True)
