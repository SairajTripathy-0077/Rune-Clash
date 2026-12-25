"""The player: a fire mage in a midnight coat."""
from figure import *

LOOK = {'coat': 0x2B2F6B, 'trim': 0xE8B04A, 'accent': 0xD1452F, 'glow': 0xFFA040, 'shine': 0xFFE2B0, 'points': 8, 'petals': 4, 'rays': 1.5, 'book': 'accent',
        'mouth': [(-0.021, 0.0665), (-0.008, 0.0645), (0.008, 0.0655), (0.023, 0.0725)]}


def dress(f):
    f.torso(); f.belt(); f.book(); f.coat(); f.legs(); f.sleeves(); f.cape(); f.clasps(); f.collar(); f.scarf()
    f.face(); f.eyes(); f.hair(); f.hat(); f.feather()
    f.hands(); f.shaft(); f.horn(-2.2, 2.9, 0.172, 0.043, 18, 7, 0.012); f.ribbon(); f.crystal()
    for d in (-1, 1):
        f.thorn([[-0.13, d * 0.1, 0.015], [-0.2, d * 0.15, 0.013], [-0.2, d * 0.21, 0.008], [-0.165, d * 0.235, 0.001]])
    f.thorn([[0.05, 0.17, 0.014], [0.075, 0.215, 0.01], [0.12, 0.24, 0.001]])
    f.thorn([[0.03, -0.17, 0.012], [0.05, -0.21, 0.009], [0.09, -0.23, 0.001]])
