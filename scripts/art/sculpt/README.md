# Sculpting the 2.5D figures

Makes `public/assets/rink3d/*.json`. The game never runs this; the files are committed.

    pip install bpy numpy scipy scikit-image
    python3 scripts/art/sculpt/people.py <MakeHuman folder> [skater goalie referee]
    python3 scripts/art/sculpt/things.py <MakeHuman folder>

The folder holds three files from the MakeHuman project (github.com/makehumancommunity/makehuman, `makehuman/data/`), whose base mesh and targets are released under CC0:

- `3dobjs/base.obj`
- `targets/macrodetails/caucasian-male-young.target`
- `targets/macrodetails/african-male-young.target`

Only the head is taken from it. Everything else is made here: `sdf.py` (shapes as distance fields), `gear.py`, `goalie.py`, `body.py` (padding, pants, and the sweater, which Blender drapes over the pads), `pose_bind.py` (the stance it is all made in), `kit.py` (Blender helpers), `people.py` and `things.py` (put together, weight to bones, bake the shade, write).

Sweaters are cached in `/tmp/sculpt/jersey_*.pkl`; delete those to drape them again.
