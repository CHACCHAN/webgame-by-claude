"""Drawing backend shared by a roof comparison. Read the actual game.cjs poses."""
import json

BACKENDS = {'WebGLBackend': 'WebGL 2', 'WebGPUBackend': 'WebGPU'}


def backend(records):
    """Require the same renderer throughout the comparison, including offset views."""
    names = set()
    for path in records:
        data = json.loads(path.read_text())
        cameras = data['cameras']
        if not cameras:
            raise ValueError(f'{path}: no camera records')
        for view, pose in cameras.items():
            name = pose['backend']
            # The first 30000 ultra set predates stable backend tags. JP was
            # checked against the WebGLBackend constructor in that build.
            if (name == 'JP' and data['id'] == 'tobu30000'
                    and path.parts[-4:] == ('18df9e23', 'game-ultra', '30000', 'edwards-dawn.json')):
                name = 'WebGLBackend'
            if name not in BACKENDS:
                raise ValueError(f'{path} {view}: unrecognised backend {name}')
            names.add(name)
    if len(names) != 1:
        raise ValueError(f'Expected one shared renderer, got {sorted(names)}')
    return BACKENDS[names.pop()]


def still_backend(roots, trains):
    return backend(root/train/'edwards-dawn.json' for root in roots for train in trains)
