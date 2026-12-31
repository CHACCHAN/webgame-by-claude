"""Solve five perspective cameras and 12 broadside scales for render.py.
Run with fit's $PY. The only inputs are measured coordinates in Python.
"""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import stations
import running
import collector


def solve():
    result = {}
    sizes = {Path(ref['file']).stem: ref['size'] for ref in json.loads(
        Path(__file__).with_name('ref').joinpath('list.json').read_text())}
    for key in stations.SCAN:
        side, axis, px, rail, py = stations.view(key)
        result[key] = dict(side=side, origin=axis, px=px, rail=rail, py=py, size=sizes[key])
    for key in running.CENTRE:
        data = running.solve(key)
        result[key] = dict(camera=data['camera'], size=[2*c for c in data['centre']],
                           base=6.90-(20 if key == 'g00' else 0), offset=1.05)
    x = collector.fit()
    for key, cam, contact in (('g03', x[13:20], x[11]), ('g05', x[20:27], x[12])):
        result[key] = dict(camera=cam.tolist(), size=sizes[key], base=collector.FEET_CENTRE-20,
                           offset=0., contact=contact)
    return {k:{name:[round(num,8) for num in v] if isinstance(v,list) else round(v,8)
               for name,v in obj.items()} for k,obj in result.items()}


if __name__ == '__main__':
    cams = solve()
    Path(sys.argv[1]).write_text(json.dumps(cams,indent=2)+'\n')
    print('solved',len(cams),'cameras')
