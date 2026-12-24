"""Blender side of the sculpting: turning points and triangles into objects, draping cloth, thinning, baking shade, previews."""
import math
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

METRE = 0.0762  # one rink pixel is three inches


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def obj(name, verts, faces, scale=1.0):
    m = bpy.data.meshes.new(name)
    m.from_pydata((np.asarray(verts) * scale).tolist(), [], np.asarray(faces).tolist())
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def read(o, evaluated=True):
    """Points and triangles of an object, after its modifiers."""
    if evaluated:
        dg = bpy.context.evaluated_depsgraph_get()
        e = o.evaluated_get(dg)
        m = e.to_mesh()
    else:
        m = o.data
    m.calc_loop_triangles()
    v = np.empty(len(m.vertices) * 3, np.float32)
    m.vertices.foreach_get('co', v)
    f = np.empty(len(m.loop_triangles) * 3, np.int32)
    m.loop_triangles.foreach_get('vertices', f)
    if evaluated:
        e.to_mesh_clear()
    return v.reshape(-1, 3).copy(), f.reshape(-1, 3).copy()


def drop(o):
    m = o.data
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(m)


def tidy(verts, faces, smooth=2, target=None, lam=0.5):
    """Take the marching-cubes stair-steps out and thin to about `target` triangles."""
    o = obj('t', verts, faces)
    if smooth:
        s = o.modifiers.new('s', 'LAPLACIANSMOOTH') if False else o.modifiers.new('s', 'SMOOTH')
        s.factor, s.iterations = lam, smooth
    if target and target < len(faces):
        d = o.modifiers.new('d', 'DECIMATE')
        d.ratio = target / len(faces)
    out = read(o)
    drop(o)
    return out


def normals(verts, faces):
    a, b, c = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    fn = np.cross(b - a, c - a)
    n = np.zeros_like(verts)
    for i in range(3):
        np.add.at(n, faces[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def keep(verts, faces, mask):
    """Only the triangles in `mask`, with the points they use."""
    faces = faces[mask]
    used = np.unique(faces)
    where = np.full(len(verts), -1)
    where[used] = np.arange(len(used))
    return verts[used], where[faces], used


def drape(cloth, body, pins=None, frames=50, quality=7, stiff=8.0, bend=0.05, mass=0.35, shrink=0.0, thick=0.006, gravity=1.0, damping=5.0):
    """Let `cloth` (verts, faces) fall over `body` and come to rest. `pins`: 0 to 1 a point, how firmly it is held where it is."""
    cv, cf = cloth
    b = obj('body', *body, scale=METRE)
    c = b.modifiers.new('c', 'COLLISION')
    b.collision.thickness_outer = thick
    b.collision.cloth_friction = 12
    b.collision.damping = 0.3
    o = obj('cloth', cv, cf, scale=METRE)
    m = o.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = quality
    s.mass = mass
    s.tension_stiffness = s.compression_stiffness = stiff
    s.shear_stiffness = stiff * 0.6
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = s.shear_damping = damping
    s.air_damping = 2
    s.effector_weights.gravity = gravity
    s.shrink_min = shrink
    m.collision_settings.distance_min = thick
    m.collision_settings.collision_quality = 3
    m.collision_settings.use_self_collision = False
    if pins is not None:
        g = o.vertex_groups.new(name='pin')
        for w in np.unique(np.round(pins, 2)):
            if w > 0:
                g.add(np.nonzero(np.round(pins, 2) == w)[0].tolist(), float(w), 'REPLACE')
        s.vertex_group_mass = 'pin'
        s.pin_stiffness = 1.0
    sc = bpy.context.scene
    # Blender's up is z: turn gravity instead of the figure.
    sc.gravity = (0, -9.81, 0)
    sc.render.fps = 24
    sc.frame_start, sc.frame_end = 1, frames
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    v, _ = read(o)
    drop(o)
    drop(b)
    sc.frame_set(1)
    return v / METRE


def shade(verts, norms, blockers, rays=48, reach=6.0, floor=False):
    """How open to the sky each point is, 0 to 1: rays against every triangle of the figure."""
    bv, bf = blockers
    tree = BVHTree.FromPolygons(bv.tolist(), bf.tolist())
    rng = np.random.default_rng(3)
    u = rng.random((rays, 2))
    r, a = np.sqrt(u[:, 0]), u[:, 1] * 2 * np.pi
    local = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - u[:, 0])], -1)
    out = np.empty(len(verts), np.float32)
    for i, (p, n) in enumerate(zip(verts, norms)):
        t = np.cross(n, (1, 0, 0) if abs(n[0]) < 0.8 else (0, 1, 0))
        t /= np.linalg.norm(t) + 1e-9
        d = local[:, :1] * t + local[:, 1:2] * np.cross(n, t) + local[:, 2:] * n
        o = Vector(p + n * 0.05)
        hit = 0.0
        for k in range(rays):
            h = tree.ray_cast(o, Vector(d[k]), reach)
            if h[0] is not None:
                hit += 1.0 - 0.6 * h[3] / reach
        out[i] = 1 - hit / rays
    return out


