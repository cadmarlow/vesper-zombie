# Further pictures of the hand gear, painted in the atlas of its model by
# `surface(s)`: layers the game lays over the finishes, such as fresh blood.
import os
import sys
import numpy as np
from arms.fields import F
from relief import blur
from texels import spill


def _save(s, name, image):
    argv = sys.argv[sys.argv.index("--") + 1:]
    shade = np.random.default_rng(7).random(image.shape[:2] + (1,), F) - 0.5
    pixels = np.clip(image * 255 + 0.5 + shade * 0.8, 0, 255).astype(np.uint8)
    pixels.tofile(os.path.join(argv[1], f"{argv[0]}-{name}.raw"))


def _sheet(s, values):
    known = np.zeros((s.size, s.size), bool)
    known[s.rows, s.columns] = True
    image = np.zeros((s.size, s.size, values.shape[1]), F)
    image[s.rows, s.columns] = values
    return spill(image, known), known


def layer(s, name, values):
    """One value per channel and texel, in [0, 1]."""
    _save(s, name, _sheet(s, values.astype(F))[0])


def swelling(s, name, height, soft=0.15):
    """Normal map of a height in mm: drops and runs of a liquid."""
    image, known = _sheet(s, np.stack([height, s.grain], 1).astype(F))
    grain = float(np.median(s.grain))
    level = blur(image[..., 0], soft / grain)
    down, right = np.gradient(level)
    size = np.maximum(image[..., 1], grain * 0.5)
    n = np.stack([-right / size, down / size, np.ones_like(level)], -1)
    n[~known & (image[..., 1] == 0)] = (0, 0, 1)
    _save(s, name, n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5)
