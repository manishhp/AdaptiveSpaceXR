"""Builds the player character (male + female body variants) and exports it as GLB.

Run headless (or `npm run character`, which finds Blender for you):

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
        --python tools/blender/make_character.py -- public/models/character.glb

Optional: `-- out.glb --preview preview.png` also renders a quick Workbench preview
of both bodies side by side (handy to check proportions after editing).

What is exported
----------------
* Two armatures, `Rig_M` (1.78 m) and `Rig_F` (1.68 m), each with its own skinned
  body mesh (`Body_M`, `Body_F`). Bone names are prefixed with `M_` / `F_`
  (`M_hips`, `F_upperarm_L`...) so glTF node names stay unique; the game strips
  the prefix. Bones: root, hips, spine, chest, neck, head, upperarm/forearm/
  hand/fingers _L/_R, thigh/shin/foot _L/_R.
* The bodies are smooth lofted meshes with blended joint weights (knees, elbows,
  waist and shoulders bend softly instead of breaking like rigid parts).
* Faces are split into *region materials* so the game can dress the character by
  recolouring regions (t-shirt vs tank top vs long sleeves, shorts vs trousers,
  boots...): Skin, Chest, Belly, Pelvis, Shoulder, UpperArm, Forearm, ThighTop,
  ThighLow, Shin, Ankle, Shoe, Sole, EyeWhite, Iris, Brow, Lip.
* No animation clips: every motion (locomotion, jumps, activity poses) is
  procedural in src/player/ so it can blend freely and adapt to seat heights.
* Body landmarks are stored as glTF extras on each armature (`params`, JSON) for
  hair, garments and accessories built at runtime.

Coordinates: Blender -Y is the character's front (becomes +Z in three.js),
+X is the character's left side, origin between the feet on the floor.
"""

import json
import math
import sys

import bmesh
import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS and not ARGS[0].startswith("--") else "character.glb"
PREVIEW = ARGS[ARGS.index("--preview") + 1] if "--preview" in ARGS else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def clamp(x, a, b):
    return max(a, min(b, x))


