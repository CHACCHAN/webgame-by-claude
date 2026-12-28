"""The common photographic views for the old and new E235 Blender builds."""
import math
from mathutils import Matrix, Vector


def set_camera(K, sc, info, key, width):
    """Projection used by stations.py, running.py and collector.py.
    Return eye and centre in game coordinates for showcase.light_from.
    """
    cam = sc.camera
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.shift_x = cam.data.shift_y = 0.
    sc.render.pixel_aspect_x = sc.render.pixel_aspect_y = 1.
    w,h = info['size']
    sc.render.resolution_x = width
    sc.render.resolution_y = round(width*h/w)
    if 'side' in info:
        # A line scan, including the reversed KuHa E234. Both ends can
        # show portions of other cars. Preserve the vertical scan scale.
        sign = -1 if key.startswith('td') else 1
        side = sign*info['side']
        centre = -40 if sign < 0 else (-20 if key.startswith('m') else 0)
        z = centre + (info['origin']-w/2)*side/info['px']
        y = (info['rail']-h/2)/info['py']
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = w/info['px']
        # Pixel aspects in Blender are clamped to [1,200].
        ratio = info['py']/info['px']
        sc.render.pixel_aspect_x = max(1.,ratio)
        sc.render.pixel_aspect_y = max(1.,1./ratio)
        eye, at = (side*16.,y,z), (0.,y,z)
        cam.location = K.B(*eye)
        cam.rotation_euler = (K.B(*at)-K.B(*eye)).to_track_quat('-Z','Y').to_euler()
        return eye,at
    # Local (horizontal along vehicle, out, up) to game (-out, up, longitudinal).
    beta, alpha, roll, pos, y, ppm, dist = info['camera']
    b,a,r = map(math.radians,(beta,alpha,roll))
    horizontal = Vector((math.cos(b),math.sin(b),0.))
    normal = Vector((-math.sin(b)*math.cos(a),math.cos(b)*math.cos(a),math.sin(a)))
    vertical = horizontal.cross(normal)
    c,s = math.cos(r), math.sin(r)

    def game(v):
        return Vector((-v.y, v.z, v.x))

    at = Vector((-info['offset'],y,info['base']+pos))
    eye = at+dist*game(normal)
    cam.location = K.B(*eye)
    axes = (c*horizontal+s*vertical,c*vertical-s*horizontal,normal)
    rot = Matrix([K.B(*game(v)) for v in axes]).transposed()
    assert abs(rot.determinant()-1) < 1.e-5
    cam.rotation_euler = rot.to_euler()
    cam.data.type = 'PERSP'
    cam.data.lens = ppm*dist*cam.data.sensor_width/w
    return eye, at
