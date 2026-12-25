"""Rays along a line, for limbs and whatever else is longer than it is thick."""
import numpy as np

import people_kit as K
from people_fit import unit


def along(points, ahead=(0, 0, 1.0), turn=1):
    """rays square to a line: v by its length; th = 0 looks to `ahead`, + to its left (turn = −1: a line that runs up)"""
    P = np.asarray(points, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    C_ = K.curve(s / s[-1], P)
    fine = np.linspace(0, 1, 241)
    at = C_(fine)
    T = unit(np.gradient(at, axis=0))
    a = np.asarray(ahead, float)
    a = np.broadcast_to(a, T.shape) if a.ndim == 1 else K.curve(s / s[-1], a)(fine)
    Z = unit(a - T * np.sum(a * T, -1)[..., None])
    X = np.cross(Z, T) * turn

    def way(v, u, th=None):
        g = lambda A: np.stack([np.interp(v, fine, A[:, c]) for c in range(3)], -1)
        th = u * 2 * np.pi - np.pi if th is None else th
        return g(at), g(X) * np.sin(th)[..., None] + g(Z) * np.cos(th)[..., None]
    way.length = float(s[-1])
    return way
