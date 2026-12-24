# Blender (4.5 LTS) conversion of the teammate, run by scripts/survivor/build.mjs:
#   blender -b --factory-startup --python convert.py -- avatar.fbx body.glb body.json
# Starts from a Rocketbox avatar. The hands close on a weapon, the chains of the
# fingers and of the face are folded into their parents, and what every member
# of the team wears is modelled here: a lamp on the helmet, a camera on the
# chest, light sticks and reflective bands in the colour of its owner.
import bpy, bmesh, json, math, sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
source, out_glb, out_json = argv[:3]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=source, automatic_bone_orientation=False)
for o in list(bpy.context.scene.objects):
    if o.type == "EMPTY":
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.context.scene.objects:
    o.animation_data_clear()
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")

# The joints of the horde: its motion tools expect every one of them.
KEEP = {"Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head", "MJaw"} | {
    f"{side} {name}"
    for side in "LR"
    for name in ("Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0")
}
KEEP = {f"Bip01 {name}" for name in KEEP}

# Curl of each joint of a finger, in radians, from the knuckle to the tip. The
# right hand holds a pistol grip with its index along the trigger; the left one
# cradles a handguard.
GRIP = {
    "R": ((0.3, 0.45, 0.35), (0.3, 0.75, 0.45), (0.95, 1.3, 0.75), (1.0, 1.35, 0.75), (1.05, 1.35, 0.75)),
    "L": ((0.1, 0.3, 0.25), (0.62, 0.95, 0.5), (0.68, 1.0, 0.55), (0.74, 1.0, 0.55), (0.8, 1.0, 0.55)),
}
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
for side, fingers in GRIP.items():
    for i, joints in enumerate(fingers):
        for k, angle in enumerate(joints):
            bone = arm.pose.bones[f"Bip01 {side} Finger{i}{k if k else ''}"]
            bone.rotation_mode = "XYZ"
            # Biped fingers curl around their own Z axis, toward the palm.
            bone.rotation_euler = (0, 0, angle)
bpy.ops.object.mode_set(mode="OBJECT")

# The posed hands become the rest shape of the mesh and of the skeleton.
skinning = next(m for m in mesh.modifiers if m.type == "ARMATURE")
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.modifier_copy(modifier=skinning.name)
copy = mesh.modifiers[-1]
bpy.ops.object.modifier_move_to_index(modifier=copy.name, index=0)
bpy.ops.object.modifier_apply(modifier=copy.name)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode="OBJECT")

# Fold the weights of every bone that goes into its nearest kept ancestor.
bones = arm.data.bones
# Before they go: the knuckles of the middle, first and last fingers of the
# closed hands. The game lays them on the grips of a weapon.
knuckles = {
    side: [arm.matrix_world @ bones[f"Bip01 {side} Finger{i}"].head_local for i in (2, 1, 4)]
    for side in "LR"
}
def kept(name):
    bone = bones[name]
    while bone and bone.name not in KEEP:
        bone = bone.parent
    return bone.name if bone else "Bip01 Pelvis"

groups = mesh.vertex_groups
fold = {g.index: kept(g.name) for g in groups if g.name in bones and g.name not in KEEP}
for name in set(fold.values()):
    if name not in groups:
        groups.new(name=name)
total = {}
for v in mesh.data.vertices:
    for g in v.groups:
        if g.group in fold:
            key = (v.index, fold[g.group])
            total[key] = total.get(key, 0) + g.weight
for (index, name), weight in total.items():
    groups[name].add([index], weight, "ADD")
for index in sorted(fold, reverse=True):
    groups.remove(groups[index])
for g in list(groups):
    if g.name not in bones:
        groups.remove(g)

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for bone in [b for b in arm.data.edit_bones if b.name not in KEEP]:
    arm.data.edit_bones.remove(bone)
bpy.ops.object.mode_set(mode="OBJECT")

# Centimetres and the yaw of the Biped go into the data.
for target in (arm, mesh):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Its eyelashes are a card of hair: a hood hides them.
bm = bmesh.new()
bm.from_mesh(mesh.data)
lashes = [i for i, m in enumerate(mesh.data.materials) if m.name.endswith("_opacity")]
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in lashes], context="FACES")
bm.to_mesh(mesh.data)
bm.free()

