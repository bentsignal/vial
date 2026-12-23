"""Models and renders the vial of blood that the icons are cut from.

    blender -b --factory-startup --python-exit-code 1 --python tools/vial.py -- OUT.png [size] [samples] [scene|cutout|lens]

`scene` is the vial in the dark. `cutout` is the vial alone on a transparent background with more
light, for the sizes where the dark would only be a smudge. `lens` is a camera lens in the same
light, for screenshots.
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
OUT = args[0]
SIZE = int(args[1]) if len(args) > 1 else 512
SAMPLES = int(args[2]) if len(args) > 2 else 128
KIND = args[3] if len(args) > 3 else "scene"
CUTOUT = KIND == "cutout"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------------------------------------------------------------- geometry

def fillet(points, steps=8):
    """Rounds the corners of a profile. Each point is (r, z, corner radius)."""
    out = []
    for i, (r, z, c) in enumerate(points):
        p = Vector((r, z))
        if c == 0 or i == 0 or i == len(points) - 1:
            out.append(p)
            continue
        a = Vector(points[i - 1][:2]) - p
        b = Vector(points[i + 1][:2]) - p
        c = min(c, a.length * 0.49, b.length * 0.49)
        p0, p2 = p + a.normalized() * c, p + b.normalized() * c
        for s in range(steps + 1):
            t = s / steps
            out.append(p0 * (1 - t) ** 2 + p * 2 * t * (1 - t) + p2 * t * t)
    return out


def lathe(name, profile, material, segments=192, wobble=0.0):
    verts, faces = [], []
    n = len(profile)
    for s in range(segments):
        a = 2 * math.pi * s / segments
        for p in profile:
            r = p.x * (1 + wobble * math.sin(3 * a + p.y * 2.1) + wobble * 0.6 * math.sin(5 * a - p.y * 3.3))
            verts.append((r * math.cos(a), r * math.sin(a), p.y))
    for s in range(segments):
        t = (s + 1) % segments
        for i in range(n - 1):
            faces.append((s * n + i, t * n + i, t * n + i + 1, s * n + i + 1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()
    ob.select_set(False)
    ob.data.materials.append(material)
    return ob


# ---------------------------------------------------------------- materials

def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    n.clear()
    return m, n, m.node_tree.links, n.new("ShaderNodeOutputMaterial")


def principled(nodes, **values):
    p = nodes.new("ShaderNodeBsdfPrincipled")
    for key, value in values.items():
        p.inputs[key.replace("_", " ")].default_value = value
    return p


def noise(nodes, links, scale, detail=4.0, stretch=(1, 1, 1)):
    co = nodes.new("ShaderNodeTexCoord")
    mp = nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    tx = nodes.new("ShaderNodeTexNoise")
    tx.inputs["Scale"].default_value = scale
    tx.inputs["Detail"].default_value = detail
    links.new(co.outputs["Object"], mp.inputs["Vector"])
    links.new(mp.outputs["Vector"], tx.inputs["Vector"])
    return tx.outputs["Fac"]


def ramp(nodes, links, source, a, b, low=0.0, high=1.0):
    r = nodes.new("ShaderNodeMapRange")
    r.interpolation_type = "SMOOTHSTEP"
    for key, value in (("From Min", a), ("From Max", b), ("To Min", low), ("To Max", high)):
        r.inputs[key].default_value = value
    links.new(source, r.inputs["Value"])
    return r.outputs["Result"]


def glass():
    m, n, l, out = material("glass")
    p = principled(n, Base_Color=(0.93, 0.97, 0.96, 1), Transmission_Weight=1.0, IOR=1.5)
    l.new(ramp(n, l, noise(n, l, 3.0), 0.45, 0.8, 0.0, 0.10), p.inputs["Roughness"])
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.03
    l.new(noise(n, l, 1.6, 2.0), bump.inputs["Height"])
    l.new(bump.outputs["Normal"], p.inputs["Normal"])
    # Light on its way to the blood goes straight through; the camera still sees glass.
    path = n.new("ShaderNodeLightPath")
    either = n.new("ShaderNodeMath")
    either.operation = "MAXIMUM"
    l.new(path.outputs["Is Shadow Ray"], either.inputs[0])
    l.new(path.outputs["Is Diffuse Ray"], either.inputs[1])
    clear = n.new("ShaderNodeBsdfTransparent")
    clear.inputs["Color"].default_value = (0.9, 0.9, 0.9, 1)
    mix = n.new("ShaderNodeMixShader")
    l.new(either.outputs["Value"], mix.inputs["Fac"])
    l.new(p.outputs["BSDF"], mix.inputs[1])
    l.new(clear.outputs["BSDF"], mix.inputs[2])
    l.new(mix.outputs["Shader"], out.inputs["Surface"])
    return m


def blood():
    """Clear at the edges where it is thin, almost black where it is deep."""
    m, n, l, out = material("blood")
    p = principled(n, Base_Color=(0.9, 0.05, 0.04, 1), Transmission_Weight=1.0, IOR=1.38, Roughness=0.04)
    body = principled(n, Base_Color=(0.15, 0.0009, 0.0018, 1), Roughness=0.12, IOR=1.4,
                      Subsurface_Weight=0.6, Subsurface_Scale=0.12)
    body.inputs["Subsurface Radius"].default_value = (1.0, 0.06, 0.04)
    mix = n.new("ShaderNodeMixShader")
    mix.inputs["Fac"].default_value = 0.9
    l.new(p.outputs["BSDF"], mix.inputs[1])
    l.new(body.outputs["BSDF"], mix.inputs[2])
    v = n.new("ShaderNodeVolumeAbsorption")
    v.inputs["Color"].default_value = (0.86, 0.02, 0.02, 1)
    v.inputs["Density"].default_value = 9.0
    l.new(mix.outputs["Shader"], out.inputs["Surface"])
    l.new(v.outputs["Volume"], out.inputs["Volume"])
    return m


def residue():
    """The film blood leaves on the inside of the glass above its surface."""
    m, n, l, out = material("residue")
    clear = n.new("ShaderNodeBsdfTransparent")
    tint = n.new("ShaderNodeBsdfTransparent")
    tint.inputs["Color"].default_value = (0.50, 0.012, 0.010, 1)
    body = principled(n, Base_Color=(0.16, 0.001, 0.002, 1), Roughness=0.15)
    film = n.new("ShaderNodeMixShader")
    film.inputs["Fac"].default_value = 0.45
    l.new(tint.outputs["BSDF"], film.inputs[1])
    l.new(body.outputs["BSDF"], film.inputs[2])
    streaks = noise(n, l, 3.2, 5.0, (1, 1, 0.22))
    geo = n.new("ShaderNodeNewGeometry")
    xyz = n.new("ShaderNodeSeparateXYZ")
    l.new(geo.outputs["Position"], xyz.inputs["Vector"])
    height = ramp(n, l, xyz.outputs["Z"], LEVEL, SHOULDER + 0.25, 0.30, -0.16)
    add = n.new("ShaderNodeMath")
    l.new(streaks, add.inputs[0])
    l.new(height, add.inputs[1])
    mix = n.new("ShaderNodeMixShader")
    l.new(ramp(n, l, add.outputs["Value"], 0.52, 0.66), mix.inputs["Fac"])
    l.new(clear.outputs["BSDF"], mix.inputs[1])
    l.new(film.outputs["Shader"], mix.inputs[2])
    l.new(mix.outputs["Shader"], out.inputs["Surface"])
    return m


def metal():
    m, n, l, out = material("metal")
    p = principled(n, Base_Color=(0.055, 0.052, 0.055, 1), Metallic=1.0)
    l.new(ramp(n, l, noise(n, l, 5.0, 8.0), 0.35, 0.7, 0.22, 0.5), p.inputs["Roughness"])
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.10
    bump.inputs["Distance"].default_value = 0.02
    l.new(noise(n, l, 22.0, 6.0, (1, 1, 6)), bump.inputs["Height"])
    l.new(bump.outputs["Normal"], p.inputs["Normal"])
    l.new(p.outputs["BSDF"], out.inputs["Surface"])
    return m


def floor():
    """Polished black, just rough enough to blur what stands on it."""
    m, n, l, out = material("floor")
    p = principled(n, Base_Color=(0.003, 0.003, 0.0035, 1), Roughness=0.17, IOR=1.5)
    l.new(p.outputs["BSDF"], out.inputs["Surface"])
    return m


# ---------------------------------------------------------------- the vial

R, WALL = 0.74, 0.07
SHOULDER, NECK, TOP = 2.10, 2.50, 2.82
LEVEL = 1.70

def vial():
    outer = [(0, 0.05, 0), (0.42, 0.05, 0.1), (0.50, 0.0, 0.06), (R, 0.0, 0.14), (R, SHOULDER, 0.42),
             (0.38, NECK - 0.10, 0.20), (0.38, NECK + 0.05, 0.05), (0.49, NECK + 0.09, 0.05),
             (0.49, TOP, 0.05), (0.27, TOP, 0.04)]
    inner = [(0.27, NECK - 0.1, 0.2), (R - WALL, SHOULDER - 0.05, 0.40), (R - WALL, 0.16, 0.20), (0, 0.13, 0)]
    lathe("glass", fillet(outer + inner), glass(), wobble=0.0012)

    # The blood reaches a hair into the glass, so there is no air between the two.
    grip = R - WALL + 0.006
    lathe("blood", fillet([(0, 0.124, 0), (grip, 0.154, 0.20), (grip, LEVEL + 0.075, 0), (grip - 0.022, LEVEL + 0.035, 0.02),
                           (grip - 0.10, LEVEL, 0.06), (0, LEVEL - 0.005, 0)]), blood())
    film = [(grip - 0.012, LEVEL + 0.03, 0), (grip - 0.012, SHOULDER - 0.055, 0.40), (0.265, NECK - 0.1, 0)]
    lathe("residue", fillet(film), residue())

    # A crimped cap of blackened steel, and the rubber under it.
    steel = metal()
    lathe("cap", fillet([(0.0, TOP + 0.13, 0), (0.18, TOP + 0.13, 0.01), (0.20, TOP + 0.16, 0.02), (0.47, TOP + 0.16, 0.05),
                         (0.55, TOP + 0.10, 0.05), (0.55, NECK + 0.12, 0.03), (0.52, NECK + 0.045, 0.04),
                         (0.42, NECK + 0.03, 0.02), (0.42, NECK + 0.07, 0)]), steel)
    rubber, n, l, out = material("rubber")
    l.new(principled(n, Base_Color=(0.02, 0.004, 0.004, 1), Roughness=0.5).outputs["BSDF"], out.inputs["Surface"])
    lathe("stopper", fillet([(0, TOP + 0.10, 0), (0.45, TOP + 0.10, 0.02), (0.45, TOP + 0.005, 0.02), (0.262, TOP + 0.005, 0.01),
                             (0.262, NECK - 0.06, 0.05), (0, NECK - 0.06, 0)]), rubber)


    if not CUTOUT:
        bpy.ops.mesh.primitive_plane_add(size=60)
        bpy.context.object.data.materials.append(floor())


def lens():
    """Built looking up, then turned to face the camera."""
    black, n, l, out = material("black")
    l.new(principled(n, Base_Color=(0.012, 0.012, 0.013, 1), Roughness=0.34, Metallic=0.4).outputs["BSDF"], out.inputs["Surface"])
    parts = [lathe("barrel", fillet([(1.18, -1.2, 0), (1.34, -1.2, 0.03), (1.34, 0.30, 0.09), (1.16, 0.36, 0.05), (1.12, 0.20, 0.03)]), metal())]
    steps = [(1.12, 0.22, 0)]
    for i in range(6):
        r, z = 1.10 - i * 0.075, 0.16 - i * 0.085
        steps += [(r, z, 0.012), (r - 0.012, z - 0.05, 0.012), (r - 0.06, z - 0.055, 0.012)]
    parts.append(lathe("steps", fillet(steps + [(0.60, -0.75, 0), (0, -0.75, 0)], 4), black))

    # Seven blades around the hole, each lying on the next.
    blade, n, l, out = material("blade")
    l.new(principled(n, Base_Color=(0.10, 0.095, 0.10, 1), Roughness=0.42, Metallic=0.8).outputs["BSDF"], out.inputs["Surface"])
    for i in range(7):
        a = 2 * math.pi * i / 7
        mesh = bpy.data.meshes.new("blade")
        hole, wide = 0.36, 0.80
        points = [(hole, -0.52), (hole, 0.34), (wide, 0.60), (wide, -0.60)]
        mesh.from_pydata([(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), -0.42 + 0.16 * y)
                          for x, y in points], [], [(0, 1, 2, 3)])
        ob = bpy.data.objects.new("blade", mesh)
        scene.collection.objects.link(ob)
        ob.data.materials.append(blade)
        parts.append(ob)

    # What looks back.
    eye, n, l, out = material("eye")
    co = n.new("ShaderNodeTexCoord")
    length = n.new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    l.new(co.outputs["Object"], length.inputs[0])
    e = n.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (1.0, 0.03, 0.02, 1)
    l.new(ramp(n, l, length.outputs["Value"], 0.50, 0.78, 0.62, 0.05), e.inputs["Strength"])
    l.new(e.outputs["Emission"], out.inputs["Surface"])
    parts.append(lathe("eye", [Vector((0, -0.55)), Vector((0.55, -0.55))], eye))

    def dome(name, r, z, rise, tint):
        curve = [Vector((r * t / 24, z + rise * (1 - (t / 24) ** 2))) for t in range(25)]
        back = [Vector((p.x, p.y - 0.05)) for p in reversed(curve)]
        m, n, l, out = material(name)
        l.new(principled(n, Base_Color=tint, Transmission_Weight=1.0, IOR=1.6, Roughness=0.0).outputs["BSDF"], out.inputs["Surface"])
        parts.append(lathe(name, curve + back, m))

    dome("front element", 1.10, 0.08, 0.26, (1.0, 0.86, 0.84, 1))
    dome("inner element", 0.80, -0.30, 0.16, (1.0, 0.70, 0.66, 1))
    turn = Matrix.Translation((0, 0, 1.3)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    for ob in parts:
        ob.matrix_world = turn @ ob.matrix_world


lens() if KIND == "lens" else vial()


# ---------------------------------------------------------------- light and camera

def panel(name, at, target, size, strength, color, seen=True, floor=True):
    """A light that fades towards its edges, so its reflection has none. `seen` is whether it
    shows up in the glass at all, `floor` whether anything mirrors it."""
    m, n, l, out = material(name)
    co = n.new("ShaderNodeTexCoord")
    xyz = n.new("ShaderNodeSeparateXYZ")
    l.new(co.outputs["Object"], xyz.inputs["Vector"])
    power = None
    for axis in "XY":
        away = n.new("ShaderNodeMath")
        away.operation = "ABSOLUTE"
        l.new(xyz.outputs[axis], away.inputs[0])
        times = n.new("ShaderNodeMath")
        times.operation = "MULTIPLY"
        times.inputs[1].default_value = strength
        if power is not None:
            l.new(power, times.inputs[1])
        l.new(ramp(n, l, away.outputs["Value"], 0.05, 1.0, 1.0, 0.0), times.inputs[0])
        power = times.outputs["Value"]
    e = n.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*color, 1)
    l.new(power, e.inputs["Strength"])
    l.new(e.outputs["Emission"], out.inputs["Surface"])
    bpy.ops.mesh.primitive_plane_add(size=2, location=at)
    ob = bpy.context.object
    ob.scale = (size[0] / 2, size[1] / 2, 1)
    ob.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    ob.data.materials.append(m)
    ob.visible_camera = ob.visible_shadow = False
    ob.visible_glossy = seen and floor
    ob.visible_transmission = seen


world = bpy.data.worlds.new("night")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.0012, 0.0012, 0.0018, 1)

middle = (0, 0, 1.5)
panel("rim left", (-3.6, 2.0, 2.4), middle, (1.2, 6.0), 16, (0.80, 0.90, 1.0))
panel("rim right", (3.4, 2.4, 2.0), middle, (0.8, 6.0), 9, (1.0, 0.84, 0.78))
panel("ember", (0.4, 4.0, 0.5), (0, 0, 0.7), (3.4, 2.6), 5, (1.0, 0.13, 0.08), floor=False)
panel("window", (-2.7, -3.6, 4.2), middle, (1.1, 3.6), 5, (0.95, 0.97, 1.0))
if KIND == "lens":
    panel("softbox", (2.6, -4.2, 3.6), (0, 0, 1.3), (2.2, 2.2), 7, (1.0, 0.9, 0.88))
    panel("inside", (-0.4, -5.0, 1.8), (0, 0, 1.3), (3, 3), 10, (1.0, 0.5, 0.45), seen=False)
panel("front", (-3.0, -4.4, 1.1), (0, 0, 1.0), (3.0, 2.4), 60 if CUTOUT else 5.5, (1.0, 0.7, 0.65), seen=False)

cam = bpy.data.cameras.new("camera")
cam.lens = 112 if KIND == "lens" else 92
eye = bpy.data.objects.new("camera", cam)
eye.location = (-2.6, -10.2, 2.7) if KIND == "lens" else (0, -10.6, 2.75)
eye.rotation_euler = (Vector((0, 0, 1.33 if KIND == "lens" else 1.49)) - eye.location).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(eye)
scene.camera = eye

# ---------------------------------------------------------------- render

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            break
    except TypeError:
        continue
print("rendering on", scene.cycles.device)
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 32
scene.cycles.transmission_bounces = 24
scene.cycles.transparent_max_bounces = 24
scene.cycles.glossy_bounces = 12
scene.cycles.blur_glossy = 0.3
scene.cycles.sample_clamp_indirect = 8
scene.render.film_transparent = CUTOUT
scene.cycles.film_transparent_glass = False
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
