"""Turn AI-generated + Mixamo files into one game-ready mage. See art/CHARACTERS.md.

NOT YET RUN IN BLENDER: only syntax-checked. Written for Blender 4.2 LTS to 5.x.

  blender --background --python art/build_mage.py -- <mage> --prep   model.glb -> upload.fbx (for Mixamo)
  blender --background --python art/build_mage.py -- <mage>          Mixamo FBX files -> public/models/<mage>.glb
"""
import json
import re
import struct
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
POSES = ('idle', 'cast', 'strike', 'ward', 'hit', 'defeat')
HEIGHT = 1.9
MAX_TRIS = 25000
MAX_TEXTURE = 2048
BONE_PATH = re.compile(r'^pose\.bones\["(.+?)"\](.*)$')


def fail(message):
    print(f'\nERROR: {message}\n')
    sys.exit(1)


def short(bone_name):
    return re.sub(r'^mixamorig\d*:', '', bone_name)


def import_new(operator, path):
    before = set(bpy.data.objects)
    operator(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


def remove(objects):
    for obj in objects:
        bpy.data.objects.remove(obj, do_unlink=True)


def activate(obj, others=()):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (obj, *others):
        o.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bake_transform(meshes, matrix_of):
    """Move world transforms into the mesh data, so every mesh ends up unparented at identity."""
    worlds = [matrix_of @ m.matrix_world for m in meshes]
    for mesh, world in zip(meshes, worlds):
        mesh.data = mesh.data.copy()
        mesh.parent = None
        mesh.data.transform(world, shape_keys=True)
        mesh.matrix_world = Matrix.Identity(4)


def bounds(meshes):
    points = [m.matrix_world @ v.co for m in meshes for v in m.data.vertices]
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    return low, high


def join(meshes):
    if len(meshes) > 1:
        # Joining matches UV maps by name, so give the first one a common name.
        for mesh in meshes:
            if mesh.data.uv_layers:
                mesh.data.uv_layers[0].name = 'UVMap'
        activate(meshes[0], meshes[1:])
        bpy.ops.object.join()
    return meshes[0]


def base_image(material):
    """The image feeding Base Color, else None."""
    if not material or not material.node_tree:
        return None
    shader = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    stack = [link.from_node for link in shader.inputs['Base Color'].links] if shader else []
    while stack:
        node = stack.pop()
        if node.type == 'TEX_IMAGE' and node.image:
            return node.image
        stack += [link.from_node for socket in node.inputs for link in socket.links]
    return None


def base_color(material):
    if material and material.node_tree:
        for node in material.node_tree.nodes:
            if node.type == 'BSDF_PRINCIPLED':
                return tuple(round(c, 3) for c in node.inputs['Base Color'].default_value)
    return tuple(round(c, 3) for c in material.diffuse_color) if material else (0.8, 0.8, 0.8, 1.0)


def flat_material(name, image, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 1.0
    shader.inputs['Metallic'].default_value = 0.0
    shader.inputs['Base Color'].default_value = color
    if image:
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = image
        material.node_tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
    return material


def simplify_materials(mesh, fallback_texture):
    """One plain material per distinct texture or colour; the game shades them itself."""
    fallback = bpy.data.images.load(str(fallback_texture)) if fallback_texture.exists() else None
    made, materials, slot_map = {}, [], []
    for old in list(mesh.data.materials) or [None]:
        image = base_image(old) or fallback
        if image and not image.has_data:
            image.update()
        if image and image.size[0] == 0:
            image = fallback
        color = (1.0, 1.0, 1.0, 1.0) if image else base_color(old)
        key = image.name if image else color
        if key not in made:
            made[key] = len(materials)
            materials.append(flat_material(f'mage_{len(materials)}', image, color))
        slot_map.append(made[key])
        if image and max(image.size) > MAX_TEXTURE:
            scale = MAX_TEXTURE / max(image.size)
            image.scale(max(1, int(image.size[0] * scale)), max(1, int(image.size[1] * scale)))
            image.pack()
    indices = [slot_map[min(p.material_index, len(slot_map) - 1)] for p in mesh.data.polygons]
    mesh.data.materials.clear()
    for material in materials:
        mesh.data.materials.append(material)
    mesh.data.polygons.foreach_set('material_index', indices)
    if not any(base_image(m) for m in materials):
        print(f'WARNING: no texture found, the mage will be untextured. Put it at {fallback_texture}')


def triangles(mesh):
    return sum(len(p.vertices) - 2 for p in mesh.data.polygons)


def decimate(mesh):
    count = triangles(mesh)
    if count <= MAX_TRIS:
        return
    if mesh.data.shape_keys:
        mesh.shape_key_clear()
    activate(mesh)
    modifier = mesh.modifiers.new('decimate', 'DECIMATE')
    modifier.ratio = MAX_TRIS / count
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def channel_sets(action):
    """Things that own .fcurves: channelbags on layered actions (4.4+), else the action itself."""
    if getattr(action, 'layers', None) and len(action.layers):
        return [bag for layer in action.layers for strip in layer.strips for bag in strip.channelbags]
    return [action]


def retarget(action, armature, scale):
    """Point curves at this armature's bone names and convert bone offsets to the new units."""
    names = {short(b.name): b.name for b in armature.data.bones}
    matched = 0
    for channels in channel_sets(action):
        for curve in list(channels.fcurves):
            found = BONE_PATH.match(curve.data_path)
            if not found or short(found[1]) not in names:
                # Object-level curves would undo the applied scale and rotation.
                channels.fcurves.remove(curve)
                continue
            matched += 1
            curve.data_path = f'pose.bones["{names[short(found[1])]}"]{found[2]}'
            if found[2] == '.location':
                for key in curve.keyframe_points:
                    key.co.y *= scale
                    key.handle_left.y *= scale
                    key.handle_right.y *= scale
                curve.update()
    if not matched:
        fail(f'"{action.name}" shares no bone names with character.fbx. Download it from Mixamo '
             'while the same uploaded character is selected.')


def strip_root_motion(action, hips):
    """Keep the hips' up and down movement, remove sideways and forward travel."""
    path = f'pose.bones["{hips.name}"].location'
    rest = hips.matrix_local.to_3x3()
    for channels in channel_sets(action):
        curves = {c.array_index: c for c in channels.fcurves if c.data_path == path}
        if not curves:
            continue
        frames = sorted({k.co.x for c in curves.values() for k in c.keyframe_points})
        values = []
        for frame in frames:
            offset = rest @ Vector(curves[i].evaluate(frame) if i in curves else 0.0 for i in range(3))
            values.append(rest.inverted() @ Vector((0.0, 0.0, offset.z)))
        for i in range(3):
            curve = curves.get(i) or channels.fcurves.new(path, index=i)
            for frame, value in zip(frames, values):
                curve.keyframe_points.insert(frame, value[i], options={'REPLACE'})
            curve.update()


def import_animation(path):
    """Return (action, slot) from a Mixamo FBX and delete the objects that came with it."""
    before = set(bpy.data.actions)
    objects = import_new(bpy.ops.import_scene.fbx, path)
    new = [a for a in bpy.data.actions if a not in before]
    if not new:
        fail(f'{path} contains no animation. Download it from Mixamo again with an animation selected.')
    action, slot = None, None
    for obj in objects:
        data = obj.animation_data
        if obj.type == 'ARMATURE' and data and data.action:
            action, slot = data.action, getattr(data, 'action_slot', None)
    if not action:
        action = max(new, key=lambda a: sum(len(c.fcurves) for c in channel_sets(a)))
        slot = action.slots[0] if getattr(action, 'slots', None) else None
    remove(objects)
    for extra in new:
        if extra != action:
            bpy.data.actions.remove(extra)
    return action, slot


def add_hand_socket(armature):
    bones = {short(b.name): b for b in armature.data.bones}
    hand = bones.get('RightHand')
    if not hand:
        fail('No RightHand bone. Is character.fbx rigged by Mixamo?')
    finger = bones.get('RightHandMiddle1')
    palm = hand.head_local.lerp(finger.head_local, 0.6) if finger else hand.head_local.copy()
    socket = bpy.data.objects.new('hand_socket', None)
    bpy.context.scene.collection.objects.link(socket)
    armature.data.pose_position = 'REST'
    socket.parent = armature
    socket.parent_type = 'BONE'
    socket.parent_bone = hand.name
    bpy.context.view_layer.update()
    world = hand.matrix_local.copy()
    world.translation = palm
    socket.matrix_world = world
    bpy.context.view_layer.update()
    armature.data.pose_position = 'POSE'


def check_glb(path):
    data = path.read_bytes()
    length = struct.unpack_from('<I', data, 12)[0]
    gltf = json.loads(data[20:20 + length])
    names = sorted(a['name'] for a in gltf.get('animations', []))
    if names != sorted(POSES):
        fail(f'{path} has animations {names}, expected {sorted(POSES)}.')
    if not any(n.get('name') == 'hand_socket' for n in gltf.get('nodes', [])):
        fail(f'{path} has no hand_socket.')


def prep(source):
    """AI model GLB -> a light, upright FBX that Mixamo accepts."""
    model = source / 'model.glb'
    if not model.exists():
        fail(f'Missing {model}. Save the model you downloaded under that name.')
    objects = import_new(bpy.ops.import_scene.gltf, model)
    meshes = [o for o in objects if o.type == 'MESH']
    if not meshes:
        fail(f'{model} has no mesh in it.')
    bake_transform(meshes, Matrix.Identity(4))
    remove([o for o in objects if o not in meshes])
    mesh = join(meshes)
    # glTF splits vertices along texture seams; Mixamo's rigger wants them welded.
    welded = bmesh.new()
    welded.from_mesh(mesh.data)
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-5)
    welded.to_mesh(mesh.data)
    welded.free()
    decimate(mesh)
    low, high = bounds([mesh])
    feet = Vector(((low.x + high.x) / 2, (low.y + high.y) / 2, low.z))
    mesh.data.transform(Matrix.Scale(HEIGHT / (high.z - low.z), 4) @ Matrix.Translation(-feet))
    image = next(filter(None, map(base_image, mesh.data.materials)), None)
    if image:
        image.file_format = 'PNG'
        image.save(filepath=str(source / 'texture.png'))
    activate(mesh)
    out = source / 'upload.fbx'
    bpy.ops.export_scene.fbx(filepath=str(out), use_selection=True, path_mode='COPY', embed_textures=True)
    print(f'\nDONE: upload {out} to Mixamo ({triangles(mesh)} triangles).')


def build(source, mage):
    files = {name: source / f'{name}.fbx' for name in ('character', *POSES)}
    missing = [str(p) for p in files.values() if not p.exists()]
    if missing:
        fail('Missing files:\n  ' + '\n  '.join(missing))

    objects = import_new(bpy.ops.import_scene.fbx, files['character'])
    armatures = [o for o in objects if o.type == 'ARMATURE']
    meshes = [o for o in objects if o.type == 'MESH']
    if len(armatures) != 1 or not meshes:
        fail('character.fbx needs one skeleton and a mesh: download it from Mixamo "With Skin".')
    armature = armatures[0]
    armature.animation_data_clear()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    armature.data.pose_position = 'REST'
    bpy.context.view_layer.update()

    low, high = bounds(meshes)
    factor = HEIGHT / (high.z - low.z)
    feet = Vector(((low.x + high.x) / 2, (low.y + high.y) / 2, low.z))
    fit = Matrix.Scale(factor, 4) @ Matrix.Translation(-feet)
    bone_scale = factor * armature.matrix_world.to_scale().x
    armature_world = armature.matrix_world.copy()
    bake_transform(meshes, fit)
    armature.data.transform(fit @ armature_world)
    armature.matrix_world = Matrix.Identity(4)
    remove([o for o in objects if o is not armature and o not in meshes])

    mesh = join(meshes)
    mesh.name = mage
    mesh.parent = armature
    skin = next((m for m in mesh.modifiers if m.type == 'ARMATURE'), None) or mesh.modifiers.new('skin', 'ARMATURE')
    skin.object = armature
    simplify_materials(mesh, source / 'texture.png')
    decimate(mesh)

    hips = next((b for b in armature.data.bones if short(b.name) == 'Hips'), None)
    if not hips:
        fail('No Hips bone. Is character.fbx rigged by Mixamo?')
    add_hand_socket(armature)

    armature.animation_data_create()
    for name in POSES:
        action, slot = import_animation(files[name])
        action.name = name
        retarget(action, armature, bone_scale)
        strip_root_motion(action, hips)
        track = armature.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(action.frame_range[0]), action)
        if slot and hasattr(strip, 'action_slot'):
            strip.action_slot = slot
    armature.data.pose_position = 'POSE'

    out = ROOT / 'public' / 'models' / f'{mage}.glb'
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format='GLB',
        export_animation_mode='NLA_TRACKS',
        export_anim_slide_to_zero=True,
        export_image_format='WEBP',
    )
    check_glb(out)
    print(f'\nDONE: {out} ({triangles(mesh)} triangles, {len(mesh.data.materials)} material(s), '
          f'{out.stat().st_size / 1e6:.1f} MB)')


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not args or args[1:] not in ([], ['--prep']):
        fail('Usage: blender --background --python art/build_mage.py -- <mage> [--prep]')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Mixamo files are downloaded at 30 fps; the importer converts times using the scene rate.
    bpy.context.scene.render.fps = 30
    source = ROOT / 'art' / 'source' / args[0]
    if args[1:]:
        prep(source)
    else:
        build(source, args[0])


main()