# ---------------------------------------------------------------------------
# What the team wears. One material per slot, painted in build.mjs.

def bone_at(name):
    return arm.data.bones[f"Bip01 {name}"].head_local.copy()

def surface(origin, direction):
    """Where a ray meets the avatar: position and normal."""
    hit, at, normal, _ = mesh.ray_cast(Vector(origin), Vector(direction).normalized())
    assert hit, (origin, direction)
    return at, normal

parts = []
def part(name, slot, bone, build, round=True):
    data = bpy.data.meshes.new(name)
    shape = bmesh.new()
    build(shape)
    uv = shape.loops.layers.uv.new(mesh.data.uv_layers[0].name)
    for face in shape.faces:
        face.smooth = round
        n = face.normal
        axis = max(range(3), key=lambda k: abs(n[k]))
        for loop in face.loops:
            p = loop.vert.co
            u, v = [p[k] for k in range(3) if k != axis]
            # Four centimetres of detail across the tile.
            loop[uv].uv = (u * 25 % 1, v * 25 % 1)
    shape.to_mesh(data)
    shape.free()
    material = bpy.data.materials.get(slot) or bpy.data.materials.new(slot)
    data.materials.append(material)
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.vertex_groups.new(name=f"Bip01 {bone}").add(range(len(data.vertices)), 1.0, "REPLACE")
    parts.append(o)
    return o

def tube(at, along, radii, segments=14, caps=True):
    """A turned part: `radii` lists (distance along the axis, radius)."""
    def build(shape):
        turn = Vector((0, 0, 1)).rotation_difference(Vector(along).normalized()).to_matrix()
        rings = []
        for distance, radius in radii:
            rings.append([
                shape.verts.new(Vector(at) + turn @ Vector((
                    math.cos(i / segments * math.tau) * radius,
                    math.sin(i / segments * math.tau) * radius,
                    distance)))
                for i in range(segments)
            ])
        for a, b in zip(rings, rings[1:]):
            for i in range(segments):
                j = (i + 1) % segments
                shape.faces.new((a[i], a[j], b[j], b[i]))
        if caps:
            shape.faces.new(reversed(rings[0]))
            shape.faces.new(rings[-1])
        shape.normal_update()
    return build

def box(at, frame, size, bevel=0.003):
    def build(shape):
        bmesh.ops.create_cube(shape, size=1)
        for v in shape.verts:
            v.co = Vector(at) + frame @ Vector([v.co[k] * size[k] for k in range(3)])
        bmesh.ops.bevel(shape, geom=list(shape.edges), offset=bevel, segments=2, profile=0.7, affect="EDGES")
        shape.normal_update()
    return build

def facing(normal, up=(0, 0, 1)):
    """A frame lying on a surface: X across, Y out of it, Z up."""
    y = Vector(normal).normalized()
    x = y.cross(Vector(up)).normalized()
    return Matrix((x, y, x.cross(y))).transposed()

def gl(v):
    return [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]
meta = {"sockets": {}, "knuckles": {side: [gl(p) for p in list] for side, list in knuckles.items()}}

# The avatar looks toward -Y; its left hand is on +X.
head = bone_at("Head")
crown = max(v.co.z for v in mesh.data.vertices)
FRONT = Vector((0, -1, 0))

# The lamp, on the rail of the helmet.
side, out = surface((0.4, head.y + 0.005, crown - 0.075), (-1, 0, 0))
lamp = side + Vector((0.017, 0, 0))
part("lamp", "metal", "Head", tube(
    lamp + Vector((0, 0.045, 0)), FRONT,
    [(0, 0.0095), (0.003, 0.0115), (0.052, 0.0115), (0.058, 0.0145), (0.083, 0.0165), (0.09, 0.0165), (0.09, 0.0135), (0.086, 0.0128)],
    18))
part("lamp-mount", "polymer", "Head", box(side + Vector((0.004, 0.012, 0)), Matrix.Identity(3), (0.014, 0.034, 0.018)), False)
part("lens", "lens", "Head", tube(lamp + Vector((0, -0.0415, 0)), FRONT, [(0, 0.0128), (0.0012, 0.0128)], 18))
meta["sockets"]["lamp"] = {"bone": "Bip01 Head", "at": gl(lamp + Vector((0, -0.044, 0)))}

