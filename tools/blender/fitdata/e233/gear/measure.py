"""Quick triangle and material estimate with dummy UVs.
The decoded GLB is authoritative. This omits the textures and the exporter's
merge and quantisation work, but uses exactly the same production meshes.
"""
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parents[3]))
import e233 as E

E.RF.set_roof_profile(E.BD,crown=3.620)
E.BD.SIDE_ATLAS.update(cab=(0,.47),middle=(.47,.47))
E.BD.JR_DECAL['cab'] = ((.01,.1,.95,.99),(-5.16,-4.72,1.48,1.74))
boxes = {k:(0.,0.,1.,1.) for k in ['led_run','led_front','led_side']}
for variant in ['chuo','keihin','keiyo','saikyo']:
    total = 0
    for name,kind,_,flip in E.CARS:
        body, gear, count = E.car_meshes(boxes,name,kind,flip,variant)
        total += sum(count.values())
        print(variant,name,count,'slots',len(set(body.slots)|set(gear.slots)))
        for mesh in (body,gear):
            mesh.bm.free()
    print('estimate',variant,total,'headroom',184507-total)
