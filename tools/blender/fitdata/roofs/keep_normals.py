"""Keep v3.9.0 body normal maps on a roof-only rebuild of our trains.

Run after blender-models.cjs with a baseline directory and explicit output
GLBs. The side and face maps in body_n1000.py use a per-process noise seed.
Read the original WebPs as-is, without decoding or recompressing the mesh.
This is specific to the image-first, meshopt layout of our train exporter.
"""
import argparse
import json
import struct
import subprocess
from pathlib import Path


def align(n, block=8):
    # This version of glTF-Transform pads images to 8 bytes, JSON to 4.
    return n+(-n) % block


def unpack(raw):
    magic, version, size, n, kind = struct.unpack_from('<4sIII4s', raw)
    assert (magic, version, size, kind) == (b'glTF', 2, len(raw), b'JSON')
    doc = json.loads(raw[20:20+n])
    data = raw[28+n:]
    assert struct.unpack_from('<I4s', raw, 20+n) == (len(data), b'BIN\0')
    assert doc['buffers'][0]['byteLength'] == len(data)
    views = doc['bufferViews']
    images = {}
    end = 0
    for i, image in enumerate(sorted(doc['images'], key=lambda im: im['bufferView'])):
        assert image['bufferView'] == i and image['mimeType'] == 'image/webp'
        view = views[i]
        assert view['buffer'] == 0 and view.get('byteOffset', 0) == end
        assert image['name'] not in images
        images[image['name']] = data[end:end+view['byteLength']]
        end += align(view['byteLength'])
    return doc, images, data[end:]


def surfaces(doc):
    """Compare material definitions by name, including texture bindings.

    The transform can independently reorder images, textures, samplers
    and materials. Resolve indices before comparing the exported JSON.
    """
    def resolve(value):
        if isinstance(value, list):
            return [resolve(item) for item in value]
        if not isinstance(value, dict):
            return value
        info = {k: resolve(v) for k, v in value.items()}
        if 'index' in info:  # textureInfo on these train materials
            texture = doc['textures'][info.pop('index')]
            image = texture['extensions']['EXT_texture_webp']['source']
            info['image'] = doc['images'][image]['name']
            info['sampler'] = doc['samplers'][texture['sampler']]
        return info

    result = {m['name']: resolve(m) for m in doc['materials']}
    assert len(result) == len(doc['materials']), 'duplicate material name'
    return result


def compare_surfaces(old, candidate, check=False):
    original, source, _ = unpack(old)
    doc, pictures, meshes = unpack(candidate)
    left, right = surfaces(original), surfaces(doc)
    changed = sorted(k for k in left.keys() | right.keys() if left.get(k) != right.get(k))
    if changed:
        raise ValueError(f'materials or texture references changed: {changed}')
    assert pictures.keys() == source.keys()
    changed = {name for name, value in pictures.items() if source[name] != value}
    if changed and (check or not all(name.endswith(('_side_nrm', '_face_nrm')) for name in changed)):
        raise ValueError(f'unexpected texture differences: {sorted(changed)}')
    return source, doc, pictures, meshes


def restore(old, candidate):
    source, doc, pictures, meshes = compare_surfaces(old, candidate)

    prefix = bytearray()
    views = doc['bufferViews']
    for i, name in enumerate(pictures):
        image = source[name]
        views[i].update(byteOffset=len(prefix), byteLength=len(image))
        prefix.extend(image)
        prefix.extend(bytes(align(len(image))-len(image)))

    # Meshopt's fallback views address a separate, uncompressed buffer.
    # Only the encoded payload in the first buffer moves with the images.
    prior = doc['buffers'][0]['byteLength']-len(meshes)
    for view in views[len(pictures):]:
        part = view if view['buffer'] == 0 else view['extensions']['EXT_meshopt_compression']
        assert part['buffer'] == 0 and part['byteOffset'] >= prior
        part['byteOffset'] += len(prefix)-prior
    n = len(prefix)+len(meshes)
    doc['buffers'][0]['byteLength'] = n
    # train-files.ts recreates the entire GLB byte for byte, JSON included.
    # Use the same serialiser as glTF-Transform: e.g. Python's e-08 and
    # JavaScript's e-8 have equal values but different byte lengths.
    desc = subprocess.check_output([
        'node', '-e', "process.stdout.write(JSON.stringify(JSON.parse(require('node:fs').readFileSync(0,'utf8'))))",
    ], input=json.dumps(doc, allow_nan=False).encode())
    assert json.loads(desc) == doc
    desc = desc.ljust(align(len(desc), 4), b' ')
    header = struct.pack('<4sIII4s', b'glTF', 2, 28+len(desc)+n, len(desc), b'JSON')
    result = header+desc+struct.pack('<I4s', n, b'BIN\0')+prefix+meshes
    _, final, payload = unpack(result)
    assert source == final and payload == meshes
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='verify all images and materials without writing')
    parser.add_argument('baseline', type=Path)
    parser.add_argument('models', nargs='+', type=Path)
    args = parser.parse_args()
    for path in args.models:
        base = args.baseline/path.name
        assert not path.samefile(base) and path.stem.startswith(('tobu', 'jr209', 'e231', 'e233'))
        before = path.read_bytes()
        if args.check:
            compare_surfaces(base.read_bytes(), before, check=True)
            print(path.name, 'materials, texture bindings and images match baseline')
            continue
        after = restore(base.read_bytes(), before)
        if before != after:
            temp = path.with_suffix('.glb.tmp')
            with temp.open('xb') as out:
                out.write(after)
            temp.replace(path)
        print(path.name, 'images match baseline, geometry bytes unchanged')