# The camera that films the others, on the breastbone.
chest, out = surface((-0.012, -0.6, bone_at("Neck").z - 0.13), (0, 1, 0))
frame = facing(out)
part("camera", "polymer", "Spine2", box(chest + frame @ Vector((0, 0.011, 0)), frame, (0.056, 0.026, 0.078), 0.006), False)
part("camera-eye", "metal", "Spine2", tube(chest + frame @ Vector((0, 0.023, 0.02)), out, [(0, 0.0125), (0.004, 0.0125), (0.0045, 0.009)], 16))
part("camera-glass", "glass", "Spine2", tube(chest + frame @ Vector((0, 0.0262, 0.02)), out, [(0, 0.0088), (0.0008, 0.0088)], 16))
part("camera-led", "led", "Spine2", tube(chest + frame @ Vector((0.018, 0.023, 0.029)), out, [(0, 0.0022), (0.0016, 0.0018)], 8))

# Light sticks: one high on the back, one on the strap of the left shoulder.
def stick(name, at, normal, along, bone):
    y = Vector(normal).normalized()
    start = Vector(at) + y * 0.0075 - Vector(along).normalized() * 0.05
    part(name, "signal", bone, tube(start, along, [(0, 0.002), (0.002, 0.0062), (0.094, 0.0062), (0.099, 0.0045), (0.106, 0.0035)], 10))
    part(f"{name}-tape", "polymer", bone, tube(start + Vector(along).normalized() * 0.012, along, [(0, 0.0071), (0.013, 0.0071)], 10, False))
    meta["sockets"][name] = {"bone": f"Bip01 {bone}", "at": gl(Vector(at) + y * 0.012)}

shoulders = bone_at("L UpperArm").z
back, out = surface((0.045, 0.6, shoulders + 0.0), (0, -1, 0))
stick("stick-back", back, out, (0.35, 0, 1), "Spine2")
front, out = surface((0.105, -0.6, shoulders - 0.05), (0, 1, 0))
stick("stick-front", front, out, (-0.12, 0.1, -1), "Spine2")

# Reflective bands, wrapped around the arms and the back of the helmet.
def band(name, bone, start, end, share, width, segments=20):
    a, b = bone_at(start), bone_at(end)
    axis = (b - a).normalized()
    centre = a.lerp(b, share)
    u = axis.orthogonal().normalized()
    w = axis.cross(u)
    def build(shape):
        rings = [[], []]
        for i in range(segments):
            angle = i / segments * math.tau
            way = u * math.cos(angle) + w * math.sin(angle)
            for ring, offset in zip(rings, (-width / 2, width / 2)):
                at = centre + axis * offset
                # From the bone outwards: from outside, the vest is in the way.
                hit, p, _, _ = mesh.ray_cast(at, way, distance=0.12)
                reach = (p - at).length if hit else 0.06
                ring.append(shape.verts.new(at + way * (reach + 0.0035)))
        for i in range(segments):
            j = (i + 1) % segments
            shape.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
        shape.normal_update()
    part(name, "band", bone, build)
band("band-left", "L UpperArm", "L UpperArm", "L Forearm", 0.5, 0.042)
band("band-right", "R UpperArm", "R UpperArm", "R Forearm", 0.5, 0.042)

for o in parts:
    o.select_set(True)
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.join()

bpy.context.view_layer.objects.active = mesh
bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
bpy.ops.object.mode_set(mode="OBJECT")

meta["triangles"] = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
meta["height"] = round(max(v.co.z for v in mesh.data.vertices), 4)
meta["floor"] = round(min(v.co.z for v in mesh.data.vertices), 4)
bpy.ops.export_scene.gltf(
    filepath=out_glb, export_format="GLB", export_animations=False, export_skins=True,
    export_morph=False, export_image_format="NONE", export_materials="EXPORT", export_yup=True,
)
with open(out_json, "w") as f:
    json.dump(meta, f, indent=1)
print("OK", json.dumps(meta))
