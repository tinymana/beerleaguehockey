"""The soft half of a figure: padding, and the jersey, pants and socks over it, all in the bind stance."""
import numpy as np
import bpy
import kit
import pose_bind
from sdf import A, both, box, cone, cut, ell, frame, grow, mesh, noise, plane, tube, union, v


def rotated(y, z=(0, 0, 1)):
    return frame(y, z)


class Build:
    """How big a man is, and what he has on under the jersey."""

    def __init__(self, bulk=1.0, belly=0.0, pads=1.0, goalie=False):
        self.bulk, self.belly, self.pads, self.goalie = bulk, belly, pads, goalie


def padding(j, b):
    """Shoulder pads, elbow pads, chest, back and belly: what the jersey hangs on."""
    up = j['up']
    R = rotated(up)
    P = j['pelvis']
    on = lambda t, z=0.0, x=0.0: P + up * t + R[2] * z + v(x, 0, 0)
    k, p = b.bulk, b.pads
    parts = [
        ell(on(0.2, -0.15), (2.15 * k, 2.1, 1.60 * k), R),
        ell(on(2.4, 0.25 + b.belly * 0.5), (2.05 * k, 2.2, (1.50 + b.belly) * k), R),
        ell(on(4.6, 0.05), (2.45 * k * (0.9 + 0.1 * p), 2.3, 1.72 * k * (0.88 + 0.12 * p)), R),
        ell(on(6.1, -0.10), (2.55 * k * (0.86 + 0.14 * p), 1.25, 1.52 * k * (0.86 + 0.14 * p)), R),
        ell(j['neck'] + v(0, 0.05, 0), (1.05, 1.0, 1.05)),
        # The slope from the neck to the shoulder caps.
        cone(on(7.0, -0.1, 0.3), j['shoulders'][0] + v(0.1, 0.50, 0), 0.92, 0.82),
        cone(on(7.0, -0.1, -0.3), j['shoulders'][1] + v(-0.1, 0.50, 0), 0.92, 0.82),
    ]
    torso = union(*parts, k=1.3)
    arms = []
    for i, s in enumerate((1, -1)):
        S, E, H = j['shoulders'][i], j['elbows'][i], j['hands'][i]
        arms.append(ell(S + v(s * 0.35, 0.25, 0), (1.22 * p * k, 0.98 * p, 1.18 * p * k)))
        arms.append(cone(S, E, 0.90 * k * (0.75 + 0.25 * p), 0.74 * k * (0.75 + 0.25 * p)))
        arms.append(ell(E, (0.72 * p, 0.76 * p, 0.72 * p)))
        arms.append(cone(E, E + (H - E) * 0.82, 0.70 * k * (0.75 + 0.25 * p), 0.48))
    return union(torso, *arms, k=0.45)


def legs(j, b):
    k = b.bulk
    out = []
    for i in (0, 1):
        out += [cone(j['hips'][i], j['knees'][i], 1.75 * k, 1.35), ell(j['knees'][i], (1.15, 1.2, 1.15)), cone(j['knees'][i], j['feet'][i], 1.1, 0.75)]
    return union(*out, k=0.4)


