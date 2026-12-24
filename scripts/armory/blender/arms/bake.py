# Texture bakes, high to low, and the game mesh written as plain arrays.
#
# Every map is baked for the bind pose. Normals come out in object space and
# are turned here into the tangent frame of the game mesh: the same frame is
# exported as a vertex attribute, so both renderers read exactly what was
# baked.
import json
import math
import os
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from . import low
from . import sleeve as cloth
from .fields import F, normals_of, points_of, set_points, step, to_mesh, unit
from .glove import Glove

SIZE = 2048
DETAIL = 1.024  # metres of cloth across the second UV set (32 tiles of 32 mm)
SOURCES = {
    "low-glove": ["glove", "glove-thread"],
    "low-tip-index": ["skin-index"],
    "low-tip-thumb": ["skin-thumb"],
    "low-wrist": ["skin-wrist"],
    "low-sleeve": ["sleeve", "sleeve-thread"],
    "low-watch": ["watch"],
}
WORN_LEFT = "watch"  # the right arm goes without: nothing else may show its shade
REACH = {"low-glove": (3.8, 6.2), "low-sleeve": (4.2, 6.5)}  # cage and ray length, mm


def emitter(name, attribute):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    read = nodes.new("ShaderNodeAttribute")
    read.attribute_name = attribute
    glow = nodes.new("ShaderNodeEmission")
    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(read.outputs["Color"], glow.inputs["Color"])
    links.new(glow.outputs[0], out.inputs[0])
    return m


