"""What only a goalie wears."""
import numpy as np
import kit
from gear import STICK, I, on_face, rot, wires
from sdf import A, both, box, cone, cut, ell, frame, grow, mesh, noise, plane, torus_arc, tube, union, v


def leg_pad(side):
    """In the shin's frame turned upright: the knee at the origin, y up, z forward. `side` 1 is the left leg."""
    def bend(p):
        q = p.copy()
        y = p[:, 1]
        # It curves back at the top and breaks forward over the skate.
        q[:, 2] -= -0.030 * np.maximum(0, y) ** 2 + 0.85 * np.maximum(0, -3.7 - y)
        return q
    slab = box((0, -0.75, 1.55), (1.78, 5.95, 0.52), 0.34)
    wing = box((side * 1.55, -0.8, 0.95), (0.28, 5.2, 0.85), 0.24)
    knee = box((-side * 1.3, 0.0, 0.65), (0.42, 1.5, 0.85), 0.3)
    f = union(slab, wing, knee, k=0.25)
    # Rolls: one down the outside, breaks at the knee, above it and at the shin.
    f = union(f, box((side * 1.40, -0.6, 2.02), (0.36, 5.7, 0.30), 0.27), k=0.05)
    f = cut(f, box((side * 1.02, -0.6, 2.14), (0.05, 6.2, 0.24), 0.03), k=0.10)
    # Three fat knee rolls, then the shin and the boot break.
    for y in (2.45, 1.40, 0.35, -0.75):
        f = cut(f, box((-side * 0.4, y, 2.14), (1.42, 0.05, 0.24), 0.03), k=0.15)
    f = cut(f, box((-side * 0.4, -4.5, 2.14), (1.42, 0.05, 0.2), 0.03), k=0.13)
    g = lambda p: f(bend(p))
    V, F = mesh(g, (-2.6, -7.4, -0.8), (2.6, 6.2, 3.8), 0.11)
    V, F = kit.tidy(V, F, 1, 3400)
    # Straps round the back of the calf.
    straps = [[(-1.5, y, 1.1), (-1.25, y, -0.55), (0, y - 0.05, -1.25), (1.25, y, -0.55), (1.5, y, 1.1)] for y in (0.9, -1.5, -3.6)]
    return [('pad', V, F, 'pad'), ('straps', *wires(straps, 0.13, 5), 'black')]


def trapper():
    """In the hand's frame: the pocket opens to -x."""
    f = ell((0.0, 0.05, 1.25), (0.95, 1.95, 1.95))
    f = cut(f, ell((-0.85, 0.15, 1.35), (0.98, 1.50, 1.52)), k=0.12)
    # Thumb and finger sides stand up with lacing between them.
    f = cut(f, cone((-0.6, 0.35, 2.4), (0.9, 0.45, 3.9), 0.18, 0.5), k=0.2)
    f = union(f, torus_arc((-0.42, 0.05, 1.25), rot('z', np.pi / 2), 1.72, 0.24, -np.pi, np.pi), k=0.15)
    cuff = box((0.18, -0.05, -0.95), (0.40, 1.30, 1.25), 0.24)
    f = union(f, cuff, k=0.25)
    f = cut(f, box((0.62, -0.05, -0.05), (0.12, 1.5, 0.05), 0.03), k=0.12)
    V, F = mesh(f, (-1.6, -2.3, -2.5), (1.4, 2.4, 3.5), 0.085)
    return [('trapper', *kit.tidy(V, F, 2, 3000), 'pad2')]


def blocker():
    """In the hand's frame: the board is on the back of the hand, +x."""
    def curve(p):
        q = p.copy()
        q[:, 0] += 0.045 * np.maximum(0, p[:, 2] + 0.2) ** 2 + 0.03 * np.maximum(0, -1.6 - p[:, 2]) ** 2
        return q
    f = box((1.18, 0, -0.85), (0.30, 1.40, 2.65), 0.2)
    f = cut(f, box((1.52, 0, -2.0), (0.10, 1.6, 0.035), 0.02), k=0.1)
    f = cut(f, box((1.52, 0, 0.6), (0.10, 1.6, 0.035), 0.02), k=0.1)
    g = lambda p: f(curve(p))
    V, F = mesh(g, (0.3, -1.8, -4), (1.9, 1.8, 2.3), 0.085)
    return [('blocker', *kit.tidy(V, F, 2, 1400), 'pad2')]


