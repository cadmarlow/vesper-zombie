# Hospital kit: Pavillon 13. Every module holds the builders of one family of
# props in PROPS. Build with `node scripts/decor/build.mjs ward`.
import importlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..")]
import forge as f

FAMILIES = ("beds", "care", "surgery", "imaging", "morgue", "bodies", "cells", "furnace", "doors", "security", "technical", "plant", "clutter",
            "lamps")

f.reset()
props = {}
for family in FAMILIES:
    props.update(importlib.import_module(family).PROPS)
f.run(props, "ward")