def near(verts, src, k=1):
    from scipy.spatial import cKDTree
    return cKDTree(src).query(verts, k=k)


def preview(path, things, size=(700, 900), eye=(10, 16, 30), at=(0, 12, 0), fov=28, samples=24, sun=3.0):
    """A quick path-traced look. things: (verts, faces, colours per vertex or one colour, roughness, metal)."""
    keepers = list(bpy.data.objects)
    made = []
    for i, (vv, ff, col, rough, metal) in enumerate(things):
        o = obj(f'p{i}', vv, ff)
        for p in o.data.polygons:
            p.use_smooth = True
        mat = bpy.data.materials.new(f'm{i}')
        mat.use_nodes = True
        b = mat.node_tree.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        col = np.asarray(col, np.float32)
        if col.ndim == 1:
            b.inputs['Base Color'].default_value = (*col, 1)
        else:
            a = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
            a.data.foreach_set('color', np.c_[col, np.ones(len(col))].astype(np.float32).ravel())
            n = mat.node_tree.nodes.new('ShaderNodeVertexColor')
            n.layer_name = 'c'
            mat.node_tree.links.new(n.outputs[0], b.inputs['Base Color'])
        o.data.materials.append(mat)
        made.append(o)
    ground = obj('g', [(-60, 0, -60), (60, 0, -60), (60, 0, 60), (-60, 0, 60)], [(0, 3, 2), (0, 2, 1)])
    made.append(ground)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.angle = math.radians(fov)
    cam.location = eye
    # -z of a camera looks forward, +y is up.
    f = (Vector(at) - Vector(eye)).normalized()
    r = f.cross(Vector((0, 1, 0))).normalized()
    u = r.cross(f)
    from mathutils import Matrix
    cam.matrix_world = Matrix(((r.x, u.x, -f.x, eye[0]), (r.y, u.y, -f.y, eye[1]), (r.z, u.z, -f.z, eye[2]), (0, 0, 0, 1)))
    lamps = []
    for (x, y, z, e, s) in [(-14, 40, 16, 9000, 12), (18, 36, 4, 5000, 12), (0, 44, -22, 6000, 12)]:
        l = bpy.data.lights.new('a', 'AREA')
        l.energy, l.size = e * sun / 3, s
        lo = bpy.data.objects.new('a', l)
        d = (Vector((0, 10, 0)) - Vector((x, y, z))).normalized()
        lo.rotation_mode = 'QUATERNION'
        lo.rotation_quaternion = d.to_track_quat('-Z', 'Y')
        lo.location = (x, y, z)
        lamps.append(lo)
    sc = bpy.context.scene
    for o in [cam, *lamps]:
        sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.56, 0.66, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
    sc.world = w
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in made:
        drop(o)
    for o in [cam, *lamps]:
        bpy.data.objects.remove(o)
