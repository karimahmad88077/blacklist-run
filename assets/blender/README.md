# Blender → Three.js assets

`blacklist-coupe.blend` is the editable, packed Blender scene used to export
`public/models/blacklist-coupe.glb`. The web game loads only GLB/HDR assets;
Blender is an offline authoring tool, not a runtime dependency.

To reproduce, download the source `CarConcept.glb` linked in
`public/models/CREDITS.md`, then run:

```sh
blender -b --python assets/blender/build-coupe.py -- /path/to/CarConcept.glb
```

The script bakes transforms into game coordinates (Y-up, front=-Z, 4.6 m long),
groups static geometry by material, packs textures, and preserves four wheel
pivots (`wheel_FL/FR/RL/RR`) with child spin nodes (`wheelSpin_*`).

Three.js clones materials per car so paint customization, brake lights,
police beacons, steering, wheel rotation, and nitro remain live.

Runtime assets are served locally from `public/models/`; no third-party model
host is contacted while racing. See `CREDITS.md` for licenses and authors.