def mask():
    shell = union(ell((0, -0.10, -0.08), (1.44, 1.62, 1.88)), ell((0, -1.15, 0.72), (0.92, 1.05, 1.05)), k=0.45)
    f = cut(shell, union(ell((0, -0.05, -0.14), (1.29, 1.46, 1.70)), ell((0, -1.10, 0.55), (0.78, 0.95, 0.98)), k=0.4))
    hole = both(ell((0, -0.38, 1.75), (1.02, 0.98, 1.2)), plane((0, 0, 0.55), (0, 0, -1)))
    f = cut(f, hole, k=0.08)
    f = cut(f, both(plane((0, -1.15, 0), (0, 1, 0)), plane((0, 0, -0.1), (0, 0, 1))), k=0.05)
    # Ridges sweeping back from the brow, and vents behind them.
    for s in (1, -1):
        f = union(f, both(torus_arc((0, 0.42, -0.08), I, 1.62, 0.12, s * 0.35 - 0.4, s * 0.35 + 0.4), plane((s * 0.2, 0, 0), (-s, 0, 0))), k=0.2)
        for y in (0.75, 1.05):
            f = cut(f, cone((s * 0.75, y, 1.15 - (y - 0.75) * 0.8), (s * 1.02, y - 0.03, 0.55), 0.09, 0.09), k=0.03)
    V, F = mesh(f, (-1.8, -2.4, -2.2), (1.8, 1.9, 2.2), 0.055)
    out = [('mask', *kit.tidy(V, F, 3, 3000), 'mask')]
    bars = []
    r, c = (1.40, 1.70, 2.02), (0, -0.42, 0.02)
    for lat in np.linspace(-0.62, 0.52, 6):
        w = 0.80 * np.cos(lat * 1.05)
        bars.append([on_face(x, lat, r, c) for x in np.linspace(-w, w, 11)])
    for lon in np.linspace(-0.62, 0.62, 5):
        h = 0.62 * np.cos(lon * 0.9)
        bars.append([on_face(lon, y, r, c) for y in np.linspace(-h - 0.04, h, 9)])
    return out + [('cage', *wires(bars, 0.045, 5), 'steel')]


def stick():
    """Shaft, then the wide paddle, down to the heel."""
    out = []
    f = box((0, 4.6, 0), (0.15, 4.6, 0.21), 0.06)
    V, F = mesh(union(f, ell((0, 0.2, 0), (0.3, 0.25, 0.32))), (-0.5, -0.4, -0.5), (0.5, 9, 0.5), 0.07)
    y = V[F].mean(1)[:, 1]
    a = kit.keep(V, F, y < 2.6)
    b = kit.keep(V, F, y >= 2.6)
    out.append(('grip', *kit.tidy(a[0], a[1], 0, 220), 'tape'))
    out.append(('shaft', *kit.tidy(b[0], b[1], 0, 200), 'paint'))
    p = union(box((0, 12.7, 0), (0.17, 3.95, 0.60), 0.08), cone((0, 8.4, 0), (0, 9.4, 0), 0.17, 0.2), k=0.4)
    V, F = mesh(p, (-0.4, 8, -0.8), (0.4, 16.8, 0.8), 0.08)
    out.append(('paddle', *kit.tidy(V, F, 1, 500), 'paint'))
    return out


def mirror(pieces):
    return [(n, V * v(-1, 1, 1), F[:, ::-1], m) for n, V, F, m in pieces]


if __name__ == '__main__':
    import gear
    import head as H
    gear.COLOURS.update(pad=(.8, .82, .85), pad2=(.8, .82, .85), mask=(.03, .1, .4), paint=(.85, .85, .85))
    gear.FINISH.update(pad=(.42, 0), pad2=(.42, 0), mask=(.18, 0), paint=(.3, 0))
    kit.reset()
    hv, hf, he, _ = H.head('/tmp/mh', [('caucasian-male-young.target', 1.0)])
    a, b, _ = kit.keep(hv, hf, np.ones(len(hf), bool))
    things = gear.show(mask(), (-6, 14, 0)) + [(a + v(-6, 14, 0), b, gear.COLOURS['skin'], .5, 0)]
    things += gear.show(leg_pad(1), (6.5, 7.6, 0)) + gear.show(leg_pad(-1), (2.3, 7.6, 0))
    T = rot('y', -np.pi / 2)
    things += [(V @ T + v(-1.6, 13.4, 0), F, c, r, m) for V, F, c, r, m in gear.show(trapper())]
    things += [(V @ rot('y', np.pi / 2) + v(-6, 6, 0), F, c, r, m) for V, F, c, r, m in gear.show(blocker() + gear.glove(-1))]
    kit.preview('/tmp/sculpt/goalie.png', things, size=(1200, 900), eye=(4, 13, 34), at=(0, 8.6, 0), fov=29, samples=20)
