# Entry point of the relief kit: what the dead let go of, and the first-aid
# posts of both maps. Build: `node scripts/decor/build.mjs relief`.
# It is drawn with the helpers of the hospital, abbey and machine kits. Finished
# props are kept as .blend files under .cache/decor-build/relief, named after
# the sources they were made from: a full build redoes what changed.
import hashlib, importlib, os, re, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in ("../abbey", "../annex", "../ward", "../machines", "..", "."):
    sys.path.insert(0, os.path.normpath(os.path.join(HERE, folder)))
import forge as f
import parts as P

CACHE = os.path.normpath(os.path.join(HERE, "../../../.cache/decor-build/relief"))
FAMILIES = ("bounty", "infirmary")


def _key(module):
    paths = [os.path.join(HERE, n + ".py") for n in ("../forge", module.__name__, *getattr(module, "NEEDS", ()))]
    return hashlib.sha1("".join(open(p, encoding="utf8").read().split("--- preview")[0] for p in paths).encode()).hexdigest()[:12]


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
    f.run(props(), "relief")
