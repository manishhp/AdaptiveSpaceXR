"""Builds the third-person character used by the house tour and exports it as GLB.

Run headless (macOS path shown; adjust for your Blender install):

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
        --python tools/blender/make_character.py -- public/models/character.glb

The character is a stylised low-poly person (about 1.75 m tall, origin at the feet,
facing -Y in Blender which becomes +Z in glTF/three.js). Every body part is rigidly
skinned to one bone. Three in-place actions are exported: Idle, Walk and Run.
"""

import math
import sys

import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "character.glb"
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS


# ---------------------------------------------------------------- materials
def make_mat(name, color, rough=0.7, metal=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return m


SKIN = make_mat("Skin", (0.80, 0.56, 0.42), 0.55)
SHIRT = make_mat("Shirt", (0.13, 0.36, 0.42), 0.8)
PANTS = make_mat("Pants", (0.12, 0.13, 0.18), 0.85)
SHOES = make_mat("Shoes", (0.32, 0.20, 0.12), 0.45)
SOLE = make_mat("Sole", (0.9, 0.88, 0.84), 0.6)
HAIR = make_mat("Hair", (0.10, 0.06, 0.04), 0.6)
EYES = make_mat("Eyes", (0.03, 0.03, 0.04), 0.2)


# ------------------------------------------------------------ mesh helpers
parts = []


def finish(obj, material, bone, bevel=0.0, smooth=True):
    obj.data.materials.append(material)
    if bevel > 0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if smooth:
        obj.data.shade_smooth()
    vg = obj.vertex_groups.new(name=bone)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    parts.append(obj)
    return obj


def limb(a, b, r1, r2, material, bone, verts=16):
    """Tapered cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=d.length,
                                    location=(a + b) / 2)
    obj = bpy.context.active_object
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(obj, material, bone)


def sphere(loc, scale, material, bone, segs=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=segs // 2, radius=1, location=loc)
    obj = bpy.context.active_object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(obj, material, bone)


def box(loc, size, material, bone, bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.scale = size
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(obj, material, bone, bevel=bevel, smooth=False)


# ------------------------------------------------------------ joint layout
HIP_Z, KNEE_Z, ANKLE_Z = 0.95, 0.52, 0.09
LEG_X = 0.095
SHOULDER = (0.205, 0.0, 1.42)
ELBOW_Z, WRIST_Z = 1.15, 0.92
ARM_OUT = 0.03  # arms hang slightly away from the body

# ------------------------------------------------------------ body parts
# Pelvis / belt
box((0, 0, 0.93), (0.33, 0.2, 0.16), PANTS, "hips", bevel=0.05)
# Torso (tapered, slightly flattened front-back)
torso = limb((0, 0, 0.98), (0, 0, 1.44), 0.155, 0.19, SHIRT, "spine", verts=24)
torso.scale = (1, 0.68, 1)
bpy.context.view_layer.objects.active = torso
bpy.ops.object.transform_apply(scale=True)
sphere((0, 0, 1.40), (0.205, 0.13, 0.07), SHIRT, "spine")  # rounded shoulders
# Neck + head
limb((0, 0, 1.42), (0, 0, 1.54), 0.048, 0.045, SKIN, "neck")
sphere((0, -0.005, 1.645), (0.105, 0.115, 0.125), SKIN, "head")
sphere((0, 0.018, 1.675), (0.112, 0.118, 0.115), HAIR, "head")  # hair cap, offset back
sphere((0.038, -0.104, 1.655), (0.014, 0.008, 0.016), EYES, "head", segs=12)
sphere((-0.038, -0.104, 1.655), (0.014, 0.008, 0.016), EYES, "head", segs=12)
sphere((0, -0.118, 1.625), (0.016, 0.02, 0.022), SKIN, "head", segs=12)  # nose

for side, s in (("L", 1), ("R", -1)):
    sx = SHOULDER[0] * s
    elbow = (s * (SHOULDER[0] + ARM_OUT), 0.0, ELBOW_Z)
    wrist = (s * (SHOULDER[0] + ARM_OUT + 0.005), -0.01, WRIST_Z)
    sphere((sx, 0, SHOULDER[2]), (0.062, 0.062, 0.062), SHIRT, f"upperarm.{side}")
    limb((sx, 0, SHOULDER[2]), elbow, 0.058, 0.047, SHIRT, f"upperarm.{side}")
    limb(elbow, wrist, 0.043, 0.035, SKIN, f"forearm.{side}")
    sphere((wrist[0], wrist[1] - 0.005, wrist[2] - 0.06), (0.032, 0.045, 0.07), SKIN, f"forearm.{side}")
    # legs
    lx = LEG_X * s
    limb((lx, 0, HIP_Z - 0.02), (lx, 0, KNEE_Z), 0.078, 0.062, PANTS, f"thigh.{side}")
    sphere((lx, 0, KNEE_Z), (0.062, 0.062, 0.062), PANTS, f"shin.{side}")
    limb((lx, 0, KNEE_Z), (lx, 0, ANKLE_Z + 0.02), 0.06, 0.047, PANTS, f"shin.{side}")
    box((lx, -0.04, 0.055), (0.1, 0.25, 0.08), SHOES, f"foot.{side}", bevel=0.03)
    box((lx, -0.04, 0.012), (0.104, 0.254, 0.024), SOLE, f"foot.{side}", bevel=0.008)

# Join all parts into one skinned mesh
bpy.ops.object.select_all(action="DESELECT")
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.active_object
body.name = "CharacterMesh"

# ------------------------------------------------------------ armature
arm_data = bpy.data.armatures.new("Rig")
rig = bpy.data.objects.new("Character", arm_data)
scene.collection.objects.link(rig)
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")

FWD = Vector((0, -1, 0))


def bone(name, head, tail, parent=None):
    eb = arm_data.edit_bones.new(name)
    eb.head, eb.tail = Vector(head), Vector(tail)
    eb.align_roll(FWD)  # bone Z axis points forward, so local X is the swing axis
    if parent:
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = False
    return eb


bone("root", (0, 0, 0), (0, 0, 0.3))
bone("hips", (0, 0, HIP_Z), (0, 0, 1.05), "root")
bone("spine", (0, 0, 1.0), (0, 0, 1.40), "hips")
bone("neck", (0, 0, 1.42), (0, 0, 1.54), "spine")
bone("head", (0, 0, 1.54), (0, 0, 1.78), "neck")
for side, s in (("L", 1), ("R", -1)):
    sx = SHOULDER[0] * s
    bone(f"upperarm.{side}", (sx, 0, SHOULDER[2]), (s * (SHOULDER[0] + ARM_OUT), 0, ELBOW_Z), "spine")
    bone(f"forearm.{side}", (s * (SHOULDER[0] + ARM_OUT), 0, ELBOW_Z), (s * (SHOULDER[0] + ARM_OUT), -0.01, WRIST_Z), f"upperarm.{side}")
    lx = LEG_X * s
    bone(f"thigh.{side}", (lx, 0, HIP_Z), (lx, 0, KNEE_Z), "hips")
    bone(f"shin.{side}", (lx, 0, KNEE_Z), (lx, 0, ANKLE_Z), f"thigh.{side}")
    bone(f"foot.{side}", (lx, 0, ANKLE_Z), (lx, -0.16, ANKLE_Z), f"shin.{side}")
bpy.ops.object.mode_set(mode="OBJECT")

body.parent = rig
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig

# ------------------------------------------------------------ animation
D = math.radians
# Sign conventions (verified with test renders): +X rotation on a downward bone
# swings it forward for legs/arms and leans the spine forward; knees bend negative.
LEG_FWD = 1.0
KNEE = -1.0


def new_action(name):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if rig.animation_data is None:
        rig.animation_data_create()
    rig.animation_data.action = act
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    return act


def key(frame, rots, hips_up=0.0):
    pbs = rig.pose.bones
    for pb in pbs:
        r = rots.get(pb.name, (0, 0, 0))
        pb.rotation_euler = tuple(D(v) for v in r)
        pb.keyframe_insert("rotation_euler", frame=frame)
    pbs["hips"].location = (0, hips_up, 0)  # bone local Y is world up for the hips
    pbs["hips"].keyframe_insert("location", frame=frame)


def gait(name, frames, thigh, knee_swing, knee_stance, arm, elbow, bob, lean):
    new_action(name)
    samples = 16
    for i in range(samples + 1):
        p = i / samples
        t = 2 * math.pi * p
        rots = {}
        for side, ph in (("L", 0.0), ("R", math.pi)):
            swing = math.sin(t + ph)
            # knee bends most while the leg swings forward (lifting the foot)
            bend = knee_stance + knee_swing * max(0.0, math.sin(t + ph + math.pi / 2)) ** 1.5
            rots[f"thigh.{side}"] = (LEG_FWD * thigh * swing, 0, 0)
            rots[f"shin.{side}"] = (KNEE * bend, 0, 0)
            rots[f"foot.{side}"] = (LEG_FWD * -0.3 * thigh * swing, 0, 0)
            # arms swing opposite to the leg on the same side
            a = -arm * swing
            rots[f"upperarm.{side}"] = (LEG_FWD * a, 0, 0)
            rots[f"forearm.{side}"] = (LEG_FWD * (elbow + 0.4 * elbow * max(0.0, -swing)), 0, 0)
        rots["spine"] = (LEG_FWD * lean, 3 * math.sin(t), 0)
        rots["head"] = (-LEG_FWD * lean * 0.6, -2 * math.sin(t), 0)
        rots["hips"] = (0, -4 * math.sin(t), 0)
        key(1 + p * frames, rots, hips_up=bob * math.cos(2 * t) - bob)


gait("Walk", 32, thigh=24, knee_swing=48, knee_stance=6, arm=18, elbow=14, bob=0.022, lean=3)
gait("Run", 20, thigh=42, knee_swing=85, knee_stance=14, arm=40, elbow=70, bob=0.045, lean=11)

new_action("Idle")
for i in range(5):
    p = i / 4
    t = 2 * math.pi * p
    breathe = math.sin(t)
    key(1 + p * 90, {
        "spine": (LEG_FWD * (1.2 * breathe + 1), 0, 0),
        "neck": (0, 0, 0),
        "head": (LEG_FWD * -1.0 * breathe, 4 * math.sin(t), 0),
        "upperarm.L": (LEG_FWD * 1.5 * breathe, 0, 0),
        "upperarm.R": (LEG_FWD * -1.5 * breathe, 0, 0),
        "forearm.L": (LEG_FWD * 8, 0, 0),
        "forearm.R": (LEG_FWD * 8, 0, 0),
        "shin.L": (KNEE * 2, 0, 0),
        "shin.R": (KNEE * 3, 0, 0),
    }, hips_up=-0.004 * (1 - math.cos(t)))

# Make the cycles loop cleanly
for act in bpy.data.actions:
    for fc in getattr(act, "fcurves", []) or []:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"

rig.animation_data.action = bpy.data.actions["Idle"]
scene.frame_start, scene.frame_end = 1, 91

if "--render" in sys.argv:
    # Leave the scene in memory for the test-render script; don't export.
    pass
else:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        export_animation_mode="ACTIONS",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_force_sampling=True,
    )
    print("Exported", OUT)
