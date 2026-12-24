# Worn combat glove: knit back, suede overlay over the knuckles and fingers,
# leather palm with stitched patches, wrist strap, thumb and index cut open.
#
# The shell is an iso-surface around the hand. `Relief` then gives the height
# of every sewn or folded detail above that shell, plus material masks. All
# pattern pieces are drawn on the hand laid flat, as a glover would, by
# undoing the bind pose of each point.
import math
import numpy as np
from .anatomy import BIND, FINGERS, KNUCKLE, REST, Digit, Hand, around as turn_of
from .fields import F, bell, cone, fbm, mix, noise, segment, smax, smin, step, unit

# The glove stops here: station along the digit, millimetres.
CUT = {"index": 39.5 + 14.5, "thumb": None}
CUFF = -31.0  # x of the wrist opening
STRAP = (-24.0, -4.5)
STITCH = 2.5  # stitch pitch

FLAT = {
    name: tuple(-math.radians(a) for a in REST[name][0]) for name in FINGERS
}


def edge(d, width=0.9):
    """Cut edge of a leather piece: rises steeply, then rounds over."""
    t = np.clip(d / width, 0, 1)
    return np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))


class Glove:
    def __init__(self):
        self.bare = Hand(BIND, 0.0)
        self.shell = Hand(BIND, 1.5)
        self.flat = {n: Digit(n, FLAT) for n in FINGERS}
        self.cut = {}
        th = self.shell.fingers["thumb"]
        self.stop = {"index": CUT["index"], "thumb": th.starts[2] - 6.5}
        for name, s in self.stop.items():
            d = self.shell.fingers[name]
            k = 1
            at = d.joints[k] + d.dirs[k] * (s - d.starts[k])
            self.cut[name] = (at, d.dirs[k])

    # ------------------------------------------------------------- shell
    def opening(self, p, name):
        """Signed distance past the plane where a digit leaves the glove."""
        at, along = self.cut[name]
        return (p - at) @ along

    def distance(self, p):
        shell = self.shell
        palm = smin(shell.palm(p) - 0.4, shell.wrist(p) - 1.2, 9.0)
        fingers = None
        for name in FINGERS:
            f = shell.fingers[name]
            if name == "index":
                d = f.locate(p, 2)[0]
                past = self.opening(p, name)
                d = smax(d - 0.6 * bell(past + 2.4, 1.8), past, 1.0)
                bare = self.bare.fingers[name].locate(p, 2)[0]
                d = smax(d, -np.maximum(bare - 0.25, -past - 4.0), 0.35)
            else:
                d = f.locate(p)[0]
            fingers = d if fingers is None else np.minimum(fingers, d)
        body = smin(palm, fingers, 6.5)
        f = shell.fingers["thumb"]
        d = f.locate(p, 2)[0]
        past = self.opening(p, "thumb")
        d = smax(d - 0.7 * bell(past + 2.4, 1.8), past, 1.0)
        bare = self.bare.fingers["thumb"].locate(p, 2)[0]
        d = smax(d, -np.maximum(bare - 0.3, -past - 4.0), 0.35)
        body = smin(body, d, 9.0)
        # Wrist opening, a little wider than the arm it lets out.
        body = smax(body, CUFF - p[:, 0], 1.4)
        arm = self.bare.wrist(p)
        return smax(body, -np.maximum(arm - 0.7, p[:, 0] - (CUFF + 9.0)), 0.6)

    # ------------------------------------------------------- coordinates
    def unfold(self, p):
        """Digit, station, around-angle and position on the flat hand."""
        hand = self.shell
        n = len(p)
        found = []
        for name in FINGERS + ("thumb",):
            f = hand.fingers[name]
            count = 2 if name in self.cut else 3
            near = None
            for k in range(count):
                a = f.joints[k]
                b = f.joints[k + 1] - (f.dirs[k] * f.tip if k == 2 else 0)
                rho, t = segment(p, a, b)
                v = p - a - t[:, None] * (b - a)
                u, w = v @ f.backs[k], v @ f.lats[k]
                angle = np.arctan2(w, u)
                s = f.starts[k] + t * float(np.linalg.norm(b - a))
                d = rho - f.radius(s, *turn_of(u, w, rho))
                if near is None:
                    near = [d, np.full(n, k, np.int8), s, angle]
                else:
                    m = d < near[0]
                    near = [np.where(m, d, near[0]), np.where(m, k, near[1]).astype(np.int8),
                            np.where(m, s, near[2]), np.where(m, angle, near[3])]
            w = self.weights(p, f, near[1], count, name)
            q = p
            if name != "thumb":
                g = self.flat[name]
                q = p * (1 - w[:, :1])
                bone = (w[:, 0] * (1 - w[:, 1]), w[:, 1] * (1 - w[:, 2]), w[:, 2])
                for k in range(3):
                    back = g.joints[k] + ((p - f.joints[k]) @ f.turns[k]) @ g.turns[k].T
                    q = q + back * bone[k][:, None]
            found.append((near[0], near[2], near[3], q, w))
        dist = np.stack([x[0] for x in found])
        digit = dist.argmin(0)
        take = np.arange(n)
        pick = lambda i: np.stack([x[i] for x in found])[digit, take]
        station, around = pick(1), pick(2)
        # Between two fingers the pattern is shared: fade from one to the other.
        # The thumb is a piece of its own and takes no part in it.
        near = dist[:4]
        first = near.argmin(0)
        soft = np.exp((near.min(0) - near) / 0.8) * step(24, 10, np.stack([x[1] for x in found[:4]])[first, take])
        soft[first, take] = 1.0
        soft /= soft.sum(0)
        flat = sum(x[3] * s[:, None] for x, s in zip(found, soft))
        share = sum(x[4] * s[:, None] for x, s in zip(found, soft))
        # The ball of the thumb belongs to the palm; the thumb starts past it.
        lead = near.min(0) - dist[4]
        thumb = step(-3, 3, lead) * step(12, 34, found[4][1])
        return dict(digit=digit.astype(np.int8), station=station, around=around, flat=flat, share=share,
                    tness=thumb, finger=first, apart=step(0, 5, np.abs(lead)), t_station=found[4][1], t_around=found[4][2])

    def weights(self, p, f, nearest, count, name):
        """How far past each joint a point is, 0 to 1 (three columns)."""
        width = (10.0, 6.5, 5.5)
        out = np.zeros((len(p), 3), F)
        before = np.array([1, 0, 0], F) if name != "thumb" else f.dirs[0]
        for k in range(count):
            plane = unit(before + f.dirs[k])
            b = (p - f.joints[k]) @ plane
            w = step(-width[k], width[k], b)
            out[:, k] = np.where(nearest > k, 1, np.where(nearest < k - 1, 0, w))
            before = f.dirs[k]
        return out

    # ---------------------------------------------------- pattern pieces
    def pieces(self, p):
        """Raw signed fields of every pattern piece (positive inside)."""
        frame = self.unfold(p)
        digit, station, around, tness = (frame[k] for k in ("digit", "station", "around", "tness"))
        t_station, t_around = frame["t_station"], frame["t_around"]
        x, y, z = frame["flat"].T
        thumb = tness > 0.5
        far_thumb = (digit == 4) & (station > 36)
        out = {}
        # Overlay on the back: one strip per finger, joined over the knuckles.
        strips = None
        reach = {"index": 39.5 + 5.0, "middle": 44 + 21.0, "ring": 40.5 + 19.5, "pinky": 32 + 12.5}
        half = {"index": 8.4, "middle": 8.6, "ring": 8.0, "pinky": 7.0}
        band = None
        chain = [((60.0, 27.5), 8.0), ((78.0, 23.0), 11.5), ((81.0, 0.5), 11.0), ((75.0, -22.0), 11.0), ((62.0, -35.0), 10.0)]
        flat2 = np.stack([x, y, 0 * x], 1)
        for (a, ra), (b, rb) in zip(chain, chain[1:]):
            d = cone(flat2, (*a, 0), (*b, 0), ra, rb)
            band = d if band is None else smin(band, d, 7.0)
        for name in FINGERS:
            f = self.flat[name]
            a = f.joints[0] - f.dirs[0] * 10
            b = f.joints[0] + f.dirs[0] * (reach[name] - half[name])
            d = segment(flat2, (a[0], a[1], 0), (b[0], b[1], 0))[0] - half[name]
            strips = d if strips is None else np.minimum(strips, d)
        overlay = smin(band, strips, 7.0)
        out["overlay"] = np.where(far_thumb, -20, np.minimum(-overlay, 14.0))
        # Hide patch over the crotch between thumb and index, front and back.
        crotch = np.minimum(segment(p, (50, 38, 22), (64, 33, 15))[0], segment(p, (64, 33, 15), (80, 28, 9))[0])
        out["crotch"] = 13.5 - crotch - 2.0 * step(-2, 8, z - 18)
        # Seam between knit back and leather palm: the side line of the hand.
        side = np.interp(x, (-40, 20, 60, 86, 200), (4.0, 5.5, 7.5, 3.5, 0.5)).astype(F)
        axis = np.zeros_like(x)
        for i, name in enumerate(FINGERS):
            f = self.flat[name]
            line = f.joints[0][2] + np.clip(x - f.joints[0][0], 0, 200) * f.dirs[0][2] / max(f.dirs[0][0], 1e-3)
            axis = np.where(frame["finger"] == i, line * step(70, 96, x), axis)
        ground = z - side - axis
        # On the thumb the same seam runs along its two flanks.
        r = self.shell.fingers["thumb"].radius(t_station, np.cos(t_around), np.sin(t_around))
        flank = (np.abs(t_around) - math.radians(98)) * r
        out["seam"] = mix(ground, flank, tness)
        out["heelside"] = p[:, 0] + 1.5
        # Leather caps folded over the tips of the closed fingers.
        cap = np.full(len(p), -20, F)
        for i, name in enumerate(FINGERS):
            if name in self.cut:
                continue
            f = self.shell.fingers[name]
            bow = 2.6 * np.square(np.sin(around))
            cap = np.where(digit == i, station - (f.starts[2] + 5.0) - bow, cap)
        out["cap"] = cap
        # Thumb: a strip of suede down its back.
        lat = t_around * r
        t_reach = self.stop["thumb"] - 11.0
        along = np.clip(t_station, 36.0, t_reach)
        out["thumb_strip"] = np.where(thumb, 7.6 - np.sqrt((t_station - along) ** 2 + lat ** 2), -20)
        # Palm patches: heel to web, and a saddle around the base of the index.
        palm = np.where(z > side + 1.0, 1.0, 0.0)
        saddle = segment(flat2, (69, 20, 0), (66, -13, 0))[0] - 11.5
        heel = smin(segment(flat2, (19, -14, 0), (45, -30, 0))[0] - 11.5,
                    segment(flat2, (18, -10, 0), (20, 10, 0))[0] - 9.0, 9.0)
        out["saddle"] = np.where((palm > 0) & ~far_thumb, -saddle, -20)
        out["heel"] = np.where((palm > 0) & ~far_thumb, -heel, -20)
        # Wrist: strap over the back, ending in a tab on the thumb side.
        angle = np.arctan2(p[:, 1], -(p[:, 2] - 4.4))  # 0 on the back, + to the thumb
        girth = 25.5
        arc = angle * girth
        middle, half_w = (STRAP[0] + STRAP[1]) / 2, (STRAP[1] - STRAP[0]) / 2
        ax = np.abs(p[:, 0] - middle)
        end = 41.0
        corner = np.maximum(arc - (end - half_w), 0)
        out["strap"] = np.where(arc > -62, half_w - np.sqrt(ax ** 2 + corner ** 2), -20)
        out["cuff"] = np.where(np.ones(len(p), bool), CUFF + 6.2 - p[:, 0], 0)
        # Hems of the two open digits.
        hem = np.full(len(p), -20, F)
        for name in self.cut:
            i = 4 if name == "thumb" else FINGERS.index(name)
            hem = np.where((digit == i) & (station > 20), self.opening(p, name) + 5.6, hem)
        out["hem"] = hem
        frame.update(arc=arc, thumb=thumb)
        return out, frame

    def measure(self, p, n, eps=0.25):
        """Pattern fields as true distances along the surface."""
        ref = np.where(np.abs(n[:, :1]) < 0.8, np.array([[1, 0, 0]], F), np.array([[0, 1, 0]], F))
        t1 = unit(np.cross(n, ref))
        t2 = np.cross(n, t1)
        one = self.pieces(p + t1 * eps)[0]
        two = self.pieces(p + t2 * eps)[0]
        here, frame = self.pieces(p)
        out = {}
        for key, f in here.items():
            slope = np.sqrt(np.square((one[key] - f) / eps) + np.square((two[key] - f) / eps))
            out[key] = f / np.clip(slope, 0.45, 2.2)
        return out, frame

    # ------------------------------------------------------------ relief
    def relief(self, p, n):
        """Height above the shell, material masks and stitch rows."""
        d, c = self.measure(p, n)
        s, th = c["station"], c["around"]
        x, y, z = c["flat"].T
        digit, thumb, tness = c["digit"], c["thumb"], c["tness"]
        cos = np.cos(th)
        back = np.clip(cos, 0, 1)
        # Material frame of the fingers: along, and wrapped around.
        tube = np.stack([s + digit * 97.0, 10.0 * cos, 10.0 * np.sin(th)], 1)
        on_finger = np.where(digit == 4, step(30, 40, s), step(5, 14, s)) * c["apart"]
        wob = 0.35 * noise(p, 7.0, 3)
        wrist = step(3, -4, p[:, 0])
        sewn = 1 - wrist
        dorsal = step(0.6, -1.6, d["seam"])

        # Cut pieces, as distances inside their edge.
        hem = d["hem"]
        crotch = np.minimum(d["crotch"], -hem - 0.6)
        overlay = np.minimum(d["overlay"], -d["seam"] - 1.2)
        overlay = np.maximum(overlay, np.where(thumb, np.minimum(d["thumb_strip"], -d["seam"] - 1.0), -20))
        overlay = np.minimum(np.minimum(overlay, -hem - 0.6), -crotch - 0.4)
        patch = np.maximum(np.minimum(d["saddle"], d["seam"] - 2.2), np.minimum(d["heel"], d["seam"] - 2.0))
        patch = np.minimum(patch, -crotch - 0.8)
        cap = np.where(d["seam"] < 0.5, d["cap"], -20)
        palm_side = np.minimum(np.maximum(d["seam"], d["cap"]), d["heelside"])

        h = 0.32 * fbm(p, 24, 2, seed=1) + 0.18 * fbm(p, 9, 2, seed=2)

        # --- creases of bent joints: deep folds on the belly, fans on the flanks
        for i, name in enumerate(FINGERS + ("thumb",)):
            starts = self.shell.fingers[name].starts
            here = np.where(digit == i, 1.0, 0.0)
            for at, power in ((starts[1], 1.0), (starts[2], 0.85)):
                ds = s - at + wob * 2 + 0.7 * np.sin(th * 2 + i)
                belly = here * power * step(1.75, 0.55, np.pi - np.abs(th))
                vary = 0.85 + 0.5 * noise(p, 5.0, 11 + i)
                folds = -1.6 * bell(ds, 0.5) - 1.0 * bell(ds - 2.9, 0.45) - 1.05 * bell(ds + 3.2, 0.45)
                puffs = 0.75 * bell(ds - 1.5, 0.8) + 0.75 * bell(ds + 1.6, 0.8) + 0.8 * bell(ds - 5.0, 1.9) + 0.8 * bell(ds + 5.3, 2.0)
                h = h + belly * (folds * vary + puffs)
                flank = here * power * bell(np.abs(th) - 1.72, 0.45) * bell(ds, 5.5)
                h = h + flank * 0.75 * ridges(ds * (1 + 0.4 * np.abs(np.abs(th) - 1.72)), 2.8, p, 21 + i)
                slackness = here * back * bell(np.abs(ds) - 8.5, 3.2)
                h = h + slackness * 0.34 * ridges(ds, 3.7, p, 31 + i)
        # Loose rings of material between the joints.
        h = h + on_finger * 0.34 * crumple(tube, (1, 0, 0), 5.2, 13.0, 37)
        h = h + on_finger * 0.16 * crumple(tube, (0.9, 0.3, 0.3), 2.6, 7.0, 39)

        # --- palm: it folds under the fingers and around the thumb
        open_palm = (1 - tness) * step(1.5, 6.0, d["seam"]) * step(2, 14, x) * (1 - 0.75 * step(-1, 1, patch))
        crease = x - np.interp(y, (-45, -22, 0, 24), (74, 84, 89, 88)).astype(F) + wob * 3
        under = open_palm * step(13, 8, crease)
        for at, deep, wide in ((0.5, 1.7, 0.7), (-5.8, 1.2, 0.65), (-11.8, 0.8, 0.75), (6.4, 0.9, 0.55)):
            h = h - under * deep * bell(crease - at, wide) * (0.8 + 0.6 * noise(p, 9, 41))
        h = h + under * (0.9 * bell(crease + 2.6, 1.6) + 0.7 * bell(crease + 8.8, 1.8))
        life = np.sqrt((x - 26) ** 2 + (y - 40) ** 2) - 45 + wob * 4
        h = h - open_palm * step(94, 78, x) * (1.2 * bell(life, 0.7) + 0.6 * bell(life - 4.4, 0.6) - 0.6 * bell(life - 2.2, 1.0))
        h = h + open_palm * step(94, 78, x) * 0.62 * crumple(p, (0.75, 0.62, 0.0), 6.4, 21.0, 51)

        # --- web of the thumb: the hide is pulled in rays toward both digits
        v = p - np.array([60.0, 34.0, 17.0], F)
        ray = np.arctan2(v[:, 2] - 0.4 * v[:, 1], v[:, 0])
        far = np.linalg.norm(v, axis=1)
        h = h + bell(far, 15.0) * step(3, 12, far) * 0.8 * ridges(ray * 8 * 5.6 / math.pi, 5.6, p, 61)

        # --- knit back: slack above the strap, tight over the knuckles
        slack = dorsal * (1 - 0.45 * tness) * step(-4, 5, p[:, 0]) * step(70, 24, p[:, 0])
        h = h + slack * 0.95 * crumple(p, (1.0, 0.22, 0.0), 7.8, 27.0, 71)
        h = h + slack * 0.35 * crumple(p, (0.8, -0.5, 0.0), 3.8, 13.0, 73)

        # --- overlay: thick suede, padded over the knuckles, ribbed at the joint
        h = h - 0.3 * dorsal * bell(overlay + 0.7, 0.7) + 1.1 * edge(overlay)
        inner = step(1.5, 5.0, overlay)
        for i, name in enumerate(FINGERS):
            k = KNUCKLE[name]
            size = (13.5, 9.6) if name != "pinky" else (11.5, 8.0)
            e = ((x - k[0] + 2.5) / size[0]) ** 2 + ((y - k[1]) / size[1]) ** 2
            h = h + inner * dorsal * 1.5 * np.clip(1 - e, 0, 1) ** 0.75
            ds = s - self.shell.fingers[name].starts[1]
            rib = step(8.6, 7.0, np.abs(ds)) * np.where(digit == i, 1, 0) * inner * step(0.3, 0.7, back)
            h = h + rib * (0.75 * np.abs(np.cos(ds * math.pi / 3.4)) ** 0.6 - 0.35)
        h = h + inner * dorsal * (0.42 * crumple(p, (0.85, 0.4, 0.2), 5.6, 14.0, 81) + 0.2 * crumple(p, (0.2, 0.9, 0.2), 3.4, 8.0, 83))

        # --- seam between back and palm: pinched, puckered
        pucker = 0.8 + 0.45 * noise(p, 2.4, 91)
        flat_seam = sewn * step(0.2, -0.8, hem) * step(0.6, -0.6, crotch)
        h = h - 1.1 * bell(d["seam"], 0.45) * flat_seam * pucker
        h = h + 0.55 * bell(np.abs(d["seam"]) - 1.5, 0.8) * flat_seam * pucker

        # --- caps, palm patches, crotch patch: one more layer of hide
        h = h + 0.75 * edge(cap) - 0.3 * bell(cap + 0.6, 0.6)
        h = h + 0.95 * edge(patch) - 0.25 * bell(patch + 0.7, 0.7)
        h = h + 1.0 * edge(crotch) - 0.3 * bell(crotch + 0.7, 0.7)
        hide_end = np.where(d["seam"] > 0, d["heelside"], -20)
        h = h + 0.7 * edge(hide_end) - 0.3 * bell(hide_end + 0.6, 0.6)

        # --- wrist: gathers, strap with its tab, bound edge
        arc = c["arc"]
        h = h + wrist * step(24, 60, np.abs(arc)) * (0.6 * ridges(arc, 3.1, p, 95) - 0.2)
        h = h + wrist * 0.4 * crumple(p, (1, 0, 0), 5.0, 24.0, 97)
        strap = d["strap"]
        h = mix(h, 0.35 * h, step(0, 3, strap))
        h = h + 2.0 * edge(strap, 1.1) - 0.4 * bell(strap + 0.8, 0.9)
        h = h + step(3, 6, strap) * 0.3 * crumple(p, (0.2, 1, 0), 7.0, 14.0, 98)
        tab = np.minimum(strap - 2.8, arc - 17.0)
        h = h + 0.8 * edge(tab, 0.7)
        grip = step(0.8, 2.0, tab) * step(39, 36, arc) * step(23, 25, arc)
        h = h - grip * 0.5 * step(0.1, 0.6, np.cos(arc * 2 * math.pi / 3.2))
        cuff = d["cuff"]
        h = h + 0.85 * edge(cuff, 0.8) - 0.3 * bell(cuff + 0.5, 0.5)
        h = h + step(0.5, 1.5, cuff) * 0.3 * ridges(arc, 4.4, p, 99)

        # --- hems of the open digits, a little frayed
        h = h + 0.7 * edge(hem, 0.8) - 0.3 * bell(hem + 0.5, 0.5)
        h = h + step(0.5, 1.5, hem) * 0.3 * crumple(p, (0.4, 0.3, 0.8), 3.0, 6.0, 101)

        free = step(0.3, -0.8, strap)
        hand = sewn * free
        rows = [
            (overlay, 1.9, hand),
            (patch, 1.7, hand),
            (patch, 3.7, hand),
            (crotch, 1.8, hand),
            (cap, 1.7, hand),
            (hide_end, 1.8, free),
            (d["seam"], 2.4, hand * step(0.5, -1.0, hem) * step(0.0, -1.0, crotch) * step(1.0, 0.0, d["cap"])),
            (strap, 1.8, np.ones_like(free)),
            (cuff, 1.7, free),
            (cuff, 4.6, free),
            (hem, 1.6, np.ones_like(free)),
        ]
        for field, at, live in rows:
            h = h - 0.30 * bell(field - at, 0.55) * live
        hide = np.maximum.reduce([step(-0.1, 0.1, palm_side), step(-0.1, 0.1, overlay),
                                  step(-0.1, 0.1, cap), step(-0.1, 0.1, crotch)])
        hide = hide * step(0.1, -0.1, cuff) * step(0.1, -0.1, strap)
        masks = {
            "hide": hide,
            "strap": step(-0.1, 0.1, strap) * step(0.1, -0.1, tab),
            "tab": step(-0.1, 0.1, tab),
            "tape": step(-0.1, 0.1, cuff) * step(0.1, -0.1, strap),
            "suede": np.maximum(step(-0.1, 0.1, overlay), step(-0.1, 0.1, crotch)),
        }
        return h, masks, rows


def ridges(t, period, p, seed):
    """Irregular rounded puffs separated by sharp valleys, along t (mm)."""
    t = t + 0.35 * period * noise(p, period * 1.7, seed) + 0.2 * period * noise(p, period * 0.8, seed + 1)
    wave = np.abs(np.sin(t * math.pi / period)) ** 0.65
    return (wave - 0.62) * (0.8 + 0.5 * noise(p, period * 2.6, seed + 2))


def crumple(p, across, short, long, seed):
    """Random folds: ridged noise stretched along the direction of the folds."""
    a = unit(np.asarray(across, F))
    t = p @ a
    q = a * (t / short)[:, None] + (p - t[:, None] * a) / long
    q = q + 0.35 * np.stack([noise(p, long * 0.8, seed + k) for k in (2, 3, 4)], 1)
    n = noise(q, 1.0, seed) + 0.35 * noise(q * 2.1, 1.0, seed + 1)
    return np.abs(n) ** 0.8 * 1.6 - 0.62
