import argparse
import random
import sys
from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector


walls = ("lab", "network", "printing", "boards")
parser = argparse.ArgumentParser(description="Render the lab walls with Blender 4.0.2")
parser.add_argument("lighting", choices=["day", "night"])
parser.add_argument("walls", nargs="+", choices=walls)
parser.add_argument("--width", type=int)
parser.add_argument("--samples", type=int)
parser.add_argument("--print-frames", action="store_true")
parser.add_argument("--font", help="Path to the medium weight of Plex Mono")
parser.add_argument("--output", type=Path, default=Path.cwd())
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
scene.cycles.denoising_prefilter = 'ACCURATE'
scene.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
scene.cycles.filter_width = 1.12
scene.cycles.sample_clamp_indirect = 5
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 91
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
world = scene.world = bpy.data.worlds.new('daylight')
world.use_nodes = True


def rgb(colour):
    return tuple(((int(colour[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)))


world.node_tree.nodes.get('Background').inputs[0].default_value = (*rgb('ffeedb'), 1)


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def lamp(loc, target, w, p, c, typ='AREA'):
    data = bpy.data.lights.new('Panel', type=typ)
    if typ == 'AREA':
        data.size = w
    if typ == 'SUN':
        data.angle = w
    if typ == 'POINT':
        data.shadow_soft_size = w
    data.color = rgb(c)
    data.energy = p
    o = bpy.data.objects.new('Panel', data)
    scene.collection.objects.link(o)
    o.location = loc
    aim(o, target)
    return o


camera_data = bpy.data.cameras.new('Camera')
camera = bpy.data.objects.new('Camera', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera


def mat(colour, metal=0, rough=0.58, emit=0):
    m = bpy.data.materials.new(colour)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs[0].default_value = (*rgb(colour), 1)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Specular IOR Level'].default_value = 0.34 if metal < 0.2 else 0.5
    if emit:
        bs.inputs['Emission Color'].default_value = (*rgb(colour), 1)
        bs.inputs['Emission Strength'].default_value = emit
    return m


def grain(material, scale, depth):
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    coords = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 2
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = depth
    bump.inputs['Strength'].default_value = 0.32
    links.new(coords.outputs['Object'], noise.inputs['Vector'])
    links.new(noise.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], nodes.get('Principled BSDF').inputs['Normal'])


paper = mat('fff5e6')
beige = mat('c6b091')
steel = mat('b0bdc5', 0.87, 0.24)
tin = mat('e6eded', 0.91, 0.19)
brass = mat('ffb94e', 0.68, 0.34)
teal = mat('39b8a4')
green = mat('73bc56')
navy = mat('182e4a')
leaf = mat('308956')
sunny = mat('ffeec5', emit=1.4)
light = mat('7affda', emit=4)
warm = mat('ffd281', emit=7)
lights = mat('ffffd1', emit=4)


def add(o, m, bevel=0, rotation=None, smooth=False):
    o.data.materials.append(m)
    if rotation is not None:
        o.rotation_euler = rotation
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if bevel:
        o.data.use_auto_smooth = True
        mod = o.modifiers.new('Round', 'BEVEL')
        mod.width = bevel * 0.62
        mod.segments = 3
        mod.limit_method = 'ANGLE'
        mod.harden_normals = True
        mod = o.modifiers.new('Normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
    return o


def mesh_object(x, y, z, op, **kwargs):
    mesh = bpy.data.meshes.new('part')
    bm = bmesh.new()
    op(bm, **kwargs)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new('part', mesh)
    o.location = (x, y, z)
    scene.collection.objects.link(o)
    return o


def cube(x, y, z, w, d, h, m, bevel=0.04, rotation=None):
    o = mesh_object(x, y, z, bmesh.ops.create_cube, size=1.0)
    for v in o.data.vertices:
        v.co.x *= w
        v.co.y *= d
        v.co.z *= h
    return add(o, m, bevel, rotation)


def cyl(x, y, z, r, h, m, bevel=0.03, rotation=None, r2=None):
    o = mesh_object(x, y, z, bmesh.ops.create_cone, segments=48, radius1=r, radius2=r if r2 == None else r2, depth=h, cap_ends=True)
    return add(o, m, bevel, rotation, True)


def ball(x, y, z, w, d, h, m, rotation=None):
    o = mesh_object(x, y, z, bmesh.ops.create_uvsphere, u_segments=40, v_segments=24, radius=1.0)
    o.scale = (w, d, h)
    return add(o, m, 0, rotation, True)


def torus(x, y, z, r, d, m, rotation=None):
    o = wire([(r * cos(i * pi / 25), r * sin(i * pi / 25), 0) for i in range(51)], d, m)
    o.location = (x, y, z)
    if rotation:
        o.rotation_euler = rotation
    return o


def wire(points, r, m, smooth=True):
    data = bpy.data.curves.new('Cable', 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = r
    data.bevel_resolution = 2
    data.use_fill_caps = True
    if smooth:
        spline = data.splines.new('BEZIER')
        spline.bezier_points.add(len(points) - 1)
        for i, pt in enumerate(points):
            p = spline.bezier_points[i]
            p.co = pt
            p.handle_left_type = p.handle_right_type = 'AUTO'
    else:
        spline = data.splines.new('POLY')
        spline.points.add(len(points) - 1)
        for i, pt in enumerate(points):
            spline.points[i].co = (*pt, 1)
    o = bpy.data.objects.new('Cable', data)
    scene.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def group(start, x, y, z, rotation=None, s=1):
    o = bpy.data.objects.new('assembly', None)
    scene.collection.objects.link(o)
    for ob in list(scene.objects)[start:-1]:
        if ob.parent is None:
            ob.parent = o
    o.location = (x, y, z)
    o.scale = (s, s, s)
    if rotation:
        o.rotation_euler = rotation
    return o


def rod(a, c, r, m):
    p, q = (Vector(a), Vector(c))
    return cyl(*(p + q) * 0.5, r, (p - q).length, m, 0.01, (q - p).to_track_quat('Z', 'Y').to_euler())


front = (pi / 2, 0, 0)
side = (0, pi / 2, 0)
font = bpy.data.fonts.load(args.font) if args.font else None


def text(x, y, z, s, sz, m=paper, rotation=front, face=font):
    data = bpy.data.curves.new('Legend', 'FONT')
    data.body = s
    data.align_x = 'CENTER'
    data.align_y = 'CENTER'
    if face:
        data.font = face
    data.size = sz
    data.materials.append(m)
    obj = bpy.data.objects.new('Print', data)
    scene.collection.objects.link(obj)
    obj.location = (x, y, z)
    obj.rotation_euler = rotation


random.seed(23)
mod = mat('464e57', 0.52, 0.38)
iron = mat('363e45', 0.76, 0.31)
black = mat('10161c', 0.18, 0.42)
rubber = mat('111315', 0, 0.74)
slate = mat('344048')
bone = mat('a6a59e', 0.13, 0.49)
putty = mat('c8c8c0', 0.09, 0.48)
cream = mat('eee9d9')
ash = mat('777771')
white = mat('faf4df')
screen = mat('071817', 0, 0.26)
pcb = mat('095548', 0.12)
wood = mat('875137')
edge = mat('b28054')
wall = mat('303f4b', 0, 0.81)
red = mat('a0271e', 0.1, 0.47)
gold = mat('c08534', 0.6)
orange = mat('d76427', 0.14, 0.44)
ink = mat('1a2026', 0.18, 0.46)
glass = mat('465866', 0.12, 0.26)
hot = mat('ff4a10', emit=4)
lime = mat('abff7c', emit=3)
blue = mat('235578', 0.13, 0.43)
grid = mat('69877d', 0, 0.6)
matte = mat('17332e', 0, 0.72)
dark = iron
night = args.lighting == 'night'


grain(wall, 17, 0.008)
grain(matte, 37, 0.003)
grain(mod, 28, 0.002)
grain(iron, 32, 0.0015)


def worktop(width, mat_x):
    w = mat('875137')
    nodes = w.node_tree.nodes
    links = w.node_tree.links
    coord = nodes.new('ShaderNodeTexCoord')
    mp = nodes.new('ShaderNodeMapping')
    mp.inputs[3].default_value = (2.8, 128, 7)
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = 1.7
    tex.inputs['Detail'].default_value = 3
    tex.inputs['Distortion'].default_value = 0.33
    tex.inputs['Roughness'].default_value = 0.57
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*rgb('40251c'), 1)
    ramp.color_ramp.elements[1].color = (*rgb('ad7145'), 1)
    for f, t in [(coord.outputs['Generated'], mp.inputs[0]), (mp.outputs[0], tex.inputs[0]), (tex.outputs[0], ramp.inputs[0]), (ramp.outputs[0], nodes.get('Principled BSDF').inputs[0])]:
        links.new(f, t)
    w.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = 0.39
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = 0.006
    bump.inputs['Strength'].default_value = 0.18
    links.new(tex.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], nodes.get('Principled BSDF').inputs['Normal'])
    cube(0, -0.8, -0.19, width, 10.9, 0.38, w, 0.032)
    cube(0, 4.13, 0.15, width, 0.21, 0.45, w)
    cube(mat_x, -2.69, 0.018, 10.3, 6.1, 0.035, matte, 0.1)
    for i in range(-20, 21):
        cube(mat_x + i * 0.25, -2.69, 0.037, 0.008 if i % 4 else 0.017, 5.88, 0.002, grid, 0)
    for i in range(-11, 12):
        cube(mat_x, -2.69 + i * 0.25, 0.037, 10.1, 0.008 if i % 4 else 0.017, 0.002, grid, 0)
    for i in range(-99, 100):
        cube(mat_x + i * 0.05, -5.62, 0.038, 0.008, 0.05 + (i % 5 == 0) * 0.09, 0.002, bone, 0)


def shelf(x, z, w):
    cube(x, 3.6, z, w, 2, 0.17, wood, 0.024)
    cube(x, 2.59, z, w, 0.043, 0.15, edge, 0.01)
    cube(x, 2.95, z - 0.12, w - 0.45, 0.15, 0.055, warm, 0.01)
    lamp((x, 2.89, z - 0.23), (x, 3.35, z - 2.5), 2.4, 110, 'ff5a90' if night else 'ffaf56')
    for i in (-1, 1):
        xx = x + i * (w / 2 - 0.65)
        cube(xx, 4.41, z - 1.2, 0.136, 0.22, 2.42, iron)
        rod((xx, 4.28, z - 1.5), (xx, 2.82, z - 0.11), 0.068, iron)


def window():
    sky = mat('493693' if night else 'a4d0ff', emit=1.25)
    cube(-6.91, 4.53, 5.9, 7.9, 0.16, 11, sky)
    for i in range(16):
        x = -10.5 + i * 0.5
        h = random.uniform(1.5, 5)
        cube(x, 4.28, h / 2 + 0.5, 0.52, 0.12, h, mat(random.choice(['4d2966', '291c4e', '191738'] if night else ['627b93', '7a95ab', '5c7690']), emit=0.2))
        for j in range(8):
            if random.random() < 0.47 and j * 0.34 < h:
                cube(x + random.choice([-0.1, 0.1]), 4.2, 0.52 + j * 0.34, 0.105, 0.015, 0.16, random.choice([sunny, warm]) if night else paper, 0.01)
    for x in [-9.5, -6.5, -3.02]:
        cube(x, 4.15, 5.5, 0.18, 0.41, 10, iron, 0.015)
    cube(-6.68, 3.98, 0.63, 7.9, 0.94, 0.24, mod)
    blind = mat('283848' if night else '6a7477', 0.25)
    for i in range(21):
        cube(-6.85, 3.74, 1.25 + i * 0.409, 7.58, 0.489, 0.039, blind, 0.01, (-0.48, 0, 0))
    for x in [-8.9, -3.9]:
        rod((x, 3.6, 1.25), (x, 3.6, 9), 0.014, bone)


def books(x, z):
    books = [('THE ART OF ELECTRONICS', '144969', 0.6, 2.43), ('CODE', 'dbb151', 0.35, 2.06), ('THE C PROGRAMMING LANGUAGE', '954734', 0.34, 2.27), ('HACKERS', '626149', 0.41, 1.94), ('DESIGN PATTERNS', '973b29', 0.41, 2.22), ('UNIX POWER TOOLS', '263646', 0.66, 2.39), ('THE RISC-V READER', '097989', 0.34, 2.28), ('TEST DRIVEN DEVELOPMENT FOR EMBEDDED C', '7c263b', 0.46, 2.37)]
    for title, color, w, h in books:
        m = mat(color)
        x += w * 0.5
        cube(x, 3.68, z + h * 0.5, w - 0.024, 1.56, h - 0.05, putty, 0.035)
        cube(x, 2.85, z + h * 0.5, w - 0.008, 0.166, h, m, 0.063)
        for i in [-1, 1]:
            cube(x + i * (w / 2 - 0.02), 3.68, z + h * 0.5, 0.032, 1.6, h, m, 0.012)
        text(x, 2.762, z + h * 0.52, title, min(0.167, (h - 0.44) / (0.51 * len(title))), cream if title != 'CODE' else ink, (pi / 2, -pi / 2, 0))
        for a in [0.11, 0.16, h - 0.13]:
            cube(x, 2.761, z + a, w - 0.066, 0.01, 0.014, beige, 0)
        x += w * 0.5


def drawer_bank(x, y, z, n, k):
    cube(x, y, z + k * 0.29 + 0.066, n * 0.907 + 0.21, 1.52, k * 0.58 + 0.148, iron, 0.056)
    for i in range(n):
        for j in range(k):
            xx = x + (i - (n - 1) / 2) * 0.907
            zz = z + j * 0.58 + 0.37
            cube(xx, y - 0.735, zz, 0.861, 0.235, 0.51, glass, 0.045)
            cube(xx, y - 0.862, zz, 0.764, 0.02, 0.249, putty, 0.01)
            cube(xx, y - 0.927, zz - 0.158, 0.5, 0.162, 0.06, mod, 0.02)
            text(xx, y - 0.879, zz, ('R', 'C', 'LED', 'D', 'IC', 'Q', 'L', 'J')[i] + str(10 + j), 0.149, ink)


def bench_lamp():
    x = -7.98
    for i in [-1, 1]:
        rod((x + i * 0.135, 0.75, 0.25), (-8.4 + i * 0.135, 1, 4.23), 0.046, iron)
        rod((-8.4, 1, 4.23 + i * 0.114), (-5.98, 0.37, 5.7 + i * 0.114), 0.049, iron)
    for a in [(x, 0.75, 0.25), (-8.4, 1, 4.23), (-5.98, 0.37, 5.7)]:
        cyl(*a, 0.235, 0.4, iron, 0.025, front)
        cyl(a[0], a[1] - 0.232, a[2], 0.09, 0.058, gold, 0.022, front)
    start = len(scene.objects)
    cyl(0, 0, 0.53, 0.114, 0.2, black)
    cyl(0, 0, 0.1, 0.375, 0.77, iron, 0.065)
    for i in range(12):
        cube(0.375 * sin(i * pi / 6), 0.375 * cos(i * pi / 6), 0.19, 0.048, 0.023, 0.28, black, 0.012, (0, 0, -i * pi / 6))
    cyl(0, 0, -0.454, 0.92, 0.76, iron, 0.045, r2=0.39)
    cyl(0, 0, -0.85, 0.934, 0.057, gold, 0.015)
    cyl(0, 0, -0.89, 0.89, 0.02, warm, 0.01)
    ball(0, 0, -0.875, 0.3, 0.33, 0.193, lights)
    group(start, -5.98, 0.37, 5.68, (-0.576, -0.615, 0.03))
    lamp((-5.15, -0.66, 4.54), (-4.5, -1.62, 0), 1.38, 298, 'ffbc8c' if night else 'ffcf9a')
    lamp((-5.1, 0.03, 4.51), (-5, 1.54, 2), 0.54, 48, 'ffc271', 'POINT')


def pc():
    aluminium = mat('727d80', 0.65, 0.299)
    for x in [-1.72, 1.72]:
        cube(x, 0.18, 0.095, 0.44, 2.78, 0.16, rubber)
    cube(0, 0.26, 0.564, 4.359, 3.641, 0.853, aluminium, 0.104)
    cube(0, -1.556, 0.571, 4.334, 0.191, 0.818, iron, 0.052)
    for i in range(34):
        cube(-1.994 + i * 0.076, -1.656, 0.565, 0.033, 0.022, 0.591, rubber, 0.008)
    for x in [0.931, 1.267]:
        cube(x, -1.666, 0.582, 0.241, 0.044, 0.115, steel, 0.011)
        cube(x, -1.694, 0.582, 0.194, 0.023, 0.082, navy, 0.007)
    cyl(1.811, -1.675, 0.57, 0.143, 0.054, tin, 0.01, front)
    cyl(1.811, -1.712, 0.57, 0.111, 0.038, black, 0.008, front)
    torus(1.811, -1.736, 0.57, 0.075, 0.011, light, front)
    cube(0, -0.189, 1.032, 2.745, 1.875, 0.113, aluminium, 0.052)
    cube(0, -0.31, 2.396, 0.721, 0.413, 2.674, iron, 0.066)
    cube(0, -1.059, 3.551, 3.377, 0.693, 2.213, mod, 0.146)
    cube(0, -1.41, 3.537, 6.038, 0.278, 3.889, iron, 0.092)
    cube(0, -1.543, 3.546, 6.024, 0.131, 3.858, ink, 0.048)
    cube(0, -1.601, 3.619, 5.791, 0.034, 3.454, screen, 0.015)
    for i in range(4):
        cube(2.171 + i * 0.167, -1.618, 1.763, 0.111, 0.033, 0.031, ash, 0.006)
    cyl(2.811, -1.622, 1.763, 0.027, 0.026, lime, 0.007, front)
    lamp((0, -2.07, 3.43), (0, -3.81, 0), 2.5, 58 if night else 16, '78ffcd')


def keyboard():
    start = len(scene.objects)
    cube(0, 0, 0.137, 5.958, 2.07, 0.264, bone, 0.095)
    cube(0, 0, 0.235, 5.926, 2.023, 0.146, putty, 0.064)

    def key(x, y, w, label, sz=0.226, h=1):
        xx = -2.651 + sz * (x + w * 0.5)
        yy = 0.877 - y * sz - (h - 1) * sz * 0.5
        cube(xx, yy, 0.315, w * sz, h * sz, 0.073, iron, 0.009)
        material = bone if len(label) > 1 or (y == 0 and x % 9 < 5) or label == '' else cream
        cap = cube(xx, yy, 0.418, w * sz - 0.012, h * sz - 0.015, 0.154, material, 0.019)
        for vertex in cap.data.vertices:
            if vertex.co.z > 0:
                vertex.co.x *= 1 - 0.19 / w
                vertex.co.y *= 1 - 0.18 / h
                vertex.co.z += 0.07 * vertex.co.y
        text(xx, yy, 0.498, label, 0.063 if len(label) > 2 else 0.105, ink, (0.07, 0, 0))
    for y, row in enumerate([['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Back'], ['Tab', *'QWERTYUIOP[]', '\\'], ['Caps', *"ASDFGHJKL;'", 'Enter'], ['Shift', *'ZXCVBNM,./', 'Shift'], ['Ctrl', 'Alt', '', 'Alt', 'Ctrl']]):
        x = 0
        for j, label in enumerate(row):
            w = 1
            if j == 0:
                w = [1, 1.5, 1.75, 2.25, 1.5][y]
            if y == 4:
                w = [1.5, 1.5, 7, 1.5, 1.5][j]
                if j in [1, 4]:
                    x += 1
            elif j == len(row) - 1:
                w = 15 - x
            key(x, y + 2.75, w, label)
            x += w
    for i in range(12):
        key(2 + i + i // 4 * 0.5, 0.96, 1, 'F' + str(i + 1))
    key(0, 0.96, 1, 'Esc')
    for j, a in enumerate(['Prt', 'Scr', 'Brk', 'Ins', 'Home', 'PgUp', 'Del', 'End', 'PgDn']):
        key(15.5 + j % 3, [0.96, 2.75, 3.75][j // 3], 1, a)
    for i, k in enumerate(['<', 'v', '>', '^']):
        key([15.5, 16.5, 17.5, 16.5][i], 6.75 - (i == 3), 1, k)
    for j, label in enumerate(['Num', '/', '*', '-', '7', '8', '9', '+', '4', '5', '6', None, '1', '2', '3', 'Ent', '0', None, '.']):
        if label:
            key(19 + j % 4, 2.75 + j // 4, 2 if label == '0' else 1, label, h=2 if label in ['Ent', '+'] else 1)
    for i in range(3):
        cube(1.795 + i * 0.26, 0.66, 0.318, 0.103, 0.044, 0.018, lime if i == 0 else mod, 0.006)
    group(start, 0, -3.602, 0.039, (0, 0, -0.034))
    wire([(-1.95, -2.55, 0.169), (-2.28, -2.043, 0.172), (-2.64, -1.97, 0.15)], 0.05, bone)
    wire([(-2.64 + 0.091 * cos(i * 0.65), -1.97 + i * 0.006, 0.15 + 0.09 * sin(i * 0.65)) for i in range(300)], 0.031, bone, False)
    start = len(scene.objects)
    shell = mat('212228', 0.18, 0.36)
    graphite = mat('444651', 0.22, 0.32)
    lacquer = mat('b5061c', 0.48, 0.114, 0.04)
    cube(0, 0, 0.174, 1.43, 1.69, 0.323, black, 0.144)
    cube(0, 0, 0.315, 1.411, 1.664, 0.205, shell, 0.132)
    for x in [-1, 1]:
        for y in [-1, 1]:
            cube(x * 0.349, y * 0.396, 0.405, 0.663, 0.752, 0.189, graphite, 0.085)
    cyl(0, 0.036, 0.505, 0.572, 0.124, black, 0.043)
    torus(0, 0.036, 0.556, 0.517, 0.049, steel)
    cyl(0, 0.036, 0.567, 0.489, 0.134, shell, 0.021)
    for i in range(52):
        a = 2 * pi * i / 52
        cube(0.434 * cos(a), 0.036 + 0.434 * sin(a), 0.642, 0.089, 0.019, 0.02, mod, 0.008, (0, 0, a))
    torus(0, 0.036, 0.641, 0.369, 0.021, tin)
    ball(0, 0.036, 0.695, 0.366, 0.366, 0.366, lacquer)
    group(start, 4.215, -3.56, 0.161, (0.138, 0, 0.072))
    wire([(4.085, -2.9, 0.41), (3.64, -2.26, 0.077), (2.85, -1.9, 0.091), (2.58, -0.47, 0.127)], 0.038, black)


def instrument():
    start = len(scene.objects)
    cube(0, 0.11, 1.316, 4.825, 3.25, 2.534, mod, 0.116)
    cube(0, -1.508, 1.326, 4.827, 0.223, 2.506, bone, 0.068)
    cube(0, -1.627, 1.34, 4.598, 0.083, 2.298, putty, 0.035)
    cube(-1.129, -1.701, 1.317, 2.16, 0.163, 1.915, iron, 0.113)
    cube(-1.128, -1.812, 1.317, 1.989, 0.098, 1.728, screen, 0.049)
    text(-1.135, -1.698, 2.364, 'OSCILLOSCOPE   400 MHz', 0.109, ink)
    cube(1.134, -1.671, 2.371, 2.119, 0.031, 0.137, blue, 0.018)
    for i in range(4):
        x = i * 0.53 + 0.34
        text(x, -1.695, 2.12, ['VOLTS/DIV', 'VOLTS/DIV', 'SEC/DIV', 'TRIGGER'][i], 0.098, ink)
        for j in range(3):
            z = 1.804 - j * 0.537
            cyl(x, -1.747, z, 0.213, 0.128, mod, 0.012, front)
            cyl(x, -1.863, z, 0.159, 0.227, [putty, bone, blue][j] if i < 3 else bone, 0.013, front)
            cube(x, -1.988, z + 0.09, 0.017, 0.015, 0.106, ink, 0.002)
            for k in range(13):
                a = k * 0.393 - 2.36
                cube(x + 0.232 * sin(a), -1.699, z + 0.232 * cos(a), 0.012, 0.012, 0.036, ink, 0, (0, a, 0))
        for j in range(2):
            cube(x - 0.099 + j * 0.2, -1.732, 0.337, 0.174, 0.126, 0.112, red if j + i == 0 else ash, 0.014)
    for i in range(2):
        x = 0.5 + i * 0.98
        text(x + 0.241, -1.68, 0.562, 'CH ' + str(i + 1), 0.097, ink)
        cyl(x, -1.83, 0.55, 0.134, 0.41, tin, 0.012, front)
        cyl(x, -2.045, 0.55, 0.086, 0.04, black, 0.01, front)
    wire([(0.5, -2.06, 0.55), (0.5, -2.47, 0.51), (-0.68, -2.79, 0.077),
          (-1.92, -2.95, 0.063), (-2.084, -3.42, 0.088), (-1.478, -3.483, 0.09)], 0.04, rubber)
    rod((-1.478, -3.483, 0.09), (-0.088, -3.26, 0.09), 0.09, mod)
    rod((-0.088, -3.26, 0.09), (0.413, -3.18, 0.09), 0.025, tin)
    group(start, -6.771, 2.211, 0.03, s=0.715)
    lamp((-7.55, 0.652, 1.13), (-7.55, -0.15, 0.06), 1.2, 10, '6bffc1')


def solder():
    start = len(scene.objects)
    cube(0, 0, 0.927, 2.57, 2.61, 1.845, iron, 0.087)
    cube(0, -1.298, 0.937, 2.524, 0.118, 1.773, mod, 0.03)
    cube(0, -1.366, 1.36, 2.374, 0.057, 0.697, black, 0.037)
    text(-0.324, -1.408, 1.363, '350', 0.655, hot)
    text(0.422, -1.408, 1.437, '°C', 0.224, hot)
    text(0.83, -1.405, 1.175, 'SET', 0.138, cream)
    for i in range(3):
        cube(0.432 + i * 0.242, -1.404, 1.538, 0.155, 0.034, 0.052, hot)
    text(-0.434, -1.369, 0.845, 'SOLDER   STATION', 0.141, cream)
    cyl(0.731, -1.439, 0.547, 0.384, 0.19, black, 0.037, front)
    cyl(0.731, -1.619, 0.547, 0.292, 0.304, steel, 0.034, front)
    cube(0.731, -1.779, 0.728, 0.035, 0.032, 0.143, black)
    for i in range(3):
        cyl(-0.912 + i * 0.433, -1.407, 0.486, 0.16, 0.135, black, 0.014, front)
        cyl(-0.912 + i * 0.433, -1.489, 0.488, 0.122, 0.083, [red, ash, ash][i], 0.012, front)
    for i in range(16):
        cube(-1.058 + 0.139 * i, 0.287, 1.851, 0.063, 1.396, 0.014, rubber, 0.002)
    group(start, 4.14, 0.44, 0.054, (0, 0, -0.184))
    start = len(scene.objects)
    cube(0, 0, 0.18, 1.459, 2.44, 0.322, iron, 0.053)
    cyl(0, -0.515, 0.325, 0.525, 0.122, rubber)
    for i in range(82):
        a = i * 2.3877
        r = 0.389 * random.random() ** 0.5
        torus(cos(a) * r, -0.515 + sin(a) * r, 0.435 + random.random() * 0.09, 0.078, 0.023, gold, (a, 1.6 * a, 0))
    cube(0, 0.72, 0.718, 0.657, 0.488, 0.913, mod)
    g = len(scene.objects)
    cyl(0, 0, 0.644, 0.31, 1.14, iron, 0.026)
    for i in range(8):
        torus(0, 0, 0.204 + 0.149 * i, 0.323, 0.038, steel)
    cyl(0, 0, 1.397, 0.146, 0.554, steel)
    cyl(0, 0, 2.1, 0.22, 1.214, black)
    cyl(0, 0, 2.717, 0.173, 0.383, blue)
    cyl(0, 0, 1.566, 0.242, 0.111, blue)
    for i in range(6):
        torus(0, 0, 2.845 + i * 0.055, 0.135 - i * 0.01, 0.043, rubber)
    group(g, 0, 0.018, 0.44, (0.561, -0.446, 0))
    group(start, 6.56, -0.553, 0.05, (0, 0, -0.141))
    wire([(5.17, -1.88, 2.89), (4.895, -2.065, 3.303), (5.64, -2.31, 3.19), (6.859, -1.214, 2.39), (7.567, -0.76, 0.15), (6.884, -2.654, 0.08), (4.14, -2.661, 0.09), (3.139, -1.141, 0.545)], 0.052, rubber)
    for z in [0.074, 0.87]:
        cyl(5.67, -3.45, z, 0.531, 0.09, blue, 0.016)
    for i in range(18):
        torus(5.67, -3.45, 0.13 + i * 0.042, 0.42, 0.03, tin)
    cyl(5.67, -3.45, 0.917, 0.189, 0.02, black)
    wire([(5.411, -3.757, 0.614), (5.119, -3.766, 0.32), (4.901, -4.26, 0.075), (4.64, -4.6, 0.065)], 0.018, tin)


def oscillator():
    cube(6.95, -3.68, 0.024, 1.69, 1.94, 0.044, matte, 0.02)
    for i in range(4):
        cube(6.399 + i * 0.363, -2.948, 0.053, 0.299, 0.267, 0.021, grid, 0.01)
    start = len(scene.objects)
    cube(0, 0, 0.017, 0.909, 0.466, 0.029, pcb, 0.011)
    for x in [-0.338, 0.338]:
        for y in [-0.119, 0.119]:
            wire([(x, y, 0.034), (x * 0.63, y, 0.034), (x * 0.45, y * 0.57, 0.034)], 0.008, leaf, False)
            cyl(x, y, 0.039, 0.045, 0.008, gold, 0.002)
            cyl(x, y, 0.044, 0.015, 0.004, ink, 0.001)
    for i in range(7):
        cube((i - 3) * 0.035, 0, 0.055, 0.014, 0.164, 0.014, tin, 0.002)
    cube(0, 0, 0.082, 0.264, 0.11, 0.074, black, 0.008)
    text(0, -0.154, 0.035, 'OSC 01', 0.046, cream, (0, 0, 0))
    for x in [-0.178, 0.178]:
        cube(x, 0.015, 0.055, 0.035, 0.096, 0.033, tin, 0.004)
        cube(x, 0.015, 0.064, 0.036, 0.061, 0.034, ceramic, 0.004)
    group(start, 6.91, -3.697, 0.049, (0, 0, -0.151))
    lamp((6.93, -3.54, 2.8), (6.94, -3.68, 0.07), 1.7, 43, "ffddac")


def printed_case():
    start = len(scene.objects)
    shell = mat('297c91')
    cube(0, 0, 0.028, 1.77, 1.135, 0.055, shell, 0.023)
    for edge in [-1, 1]:
        cube(0.856 * edge, 0, 0.201, 0.058, 1.135, 0.401, shell, 0.016)
        cube(0, 0.538 * edge, 0.201, 1.721, 0.059, 0.401, shell, 0.016)
        for end in [-1, 1]:
            cyl(0.714 * edge, end * 0.395, 0.17, 0.081, 0.284, shell, 0.012)
            cyl(0.714 * edge, end * 0.395, 0.315, 0.049, 0.012, brass, 0.003)
            cyl(0.714 * edge, end * 0.395, 0.323, 0.029, 0.005, ink, 0.002)
    group(start, -6.733, -2.563, 0.048, (0, 0, 0.144))
    start = len(scene.objects)
    cube(0, 0, 0.046, 1.77, 1.135, 0.092, shell, 0.03)
    for i in range(8):
        cube((i - 3.5) * 0.137, 0, 0.094, 0.05, 0.664, 0.005, ink, 0.002)
    for x in [-0.714, 0.714]:
        for y in [-0.395, 0.395]:
            cyl(x, y, 0.094, 0.056, 0.005, iron, 0.002)
    group(start, -6.89, -1.271, 0.048, (0, 0, -0.111))


def reel(x, y, z, color, axis=side):
    start = len(scene.objects)
    cyl(0, 0, 0, 1.08, 1.18, color)
    for i in range(-12, 13):
        torus(0, 0, i * 0.046, 1.072, 0.029, color)
    for i in [-1, 1]:
        cyl(0, 0, i * 0.601, 1.22, 0.104, iron)
        cyl(0, 0, i * 0.656, 0.43, 0.046, bone)
        cyl(0, 0, i * 0.684, 0.26, 0.041, black)
        for j in range(16):
            a = j * pi / 8
            cyl(0.993 * sin(a), 0.993 * cos(a), i * 0.658, 0.071, 0.016, black, 0.01)
    group(start, x, y, z, axis)


def rail(x, y, z, l, rotation=None):
    start = len(scene.objects)
    cube(0, 0, 0, 0.29, 0.29, l, iron, 0.015)
    for i in [-1, 1]:
        cube(0.142 * i, 0, 0, 0.01, 0.064, l, black, 0)
        cube(0, 0.142 * i, 0, 0.064, 0.01, l, black, 0)
    group(start, x, y, z, rotation)


def printer():
    start = len(scene.objects)
    anodised = mat('222d35', 0.66, 0.25)
    plate = mat('b99159', 0.46, 0.49)
    grain(plate, 107, 0.014)
    lamp((1.65, -4.5, 4.3), (0, -1, 1.45), 3.4, 122 if night else 180, 'cadfff')
    cube(0, -0.21, 0.354, 4.789, 4.434, 0.443, anodised, 0.082)
    for x in [-2.053, 2.053]:
        for y in [-2.08, 1.69]:
            cyl(x, y, 0.08, 0.21, 0.153, rubber, 0.022)
        for i in range(6):
            cube(x + (i - 2.5) * 0.077, -2.43, 0.357, 0.035, 0.027, 0.252, black, 0.004)
    carriage = []
    for x in [-2.42, 2.42]:
        rail(x, 0, 3.036, 5.88)
        rail(x, 0, 0.318, 4.08, front)
        cyl(x, -0.296, 2.964, 0.063, 5.36, steel)
        cyl(x * 0.913, -0.281, 3.23, 0.046, 4.983, tin)
        cyl(x * 0.913, -0.281, 1.094, 0.104, 0.214, steel, 0.011)
        cube(x * 0.954, -0.273, 5.726, 0.617, 0.32, 0.191, anodised, 0.025)
        cube(x, -0.295, 0.742, 0.44, 0.465, 0.581, mod)
        cube(x, -0.287, 5.723, 0.421, 0.393, 0.37, orange)
        carriage.append(cube(x, -0.31, 2.775, 0.536, 0.614, 0.744, orange))
        carriage.append(cyl(x, -0.64, 2.763, 0.141, 0.117, iron, 0.015, front))
        carriage.append(cyl(x, -0.701, 2.763, 0.063, 0.024, tin, 0.006, front))
        cube(x, -0.391, 0.729, 0.522, 0.462, 0.611, anodised, 0.027)
        for z in [0.469, 0.991]:
            cube(x, -0.395, z, 0.544, 0.477, 0.074, steel, 0.014)
        for z in [2.54, 3.01, 5.72]:
            screw = cyl(x, -0.628, z, 0.08, 0.09, steel, 0.012, front)
            if z < 5:
                carriage.append(screw)
    for z in [0.313, 5.98]:
        rail(0, 0, z, 5.126, side)
    cube(0, -0.03, 5.842, 4.169, 0.073, 0.052, lights, 0.006)
    cube(0, -0.159, 5.987, 4.912, 0.034, 0.044, mod, 0.002)
    lamp((0, -0.168, 5.636), (0, -1.67, 0.65), 2, 240, '94fcff')
    for x in [-1.5, 1.5]:
        cyl(x, -0.212, 0.62, 0.078, 4.722, tin, 0.01, front)
        for y in [-2.312, 1.819]:
            cube(x, y, 0.583, 0.364, 0.252, 0.291, anodised, 0.021)
    cube(0, -0.161, 0.653, 0.133, 4.559, 0.089, rubber)
    bed_start = len(scene.objects)
    cube(0, -0.495, 0.848, 4.215, 4.211, 0.197, anodised)
    cube(0, -0.495, 0.956, 4.338, 4.338, 0.048, steel, 0.012)
    cube(0, -0.495, 1.004, 4.334, 4.334, 0.048, plate, 0.017)
    for i in [-1, 1]:
        cube(i * 1.125, -2.728, 0.998, 0.568, 0.182, 0.047, plate, 0.029)
        for j in [-1, 1]:
            y = -0.495 + j * 1.87
            cyl(i * 1.87, y, 1.03, 0.085, 0.026, tin, 0.004)
            cyl(i * 1.87, y, 1.044, 0.038, 0.005, ink, 0)
            cyl(i * 1.87, y, 0.711, 0.157, 0.094, rubber, 0.011)
    bed = group(bed_start, 0, 0, 0)
    cube(0, -2.505, 0.392, 3.118, 0.557, 0.731, anodised, 0.068)
    cube(-0.328, -2.79, 0.4, 1.888, 0.027, 0.513, black)
    text(-0.327, -2.826, 0.498, 'PLA    210 / 60', 0.174, light)
    cube(-0.327, -2.83, 0.297, 1.613, 0.022, 0.044, slate, 0.004)
    progress = cube(-0.64, -2.85, 0.297, 0.982, 0.022, 0.044, light, 0.004)
    cyl(1.025, -2.831, 0.362, 0.274, 0.092, orange, 0.014, front)
    cyl(1.025, -2.88, 0.362, 0.237, 0.316, black, 0.018, front)
    rails = len(scene.objects)
    for z in [2.642, 2.885]:
        cube(0, -0.637, z, 4.813, 0.145, 0.043, rubber, 0.008)
    for z in [2.512, 2.997]:
        cyl(0, -0.715, z, 0.063, 5.18, tin, 0.01, side)
    rail(0, -0.435, 2.777, 5.162, side)
    carriage.append(group(rails, 0, 0, 0))
    tool = len(scene.objects)
    x = 0.629
    cube(x, -0.937, 2.818, 1.104, 0.817, 1.138, anodised, 0.036)
    cube(x, -0.937, 3.422, 0.773, 0.668, 0.282, orange)
    cyl(x, -1.424, 2.833, 0.464, 0.164, iron, 0.027, front)
    for i in range(7):
        a = i * 2 * pi / 7
        cube(x + 0.28 * sin(a), -1.506, 2.833 + 0.28 * cos(a), 0.164, 0.064, 0.329, mod, 0.04, (0, a + 0.491, 0))
    for r in [0.227, 0.334, 0.445]:
        torus(x, -1.577, 2.833, r, 0.014, steel, front)
    for sign in [-1, 1]:
        for direction in [-1, 1]:
            sx = x + sign * 0.447
            sz = 2.833 + direction * 0.444
            cyl(sx, -1.472, sz, 0.055, 0.241, steel, 0.007, front)
            rod((sx, -1.578, sz), (x + sign * 0.113, -1.578, 2.833 + direction * 0.113), 0.014, steel)
    torus(x, -1.536, 2.833, 0.44, 0.017, ash, front)
    cyl(x, -1.547, 2.833, 0.148, 0.062, ink, 0.012, front)
    for z in [2.075, 2.152, 2.229]:
        cube(x, -1.063, z, 0.497, 0.508, 0.045, steel, 0.008)
    cube(x, -1.063, 1.994, 0.421, 0.429, 0.135, rubber, 0.019)
    cyl(x, -1.063, 1.823, 0.047, 0.22, brass, 0.007, None, 0.146)
    cyl(x, -0.912, 3.596, 0.107, 0.157, steel, 0.016)
    cyl(x, -0.912, 3.681, 0.119, 0.056, blue, 0.01)
    head = group(tool, 0, 0, 0)
    feed = wire([(x, -0.912, 3.681), (0.765, -0.69, 5.05), (1.846, 0.28, 6.839), (3.371, 0.852, 6.473), (4.067, 1.336, 2.748)], 0.041, cream)
    loom = wire([(x - 0.217, -0.725, 3.498), (0.043, -0.702, 4.075), (-1.782, -0.614, 3.889), (-2.618, -0.497, 2.907), (-2.726, 0.067, 0.787)], 0.093, rubber)
    enclosure = len(scene.objects)
    cube(0.1, -1.178, 1.064, 2.146, 1.554, 0.071, teal, 0.026)
    for sign in [-1, 1]:
        cube(0.1 + sign * 1.026, -1.178, 1.387, 0.098, 1.565, 0.653, teal, 0.015)
        cube(0.1, -1.178 + sign * 0.746, 1.209, 2.147, 0.08, 0.324, teal, 0.01)
        for y in [-1.777, -0.571]:
            torus(0.1 + sign * 0.885, y, 1.652, 0.071, 0.046, teal)
    for i in range(12):
        cube(-0.832 + i * 0.169, -1.925, 1.529, 0.085, 0.081, 0.359, teal, 0.012)
    if args.print_frames:
        case = list(scene.objects)[enclosure:]
        for part in case:
            part.parent = bed
        animate_printer(carriage, head, feed, loom, bed, case, progress)
    group(start, -2.094, 0.944, 0, (0, 0, -0.047))


def animate_printer(carriage, head, feed, loom, bed, case, progress):
    bpy.context.view_layer.update()
    mounts = [(obj, obj.location.z) for obj in carriage]
    bends = []
    for cable in [feed, loom]:
        for point, weight in zip(cable.data.splines[0].bezier_points, [1, .63, .18]):
            point.handle_left_type = point.handle_right_type = 'FREE'
            bends.append((point, point.co.copy(), point.handle_left.copy(), point.handle_right.copy(), weight))
    layers = []
    for part in case:
        bottom = min(p[2] for p in part.bound_box)
        top = max(p[2] for p in part.bound_box)
        layers.append((part, part.location.z + bottom, top - bottom, bottom))
    scene.render.fps = 12
    side_frames = 18
    print_frames = 16 * 4 * side_frames
    park_frames = 4 * scene.render.fps
    scene.frame_end = print_frames + park_frames
    for frame in range(1, scene.frame_end + 1):
        t = min(1, frame / print_frames)
        corner = (min(frame - 1, print_frames) / side_frames) % 4
        x = max(-1, min(1, 1 - 2 * abs(corner - 1.5)))
        y = max(-1, min(1, 1 - 2 * abs(corner - 2.5)))
        park = max(0, (frame - print_frames) / park_frames)
        height = 1.032 + .681 * t
        dx = .1 + x * 1.026 - .629 - .65 * park
        dz = height - 1.713 + .86 * park
        head.location = (dx, 0, dz)
        bed.location.y = .115 - .746 * y - 1.54 * park
        progress.scale.x = 1.64 * t
        progress.location.x = -1.133 + .806 * t
        progress.keyframe_insert("scale", frame=frame)
        for obj, z in mounts:
            obj.location.z = z + dz
            obj.keyframe_insert("location", frame=frame)
        for obj in [head, bed, progress]:
            obj.keyframe_insert("location", frame=frame)
        for point, origin, left, right, weight in bends:
            shift = Vector((dx, 0, dz)) * weight
            point.co = origin + shift
            point.handle_left = left + shift
            point.handle_right = right + shift
            for field in ['co', 'handle_left', 'handle_right']:
                point.keyframe_insert(field, frame=frame)
        for part, base, size, bottom in layers:
            part.hide_render = height < base
            part.keyframe_insert("hide_render", frame=frame)
            part.scale.z = max(.001, min(1, (height - base) / size))
            part.location.z = base - bottom * part.scale.z
            part.keyframe_insert("location", frame=frame)
            part.keyframe_insert("scale", frame=frame)


def print_cabinet():
    unit = len(scene.objects)
    cube(0, 0, -0.133, 6.04, 4.562, 0.266, wood, 0.041)
    cube(0, 0, -0.272, 5.914, 4.391, 0.098, ink, 0.023)
    cube(0, 2.068, -2.845, 5.825, 0.137, 5.098, iron)
    for x in [-2.819, 2.819]:
        cube(x, 0, -2.816, 0.137, 4.247, 5.063, slate, 0.026)
        for y in [-1.86, 1.86]:
            cube(0.918 * x, y, -5.484, 0.401, 0.428, 0.361, steel)
            cyl(0.918 * x, y, -5.851, 0.31, 0.331, rubber, 0.027, side)
            cyl(0.918 * x, y, -5.851, 0.151, 0.343, iron, 0.017, side)
    for z in [-2.786, -5.304]:
        cube(0, 0, z, 5.643, 4.247, 0.152, iron)
    for i in range(3):
        z = -0.738 - 0.784 * i
        cube(0, 0, z, 5.414, 4.158, 0.726, mod, 0.037)
        cube(0, -2.086, z + 0.116, 4.735, 0.097, 0.239, ink, 0.021)
        cube(0, -2.149, z + 0.201, 4.776, 0.137, 0.07, steel, 0.012)
        cube(2.515, -2.086, z + 0.116, 0.104, 0.024, 0.24, orange, 0.008)
    spares = len(scene.objects)
    for i, colour in enumerate([orange, cream, teal, blue]):
        reel(-2.292 + i * 1.528, -1.084, 1.226, colour)
    group(spares, 0, 0, -5.228, s=0.873)
    printer_group = len(scene.objects)
    printer()
    reel(1.934, 1.962, 1.657, teal, (0, pi / 2, -0.439))
    cube(1.93, 2.029, 0.105, 1.976, 2.75, 0.183, iron)
    for x in [1.192, 2.71]:
        rod((x, 0.998, 0.196), (x, 1.999, 1.661), 0.079, mod)
        rod((x, 2.998, 0.196), (x, 1.999, 1.661), 0.079, mod)
    cyl(1.933, 1.999, 1.661, 0.117, 2.083, tin, 0.02, side)
    group(printer_group, 0.659, -0.382, 0.002, s=0.693)
    group(unit, -11.334, 1.441, -0.649, (0, 0, 0.391))


def tools(x, y, z):
    cube(x, y, z, 9.818, 0.156, 3.962, slate, 0.075)
    for i in range(28):
        for j in range(11):
            cube(x - 4.59 + i * 0.34, y - 0.08, z - 1.7 + 0.34 * j, 0.061, 0.021, 0.117, rubber, 0.012)
    for edge_x in [-4.684, 4.684]:
        for edge_z in [-1.792, 1.792]:
            cyl(x + edge_x, y - 0.094, z + edge_z, 0.067, 0.042, tin, 0.006, front)
    for i, colour in enumerate([orange, orange, blue, blue, teal, teal]):
        xx = x - 4.298 + i * 0.533
        length = 1.429 - 0.095 * i
        r = 0.197 - i * 0.012
        yy = y - 0.366
        cyl(xx, yy, z - length / 2, 0.048 - i * 0.004, length, tin, 0.006)
        cyl(xx, yy, z - length, 0.023, 0.182, mod, 0.006)
        cyl(xx, yy, z + 0.151, r * 0.63, 0.327, black, 0.02)
        cyl(xx, yy, z + 0.31, r * 1.04, 0.141, colour, 0.033)
        cyl(xx, yy, z + 0.854, r * 0.7, 1.044, rubber, 0.042, None, r)
        for j in range(6):
            a = pi * j / 3
            cyl(xx + cos(a) * r * 0.836, yy + sin(a) * r * 0.836, z + 0.983, 0.036, 0.532, colour, 0.017)
        cyl(xx, yy, z + 1.436, r, 0.137, colour, 0.043)
    cube(x - 2.977, y - 0.373, z + 0.11, 3.397, 0.581, 0.162, iron)
    cube(x - 2.977, y - 0.672, z + 0.151, 3.382, 0.026, 0.039, ash)
    for i, colour in enumerate([steel, iron, tin, steel]):
        xx = x - 0.784 + 0.414 * i
        yy = y - 0.328
        cube(xx, yy, z + 0.677, 0.106, 0.079, 0.477, colour, 0.028)
        for sign in [-1, 1]:
            cube(xx + sign * 0.048, yy, z + 0.143, 0.049, 0.078, 0.694, colour, 0.011, (0, -sign * 0.061, 0))
            offset = 0.125 if i in [1, 2] else 0
            start = (xx + sign * 0.067, yy, z - 0.193)
            elbow = (xx + sign * 0.073, yy, z - 0.512)
            rod(start, elbow, 0.024, colour)
            rod(elbow, (xx + sign * 0.081 + offset, yy, z - 0.742 + 0.03 * i), 0.013, tin)
    cube(x - 0.159, y - 0.198, z + 0.583, 1.848, 0.206, 0.195, black)
    cube(x - 0.159, y - 0.291, z + 0.666, 1.848, 0.018, 0.026, steel, 0.006)
    cutter = x + 3.986
    cube(cutter, y - 0.152, z, 0.71, 0.163, 0.411, rubber, 0.032)
    cube(cutter, y - 0.375, z, 0.453, 0.27, 2.286, mat('edac1a'), 0.087)
    cube(cutter, y - 0.373, z + 1.107, 0.408, 0.247, 0.293, steel, 0.031)
    cube(cutter, y - 0.373, z - 1.146, 0.457, 0.284, 0.288, ink)
    cube(cutter + 0.047, y - 0.514, z + 0.249, 0.169, 0.043, 1.657, iron)
    for j in range(4):
        cube(cutter + 0.047, y - 0.563, z - 0.517 + 0.077 * j, 0.259, 0.097, 0.062, rubber, 0.013)
    for i, colour in enumerate([red, blue]):
        xx = x + 1.527 + i * 1.243
        yy = y - 0.408
        length = 1.326 if i == 0 else 1.749
        width = 0.409 if i == 0 else 0.307
        pivot = z + (0.313 if i == 0 else 0.529)
        for sign in [-1, 1]:
            cyl(xx + sign * 0.226, yy + 0.107, pivot - 0.103, 0.053, 0.489, steel, 0.009, front)
            rod((xx, yy, pivot), (xx + sign * 0.252, yy, pivot - 0.392), 0.077, iron)
            grip = [(xx + sign * 0.224, yy, pivot - 0.334), (xx + sign * width, yy, pivot - length * 0.6),
                    (xx + sign * (width - 0.044), yy, pivot - length)]
            wire(grip, 0.114, colour)
            ball(*grip[-1], 0.114, 0.114, 0.098, colour)
            cyl(*grip[0], 0.139, 0.104, ink, 0.024, (0, -0.391 * sign, 0))
            if i == 1:
                cyl(xx + sign * 0.088, yy, pivot + 0.528, 0.121, 0.881, tin, 0.015, (0, -sign * 0.119, 0), 0.022)
            else:
                cyl(xx + sign * 0.13, yy, pivot + 0.263, 0.153, 0.396, iron, 0.024, (0, sign * 0.153, 0), 0.122)
                tip = (xx + sign * 0.086, yy, pivot + 0.503)
                rod((xx + sign * 0.236, yy, pivot + 0.354), tip, 0.074, mod)
                rod((xx + sign * 0.028, yy - 0.12, pivot + 0.19), (tip[0], yy - 0.105, tip[2]), 0.037, tin)
                wire([(xx, yy, pivot - 0.289), (xx + sign * 0.121, yy, pivot - 0.583),
                      (xx + sign * 0.245, yy, pivot - 0.559)], 0.021, steel)
        cyl(xx, yy, pivot, 0.247, 0.234, iron, 0.026, front)
        cyl(xx, yy - 0.126, pivot, 0.115, 0.038, tin, 0.013, front)
        cyl(xx, yy - 0.151, pivot, 0.052, 0.021, ink, 0.006, front)


def magnifier():
    body = mat('c8d0ce', 0.37, 0.32)
    rim = mat('303a40', 0.59, 0.28)
    lens = mat('dcf9fb', 0, 0.056)
    surface = lens.node_tree.nodes.get('Principled BSDF')
    surface.inputs['Transmission Weight'].default_value = 1
    surface.inputs['IOR'].default_value = 1.48
    cube(0.761, 3.788, 0.111, 0.854, 0.945, 0.178, ink)
    cube(0.761, 4.702, -0.25, 0.854, 0.142, 0.881, iron)
    cube(0.761, 4.212, -0.633, 0.854, 1.087, 0.139, iron)
    cyl(0.761, 3.812, 0.392, 0.237, 0.511, rim, 0.036)
    base = Vector((0.761, 3.812, 0.747))
    elbow = Vector((2.137, 2.184, 5.579))
    hinge = Vector((1.242, 0.027, 4.334))
    for lower, upper in [(base, elbow), (elbow, hinge)]:
        axis = (upper - lower).normalized()
        offset = axis.cross(Vector((0, 1, 0))).normalized()
        for sign in [-1, 1]:
            shift = offset * 0.163 * sign
            rod(lower + shift, upper + shift, 0.068, body)
        wire([lower.lerp(upper, 0.23 + j * 0.0038) + offset * (0.051 * cos(j * 0.967)) +
              Vector((0, -0.085 + 0.047 * sin(j * 0.967), 0)) for j in range(138)], 0.018, steel, False)
    for pivot in [base, elbow, hinge]:
        cyl(*pivot, 0.234, 0.358, rim, 0.024, front)
        cyl(*(pivot + Vector((0, -0.19, 0))), 0.124, 0.051, steel, 0.013, front)
        cyl(*(pivot + Vector((0, -0.229, 0))), 0.056, 0.038, black, 0.01, front)
    wire([(0.755, 3.81, 0.56), (0.73, 3.611, 1.229), (1.823, 2.35, 5.169),
          (2.126, 2.006, 5.843), (1.899, 1.792, 5.79), (1.209, 0.034, 4.343)], 0.033, rubber)
    head = len(scene.objects)
    ball(0, 0, 0, 1.117, 1.117, 0.111, lens)
    torus(0, 0, 0, 1.107, 0.048, rim)
    torus(0, 0, 0, 1.256, 0.133, body)
    torus(0, 0, 0.083, 1.359, 0.022, steel)
    torus(0, 0, -0.112, 1.241, 0.053, lights)
    cube(0, 1.41, 0, 0.481, 0.359, 0.246, rim, 0.06)
    cube(0, -1.434, 0, 0.65, 0.296, 0.192, body, 0.071)
    cube(0, -1.421, 0.117, 0.306, 0.136, 0.061, ink, 0.022)
    group(head, 1.191, -0.748, 3.287, (0.931, 0.042, -0.034), 0.864)
    ring = lamp((1.138, 0.088, 2.385), (1.126, -1.789, 0.037), 1.767, 38 if night else 63, 'e4fcff')
    ring.visible_transmission = False
    ring.visible_glossy = False


def calipers():
    start = len(scene.objects)
    opening = 42.6
    cube(117.5, 0, 3.05, 235, 16, 4.0, steel, 0.35)
    cube(235 + opening / 2, 0, 3, opening, 3.4, 2, tin, 0.22)
    for i in range(0, 161, 2):
        cube(16 + i, 3, 5.12, 0.54, 8 if i % 10 == 0 else 4, 0.2, ink, 0)
    for x, direction in [(16, -1), (16 + opening, 1)]:
        outline = [(0, -48), (3, -48), (14, -21), (14, 10), (6, 26), (4, 26), (4, 10), (0, 8)]
        vertices = [(x + direction * u, v, h) for h in [0, 6] for u, v in outline]
        mesh = bpy.data.meshes.new('Jaw')
        faces = [tuple(range(7, -1, -1)), tuple(range(8, 16))]
        for i in range(8):
            j = (i + 1) % 8
            faces.append((i, j, j + 8, i + 8))
        if direction == 1:
            faces = [face[::-1] for face in faces]
        mesh.from_pydata(vertices, [], faces)
        jaw = bpy.data.objects.new('Jaw', mesh)
        scene.collection.objects.link(jaw)
        add(jaw, tin, 0.37)
    centre = opening + 35
    cube(centre, 0, 9, 57, 31, 10, black, 2)
    cube(centre, 2.9, 14.4, 44, 16.7, 1.4, bone, 0.57)
    text(centre, 3, 15.3, f'{opening:.2f}', 12, black, (0, 0, 0))
    for i, colour in enumerate([red, teal, orange]):
        cube(centre - 13 + i * 13, -9.6, 14.5, 9, 5, 2, colour, 0.76)
    cyl(centre + 13, -18, 6, 5, 9.6, steel, 0.4, side)
    cyl(centre - 8, 17, 6, 3.3, 5, tin, 0.4, front)
    group(start, -6.659, -4.729, 0.046, (0, 0, 0.273), 0.226 / 19)


def ethernet_port(x, y, z, active):
    cube(x, y, z, 0.336, 0.139, 0.259, tin, 0.016)
    cube(x, y - 0.073, z - 0.016, 0.272, 0.028, 0.158, black, 0.005)
    cube(x, y - 0.073, z + 0.069, 0.114, 0.028, 0.045, black, 0.003)
    for side in [-1, 1]:
        cube(x + side * 0.117, y - 0.072, z + 0.085, 0.051, 0.021, 0.027, lime if active else ash, 0.002)


def access_point():
    shell = mat('e9e9e6', 0.07, 0.38)
    cyl(0, 0, 0.056, 1.076, 0.11, rubber, 0.04)
    cyl(0, 0, 0.176, 1.206, 0.208, putty, 0.068, r2=1.464)
    cyl(0, 0, 0.294, 1.445, 0.051, mod, 0.024)
    cyl(0, 0, 0.402, 1.472, 0.199, shell, 0.105, r2=1.412)
    cyl(0, 0, 0.536, 1.398, 0.133, shell, 0.083, r2=1.061)
    cyl(0, 0, 0.624, 1.097, 0.076, shell, 0.057, r2=0.688)
    cyl(0, 0, 0.662, 0.656, 0.034, slate, 0.019)
    torus(0, 0, 0.683, 0.611, 0.039, mat('18baff', emit=4))
    cyl(0, 0, 0.684, 0.561, 0.039, shell, 0.03)
    cube(0, 1.205, 0.155, 0.413, 0.27, 0.253, ink, 0.022)
    cube(0, 1.372, 0.155, 0.221, 0.254, 0.185, orange, 0.016)


def gateway():
    aluminium = mat('363f47', 0.72, 0.36)
    for x in [-1.347, 1.347]:
        for y in [0.179, 1.711]:
            cyl(x, y, 0.034, 0.101, 0.068, rubber, 0.012)
    cube(0, 0.929, 0.342, 3.41, 1.858, 0.548, aluminium, 0.048)
    for i in range(25):
        cube(-1.571 + 0.131 * i, 0.936, 0.689, 0.057, 1.777, 0.205, aluminium, 0.017)
    cube(0, -0.009, 0.342, 3.388, 0.072, 0.501, ink, 0.018)
    for x in [-1.624, 1.624]:
        cyl(x, -0.049, 0.345, 0.034, 0.013, steel, 0.005, front)
    cube(-1.156, -0.049, 0.344, 0.681, 0.043, 0.359, screen, 0.033)
    text(-1.156, -0.076, 0.385, '2.5G', 0.169, light)
    for j, height in enumerate([3, 5, 2, 1, 3, 1, 4, 6, 2, 2, 4, 3]):
        cube(-1.419 + j * 0.048, -0.072, 0.211 + height * 0.008, 0.029, 0.006, height * 0.016, light, 0)
    for x in [-0.493, -0.089]:
        cube(x, -0.052, 0.334, 0.378, 0.123, 0.224, steel, 0.009)
        cube(x, -0.119, 0.334, 0.318, 0.028, 0.158, black, 0.004)
        cube(x, -0.134, 0.311, 0.235, 0.016, 0.021, brass, 0.002)
    for i in range(4):
        ethernet_port(0.328 + i * 0.349, -0.048, 0.322, i == 3)
    cube(1.375, -0.256, 0.312, 0.211, 0.32, 0.193, cream, 0.016)


def network_bench():
    cube(-9.51, 0.72, 0.449, 8.814, 6.46, 0.208, wood)
    for y in [-2, 3.2]:
        cube(-13.39, y, -3.18, 0.254, 0.23, 7.19, iron)
    cube(-9.51, -2.501, 0.433, 8.814, 0.06, 0.241, edge)
    cube(-9.38, 3.787, 0.864, 8.49, 0.197, 0.661, bone)
    for x in (-9.217, -7.969):
        cube(x, 3.422, 0.97, 0.945, 0.832, 0.759, black, 0.074)
    start = len(scene.objects)
    access_point()
    group(start, -11.586, 1.18, 0.555)
    start = len(scene.objects)
    gateway()
    group(start, -7.431, 0.425, 1.124)
    cube(-7.431, 1.311, 0.843, 3.819, 2.256, 0.562, mod)
    for i in range(8):
        ethernet_port(-8.927 + i * 0.411, 0.172, 0.832, i in (2, 4, 6))
    for i, colour in [(2, orange), (4, blue), (6, cream)]:
        x = -8.927 + i * 0.411
        cube(x, -0.053, 0.849, 0.21, 0.367, 0.203, colour)
    wire([(-8.105, -0.18, 0.848), (-8.136, -0.75, 0.683), (-8.92, -1.212, 0.628),
          (-9.634, -0.69, 0.626), (-9.719, 1.546, 0.661), (-10.149, 2.635, 0.694),
          (-11.401, 2.924, 0.71), (-11.586, 2.608, 0.71)], 0.061, orange)
    wire([(-6.461, -0.18, 0.848), (-6.369, -0.894, 0.748), (-5.858, -1.003, 0.802),
          (-5.691, -0.654, 1.201), (-5.982, -0.356, 1.436), (-6.056, 0.032, 1.436)], 0.059, cream)
    for i in range(4):
        torus(-11.814 + 0.08 * i, -0.814 - i * 0.109, 0.626 + 0.087 * i, 0.775, 0.045, blue)
    wire([(-11.059, -1.263, 0.912), (-10.388, -2.312, 0.669), (-10.731, -2.596, 0.293),
          (-10.615, -2.684, -1.58), (-9.59, -2.793, -2.839), (-8.317, -2.763, -1.642),
          (-8.014, -2.691, 0.483), (-7.237, -2.183, 0.633), (-7.105, -1.29, 0.615),
          (-7.283, -0.18, 0.849)], 0.057, blue)
    wire([(-9.217, 3.072, 0.944), (-9.44, 2.761, 0.784), (-8.442, 2.626, 0.835),
          (-8.332, 2.379, 0.835)], 0.041, rubber)
    wire([(-7.969, 3.072, 0.944), (-7.539, 2.682, 1.038), (-6.999, 2.582, 1.415),
          (-6.982, 2.246, 1.445)], 0.041, rubber)
    lamp((-9, 0, 5), (-9, 0, 0), 3, 199 if night else 350, 'ffc694')


def bench_supply():
    start = len(scene.objects)
    for i, label in enumerate(["DC POWER SUPPLY", "FUNCTION GENERATOR"]):
        z = 0.864 + 1.696 * i
        cube(0, 0, z, 4.657, 3.12, 1.586, mod, 0.117)
        cube(0, -1.519, z, 4.681, 0.232, 1.576, bone, 0.06)
        cube(0, -1.633, z, 4.519, 0.091, 1.437, putty, 0.032)
        cube(-0.914, -1.709, z + 0.05, 2.374, 0.081, 0.848, black)
        text(-0.933, -1.76, z + 0.18, [" 3.300 V", "1.000 MHz"][i], 0.331, light)
        text(-0.932, -1.76, z - 0.169, [" 0.125 A", "SINE  1 Vpp"][i], 0.219, warm)
        text(-0.902, -1.711, z + 0.592, label, 0.151, ink)
        for j in range(4):
            for k in range(3):
                cube(0.537 + j * 0.245, -1.714, z + 0.44 - k * 0.201, 0.191, 0.149, 0.144, blue if not j else ash)
        for j in range(3):
            x = 0.661 + j * 0.513
            cyl(x, -1.759, z - 0.393, 0.166, 0.18, tin if i else [black, green, red][j], 0.012, front)
            cyl(x, -1.855, z - 0.393, 0.076, 0.052, black, 0.006, front)
        cyl(1.771, -1.761, z + 0.274, 0.329, 0.291, iron, 0.018, front)
        cyl(1.771, -1.924, z + 0.274, 0.298, 0.064, steel, 0.012, front)
        cube(-1.871, -1.742, z - 0.533, 0.31, 0.188, 0.142, blue)
        for j in range(14):
            cube(2.334, -0.714 + j * 0.135, z, 0.025, 0.057, 0.882, black, 0.008)
    group(start, -2.552, 2.375, 0, s=0.898)


def prototype():
    start = len(scene.objects)
    mask = mat('035749', 0.21, 0.37)
    trace = mat('28886c', 0.37, 0.29)
    package = mat('202527', 0.1, 0.39)
    cube(0, 0, 0.126, 3.326, 2.424, 0.062, mask, 0.026)
    for x in [-1.506, 1.506]:
        for y in [-1.056, 1.056]:
            cyl(x, y, 0.085, 0.104, 0.02, rubber, 0.006)
            cyl(x, y, 0.163, 0.087, 0.012, brass, 0.002)
            cyl(x, y, 0.176, 0.05, 0.018, steel, 0.004)
            cube(x, y, 0.186, 0.067, 0.013, 0.004, ink, 0, (0, 0, 0.56))
    for i in range(12):
        y = -0.247 + 0.043 * i
        wire([(-0.384, y, 0.158), (-0.731, y, 0.158), (-1.029, y * 1.97, 0.158),
              (-1.457, y * 1.97, 0.158)], 0.009, trace, False)
        for sign in [-1, 1]:
            x = -0.427 + 0.051 * i
            wire([(x, sign * 0.216, 0.158), (x, sign * 0.449, 0.158),
                  (x * 1.63, sign * 0.706, 0.158), (x * 1.63, sign * 0.991, 0.158)], 0.008, trace, False)
            wire([(0.105, y, 0.158), (0.316, y, 0.158), (0.529, y + sign * 0.24, 0.158),
                  (1.157, y + sign * 0.24, 0.158)], 0.007, trace, False)
    cube(-0.164, 0, 0.186, 0.842, 0.842, 0.054, matte, 0.015)
    cube(-0.164, 0, 0.242, 0.747, 0.747, 0.092, package, 0.021)
    cyl(-0.454, -0.29, 0.289, 0.027, 0.005, ash, 0.001)
    for i in range(3):
        cube(-0.161, 0.08 - 0.08 * i, 0.289, 0.35 - i * 0.057, 0.02, 0.004, ash, 0)
    for x in [0.607, 1.041]:
        for y in [-0.304, 0.304]:
            cube(x, y, 0.208, 0.363, 0.508, 0.093, package, 0.011)
            cyl(x - 0.122, y - 0.189, 0.256, 0.017, 0.004, ash, 0)
            for i in range(5):
                cube(x - 0.143 + i * 0.071, y + 0.273, 0.17, 0.052, 0.033, 0.028, ceramic, 0.003)
    for i in range(3):
        x = -0.856 + i * 0.337
        cube(x, 0.84, 0.24, 0.232, 0.236, 0.167, mod, 0.01)
        text(x, 0.84, 0.324, '2R2', 0.086, ash, (0, 0, 0))
        cyl(x, 0.578, 0.265, 0.099, 0.216, navy, 0.008)
        cyl(x, 0.578, 0.377, 0.093, 0.016, tin, 0.004)
        cube(x, 0.578, 0.387, 0.127, 0.013, 0.004, mod, 0)
    for i in range(9):
        for x in [-1.16, -0.674, 0.327, 1.311]:
            y = -0.46 + 0.119 * i
            cube(x, y, 0.177, 0.082, 0.056, 0.036, tin, 0.004)
            cube(x, y, 0.184, 0.05, 0.059, 0.045, black if i % 3 else ceramic, 0.003)
    chip(-0.905, -0.154, 0.462, 0.462, scale=0.661, z=0.054)
    cube(-0.902, 0.264, 0.198, 0.251, 0.14, 0.082, steel, 0.027)
    for i in range(16):
        x = 0.113 + 0.078 * i
        for y in [0.904, 0.988]:
            cube(x, y, 0.199, 0.08, 0.08, 0.085, black, 0.002)
            cube(x, y, 0.301, 0.022, 0.022, 0.151, brass, 0.003)
    for i in range(2):
        x = 0.735 + i * 0.337
        cube(x, -0.761, 0.196, 0.221, 0.219, 0.078, tin, 0.012)
        cyl(x, -0.761, 0.269, 0.074, 0.079, red if i else black, 0.009)
    for i, colour in enumerate([lime, light, ink, warm]):
        cube(1.487, 0.043 + i * 0.148, 0.183, 0.088, 0.067, 0.054, colour, 0.008)
    text(0.46, -1.042, 0.16, 'REV A', 0.099, cream, (0, 0, 0))
    for i in range(5):
        cyl(0.737 + i * 0.128, -1.056, 0.165, 0.038, 0.012, gold, 0.002)
    cube(-1.025, -1.013, 0.216, 0.62, 0.254, 0.116, cream, 0.012)
    cube(-1.025, -1.115, 0.269, 0.552, 0.106, 0.063, ink, 0.008)
    for i in range(15):
        x = -1.284 + i * 0.037
        cube(x, -0.855, 0.177, 0.018, 0.128, 0.032, brass, 0.002)
        wire([(x, -0.823, 0.16), (x, -0.734, 0.16), (x + 0.23, -0.553, 0.16),
              (x + 0.467, -0.553, 0.16)], 0.008, trace, False)
    for x, width, height, depth, colour in [(-0.373, 0.442, 0.204, 0.447, royal),
                                             (0.091, 0.307, 0.125, 0.27, iron)]:
        z = 0.155 + height / 2
        cube(x, -1.254 + depth / 2, z, width, depth, height, tin, 0.022)
        cube(x, -1.258, z, width - 0.061, 0.016, height - 0.051, rubber, 0.008)
        cube(x, -1.274, z, width - 0.115, 0.023, 0.035, colour, 0.006)
    for i in range(8):
        x = -0.364 + 0.096 * i
        cube(x, -0.498, 0.174, 0.047, 0.104, 0.029, tin, 0.005)
        cube(x, -0.498, 0.188, 0.045, 0.061, 0.032, ceramic, 0.004)
    chip(0.102, -0.756, 0.33, 0.32, scale=0.691, z=0.066)
    for x in [-0.451, -0.293]:
        cube(x, -1.086, 0.36, 0.054, 0.085, 0.007, mod, 0.002)
    text(0.758, 0.731, 0.161, 'GPIO', 0.11, cream, (0, 0, 0))
    text(-1.353, 0.654, 0.16, '5V', 0.132, cream, (0, 0, 0))
    cube(-1.252, 0.916, 0.289, 0.419, 0.331, 0.262, blue, 0.019)
    power = []
    for x in [-1.344, -1.16]:
        cyl(x, 0.931, 0.421, 0.062, 0.015, steel, 0.004)
        cube(x, 0.931, 0.431, 0.09, 0.015, 0.008, ink, 0)
        power.append(Vector((x, 1.063, 0.297)))
    signals = []
    for i in range(9):
        y = -0.714 + i * 0.154
        cube(-1.468, y, 0.202, 0.141, 0.139, 0.098, black, 0.008)
        cube(-1.468, y, 0.372, 0.104, 0.108, 0.251, iron, 0.009)
        signals.append(Vector((-1.468, y, 0.493)))
    uart = []
    for i in (6, 7, 8):
        x = 0.113 + 0.078 * i
        uart.append(jumper_socket(x, 0.988, 0.242))
    assembly = group(start, -6.171, -3.591, -0.075, (0, 0, 0.118))
    lamp((-6.34, -3.79, 3.45), (-6.171, -3.591, 0), 2.5, 115, 'f8f3de')
    return [[assembly.matrix_basis @ pin for pin in row] for row in (power, signals, uart)]


def jumper_socket(x, y, z, rotation=None):
    start = len(scene.objects)
    cube(0, 0, 0.173, 0.074, 0.074, 0.346, black, 0.006)
    cube(0, -0.037, 0.226, 0.041, 0.003, 0.077, rubber, 0.002)
    cube(0, -0.039, 0.231, 0.027, 0.003, 0.036, steel, 0.002)
    cyl(0, 0, 0.346, 0.028, 0.012, ink, 0.002)
    socket = group(start, x, y, z, rotation)
    return socket.matrix_basis @ Vector((0, 0, 0.346))


def usb_uart(pins):
    start = len(scene.objects)
    mask = mat('18567a', 0.2, 0.35)
    cube(0, 0, 0.039, 0.912, 0.472, 0.044, mask, 0.012)
    sockets = []
    for i in range(5):
        y = (2 - i) * 0.078
        cyl(-0.389, y, 0.016, 0.029, 0.031, tin, 0.006)
        cube(-0.389, y, 0.068, 0.021, 0.021, 0.107, brass, 0.002)
        cube(-0.504, y, 0.111, 0.249, 0.021, 0.021, brass, 0.002)
        cube(-0.457, y, 0.111, 0.076, 0.076, 0.084, ink, 0.004)
        if i in (1, 2, 3):
            sockets.append(jumper_socket(-0.507, y, 0.111, (-pi / 2, 0, pi / 2)))
    cube(-0.05, 0, 0.094, 0.28, 0.169, 0.064, black, 0.009)
    cyl(-0.158, -0.057, 0.126, 0.012, 0.002, ash, 0)
    for sign in [-1, 1]:
        for i in range(8):
            cube(-0.166 + 0.033 * i, sign * 0.107, 0.073, 0.015, 0.059, 0.023, tin, 0.002)
        for x in (-0.272, 0.145, 0.243):
            cube(x, sign * 0.161, 0.073, 0.068, 0.033, 0.023, tin, 0.002)
            cube(x, sign * 0.161, 0.079, 0.04, 0.034, 0.031, ceramic if x > 0 else ink, 0.003)
        cube(0, sign * 0.213, 0.062, 0.618, 0.009, 0.002, cream, 0)
    text(-0.049, -0.174, 0.063, 'UART', 0.063, cream, (0, 0, 0))
    for y, colour in [(0.062, lime), (-0.04, orange)]:
        cube(-0.28, y, 0.079, 0.068, 0.045, 0.032, bone, 0.004)
        cube(-0.28, y, 0.098, 0.042, 0.04, 0.017, colour, 0.003)
    cube(0.38, 0, 0.113, 0.204, 0.271, 0.101, steel, 0.026)
    for y in (-0.071, 0.071):
        cyl(0.38, y, 0.016, 0.024, 0.032, tin, 0.004)
        cube(0.36, y, 0.164, 0.051, 0.022, 0.002, iron, 0.001)
    cube(0.494, 0, 0.113, 0.033, 0.217, 0.073, tin, 0.012)
    cube(0.626, 0, 0.113, 0.239, 0.258, 0.165, rubber, 0.037)
    cyl(0.819, 0, 0.113, 0.073, 0.163, ink, 0.006, side, 0.053)
    for i in range(4):
        cyl(0.765 + i * 0.036, 0, 0.113, 0.077 - i * 0.005, 0.019, black, 0.003, side)
    adapter = group(start, -3.674, -2.584, 0.038, (0, 0, 0.365))
    leads = [
        (rubber, (-5.55, -2.238, 0.98), (-5.036, -2.372, 0.864), (-4.851, -2.67, 0.353)),
        (mat('ff962c'), (-5.424, -2.523, 0.873), (-5.044, -2.639, 0.812), (-4.847, -2.902, 0.363)),
        (mat('6bd8df'), (-5.351, -2.72, 0.789), (-5.098, -2.881, 0.67), (-4.852, -3.045, 0.349))
    ]
    for pin, socket, (colour, rise, arch, bend) in zip(pins, sockets, leads):
        end = adapter.matrix_basis @ socket
        wire([pin, pin + Vector((0, 0, 0.118)), rise, arch, bend,
              end + Vector((-0.118, -0.044, 0.008)), end], 0.021, colour)
    cube(0.931, -1.733, 0.582, 0.201, 0.102, 0.091, steel, 0.009)
    cube(0.931, -1.928, 0.582, 0.264, 0.333, 0.156, rubber, 0.029)
    cyl(0.931, -2.161, 0.582, 0.068, 0.164, ink, 0.007, front)
    for i in range(4):
        cyl(0.931, -2.11 - i * 0.035, 0.582, 0.077 - i * 0.002, 0.017, black, 0.003, front)
    wire([adapter.matrix_basis @ Vector((0.89, 0, 0.113)), (-2.675, -2.184, 0.196), (-2.465, -2.112, 0.311),
          (-2.237, -2.032, 0.372), (-1.871, -1.981, 0.36), (-1.235, -1.948, 0.149),
          (-0.462, -1.939, 0.093), (0.474, -2.276, 0.347), (0.863, -2.435, 0.537),
          (0.931, -2.328, 0.58), (0.931, -2.224, 0.582)], 0.046, mat('343940', 0.07, 0.38))


def compact_supply(power):
    start = len(scene.objects)
    for x in [-0.88, 0.88]:
        cube(x, 0, 0.082, 0.38, 2.01, 0.154, rubber)
    cube(0, 0.06, 1.254, 2.614, 2.71, 2.24, iron, 0.125)
    cube(0, -1.274, 1.254, 2.641, 0.271, 2.258, bone, 0.113)
    cube(0, -1.406, 1.254, 2.452, 0.083, 2.081, putty, 0.06)
    cube(-0.355, -1.462, 1.566, 1.512, 0.078, 1.022, black, 0.039)
    text(-0.322, -1.509, 1.747, '5.000 V', 0.289, light)
    text(-0.322, -1.509, 1.367, '0.428 A', 0.289, warm)
    text(-0.358, -1.451, 2.176, 'DC POWER SUPPLY', 0.117, ink)
    for z in [1.876, 1.217]:
        cyl(0.785, -1.541, z, 0.274, 0.283, ink, 0.019, front)
        cyl(0.785, -1.69, z, 0.239, 0.022, steel, 0.008, front)
        cube(0.785, -1.713, z + 0.167, 0.038, 0.011, 0.102, black, 0.003)
    cube(-0.859, -1.493, 0.638, 0.376, 0.156, 0.247, blue)
    cube(-0.859, -1.498, 0.878, 0.108, 0.131, 0.049, lime, 0.01)
    for i in range(12):
        cube(1.31, -0.53 + i * 0.121, 1.248, 0.021, 0.046, 1.38, black, 0.009)
    plugs = []
    for x, colour in [(-0.062, rubber), (0.688, red)]:
        cyl(x, -1.569, 0.616, 0.202, 0.243, colour, 0.023, front)
        cyl(x, -1.773, 0.616, 0.113, 0.224, colour, 0.009, front)
        plugs.append(Vector((x, -1.871, 0.616)))
    supply = group(start, -9.195, 2.079, 0, (0, 0, 0.193))
    for i, colour in enumerate([rubber, red]):
        socket = power[i]
        plug = supply.matrix_basis @ plugs[i]
        wire([plug, plug + Vector((0.08, -0.32, -0.034)), (-7.159 + i * 0.33, -0.475, 0.127),
              (-6.705 + i * 0.257, -1.214, 0.128), socket + Vector((0.013, 0.427, 0.314)), socket], 0.039, colour)


def test_equipment():
    for sign in [-1, 1]:
        start = len(scene.objects)
        cube(0, 0, 1.956, 2.256, 1.621, 3.897, rubber, 0.131)
        cube(0, -0.78, 1.959, 2.137, 0.169, 3.785, ink, 0.092)
        for z, r in [(1.462, 0.837), (3.129, 0.433)]:
            cyl(0, -0.903, z, r, 0.192, black, 0.018, front)
            torus(0, -1.014, z, r * 0.945, 0.06, mod, front)
            cyl(0, -1.003, z, r * 0.803, 0.069, ash if z < 2 else iron, 0.016, front)
            torus(0, -1.054, z, r * 0.783, 0.046, rubber, front)
            cyl(0, -1.059, z, r * 0.726, 0.096, slate, 0.009, front, r * 0.262)
            ball(0, -1.101, z, r * 0.272, 0.091, r * 0.272, ink)
            for a in range(4):
                phase = pi / 4 + a * pi / 2
                cyl(r * 1.075 * cos(phase), -0.877, z + r * 1.075 * sin(phase), 0.043, 0.037, steel, 0.006, front)
        cube(0, -0.898, 0.316, 1.409, 0.143, 0.148, black, 0.023)
        cyl(0.806, -0.907, 0.344, 0.036, 0.03, lime, 0.004, front)
        cube(0, 0, -0.076, 2.196, 1.621, 0.151, iron)
        cube(0, 0, -0.701, 2.296, 1.759, 0.128, rubber)
        cube(0, 0, -0.397, 0.498, 1.113, 0.607, steel)
        group(start, sign * 4.842, 2.458, 0.612, (0, 0, -sign * 0.18), 0.8)
    power, signals, uart = prototype()
    usb_uart(uart)
    compact_supply(power)
    meter(-4.71, -1.54)
    start = len(scene.objects)
    cube(0, 0, 0.16, 1.764, 1.113, 0.298, mod, 0.094)
    cube(0, 0, 0.286, 1.748, 1.102, 0.125, black, 0.049)
    text(0, 0.172, 0.356, 'LOGIC   /   8', 0.188, cream, (0, 0, 0))
    cyl(0.697, 0.354, 0.357, 0.033, 0.021, light)
    colours = [red, orange, brass, green, blue, teal, ash, white, rubber]
    for i, colour in enumerate(colours):
        x = (i - 4) * 0.171
        cube(x, -0.348, 0.357, 0.11, 0.173, 0.02, colour)
        cube(x, -0.568, 0.151, 0.146, 0.278, 0.153, ink)
    wire([(0, 0.47, 0.14), (-0.093, 1.074, 0.075), (1.73, 1.48, 0.075),
          (2.99, 1.22, 0.068), (4.755, 2.168, 0.06), (6.62, 2.11, 0.105)], 0.047, black)
    analyser = group(start, -8.58, -1.201, 0.014, (0, 0, 0.097))
    loops = [
        (2, -9.156, -3.443, 0.124),
        (0, -8.738, -3.982, 0.251),
        (4, -8.576, -3.531, 0.415),
        (1, -8.962, -3.092, 0.308),
        (3, -8.407, -3.737, 0.136),
        (7, -8.217, -2.784, 0.513),
        (5, -8.492, -3.146, 0.205),
        (8, -8.037, -2.368, 0.467),
        (6, -8.021, -3.353, 0.338),
    ]
    for i, (channel, x, y, z) in enumerate(loops):
        plug = analyser.matrix_basis @ Vector(((i - 4) * 0.171, -0.66, 0.147))
        pin = signals[channel]
        wire([plug, plug + Vector((0.031, -0.264, 0.009)), (x, y, z),
              pin + Vector((-0.266, 0.143 * sin(i * 4), z * 0.62 + 0.139)),
              pin + Vector((-0.038, 0, 0.144)), pin], 0.024, colours[i])


def guitar():
    start = len(scene.objects)
    lacquer = mat('268e92', 0.31, 0.19)
    maple = mat('cf914d', 0, 0.39)
    rose = mat('341e19')

    def outline(points, y, dep, m, bevel):
        shape = bpy.data.curves.new('body', 'CURVE')
        shape.dimensions = '2D'
        shape.fill_mode = 'BOTH'
        shape.extrude = dep
        shape.bevel_depth = bevel
        shape.bevel_resolution = 4
        line = shape.splines.new('BEZIER')
        line.bezier_points.add(len(points) - 1)
        line.use_cyclic_u = True
        for p, (x, z) in zip(line.bezier_points, points):
            p.co = (x, z, 0)
            p.handle_left_type = 'AUTO'
            p.handle_right_type = 'AUTO'
        o = bpy.data.objects.new('shape', shape)
        o.rotation_euler = front
        o.location.y = y
        scene.collection.objects.link(o)
        shape.materials.append(m)
    outline([(-0.28, 0.115), (-0.779, 0.282), (-1.009, 0.629), (-1, 1.107),
             (-0.743, 1.718), (-0.751, 2.128), (-0.924, 2.656), (-0.888, 2.984),
             (-0.781, 3.132), (-0.667, 3.118), (-0.593, 2.793), (-0.424, 2.541),
             (-0.166, 2.512), (0.162, 2.278), (0.376, 2.186), (0.574, 2.291),
             (0.697, 2.552), (0.823, 2.531), (0.868, 2.247), (0.768, 1.928),
             (0.715, 1.63), (0.872, 1.271), (1.018, 0.754), (0.912, 0.435),
             (0.495, 0.196)], 0, 0.108, lacquer, 0.054)
    outline([(-0.145, 2.399), (-0.403, 2.414), (-0.629, 2.552), (-0.767, 2.813),
             (-0.789, 2.546), (-0.652, 1.976), (-0.577, 1.49), (-0.361, 1.178),
             (-0.16, 1.086), (0.209, 1.088), (0.474, 0.836), (0.836, 0.688),
             (0.842, 1.086), (0.635, 1.565), (0.666, 2.012), (0.747, 2.306),
             (0.497, 2.093), (0.244, 2.097), (0.128, 2.213)], -0.174, 0.006, cream, 0.008)
    cube(0, -0.108, 3.812, 0.335, 0.169, 3.014, maple)
    cube(0, -0.202, 3.812, 0.326, 0.048, 3.014, rose, 0.012)
    outline([(-0.146, 5.29), (-0.164, 5.42), (-0.239, 5.544), (-0.203, 5.828),
             (-0.059, 6.411), (0.021, 6.549), (0.236, 6.585), (0.345, 6.466),
             (0.316, 6.315), (0.186, 6.204), (0.122, 5.943), (0.143, 5.701),
             (0.193, 5.565), (0.151, 5.405), (0.146, 5.29)], -0.12, 0.044, maple, 0.016)
    ball(0, -0.177, 5.449, 0.032, 0.011, 0.087, rose)
    cube(0, -0.235, 5.319, 0.331, 0.039, 0.044, cream, 0.009)
    cube(0.085, -0.229, 5.754, 0.098, 0.032, 0.028, tin, 0.007)
    for j in range(23):
        z = 5.313 - 4.174 * (1 - 2 ** (-j / 12))
        cube(0, -0.23, z, 0.326, 0.019, 0.014, tin if j else cream, 0.002)
        if j in [3, 5, 7, 9, 12, 15, 17, 19, 21]:
            for x in ([-0.069, 0.069] if j == 12 else [0]):
                cyl(x, -0.23, z + 0.112 * 2 ** (-j / 12), 0.022, 0.01, putty, 0.001, front)
    cube(0, -0.217, 1.044, 0.496, 0.085, 0.265, steel, 0.019)
    for j in range(3):
        angle = 0.207 if j == 0 else 0
        z = 1.379 + j * 0.362
        cube(0, -0.215, z, 0.534, 0.074, 0.141, putty, 0.031, (0, angle, 0))
        cube(0, -0.242, z, 0.486, 0.041, 0.11, white, 0.024, (0, angle, 0))
        for i in range(6):
            x = (i - 2.5) * 0.062
            cyl(x, -0.266, z - x * angle, 0.017, 0.014, iron, 0.002, front)
        x = 0.358 + 0.172 * j
        cyl(x, -0.218, 1.313 - j * 0.226, 0.082, 0.086, bone, 0.009, front)
        cyl(x, -0.268, 1.313 - j * 0.226, 0.059, 0.067, white, 0.008, front)
    for i in range(6):
        x = (i - 2.5) * 0.059
        rod((x, -0.277, 1.031), (x * 0.762, -0.25, 5.312), 0.0045, tin)
        z = 5.593 + i * 0.153
        post = x * 0.762 - 0.021
        rod((x * 0.762, -0.25, 5.312), (post + 0.021, -0.224, z), 0.0045, tin)
        cyl(post, -0.186, z, 0.049, 0.019, steel, 0.006, front)
        cyl(post, -0.216, z, 0.025, 0.062, tin, 0.004, front)
        cyl(post, -0.251, z, 0.011, 0.008, black, 0.002, front)
        rod((post, -0.118, z), (post - 0.184, -0.118, z + 0.052), 0.018, steel)
        cube(post - 0.194, -0.118, z + 0.057, 0.068, 0.063, 0.114, tin, 0.027, (0, 0.278, 0))
        cube(x, -0.267, 1.044, 0.051, 0.038, 0.149, tin, 0.003)
    ball(0.41, -0.174, 0.695, 0.089, 0.034, 0.202, steel, (0, -0.74, 0))
    cyl(0.46, -0.217, 0.643, 0.044, 0.027, ink, 0.008, front)
    rod((0.392, -0.206, 1.608), (0.596, -0.206, 1.292), 0.012, iron)
    ball(0.458, -0.263, 1.507, 0.035, 0.067, 0.034, paper)
    wire([(0.218, -0.253, 1.059), (0.223, -0.395, 1.059), (0.272, -0.431, 0.786),
          (0.322, -0.416, 0.433)], 0.016, tin)
    ball(0.323, -0.416, 0.457, 0.035, 0.029, 0.1, cream, (0, -0.079, 0))
    group(start, -1.769, 0.0, 0.166, (-0.086, -0.079, 0.084))


def amp():
    start = len(scene.objects)
    cube(0, 0, 1.369, 3.482, 1.74, 2.605, rubber, 0.141)
    cube(0, -0.867, 1.159, 3.23, 0.131, 1.902, ash, 0.045)
    cube(0, -0.934, 1.159, 3.118, 0.042, 1.791, ink, 0.033)
    for i in range(48):
        cube(0, -0.96, 0.322 + i * 0.0356, 3.072, 0.012, 0.012, mod, 0)
    for i in range(71):
        cube(-1.491 + i * 0.0426, -0.966, 1.166, 0.009, 0.012, 1.74, ash, 0)
    cube(0, -0.867, 2.339, 3.151, 0.158, 0.313, gold, 0.033)
    for i in range(8):
        x = -1.381 + i * 0.314
        cyl(x, -0.998, 2.336, 0.103, 0.148, black, 0.01, front)
        cube(x, -1.076, 2.376, 0.016, 0.009, 0.087, cream, 0.001)
    cyl(1.036, -0.977, 2.329, 0.044, 0.09, hot, 0.012, front)
    cube(1.321, -0.983, 2.326, 0.109, 0.116, 0.197, red, 0.015)
    wire([(-0.584, 0, 2.66), (-0.461, 0, 2.868), (0.461, 0, 2.868), (0.584, 0, 2.66)], 0.061, rubber)
    group(start, 1.16, 0.68, 0.074, (0, 0, 0.159))
    start = len(scene.objects)
    cube(0, 0, 0.182, 2.318, 1.299, 0.328, iron, 0.088)
    cube(-0.368, 0.264, 0.346, 1.224, 0.543, 0.082, rubber)
    cube(-0.368, 0.264, 0.392, 0.886, 0.328, 0.037, blue)
    text(-0.369, 0.27, 0.428, '01   DELAY', 0.129, light, (0, 0, 0))
    for i in range(3):
        cyl(-0.835 + i * 0.597, -0.369, 0.444, 0.116, 0.207, steel, 0.019)
        torus(-0.835 + i * 0.597, -0.369, 0.362, 0.129, 0.021, [light, red, orange][i])
        cyl(0.043, 0.013 + i * 0.19, 0.462, 0.073, 0.081, black)
    cube(0.769, 0, 0.481, 0.576, 1.082, 0.167, black, 0.039, (-0.123, 0, 0))
    for i in range(11):
        cube(0.769, -0.442 + 0.088 * i, 0.562 - 0.0107 * (i - 5), 0.451, 0.024, 0.02, mod, 0.005)
    group(start, 0.66, -1.638, 0.058, (0, 0, 0.183))
    wire([(-0.191, -0.55, 2.4), (-0.393, -0.63, 1.8), (-0.613, -0.82, 0.095), (-0.802, -1.013, 0.083), (-0.387, -1.12, 0.19)], 0.043, black)


uno = mat('008888')
pi_board = mat('348849')
pico = mat('096834')
royal = mat('216eb5')
ceramic = mat('ba9b6d')


def chip(x, y, w, h, rotation=0, label='', scale=1, z=0):
    start = len(scene.objects)
    for i in range(-5, 6):
        cube(i * w * 0.084, 0, 0.192, 0.022, h + 0.136, 0.049, tin, 0.001)
        cube(0, i * h * 0.084, 0.192, w + 0.136, 0.022, 0.049, tin, 0.001)
    cube(0, 0, 0.248, w, h, 0.15, black, 0.026)
    cyl(-w * 0.38, h * 0.34, 0.328, 0.042, 0.017, ash)
    if label:
        text(0, 0, 0.33, label, 0.125, ash, (0, 0, 0))
    group(start, x, y, z, (0, 0, rotation), scale)


def usb(x, y, w, h):
    cube(x, y, 0.319, w, h, 0.43, steel, 0.037)
    for i in [-1, 1]:
        cube(x + i * w * 0.26, y + 0.08, 0.539, 0.073, 0.117, 0.016, iron, 0.002)


def header(x, y, n, mode='hole', pitch=0.177):
    for j in range(n):
        yp = y - j * pitch
        if mode == 'socket':
            cube(x, yp, 0.295, 0.18, 0.18, 0.308, black, 0.008)
            cube(x, yp, 0.45, 0.088, 0.089, 0.017, ash, 0.003)
            cube(x, yp, 0.465, 0.067, 0.062, 0.013, rubber, 0.003)
        elif mode == 'male':
            cube(x, yp, 0.212, 0.17, 0.18, 0.112, black, 0.005)
            cube(x, yp, 0.376, 0.043, 0.043, 0.295, brass, 0.006)
        else:
            cyl(x, yp, 0.166, 0.076, 0.023, brass if mode == 'hole' else tin, 0.002)
            cyl(x, yp, 0.181, 0.043, 0.012, rubber, 0.003)


def board(x, y, name, w, h, color, rotation=0, scale=1):
    start = len(scene.objects)
    cube(0, 0, 0.094, w, h, 0.126, color, 0.056)
    for i in range(42):
        xx = random.uniform(-w * 0.33, w * 0.33)
        yy = random.uniform(-h * 0.427, h * 0.427)
        if abs(xx) < 0.4 and abs(yy) < 0.51:
            continue
        cube(xx, yy, 0.18, 0.145, 0.051, 0.043, steel, 0.008)
        cube(xx, yy, 0.188, 0.096, 0.053, 0.051, random.choice([ceramic, black]), 0.005)
        cube(xx * 0.699, yy, 0.16, abs(xx) * 0.602, 0.012, 0.005, grid, 0)
    if name == 'Uno R3':
        usb(0.736, h / 2 - 0.273, 0.736, 0.926)
        cube(-1.148, h / 2 - 0.38, 0.398, 0.56, 0.837, 0.562, rubber)
        cyl(-1.148, h / 2, 0.463, 0.252, 0.34, rubber, 0.014, front)
        header(w / 2 - 0.167, 1.263, 10, 'socket')
        header(w / 2 - 0.167, -0.596, 8, 'socket')
        header(-w / 2 + 0.167, 0.594, 8, 'socket')
        header(-w / 2 + 0.167, -1.02, 6, 'socket')
        for j in range(14):
            cube(-0.833, 0.366 - j * 0.168, 0.224, 0.729, 0.072, 0.147, tin, 0.007)
        cube(-0.833, -0.724, 0.324, 0.526, 2.371, 0.311, ink)
        text(-0.833, -0.714, 0.489, 'ATmega328P', 0.138, ash, (0, 0, pi / 2))
        chip(0.452, 1.244, 0.461, 0.461)
        for j in range(2):
            cyl(-1.164, 1.505 - j * 0.415, 0.42, 0.166, 0.512, steel)
        text(0.677, -0.132, 0.176, 'UNO', 0.281, paper, (0, 0, 0))
    elif name == 'Pi 40-pin':
        for xx in (w / 2 - 0.142, w / 2 - 0.319):
            header(xx, h / 2 - 0.339, 20, 'male', 0.151)
        chip(-0.359, 0.862, 0.95, 0.95, label='BCM')
        cube(-0.359, 0.862, 0.347, 0.91, 0.91, 0.065, steel)
        chip(0.198, -0.247, 0.661, 0.702)
        for j in range(3):
            usb(-1.208 + j * 1.165, -h / 2 + 0.47, 0.953, 1.168)
        for j in range(3):
            cube(-w / 2 + 0.112, 1.666 - j * 0.76, 0.242, 0.464, 0.45, 0.229, tin)
        for xx in (-1.516, 1.484):
            for yy in (-1.064, 1.829):
                cyl(xx, yy, 0.164, 0.135, 0.031, gold)
                cyl(xx, yy, 0.18, 0.091, 0.017, black)
    elif name == 'ESP32':
        for xx in (-w / 2 + 0.129, w / 2 - 0.129):
            header(xx, 1.549, 19, 'male', 0.172)
        cube(0, 0.559, 0.187, 1.204, 1.966, 0.075, black)
        cube(0, 0.359, 0.346, 1.134, 1.423, 0.276, steel)
        text(0, 0.362, 0.49, 'ESP32', 0.183, iron, (0, 0, 0))
        for j in range(7):
            cube(-0.471 + 0.139 * j, 1.309, 0.237, 0.04, 0.299, 0.02, gold, 0)
        chip(0, -0.842, 0.484, 0.484)
        usb(0, -1.516, 0.536, 0.46)
        for i in (-1, 1):
            cube(i * 0.557, -1.303, 0.234, 0.309, 0.29, 0.14, tin)
            cyl(i * 0.557, -1.303, 0.351, 0.105, 0.086, ink)
    elif name == 'Teensy':
        for xx in [-0.725, 0.725]:
            header(xx, 1.62, 24, 'hole', 0.14)
        usb(0, h / 2 - 0.147, 0.54, 0.511)
        chip(0, 0.32, 0.933, 0.933)
        cube(0, -1.312, 0.247, 1.084, 0.899, 0.16, steel)
        cyl(0, -0.573, 0.319, 0.129, 0.121, cream)
    else:
        for xx in (-w / 2 + 0.107, w / 2 - 0.107):
            header(xx, h / 2 - 0.158, 15 if name == 'Nano' else 20, 'hole', (h - 0.316) / (14 if name == 'Nano' else 19))
        usb(0, h / 2 - 0.147, 0.54, 0.511)
        chip(0, 0.241, 0.576, 0.576, 0.785 if name == 'Nano' else 0)
        cube(0, -0.542, 0.241, 0.326, 0.232, 0.14, tin)
        cyl(0, -0.541, 0.329, 0.094, 0.063, bone)
        if name == 'Nano':
            for i in [-1, 1]:
                header(0.092 * i, -1.009, 3, 'male')
        else:
            text(0, -1.063, 0.185, name.upper(), 0.201, cream, (0, 0, 0))
    for i in range(3):
        cyl((i - 1) * 0.141, -h / 2 + 0.542, 0.194, 0.036, 0.062, [lime, orange, red][i], 0.008)
    group(start, x, y, 0, (0, 0, rotation), scale)


R = 14.8
camera_data.lens = 18
camera_data.shift_y = -0.295
camera.location = (0, 0, 5.96)
scene.cycles.max_bounces = 3
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.058
world.node_tree.nodes.get('Background').inputs[1].default_value = 0.065 if night else 0.265
cube(0, 0, -7.077, 41, 41, 0.286, black)
for i in range(-5, 6):
    for j in range(-5, 6):
        cube(i * 3.68, j * 3.68, -6.873, 3.665, 3.665, 0.12, mat(random.choice(['454253', '434454', '444453'])), 0.012)
cube(0, 0, 14, 38, 38, 0.35, wall)
lamp((0, 0, 11), (0, 1, 1), 8, 620 if night else 2520, 'a3b2ff' if night else 'ffebcd')


def binder(x, z):
    cover = mat('c54426')
    cube(x, 3.58, z + 1.426, 1.014, 1.898, 2.852, cover, 0.07)
    cube(x, 2.616, z + 1.762, 0.714, 0.05, 1.949, cream, 0.024)
    text(x, 2.582, z + 1.762, 'PORTFOLIO', 0.323, ink, (pi / 2, -pi / 2, 0))
    cyl(x, 2.595, z + 0.418, 0.196, 0.117, tin, 0.019, front)
    cyl(x, 2.522, z + 0.418, 0.143, 0.03, ink, 0.005, front)


def calendar_display():
    for x in [-1.091, 0, 1.091]:
        lamp((x, 3.807, 7.395), (x, 4.812, 7.395), 0.719, 14 if night else 8, '64efd3', 'POINT')
    start = len(scene.objects)
    cube(6.41, -3.111, 0.09, 1.958, 1.056, 0.156, iron)
    cube(6.41, -3.494, 0.876, 2.456, 0.097, 1.724, pcb, 0.023)
    cube(6.41, -3.565, 0.858, 1.923, 0.091, 1.487, ink, 0.027)
    cube(6.41, -3.618, 0.858, 1.774, 0.056, 1.316, bone)
    for sign in (-1, 1):
        for z in [0.223, 1.578]:
            cyl(6.41 + sign * 1.103, -3.577, z, 0.046, 0.099, brass, 0.006, front)
    for i in range(8):
        cube(5.319, -3.561, 0.451 + i * 0.117, 0.131, 0.088, 0.067, tin, 0.012)
    cube(7.511, -3.592, 0.842, 0.171, 0.109, 0.689, orange, 0.015)
    for i in range(3):
        wire([(7.55, -3.603, 0.759 + i * 0.176), (7.847 + i * 0.084, -3.535, 0.798),
              (7.899 + i * 0.084, -3.129, 0.293), (7.51, -2.991, 0.082), (6.33, -3.042, 0.081)], 0.041, [red, black, blue][i])
    lamp((6.41, -4.196, 2.468), (6.41, -3.514, 0.876), 1.361, 14, 'fff3cd')
    group(start, -0.404, 3.597, 0.035, s=1.16)


def feet(width):
    for i in [-1, 1]:
        for y in [-5.62, 3.77]:
            cube(i * width, y, -3.52, 0.466, 0.46, 6.576, iron)
        cube(i * width, -0.92, -5.63, 0.284, 9.561, 0.357, iron)
    cube(0, -5.787, -0.491, width * 2, 0.226, 0.456, iron)


def wire_rack(z):
    cube(1.78, 3.54, z + 0.08, 7.9, 1.78, 0.16, iron)
    for x in [-1.97, 5.53]:
        cube(x, 3.54, z + 0.75, 0.14, 1.51, 1.47, slate)
    rod((-2.16, 3.54, z + 1.15), (5.72, 3.54, z + 1.15), 0.14, steel)
    cube(1.78, 2.56, z + 0.32, 7.83, 0.15, 0.39, ash)
    for i, colour in enumerate([rubber, red, orange, mat('fcca34'), pi_board, blue, cream]):
        x = -1.34 + i * 1.04
        cyl(x, 3.54, z + 1.15, 0.61, 0.89, colour, 0.02, side)
        for j in range(-5, 6):
            torus(x + j * 0.078, 3.54, z + 1.15, 0.61, 0.042, colour, side)
        for end in [-1, 1]:
            cyl(x + end * 0.456, 3.54, z + 1.15, 0.85, 0.075, mod, 0.018, side)
        cyl(x, 2.47, z + 0.33, 0.123, 0.05, black, 0.01, front)
        wire([(x, 2.91, z + 1.15), (x, 2.92, z + 0.44), (x, 2.44, z + 0.33),
              (x + 0.13, 2.23, z + 0.19 + i % 3 * 0.137)], 0.044, colour)


def meter(x, y):
    start = len(scene.objects)
    cube(0, 0, 1.21, 1.44, 0.66, 2.41, mat('e89516'), 0.14)
    cube(0, -0.3, 1.21, 1.21, 0.16, 2.17, rubber, 0.08)
    cube(0, -0.39, 1.88, 1.03, 0.05, 0.49, mat('a4b99b', emit=0.25), 0.028)
    text(0, -0.43, 1.88, '0.000', 0.32, ink)
    for edge in [-1, 1]:
        for z in [0.236, 2.174]:
            cube(edge * 0.656, 0, z, 0.16, 0.688, 0.362, rubber, 0.067)
        rod((edge * 0.45, 0.296, 1.662), (edge * 0.45, 1.267, 2.13), 0.052, iron)
    rod((-0.45, 1.267, 2.13), (0.45, 1.267, 2.13), 0.052, rubber)
    for i in range(4):
        cube(-0.4 + i * 0.26, -0.416, 1.47, 0.18, 0.075, 0.115, orange if i == 0 else ash)
        cyl(-0.414 + i * 0.276, -0.42, 0.34, 0.103, 0.09, black if i == 2 else red, 0.01, front)
    for i in range(13):
        angle = i * 0.39 - 2.34
        cube(0.444 * sin(angle), -0.39, 0.928 + 0.444 * cos(angle), 0.04, 0.018, 0.086, bone, 0.005, (0, angle, 0))
    cyl(0, -0.43, 0.928, 0.334, 0.174, mod, 0.032, front)
    cube(0, -0.541, 0.928, 0.157, 0.12, 0.677, rubber, 0.025, (0, -0.5, 0))
    for pin, colour in [(0.138, rubber), (0.414, red)]:
        cyl(pin, -0.535, 0.34, 0.083, 0.21, colour, 0.015, front)
        cyl(pin, -0.566, 0.168, 0.072, 0.416, colour, 0.022)
    body = group(start, x, y, 0.247, (-1.11, 0, -0.371), 0.85)
    common = body.matrix_basis @ Vector((0.138, -0.566, -0.036))
    volts = body.matrix_basis @ Vector((0.414, -0.566, -0.036))
    wire([common, (-4.574, -2.134, 0.28), (-4.552, -2.762, 0.047),
          (-4.441, -3.27, 0.049), (-4.21, -3.748, 0.077),
          (-4.067, -4.226, 0.084), (-4.392, -5.129, 0.052), (-4.985, -5.338, 0.038),
          (-5.365, -5.315, 0.078)], 0.035, rubber)
    wire([volts, (-4.231, -2.114, 0.226), (-4.281, -2.652, 0.045),
          (-4.235, -3.156, 0.047), (-4.136, -3.431, 0.086),
          (-3.64, -3.87, 0.074), (-3.79, -4.934, 0.078), (-4.27, -5.629, 0.065),
          (-4.53, -5.82, 0.034), (-4.863, -5.785, 0.078)], 0.036, red)
    for px, py, angle, colour in [(-5.365, -5.315, 3.08, rubber), (-4.863, -5.785, 3.02, red)]:
        start = len(scene.objects)
        cyl(0.075, 0, 0, 0.045, 0.202, colour, 0.012, side, 0.065)
        cyl(0.648, 0, 0, 0.069, 0.984, colour, 0.023, side, 0.076)
        for i in range(3):
            cyl(0.237 + i * 0.087, 0, 0, 0.083 + i * 0.0018, 0.034, colour, 0.008, side)
        cyl(1.124, 0, 0, 0.101, 0.05, colour, 0.009, side)
        cyl(1.285, 0, 0, 0.062, 0.284, colour, 0.012, side, 0.031)
        cyl(1.576, 0, 0, 0.019, 0.306, tin, 0.004, side, 0.009)
        group(start, px, py, 0.078, (0, -0.021, angle))


def sample_books(z):
    families = [
        ('RESISTORS', blue, ('0603', '0805')),
        ('CAPACITORS', teal, ('0603', '0805')),
        ('DIODES', red, ('SIG', 'ZD')),
        ('INDUCTORS', navy, ('SMD', 'PWR'))
    ]
    for i, (family, cover, sets) in enumerate(families):
        for j, label in enumerate(sets):
            x = -1.874 + i * 0.813 + j * 0.37
            y = 2.712 + 0.033 * ((i + j) % 3)
            cube(x, y + 0.81, z + 1.103, 0.314, 1.53, 2.133, bone, 0.011)
            for edge in [-1, 1]:
                cube(x + edge * 0.166, y + 0.793, z + 1.104, 0.025, 1.621, 2.189, cover, 0.011)
            cube(x, y, z + 1.104, 0.355, 0.092, 2.189, cover, 0.039)
            cube(x, y - 0.051, z + 1.196, 0.294, 0.016, 1.621, cream, 0.006)
            text(x, y - 0.066, z + 1.196, family, 0.202, ink, (pi / 2, -pi / 2, 0))
            text(x, y - 0.055, z + 0.225, label, 0.113, cream)
    for x in [-2.114, 1.189]:
        cube(x, 3.548, z + 0.62, 0.042, 1.392, 1.24, iron, 0.014)


def parts_case(x, z, label, colour):
    cube(x, 3.45, z + 0.104, 1.825, 1.552, 0.208, colour)
    cube(x, 4.252, z + 0.775, 1.828, 0.048, 1.522, colour, 0.025, (-0.098, 0, 0))
    cube(x, 4.215, z + 0.894, 1.603, 0.042, 1.171, slate, 0.02, (-0.098, 0, 0))
    cube(x, 4.138, z + 1.122, 1.605, 0.044, 0.359, putty, 0.014, (-0.098, 0, 0))
    text(x, 4.091, z + 1.122, label, 0.239, ink)
    for i in range(4):
        cube(x + (i - 1.5) * 0.581, 3.45, z + 0.235, 0.034, 1.548, 0.195, glass, 0.009)
    for i in range(3):
        cube(x, 2.703 + i * 0.743, z + 0.235, 1.784, 0.038, 0.195, glass, 0.009)
    for i in range(6):
        for j in range(6):
            xx = x + (i // 2 - 1) * 0.581 + (i % 2 - 0.5) * 0.222
            y = 2.85 + (j // 3) * 0.743 + (j % 3) * 0.205
            if label == 'SWITCHES':
                cube(xx, y, z + 0.258, 0.142, 0.14, 0.093, ink, 0.005)
                cube(xx, y, z + 0.31, 0.14, 0.138, 0.015, tin, 0.003)
                cyl(xx, y, z + 0.354, 0.046, 0.082, [red, rubber, orange][i // 2], 0.006)
            else:
                cube(xx, y, z + 0.305, 0.169, 0.125, 0.189, putty, 0.014)
                for edge in [-1, 1]:
                    cube(xx + edge * 0.041, y, z + 0.401, 0.047, 0.068, 0.006, iron, 0.002)


def pcb_trays(x, z):
    for i, label in enumerate(['ASSEMBLED', 'BARE PCBs']):
        base = z + i * 0.514
        cube(x, 3.478, base + 0.23, 3.702, 1.826, 0.455, rubber, 0.046)
        cube(x, 3.478, base + 0.453, 3.772, 1.906, 0.109, slate, 0.025)
        for edge in [-1, 1]:
            cube(x + edge * 1.426, 2.536, base + 0.235, 0.2, 0.128, 0.32, mod)
        cube(x, 2.549, base + 0.227, 1.597, 0.058, 0.291, cream)
        text(x, 2.511, base + 0.223, label, 0.202, ink)
        cube(x - 1.035, 2.549, base + 0.227, 0.432, 0.057, 0.274, gold)
        text(x - 1.035, 2.511, base + 0.223, 'ESD', 0.177, black)


def programming_fixture(x, z):
    cube(x, 3.45, z + 0.275, 3.21, 1.702, 0.55, iron, 0.063)
    cube(x, 3.45, z + 0.567, 3.24, 1.729, 0.101, steel, 0.022)
    cube(x, 2.59, z + 0.269, 1.643, 0.063, 0.301, cream, 0.012)
    text(x, 2.553, z + 0.267, 'SWD FIXTURE', 0.21, ink)
    for dx in [-1.353, 1.353]:
        cyl(x + dx, 2.582, z + 0.269, 0.097, 0.086, mod, 0.016, front)
        cyl(x + dx, 2.523, z + 0.269, 0.063, 0.041, red if dx < 0 else green, 0.011, front)
    for i in range(12):
        cyl(x - 0.665 + 0.121 * i, 3.09, z + 0.743, 0.022, 0.266, brass, 0.004)
    for dx in [-1.17, 1.17]:
        cyl(x + dx, 3.403, z + 1.069, 0.073, 0.96, tin, 0.014)
        cyl(x + dx, 3.403, z + 1.231, 0.138, 0.289, iron, 0.017)
        torus(x + dx, 3.403, z + 1.526, 0.097, 0.028, black)
        for i in range(5):
            torus(x + dx, 3.403, z + 0.698 + i * 0.071, 0.108, 0.021, steel)
    cube(x, 3.405, z + 1.218, 2.695, 1.141, 0.128, matte)
    for dx in [-0.81, 0.81]:
        cyl(x + dx, 3.085, z + 1.053, 0.069, 0.221, putty)
    cube(x, 3.856, z + 1.086, 0.495, 0.338, 1.046, mod)
    rod((x, 3.867, z + 1.517), (x, 3.104, z + 1.468), 0.125, steel)
    cyl(x, 3.074, z + 1.464, 0.073, 0.359, tin)
    cyl(x, 3.423, z + 1.557, 0.132, 0.522, iron, 0.018, side)
    rod((x, 3.427, z + 1.53), (x + 0.475, 3.527, z + 1.986), 0.076, tin)
    rod((x + 0.45, 3.527, z + 1.966), (x + 1.043, 3.564, z + 2.45), 0.13, red)
    for i, label in enumerate(['JTAG', 'UART', 'CAN']):
        y = 3.53 + 0.03 * i
        height = z + 0.251 + 0.503 * i
        cube(x + 3.984, y, height, 3.22, 1.691, 0.482, navy if i == 2 else rubber, 0.069)
        cube(x + 3.984, y, height + 0.114, 3.23, 1.704, 0.054, ash, 0.012)
        cube(x + 3.984, y - 0.863, height, 1.084, 0.066, 0.284, paper, 0.014)
        text(x + 3.984, y - 0.903, height, label, 0.235, ink)
        for side_x in [-1, 1]:
            cube(x + 3.984 + side_x * 1.163, y - 0.858, height, 0.179, 0.135, 0.265, steel, 0.021)
    for i in range(2):
        dx = x + 3.177 + 1.514 * i
        cube(dx, 3.327, z + 1.74, 1.215, 0.926, 0.412, bone if i else steel, 0.05)
        cube(dx, 2.858, z + 1.74, 0.853, 0.034, 0.265, ink, 0.016)
        for pin in range(10):
            for h in [-1, 1]:
                cube(dx - 0.345 + pin * 0.077, 2.817, z + 1.74 + h * 0.047, 0.037, 0.073, 0.037, brass, 0)


def stock_shelves():
    for i in range(5):
        shelf(1.78, 6.331 - i * 3.003, 8.364)
    start = len(scene.objects)
    wire_rack(0)
    group(start, -0.512, 1.044, 6.416, s=0.697)
    for i, colour in enumerate([rubber, red, cream, blue]):
        z = 6.531 + 0.228 * i
        cyl(4.472, 3.374, z, 0.523, 0.224, colour, 0.018)
        cyl(4.472, 3.374, z + 0.111, 0.284, 0.015, bone)
        cyl(4.472, 3.374, z + 0.119, 0.249, 0.009, iron)
    programming_fixture(-0.269, 3.413)
    sample_books(0.41)
    parts_case(2.665, 0.41, 'SWITCHES', navy)
    parts_case(4.696, 0.41, 'CONNECTORS', teal)
    for i in range(4):
        z = -2.593 + 0.123 + i * 0.254
        cyl(-0.396, 3.45, z, 0.919, 0.19, ash)
        for end in [-1, 1]:
            cyl(-0.396, 3.45, z + end * 0.107, 1.031, 0.035, cream if i != 1 else black)
        cyl(-0.396, 3.45, z + 0.126, 0.131, 0.01, ink)
        cube(-0.396, 2.47, z, 0.764, 0.065, 0.182, bone)
        text(-0.396, 2.433, z, ['1206', '0805', '0603', '0402'][i], 0.17, ink)
    pcb_trays(3.476, -2.593)
    for i, label in enumerate(['CABLES', 'DEBUG', 'POWER']):
        x = -0.828 + i * 2.598
        cube(x, 3.532, -5.013, 2.215, 1.78, 1.145, matte)
        cube(x, 3.532, -4.391, 2.283, 1.843, 0.147, iron)
        cube(x, 2.617, -4.983, 1.237, 0.069, 0.359, bone)
        text(x, 2.57, -4.983, label, 0.232, ink)
    for i in [-1, 1]:
        cube(1.78 + i * 4.254, 3.639, 0.089, 0.188, 2.13, 13.565, wood)


def display_frame(x, z, label):
    cube(x, 4.56, z, 3.5, 0.29, 3.9, iron, 0.04)
    cube(x, 4.406, z, 3.36, 0.041, 3.76, black, 0.01)
    text(x, 4.368, z - 1.53, label, 0.236, cream)
    lamp((x, 2.31, z + 1.96), (x, 4.21, z + 0.16), 2.1, 39 if night else 84, 'ffebbe')


def wafer_display(x, z):
    display_frame(x, z, 'RISC-V MCU  /  200 mm')
    start = len(scene.objects)
    cyl(0, 0, 0, 101.5, 2, steel, 0.6, front)
    cyl(0, -1.4, 0, 100, 0.8, navy, 0.2, front)
    colours = [mat(c, 0.56, 0.3, 0.16) for c in [
        '865bac', '6058a7', '4355b1', '3067c5', '237ec4', '269dbe',
        '43b9b3', '76cab4', 'b6d4a4', 'e6cb86', 'f5ae6a', 'e68b69',
        'bc6c85', '8c629f', '645bb7', '4856a2', '375ba5',
    ]]
    for row in range(-22, 23):
        for col in range(-22, 23):
            dx = col * 4.4
            dz = row * 4.4
            if (abs(dx) + 2.1) ** 2 + (abs(dz) + 2.1) ** 2 > 100 ** 2:
                continue
            distance = ((dx + 235) ** 2 + (dz + 170) ** 2) ** 0.5
            colour = colours[int((distance - 190) / 12)]
            cube(dx, -1.84, dz, 3.45, 0.1, 3.65, colour, 0)
    group(start, x, 4.37, z + 0.16, s=0.011)


def die_photo(x, z):
    display_frame(x, z, 'x86  /  100 MHz')
    paper = mat('ffffff', rough=0.6, emit=0.26)
    nodes = paper.node_tree.nodes
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(str(Path(__file__).with_name('x86-100.jpg')))
    coords = nodes.new('ShaderNodeTexCoord')
    paper.node_tree.links.new(coords.outputs['Generated'], texture.inputs['Vector'])
    shader = nodes.get('Principled BSDF')
    for name in ['Base Color', 'Emission Color']:
        paper.node_tree.links.new(texture.outputs['Color'], shader.inputs[name])
    height = 2.84 * texture.image.size[1] / texture.image.size[0]
    cube(x, 4.37, z + 0.16, 2.89, 0.02, height + 0.05, ash, 0.006)
    cube(x, 4.35, z + 0.16, 2.84, height, 0.008, paper, 0, front)


def handheld_display(x, z):
    display_frame(x, z, '68K  /  PDA')
    start = len(scene.objects)
    shell = mat('c0b8a6', 0.54, 0.38)
    lcd = mat('9db891', 0.09, 0.41, 0.23)
    pixel = mat('253127')
    cube(0, 0, 0, 1.21, 0.21, 1.92, iron, 0.15)
    cube(0, -0.078, 0, 1.19, 0.15, 1.89, shell, 0.12)
    for side in [-1, 1]:
        cyl(side * 0.589, -0.065, 0, 0.049, 1.75, steel, 0.03)
    cyl(0.412, -0.16, 0.837, 0.062, 0.021, black, 0.008, front)
    cyl(0.412, -0.177, 0.837, 0.026, 0.012, grid, 0.006, front)
    cube(0, -0.159, 0.096, 1.037, 0.037, 1.282, iron, 0.028)
    cube(0, -0.181, 0.096, 0.952, 0.016, 1.19, lcd, 0.01)
    cube(0, -0.191, 0.641, 0.951, 0.006, 0.099, pixel, 0)
    text(-0.298, -0.197, 0.641, 'All', 0.098, lcd)
    text(0.295, -0.197, 0.641, '10:24', 0.098, lcd)
    for row, apps in enumerate([['Clock', 'Date', 'Mail'], ['Memo', 'Addr', 'Calc']]):
        for col, app in enumerate(apps):
            text((col - 1) * 0.285, -0.198, 0.272 - row * 0.388, app, 0.074, pixel)
    torus(-0.285, -0.197, 0.405, 0.078, 0.013, pixel, front)
    wire([(-0.285, -0.2, 0.46), (-0.285, -0.2, 0.405), (-0.24, -0.2, 0.38)], 0.011, pixel, False)
    cube(0, -0.194, 0.405, 0.165, 0.008, 0.155, pixel, 0)
    text(0, -0.201, 0.405, '24', 0.131, lcd)
    cube(0.285, -0.194, 0.405, 0.189, 0.008, 0.13, pixel, 0)
    wire([(0.2, -0.201, 0.462), (0.285, -0.201, 0.395), (0.37, -0.201, 0.462)], 0.011, lcd, False)
    cube(-0.285, -0.194, 0.017, 0.136, 0.008, 0.174, pixel, 0)
    for line in range(3):
        cube(-0.285, -0.2, 0.062 - 0.043 * line, 0.094, 0.006, 0.017, lcd, 0)
    cyl(0, -0.194, 0.059, 0.048, 0.008, pixel, 0, front)
    ball(0, -0.194, -0.034, 0.084, 0.006, 0.039, pixel)
    cube(0.285, -0.194, 0.017, 0.145, 0.008, 0.182, pixel, 0)
    cube(0.285, -0.2, 0.066, 0.105, 0.006, 0.04, lcd, 0)
    text(0.285, -0.2, -0.015, '+', 0.135, lcd)
    cube(0, -0.192, -0.254, 0.951, 0.008, 0.012, pixel, 0)
    for divider in [-0.315, 0.084, 0.315]:
        cube(divider, -0.192, -0.378, 0.013, 0.008, 0.241, pixel, 0)
    for button in [-0.4, 0.4]:
        for level in [-0.321, -0.435]:
            torus(button, -0.199, level, 0.036, 0.009, pixel, front)
    for button in [-0.424, -0.227, 0.227, 0.424]:
        ball(button, -0.156, -0.731, 0.082, 0.035, 0.091, black)
        ball(button, -0.175, -0.731, 0.066, 0.03, 0.075, mod)
    ball(0, -0.153, -0.731, 0.112, 0.036, 0.152, black)
    for level in [-0.785, -0.677]:
        ball(0, -0.175, level, 0.085, 0.03, 0.049, steel)
    cyl(0.913, -0.053, 0, 0.044, 1.457, steel, 0.008)
    cyl(0.913, -0.053, 0.739, 0.054, 0.266, mod, 0.018)
    cyl(0.913, -0.053, -0.804, 0.008, 0.151, bone, 0.003, r2=0.044)
    group(start, x - 0.16, 4.257, z + 0.16)


def network_shelf():
    shelf(1.41, 3.85, 7.95)
    cube(0.044, 3.644, 5.154, 3.382, 1.87, 2.444, iron, 0.08)
    cube(0.044, 2.691, 5.154, 3.32, 0.1, 2.373, black, 0.028)
    for i in range(4):
        x = -1.172 + 0.673 * i
        cube(x, 2.577, 5.171, 0.606, 0.154, 2.085, slate, 0.035)
        cube(x, 2.482, 5.333, 0.477, 0.084, 1.554, mod, 0.03)
        for j in range(9):
            cube(x, 2.431, 5.006 + j * 0.108, 0.328, 0.022, 0.051, rubber, 0.01)
        cube(x, 2.423, 5.961, 0.129, 0.025, 0.052, lime if i != 2 else hot, 0.009)
        text(x, 2.483, 4.347, str(i + 1), 0.195, cream)
    for j in range(4):
        cyl(1.37, 2.611, 6.084 - j * 0.197, 0.046, 0.081, lime if j % 2 else light, 0.01, front)
    torus(1.37, 2.616, 4.442, 0.123, 0.023, steel, front)
    cube(3.451, 3.61, 4.299, 2.807, 1.847, 0.712, steel, 0.065)
    for j in range(8):
        x = 2.376 + j * 0.307
        cube(x, 2.664, 4.249, 0.258, 0.06, 0.246, rubber, 0.013)
        cube(x, 2.645, 4.497, 0.093, 0.043, 0.042, lime if j in [0, 1, 6] else ink, 0.006)
    for i, colour in enumerate([blue, orange]):
        x = 2.376 + i * 0.307
        wire([(x, 2.599, 4.243), (x, 2.058, 4.24), (x + 0.184, 2.083, 5.346 + i * 0.26), (x + 0.084, 3.66, 5.23), (1.436, 4.289, 4.825)], 0.055, colour)


def make_wall(n):
    start = len(scene.objects)
    cube(0, 4.9, 4, 41, 0.25, 25, wall)
    cube(0, 4.66, -6.47, 41, 0.204, 0.7, iron)
    if n in (0, 2):
        width = 24 if n == 0 else 17.4
        worktop(width, 1 if n == 0 else 0)
        feet(width / 2 - 0.504)
    lamp((-4, -6, 10), (0, 0, 1), 5.6, 246 if night else 905, 'a6caff' if night else 'fff1dc')
    lamp((0, -8, 3), (0, 0, 2), 6, 97 if night else 240, 'b5d9ff')
    if n == 1:
        lamp((-5.8, -1, 8.1), (-2, -3, 0), 5.4, 247 if night else 683, '68c6ff' if night else 'c7e1ff')
        lamp((6.6, -1, 8.3), (2, -3, 0), 5.4, 218 if night else 583, 'c982ff' if night else 'cde5ff')
    else:
        lamp((6, 2.6, 8), (0, -2, 0), 3, 345 if night else 685, 'c85bff' if night else 'b4ddff')
        lamp((-8, 2.5, 6), (-3, 1, 1), 4, 358 if night else 872, '37ceff' if night else 'a7dcff')
    if night:
        lamp((8, -1.8, 5.4), (2, 2, 1.2), 3.5, 227, 'f744cc')
        lamp((-7, -1.8, 3), (-1, 0, 1.2), 1.8, 129, '23d9ff')
    if args.print_frames and n != 3:
        group(start, -R * sin(n * pi / 2), R * cos(n * pi / 2), 0, (0, 0, n * pi / 2))
        return
    if n == 0:
        window()
        shelf(3.624, 4.842, 10.977)
        binder(3.336, 4.927)
        books(3.974, 4.927)
        calendar_display()
        stand = len(scene.objects)
        bench_lamp()
        group(stand, -3.206, 0, 0)
        pc()
        keyboard()
        test_equipment()
    if n == 1:
        network_shelf()
        handheld_display(-11.35, 4.7)
        wafer_display(9.75, 5.8)
        die_photo(13.95, 5.8)
        rack = len(scene.objects)
        cube(-8.015, 2.06, -3.232, 5.395, 4.238, 7.1, iron)
        for j in range(6):
            cube(-8.015, -0.085, -0.285 - j * 1.134, 5.2, 0.265, 1.047, red)
            cube(-8.015, -0.29, -0.018 - j * 1.134, 4.838, 0.23, 0.106, tin)
        network_bench()
        group(rack, 9.411, 0, 0)
        shelf(1.41, 7.736, 7.95)
        for i in range(3):
            cube(-0.934 + i * 2.331, 3.451, 8.477, 2.189, 1.73, 1.301, beige)
            cube(-0.934 + i * 2.331, 2.552, 8.624, 1.529, 0.043, 0.491, paper)
            text(-0.934 + i * 2.331, 2.521, 8.624, ["CAT 5e", "CAT 6", "RJ45"][i], 0.251, ink)
    if n == 2:
        instrument()
        bench_supply()
        drawer_bank(5.79, 3.301, 0.018, 6, 5)
        shelf(5.564, 3.349, 6.131)
        drawer_bank(5.79, 3.301, 3.453, 6, 5)
        station = len(scene.objects)
        solder()
        group(station, 1.023, -0.94, 0.027, s=0.812)
        oscillator()
        tools(-3.556, 4.31, 5.695)
        magnifier()
        calipers()
        printed_case()
        boards = len(scene.objects)
        board(-2.198, -4.077, 'Pi 40-pin', 3.54, 4.583, pi_board, 0.176, 0.244)
        board(-1.014, -4.187, 'Uno R3', 3.415, 4.348, uno, 0.061, 0.222)
        board(-0.112, -4.352, 'Nano', 1.322, 2.959, royal, -0.099, 0.226)
        board(0.601, -4.347, 'Pico', 1.439, 3.554, pico, 0.107, 0.219)
        board(1.361, -4.388, 'ESP32', 1.956, 3.518, black, 0.035, 0.231)
        board(2.152, -4.378, 'Pico 2', 1.439, 3.554, pcb, -0.051, 0.219)
        board(2.951, -4.426, 'Teensy', 1.715, 3.542, navy, -0.177, 0.211)
        group(boards, 0, 0, 0.049)
        lamp((0, -4, 3), (0, -4, 0), 2.87, 108, 'fff4dc')
    if n == 3:
        window()
        print_cabinet()
        stock_shelves()
        cube(11.883, 4.655, 1.091, 8.652, 0.467, 15.884, iron)
        cube(11.883, 4.393, 0.862, 8.006, 0.217, 15.363, wood)
        cube(11.883, 4.241, 4.35, 5.951, 0.303, 6.698, iron)
        cube(11.883, 4.053, 4.35, 5.587, 0.161, 6.274, mat('184568', emit=0.5))
        cyl(8.707, 4.025, 0.671, 0.291, 0.749, tin, 0.03, front)
        cube(9.219, 3.656, 0.681, 1.345, 0.219, 0.207, steel)
    group(start, -R * sin(n * pi / 2), R * cos(n * pi / 2), 0, (0, 0, n * pi / 2))


for n in range(4):
    make_wall(n)
g = len(scene.objects)
amp()
guitar()
for i in [-1, 1]:
    rod((-1.87, 0.47, 1.13), (-1.87 + i * 0.716, -0.457, 0.016), 0.065, black)
    rod((-1.87, 0.47, 1.13), (-1.87 + i * 0.463, 0.945, 0.016), 0.065, black)
rod((-1.87, 0.47, 1.13), (-2.17, 0.817, 4.336), 0.069, iron)
lamp((-2, -3, 7), (-0.4, 0, 1), 3, 597, 'ffad6e')
group(g, -14.49, -10.83, -6.808, (0, 0, 2.225), 1.731)
bpy.context.view_layer.update()

for wall_name in args.walls:
    if wall_name == 'boards':
        width = 2400
        samples = 10 if args.print_frames else 32
    elif wall_name == 'lab':
        width = 2140 if night else 2030
        samples = 27 if night else 22
    else:
        width = 1740 if night else 1710
        samples = 21 if night else 17
    scene.render.resolution_x = args.width or width
    scene.render.resolution_y = round(scene.render.resolution_x * 0.95)
    scene.cycles.samples = args.samples or samples
    angle = walls.index(wall_name) * pi / 2
    camera.rotation_euler = (pi / 2, 0, angle)
    filename = f"{wall_name}-{args.lighting}.webp"
    scene.render.filepath = str((args.output / filename).resolve())
    if args.print_frames:
        scene.render.use_persistent_data = True
        scene.render.use_border = scene.render.use_crop_to_border = True
        scene.render.border_min_x, scene.render.border_max_x = 20 / width, 620 / width
        scene.render.border_min_y, scene.render.border_max_y = 1236 / 2280, 1776 / 2280
        scene.render.image_settings.file_format = 'PNG'
        scene.render.filepath = str(args.output.resolve() / 'frame-')
        bpy.ops.render.render(animation=True)
    else:
        bpy.ops.render.render(write_still=True)
