# What the first-person weapons need on top of kit.py (Blender 4.5 LTS).
#
# Their edges stay sharp: each piece only remembers the radius of its own, and
# the normal map rounds them (relief.py). The machines and pickups of
# scripts/supplies keep the real chamfers and the wear baker of kit.py.
import bpy, math
import numpy as np
from bpy_extras.mesh_utils import mesh_linked_uv_islands
from mathutils.bvhtree import BVHTree
import texels
from kit import B, _apply_modifiers, bevel, boolean, box, fillet, join, loft, prism, smooth, weighted

ROUND = "round"   # attribute: radius of the edges of a piece, in metres
VISIBLE = 0.0011  # from this radius on, an edge also gets a row of faces
GLOW = ("lens", "glass", "emitter", "tritium", "fiber")  # shade nothing around them


def mm(points):
    """Rounded outline from (x, y, radius) in millimetres."""
    return fillet([tuple(v / 1000 for v in p) for p in points])


def mirrored(points):
    """The same for a section that has a left like its right: only its right
    half is given, from the bottom up."""
    return mm(list(points) + [(-p[0], *p[1:]) for p in reversed(points)])


def handle(name, rows, segments=3, material=None):
    """Grip as a loft of horizontal slices with rounded straps. Each row:
    (y, front z, rear z, half width, front radius, rear radius)."""
    rings = []
    for y, front, rear, half, a, b in rows:
        outline = fillet([(-half, front, a), (half, front, a), (half, rear, b), (-half, rear, b)], 0, segments)
        rings.append([(x, y, z) for x, z in outline])
    return loft(name, rings, material)


def picatinny(name, z0, z1, top, foot):
    """MIL-STD-1913 rail along z with its cross slots (10 mm pitch)."""
    t = top * 1000
    rail = prism(name, mirrored([(8.0, foot * 1000), (8.0, t - 6.8), (10.6, t - 4.2), (10.6, t - 2.75), (7.85, t)]),
                 z0, z1, "z")
    slots = [box("c", -0.03, 0.03, top - 0.0030, top + 0.01, z - 0.0026, z + 0.0026)
             for z in np.arange(z0 + 0.0065, z1 - 0.004, 0.010)]
    boolean(rail, [join(slots, "c")])
    finish(rail, 0.0004)
    return rail


def finish(ob, width=0.0006, segments=1, angle=30, harden=True, weighted_normals=True):
    """Set the radius of the edges, cut them for real where the silhouette
    shows it, and lay flat normals on flat faces."""
    smooth(ob, angle + 2)
    if width >= VISIBLE:
        bevel(ob, width, segments, angle, harden=harden)
    cut = ob.modifiers.new("triangles", "TRIANGULATE")
    cut.keep_custom_normals = True
    if weighted_normals:
        weighted(ob)
    _apply_modifiers(ob)
    radius = ob.data.attributes.new(ROUND, "FLOAT", "POINT")
    radius.data.foreach_set("value", np.full(len(ob.data.vertices), max(width, 0.00015), np.float32))
    return ob


def _visible(objects):
    """How much of every face the player gets to see, per object: from behind
    the weapon above all, a little from everywhere else."""
    points, faces, owner = [], [], []
    for k, ob in enumerate(objects):
        base = len(points)
        points.extend(ob.matrix_world @ v.co for v in ob.data.vertices)
        for p in ob.data.polygons:
            faces.append([base + i for i in p.vertices])
            owner.append((k, p.index))
    tree = BVHTree.FromPolygons(points, faces)
    ways = []
    for yaw in range(-150, 181, 30):
        for pitch in (-25, 10, 40, 70):
            a, b = math.radians(yaw), math.radians(pitch)
            near = 2.0 if abs(yaw) < 80 and pitch > 0 else 0.7
            ways.append((B(math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b)), near))
    total = sum(w for _, w in ways)
    seen = [np.zeros(len(ob.data.polygons)) for ob in objects]
    for (k, i), f in zip(owner, faces):
        a, b, c = (points[j] for j in f[:3])
        n = (b - a).cross(c - a)
        if n.length < 1e-14:
            continue
        n.normalize()
        at = (a + b + c) / 3 + n * 0.00005
        seen[k][i] = sum(w for d, w in ways if n.dot(d) > 0.05 and tree.ray_cast(at, d)[0] is None) / total
    return seen


