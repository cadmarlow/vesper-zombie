# Entry point of the arms build, run by scripts/armory/build-arms.mjs:
#   blender -b --factory-startup -P arms/build.py -- <stage> <work folder>
# Stages: drape (cloth), sculpt, low, bake, compose. Each one reads what the
# previous left in the work folder, so a single step can be redone on its own.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import bpy
import numpy as np
from arms import bake, compose, low, sculpt
from arms import sleeve as cloth
from arms.glove import Glove

stage, work, *rest = sys.argv[sys.argv.index("--") + 1:]
clock = time.time()


def say(text):
    print(f"[arms] {text} ({time.time() - clock:.1f} s)", flush=True)


def blend(name):
    return os.path.join(work, name + ".blend")


def save(name):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=blend(name), compress=False)


os.makedirs(work, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
if stage == "drape":
    points, *_ = cloth.drape()
    np.save(os.path.join(work, "drape.npy"), points)
elif stage == "sculpt":
    g = sculpt.glove()
    say("glove")
    sculpt.skin(g)
    say("skin")
    sculpt.watch()
    say("watch")
    sculpt.sleeve(np.load(os.path.join(work, "drape.npy")))
    save("high")
elif stage == "low":
    g = Glove()
    sheet = cloth.Sleeve(np.load(os.path.join(work, "drape.npy")))
    parts = [low.glove(g), low.tip(g, "index"), low.tip(g, "thumb"), low.wrist(), low.sleeve(sheet), low.watch()]
    low.pack(parts)
    say(", ".join(f"{ob.name} {sum(len(p.vertices) - 2 for p in ob.data.polygons)}" for ob in parts))
    save("low")
elif stage == "bake":
    bake.run(work, blend, say, rest or ("normal", "ao", "tint", "data"))
elif stage == "mesh":
    bake.run(work, blend, say, ())
elif stage == "compose":
    compose.run(work, say)
say(stage + " done")