def smoothstep(a, b, x):
    t = clamp((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def spow(v, e):
    return math.copysign(abs(v) ** e, v)


# ---------------------------------------------------------------- materials
REGIONS = {
    "Skin": (0.80, 0.58, 0.45), "Chest": (0.15, 0.30, 0.45), "Belly": (0.15, 0.30, 0.45),
    "Pelvis": (0.20, 0.20, 0.24), "Shoulder": (0.15, 0.30, 0.45), "UpperArm": (0.80, 0.58, 0.45),
    "Forearm": (0.80, 0.58, 0.45), "ThighTop": (0.20, 0.20, 0.24), "ThighLow": (0.20, 0.20, 0.24),
    "Shin": (0.20, 0.20, 0.24), "Ankle": (0.20, 0.20, 0.24), "Shoe": (0.25, 0.16, 0.10),
    "Sole": (0.90, 0.88, 0.84), "EyeWhite": (0.93, 0.92, 0.90), "Iris": (0.12, 0.07, 0.04),
    "Brow": (0.10, 0.06, 0.04), "Lip": (0.70, 0.40, 0.36),
}
MATS = {}
for name, col in REGIONS.items():
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.6
    m.diffuse_color = (*col, 1.0)
    MATS[name] = m
MAT_NAMES = list(REGIONS.keys())


# ---------------------------------------------------------------- geometry builder
class Builder:
    def __init__(self):
        self.verts, self.weights, self.faces, self.fmat = [], [], [], []

    def vert(self, p, w):
        self.verts.append(Vector(p))
        tot = sum(w.values()) or 1.0
        self.weights.append({k: v / tot for k, v in w.items() if v > 1e-4})
        return len(self.verts) - 1

    def loft(self, rings, mat, wfn, cap0=True, cap1=True):
        """rings: list of equal-length point lists. mat: name or fn(face centre)."""
        n = len(rings[0])
        idx = [[self.vert(p, wfn(p)) for p in ring] for ring in rings]
        for i in range(len(rings) - 1):
            for j in range(n):
                q = (idx[i][j], idx[i][(j + 1) % n], idx[i + 1][(j + 1) % n], idx[i + 1][j])
                c = sum((self.verts[k] for k in q), Vector()) / 4
                self.faces.append(q)
                self.fmat.append(mat(c) if callable(mat) else mat)
        for ring_i, use in ((0, cap0), (len(rings) - 1, cap1)):
            if not use:
                continue
            ring = rings[ring_i]
            c = sum(ring, Vector()) / n
            ci = self.vert(c, wfn(c))
            for j in range(n):
                f = (idx[ring_i][j], idx[ring_i][(j + 1) % n], ci)
                self.faces.append(f)
                self.fmat.append(mat(c) if callable(mat) else mat)

    def sphere(self, centre, radii, mat, w, segs=20, rings=12, deform=None):
        centre = Vector(centre)
        pts = []
        for i in range(1, rings):
            th = math.pi * i / rings
            ring = []
            for j in range(segs):
                ph = 2 * math.pi * j / segs
                v = Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)))
                if deform:
                    v = deform(v)
                ring.append(centre + Vector((v.x * radii[0], v.y * radii[1], v.z * radii[2])))
            pts.append(ring)
        top = centre + Vector((0, 0, radii[2] * (deform(Vector((0, 0, 1))).z if deform else 1)))
        bot = centre - Vector((0, 0, radii[2]))
        wf = w if callable(w) else (lambda p: w)
        it = self.vert(top, wf(top))
        ib = self.vert(bot, wf(bot))
        idx = [[self.vert(p, wf(p)) for p in ring] for ring in pts]
        for j in range(segs):
            self.faces.append((it, idx[0][j], idx[0][(j + 1) % segs]))
            self.fmat.append(mat)
            self.faces.append((ib, idx[-1][(j + 1) % segs], idx[-1][j]))
            self.fmat.append(mat)
        for i in range(len(idx) - 1):
            for j in range(segs):
                self.faces.append((idx[i][j], idx[i + 1][j], idx[i + 1][(j + 1) % segs], idx[i][(j + 1) % segs]))
                self.fmat.append(mat)

    def capsule(self, a, b, r, mat, w, segs=10):
        """Rounded tube from a to b (both ends domed)."""
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        ref = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
        u = axis.cross(ref).normalized()
        v = axis.cross(u).normalized()
        rings = []
        steps = [(-1, 0.0), (-0.7, 0.0), (-0.3, 0.0), (0, 0.0), (0, 1.0), (0.3, 1.0), (0.7, 1.0), (1, 1.0)]
        for k, t in steps:
            ang = k * math.pi / 2  # -90..0 for the start dome, 0..90 end dome
            rr = r * math.cos(ang)
            base = a.lerp(b, t) + axis * (r * math.sin(ang))
            rings.append([base + (u * math.cos(2 * math.pi * j / segs) + v * math.sin(2 * math.pi * j / segs)) * max(rr, 1e-4)
                          for j in range(segs)])
        self.loft(rings, mat, w if callable(w) else (lambda p: w))


def ring_z(cx, cy, z, a, f, b, segs=28, e=0.85, mod=None):
    pts = []
    for k in range(segs):
        t = 2 * math.pi * k / segs
        c, s = math.cos(t), math.sin(t)
        x = a * spow(c, e)
        y = (f if s < 0 else b) * spow(s, e)
        if mod:
            x, y = mod(x, y, z)
        pts.append(Vector((cx + x, cy + y, z)))
    return pts


def ring_y(cx, y, cz, a, top, bottom, segs=20, e=0.8):
    pts = []
    for k in range(segs):
        t = 2 * math.pi * k / segs
        c, s = math.cos(t), math.sin(t)
        pts.append(Vector((cx + a * spow(c, e), y, cz + (top if s > 0 else bottom) * spow(s, e))))
    return pts