def _peel(me, uv, seen):
    """The projection lays a hollow piece flat with its inner walls on top of
    the outer ones. Moves what lies under something else aside, the least
    visible faces first, so that it becomes a chart of its own."""
    corners = np.array([p.loop_indices[:3] for p in me.polygons])
    real = sum(p.area for p in me.polygons)
    a, b = uv[corners[:, 1]] - uv[corners[:, 0]], uv[corners[:, 2]] - uv[corners[:, 0]]
    cell = 0.0003 * math.sqrt(np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2 / max(real, 1e-12))
    for island in mesh_linked_uv_islands(me):
        left, layer = sorted(island, key=lambda f: (-round(seen[f], 2), -me.polygons[f].area)), 0
        low = uv[corners[left]].min((0, 1))
        wide, high = (np.ceil((uv[corners[left]].max((0, 1)) - low) / cell).astype(int) + 1)
        while left and layer < 4:
            taken, under = np.zeros((high, wide), bool), []
            for f in left:
                q = (uv[corners[f]] - low) / cell
                x0, y0 = np.floor(q.min(0)).astype(int)
                x1, y1 = np.ceil(q.max(0)).astype(int) + 1
                x, y = np.meshgrid(np.arange(x0, x1) + 0.5 - q[0, 0], np.arange(y0, y1) + 0.5 - q[0, 1])
                a, b = q[1] - q[0], q[2] - q[0]
                det = a[0] * b[1] - a[1] * b[0]
                if abs(det) < 1e-9:
                    continue
                u, v = (x * b[1] - y * b[0]) / det, (y * a[0] - x * a[1]) / det
                on = (u > 0.02) & (v > 0.02) & (u + v < 0.98)
                spot = taken[y0:y1, x0:x1]
                on = on[:spot.shape[0], :spot.shape[1]]
                if (spot & on).sum() > 0.12 * on.sum():
                    under.append(f)
                else:
                    spot |= on
            layer += 1
            for f in under:
                uv[corners[f]] += (7.0 * layer, 0)
            low = low + (7.0 * layer, 0)
            left = under
    return uv


def unwrap(objects, tight=True, margin=0.0022):
    """First UV set: one atlas without overlaps shared by the whole weapon.
    Charts get texels by how much the player sees of them. A tight atlas is
    a tenth denser, and twenty seconds slower to pack."""
    for ob in objects:
        me = ob.data
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name="atlas")
        me.uv_layers.active_index = 0
    view = bpy.context.view_layer
    view.update()
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    view.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=margin, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    views = _visible(objects)
    for ob, seen in zip(objects, views):
        layer = ob.data.uv_layers["atlas"].data
        uv = np.empty(len(ob.data.loops) * 2, np.float32)
        layer.foreach_get("uv", uv)
        layer.foreach_set("uv", _peel(ob.data, uv.reshape(-1, 2), seen).ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    for ob, seen in zip(objects, views):
        me = ob.data
        layer = me.uv_layers["atlas"].data
        uv = np.empty(len(me.loops) * 2, np.float32)
        layer.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        area = np.array([p.area for p in me.polygons])
        for island in mesh_linked_uv_islands(me):
            share = (seen[island] * area[island]).sum() / max(area[island].sum(), 1e-12)
            loops = [i for f in island for i in me.polygons[f].loop_indices]
            uv[loops] *= 0.34 + 1.1 * min(1.0, share * 2.2) ** 0.5
        layer.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=margin,
                            shape_method="CONCAVE" if tight else "AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def corners(objects, size):
    """The mesh as arrays, one row per corner, in game axes and millimetres."""
    out = {k: [] for k in ("uv", "position", "normal", "tangent", "sign", "finish", "piece", "grain")}
    finishes = []
    turn = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    for piece, ob in enumerate(objects):
        me = ob.data
        me.calc_tangents(uvmap="atlas")
        n = len(me.loops)
        # Pivots move the pieces, nothing turns them.
        shift = np.array(ob.matrix_world.translation, np.float32)

        def read(source, name, width):
            v = np.empty(n * width if source is me.loops else len(source) * width, np.float32)
            source.foreach_get(name, v)
            return v.reshape(-1, width)

        index = np.empty(n, np.int32)
        me.loops.foreach_get("vertex_index", index)
        at = turn(read(me.vertices, "co", 3) + shift)[index] * 1000
        uv = read(me.uv_layers["atlas"].data, "uv", 2)
        p, q = at.reshape(-1, 3, 3), uv.reshape(-1, 3, 2)
        real = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
        a, b = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
        flat = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])
        name = me.materials[0].name.split(".")[0]
        if name not in finishes:
            finishes.append(name)
        out["uv"].append(uv)
        out["position"].append(at)
        out["normal"].append(turn(read(me.loops, "normal", 3)))
        out["tangent"].append(turn(read(me.loops, "tangent", 3)))
        out["sign"].append(read(me.loops, "bitangent_sign", 1))
        out["finish"].append(np.full((n, 1), finishes.index(name), np.float32))
        out["piece"].append(np.full((n, 1), piece, np.float32))
        out["grain"].append(np.repeat(np.sqrt(real / np.maximum(flat, 1e-12)) / size, 3)[:, None])
    out = {k: np.concatenate(v).astype(np.float32) for k, v in out.items()}
    return out, np.arange(len(out["uv"])).reshape(-1, 3), finishes


