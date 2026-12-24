import bpy
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
path=Path('harpooner.local').resolve()
bpy.ops.import_scene.gltf(filepath=str(path/'source.glb'))
obj=bpy.context.object
print(obj, len(obj.data.polygons),flush=True)
mod=obj.modifiers.new("Simplify","DECIMATE")
mod.ratio=38000/len(obj.data.polygons)
bpy.ops.object.modifier_apply(modifier=mod.name)
print('Simplified',len(obj.data.polygons),flush=True)
bpy.ops.export_scene.gltf(filepath=str(path/'body.glb'),export_format='GLB',export_animations=False)
