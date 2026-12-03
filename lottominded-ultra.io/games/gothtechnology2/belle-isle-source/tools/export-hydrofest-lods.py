"""Staged Hydrofest GLB export. Run only in Blender, on a reviewed master.

blender --background --factory-startup --python tools/export-hydrofest-lods.py -- \
  --source /path/to/reviewed-hydroplane.blend --out /path/to/staging --require-textures

A source archive is not a model: unpack it and select the intended mesh/master first.
This script does not design the reference hull, invent UVs, bake textures or replace live assets.
"""
import argparse
import hashlib
import itertools
import json
import math
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

ANCHORS = ("Driver_Eye", "Driver_Hip", "Helm_Wheel", "Cockpit_Display",
           "Jet_Port", "Jet_Starboard", "Nav_Port", "Nav_Starboard")
BUDGETS = {"LOD0": 30000, "LOD1": 14000, "LOD2": 4500, "collision": 128}
MESH_SUFFIXES = {".blend", ".glb", ".gltf", ".fbx", ".obj"}


def args():
    p = argparse.ArgumentParser()
    p.add_argument("--source", required=True, type=Path)
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--require-textures", action="store_true")
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def active_objects():
    return list(bpy.context.scene.objects)


def load_master(path):
    if path.suffix.lower() == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if path.suffix.lower() in {".glb", ".gltf"}:
            bpy.ops.import_scene.gltf(filepath=str(path))
        elif path.suffix.lower() == ".fbx":
            bpy.ops.import_scene.fbx(filepath=str(path))
        elif path.suffix.lower() == ".obj":
            bpy.ops.wm.obj_import(filepath=str(path))
        else:
            raise RuntimeError("Unsupported source. Unpack archives outside Blender.")
    for obj in list(active_objects()):
        if obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)
    if not any(o.type == "MESH" for o in active_objects()):
        raise RuntimeError("Master contains no mesh.")
    bpy.context.view_layer.update()


def mesh_objects():
    return [o for o in active_objects() if o.type == "MESH"]


def evaluated_points(objects):
    deps = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        try:
            points.extend(evaluated.matrix_world @ v.co for v in mesh.vertices)
        finally:
            evaluated.to_mesh_clear()
    return points


def mesh_triangles(obj):
    deps = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(deps)
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        return len(mesh.loop_triangles)
    finally:
        evaluated.to_mesh_clear()


def count_triangles():
    return sum(mesh_triangles(o) for o in mesh_objects())


def bounds(points):
    if not points:
        raise RuntimeError("No evaluated vertices.")
    lo = [min(v[i] for v in points) for i in range(3)]
    hi = [max(v[i] for v in points) for i in range(3)]
    return {"min": lo, "max": hi, "size": [hi[i] - lo[i] for i in range(3)]}


def check_master():
    all_objects = active_objects()
    for name in ANCHORS:
        matches = [o for o in all_objects if o.name == name]
        if len(matches) != 1:
            raise RuntimeError(f"Missing or duplicate anchor {name}; author it in the master.")
        if name == "Cockpit_Display" and matches[0].type != "MESH":
            raise RuntimeError("Cockpit_Display must be a mesh.")
    for obj in mesh_objects():
        if obj.hide_render or obj.hide_get():
            raise RuntimeError(f"Hidden mesh {obj.name}; remove reference/high-poly meshes from export scene.")
        if obj.matrix_world.to_3x3().determinant() <= 0:
            raise RuntimeError(f"Negative or degenerate scale: {obj.name}; correct transforms in master.")
    b = bounds(evaluated_points(mesh_objects()))
    # Blender X beam, -Y bow, Z up; actual height includes wing/propeller.
    width, length, height = b["size"]
    if not (3.7 <= width <= 4.5 and 8.7 <= length <= 9.7 and 1.7 <= height <= 3.4):
        raise RuntimeError(f"Master scale/orientation outside reviewed envelope: {b}")
    eye = bpy.data.objects["Driver_Eye"].matrix_world.translation
    hip = bpy.data.objects["Driver_Hip"].matrix_world.translation
    jets = [bpy.data.objects[k].matrix_world.translation for k in ("Jet_Port", "Jet_Starboard")]
    if eye.z <= hip.z or any(j.y <= hip.y for j in jets):
        raise RuntimeError("Expected Blender Z up, -Y bow, rear jet anchors behind driver.")
    return b


