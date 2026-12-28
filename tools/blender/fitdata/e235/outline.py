"""Compare the decoded E235 front panel, coupler recess and skirt with observed edges.
Run with the fit interpreter and the directory of triangle lists from check.cjs.
Only the edges which can be followed in both directions are measured.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from survey import cameras, clicks, np

# Independent of survey.POINTS. Top of the coloured cap, bottom of the coloured
# apron, top of the metal deflector. Crop pixels. No centre crown datum, lamp,
# coupler, or outermost ends of the lower apron used to solve the cameras here.
EDGES = {
    'p11': [
        [(61,116),(88,78),(121,56),(154,44),(213,41),(712,46),(796,50),(833,64),(862,87),(884,119)],
        [(170,813),(311,812),(363,811),(376,775),(426,771),(515,771),(576,774),(588,811),(704,812),(796,812)],
        [(213,897),(291,913),(342,950),(427,951),(537,951),(600,950),(649,919),(728,895),(790,893)]],
    'p07': [
        [(61,139),(85,107),(116,87),(150,77),(202,76),(625,77),(683,81),(713,93),(738,115),(758,149)],
        [(127,729),(237,728),(317,727),(337,694),(382,691),(455,691),(499,692),(510,726),(591,726),(679,726)],
        [(151,796),(222,797),(268,815),(319,841),(399,841),(513,840),(559,819),(609,794),(683,791)]],
    'p15': [
        [(96,100),(119,76),(142,61),(175,51),(232,49),(589,49),(663,50),(695,62),(718,82),(737,110)],
        [(162,654),(264,653),(334,652),(351,620),(405,617),(459,616),(501,618),(514,650),(581,650),(661,650)],
        [(165,720),(243,718),(285,734),(342,758),(429,758),(520,757),(560,736),(620,716),(679,715)]],
    'p13': [
        [(39,98),(58,71),(89,48),(124,35),(183,34),(563,38),(627,41),(655,49),(683,68),(705,99)],
        [(93,662),(197,662),(272,663),(286,631),(332,628),(390,630),(444,634),(457,666),(530,668),(635,670)],
        [(106,730),(191,730),(232,770),(256,823),(300,837),(415,839),(477,817),(501,769),(555,736),(628,737)]],
    'p01': [
        [(46,122),(69,93),(93,76),(120,66),(187,66),(505,73),(572,76),(605,88),(627,108),(642,134)],
        [(97,626),(175,626),(251,627),(266,597),(294,595),(365,597),(408,599),(419,630),(496,631),(571,633)],
        [(91,684),(162,685),(209,706),(259,725),(331,726),(413,727),(463,707),(521,692),(573,693)]],
    'p04': [
        [(122,102),(141,78),(160,64),(181,56),(223,55),(492,63),(542,66),(566,75),(585,91),(602,117)],
        [(168,502),(241,503),(284,505),(295,482),(326,481),(382,482),(411,486),(422,509),(467,511),(534,513)],
        [(160,550),(209,551),(248,566),(289,583),(365,585),(419,586),(451,573),(501,560),(542,561)]],
    'p05': [
        [(56,108),(73,87),(91,72),(115,63),(166,61),(416,73),(464,74),(485,81),(506,96),(524,119)],
        [(102,500),(166,503),(210,505),(219,488),(249,487),(302,490),(327,492),(342,512),(409,515),(460,518)],
        [(177,565),(208,583),(267,590),(341,591),(374,577),(414,561),(462,562)]],
    'p19': [
        [(59,95),(72,76),(91,60),(114,51),(174,49),(426,46),(470,47),(497,53),(521,68),(545,89)],
        [(111,517),(169,518),(226,519),(240,497),(260,496),(319,497),(344,499),(364,523),(423,525),(493,527)],
        [(142,567),(178,569),(204,611),(222,649),(267,652),(334,656),(379,624),(397,593),(444,578),(490,578)]],
}


def envelope(uv, floor):
    # Subpixel vertical sweep. Include vertical segments and both sides of
    # discontinuities between neighbouring triangles, without fitting a curve.
    step = .125
    a = uv.reshape(-1, 2)
    b = np.roll(uv, -1, axis=1).reshape(-1, 2)
    x0, x1 = a[:, 0], b[:, 0]
    lo = np.ceil(np.minimum(x0, x1) / step).astype(int)
    hi = np.floor(np.maximum(x0, x1) / step).astype(int)
    start, stop = lo.min(), hi.max() + 1
    sign = -1 if floor else 1
    ys = np.full(stop-start, np.inf)
    for (x, y), (u, v), l, r in zip(a, b, lo, hi):
        if l > r:
            continue
        ind = np.arange(l, r+1)
        y0 = min(y*sign, v*sign) if x == u else (y+(v-y)*(ind*step-x)/(u-x))*sign
        np.minimum(ys[l-start:r+1-start], y0, out=ys[l-start:r+1-start])
    i, = np.where(np.isfinite(ys))
    return np.stack(((i+start)*step, sign*ys[i]), axis=1)


def flank(geometry):
    # strip_crew, 833 x 1100. x measures elapsed time during the scan.
    # Two separate outlines on the steel plate, including the side relief
    # (folded shadow inside) and the free edge sheared above the bogie.
    top = [(170,940), (198,942), (211,947), (218,977), (234,979),
           (256,979), (270,976), (274,951), (293,939), (328,938), (367,938)]
    rear = [(378,950), (363,972), (348,995), (331,1021), (312,1048), (293,1076)]
    x, y, w, h = clicks.STRIP['crew']
    for i, points in enumerate((top, rear)):
        u = np.array(points)+.5
        zz = (clicks.SCAN_X - x - u[:, 0]*w/833)/clicks.SCAN_PPZ
        yy = 1.155+(clicks.SCAN_Y - y - u[:, 1]*h/1100)/clicks.SCAN_PPY
        obs = np.stack([zz, -yy] if i == 0 else [yy, zz], axis=1)
        errors = []
        for edition in ('before', 'after'):
            mesh = np.array(geometry[edition]['ec_skirt'])
            yc, zc = mesh[:, :, 1], mesh[:, :, 2]
            uv = np.stack([zc, -yc] if i == 0 else [yc, zc], axis=2)
            curve = envelope(uv*250, False)/250
            errors.append(100*np.linalg.norm(obs[:, None, :]-curve[None, :, :], axis=2).min(axis=1))
        print(('side notch', 'trailing edge')[i], len(points), 'RMS cm', np.round(rms(errors), 2),
              'max', np.round(np.max(errors, axis=1), 2))


def compare(directory):
    geom = {k: json.loads((directory / ('e235'+k+'.glb.json')).read_text()) for k in ('', '-sobu')}
    flank(geom[''])
    total = [[], [], []]
    for key, marks in EDGES.items():
        poses = geom['-sobu' if key in ('p13', 'p19') else '']
        x, y, width, shown = clicks.CROP[key]
        camera = cameras[key]
        print(key, end='')
        for i, (material, pts) in enumerate(zip(('e_face', 'e_face', 'ec_skirt'), marks)):
            errors = []
            for edition in ('before', 'after'):
                uv = camera.project(poses[edition][material])
                curve = envelope((uv-[x-.5, y-.5])*(shown/width)-.5, floor=i == 1)
                d = np.linalg.norm(curve[None, :, :] - np.asarray(pts)[:, None, :], axis=2).min(axis=1)
                errors.append(d*camera.mm()*(width/shown)*.1)
            total[i].append(errors)
            worst = np.argmax(errors[1])
            print(' %5.2f→%5.2f (max %5.2f at %3d)' % (*rms(errors), max(errors[1]), pts[worst][0]), end='')
        print()
    for label, blocks in zip(('shoulder', 'valance', 'skirt'), total):
        errors = np.concatenate(blocks, axis=1)
        print(label, len(errors[0]), 'RMS cm', np.round(rms(errors), 2), 'max', np.round(errors.max(axis=1), 2))


def rms(errors):
    return np.sqrt(np.mean(np.square(errors), axis=-1))


def trial(rx, ry, keys):
    # The luminous green edge rolls away from us over a 109 mm radius.
    # Search the projected arc for the nearest point, including the return.
    angle = np.linspace(0., np.pi/2, 8)[:, None]
    phi = np.linspace(0., np.pi/2, 10)[None, :]
    c, s = np.cos(angle), np.sin(angle)
    nx, ny = c/rx, s/ry
    norm = np.hypot(nx, ny)
    offset = .109*(1.-np.cos(phi))
    x = 1.475 - rx + rx*c - nx/norm*offset
    y = 3.614 - ry + ry*s - ny/norm*offset
    z = 9.82 - .043 - .013*(x/1.475)**2 - .109*(1.-np.sin(phi))
    pos = np.concatenate([np.stack([side*x,y,z], axis=2).reshape(-1,3) for side in (-1,1)])
    u = np.linspace(rx-1.475, 1.475-rx, 17)
    pos = np.vstack([pos, np.stack([u, 3.62-.006*(u/(1.475-rx))**2, 9.67+0*u], axis=1)])
    # Signed distance to the supporting lines of the *outer* hull. Selecting
    # the closest vertex of the rolled surface also counts the hidden edge.
    t = np.linspace(-1.62, 1.62, 220)
    normals = np.stack([np.sin(t), -np.cos(t)])
    err = []
    for k in keys:
        camera = cameras[k]
        uv = camera.project(pos)
        pts = np.array([clicks.native(k,p)[:2] for p in EDGES[k][0]])
        gap = (pts @ normals - (uv @ normals).max(axis=0)).max(axis=1)
        err.extend(gap*camera.mm()*.1)
    return np.array(err)


def tune():
    from survey import TRAIN, CHECK
    from scipy.optimize import least_squares
    # The top of the windscreen is at 3.168. Leave space for the top mullion.
    def solve(a):
        return least_squares(lambda b: trial(*b, TRAIN), a, bounds=((.29, .29), (.6, .424)),
                             loss='soft_l1', f_scale=1.)
    sols = [solve(a) for a in ((.35,.34), (.432,.41), (.50,.413), (.54,.33))]
    params = min(sols, key=lambda sol: sol.cost)
    print('rx, ry', params.x)
    for radii in ((.355, .355), params.x, (.414, .414)):
        print('radii', radii, 'cm fit/check/p19', [round(float(rms(trial(*radii, keys))),3)
                                                  for keys in (TRAIN, CHECK, ['p19'])])


if __name__ == '__main__':
    if sys.argv[1] == '--tune':
        tune()
    else:
        compare(Path(sys.argv[1]))
