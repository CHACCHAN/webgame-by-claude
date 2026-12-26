"""
Where a subject's things lie. No tool of this folder knows a name or a path of its own: it is given a subject
("supra", or "cars/supra" when two families have the same name) and asks here.

  the subject's folder, in git:       tools/blender/<family>/fitdata/<id>/   (or tools/blender/fitdata/<id>/)
      clicks.py          points, sizes, priors for the cameras (README §4)
      trace.py           lines read off the photographs (README §4)
      ref/list.json      the photographs: file, title on Wikimedia Commons, licence (never the pictures)
      outlines.json      outlines drawn by hand (mask.py) → masks/<photo>.png (black, white, grey: no pixel of a photograph)
      solved/*.json      the finished solution: cams, pts, wires (numbers only); `subject.py <id> keep` puts it there
  the working folder, never in git:   $FIT_HOME/<id>/                        (FIT_HOME: default ~/fit)
      ref/<photo>.jpg    the photographs;  solved/  the solution being worked on;  glb/, parts/  models taken apart

`subject.py <id>` says what there is.  "-" is no subject at all: for looking at a file (soft.py - out.jpg --src glb:<file>).  FITDATA=<folder> names one more folder of subjects (a trial outside the repository).
"""
import importlib.util
import json
import os
import sys
from pathlib import Path

for _name in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'NUMBA_NUM_THREADS'):      # several agents share a machine
    os.environ.setdefault(_name, '2')
os.environ.setdefault('OPENCV_LOG_LEVEL', 'ERROR')                                  # no word about a jpg's quality given for a png
os.environ.setdefault('NUMBA_CACHE_DIR', str(Path(os.environ.get('FIT_HOME') or '~/fit').expanduser() / '.numba'))     # nothing compiled into the repository

HERE = Path(__file__).resolve().parent
BLENDER = HERE.parent                                                               # tools/blender
REPO = BLENDER.parent.parent


def home():
    return Path(os.environ.get('FIT_HOME') or '~/fit').expanduser()


def _families():
    extra = [Path(os.environ['FITDATA']).expanduser()] if os.environ.get('FITDATA') else []
    return extra + [BLENDER / 'fitdata'] + sorted(BLENDER.glob('*/fitdata'))


class Subject:
    def __init__(self, name):
        family, _, self.id = name.rpartition('/')
        found = [d / self.id for d in _families() if (d / self.id).is_dir() and family in ('', d.parent.name)] if name != '-' else [home() / '-']
        if not found:
            sys.exit(f'no folder for "{name}": make tools/blender/<family>/fitdata/{self.id}/ (README §1), or name the folder of folders in FITDATA')
        if len(found) > 1 and not os.environ.get('FITDATA'):
            sys.exit(f'"{name}" is in {", ".join(str(f.relative_to(REPO)) for f in found)}: say <family>/{self.id}')
        self.data, self.work = found[0], home() / self.id
        self.ref = self.work / 'ref'
        self._modules = {}

    def _module(self, name):
        """clicks.py / trace.py, loaded by their path (`trace` is also a module of Python's own)"""
        if name not in self._modules:
            path = self.data / f'{name}.py'
            if not path.exists():
                sys.exit(f'{path} is missing (README §4 says what goes into it)')
            spec = importlib.util.spec_from_file_location(f'fit_{self.id}_{name}', path)
            self._modules[name] = importlib.util.module_from_spec(spec)
            keep, sys.dont_write_bytecode = sys.dont_write_bytecode, True
            spec.loader.exec_module(self._modules[name])
            sys.dont_write_bytecode = keep
        return self._modules[name]

    @property
    def clicks(self):
        return self._module('clicks')

    @property
    def trace(self):
        return self._module('trace')

    def option(self, name, default):
        """a value clicks.py may give (BOX, MIDDLE, RIDE_Y, …), else the default"""
        return getattr(self.clicks, name, default) if (self.data / 'clicks.py').exists() else default

    @property
    def middle(self):
        """the point whose distance from the camera turns pixels into millimetres"""
        return self.option('MIDDLE', (0.0, 0.6, 0.0))

    def solved(self, name, committed=True):
        """a part of the solution (cams, pts, wires, traces): the working folder's, else the one in git; None without either"""
        for folder in (self.work, self.data) if committed else (self.work,):
            path = folder / 'solved' / f'{name}.json'
            if path.exists():
                return json.loads(path.read_text())
        return None

    def save(self, name, value):
        folder = self.work / 'solved'
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f'{name}.json'
        path.with_suffix('.tmp').write_text(json.dumps(value))
        path.with_suffix('.tmp').replace(path)                                      # a tool cut off half-way leaves the old file whole

    def out(self, name):
        """where a picture goes: FIT_HOME/<id>/looks/ for a bare name; never into the repository, for it may hold a photograph"""
        path = Path(name)
        path = path.resolve() if path.is_absolute() else self.work / 'looks' / path
        if REPO in path.parents:
            raise SystemExit(f'{path} lies in the repository: photographs and what holds their pixels stay out of git')
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    def photo(self, key):
        for ending in ('.jpg', '.png', '.jpeg'):
            if (self.ref / (key + ending)).exists():
                return self.ref / (key + ending)
        return None

    def model(self):
        """the game's finished model of this subject"""
        found = sorted((REPO / 'frontend/public/models').glob(f'*/{self.id}.glb'))
        return found[0] if found else None

    def keep(self):
        """the working folder's solution → git's: rounded to a hundredth of a millimetre (lines: a tenth), without the traces"""
        def short(v, n):
            return [short(q, n) for q in v] if isinstance(v, list) else {k: short(q, n) for k, q in v.items()} if isinstance(v, dict) else round(v, n) if isinstance(v, float) else v
        (self.data / 'solved').mkdir(exist_ok=True)
        for name, digits in (('cams', 5), ('pts', 5), ('wires', 4)):
            value = self.solved(name, committed=False)
            if value:
                rows = ',\n'.join(f'{json.dumps(k)}: {json.dumps(short(v, digits), separators=(",", ":"))}' for k, v in value.items())
                (self.data / 'solved' / f'{name}.json').write_text('{' + rows + '}\n')
                print(self.data / 'solved' / f'{name}.json')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    s = Subject(sys.argv[1])
    if sys.argv[2:] == ['keep']:
        s.keep()
    else:
        print('in git  ', s.data, *sorted(p.name for p in s.data.iterdir()))
        print('working ', s.work, *(sorted(p.name for p in s.work.iterdir()) if s.work.exists() else ['(empty)']))
        print('photos  ', *(sorted(p.stem for p in s.ref.iterdir()) if s.ref.exists() else ['none: photos.py fetch']))
        print('model   ', s.model())