def linked_materials():
    return {slot.material for o in mesh_objects() for slot in o.material_slots if slot.material}


def check_textures(required):
    images = set()
    for mat in linked_materials():
        if not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                images.add(node.image)
    for im in images:
        w, h = im.size
        if not (0 < w <= 2048 and 0 < h <= 2048):
            raise RuntimeError(f"{im.name}: texture not loaded or exceeds 2K; resize/bake a staging copy.")
        if im.source not in {"FILE", "GENERATED"}:
            raise RuntimeError(f"{im.name}: unsupported image source {im.source}")
    if required and not images:
        raise RuntimeError("No material texture maps; author/bake UV/PBR maps before final export.")
    if required and any(not o.data.uv_layers for o in mesh_objects()
                        if any(s.material and s.material.use_nodes and any(
                            n.type == "TEX_IMAGE" and n.image for n in s.material.node_tree.nodes)
                               for s in o.material_slots)):
        raise RuntimeError("Textured mesh missing UV layer.")
    return sorted([{"name": im.name, "width": im.size[0], "height": im.size[1]} for im in images],
                  key=lambda im: im["name"])


def protected(obj):
    # Master author may protect aerodynamic curves, glass, decals and small details.
    lower = obj.name.lower()
    return bool(obj.get("hydro_preserve", False) or obj.name in ANCHORS or
                any(k in lower for k in ("canopy", "decal", "canard", "wing", "sponson")))


def remove_lod_objects(tier):
    if tier == 0:
        return
    # Only author-marked meshes may disappear; never infer interior from material names.
    for obj in list(mesh_objects()):
        first = obj.get("hydro_remove_from_lod", 99)
        if isinstance(first, (int, float)) and tier >= first:
            if obj.name in ANCHORS and tier == 0:
                raise RuntimeError("Cannot remove hero anchor.")
            bpy.data.objects.remove(obj, do_unlink=True)


