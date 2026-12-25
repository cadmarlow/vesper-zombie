# Builds one Vesper weapon in Blender: game mesh, then its surface.
#   blender -b --factory-startup --python build.py -- <id> <folder> [size] [surface]
# Each weapon module returns its root empty and a few facts; parts are objects
# parented to it, sockets are empties named "socket_*". Its `surface(s)`
# presses the engravings, textures and history of the weapon into the maps.
# Writes <id>.glb, <id>-normal.raw, <id>-wear.raw and <id>.json. With
# "surface", the mesh and the bakes of the last build are used again.
import bpy, sys, os, json, importlib, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gunkit
import kit
from relief import Surface

argv = sys.argv[sys.argv.index("--") + 1:]
wid, folder = argv[0], argv[1]
size = int(argv[2]) if len(argv) > 2 else 2048
clock = time.time()


def say(text):
    print(f"[{wid}] {text} ({time.time() - clock:.1f} s)", flush=True)


kit.reset()
module = importlib.import_module(f"weapon_{wid}")
saved = os.path.join(folder, f"{wid}-bakes.npz")
if "surface" in argv:
    data = np.load(saved)
    corners = {k[2:]: data[k] for k in data.files if k.startswith("c-")}
    images = {k[2:]: data[k].astype(np.float32) for k in data.files if k.startswith("i-")}
    triangles = data["triangles"]
    finishes, pieces = ([str(n) for n in data[k]] for k in ("finishes", "pieces"))
else:
    root, info = module.build()
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    total = sum(kit.triangles(o) for o in meshes)
    say(f"{total} triangles")
    gunkit.unwrap(meshes, size > 1024)
    for ob in meshes:
        kit.box_uv(ob, info.get("uv_tile", 0.04))
    say("charts")
    images = gunkit.bake_surface(meshes, size, info.get("alone", ("magazine",)), info.get("ao", 0.02),
                                 samples=64 if size > 1024 else 24, gone=info.get("gone", ()))
    say("bakes")
    corners, triangles, finishes = gunkit.corners(meshes, size)
    pieces = [ob.name for ob in meshes]
    gunkit.export_glb(os.path.join(folder, f"{wid}.glb"), root)
    with open(os.path.join(folder, f"{wid}.json"), "w") as f:
        json.dump({"id": wid, "size": size, "total": total,
                   "triangles": {o.name: kit.triangles(o) for o in meshes}, **info.get("meta", {})}, f, indent=1)
    np.savez(saved, triangles=triangles, finishes=np.array(finishes), pieces=np.array(pieces),
             **{"c-" + k: v for k, v in corners.items()}, **{"i-" + k: v.astype(np.float16) for k, v in images.items()})
s = Surface(corners, triangles, finishes, pieces, images, size, sum(map(ord, wid)))
say(f"{len(s.p)} texels")
module.surface(s)
say("surface")
for name, image in zip(("normal", "wear"), s.maps()):
    image.tofile(os.path.join(folder, f"{wid}-{name}.raw"))
say("done")