# ---------------------------------------------------------------- body definitions
MALE = dict(
    key="M", height=1.78, zs=1.0, female=False,
    torso=[(0.775, .06, .045, .05), (0.80, .105, .060, .080), (0.84, .150, .082, .102), (0.90, .172, .100, .118),
           (0.96, .168, .098, .112), (1.02, .155, .094, .098), (1.08, .152, .096, .094), (1.15, .160, .104, .096),
           (1.22, .172, .112, .100), (1.29, .184, .116, .104), (1.35, .192, .112, .104), (1.40, .190, .102, .100),
           (1.44, .170, .088, .092), (1.47, .120, .066, .072), (1.49, .070, .052, .056), (1.50, .052, .046, .050)],
    shoulder_x=0.195, arm=dict(delt=.056, bicep=.051, elbow=.041, fore=.045, wrist=.031),
    hand=dict(palm=.095, thick=.022, width=.041, finger=.088, fr=.0098),
    leg_x=0.092, leg=dict(top=.090, thigh=.080, above_knee=.060, knee=.051, calf=.058, calf_back=.068, low=.044, ankle=.036),
    neck=(.052, .047), head=(.093, .108, .120), jaw=0.26, shoe=1.0, bust=0.0,
)
FEMALE = dict(
    key="F", height=1.68, zs=1.68 / 1.78, female=True,
    torso=[(0.775, .06, .045, .05), (0.80, .11, .062, .085), (0.84, .160, .084, .112), (0.90, .182, .100, .126),
           (0.96, .172, .094, .114), (1.02, .146, .086, .094), (1.08, .130, .082, .086), (1.15, .138, .088, .087),
           (1.22, .148, .098, .089), (1.29, .156, .100, .092), (1.35, .163, .096, .093), (1.40, .162, .089, .090),
           (1.44, .147, .077, .082), (1.47, .104, .059, .065), (1.49, .062, .046, .050), (1.50, .045, .041, .045)],
    shoulder_x=0.168, arm=dict(delt=.047, bicep=.042, elbow=.034, fore=.037, wrist=.026),
    hand=dict(palm=.085, thick=.019, width=.036, finger=.080, fr=.0085),
    leg_x=0.094, leg=dict(top=.094, thigh=.080, above_knee=.056, knee=.047, calf=.052, calf_back=.062, low=.039, ankle=.031),
    neck=(.045, .040), head=(.089, .104, .115), jaw=0.32, shoe=0.9, bust=0.042,
)