def make_lod(tier):
    remove_lod_objects(tier)
    cap = BUDGETS[f"LOD{tier}"]
    count = count_triangles()
    if tier == 0:
        if count > cap:
            raise RuntimeError("LOD0 over 30k: manually optimize the reviewed master; no blind hero decimation.")
        return
    if count <= cap:
        return
    flexible = [o for o in mesh_objects() if not protected(o) and mesh_triangles(o) >= 20]
    fixed = count - sum(mesh_triangles(o) for o in flexible)
    if fixed >= cap or not flexible:
        raise RuntimeError("Protected geometry exceeds LOD budget; author lower-detail component variants.")
    ratio = max(.05, min(1, (cap - fixed) / (count - fixed) * .94))
    for obj in flexible:
        # Keep original master untouched; these modifiers exist only on a freshly loaded copy.
        mod = obj.modifiers.new(name=f"Hydrofest_LOD{tier}_collapse", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
    bpy.context.view_layer.update()
    if count_triangles() > cap:
        raise RuntimeError("Automatic lower-detail export exceeds budget; manual cleanup required.")


def export_glb(path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in active_objects():
        if obj.type in {"MESH", "EMPTY"}:
            obj.select_set(True)
    result = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
        use_selection=True, export_apply=True, export_yup=True,
        export_normals=True, export_tangents=True, export_animations=False)
    if "FINISHED" not in result or not path.is_file() or path.stat().st_size < 20:
        raise RuntimeError(f"GLB export failed: {path.name}")


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_collision(points):
    # Intersect support half-spaces in 26 directions. The convex approximation
    # encloses the actual source vertices instead of shrinking into the hull.
    normals = [Vector(d).normalized() for d in itertools.product((-1, 0, 1), repeat=3)
               if any(d)]
    support = [max(v.dot(n) for v in points) + .002 for n in normals]
    verts = []
    for i, j, k in itertools.combinations(range(len(normals)), 3):
        m = Matrix((normals[i], normals[j], normals[k]))
        if abs(m.determinant()) < 1e-7:
            continue
        v = m.inverted() @ Vector((support[i], support[j], support[k]))
        if all(v.dot(n) <= d + 1e-5 for n, d in zip(normals, support)):
            if not any((v - old).length < 1e-4 for old in verts):
                verts.append(v)
    if len(verts) < 4:
        raise RuntimeError("Collision polytope construction failed.")
    bm = bmesh.new()
    try:
        for v in verts:
            bm.verts.new(v)
        bmesh.ops.convex_hull(bm, input=list(bm.verts), use_existing_faces=False)
        unused = [v for v in bm.verts if not v.link_faces]
        if unused:
            bmesh.ops.delete(bm, geom=unused, context="VERTS")
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        if len(bm.faces) > BUDGETS["collision"] or not all(e.is_manifold for e in bm.edges):
            raise RuntimeError("Collision hull exceeds budget or is non-manifold.")
        # Ensure outward normals, then verify all source vertices remain contained.
        if bm.calc_volume(signed=True) < 0:
            bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
        if bm.calc_volume(signed=True) <= 0:
            raise RuntimeError("Degenerate collision volume.")
        if any((p - f.verts[0].co).dot(f.normal) > .008 for f in bm.faces for p in points):
            raise RuntimeError("Collision proxy does not conservatively enclose source.")
        mesh = bpy.data.meshes.new("Hydrofest_Convex_Collision")
        bm.to_mesh(mesh)
    finally:
        bm.free()
    # Remove source objects only in this isolated Blender process.
    for obj in list(active_objects()):
        bpy.data.objects.remove(obj, do_unlink=True)
    collision = bpy.data.objects.new("Hydrofest_Convex_Collision", mesh)
    bpy.context.collection.objects.link(collision)
    bpy.context.view_layer.update()
    return collision


def main():
    opt = args()
    source = opt.source.resolve(strict=True)
    out = opt.out.resolve()
    if source.suffix.lower() not in MESH_SUFFIXES:
        raise RuntimeError("Select the reviewed .blend/.glb/.gltf/.fbx/.obj, not the ZIP.")
    # Never overwrite an existing export set, especially the game asset directory.
    if out.exists():
        raise RuntimeError("Choose a new, nonexistent staging directory.")
    out.mkdir(parents=True)
    manifest = {"productionReady": False, "source": source.name, "sourceSha256": sha(source),
                "axes": "glTF +Y up, +Z bow, metres; Blender Z up, -Y bow",
                "requireTextures": opt.require_textures, "assets": {}}
    original_bounds = None
    for tier in range(3):
        load_master(source)
        master = check_master()
        if original_bounds is None:
            original_bounds = master
        make_lod(tier)
        measured = bounds(evaluated_points(mesh_objects()))
        # Reject LOD silhouettes whose extremal bounds drift excessively.
        for a, b in zip(master["min"] + master["max"], measured["min"] + measured["max"]):
            if abs(a - b) > .12:
                raise RuntimeError(f"LOD{tier} bounds drift exceeds 12 cm; visually review and repair.")
        textures = check_textures(opt.require_textures)
        count = count_triangles()
        if count > BUDGETS[f"LOD{tier}"]:
            raise RuntimeError("LOD budget exceeded.")
        path = out / f"hydroplane-lod{tier}.glb"
        export_glb(path)
        manifest["assets"][f"LOD{tier}"] = {"file": path.name, "triangles": count,
            "sha256": sha(path), "boundsBlender": measured, "images": textures}
    load_master(source)
    check_master()
    points = evaluated_points([o for o in mesh_objects() if not o.get("hydro_collision_ignore", False)])
    if not points:
        raise RuntimeError("No collision-relevant mesh.")
    proxy = build_collision(points)
    path = out / "hydroplane-collision.glb"
    count = mesh_triangles(proxy)
    export_glb(path)
    manifest["assets"]["collision"] = {"file": path.name, "triangles": count,
        "sha256": sha(path), "boundsBlender": bounds(evaluated_points([proxy])), "images": []}
    manifest["masterBoundsBlender"] = original_bounds
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
