"""Prepare the credited Car Concept asset in Blender for Blacklist Run.

Download the CC-BY-4.0 source, then run:
  blender -b --python assets/blender/build-coupe.py -- path/to/CarConcept.glb

Source, author, license and modifications: public/models/CREDITS.md.
"""

from pathlib import Path
import math
import sys
import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "models" / "blacklist-coupe.glb"
BLEND = ROOT / "assets" / "blender" / "blacklist-coupe.blend"
LABELS = {"WheelFrontL": "FL", "WheelFrontR": "FR", "WheelRearL": "RL", "WheelRearR": "RR"}


def wheel_parent(obj):
    while obj is not None:
        if obj.name in LABELS:
            return obj
        obj = obj.parent
    return None


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not args:
        raise RuntimeError("Pass the downloaded CarConcept.glb source after --")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path(args[0]).resolve()))
    bpy.context.view_layer.update()

    # Bake the native Blender scene into the game's Y-up, front=-Z system.
    axis = Matrix.Rotation(-math.pi / 2, 4, "X")
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    hood = bpy.data.objects.get("BodyHood")
    hood_center = sum((hood.matrix_world @ Vector(v) for v in hood.bound_box), Vector()) / 8
    if (axis @ hood_center).z > 0:
        axis = Matrix.Rotation(math.pi, 4, "Y") @ axis

    points = [axis @ obj.matrix_world @ Vector(v) for obj in meshes for v in obj.bound_box]
    low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    scale = 4.6 / (high.z - low.z)
    offset = Vector((-(high.x + low.x) / 2, -low.y, -(high.z + low.z) / 2))
    normalize = Matrix.Translation(offset * scale + Vector((0, .035, 0))) @ Matrix.Scale(scale, 4) @ axis
    wheel_centers = {name: normalize @ bpy.data.objects[name].matrix_world.translation for name in LABELS}
    wheel_corrections = {}
    for name, label in LABELS.items():
        axle = (normalize @ bpy.data.objects[name].matrix_world).to_3x3().col[0].normalized()
        if axle.x < 0:
            axle = -axle
        wheel_corrections[label] = math.atan2(axle.z, axle.x)
    wheel_groups = {}

    # Capture transforms before detaching the imported hierarchy.
    transforms = {obj: obj.matrix_world.copy() for obj in meshes}
    for obj in meshes:
        wheel = wheel_parent(obj)
        wheel_groups[obj] = LABELS[wheel.name] if wheel is not None else None
    for obj in meshes:
        obj.data.transform(normalize @ transforms[obj])
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)

    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            bpy.data.objects.remove(obj, do_unlink=True)

    root = bpy.data.objects.new("Blacklist_Coupe", None)
    bpy.context.collection.objects.link(root)
    wheels = {}
    for name, label in LABELS.items():
        pivot = bpy.data.objects.new("wheel_" + label, None)
        bpy.context.collection.objects.link(pivot)
        pivot.parent = root
        pivot.location = wheel_centers[name]
        spin = bpy.data.objects.new("wheelSpin_" + label, None)
        bpy.context.collection.objects.link(spin)
        spin.parent = pivot
        wheels[label] = (pivot, spin)

    for obj in meshes:
        label = wheel_groups[obj]
        if label:
            pivot, spin = wheels[label]
            # Front wheels in the showcase source are deliberately steered.
            # Straighten their local axle before the simulation takes over.
            world = obj.matrix_world.copy()
            center = pivot.location
            # The vertex data is already in game world coordinates. Convert it
            # to pivot local space before parenting; otherwise each wheel gets
            # the pivot translation twice and flies away on narrow screens.
            correction = Matrix.Rotation(wheel_corrections[label], 4, "Y")
            obj.data.transform(correction @ Matrix.Translation(-center))
            obj.parent = pivot if "BrakePad" in obj.name else spin
            obj.matrix_world = world
        else:
            obj.parent = root

    # Material names form the runtime paint/brake interface.
    for mat in bpy.data.materials:
        if mat.name.startswith("Paint 1"):
            mat.name = "CarPaint"
        elif mat.name.startswith("Paint 2"):
            mat.name = "CarAccent"
        elif mat.name == "Brakelight":
            mat.name = "BrakeLamp"

    # Merge static meshes by parent and material without merging animated wheels.
    groups = {}
    for obj in meshes:
        key = (obj.parent, tuple(mat.name for mat in obj.data.materials))
        groups.setdefault(key, []).append(obj)
    for (parent, names), objects in groups.items():
        if len(objects) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        objects[0].name = f"{parent.name}_{'_'.join(names)}"

    # Pack the maps in the editable .blend; the runtime GLB embeds them as well.
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT),
        export_format="GLB",
        export_yup=False,
        export_apply=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )
    print(f"Game bounds: {(high - low) * scale}")
    print(f"Runtime model: {OUT}, {OUT.stat().st_size / 1024 / 1024:.2f} MiB")
    print(f"Editable Blender scene: {BLEND}")


if __name__ == "__main__":
    main()
