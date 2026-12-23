# Machines of the wave map: tonic dispensers, supplies, generator, Reliquary,
# beacon. Drawn with the helpers of the hospital and abbey kits, so that they
# belong to the same world. Build: `node scripts/decor/build.mjs machines`.
# Finished props are kept as .blend files under .cache/decor-build/machines,
# named after the sources they were made from: a full build redoes what changed.
import hashlib, importlib, os, re, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in ("../abbey", "../annex", "../ward", "..", "."):
    sys.path.insert(0, os.path.normpath(os.path.join(HERE, folder)))
import forge as f
import parts as P

CACHE = os.path.normpath(os.path.join(HERE, "../../../.cache/decor-build/machines"))
FAMILIES = ("shop", "blood", "nerves", "fist", "watcher", "drops", "power", "locker", "altar", "chest", "radio")


def _key(module):
    paths = [os.path.join(HERE, n + ".py") for n in ("../forge", module.__name__, *getattr(module, "NEEDS", ()))]
    return hashlib.sha1("".join(open(p, encoding="utf8").read() for p in paths).encode()).hexdigest()[:12]


def _load(path, name):
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = [name]
    ob = dst.objects[0]
    f.link(ob)
    for slot in ob.material_slots:
        old = slot.material
        wanted = re.sub(r"\.\d{3}$", "", old.name)
        old.name = "stored"
        slot.material = P.M(wanted)
        if not old.users:
            bpy.data.materials.remove(old)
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
    for family in FAMILIES:
        if os.path.exists(os.path.join(HERE, family + ".py")):
            module = importlib.import_module(family)
            for name, builder in module.PROPS.items():
                out[name] = _cached(name, builder, _key(module))
    return out


if __name__ == "__main__":
    f.reset()
    f.run(props(), "machines")