def build_body(P):
    k = P["key"]
    zs = P["zs"]
    Z = lambda v: v * zs  # male-unit height -> this body
    B = lambda n: f"{k}_{n}"
    bld = Builder()

    hip_bone_z = Z(0.96)
    spine_z = Z(1.06)
    chest_z = Z(1.22)
    neck_z, head_z = Z(1.475), Z(1.57)
    sh_z, el_z, wr_z = Z(1.435), Z(1.13), Z(0.875)
    hipj_z, knee_z, ankle_z = Z(0.915), Z(0.50), Z(0.085)
    sx = P["shoulder_x"]
    lx = P["leg_x"]
    hd = P["head"]
    head_c = Vector((0, -0.006, Z(1.675)))

    # ---------------- torso
    def bust_mod(x, y, z):
        if P["bust"] and y < 0:
            zz = z / zs
            g = math.exp(-((zz - 1.275) / 0.06) ** 2) * math.exp(-((abs(x) - 0.072) / 0.055) ** 2)
            y -= P["bust"] * g
        return x, y

    def torso_w(p):
        zz = p.z / zs
        wh = 1 - smoothstep(0.98, 1.08, zz)
        wc = smoothstep(1.17, 1.27, zz)
        w = {B("hips"): wh, B("spine"): max(0.0, 1 - wh - wc), B("chest"): wc}
        wn = smoothstep(1.465, 1.50, zz) * 0.8
        if wn > 0:
            w = {kk: v * (1 - wn) for kk, v in w.items()}
            w[B("neck")] = wn
        side = "L" if p.x > 0 else "R"
        ks = smoothstep(0.12, 0.185, abs(p.x)) * smoothstep(1.33, 1.42, zz) * 0.3
        if ks > 0:
            w = {kk: v * (1 - ks) for kk, v in w.items()}
            w[B("upperarm_" + side)] = ks
        kt = (1 - smoothstep(0.80, 0.90, zz)) * smoothstep(0.03, 0.10, abs(p.x)) * 0.5
        if kt > 0:
            w = {kk: v * (1 - kt) for kk, v in w.items()}
            w[B("thigh_" + side)] = w.get(B("thigh_" + side), 0) + kt
        return w

    def torso_mat(c):
        zz = c.z / zs
        if zz < 0.995:
            return "Pelvis"
        if zz < 1.17:
            return "Belly"
        return "Chest"

    rings = [ring_z(0, 0, Z(z), a, f, b, segs=32, mod=bust_mod) for (z, a, f, b) in P["torso"]]
    bld.loft(rings, torso_mat, torso_w)

    # ---------------- neck
    n0, n1 = P["neck"]
    neck_rings = [ring_z(0, 0.004, Z(z), r, r * 0.95, r * 1.02, segs=20, e=1.0)
                  for z, r in ((1.46, n0 * 1.05), (1.50, n0), (1.54, (n0 + n1) / 2), (1.58, n1), (1.62, n1 * 0.96))]

    def neck_w(p):
        zz = p.z / zs
        wh = smoothstep(1.54, 1.60, zz)
        wc = (1 - smoothstep(1.47, 1.51, zz)) * 0.5
        return {B("head"): wh, B("neck"): max(0.0, 1 - wh - wc), B("chest"): wc}

    bld.loft(neck_rings, "Skin", neck_w, cap0=False, cap1=False)

    # ---------------- head
    jaw = P["jaw"]

    def head_deform(v):
        x, y, z = v.x, v.y, v.z
        if z < 0.15:
            d = (0.15 - z) / 1.15
            x *= 1 - jaw * d ** 1.3
            if y < 0:
                y *= 1 - 0.12 * d
            else:
                y *= 1 - 0.30 * d ** 1.2
        if y > 0:
            y *= 1.04
        if z > 0.5:
            x *= 1 - 0.05 * (z - 0.5)
        return Vector((x, y, z))

    hw = {B("head"): 1.0}
    bld.sphere(head_c, hd, "Skin", hw, segs=32, rings=20, deform=head_deform)
    ex, ey, ez = 0.034 * hd[0] / 0.093, head_c.y - hd[1] * 0.80, head_c.z + 0.014
    for s in (1, -1):
        bld.sphere((s * ex, ey, ez), (0.0165, 0.012, 0.0125), "EyeWhite", hw, segs=14, rings=8)
        bld.sphere((s * ex, ey - 0.0085, ez), (0.0093, 0.006, 0.0093), "Iris", hw, segs=12, rings=8)
        # brow
        bld.capsule((s * (ex - 0.017), ey - 0.008, ez + 0.026), (s * (ex + 0.02), ey - 0.002, ez + 0.03 - (0.004 if P["female"] else 0)),
                    0.0042 if not P["female"] else 0.0032, "Brow", hw, segs=6)
        # ear
        bld.sphere((s * hd[0] * 0.97, head_c.y + 0.008, head_c.z - 0.008), (0.011, 0.024, 0.032), "Skin", hw, segs=12, rings=8)
    # nose: bridge + tip
    bld.capsule((0, head_c.y - hd[1] * 0.92, ez + 0.006), (0, head_c.y - hd[1] - 0.018, head_c.z - 0.026), 0.0095, "Skin", hw, segs=10)
    bld.sphere((0, head_c.y - hd[1] - 0.012, head_c.z - 0.03), (0.017, 0.015, 0.013), "Skin", hw, segs=12, rings=8)
    # lips
    lip_w = 0.024 if not P["female"] else 0.022
    lip_t = 0.0075 if not P["female"] else 0.0095
    bld.sphere((0, head_c.y - hd[1] * 0.86, head_c.z - 0.06), (lip_w, 0.012, lip_t), "Lip", hw, segs=16, rings=8)
    bld.sphere((0, head_c.y - hd[1] * 0.85, head_c.z - 0.072), (lip_w * 0.85, 0.011, lip_t * 0.9), "Lip", hw, segs=16, rings=8)

    # ---------------- arms + hands
    A = P["arm"]
    H = P["hand"]
    for side, s in (("L", 1), ("R", -1)):
        sh = Vector((s * sx, 0.0, sh_z))
        el = Vector((s * (sx + 0.035), 0.012, el_z))
        wr = Vector((s * (sx + 0.05), -0.018, wr_z))

        def centre(z):
            if z >= el.z:
                t = (sh.z - z) / (sh.z - el.z)
                return sh.lerp(el, clamp(t, 0, 1))
            t = (el.z - z) / (el.z - wr.z)
            return el.lerp(wr, clamp(t, 0, 1))

        prof = [  # (z, radius x, radius y)
            (sh_z + 0.048, 0.012, 0.012), (sh_z + 0.040, A["delt"] * 0.62, A["delt"] * 0.62),
            (sh_z + 0.026, A["delt"] * 0.9, A["delt"] * 0.92), (sh_z + 0.01, A["delt"], A["delt"]),
            (sh_z - 0.04, A["delt"] * 0.93, A["delt"] * 0.95), (sh_z - 0.10, A["bicep"], A["bicep"] * 1.05),
            (sh_z - 0.17, A["bicep"] * 0.96, A["bicep"] * 1.02), (el_z + 0.05, A["elbow"] * 1.08, A["elbow"] * 1.1),
            (el_z, A["elbow"], A["elbow"] * 1.04), (el_z - 0.05, A["fore"], A["fore"] * 1.06),
            (el_z - 0.11, A["fore"] * 0.94, A["fore"] * 0.98), (wr_z + 0.06, A["wrist"] * 1.12, A["wrist"] * 1.2),
            (wr_z + 0.005, A["wrist"], A["wrist"] * 1.18),
        ]
        rings = []
        for z, rx, ry in prof:
            c = centre(z)
            cx = c.x - s * (0.012 if z > sh_z + 0.03 else 0.0)
            rings.append(ring_z(cx, c.y, z, rx, ry, ry, segs=18, e=1.0))

        def arm_w(p, side=side, el=el):
            wf = smoothstep(el.z + 0.045, el.z - 0.045, p.z)
            wc = smoothstep(sh_z - 0.005, sh_z + 0.055, p.z) * 0.35
            return {B("forearm_" + side): wf, B("upperarm_" + side): max(0.0, 1 - wf - wc), B("chest"): wc}

        def arm_mat(c):
            if c.z > sh_z - 0.115:
                return "Shoulder"
            if c.z > el_z - 0.01:
                return "UpperArm"
            return "Forearm"

        bld.loft(rings, arm_mat, arm_w)

        # palm: rounded block, palm faces the body (-x for the left hand)
        hw_h = {B("hand_" + side): 1.0}
        top = wr_z + 0.01
        palm_rings = []
        for z, sc in ((top, 0.85), (top - 0.02, 0.98), (top - H["palm"] * 0.55, 1.0), (top - H["palm"] * 0.95, 0.95), (top - H["palm"] - 0.008, 0.8)):
            palm_rings.append(ring_z(wr.x + s * 0.004, wr.y - 0.004, z, H["thick"] * sc, H["width"] * sc, H["width"] * sc * 0.95, segs=16, e=0.7))
        bld.loft(palm_rings, "Skin", lambda p, hw_h=hw_h: hw_h)
        kn_z = top - H["palm"]
        fw = {B("fingers_" + side): 1.0}
        for i in range(4):
            fy = wr.y - 0.004 + (i - 1.5) * H["width"] * 0.48
            length = H["finger"] * (0.88, 1.0, 0.96, 0.8)[i]
            bld.capsule((wr.x + s * 0.002, fy, kn_z + 0.004), (wr.x + s * 0.006, fy, kn_z - length + H["fr"]), H["fr"], "Skin", fw, segs=8)
        # thumb on the front edge, angled down and in front
        tb = Vector((wr.x - s * 0.004, wr.y - H["width"] * 0.9, top - 0.03))
        bld.capsule(tb, tb + Vector((-s * 0.012, -0.022, -0.055)), H["fr"] * 1.15, "Skin", hw_h, segs=8)

    # ---------------- legs + shoes
    L = P["leg"]
    for side, s in (("L", 1), ("R", -1)):
        prof = [  # (z, rx, ry_front, ry_back, x offset)
            (hipj_z + 0.06, L["top"] * 0.85, L["top"] * 0.85, L["top"] * 0.9, 0.0),
            (hipj_z + 0.02, L["top"], L["top"], L["top"] * 1.05, 0.0),
            (hipj_z - 0.06, L["top"] * 0.97, L["top"] * 0.98, L["top"] * 1.0, 0.0),
            (Z(0.74), L["thigh"], L["thigh"] * 1.02, L["thigh"] * 0.98, -0.004),
            (Z(0.63), L["above_knee"] * 1.12, L["above_knee"] * 1.1, L["above_knee"] * 1.05, -0.008),
            (knee_z + 0.05, L["above_knee"], L["above_knee"], L["above_knee"] * 0.95, -0.01),
            (knee_z, L["knee"], L["knee"] * 1.06, L["knee"], -0.012),
            (knee_z - 0.06, L["calf"] * 0.92, L["calf"] * 0.85, L["calf_back"] * 0.95, -0.012),
            (Z(0.36), L["calf"], L["calf"] * 0.8, L["calf_back"], -0.012),
            (Z(0.26), L["low"] * 1.12, L["low"] * 0.95, L["low"] * 1.15, -0.01),
            (Z(0.17), L["low"], L["low"] * 0.92, L["low"] * 0.95, -0.008),
            (ankle_z + 0.03, L["ankle"], L["ankle"], L["ankle"] * 1.05, -0.006),
            (ankle_z - 0.02, L["ankle"] * 0.95, L["ankle"], L["ankle"], -0.006),
        ]
        rings = [ring_z(s * (lx + dx), 0.0, z, rx, rf, rb, segs=20, e=1.0) for z, rx, rf, rb, dx in prof]

        def leg_w(p, side=side):
            ws = smoothstep(knee_z + 0.045, knee_z - 0.045, p.z)
            wh = smoothstep(hipj_z - 0.02, hipj_z + 0.06, p.z) * 0.5
            return {B("shin_" + side): ws, B("thigh_" + side): max(0.0, 1 - ws - wh), B("hips"): wh}

        def leg_mat(c):
            if c.z > Z(0.70):
                return "ThighTop"
            if c.z > knee_z - 0.02:
                return "ThighLow"
            if c.z > ankle_z + 0.11:
                return "Shin"
            return "Ankle"

        bld.loft(rings, leg_mat, leg_w)

        # shoe: lofted along the foot (front = -y), flat sole
        sc = P["shoe"]
        fwt = {B("foot_" + side): 1.0}
        x = s * (lx - 0.004)
        sole_z = 0.016
        prof = [  # (y, half width, top height, bottom)
            (0.075 * sc, 0.020, 0.040, 0.0), (0.066 * sc, 0.036, 0.075, 0.0), (0.045 * sc, 0.043, 0.098, 0.0),
            (0.0, 0.046, 0.102, 0.0), (-0.05 * sc, 0.049, 0.082, 0.0), (-0.11 * sc, 0.052, 0.060, 0.0),
            (-0.16 * sc, 0.048, 0.048, 0.0), (-0.195 * sc, 0.036, 0.036, 0.0), (-0.212 * sc, 0.018, 0.024, 0.0),
        ]
        rings = [ring_y(x, y, sole_z, a, t - sole_z, 0.001, segs=20, e=0.75) for y, a, t, _ in prof]
        bld.loft(rings, "Shoe", lambda p, fwt=fwt: fwt)
        srings = [ring_y(x, y, sole_z * 0.5, a + 0.004, sole_z * 0.5 + 0.002, sole_z * 0.5, segs=20, e=0.5)
                  for y, a, t, _ in [(0.08 * sc, 0.022, 0, 0)] + prof[1:-1] + [(-0.218 * sc, 0.02, 0, 0)]]
        bld.loft(srings, "Sole", lambda p, fwt=fwt: fwt)

    # ---------------- mesh object
    me = bpy.data.meshes.new("Body_" + k)
    me.from_pydata([tuple(v) for v in bld.verts], [], bld.faces)
    for name in MAT_NAMES:
        me.materials.append(MATS[name])
    for poly, mname in zip(me.polygons, bld.fmat):
        poly.material_index = MAT_NAMES.index(mname)
        poly.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    body = bpy.data.objects.new("Body_" + k, me)
    scene.collection.objects.link(body)
    groups = {}
    for vi, w in enumerate(bld.weights):
        for bone_name, val in w.items():
            if bone_name not in groups:
                groups[bone_name] = body.vertex_groups.new(name=bone_name)
            groups[bone_name].add([vi], val, "REPLACE")

    # ---------------- armature
    arm = bpy.data.armatures.new("Rig_" + k)
    rig = bpy.data.objects.new("Rig_" + k, arm)
    scene.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    fwd = Vector((0, -1, 0))

    def bone(name, head, tail, parent=None):
        eb = arm.edit_bones.new(B(name))
        eb.head, eb.tail = Vector(head), Vector(tail)
        eb.align_roll(fwd)
        if parent:
            eb.parent = arm.edit_bones[B(parent)]
            eb.use_connect = False

    bone("root", (0, 0, 0), (0, 0, 0.25))
    bone("hips", (0, 0, hip_bone_z), (0, 0, spine_z), "root")
    bone("spine", (0, 0, spine_z), (0, 0, chest_z), "hips")
    bone("chest", (0, 0, chest_z), (0, 0, neck_z), "spine")
    bone("neck", (0, 0, neck_z), (0, 0, head_z), "chest")
    bone("head", (0, 0, head_z), (0, 0, head_z + 0.24 * zs), "neck")
    for side, s in (("L", 1), ("R", -1)):
        sh = (s * sx, 0.0, sh_z)
        el = (s * (sx + 0.035), 0.012, el_z)
        wr = (s * (sx + 0.05), -0.018, wr_z)
        kn = (s * (sx + 0.052), -0.022, wr_z + 0.01 - H["palm"])
        tip = (s * (sx + 0.056), -0.022, wr_z + 0.01 - H["palm"] - H["finger"])
        bone("upperarm_" + side, sh, el, "chest")
        bone("forearm_" + side, el, wr, "upperarm_" + side)
        bone("hand_" + side, wr, kn, "forearm_" + side)
        bone("fingers_" + side, kn, tip, "hand_" + side)
        hp = (s * lx, 0, hipj_z)
        kp = (s * (lx - 0.012), 0, knee_z)
        ap = (s * (lx - 0.006), 0, ankle_z)
        bone("thigh_" + side, hp, kp, "hips")
        bone("shin_" + side, kp, ap, "thigh_" + side)
        bone("foot_" + side, ap, (s * (lx - 0.004), -0.15 * P["shoe"], 0.03), "shin_" + side)
    bpy.ops.object.mode_set(mode="OBJECT")

    body.parent = rig
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = rig

    # landmarks for runtime hair / garments / accessories, in three.js axes
    # (x = left, y = up, z = front); see src/player/appearance.js
    T = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]
    rig["params"] = json.dumps({
        "height": P["height"], "female": P["female"],
        "headCentre": T(head_c), "headRadii": [hd[0], hd[2], hd[1]],
        "neck": [n0, Z(1.46), Z(1.62)], "shoulderX": sx, "shoulderY": sh_z,
        "elbowY": el_z, "wristY": wr_z, "hipY": hipj_z, "kneeY": knee_z, "ankleY": ankle_z,
        "legX": lx, "waistY": Z(1.06), "pelvisY": Z(0.90), "chestY": Z(1.30),
        "torso": [[Z(z), a, f, b] for (z, a, f, b) in P["torso"]],
        "thighTop": L["top"], "thigh": L["thigh"], "knee": L["knee"], "wrist": A["wrist"], "bust": P["bust"],
        "eyeY": ez, "eyeZ": -ey,
    })
    return rig, body


rig_m, body_m = build_body(MALE)
rig_f, body_f = build_body(FEMALE)
print("verts M", len(body_m.data.vertices), "F", len(body_f.data.vertices))

if PREVIEW:
    rig_m.location.x = 0.45
    rig_f.location.x = -0.45
    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (1.6, -3.6, 1.25)
    cam.rotation_euler = (math.radians(86), 0, math.radians(24))
    cam_data.lens = 50
    scene.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(30))
    scene.collection.objects.link(sun)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.render.resolution_x, scene.render.resolution_y = 900, 1000
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    rig_m.location.x = 0
    rig_f.location.x = 0

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=False,
    export_extras=True,
    export_materials="EXPORT",
)
print("Exported", OUT)
