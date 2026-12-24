"""Small signed-distance sculpting kit: shapes as functions of an (N, 3) array of points, blended and cut, then meshed.

Units are rink pixels (4 to the foot, so one unit is three inches). x is the figure's left, y is up, z is forward.
"""
import numpy as np
from skimage.measure import marching_cubes

A = np.array


def v(*p):
    return np.array(p, dtype=np.float32)


def length(p):
    return np.sqrt((p * p).sum(-1))


def seg(p, a, b):
    """Closest parameter along a-b (0 to 1) and the offset from it."""
    a, b = v(*a), v(*b)
    d = b - a
    t = np.clip(((p - a) @ d) / float(d @ d), 0, 1)
    return t, p - (a + t[:, None] * d)


def cone(a, b, r0, r1):
    def f(p):
        t, off = seg(p, a, b)
        return length(off) - (r0 + (r1 - r0) * t)
    return f


def tube(points, radii):
    """A limb through several points with a radius at each."""
    parts = [cone(points[i], points[i + 1], radii[i], radii[i + 1]) for i in range(len(points) - 1)]
    return lambda p: np.minimum.reduce([f(p) for f in parts])


def frame(y, z):
    """Rotation whose rows are x, y, z axes: y exactly, z as near as it can be."""
    y = v(*y) / np.linalg.norm(y)
    x = np.cross(y, v(*z))
    x = x / np.linalg.norm(x)
    return np.stack([x, y, np.cross(x, y)])


def ell(c, r, R=None):
    r = v(*r)
    def f(p):
        q = p - v(*c)
        if R is not None:
            q = q @ R.T
        k0 = length(q / r)
        k1 = length(q / (r * r))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return f


def box(c, h, r=0.1, R=None):
    h = v(*h) - r
    def f(p):
        q = p - v(*c)
        if R is not None:
            q = q @ R.T
        d = np.abs(q) - h
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - r
    return f


def plane(c, n):
    n = v(*n) / np.linalg.norm(n)
    return lambda p: (p - v(*c)) @ n


def torus_arc(c, R, ring, r, a0, a1, axis_scale=1.0):
    """Part of a ring round the local y axis, from angle a0 to a1 (radians from +z toward +x)."""
    mid, half = (a0 + a1) / 2, (a1 - a0) / 2
    def f(p):
        q = (p - v(*c)) @ R.T
        ang = np.arctan2(q[:, 0], q[:, 2]) - mid
        ang = (ang + np.pi) % (2 * np.pi) - np.pi
        ang = np.clip(ang, -half, half) + mid
        near = np.stack([np.sin(ang) * ring, np.zeros(len(q)), np.cos(ang) * ring], -1)
        d = q - near
        d[:, 1] /= axis_scale
        return length(d) - r
    return f


def union(*fs, k=0.0):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p)
            if k > 0:
                h = np.maximum(k - np.abs(d - e), 0) / k
                d = np.minimum(d, e) - h * h * k * 0.25
            else:
                d = np.minimum(d, e)
        return d
    return f


def cut(f, g, k=0.0):
    def out(p):
        d, e = f(p), -g(p)
        if k > 0:
            h = np.maximum(k - np.abs(d - e), 0) / k
            return np.maximum(d, e) + h * h * k * 0.25
        return np.maximum(d, e)
    return out


def both(f, g):
    return lambda p: np.maximum(f(p), g(p))


def grow(f, r):
    return lambda p: f(p) - r


def shell(f, t):
    """A skin of thickness t whose outside is f's surface."""
    return lambda p: np.maximum(f(p), -(f(p) + t))


def _hash(i):
    s = np.sin(i @ v(127.1, 311.7, 74.7)) * 43758.5453
    return s - np.floor(s)


def noise(p):
    """Smooth value noise, about -1 to 1."""
    i = np.floor(p)
    f = p - i
    u = f * f * (3 - 2 * f)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2])
                r = r + w * _hash(i + v(dx, dy, dz))
    return r * 2 - 1


def mesh(f, lo, hi, step):
    """Vertices (N, 3) and triangles (M, 3) of the surface f = 0 inside a box."""
    lo, hi = v(*lo), v(*hi)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    axes = [lo[i] + np.arange(n[i], dtype=np.float32) * step for i in range(3)]
    grid = np.empty(n, dtype=np.float32)
    yy, zz = np.meshgrid(axes[1], axes[2], indexing='ij')
    flat = np.stack([np.zeros(yy.size, np.float32), yy.ravel(), zz.ravel()], -1)
    for i, x in enumerate(axes[0]):
        flat[:, 0] = x
        grid[i] = f(flat).reshape(yy.shape)
    # Closed at the edges of the box.
    verts, faces, _, _ = marching_cubes(np.pad(grid, 1, constant_values=1.0), 0.0, spacing=(step,) * 3)
    return (verts + lo - step).astype(np.float32), faces.astype(np.int32)
