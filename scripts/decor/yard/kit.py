# Entry point of the churchyard kit; run it through scripts/decor/build.mjs.
# It borrows the stone tools of the abbey kit, and its habit of keeping every
# finished prop as a .blend named after the sources it was made from.
import hashlib, importlib, os, re, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ABBEY = os.path.join(HERE, "../abbey")
sys.path[:0] = [HERE, os.path.normpath(ABBEY), os.path.dirname(HERE)]
import forge as f

CACHE = os.path.join(HERE, "../../../.cache/decor-build/yard")
MODULES = ["graves", "plants", "burial", "shrines", "railings", "ruin", "camp", "plague"]


def _source(path):
    with open(path, encoding="utf8") as file:
        # The previews of the forge have no influence on a prop.
        return file.read().split("--- preview")[0]


def _key(module):
    own = ["craft", module.__name__, *getattr(module, "NEEDS", ())]
    paths = [os.path.join(HERE, "../forge.py")]
    paths += [os.path.join(ABBEY, n + ".py") for n in ("stone", "clay", *getattr(module, "BORROWS", ()))]
    paths += [os.path.join(HERE, n + ".py") for n in own]
    return hashlib.sha1("".join(_source(p) for p in paths).encode()).hexdigest()[:12]


def _load(path, name):
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = [name]
    ob = dst.objects[0]
    f.link(ob)
    for slot in ob.material_slots:
        wanted = re.sub(r"\.\d{3}$", "", slot.material.name)
        known = bpy.data.materials.get(wanted)
        if known and known is not slot.material:
            slot.material = known
        else:
            slot.material.name = wanted
    ob.name = ob.data.name = name
    return ob


def _cached(name, builder, key):
    def make():
        path = os.path.join(CACHE, f"{name}-{key}.blend")
        if os.path.exists(path):
            return _load(path, name)
        ob = builder()
        os.makedirs(CACHE, exist_ok=True)
        for old in os.listdir(CACHE):
            if re.fullmatch(re.escape(name) + r"-[0-9a-f]{12}\.blend", old):
                os.remove(os.path.join(CACHE, old))
        bpy.data.libraries.write(path, {ob})
        return ob
    return make


def props():
    out = {}
    for name in MODULES:
        if not os.path.exists(os.path.join(HERE, name + ".py")):
            continue
        module = importlib.import_module(name)
        key = _key(module)
        for prop, builder in module.PROPS.items():
            out[prop] = _cached(prop, builder, key)
    return out


if __name__ == "__main__":
    f.reset()
    f.run(props(), "yard")
