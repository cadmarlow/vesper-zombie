# Textures as arrays: what the texels of an atlas cover, Cycles bakes read
# back as numbers, and the margin around the charts.
import bpy
import numpy as np

F = np.float32


def raster(uv, triangles, values, size):
    """Interpolate per-corner values over an atlas.

    uv: (corners, 2), v upward. triangles: (m, 3) corner indices. values:
    (corners, k). Returns (rows, columns, image values) of the covered texels,
    rows running downward like the pixels of the final texture."""
    q = np.stack([uv[:, 0], 1 - uv[:, 1]], 1).astype(np.float64) * size
    taken = np.zeros((size, size), bool)
    out = np.zeros((size, size, values.shape[1]), F)
    for tri in triangles:
        a, b, c = q[tri]
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c) - 0.5).astype(int), 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c) + 0.5).astype(int), size)
        if (hi <= lo).any():
            continue
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        x = np.arange(lo[0], hi[0]) + 0.5 - a[0]
        y = (np.arange(lo[1], hi[1]) + 0.5 - a[1])[:, None]
        u = (x * (c[1] - a[1]) - (c[0] - a[0]) * y) / d
        v = ((b[0] - a[0]) * y - x * (b[1] - a[1])) / d
        # Reach half a texel past the border: every texel of a chart counts.
        slack = 0.5 * (abs(b - a).max() + abs(c - a).max()) / abs(d)
        slack = min(slack, 0.35)
        inside = (u >= -slack) & (v >= -slack) & (u + v <= 1 + slack)
        ys, xs = np.nonzero(inside)
        if not len(ys):
            continue
        uu, vv = u[ys, xs][:, None], v[ys, xs][:, None]
        ys, xs = ys + lo[1], xs + lo[0]
        # A texel whose centre is inside wins over a neighbour's border.
        true = (uu[:, 0] >= 0) & (vv[:, 0] >= 0) & (uu[:, 0] + vv[:, 0] <= 1)
        keep = true | ~taken[ys, xs]
        f = values[tri]
        out[ys[keep], xs[keep]] = (f[0] + (f[1] - f[0]) * uu + (f[2] - f[0]) * vv)[keep]
        taken[ys, xs] = True
    rows, columns = np.nonzero(taken)
    return rows, columns, out[rows, columns]


def spill(image, known, rounds=16):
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
    return image


def cycles(samples):
    """Cycles on the graphics card when there is one."""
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
    scene.cycles.samples = samples
    return scene


def bake(objects, kind, size, samples, hidden=()):
    """Bake one pass of some objects into their atlas: (size, size, 3)
    numbers, top row first. `hidden` objects are left out of the scene."""
    scene = cycles(samples)
    image = bpy.data.images.new("bake", size, size, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    image.generated_color = (0, 0, 0, 0)
    nodes = []
    for m in {slot.material for ob in objects for slot in ob.material_slots}:
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        m.node_tree.nodes.active = node
        nodes.append((m, node))
    for ob in hidden:
        ob.hide_render = True
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    scene.render.bake.use_selected_to_active = False
    bpy.ops.object.bake(type=kind, use_clear=False, margin=1, use_selected_to_active=False)
    for ob in hidden:
        ob.hide_render = False
    for m, node in nodes:
        m.node_tree.nodes.remove(node)
    out = np.empty(size * size * 4, F)
    image.pixels.foreach_get(out)
    bpy.data.images.remove(image)
    return out.reshape(size, size, 4)[::-1, :, :3]
