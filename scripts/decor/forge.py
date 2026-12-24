# Common ground of the decor kits (Blender 4.5 LTS, headless).
#
# Frame: Blender's own, Z up, metres, real scale. The front of a prop looks
# toward -Y, which becomes +Z in the game. Origin: on the floor, at the centre
# of the footprint. Wall pieces: origin on the floor line, back against y = 0,
# body toward -Y. Ceiling pieces: origin at the ceiling, body toward -Z.
#
# A prop is one mesh with one material slot per surface. Slots are named after
# the surface library of the game ("painted", "steel", "linen"...); a suffix
# after a dot only separates tints ("painted.green"). The base colour is the
# tint. UVs are in metres, so tiling density never depends on the prop.
#
# finish() writes the vertex colours the game's shader expects:
#   R ambient occlusion (1 = open)   G worn convex edges
#   B crevices that collect dirt     A free mask: blood, damp or soot
import bpy, bmesh, math, os, sys, json, random
from mathutils import Vector, Matrix, Euler, noise

TEXTURES = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../public/textures"))
TAU = math.pi * 2
# The old "steel" scan is a red corrugated sheet: stainless has its own set.
ALIAS = {"steel": "inox"}
METALS = {"steel": 0.95, "iron": 0.85, "rust": 0.35, "brass": 0.95, "metal": 0.85, "chrome": 1.0}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _image(name, channel):
    name = ALIAS.get(name, name)
    for size in (1024, 512):
        path = os.path.join(TEXTURES, f"{name}-{channel}-{size}.webp")
        if os.path.exists(path):
            image = bpy.data.images.load(path, check_existing=True)
            if channel != "color":
                image.colorspace_settings.name = "Non-Color"
            return image
    return None


def mat(slot, color=(1, 1, 1), rough=0.8, metal=None, glow=0.0, alpha=1.0, tile=1.0):
    """Material of a slot. Textures of the game's library are only wired for
    the previews; the export keeps the name, tint and scalar values."""
    m = bpy.data.materials.get(slot)
    if m:
        return m
    base = slot.split(".")[0]
    m = bpy.data.materials.new(slot)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = METALS.get(base, 0.0) if metal is None else metal
    p.inputs["Alpha"].default_value = alpha
    if glow:
        p.inputs["Emission Color"].default_value = (*color, 1)
        p.inputs["Emission Strength"].default_value = glow
    m["tile"] = tile
    m["tint"] = color
    return m


def _wire_previews():
    for m in bpy.data.materials:
        if m.get("wired") or not m.use_nodes:
            continue
        base = m.name.split(".")[0]
        color = _image(base, "color")
        nt = m.node_tree
        p = nt.nodes.get("Principled BSDF")
        if not p:
            continue
        m["wired"] = 1
        vc = nt.nodes.new("ShaderNodeVertexColor")
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(vc.outputs["Color"], sep.inputs["Color"])
        tint = nt.nodes.new("ShaderNodeMix")
        tint.data_type = "RGBA"
        tint.blend_type = "MULTIPLY"
        tint.inputs["Factor"].default_value = 1
        tint.inputs[6].default_value = p.inputs["Base Color"].default_value
        if color:
            uv = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            s = 1 / max(m.get("tile", 1.0), 1e-3)
            mp.inputs["Scale"].default_value = (s, s, s)
            nt.links.new(uv.outputs["UV"], mp.inputs["Vector"])
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = color
            nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
            nt.links.new(tex.outputs["Color"], tint.inputs[7])
            normal = _image(base, "normal")
            if normal:
                nm = nt.nodes.new("ShaderNodeNormalMap")
                ni = nt.nodes.new("ShaderNodeTexImage")
                ni.image = normal
                nt.links.new(mp.outputs["Vector"], ni.inputs["Vector"])
                nt.links.new(ni.outputs["Color"], nm.inputs["Color"])
                nt.links.new(nm.outputs["Normal"], p.inputs["Normal"])
        else:
            tint.inputs[7].default_value = (1, 1, 1, 1)
        # Approximation of the game's shader: occlusion and crevices darken.
        dark = nt.nodes.new("ShaderNodeMix")
        dark.data_type = "RGBA"
        dark.blend_type = "MULTIPLY"
        dark.inputs["Factor"].default_value = 0.75
        nt.links.new(tint.outputs[2], dark.inputs[6])
        nt.links.new(sep.outputs["Red"], dark.inputs[7])
        nt.links.new(dark.outputs[2], p.inputs["Base Color"])


