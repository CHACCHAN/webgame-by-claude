"""
Where a subject's things lie. No tool of this folder knows a name or a path of its own: it is given a subject
("supra", or "cars/supra" when two families have the same name) and asks here.

  the subject's folder, in git:       tools/blender/<family>/fitdata/<id>/   (or tools/blender/fitdata/<id>/)
      clicks.py          points, sizes, priors for the cameras (README §4)
      trace.py           lines read off the photographs (README §4)
      ref/list.json      the photographs: file, title on Wikimedia Commons, licence (never the pictures)
      masks.json         outlines drawn by hand (mask.py), masks/<photo>.png
      solved/*.json      the finished solution: cams, pts, wires (numbers only)
  the working folder, never in git:   $FIT_HOME/<id>/                        (FIT_HOME: default ~/fit)
      ref/<photo>.jpg    the photographs;  solved/  the solution being worked on;  glb/, parts/  models taken apart

FITDATA=<folder> names one more folder of subjects (a trial outside the repository).
"""
import importlib.util
import json
import os
import sys
from pathlib import Path

for _name in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'NUMBA_NUM_THREADS'):      # several agents share a machine
    os.environ.setdefault(_name, '2')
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
        found = [d / self.id for d in _families() if (d / self.id).is_dir() and family in ('', d.parent.name)]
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

    def photo(self, key):
        for ending in ('.jpg', '.png', '.jpeg'):
            if (self.ref / (key + ending)).exists():
                return self.ref / (key + ending)
        return None

    def model(self):
        """the game's finished model of this subject"""
        found = sorted((REPO / 'frontend/public/models').glob(f'*/{self.id}.glb'))
        return found[0] if found else None