def bake_surface(objects, size, alone=(), reach=0.02, close=0.004, wide=0.0026, samples=64, gone=()):
    """Rounded normals (each piece's own radius, then a wide one for the wear)
    and occlusion (far and close range). Parts named in `alone` leave the
    weapon in the game: they are shaded by themselves. Those named in `gone`
    as well are off it most of the time: they leave no shade on the rest."""
    scene = bpy.context.scene
    scene.world = scene.world or bpy.data.worlds.new("bake")
    slots = [(slot, slot.material) for ob in objects for slot in ob.material_slots]
    m = bpy.data.materials.new("bake")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    radius = nodes.new("ShaderNodeAttribute")
    radius.attribute_name = ROUND
    bent = nodes.new("ShaderNodeBevel")
    bent.samples = 16
    code = nodes.new("ShaderNodeVectorMath")
    code.operation = "MULTIPLY_ADD"
    code.inputs[1].default_value = code.inputs[2].default_value = (0.5, 0.5, 0.5)
    glow = nodes.new("ShaderNodeEmission")
    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(bent.outputs["Normal"], code.inputs[0])
    links.new(code.outputs[0], glow.inputs["Color"])
    links.new(glow.outputs[0], out.inputs["Surface"])
    for slot, _ in slots:
        slot.material = m
    images = {}
    link = links.new(radius.outputs["Fac"], bent.inputs["Radius"])
    images["round"] = texels.bake(objects, "EMIT", size, samples)
    links.remove(link)
    bent.inputs["Radius"].default_value = wide
    images["wide"] = texels.bake(objects, "EMIT", size, samples // 2)

    finish_of = {ob: name.name.split(".")[0] for ob in objects for slot, name in slots if slot.id_data is ob}
    clear = [ob for ob in objects if finish_of[ob] in GLOW]
    away = {name: [ob for ob in objects if ob.parent and ob.parent.name == name] for name in alone}
    taken = [ob for group in away.values() for ob in group]
    groups = [(ob_list, [o for o in objects if o not in ob_list]) for ob_list in away.values() if ob_list]
    off = [ob for name in gone for ob in away.get(name, ())]
    groups.append(([ob for ob in objects if ob not in taken and ob not in clear], clear + off))
    if clear:
        groups.append((clear, []))
    for name, distance in (("ao", reach), ("near", close)):
        scene.world.light_settings.distance = distance
        images[name] = sum(texels.bake(group, "AO", size, samples, hidden) for group, hidden in groups if group)
    for slot, material in slots:
        slot.material = material
    bpy.data.materials.remove(m)
    return images


def export_glb(path, root):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in bpy.context.scene.objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_extras=True,
        export_normals=True,
        export_texcoords=True,
        export_tangents=True,
        export_vertex_color="NONE",
        export_materials="EXPORT",
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