# --------------------------------------------------------------------- shapes
def link(ob, parent=None):
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def from_bm(bm, name, material, smooth=None):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if material:
        me.materials.append(material)
    if smooth is not None:
        shade(ob, smooth)
    return ob


def shade(ob, angle=35):
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def place(ob, at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Bake a transform into the mesh: props are exported without any."""
    if isinstance(scale, (int, float)):
        scale = (scale,) * 3
    m = Matrix.LocRotScale(Vector(at), Euler([math.radians(a) for a in rot]), Vector(scale))
    ob.data.transform(m)
    if m.determinant() < 0:
        ob.data.flip_normals()
    return ob


def bevel(ob, width=0.004, segments=2, angle=30):
    if width <= 0:
        return ob
    b = ob.modifiers.new("b", "BEVEL")
    b.width = width
    b.segments = segments
    b.limit_method = "ANGLE"
    b.angle_limit = math.radians(angle)
    b.harden_normals = False
    return ob


def apply(ob):
    """Apply every modifier of an object."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me
    return ob


def box(material, size, at=(0, 0, 0), rot=(0, 0, 0), b=0.004, segments=2):
    """Centred box. Sizes along x, y, z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    ob = from_bm(bm, "box", material)
    place(ob, scale=size)
    bevel(ob, min(b, min(size) * 0.45), segments)
    apply(ob)
    shade(ob)
    return place(ob, at, rot)


def tube(material, points, r=0.012, sides=10, closed=False, radii=None, smooth_path=0):
    """Pipe swept along points, with proper mitred corners."""
    pts = [Vector(p) for p in points]
    if smooth_path:
        pts = rounded(pts, smooth_path, closed)
    n = len(pts)
    bm = bmesh.new()
    rings = []
    up = None
    for i, p in enumerate(pts):
        a = pts[i - 1] if i or closed else p
        c = pts[(i + 1) % n] if i < n - 1 or closed else p
        d = (c - a)
        d = d.normalized() if d.length > 1e-9 else Vector((0, 0, 1))
        if up is None:
            up = d.orthogonal().normalized()
        else:
            up = (up - d * up.dot(d))
            up = up.normalized() if up.length > 1e-6 else d.orthogonal().normalized()
        side = d.cross(up)
        k = 1.0
        if 0 < i < n - 1:
            u, v = (p - a), (c - p)
            if u.length > 1e-9 and v.length > 1e-9:
                k = 1 / max(0.35, math.cos(u.angle(v) / 2))
        rr = (radii[i] if radii else r)
        rings.append([bm.verts.new(p + (up * math.cos(t) + side * math.sin(t)) * rr * (k if sides > 4 else 1))
                      for t in (TAU * j / sides for j in range(sides))])
    for i in range(n if closed else n - 1):
        A, C = rings[i], rings[(i + 1) % n]
        for j in range(sides):
            bm.faces.new((A[j], A[(j + 1) % sides], C[(j + 1) % sides], C[j]))
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    return from_bm(bm, "tube", material, 50)


def rounded(pts, radius, closed=False, steps=5):
    """Fillet the corners of a polyline."""
    out = []
    n = len(pts)
    for i, p in enumerate(pts):
        if not closed and i in (0, n - 1):
            out.append(p)
            continue
        a, c = pts[i - 1], pts[(i + 1) % n]
        u, v = (a - p), (c - p)
        if u.length < 1e-6 or v.length < 1e-6 or u.angle(v) > math.radians(176):
            out.append(p)
            continue
        d = min(radius, u.length * 0.48, v.length * 0.48)
        s, e = p + u.normalized() * d, p + v.normalized() * d
        for k in range(steps + 1):
            t = k / steps
            out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e)
    return out


def lathe(material, profile, sides=24, at=(0, 0, 0), rot=(0, 0, 0), smooth=40, arc=360):
    """Revolve (radius, height) points around Z."""
    bm = bmesh.new()
    full = arc >= 359.9
    count = sides if full else sides + 1
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z))
                          for a in (math.radians(arc) * j / sides for j in range(count))])
    for A, C in zip(rings, rings[1:]):
        for j in range(sides):
            k = (j + 1) % count
            face = [A[j % len(A)], A[k % len(A)], C[k % len(C)], C[j % len(C)]]
            face = list(dict.fromkeys(face))
            if len(face) > 2:
                try:
                    bm.faces.new(face)
                except ValueError:
                    pass
    return place(from_bm(bm, "lathe", material, smooth), at, rot)


def cylinder(material, r, h, at=(0, 0, 0), rot=(0, 0, 0), sides=20, b=0.003, r2=None):
    """Cylinder standing on its base."""
    r2 = r if r2 is None else r2
    b = min(b, r * 0.4, h * 0.4)
    return lathe(material, [(0, 0), (r - b, 0), (r, b), (r2, h - b), (r2 - b, h), (0, h)], sides, at, rot, 35)


def prism(material, outline, depth, at=(0, 0, 0), rot=(0, 0, 0), b=0.003, segments=2, holes=()):
    """Extrude a closed (x, z) outline along Y, centred. Holes are outlines."""
    curve = bpy.data.curves.new("p", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = depth / 2
    for loop in (outline, *holes):
        s = curve.splines.new("POLY")
        s.points.add(len(loop) - 1)
        s.use_cyclic_u = True
        for q, (x, z) in zip(s.points, loop):
            q.co = (x, z, 0, 1)
    tmp = link(bpy.data.objects.new("p", curve))
    me = bpy.data.meshes.new_from_object(tmp)
    bpy.data.objects.remove(tmp)
    ob = link(bpy.data.objects.new("prism", me))
    me.materials.clear()
    me.materials.append(material)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    bevel(ob, b, segments)
    apply(ob)
    shade(ob)
    place(ob, rot=(90, 0, 0))
    return place(ob, at, rot)


def boolean(ob, cutter, operation="DIFFERENCE", keep=False):
    m = ob.modifiers.new("c", "BOOLEAN")
    m.object = cutter
    m.operation = operation
    m.solver = "EXACT"
    apply(ob)
    if not keep:
        bpy.data.objects.remove(cutter)
    return ob


def rough(ob, amount=0.01, scale=3.0, seed=0, along_normal=True):
    """Weathering: displace vertices with fractal noise."""
    off = Vector((seed * 7.3, seed * 3.1, seed * 5.7))
    me = ob.data
    me.update()
    normals = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, normals):
        k = noise.fractal(v.co * scale + off, 1.0, 2.0, 4)
        d = n if along_normal else noise.noise_vector(v.co * scale + off)
        v.co += d * k * amount
    me.update()
    return ob


def dense(ob, size=0.05):
    """Subdivide long edges until none exceeds size (before rough())."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(7):
        long = [e for e in bm.edges if e.calc_length() > size]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def decimate(ob, triangles):
    now = count(ob)
    if now > triangles:
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = triangles / now
        apply(ob)
    return ob


def remesh(ob, voxel=0.01, smooth=0):
    m = ob.modifiers.new("r", "REMESH")
    m.mode = "VOXEL"
    m.voxel_size = voxel
    if smooth:
        s = ob.modifiers.new("s", "SMOOTH")
        s.iterations = smooth
        s.factor = 0.5
    material = ob.data.materials[0] if ob.data.materials else None
    apply(ob)
    if material:
        ob.data.materials.clear()
        ob.data.materials.append(material)
    return ob


def copy(ob, at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    c = link(bpy.data.objects.new(ob.name, ob.data.copy()))
    return place(c, at, rot, scale)


def join(parts, name="part"):
    parts = [p for p in parts if p]
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


def count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# --------------------------------------------------------------------- finish
def metre_uv(ob):
    """Box projection in metres: u, v = distance along the surface. The long
    axis of a slender part runs along v, so grain and brushing follow it."""
    me = ob.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="uv")
    co = me.vertices
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index].co
            uv.data[li].uv = (c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)


