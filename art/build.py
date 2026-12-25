"""Models mages and writes them to a folder, one .glb each. Every file in art/cast/ is a mage.

  blender-launcher.exe --background --factory-startup --python art/build.py -- "<output folder>" "<log file>" [name ...]

The launcher returns at once and prints nothing: wait until the log ends with DONE or FAILED. Without names it builds all of them.

A file in art/cast/ has:
  LOOK      coat, trim, accent, glow and any other argument of colours(); points, petals and rays of the embroidery; mouth; book; and
            optionally colours: any colour of the palette, replaced or added
  SHOW      optional, for the game: scale, and idle: parts of the resting stance in src/scene/mage.ts that differ
  dress(f)  sculpts the figure
  paint(atlas, c)  optional: paints over regions of the atlas
"""
import importlib
import os
import sys
import time
import traceback

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, 'cast')]
sys.dont_write_bytecode = True
import figure

args = sys.argv[sys.argv.index('--') + 1:]
OUT, figure.LOG, names = args[0], args[1], args[2:]
USUAL = {'points': 6, 'petals': 6, 'rays': 4, 'book': 'coat', 'mouth': [(-0.022, 0.0655), (-0.007, 0.0685), (0.007, 0.0685), (0.022, 0.0655)]}
PALETTE = ('coat', 'trim', 'accent', 'glow', 'shine')


def build(name):
    start = time.time()
    figure.log(name)
    regions, swatches = dict(figure.REGIONS), list(figure.SWATCHES)
    mage = importlib.import_module(name)  # it may add regions and swatches of its own
    f = figure.Figure()
    mage.dress(f)
    shades, base = figure.occlusion(f.body.parts), 0
    for p in f.body.parts:
        p['tint'] = p['tint'] * shades[base:base + len(p['tint'])]
        base += len(p['tint'])
    look = USUAL | mage.LOOK
    c = figure.colours(**{k: look[k] for k in PALETTE if k in look}) | {k: figure.rgb(v) for k, v in look.get('colours', {}).items()}
    atlas = figure.paint_clothes(look, c)
    if hasattr(mage, 'paint'):
        mage.paint(atlas, c)
    figure.write_glb(f'{OUT}/{name}.glb', [('body', f.body, True), ('light', f.light, False)], atlas, {'glow': look['glow'], **getattr(mage, 'SHOW', {})})
    figure.log(f'  {time.time() - start:.0f} s')
    figure.REGIONS.clear()
    figure.REGIONS.update(regions)
    figure.SWATCHES[:] = swatches


open(figure.LOG, 'w').close()
try:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in names or sorted(f[:-3] for f in os.listdir(os.path.join(HERE, 'cast')) if f.endswith('.py')):
        build(name)
    figure.log('DONE')
except Exception:
    figure.log(traceback.format_exc() + 'FAILED')