def pants(j, b, long=False):
    """Hockey pants: stiff padded shorts from the waist to the knee. Or an official's trousers, to the ankle."""
    up, P = j['up'], j['pelvis']
    R = rotated(up)
    k = b.bulk * (1.16 if b.goalie else 1.0)
    waist = ell(P + up * 0.75 + R[2] * -0.05, (2.15 * k, 1.75, 1.68 * k), R)
    seat = ell(P + v(0, -0.30, -0.35), (2.38 * k, 1.75, 1.62 * k))
    fs, holes = [waist, seat], []
    for i, s in enumerate((1, -1)):
        H, K, F = j['hips'][i], j['knees'][i], j['feet'][i]
        d = (K - H) / np.linalg.norm(K - H)
        L = rotated(-d, (0, 0, 1))
        end = H + (K - H) * (0.93 if not long else 1.0)
        r0, r1 = (1.72 * k, 1.50 * k) if not long else (1.75, 1.30)
        leg = cone(H + v(s * 0.12, 0, 0), end, r0, r1)
        if not long:
            # Thigh pad down the front and the hip pad outside: flat planes, not a sausage.
            mid = H + (K - H) * 0.55
            leg = union(leg, box(mid + L[2] * 1.02, (0.98, 1.75, 0.45), 0.35, L), box(mid + v(s * 1.18, 0, 0) - d * 0.5, (0.42, 1.6, 0.95), 0.35, L), k=0.45)
            holes.append(cone(H + (K - H) * 0.55, K + d * 1.6, r1 * 0.72, r1 * 0.90))
            leg = both(leg, plane(end + d * 0.35, d))
        else:
            leg = union(leg, cone(K, F + v(0, 0.5, 0), 1.30, 1.02), k=0.5)
        fs.append(leg)
    f = union(*fs, k=0.75)
    for h in holes:
        f = cut(f, h, k=0.05)
    base = f

    def creased(p):
        # Creases run across the leg at the hip and behind the knee, and pull from the crotch.
        q = p * v(0.55, 1.35, 0.55)
        w = 0.085 * noise(q * 1.15 + 3) + 0.05 * noise(q * 2.4 + 9)
        c = np.exp(-((p[:, 1] - P[1] + 0.9) / 1.3) ** 2)
        fan = 0.10 * np.sin((p[:, 1] - P[1]) * 5.0 + np.abs(p[:, 0]) * 2.2 + 2 * noise(p * 0.6)) * c * (p[:, 2] > P[2])
        return base(p) + w + fan
    V, F = mesh(creased, (-5.6, 1.2, -5.2), (5.6, 13, 5.6), 0.11)
    return kit.tidy(V, F, 3, 5200 if not long else 6000)


def socks(j, b):
    out = []
    for i, s in enumerate((1, -1)):
        K, F = j['knees'][i], j['feet'][i]
        d = (F - K) / np.linalg.norm(F - K)
        L = rotated(-d, (0, 0, 1))
        top = K - d * 0.2 + (j['hips'][i] - K) * 0.22
        f = union(cone(top, K, 1.12, 1.16), ell(K + L[2] * 0.18, (1.10, 1.22, 1.10), L), cone(K, F + v(0, 0.75, -0.05), 1.10, 0.74), k=0.5)
        # The shin pad's hard front, and the calf behind.
        f = union(f, tube([K + L[2] * 0.30 + d * 0.9, F - d * 1.7 + L[2] * 0.34], [0.86, 0.62]), ell(K + d * 1.9 - L[2] * 0.32, (0.92, 1.5, 0.85), L), k=0.5)
        g = f

        def ribbed(p, g=g, K=K, d=d):
            t = (p - K) @ d
            tape = sum(0.055 * np.exp(-((t - c) / 0.16) ** 4) for c in (1.15, 3.05))
            return g(p) + tape + 0.035 * noise(p * v(1.0, 2.2, 1.0) * 1.3) + 0.012 * np.sin(t * 16)
        lo, hi = np.minimum(top, F) - 1.7, np.maximum(top, F) + 1.7
        V, Fc = mesh(ribbed, lo, hi, 0.10)
        out.append(kit.tidy(V, Fc, 2, 1900))
    n = len(out[0][0])
    return np.r_[out[0][0], out[1][0]], np.r_[out[0][1], out[1][1] + n]


