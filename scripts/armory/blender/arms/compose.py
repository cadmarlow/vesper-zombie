# Baked maps to game textures (raw 8-bit files, encoded later by sharp) and
# the mesh to a flat binary the glTF writer can read.
import json
import os
import numpy as np
from .anatomy import BIND, FINGERS, Digit, flex_axis
from .bake import SIZE, raster, spill
from .fields import F, unit
from .low import BONES


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def bytes_of(x):
    # A touch of dither: dark cloth would band otherwise.
    noise = np.random.default_rng(3).random(x.shape[:2] + (1,), F) - 0.5
    return np.clip(x * 255 + 0.5 + noise * 0.8, 0, 255).astype(np.uint8)


def load(work, name):
    """Baked image, top row first like the game's UVs, and its coverage."""
    image = np.load(os.path.join(work, f"bake-{name}.npy")).astype(F)[::-1]
    return image[..., :3], image[..., 3] > 0.5


def soften(x, known, rounds):
    """Small blur that never mixes in empty texels."""
    k = known.astype(F)
    for _ in range(rounds):
        total, weight = x * k * 2, k * 2
        for axis in (0, 1):
            for way in (1, -1):
                w = np.roll(k, way, axis)
                total = total + np.roll(x, way, axis) * w
                weight = weight + w
        x = np.where(known, total / np.maximum(weight, 1e-6), x)
    return x


def run(work, say):
    data = np.load(os.path.join(work, "mesh.npz"))
    mesh = {k: data[k] for k in data.files}
    frame, inside = raster(mesh, SIZE)
    say("raster")
    world, hit = load(work, "normal")
    known = inside & hit
    n, t, b = (unit(frame[..., i:i + 3]) for i in (0, 3, 6))
    m = unit(world * 2 - 1) if world.min() >= 0 else unit(world)
    # Solve n' = x T + y B + z N: the frame is nearly, not exactly, square.
    det = (t * np.cross(b, n)).sum(-1)
    det = np.where(np.abs(det) < 1e-4, 1, det)
    x = (m * np.cross(b, n)).sum(-1) / det
    y = (m * np.cross(n, t)).sum(-1) / det
    z = (m * np.cross(t, b)).sum(-1) / det
    local = np.stack([x, y, np.maximum(z, 0.05)], -1)
    # Rays that strayed onto another part give wild normals: drop them.
    known &= z > -0.2
    local = unit(local)
    local, full = spill(local, known)
    local = np.where(full[..., None], unit(local), np.array([0, 0, 1], F))

    ao, seen = load(work, "ao")
    ao = soften(ao[..., 0], seen & known, 2)
    ao, _ = spill(ao[..., None], seen & known)
    tint, seen = load(work, "tint")
    tint, _ = spill(tint, seen & known)
    info, seen = load(work, "data")
    info, _ = spill(info, seen & known)
    # Skin is seen at a hand's length, lit from every side: a deeper shade
    # seats it under the hems, though never black, for the lamp sits by the eye.
    shade = np.clip(ao, 0, 1)
    shade = np.where(full[..., None], np.where(info[..., 1:2] < 0.12, 0.1 + 0.9 * shade ** 1.5, shade), 1)
    files = {
        "color": bytes_of(srgb(tint)),
        "normal": bytes_of(local * 0.5 + 0.5),
        "surface": bytes_of(np.concatenate([shade, info[..., :2]], -1)),
    }
    for name, image in files.items():
        image.tofile(os.path.join(work, name + ".raw"))
    say("textures")

    offset, header, blob = 0, {}, []
    for name, kind in (("position", F), ("normal", F), ("tangent", F), ("uv", F), ("detail", F), ("weight", F), ("part", np.uint32), ("tri", np.uint32)):
        a = np.ascontiguousarray(mesh[name].astype(kind))
        header[name] = {"offset": offset, "count": int(a.size), "width": 1 if a.ndim == 1 else a.shape[1],
                        "type": "u32" if kind == np.uint32 else "f32"}
        blob.append(a.tobytes())
        offset += a.nbytes
    with open(os.path.join(work, "mesh.bin"), "wb") as f:
        f.write(b"".join(blob))
    with open(os.path.join(work, "mesh.json"), "w") as f:
        json.dump({"arrays": header, "bones": BONES, "skeleton": skeleton()}, f)


def skeleton():
    """Joints of the left arm in the frame of the hand, in millimetres: at
    rest (zero curls) and in the pose the mesh was modelled in."""
    along = unit(np.array([0.998, 0.059, -0.037], F))
    out = {"forearm": along.tolist(), "digits": {}}
    for name in ("thumb",) + FINGERS:
        rest, bind = Digit(name), Digit(name, BIND)
        out["digits"][name] = {
            "rest": [j.tolist() for j in rest.joints],
            "bind": [j.tolist() for j in bind.joints[:3]],
            "turn": [r.tolist() for r in bind.turns],
            "axis": flex_axis(name).tolist(),
        }
    return out
