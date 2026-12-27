"""Compare the seven delivered Tobu GLBs to a separate baseline train directory.
python3 check.py BASELINE_DIR [CANDIDATE_DIR]. No image or mesh decoding needed.
"""
import json
from pathlib import Path
import struct
import sys


def read(path):
    raw = path.read_bytes()
    magic, version, length, n, kind = struct.unpack_from('<4sIII4s', raw)
    assert (magic, version, length, kind) == (b'glTF', 2, len(raw), b'JSON'), path
    gltf = json.loads(raw[20:20+n])
    bin_size, bin_type = struct.unpack_from('<I4s', raw, 20+n)
    assert bin_type == b'BIN\0' and bin_size == len(raw)-28-n, path
    images = {}
    for image in gltf['images']:
        view = gltf['bufferViews'][image['bufferView']]
        assert view['buffer'] == 0 and image['mimeType'] == 'image/webp', path
        offset = 28+n+view.get('byteOffset', 0)
        images[image['name']] = raw[offset:offset+view['byteLength']]
    assert len(images) == len(gltf['images'])
    nodes = {node['name']: node for node in gltf['nodes']}
    assert len(nodes) == len(gltf['nodes'])
    mats = [m['name'] for m in gltf['materials']]
    counts, per_car = {}, []
    for i in range(3):
        car = 'car'+str(i)
        children = {gltf['nodes'][j]['name'] for j in nodes[car]['children']}
        assert children == {car+suffix for suffix in ('_body', '_body_em', '_gear')}, children
        names = set()
        for child in children:
            mesh = gltf['meshes'][nodes[child]['mesh']]
            total = 0
            for prim in mesh['primitives']:
                assert prim.get('mode', 4) == 4
                count = gltf['accessors'][prim['indices']]['count']
                assert count % 3 == 0
                total += count//3
                names.add(mats[prim['material']])
            counts[child] = total
        assert len(names) <= 30, (path, car, names)
        assert any(s.endswith('_roof') for s in names)
        assert any(s.endswith('_ac') for s in names)
        per_car.append(len(names))
    # Same pixels can still be bound to the wrong material, or left
    # unused. Include the normal scales and the image lookup chain.
    # glTF-Transform may reorder textures and images independently.
    def resolve(value):
        if not isinstance(value, dict):
            return value
        info = {k: resolve(v) for k, v in value.items()}
        if 'index' in info:  # textureInfo on these train materials
            texture = gltf['textures'][info.pop('index')]
            image = texture['extensions']['EXT_texture_webp']['source']
            info['image'] = gltf['images'][image]['name']
            info['sampler'] = gltf['samplers'][texture['sampler']]
        return info

    surface = {m['name']: resolve(m) for m in gltf['materials']}
    assert len(surface) == len(mats), path
    return nodes, surface, counts, len(raw), per_car, images


def compare(old, new):
    ids = ('30000', '30000-isesaki', '50000', '50000-isesaki', '50000-tj', '80000', '90000')
    for name in ids:
        file = 'tobu'+name+'.glb'
        nodes, mats, tri, size, _, pictures = read(old/file)
        new_nodes, new_mats, new_tri, new_size, slots, images = read(new/file)
        assert nodes.keys() == new_nodes.keys(), file
        assert mats == new_mats, (file, 'materials or texture references changed')
        assert images.keys() == pictures.keys(), file
        # Run ../roofs/keep_normals.py after a fresh bake (see README).
        changed = {key for key in images if images[key] != pictures[key]}
        assert not changed, (file, changed)
        for car in ('car0', 'car1', 'car2'):
            # The compressor joins shared paint into the body, e.g. the punched
            # slots use tb_black. Its triangle count and quantisation origin
            # change. geometry.cjs compares the decoded points below the roof.
            for suffix in ('', '_body_em'):
                key = car+suffix
                assert tri.get(key) == new_tri.get(key), key
                for prop in ('translation', 'rotation', 'scale'):
                    assert nodes[key].get(prop) == new_nodes[key].get(prop), (key, prop)
        assert tri != new_tri and new_size <= size*1.5, file
        assert sum(new_tri.values()) <= sum(tri.values())*1.5, file
        print(file, sum(tri.values()), sum(new_tri.values()), size, new_size, slots, len(images))


if __name__ == '__main__':
    trains = Path(__file__).resolve().parents[4]/'frontend/public/models/trains'
    compare(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else trains)