def target(name):
    """Material and image that receive a bake."""
    image = bpy.data.images.new(name, SIZE, SIZE, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    image.generated_color = (0, 0, 0, 0)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    node = m.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    m.node_tree.nodes.active = node
    return m, image, node


def pixels(image):
    out = np.empty(SIZE * SIZE * 4, F)
    image.pixels.foreach_get(out)
    return out.reshape(SIZE, SIZE, 4)


def gpu():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.refresh_devices()
        for d in prefs.devices:
            d.use = d.type == "METAL"
        scene.cycles.device = "GPU"
    except (TypeError, AttributeError):
        scene.cycles.device = "CPU"


def sheet_target(source, sheet):
    """Dense undraped-detail copy of the sleeve carrying the atlas: the rays
    start on the cloth itself instead of the coarse game mesh."""
    rows = low.sleeve_rows()
    uv = low.uvs(source)
    me = source.data
    column = np.empty(len(me.loops), int)
    ring = np.empty(len(me.loops), int)
    for poly in me.polygons:
        ids = [me.loops[i].vertex_index for i in poly.loop_indices]
        columns = [i % low.SIDES for i in ids]
        wrap = max(columns) - min(columns) > low.SIDES / 2
        for i, vertex, col in zip(poly.loop_indices, ids, columns):
            column[i] = col + (low.SIDES if wrap and col < low.SIDES / 2 else 0)
            ring[i] = vertex // low.SIDES
    # The packed chart is the flat one turned, scaled and moved: recover that.
    flat = np.stack([column / low.SIDES, rows[ring], np.ones(len(column))], 1)
    fit = np.linalg.lstsq(flat, uv, rcond=None)[0]
    sides, count = 240, 300
    v = np.linspace(0, cloth.LENGTH, count)
    pts, quads, _, _ = sheet.lattice(sides, v)
    ob = to_mesh("sheet", pts, quads)
    layer = ob.data.uv_layers.new(name="atlas")
    k = quads % sides
    wrap = (k.max(1) - k.min(1)) > sides / 2
    k = np.where(wrap[:, None] & (k < sides / 2), k + sides, k)
    out = np.stack([k / sides, v[quads // sides], np.ones(quads.shape)], -1).reshape(-1, 3) @ fit
    layer.data.foreach_set("uv", out.astype(F).ravel())
    return ob, fit


def cage_of(ob, swell):
    """Where the rays start: `swell` mm out, to clear rolled hems, but never
    past half the way to another part of the same mesh (the next finger)."""
    p, n = points_of(ob), normals_of(ob)
    tree = BVHTree.FromPolygons([Vector(v) for v in p.tolist()], [f.vertices[:] for f in ob.data.polygons])
    free = [tree.ray_cast(Vector(a), Vector(b), 2 * swell)[3] for a, b in zip((p + n * 0.05).tolist(), n.tolist())]
    lift = np.array([swell if d is None else d * 0.45 for d in free], F)
    out = ob.copy()
    out.data = ob.data.copy()
    out.name = "cage"
    bpy.context.scene.collection.objects.link(out)
    set_points(out, p + n * lift[:, None])
    out.hide_render = True
    return out


def bake_all(work, say, passes):
    scene = bpy.context.scene
    gpu()
    if not scene.world:
        scene.world = bpy.data.worlds.new("world")
    scene.world.light_settings.distance = 0.022
    b = scene.render.bake
    b.margin = 0
    b.use_clear = False
    paints = {name: emitter(name, name) for name in ("tint", "data")}
    images = {}
    for name in passes:
        images[name] = target("bake-" + name)
    high = [bpy.data.objects[n] for names in SOURCES.values() for n in names]
    game = [ob for ob in bpy.data.objects if ob.name.startswith("low-") or ob.name == "sheet"]
    cage_of(bpy.data.objects["low-glove"], REACH["low-glove"][0])
    for ob in high:
        ob.data.materials.clear()
        ob.data.materials.append(paints["tint"])
    for name, (material, image, _) in images.items():
        for source, names in SOURCES.items():
            lowest = bpy.data.objects["sheet" if source == "low-sleeve" else source]
            lowest.data.materials.clear()
            lowest.data.materials.append(material)
            bpy.ops.object.select_all(action="DESELECT")
            # Only occlusion needs the neighbours; a small scene builds faster.
            # The game meshes lie on the high ones and would black them out.
            for ob in high:
                ob.hide_render = ob.name not in names and (name != "ao" or ob.name == WORN_LEFT)
            for ob in game:
                ob.hide_render = ob is not lowest
            for n in names:
                ob = bpy.data.objects[n]
                ob.select_set(True)
                if name in paints:
                    ob.data.materials[0] = paints[name]
            lowest.select_set(True)
            bpy.context.view_layer.objects.active = lowest
            cage, ray = REACH.get(source, (1.6, 3.4))
            kind = {"normal": "NORMAL", "ao": "AO"}.get(name, "EMIT")
            scene.cycles.samples = {"normal": 4, "ao": 96}.get(name, 4)
            b.use_selected_to_active = True
            b.cage_extrusion, b.max_ray_distance = cage / 1000, ray / 1000
            if kind == "NORMAL":
                b.normal_space = "OBJECT"
            bpy.ops.object.bake(type=kind, use_clear=False, margin=0, use_selected_to_active=True,
                                use_cage=source == "low-glove", cage_object="cage" if source == "low-glove" else "",
                                cage_extrusion=cage / 1000, max_ray_distance=ray / 1000,
                                normal_space="OBJECT", uv_layer="atlas")
        np.save(os.path.join(work, f"bake-{name}.npy"), pixels(image).astype(np.float16))
        say("baked " + name)


def game_mesh(g, fit):
    """Split vertices, tangents and weights of the whole arm."""
    out = {k: [] for k in ("position", "normal", "uv", "detail", "weight", "tri", "part")}
    base = 0
    wrist = None
    for index, name in enumerate(SOURCES):
        ob = bpy.data.objects[name]
        wrist = ob if name == "low-wrist" else wrist
        p, n = points_of(ob, 1.0), normals_of(ob)
        w = low.weights(g, name.replace("low-", ""), ob)
        uv = low.uvs(ob)
        me = ob.data
        corner = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", corner)
        me.calc_loop_triangles()
        tris = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("loops", tris)
        if name == "low-sleeve":
            p, n, w, uv, corner, tris = finish_sleeve(p, n, w, uv, corner, tris, fit, covered(wrist))
        # Second UV set at real scale, for the tiling cloth and leather grain.
        at, on = p[corner[tris.reshape(-1, 3)]], uv[tris.reshape(-1, 3)]
        size = np.linalg.norm(np.cross(at[:, 1] - at[:, 0], at[:, 2] - at[:, 0]), axis=1).sum()
        flat = np.abs(np.cross(on[:, 1] - on[:, 0], on[:, 2] - on[:, 0])).sum()
        detail = uv * math.sqrt(size / flat) / DETAIL
        # One vertex per point and place on the atlas.
        key = np.stack([corner, np.round(uv[:, 0] * 65536).astype(int), np.round(uv[:, 1] * 65536).astype(int)], 1)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        out["position"].append(p[corner[first]])
        out["normal"].append(n[corner[first]])
        out["weight"].append(w[corner[first]])
        out["uv"].append(uv[first])
        out["detail"].append(detail[first].astype(F))
        out["part"].append(np.full(len(first), index))
        out["tri"].append(back.ravel()[tris].reshape(-1, 3) + base)
        base += len(first)
    mesh = {k: np.concatenate(v) for k, v in out.items()}
    mesh["normal"] = unit(mesh["normal"])
    # Image rows run downward in the game.
    mesh["uv"] = np.stack([mesh["uv"][:, 0], 1 - mesh["uv"][:, 1]], 1).astype(F)
    mesh["tangent"] = tangents(mesh)
    return mesh


def covered(wrist):
    """Texels of the skin deepest under the sleeve, one for each side. Half of
    them come from 3 mm nearer the hand: on one line, no tangent would hold."""
    uv, out = low.uvs(wrist), np.empty((2, low.SIDES, 2), F)
    for i, loop in enumerate(wrist.data.loops):
        row, side = divmod(loop.vertex_index, low.SIDES)
        if row >= len(low.WRIST_X) - 2:
            out[len(low.WRIST_X) - 1 - row, side] = uv[i]
    nearer = 0.25 * (np.arange(low.SIDES) >= low.SIDES // 2)[:, None]
    return (out[0] + (out[1] - out[0]) * nearer).astype(F)


def finish_sleeve(p, n, w, uv, corner, tris, fit, dark):
    """Turned-in hem, the end of the opening, and the upper arm: texels
    borrowed from the sheet."""
    sides = low.SIDES
    rows = low.sleeve_rows()
    ring = lambda k: np.arange(sides) + k * sides
    axis = np.array([0.998, 0.059, -0.037], F)
    add_p, add_n, add_w, add_v, add_t = [], [], [], [], []

    def place(points, normals, bones, v, turns):
        add_p.append(points.astype(F))
        add_n.append(normals.astype(F))
        add_w.append(bones)
        add_v.append(np.full(sides, v))
        add_t.append(turns)

    turns = np.arange(sides) / sides
    first, inward = p[ring(0)], n[ring(0)]
    # The hem folds in and ends in the dark, two rings deep; the third one
    # carries the disc behind it, which faces the hand.
    ahead = np.repeat(axis[None], sides, 0)
    for depth, shrink, v, side in ((0.0006, 0.0021, 1.2, -inward), (0.013, 0.0034, 9.0, -inward), (0.013, 0.0034, 9.0, ahead)):
        place(first - axis * depth - inward * shrink, side, w[ring(0)], v, turns)
    lip = len(add_p)
    last = p[ring(len(rows) - 1)]
    middle = last.mean(0)
    for away, girth, v in ((0.08, 1.05, 220.0), (0.19, 1.1, 130.0)):
        bones = np.zeros_like(w[ring(0)])
        bones[:, 0] = 1
        out = unit(last - middle - ((last - middle) @ axis)[:, None] * axis)
        place(middle - axis * away + (last - middle) * girth, out, bones, v, turns)
    count = len(p)
    points = np.concatenate([p] + add_p)
    normals = np.concatenate([n] + add_n)
    bones = np.concatenate([w] + add_w)
    corners, places = [corner], [uv]
    triangles = [tris.reshape(-1, 3)]
    start = len(corner)

    def band(a, b, va, vb, flip=False):
        nonlocal start
        i = np.arange(sides)
        j = (i + 1) % sides
        quad = np.stack([a[i], b[i], b[j], a[j]], 1)
        flat = np.stack([np.stack([i / sides, np.full(sides, va)], 1), np.stack([i / sides, np.full(sides, vb)], 1),
                         np.stack([(i + 1) / sides, np.full(sides, vb)], 1),
                         np.stack([(i + 1) / sides, np.full(sides, va)], 1)], 1)
        if flip:
            quad, flat = quad[:, ::-1], flat[:, ::-1]
        corners.append(quad.ravel())
        places.append((np.concatenate([flat.reshape(-1, 2), np.ones((sides * 4, 1))], 1) @ fit).astype(F))
        k = start + np.arange(sides)[:, None] * 4
        triangles.append(np.concatenate([k + [0, 1, 2], k + [0, 2, 3]], 0))
        start += sides * 4

    extra = [count + np.arange(sides) + k * sides for k in range(len(add_p))]
    band(ring(0), extra[0], 0.0, 1.2, True)
    band(extra[0], extra[1], 1.2, 9.0, True)
    ends = [ring(len(rows) - 1)] + extra[lip:]
    marks = [cloth.LENGTH, 220.0, 130.0]
    for k in range(2):
        band(ends[k], ends[k + 1], marks[k], marks[k + 1])
    # A dark disc closes the opening behind the hem: a bent wrist looks in.
    corners.append(extra[2])
    places.append(dark)
    lace = [i // 2 if i % 2 == 0 else sides - 1 - i // 2 for i in range(sides)]
    triangles.append(start + np.array([lace[i:i + 3][::1 if i % 2 else -1] for i in range(sides - 2)]))
    start += sides
    return (points, normals, bones, np.concatenate(places), np.concatenate(corners),
            np.concatenate(triangles).ravel())


def tangents(mesh):
    p, uv, n, t = mesh["position"].astype(np.float64), mesh["uv"].astype(np.float64), mesh["normal"], mesh["tri"]
    e1, e2 = p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]
    d1, d2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    s = np.sign(det)[:, None]
    along = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * s
    up = (e2 * d1[:, :1] - e1 * d2[:, :1]) * s
    area = np.linalg.norm(np.cross(e1, e2), axis=1, keepdims=True)
    along, up = unit(along) * area, unit(up) * area
    ta, tb = np.zeros_like(p), np.zeros_like(p)
    for k in range(3):
        np.add.at(ta, t[:, k], along)
        np.add.at(tb, t[:, k], up)
    ta = unit(ta - n * (ta * n).sum(1, keepdims=True))
    hand = np.where((np.cross(n, ta) * tb).sum(1) < 0, -1.0, 1.0)
    return np.concatenate([ta, hand[:, None]], 1).astype(F)


def raster(mesh, size):
    """Per-texel frame of the game mesh: normal, tangent and bitangent."""
    n, t = mesh["normal"], mesh["tangent"]
    b = np.cross(n, t[:, :3]) * t[:, 3:]
    frame = np.concatenate([n, t[:, :3], b], 1).astype(F)
    out = np.zeros((size, size, 9), F)
    done = np.zeros((size, size), bool)
    uv = mesh["uv"] * size
    for tri in mesh["tri"]:
        q = uv[tri]
        lo = np.maximum(np.floor(q.min(0) - 0.5).astype(int), 0)
        hi = np.minimum(np.ceil(q.max(0) + 0.5).astype(int), size)
        if (hi <= lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9:
            continue
        u = ((x - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (y - q[0, 1])) / d
        v = ((q[1, 0] - q[0, 0]) * (y - q[0, 1]) - (x - q[0, 0]) * (q[1, 1] - q[0, 1])) / d
        inside = (u >= -0.02) & (v >= -0.02) & (u + v <= 1.02)
        ys, xs = np.nonzero(inside)
        if not len(ys):
            continue
        ys, xs, uu, vv = ys + lo[1], xs + lo[0], u[inside][:, None], v[inside][:, None]
        free = ~done[ys, xs]
        f = frame[tri]
        out[ys[free], xs[free]] = (f[0] + (f[1] - f[0]) * uu + (f[2] - f[0]) * vv)[free]
        done[ys, xs] = True
    return out, done


def spill(image, known, rounds=24):
    """Extend the charts into the empty texels around them."""
    image, known = image.copy(), known.copy()
    for _ in range(rounds):
        total = np.zeros_like(image)
        count = np.zeros(known.shape, F)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(image, (dy, dx), (0, 1)) * k[..., None]
            count += k
        fresh = ~known & (count > 0)
        image[fresh] = total[fresh] / count[fresh][:, None]
        known |= fresh
    return image, known


def open_files(work, blend):
    bpy.ops.wm.open_mainfile(filepath=blend("high"))
    with bpy.data.libraries.load(blend("low")) as (source, into):
        into.objects = [n for n in source.objects if n.startswith("low-")]
    for ob in into.objects:
        bpy.context.scene.collection.objects.link(ob)
    sheet = cloth.Sleeve(np.load(os.path.join(work, "drape.npy")))
    return sheet_target(bpy.data.objects["low-sleeve"], sheet)


def run(work, blend, say, passes=("normal", "ao", "tint", "data")):
    _, fit = open_files(work, blend)
    say("scene")
    bake_all(work, say, passes)
    export(work, fit, say)


def export(work, fit, say):
    g = Glove()
    mesh = game_mesh(g, fit)
    np.savez(os.path.join(work, "mesh.npz"), **mesh)
    say(f"mesh {len(mesh['tri'])} triangles, {len(mesh['position'])} vertices")
