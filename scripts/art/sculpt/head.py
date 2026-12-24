"""A man's head from the MakeHuman base mesh (CC0), painted by where things are on a face."""
import numpy as np

UNIT = 1 / 0.762  # MakeHuman works in tenths of a metre


def load(folder, targets=(('caucasian-male-young.target', 1.0),)):
    verts, faces, group = [], [], ''
    eyes = []
    for line in open(f'{folder}/base.obj'):
        if line.startswith('v '):
            verts.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f '):
            idx = [int(t.split('/')[0]) - 1 for t in line.split()[1:]]
            if group == 'body':
                faces += [(idx[0], idx[i], idx[i + 1]) for i in range(1, len(idx) - 1)]
            elif group in ('helper-l-eye', 'helper-r-eye'):
                eyes += [(idx[0], idx[i], idx[i + 1]) for i in range(1, len(idx) - 1)]
    v = np.array(verts, np.float64)
    for name, k in targets:
        for line in open(f'{folder}/{name}'):
            if line[0] != '#' and line.strip():
                i, x, y, z = line.split()
                v[int(i)] += k * np.array([float(x), float(y), float(z)])
    return v, np.array(faces), np.array(eyes)


def head(folder, targets):
    v, f, e = load(folder, targets)
    used = np.unique(e)
    eye = v[used].mean(0)
    # Everything above the collar bones.
    cy = v[f].mean(1)
    f = f[(cy[:, 1] > eye[1] - 2.75) & (np.abs(cy[:, 0]) < 1.15)]
    # Middle of the skull: level with the eyes, a hand's breadth behind them.
    mid = np.array([0, eye[1] + 0.12, eye[2] - 0.72])
    return (v - mid) * UNIT, f, e, (eye - mid) * UNIT


if __name__ == '__main__':
    import sys
    import kit
    kit.reset()
    v, f, e, eye = head('/tmp/mh', [('caucasian-male-young.target', 1.0)])
    print('eye', eye, 'tris', len(f), len(e))
    hv = v[np.unique(f)]
    print(hv.min(0), hv.max(0))
    vv, ff, _ = kit.keep(v, f, np.ones(len(f), bool))
    ev, ef, _ = kit.keep(v, e, np.ones(len(e), bool))
    kit.preview('/tmp/sculpt/head.png', [(vv + (0, 12, 0), ff, (0.75, 0.5, 0.38), .5, 0), (ev + (0, 12, 0), ef, (.9, .9, .9), .2, 0)], size=(600, 600), eye=(5, 13, 13), at=(0, 11.2, 0), fov=26, samples=16)