def jersey(j, b, faces=17000, frames=58):
    """Cut as a loose bag with sleeves, then dropped on the padding."""
    up, P, N = j['up'], j['pelvis'], j['neck']
    R = rotated(up)
    k = b.bulk
    on = lambda t, z=0.0, x=0.0: P + up * t + R[2] * z + v(x, 0, 0)
    w = 1.12 if b.goalie else 1.0
    bag = union(
        ell(on(-2.4, -0.1), (3.15 * k * w, 3.2, 2.72 * k * w), R),
        ell(on(1.6, 0.25 + b.belly * 0.5), (2.95 * k * w, 3.0, (2.45 + b.belly) * k * w), R),
        ell(on(4.7, 0.05), (3.05 * k * w, 2.5, 2.25 * k * w), R),
        ell(on(6.0, -0.05), (2.75 * k * w, 1.2, 1.95 * k * w), R),
        cone(on(6.9, -0.05, 0.4), j['shoulders'][0] + v(0.1, 0.6, 0), 1.22, 1.15),
        cone(on(6.9, -0.05, -0.4), j['shoulders'][1] + v(-0.1, 0.6, 0), 1.22, 1.15), k=0.9)
    parts, sleeves = [bag], []
    for i, s in enumerate((1, -1)):
        S, E, H = j['shoulders'][i], j['elbows'][i], j['hands'][i]
        d = (H - E) / np.linalg.norm(H - E)
        sleeves.append(union(ell(S + v(s * 0.35, 0.25, 0), (1.34 * k, 1.10, 1.32 * k)), cone(S, E, 1.16 * k, 1.06 * k), ell(E, (1.06, 1.08, 1.06)), cone(E, H + d * 1.2, 1.02 * k, 0.80)))
        parts.append(sleeves[-1])
    f = union(*parts, k=0.55)
    V, F = mesh(f, (-8, 4.0, -6.5), (8, 19.5, 9), 0.2)
    V, F = kit.tidy(V, F, 6)
    # Even quads fold like cloth; marching-cubes slivers do not.
    o = kit.obj('j', V, F)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.quadriflow_remesh(target_faces=faces, use_mesh_symmetry=False)
    V, F = kit.read(o, evaluated=False)
    kit.drop(o)

    # Where each point is on the garment, before it moves: this is what stripes, numbers and joints go by.
    t = (V - P) @ up
    arm = np.zeros(len(V))
    along = np.zeros(len(V))
    seams, which = np.full(len(V), -9.0), np.zeros(len(V))
    for i, s in enumerate((1, -1)):
        S, E, H = j['shoulders'][i], j['elbows'][i], j['hands'][i]
        a, c = E - S, H - E
        ta, tc = (V - S) @ a / (a @ a), (V - E) @ c / (c @ c)
        da = np.linalg.norm(V - (S + np.clip(ta, 0, 1)[:, None] * a), axis=1)
        dc = np.linalg.norm(V - (E + np.clip(tc, 0, 1.4)[:, None] * c), axis=1)
        # A sleeve starts at the seam round the shoulder.
        seam = (V - (S + v(s * 0.25, 0, 0))) @ (v(s * 0.93, -0.37, 0))
        near = np.linalg.norm(V - S, axis=1) < 3.2
        side = (V[:, 0] * s > 0) & (near | (np.minimum(da, dc) < 2.3))
        seams[side] = seam[side]
        which[side] = s
        # Past the shoulder, it is sleeve only where it lies nearer the sleeve's own shape than the body's: his arm may hang against his side.
        own = (ta < 0.35) | (sleeves[i](V) < bag(V))
        on_arm = (seam > 0) & (np.minimum(da, dc) < 2.3) & (V[:, 0] * s > 0) & own
        arm[on_arm] = s
        pos = np.where(da < dc, np.clip(ta, 0, 1), 1 + np.clip(tc, 0, 1.4))
        along[on_arm] = pos[on_arm]
        # The body side of the seam knows how far along the sleeve it would be, so the print runs on without a break.
        body_side = side & ~on_arm
        along[body_side] = np.where(da < dc, np.minimum(ta, 1), 1)[body_side]
    # Cut the openings: neck, hem, cuffs.
    # Hockey sweaters hang long: over the seat, half way down the pants.
    hem, cuff = -3.45, 1.86
    neck_c = N + up * 0.55
    gone = (arm == 0) & (t < hem) | (arm != 0) & (along > cuff) | (np.linalg.norm((V - neck_c) * v(1, 0.9, 1), axis=1) < 1.16)
    keep = ~gone[F].any(1)
    V, F, used = kit.keep(V, F, keep)
    t, arm, along, seams, which = t[used], arm[used], along[used], seams[used], which[used]
    pieces = largest(V, F)
    V, F, used = kit.keep(V, F, pieces)
    t, arm, along, seams, which = t[used], arm[used], along[used], seams[used], which[used]
    edge = border(F, len(V))
    for _ in range(3):
        V = fair_border(V, F, edge)
    # Straighten each cut edge.
    e = edge & (arm == 0) & (t < 0)
    V[e] += np.outer(t[e].min() - t[e], up) * 0.9
    rest = dict(t=t.copy(), arm=arm.copy(), along=along.copy(), seam=seams.copy(), side=which.copy(), x=V[:, 0].copy(), z=((V - P) @ R[2]).copy())
    body = mesh(union(padding(j, b), grow(legs(j, b), 0.0), k=0.2), (-8, 1, -6), (8, 19, 9), 0.2)
    pv, pf = pants(j, b)
    bv, bf = np.r_[body[0], pv], np.r_[body[1], pf + len(body[0])]
    # The collar is sewn in; the cuffs are tucked at the wrist.
    pins = np.where(edge & (np.linalg.norm(V - neck_c, axis=1) < 1.9), 1.0, 0.0)
    pins = np.where(edge & (arm != 0), 0.55, pins)
    V2 = kit.drape((V, F), (bv, bf), pins, frames=frames, stiff=16, bend=0.045, mass=0.3, thick=0.005, shrink=-0.03)
    # A clean hem.
    for _ in range(9):
        V2 = fair_border(V2, F, edge & (arm == 0))
    return V2, F, rest, (bv, bf)


