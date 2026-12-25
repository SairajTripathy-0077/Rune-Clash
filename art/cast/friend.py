"""Whoever the player invites: a frost mage in wine red."""
from figure import *

LOOK = {'coat': 0x5B1F3A, 'trim': 0xBFD0E8, 'accent': 0x1F7D86, 'glow': 0x54E0FF}


def dress(f):
    f.torso(); f.belt(); f.book(); f.coat(); f.legs(); f.sleeves(); f.cape(points=True); f.clasps(); f.collar(0.02); f.scarf()
    f.face(); f.eyes(0.94, 0.02, 0.8, (0.188, 0.21, 0.222)); f.hair(-1); f.hat()
    f.hands(); f.shaft(); f.horn(-2.2, 2.9, 0.172, 0.043, 18, 7, 0.012); f.ribbon(); f.crystal()
    for a, r in ((-1.75, 0.09), (-1.05, 0.12), (1.0, 0.12), (1.75, 0.1), (2.35, 0.075)):
        y, z = -math.cos(a), math.sin(a)
        f.thorn([[y * 0.16, z * 0.16, 0.017], [y * (0.18 + r * 0.4), z * (0.18 + r * 0.4), 0.012], [y * (0.18 + r), z * (0.18 + r), 0.001]])
