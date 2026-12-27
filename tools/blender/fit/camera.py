"""
The cameras of the solved photographs.

Frame (the game's): metres, x = the subject's left, y up, z ahead, the origin on the ground (a vehicle: between its
axles, hubs at z = ± half the wheelbase). In Blender the same point is (x, −z, y).

A camera is [x, y, z, yaw, pitch, roll, f, [W, H]]: the eye, where it looks (yaw about +y from +z, pitch up), its roll,
the focal length in pixels of a picture W × H, the principal point in the middle; k1 = one radial distortion.
`ride` = [lift, pitch, roll]: how the body of the vehicle in this photograph stands on its springs against the
reference vehicle's (metres, radians); its wheels do not ride.
"""
import json
import math

import cv2
import numpy as np


def basis(yaw, pitch, roll):
    """ahead, right, up of a camera"""
    d = np.array([math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)])
    r = np.cross(d, [0, 1, 0])
    r /= np.linalg.norm(r)
    u = np.cross(r, d)
    c, s = math.cos(roll), math.sin(roll)
    return d, c * r + s * u, -s * r + c * u


def angles(d, r):
    """yaw, pitch, roll of a camera that looks along d with r to its right"""
    yaw, pitch = math.atan2(d[0], d[2]), math.asin(max(-1.0, min(1.0, d[1])))
    _, r0, u0 = basis(yaw, pitch, 0.0)
    return yaw, pitch, math.atan2(r @ u0, r @ r0)


def pinhole(cam, P, size, k1=0.0):
    """points (…, 3) → pixels"""
    d, r, u = basis(*cam[3:6])
    Q = np.asarray(P, float) - np.asarray(cam[:3], float)
    t = Q @ d
    a, b = (Q @ r) / t, (Q @ u) / t
    k = 1 + k1 * (a * a + b * b)
    return np.stack([size[0] / 2 + cam[6] * a * k, size[1] / 2 - cam[6] * b * k], -1)


def as_entry(c):
    """the older fits' ways of writing a camera → [x, y, z, yaw, pitch, roll, f, [W, H]]"""
    if isinstance(c, dict) and 'cam' in c:
        c = c['cam']
    if isinstance(c, dict):                                                          # the F-15's: eye, rows right / down / ahead
        R = np.array(c['R'], float)
        c = [*c['C'], *angles(R[2], R[0]), c['f'], c['size']]
    return c


class Photo:
    def __init__(self, key, cam, k1=0.0, ride=(0.0, 0.0), path=None, middle=(0.0, 0.6, 0.0), ride_y=0.31):
        self.key, self.path, self.middle, self.ride_y = key, path, np.array(middle, float), ride_y
        self.k1, self._image = k1, None
        self.aim(cam[:7])
        self.W, self.H = cam[7]
        self.set_ride(ride)

    def aim(self, cam):
        self.C = np.array(cam[:3], float)
        self.d, self.r, self.u = basis(*cam[3:6])
        self.angle, self.f = list(cam[3:6]), cam[6]

    def set_ride(self, ride):
        lift, pitch, roll = self.ride = [*map(float, ride), 0.0, 0.0, 0.0][:3]
        self.M = np.array([[1, -roll, 0], [roll, 1, pitch], [0, -pitch, 1.0]])
        self.t = np.array([roll * self.ride_y, lift, pitch * self.ride_y])
        self.Mi = np.linalg.inv(self.M)

    def image(self):
        """the photograph, in the size its pixels are counted in"""
        if self._image is None:
            if self.path is None:
                raise SystemExit(f'photograph {self.key} is not in the working folder: photos.py <id> fetch')
            im = cv2.imread(str(self.path))
            if im.shape[1] != self.W:
                im = cv2.resize(im, (self.W, self.H), interpolation=cv2.INTER_AREA)
            self._image = im
        return self._image

    def stand(self, P, body=True):
        """points of the subject → where they are before the camera (`body` False: on the wheels, not on the springs)"""
        P = np.asarray(P, float)
        return P @ self.M.T + self.t if body else P

    def project(self, P, body=True):
        return self.place(P, body)[0]

    def place(self, P, body=True):
        """pixels and distance along the view"""
        Q = self.stand(P, body) - self.C
        t = Q @ self.d
        a, b = (Q @ self.r) / t, (Q @ self.u) / t
        k = 1 + self.k1 * (a * a + b * b)
        return np.stack([self.W / 2 + self.f * a * k, self.H / 2 - self.f * b * k], -1), t

    def eye(self):
        """the camera's place in the body's frame"""
        return self.Mi @ (self.C - self.t)

    def ray(self, uv):
        """eye and directions of the rays through pixels, in the body's frame"""
        uv = np.asarray(uv, float)
        a0, b0 = (uv[..., 0] - self.W / 2) / self.f, -(uv[..., 1] - self.H / 2) / self.f
        a, b = a0, b0
        for _ in range(8):
            k = 1 + self.k1 * (a * a + b * b)
            a, b = a0 / k, b0 / k
        D = self.d + a[..., None] * self.r + b[..., None] * self.u
        O = self.eye()
        E = (self.C + D - self.t) @ self.Mi.T - O
        return O, E / np.linalg.norm(E, axis=-1, keepdims=True)

    def left(self):
        """does it show the subject's left side?"""
        return self.eye()[0] > 0

    def mm(self):
        """millimetres a pixel at the subject's middle"""
        return 1000 * np.linalg.norm(self.C - self.middle) / self.f

    def entry(self):
        return [*map(float, self.C), *map(float, self.angle), float(self.f), [int(self.W), int(self.H)]]


def read(subject, path=None):
    """the raw solution: {'cams': …, 'k1': …, 'ride': …, 'pose': …, 'axis': …}: a file, else the working folder's, else what git has of it"""
    if path:
        return json.load(open(path))
    got = subject.solved('cams')
    if got:
        return got
    for name in ('cams.json', 'fit/cams.json', 'fit/ba.json'):                       # the older fits (cars, trains; bikes; tanks)
        if (subject.data / name).exists():
            got = json.loads((subject.data / name).read_text())
            if 'cams' in got:
                return got
    raise SystemExit(f'no cameras for {subject.id}: ba.py {subject.id} solves them')


def load(subject, path=None):
    """{photo: Photo}"""
    raw = read(subject, path)
    k1, ride = raw.get('k1') or {}, raw.get('ride') or {}
    return {k: Photo(k, as_entry(c), k1.get(k, 0.0), ride.get(k, (0.0, 0.0)), subject.photo(k), subject.middle, subject.option('RIDE_Y', 0.31))
            for k, c in raw['cams'].items()}