def border(F, n):
    e = np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    out = np.zeros(n, bool)
    out[u[c == 1].ravel()] = True
    return out


def largest(V, F):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]]]
    g = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(V), len(V)))
    _, lab = connected_components(g, directed=False)
    best = np.bincount(lab).argmax()
    return lab[F[:, 0]] == best


def fair_border(V, F, edge):
    e = np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    b = u[c == 1]
    s, n = np.zeros_like(V), np.zeros(len(V))
    for a, z in ((0, 1), (1, 0)):
        np.add.at(s, b[:, a], V[b[:, z]])
        np.add.at(n, b[:, a], 1)
    out = V.copy()
    m = edge & (n > 0)
    out[m] = V[m] * 0.4 + s[m] / n[m][:, None] * 0.6
    return out


if __name__ == '__main__':
    import pickle, time
    kit.reset()
    j = pose_bind.bind()
    b = Build()
    t0 = time.time()
    V, F, rest, body = jersey(j, b)
    print('jersey', len(F), round(time.time() - t0, 1), 's')
    pv, pf = pants(j, b)
    sv, sf = socks(j, b)
    pickle.dump(dict(jersey=(V, F, rest), pants=(pv, pf), socks=(sv, sf)), open('/tmp/sculpt/skater_soft.pkl', 'wb'))
    base = [(V, F, (.03, .10, .42), .8, 0), (pv, pf, (.02, .03, .1), .55, 0), (sv, sf, (.03, .10, .42), .85, 0)]
    kit.preview('/tmp/sculpt/body_f.png', base, size=(800, 900), eye=(12, 17, 30), at=(0, 9.5, 0), fov=30, samples=20)
    kit.preview('/tmp/sculpt/body_b.png', base, size=(800, 900), eye=(-12, 24, -26), at=(0, 9.5, 0), fov=30, samples=20)
