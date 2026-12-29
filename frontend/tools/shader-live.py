"""What a shader keeps in vector registers, place by place, and at one place what waits there and until where.

    python3 -I tools/shader-live.py <dump>              the course of it, a line for every hundredth of the shader
    python3 -I tools/shader-live.py <dump> peak|<n>     at its fullest place, or at the n-th instruction: every waiting value,
                                                        where it is made, the next places that read it, and the last

The dump is a `.txt` of `OUT=<dir> node tools/shader-registers.cjs` (Mesa RADV: the pixel shader as the back end gets it, before it orders
the instructions anew; its order is the order of the TSL). The figure is a few registers under the compiler's own at the fullest
place. What each value is, is found in the dump by its number (`%123 =`), and from there in the WGSL beside it.
"""
import re
import sys

PER_PIXEL = re.compile(r'@load_(interpolated_input|input|frag_coord|barycentric|front_face|sample|helper|point)|ddx|ddy|quad')


def pixel_shader(path):
    lines = open(path, encoding='utf-8', errors='replace').read().split('\n')
    starts = [i for i, l in enumerate(lines) if l.startswith('shader: MESA_SHADER_')] + [len(lines)]
    parts = [(b - a, a, b) for a, b in zip(starts, starts[1:]) if 'FRAGMENT' in lines[a]]
    _, a, b = max(parts)
    lines = lines[a:b]
    return lines[: next(i for i, l in enumerate(lines) if l.startswith('After RA:'))]


def read(lines):
    """blocks: {n, pre, ops: [(number or None, bits, parts, phi, uses, text)]}"""
    blocks = []
    for l in lines:
        m = re.search(r'block b(\d+):(?:\s*// preds:(.*))?', l)
        if m:
            blocks.append({'n': int(m[1]), 'pre': [int(x) for x in re.findall(r'b(\d+)', (m[2] or '').split('succs')[0])], 'ops': []})
            continue
        if not blocks:
            continue
        m = re.match(r'\s*(?:(?:con|div)\s+)?(\d+)(?:x(\d+))?\s+%(\d+) = (.*)', l)
        if m:
            text = m[4].split('//')[0]
            phi = text.startswith('phi')
            uses = [(int(a), int(b)) for a, b in re.findall(r'b(\d+): %(\d+)', text)] if phi else [int(a) for a in re.findall(r'%(\d+)', text)]
            blocks[-1]['ops'].append((int(m[3]), int(m[1]), int(m[2] or 1), phi, uses, text))
        elif re.search(r'@|if %|^\s*if ', l):
            uses = [int(a) for a in re.findall(r'%(\d+)', l.split('//')[0])]
            if uses:
                blocks[-1]['ops'].append((None, 0, 0, False, uses, l.strip()))
    return blocks


def differing(blocks):
    """the values that differ from pixel to pixel of a wave (the others lie in scalar registers, of which there are enough)"""
    ops = {op[0]: op for b in blocks for op in b['ops'] if op[0] is not None}
    of = lambda op: [q[1] for q in op[4]] if op[3] else op[4]
    own = {x for x, op in ops.items() if op[3] or PER_PIXEL.search(op[5])}
    grown = True
    while grown:
        more = {x for x, op in ops.items() if x not in own and any(q in own for q in of(op))}
        grown = bool(more)
        own |= more
    # what a scalar load is addressed by is the same for all, and so is what it gives, and what is worked out of such values alone
    same, todo = set(), [x for x, op in ops.items() if 'smem' in op[5]]
    while todo:
        x = todo.pop()
        if x not in same:
            same.add(x)
            todo += [q for q in of(ops[x]) if q in ops]
    grown = True
    while grown:
        more = {x for x, op in ops.items() if x not in same and not op[3] and op[4] and not PER_PIXEL.search(op[5]) and '(float32)tex' not in op[5] and all(q in same or q not in own for q in op[4])}
        grown = bool(more)
        same |= more
    return {x: (0 if ops[x][1] == 1 else ops[x][2] * max(1, ops[x][1] // 32)) for x in own - same}, ops


def walk(blocks, size):
    """every instruction with what is alive there: [(registers, block, number, text, alive)]"""
    by = {b['n']: b for b in blocks}
    after = {b['n']: [] for b in blocks}
    for b in blocks:
        b['in'], b['out'], b['hands'] = set(), set(), {}
        for p in b['pre']:
            after[p].append(b['n'])
    for b in blocks:
        for op in b['ops']:
            if op[3]:
                for a, q in op[4]:
                    b['hands'].setdefault(a, set()).add(q)
    moved = True
    while moved:
        moved = False
        for b in reversed(blocks):
            b['out'] = set().union(*(by[s]['in'] | by[s]['hands'].get(b['n'], set()) for s in after[b['n']])) if after[b['n']] else set()
            alive = set(b['out'])
            for x, _, _, phi, uses, _ in reversed(b['ops']):
                alive.discard(x)
                if not phi:
                    alive |= set(uses)
            if alive != b['in']:
                b['in'], moved = alive, True
    out = []
    for b in blocks:
        alive, here = set(b['out']), []
        for x, _, _, phi, uses, text in reversed(b['ops']):
            now = alive | ({x} if x is not None else set())
            here.append((sum(size.get(q, 0) for q in now), b['n'], x, text, now))
            alive.discard(x)
            if not phi:
                alive |= set(uses)
        out += reversed(here)
    return out


def main():
    blocks = read(pixel_shader(sys.argv[1]))
    size, ops = differing(blocks)
    seq = walk(blocks, size)
    print(f'fullest: {max(s[0] for s in seq)} registers, {len(seq)} instructions')
    if len(sys.argv) < 3:
        step = max(1, len(seq) // 100)
        for k in range(0, len(seq), step):
            i = max(range(k, min(len(seq), k + step)), key=lambda i: seq[i][0])
            print(f'{i:6} b{seq[i][1]:<4} {seq[i][0]:4} ' + '#' * (seq[i][0] // 2))
        return
    at = max(range(len(seq)), key=lambda i: seq[i][0]) if sys.argv[2] == 'peak' else int(sys.argv[2])
    print(f'{at} b{seq[at][1]}: {seq[at][0]} registers, %{seq[at][2]} = {seq[at][3][:120]}')
    made, read_at = {}, {}
    for i, s in enumerate(seq):
        if s[2] is not None:
            made[s[2]] = i
        for x in {int(q) for q in re.findall(r'%(\d+)', s[3])}:
            read_at.setdefault(x, []).append(i)
    for x in sorted((x for x in seq[at][4] if size.get(x)), key=lambda x: made[x]):
        late = [i for i in read_at.get(x, []) if i >= at]
        print(f'{size[x]} %{x:<6} made {made[x]:6}  read next {str(late[:4]):28} last {max(read_at.get(x, [0])):6}  {ops[x][5][:90]}')


main()