def finish(ob, name, ao=0.5, ground=True, uv=True, samples=48, edge_gain=1.0):
    """Name, UVs, vertex colours and clean normals. `ao`: reach in metres.
    `ground`: the prop stands on a floor that closes it from below."""
    ob.name = ob.data.name = name
    me = ob.data
    if uv or not me.uv_layers:
        metre_uv(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    edge, crease = [0.0] * len(bm.verts), [0.0] * len(bm.verts)
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a = e.calc_face_angle_signed(0.0)
        k = min(1.0, abs(a) / math.radians(45))
        for v in e.verts:
            if a > 0:
                edge[v.index] = max(edge[v.index], k)
            else:
                crease[v.index] = max(crease[v.index], k)
    bm.free()
    mask = me.attributes.get("mask")
    masks = [d.value for d in mask.data] if mask and mask.domain == "POINT" else None
    for a in [a for a in me.color_attributes]:
        me.color_attributes.remove(a)
    layer = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = layer
    me.color_attributes.render_color_index = 0
    _bake_ao(ob, ao, ground, samples)
    layer = me.color_attributes["Col"]
    for li, loop in enumerate(me.loops):
        v = loop.vertex_index
        occ = layer.data[li].color[0]
        layer.data[li].color = (
            occ,
            min(1, edge[v] * edge_gain) * (0.35 + 0.65 * occ),
            max(crease[v], (1 - occ) ** 1.5),
            masks[v] if masks else 0.0,
        )
    if mask:
        me.attributes.remove(me.attributes["mask"])
    return ob


def set_mask(ob, fn):
    """Paint the free mask before finish(): fn(position) -> 0..1."""
    me = ob.data
    a = me.attributes.get("mask") or me.attributes.new("mask", "FLOAT", "POINT")
    for v, d in zip(me.vertices, a.data):
        d.value = max(0.0, min(1.0, fn(v.co)))
    return ob


def _gpu():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.refresh_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception:
        pass
    return scene


def _bake_ao(ob, distance, ground, samples):
    scene = _gpu()
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    world = scene.world or bpy.data.worlds.new("w")
    scene.world = world
    world.light_settings.distance = distance
    hidden = [o for o in scene.objects if o is not ob and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    floor = None
    if ground:
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
        floor = from_bm(bm, "floor", None)
        floor.location.z = -0.002
    if not ob.data.materials:
        ob.data.materials.append(mat("plain"))
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO")
    if floor:
        bpy.data.objects.remove(floor)
    for o in hidden:
        o.hide_render = False


def export(path, props):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in props:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = props[0]
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=True,
        export_normals=True, export_texcoords=True, export_tangents=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_materials="EXPORT", export_image_format="NONE", export_yup=True,
        export_animations=False, export_cameras=False, export_lights=False,
        export_extras=False)


# -------------------------------------------------------------------- preview
def preview(path, props, torch=False, size=(1600, 900), samples=48, yaw=28, pitch=16, spread=None, fit=1.0):
    """Contact sheet: props side by side on a floor, in neutral studio light or
    (torch=True) in the dark with a lamp beside the lens, as in the game."""
    _wire_previews()
    scene = _gpu()
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.view_settings.view_transform = "AgX"
    shown = set(props)
    state = [(o, o.hide_render) for o in scene.objects]
    for o in scene.objects:
        o.hide_render = o not in shown
    homes = {o: o.location.copy() for o in props}
    sizes = {}
    for o in props:
        c = [Vector(v) for v in o.bound_box]
        lo = Vector([min(q[i] for q in c) for i in range(3)])
        hi = Vector([max(q[i] for q in c) for i in range(3)])
        sizes[o] = (lo, hi)
    # Fill rows until the sheet has roughly the ratio of the image.
    area = sum((h.x - l.x + 0.35) * max(h.y - l.y, h.z - l.z, 0.4) for l, h in sizes.values())
    width = spread or max(math.sqrt(area * 1.9), max(h.x - l.x for l, h in sizes.values()) + 0.4)
    x = y = 0.0
    depth = top = 0.0
    rows = []
    row = []
    for o in props:
        l, h = sizes[o]
        w = h.x - l.x
        if row and x + w > width:
            rows.append((row, x, depth))
            row, x, depth = [], 0.0, 0.0
        row.append((o, x - l.x))
        x += w + 0.35
        depth = max(depth, h.y - l.y)
        top = max(top, h.z)
    rows.append((row, x, depth))
    for row, w, d in rows:
        for o, ox in row:
            l, h = sizes[o]
            o.location = (ox - w / 2, y - h.y, -min(0, l.z))
        y -= d + max(0.5, top * 0.55)
    bpy.context.view_layer.update()
    extra = []
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
    floor = from_bm(bm, "stage", None)
    fm = bpy.data.materials.new("stage")
    fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.13, 0.13, 0.13, 1)
    fm["wired"] = 1
    floor.data.materials.append(fm)
    extra.append(floor)
    pts = [o.matrix_world @ Vector(c) for o in props for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid = (lo + hi) / 2
    cam_data = bpy.data.cameras.new("c")
    cam_data.lens = 50
    cam = link(bpy.data.objects.new("c", cam_data))
    extra.append(cam)
    a, e = math.radians(yaw), math.radians(pitch)
    back = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam.rotation_euler = back.to_track_quat("Z", "Y").to_euler()
    scene.camera = cam
    bpy.context.view_layer.update()
    inv = cam.rotation_euler.to_matrix().inverted()
    tx, ty = 18 / 50, 18 / 50 * size[1] / size[0]
    dist = max(max(abs((inv @ (p - mid)).x) / tx, abs((inv @ (p - mid)).y) / ty) + (inv @ (p - mid)).z for p in pts)
    cam.location = mid + back * dist * 1.04 / fit
    world = bpy.data.worlds.new("stage")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    previous = scene.world
    scene.world = world
    if torch:
        bg.inputs["Color"].default_value = (0.02, 0.028, 0.035, 1)
        bg.inputs["Strength"].default_value = 0.25
        spot = bpy.data.lights.new("t", "SPOT")
        spot.energy = 45 * dist * dist
        spot.spot_size = math.radians(58)
        spot.spot_blend = 0.7
        spot.shadow_soft_size = 0.03
        spot.color = (1, 0.93, 0.82)
        so = link(bpy.data.objects.new("t", spot))
        right = cam.rotation_euler.to_matrix() @ Vector((1, 0, 0))
        so.location = cam.location + right * 0.35 - Vector((0, 0, 0.2))
        so.rotation_euler = (so.location - mid).to_track_quat("Z", "Y").to_euler()
        extra.append(so)
    else:
        bg.inputs["Color"].default_value = (0.5, 0.55, 0.62, 1)
        bg.inputs["Strength"].default_value = 0.55
        for loc, power, soft in (((-0.8, -1.2, 1.5), 60, 0.8), ((1.4, 0.3, 0.9), 35, 0.4)):
            key = bpy.data.lights.new("k", "AREA")
            key.energy = power * dist * dist
            key.size = dist * soft
            ko = link(bpy.data.objects.new("k", key))
            ko.location = mid + Vector(loc) * dist
            ko.rotation_euler = (ko.location - mid).to_track_quat("Z", "Y").to_euler()
            extra.append(ko)
    scene.render.filepath = path
    scene.render.image_settings.file_format = "JPEG" if path.endswith("jpg") else "PNG"
    bpy.ops.render.render(write_still=True)
    for o in extra:
        bpy.data.objects.remove(o)
    scene.world = previous
    for o, h in state:
        o.hide_render = h
    for o, l in homes.items():
        o.location = l


def run(props, kit):
    """Entry point of a kit: `blender -b --python kit.py -- out.glb [--only a,b] [--sheet dir]`.
    `props`: {name: builder}. A builder returns a finished object."""
    argv = sys.argv[sys.argv.index("--") + 1:]
    out = argv[0]
    opt = {argv[i][2:]: argv[i + 1] for i in range(1, len(argv) - 1, 2)}
    names = opt["only"].split(",") if "only" in opt else list(props)
    built = []
    report = {}
    for name in names:
        random.seed(name)
        ob = props[name]()
        assert ob.name == name, f"{name}: finish() must receive the prop name, got {ob.name}"
        lo = [min(v.co[i] for v in ob.data.vertices) for i in range(3)]
        hi = [max(v.co[i] for v in ob.data.vertices) for i in range(3)]
        report[name] = {"triangles": count(ob), "slots": [m.name for m in ob.data.materials],
                        # Size in the game's axes: width x, height y, depth z.
                        "min": [round(lo[0], 3), round(lo[2], 3), round(-hi[1], 3)],
                        "max": [round(hi[0], 3), round(hi[2], 3), round(-lo[1], 3)]}
        built.append(ob)
        print("PROP", name, report[name]["triangles"], flush=True)
    if out != "none":
        export(out, built)
        with open(os.path.splitext(out)[0] + ".json", "w") as f:
            json.dump(report, f, indent=1)
    if "sheet" in opt:
        os.makedirs(opt["sheet"], exist_ok=True)
        per = int(opt.get("per", 6))
        for i in range(0, len(built), per):
            for torch in (False, True):
                preview(os.path.join(opt["sheet"], f"{kit}-{i // per:02d}{'-torch' if torch else ''}.jpg"),
                        built[i:i + per], torch)
