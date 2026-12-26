"""Seeded procedural village generation (v2): distinct map archetypes, closed rivers, biomes, and residents."""

from __future__ import annotations

import copy
import hashlib
import random
from typing import Any

MAP_W = 80
MAP_H = 46

FIRST_NAMES = (
    "Adriana", "Alba", "Alejandro", "Alicia", "Álvaro", "Ana", "Antonio", "Beatriz", "Blanca", "Carlos",
    "Carmen", "Claudia", "Daniel", "David", "Elena", "Elisa", "Enrique", "Eva", "Fernando", "Gabriela",
    "Hugo", "Inés", "Irene", "Isabel", "Javier", "Jorge", "José", "Julia", "Laura", "Lucía", "Luis",
    "Manuel", "María", "Marta", "Mateo", "Miguel", "Natalia", "Nuria", "Pablo", "Paula", "Raquel",
    "Roberto", "Rocío", "Sergio", "Sofía", "Teresa", "Valeria", "Víctor",
)
SURNAMES = (
    "Aguilar", "Alonso", "Álvarez", "Benítez", "Blanco", "Cabrera", "Campos", "Castro", "Cortés",
    "Díaz", "Domínguez", "Fernández", "García", "Gil", "Gómez", "Herrera", "Jiménez", "López",
    "Marín", "Martín", "Medina", "Molina", "Moreno", "Navarro", "Ortega", "Pérez", "Ramírez",
    "Romero", "Ruiz", "Sánchez", "Santos", "Serrano", "Torres", "Vega", "Vidal",
)
ROLES = (
    "Panadera", "Carpintero", "Agricultora", "Comerciante",
    "Cantera", "Exploradora", "Herrero", "Pescadora", "Maestro Constructor", "Herborista",
)
SPRITES = ("woman", "hunter", "villager3", "noble", "villager1", "villager2", "villager4", "villager5", "princess", "monk")
NPC_COLORS = ("#38bdf8", "#f59e0b", "#34d399", "#fb7185", "#a78bfa", "#facc15", "#2dd4bf", "#f97316")

BIOMES: tuple[dict[str, Any], ...] = (
    {
        "id": "emerald_valley",
        "label": "Valle Esmeralda",
        "ground_tint": "rgba(22, 112, 78, 0.12)",
        "tree_mix": [48, 48, 0, 144],  # nature.png sx @ sy=288 (oak, oak, cherry, golden)
        "season": "spring",
    },
    {
        "id": "cherry_blossom",
        "label": "Valle de los Cerezos",
        "ground_tint": "rgba(228, 105, 152, 0.11)",
        "tree_mix": [0, 0, 48, 0],
        "season": "cherry",
    },
    {
        "id": "golden_autumn",
        "label": "Bosque Ámbar",
        "ground_tint": "rgba(184, 112, 22, 0.15)",
        "tree_mix": [144, 144, 48, 144],
        "season": "autumn",
    },
    {
        "id": "sunlit_meadow",
        "label": "Pradera Dorada",
        "ground_tint": "rgba(116, 148, 34, 0.14)",
        "tree_mix": [144, 48, 0, 144],
        "season": "summer",
    },
    {
        "id": "alpine_springs",
        "label": "Ribera Cristalina",
        "ground_tint": "rgba(36, 128, 168, 0.13)",
        "tree_mix": [48, 48, 48, 0],
        "season": "spring",
    },
)


def clamp_val(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _carve_road(x0: float, y0: float, x1: float, y1: float, horizontal_first: bool = True) -> list[list[int]]:
    """Return 2-tile-wide axis-aligned dirt road rectangles connecting (x0, y0) to (x1, y1)."""
    ix0 = int(clamp_val(round(x0), 2, MAP_W - 4))
    iy0 = int(clamp_val(round(y0), 2, MAP_H - 4))
    ix1 = int(clamp_val(round(x1), 2, MAP_W - 4))
    iy1 = int(clamp_val(round(y1), 2, MAP_H - 4))
    rects: list[list[int]] = []
    if horizontal_first:
        lx, hx = min(ix0, ix1), max(ix0, ix1)
        rects.append([lx, iy0, hx, min(MAP_H - 3, iy0 + 1)])
        ly, hy = min(iy0, iy1), max(iy0, iy1)
        rects.append([ix1, ly, min(MAP_W - 3, ix1 + 1), hy])
    else:
        ly, hy = min(iy0, iy1), max(iy0, iy1)
        rects.append([ix0, ly, min(MAP_W - 3, ix0 + 1), hy])
        lx, hx = min(ix0, ix1), max(ix0, ix1)
        rects.append([lx, iy1, hx, min(MAP_H - 3, iy1 + 1)])
    return rects


def _round_lake(cx: int, cy: int, rx: int, ry: int) -> list[list[int]]:
    """Create a 2-rect rounded pixel lake safely inside map margins [4..75, 3..41]."""
    x0 = max(4, cx - rx)
    x1 = min(MAP_W - 5, cx + rx)
    y0 = max(3, cy - ry)
    y1 = min(MAP_H - 5, cy + ry)
    out = [[x0, y0 + 1, x1, max(y0 + 1, y1 - 1)]]
    if x1 - x0 >= 2:
        out.append([x0 + 1, y0, x1 - 1, y1])
    return out


def build_classic_layout() -> dict[str, Any]:
    """Return the canonical layout preserving unseeded legacy saves."""
    tile_nodes = {
        "hub":           [19.5, 10.8],
        "portal":        [21.2, 8.8],
        "well":          [16.2, 10.6],
        "west":          [12.5, 10.6],
        "house1":        [12.6, 6.6],
        "forest":        [7.2, 6.6],
        "farm":          [11.5, 15.0],
        "windmill":      [6.6, 15.2],
        "market":        [19.2, 15.4],
        "tower":         [18.5, 6.8],
        "east":          [24.0, 10.6],
        "house2":        [23.5, 6.6],
        "workshop":      [24.8, 14.8],
        "dock":          [26.4, 18.4],
        "torii":         [15.2, 19.6],
        "wonder":        [37.0, 18.0],
        "bridge":        [29.5, 10.6],
        "quarry":        [33.8, 8.8],
        "east_village":  [52.0, 10.6],
        "south_village": [19.5, 32.0],
    }
    sites = {
        "house1":         [11.0, 3.0],
        "oven":           [15.2, 3.8],
        "table":          [14.8, 5.8],
        "portal":         [20.2, 6.6],
        "plaza_rect":     [17, 9, 21, 12],
        "campfire":       [19.5, 10.3],
        "farm":           [8.4, 15.0],
        "well":           [15.8, 8.2],
        "market":         [16.1, 13.8],
        "house2":         [21.5, 3.0],
        "windmill":       [3.5, 11.8],
        "workshop":       [23.0, 11.4],
        "watermill":      [27.0, 12.2],
        "tower":          [17.0, 1.2],
        "dock":           [25.6, 17.8],
        "boat":           [30.0, 19.0],
        "torii":          [13.8, 18.2],
        "wonder":         [35.5, 14.8],
        "bridge":         [28, 9],
        "bridge_dir":     "h",
        "waterfall":      [28, 0],
        "quarry":         [33.0, 2.2],
        "east_village":   [49.0, 6.0],
        "south_village":  [17.0, 27.0],
        "east_bakery":    [58.0, 5.0],
        "south_farm":     [25.0, 29.0],
        "east_market":    [48.0, 13.0],
        "south_workshop": [10.0, 27.0],
    }
    trees = [
        {"tx": 3.2, "ty": 2.8, "sx": 48},
        {"tx": 6.6, "ty": 2.0, "sx": 0},
        {"tx": 1.6, "ty": 5.0, "sx": 48},
        {"tx": 4.8, "ty": 7.8, "sx": 144},
    ]
    rocks = [
        {"tx": 32.4, "ty": 5.8, "sx": 112, "sy": 224},
        {"tx": 34.8, "ty": 5.6, "sx": 112, "sy": 256},
        {"tx": 36.4, "ty": 7.8, "sx": 112, "sy": 224},
        {"tx": 31.0, "ty": 8.2, "sx": 112, "sy": 256},
    ]
    water_rects = [
        [28, 0, 30, 16],
        [27, 16, 33, 20],
        [28, 21, 32, 22],
        [58, 24, 66, 29],
        [60, 23, 64, 30],
        [5, 37, 10, 40],
        [6, 36, 9, 41],
    ]
    base_roads = [
        [11, 10, 27, 11],
        [31, 9, 34, 10],
        [33, 8, 34, 9],
        [12, 6, 13, 10],
        [6, 6, 12, 7],
        [14, 6, 17, 6],
        [20, 8, 21, 9],
        [34, 9, 52, 11],
        [19, 16, 20, 32],
        [49, 9, 55, 13],
        [17, 29, 23, 33],
    ]
    unlock_roads = {
        "farm":     [[11, 12, 12, 15]],
        "windmill": [[6, 14, 10, 15]],
        "market":   [[18, 13, 20, 16]],
        "house2":   [[23, 6, 24, 9]],
        "workshop": [[24, 12, 25, 15]],
        "tower":    [[18, 6, 19, 8]],
        "dock":     [[24, 15, 26, 18]],
        "torii":    [[15, 18, 19, 19]],
        "wonder":   [[33, 11, 37, 18]],
    }
    groves = [
        [42, 2], [45, 1], [66, 2], [69, 4], [72, 2], [74, 14], [70, 18],
        [43, 20], [46, 22], [50, 20], [72, 27], [74, 31], [68, 34], [57, 34],
        [54, 38], [49, 40], [38, 28], [35, 32], [31, 36], [28, 39], [2, 26],
        [5, 28], [2, 32], [14, 37], [17, 40], [23, 38], [39, 39], [64, 40],
    ]
    work_stations = {
        "chop": [[5.4, 5.2, 2], [7.8, 5.0, 1], [4.0, 7.0, 2], [6.0, 8.2, 0]],
        "mine": [[33.2, 7.8, 1], [35.4, 7.6, 1], [35.8, 9.0, 3], [32.6, 9.2, 2]],
        "farm": [[9.6, 15.6, 0], [11.4, 16.2, 3], [13.0, 15.6, 2], [10.4, 17.0, 1]],
        "fish": [[26.6, 18.2, 3], [26.6, 18.9, 3], [26.2, 17.8, 3], [26.2, 19.2, 3]],
        "eat":  [[15.3, 6.0, 0], [16.3, 6.0, 0], [17.2, 6.0, 2], [14.6, 6.5, 3]],
        "sleep_house1": [[10.3, 5.5, 0], [10.3, 6.5, 0], [11.4, 6.3, 0], [13.8, 6.3, 0]],
        "sleep_house2": [[21.4, 6.3, 0], [22.5, 6.5, 0], [24.6, 6.5, 0], [25.6, 6.3, 0]],
        "trade": [[17.6, 15.8, 1], [20.8, 15.8, 1], [19.2, 16.4, 0], [18.4, 16.2, 3]],
        "chat":  [[18.7, 10.7, 3], [20.3, 10.7, 2], [19.1, 11.5, 3], [20.0, 11.5, 2]],
    }
    return ensure_expansion_sites({
        "version": 2,
        "mode": "classic",
        "archetype": "classic_valley",
        "archetype_label": "Valle Clásico",
        "biome": BIOMES[0]["id"],
        "biome_label": BIOMES[0]["label"],
        "tree_mix": BIOMES[0]["tree_mix"],
        "tile_nodes": tile_nodes,
        "sites": sites,
        "trees": trees,
        "rocks": rocks,
        "water_rects": water_rects,
        "base_roads": base_roads,
        "unlock_roads": unlock_roads,
        "groves": groves,
        "work_stations": work_stations,
    })


ARCHETYPES: tuple[tuple[str, str], ...] = (
    ("gran_lago_central", "Gran Lago Central"),
    ("rio_transversal", "Río Transversal"),
    ("lagos_gemelos", "Cuenca de Lagos Gemelos"),
    ("canon_serpenteante", "Meandro y Bahía Interior"),
    ("peninsula_herradura", "Península de la Herradura"),
)


def build_procedural_layout(seed: str) -> dict[str, Any]:
    """Generate a radically distinct, closed-shoreline 80x46 procedural village layout (v2)."""
    digest = hashlib.sha256(f"world-v2::{seed}".encode("utf-8")).digest()
    rng = random.Random(int.from_bytes(digest[:16], "big"))

    arch_idx = digest[0] % len(ARCHETYPES)
    biome_idx = digest[5] % len(BIOMES)
    arch_id, arch_label = ARCHETYPES[arch_idx]
    biome = BIOMES[biome_idx]
    tree_mix = list(biome["tree_mix"])
    mirror = bool(digest[2] & 1)

    def mx(x: float, width: float = 0.0) -> float:
        return round(MAP_W - x - width, 1) if mirror else round(x, 1)

    def mx_rect(x0: int, y0: int, x1: int, y1: int) -> list[int]:
        cx0 = max(4, min(MAP_W - 5, x0))
        cx1 = max(4, min(MAP_W - 5, x1))
        cy0 = max(2, min(MAP_H - 5, y0))
        cy1 = max(2, min(MAP_H - 5, y1))
        if not mirror:
            return [min(cx0, cx1), min(cy0, cy1), max(cx0, cx1), max(cy0, cy1)]
        rx0 = MAP_W - 1 - max(cx0, cx1)
        rx1 = MAP_W - 1 - min(cx0, cx1)
        return [rx0, min(cy0, cy1), rx1, max(cy0, cy1)]

    raw_water: list[list[int]] = []
    bridge_dir = "h"
    extra_bridges_raw: list[tuple[int, int, str]] = []

    if arch_id == "gran_lago_central":
        # Giant emerald caldera lake in the center of the map, fed by an inland cliff spring!
        cx = 39 + rng.randint(-2, 2)
        cy = 23 + rng.randint(-1, 2)
        raw_water.append([cx - 1, 3, cx + 1, cy - 5])  # inland headwater cascade (y=3..18)
        raw_water.extend(_round_lake(cx, cy, 8, 6))    # wide central lake (17x13 tiles!)
        raw_water.extend(_round_lake(66 + rng.randint(-2, 2), 34 + rng.randint(-2, 2), 4, 3))
        raw_water.extend(_round_lake(10 + rng.randint(-1, 2), 36 + rng.randint(-1, 1), 3, 2))

        wf_raw = (cx - 1, 2)
        bridge_y = 10 + rng.randint(-1, 1)
        bridge_raw_x = cx - 1
        boat_raw = (cx + 1.0, cy + 1.0)
        dock_raw = (cx - 8.2, cy + 0.5)
        watermill_raw = (cx - 3.2, bridge_y + 3.0)

        hub_x, hub_y = 19.5 + rng.uniform(-1.5, 1.5), 18.5 + rng.uniform(-1.5, 1.5)
        raw_nodes = {
            "hub":           (hub_x, hub_y),
            "portal":        (hub_x + 2.5, hub_y - 2.3),
            "well":          (hub_x - 3.2, hub_y - 0.2),
            "west":          (hub_x - 6.8, hub_y - 0.2),
            "house1":        (hub_x - 5.5, hub_y - 6.0),
            "forest":        (7.2, hub_y - 6.2),
            "farm":          (hub_x - 7.0, hub_y + 6.2),
            "windmill":      (6.4, hub_y + 6.5),
            "market":        (hub_x + 0.2, hub_y + 5.8),
            "tower":         (hub_x - 0.8, hub_y - 5.6),
            "east":          (cx - 5.5, bridge_y + 1.4),
            "house2":        (cx - 8.0, bridge_y - 3.0),
            "workshop":      (cx - 9.8, cy - 2.2),
            "dock":          dock_raw,
            "torii":         (hub_x + 1.5, hub_y + 11.5),
            "wonder":        (cx + 12.5, cy + 1.5),
            "bridge":        (cx + 0.5, bridge_y + 1.4),
            "quarry":        (cx + 7.5, bridge_y - 0.6),
            "east_village":  (61.5, 12.5),
            "south_village": (20.5, 36.2),
        }

    elif arch_id == "rio_transversal":
        # Winding HORIZONTAL river West -> East across mid-map into an enclosed delta lagoon!
        bridge_dir = "v"
        ry = 21 + rng.randint(-1, 1)
        bx = 34 + rng.randint(-2, 3)
        raw_water.extend(_round_lake(10, ry, 4, 3))                  # western spring pond
        raw_water.append([13, ry - 1, bx + 4, ry + 1])               # west-center river channel
        raw_water.append([bx + 3, ry, 54, ry + 2])                   # gentle bend east
        raw_water.extend(_round_lake(59, ry + 1, 7, 5))              # lush eastern delta lagoon!
        raw_water.extend(_round_lake(15, 36, 4, 3))                  # southern meadow pond

        wf_raw = (9, ry - 3)
        bridge_raw_x = bx
        bridge_y = ry - 1
        boat_raw = (58.5, ry + 1.2)
        dock_raw = (51.6, ry - 2.6)
        watermill_raw = (21.5, ry - 3.2)
        hub_x, hub_y = 35.0 + rng.uniform(-1.5, 1.5), 11.2 + rng.uniform(-0.8, 0.8)
        extra_bridges_raw = [(26, ry - 1, "v")]
        raw_nodes = {
            "hub":           (hub_x, hub_y),
            "portal":        (hub_x + 3.2, hub_y - 2.0),
            "well":          (hub_x - 3.4, hub_y - 0.2),
            "west":          (hub_x - 8.5, hub_y - 0.2),
            "house1":        (hub_x - 8.2, hub_y - 4.4),
            "forest":        (13.5, 7.6),
            "farm":          (20.5, 14.5),
            "windmill":      (13.5, 14.2),
            "market":        (hub_x + 7.5, hub_y + 0.6),
            "tower":         (hub_x - 1.0, 6.2),
            "east":          (bx + 1.4, ry - 4.2),
            "house2":        (hub_x + 9.0, 7.2),
            "workshop":      (46.5, 14.6),
            "dock":          dock_raw,
            "torii":         (64.0, 10.8),
            "wonder":        (48.0, 33.5),
            "bridge":        (bx + 1.4, ry + 0.5),
            "quarry":        (bx + 1.5, ry + 7.5),
            "east_village":  (60.5, 35.5),
            "south_village": (18.0, 33.5),
        }

    elif arch_id == "lagos_gemelos":
        # Diagonal Twin Lakes (Upper-West & Lower-Center-East) linked by stepped cascades; heartland in SW meadow!
        raw_water.extend(_round_lake(18, 11, 6, 4))                  # NW highland lake
        raw_water.append([23, 11, 33, 13])                           # upper canal
        raw_water.append([31, 12, 33, 24])                           # central waterfall gorge
        raw_water.extend(_round_lake(40, 26, 8, 5))                  # lower emerald lagoon
        raw_water.extend(_round_lake(67, 11, 4, 3))                  # NE crystal tarn

        wf_raw = (17, 6)
        bridge_raw_x = 31
        bridge_y = 17
        boat_raw = (40.5, 26.5)
        dock_raw = (32.0, 26.8)
        watermill_raw = (28.8, 14.0)

        hub_x, hub_y = 18.5 + rng.uniform(-1.2, 1.2), 28.5 + rng.uniform(-1.0, 1.0)
        raw_nodes = {
            "hub":           (hub_x, hub_y),
            "portal":        (hub_x + 2.6, hub_y - 2.2),
            "well":          (hub_x - 3.2, hub_y - 0.2),
            "west":          (11.5, hub_y - 0.2),
            "house1":        (11.8, 22.5),
            "forest":        (6.8, 21.5),
            "farm":          (10.8, 35.2),
            "windmill":      (5.8, 35.5),
            "market":        (hub_x + 0.5, 35.4),
            "tower":         (hub_x - 1.5, 22.2),
            "east":          (26.5, 20.0),
            "house2":        (25.2, 24.5),
            "workshop":      (27.2, 29.8),
            "dock":          dock_raw,
            "torii":         (8.5, 13.0),
            "wonder":        (53.0, 23.0),
            "bridge":        (32.5, 18.4),
            "quarry":        (39.5, 14.0),
            "east_village":  (56.5, 13.5),
            "south_village": (21.5, 37.0),
        }

    elif arch_id == "peninsula_herradura":
        # Dramatic U-shaped Crescent Lagoon cradling the village on a central green peninsula with TWO bridges!
        raw_water.append([22, 9, 24, 28])                            # West arm
        raw_water.append([22, 27, 54, 29])                           # Southern crescent channel (3 tiles tall for south bridge!)
        raw_water.append([52, 11, 54, 28])                           # East arm
        raw_water.extend(_round_lake(45, 28, 5, 4))                  # Widened southeastern harbor lagoon
        raw_water.extend(_round_lake(10, 36, 4, 3))                  # SW outer pond

        wf_raw = (22, 8)
        bridge_raw_x = 52
        bridge_y = 16
        extra_bridges_raw = [(33, 27, "v")]
        boat_raw = (45.0, 28.5)
        dock_raw = (44.5, 23.6)
        watermill_raw = (24.6, 18.0)

        hub_x, hub_y = 38.5 + rng.uniform(-0.8, 0.8), 16.5 + rng.uniform(-0.6, 0.6)
        raw_nodes = {
            "hub":           (hub_x, hub_y),
            "portal":        (hub_x + 2.6, hub_y - 2.2),
            "well":          (hub_x - 3.2, hub_y - 0.2),
            "west":          (31.8, hub_y - 0.2),
            "house1":        (32.2, 11.0),
            "forest":        (30.8, 6.6),
            "farm":          (31.5, 21.2),
            "windmill":      (27.6, 21.6),
            "market":        (hub_x + 0.5, 21.4),
            "tower":         (hub_x - 0.6, 10.6),
            "east":          (46.8, 17.2),
            "house2":        (45.8, 11.4),
            "workshop":      (46.2, 21.8),
            "dock":          dock_raw,
            "torii":         (27.8, 14.2),
            "wonder":        (64.5, 26.5),
            "bridge":        (53.5, 17.4),
            "quarry":        (61.0, 13.0),
            "east_village":  (64.0, 36.0),
            "south_village": (31.5, 36.8),
        }

    else:
        # "canon_serpenteante": S-curve canyon stream from inland cliff ending in a closed southern bay!
        rx0 = 28 + rng.randint(-2, 2)
        rx1 = rx0 + rng.choice([-4, 4])
        raw_water.append([rx0, 3, rx0 + 2, 15])
        raw_water.append([min(rx0, rx1), 14, max(rx0 + 2, rx1 + 2), 16])
        raw_water.append([rx1, 15, rx1 + 2, 26])
        raw_water.extend(_round_lake(rx1 + 1, 29, 7, 5))             # Closed inland bay (ends at y=34, 11 tiles inside border!)
        raw_water.extend(_round_lake(64, 13, 5, 3))                  # NE lake
        raw_water.extend(_round_lake(62, 34, 4, 3))                  # SE lake

        wf_raw = (rx0, 2)
        bridge_raw_x = rx0
        bridge_y = 9
        boat_raw = (rx1 + 1.2, 29.0)
        dock_raw = (rx1 - 6.2, 28.5)
        watermill_raw = (rx0 - 2.2, 11.8)

        hub_x, hub_y = 16.5 + rng.uniform(-1.0, 1.2), 12.5 + rng.uniform(-1.0, 1.5)
        raw_nodes = {
            "hub":           (hub_x, hub_y),
            "portal":        (hub_x + 2.4, hub_y - 2.2),
            "well":          (hub_x - 3.0, hub_y - 0.2),
            "west":          (10.5, hub_y - 0.2),
            "house1":        (11.0, 7.6),
            "forest":        (6.4, 7.2),
            "farm":          (10.8, 18.2),
            "windmill":      (5.8, 18.6),
            "market":        (hub_x + 0.4, 18.4),
            "tower":         (hub_x - 1.0, 7.2),
            "east":          (rx0 - 4.0, 10.4),
            "house2":        (rx0 - 4.8, 6.8),
            "workshop":      (rx1 - 5.2, 21.5),
            "dock":          dock_raw,
            "torii":         (14.5, 25.0),
            "wonder":        (48.0, 23.5),
            "bridge":        (rx0 + 1.5, 10.4),
            "quarry":        (rx0 + 8.0, 8.8),
            "east_village":  (52.5, 11.5),
            "south_village": (18.5, 34.8),
        }

    water_rects = [mx_rect(*r) for r in raw_water]
    tile_nodes = {
        k: [round(clamp_val(mx(vx), 4.5, MAP_W - 5.5), 1), round(clamp_val(vy, 4.5, MAP_H - 5.5), 1)]
        for k, (vx, vy) in raw_nodes.items()
    }

    hx_i, hy_i = int(round(tile_nodes["hub"][0])), int(round(tile_nodes["hub"][1]))
    plaza_rect = [hx_i - 2, hy_i - 2, hx_i + 2, hy_i + 1]

    bridge_left_x = int(MAP_W - (bridge_raw_x + 3)) if mirror else int(bridge_raw_x)
    extra_bridges = [
        [int(MAP_W - (ebx + 3)) if mirror else int(ebx), int(eby), ebdir]
        for ebx, eby, ebdir in extra_bridges_raw
    ]
    wf_left_x = int(MAP_W - (wf_raw[0] + 3)) if mirror else int(wf_raw[0])
    boat_x = mx(boat_raw[0], 2.0)
    watermill_x = mx(watermill_raw[0], 2.0)

    h1x, h1y = tile_nodes["house1"]
    fmx, fmy = tile_nodes["farm"]
    mkx, mky = tile_nodes["market"]
    h2x, h2y = tile_nodes["house2"]
    wmx, wmy = tile_nodes["windmill"]
    wsx, wsy = tile_nodes["workshop"]
    twx, twy = tile_nodes["tower"]
    qrx, qry = tile_nodes["quarry"]
    evx, evy = tile_nodes["east_village"]
    svx, svy = tile_nodes["south_village"]
    ptx, pty = tile_nodes["portal"]
    dkx, dky = tile_nodes["dock"]
    trx, try_ = tile_nodes["torii"]
    wdx, wdy = tile_nodes["wonder"]

    ev_bak_dx = -8.5 if evx > MAP_W - 14 else (5.5 if not mirror else -8.5)
    sv_frm_dx = -7.5 if svx > MAP_W - 14 else 5.5
    sv_wrk_dx = 6.0 if svx < 13 else -7.5

    sites = {
        "house1":         [round(clamp_val(h1x - 1.8, 2.0, MAP_W - 7.0), 1), round(clamp_val(h1y - 3.4, 1.5, MAP_H - 6.0), 1)],
        "oven":           [round(clamp_val(h1x + 2.4, 2.0, MAP_W - 5.0), 1), round(clamp_val(h1y - 2.6, 1.8, MAP_H - 5.0), 1)],
        "table":          [round(clamp_val(h1x + 2.0, 2.0, MAP_W - 6.0), 1), round(clamp_val(h1y - 0.6, 2.5, MAP_H - 5.0), 1)],
        "portal":         [round(clamp_val(ptx - 1.4, 2.0, MAP_W - 7.0), 1), round(clamp_val(pty - 2.2, 1.5, MAP_H - 6.0), 1)],
        "plaza_rect":     plaza_rect,
        "campfire":       [round(tile_nodes["hub"][0], 1), round(tile_nodes["hub"][1] - 0.4, 1)],
        "farm":           [round(clamp_val(fmx - 2.6, 2.0, MAP_W - 8.5), 1), round(clamp_val(fmy - 0.4, 2.0, MAP_H - 6.0), 1)],
        "well":           [round(tile_nodes["well"][0] - 0.4, 1), round(tile_nodes["well"][1] - 2.2, 1)],
        "market":         [round(clamp_val(mkx - 3.0, 2.0, MAP_W - 9.0), 1), round(clamp_val(mky - 1.6, 2.0, MAP_H - 6.0), 1)],
        "house2":         [round(clamp_val(h2x - 2.0, 2.0, MAP_W - 7.0), 1), round(clamp_val(h2y - 3.4, 1.5, MAP_H - 6.0), 1)],
        "windmill":       [round(clamp_val(wmx - 1.8, 1.5, MAP_W - 6.0), 1), round(clamp_val(wmy - 3.2, 1.5, MAP_H - 6.0), 1)],
        "workshop":       [round(clamp_val(wsx - 2.0, 2.0, MAP_W - 7.0), 1), round(clamp_val(wsy - 3.2, 1.5, MAP_H - 6.0), 1)],
        "watermill":      [round(watermill_x, 1), round(watermill_raw[1], 1)],
        "tower":          [round(clamp_val(twx - 1.5, 2.0, MAP_W - 6.0), 1), round(clamp_val(twy - 5.0, 1.0, MAP_H - 7.0), 1)],
        "dock":           [round(dkx - 0.8, 1), round(dky - 0.6, 1)],
        "boat":           [round(boat_x, 1), round(boat_raw[1], 1)],
        "torii":          [round(clamp_val(trx - 1.4, 2.0, MAP_W - 6.0), 1), round(clamp_val(try_ - 1.6, 2.0, MAP_H - 5.0), 1)],
        "wonder":         [round(clamp_val(wdx - 1.5, 2.0, MAP_W - 7.0), 1), round(clamp_val(wdy - 3.2, 2.0, MAP_H - 6.0), 1)],
        "bridge":         [bridge_left_x, int(bridge_y)],
        "bridge_dir":     bridge_dir,
        "extra_bridges":  extra_bridges,
        "waterfall":      [wf_left_x, int(wf_raw[1])],
        "quarry":         [round(clamp_val(qrx - 1.2, 2.0, MAP_W - 7.0), 1), round(clamp_val(qry - 5.2, 1.2, MAP_H - 7.0), 1)],
        "east_village":   [round(clamp_val(evx - 3.0, 3.0, MAP_W - 10.0), 1), round(clamp_val(evy - 4.2, 2.0, MAP_H - 7.0), 1)],
        "south_village":  [round(clamp_val(svx - 3.0, 3.0, MAP_W - 10.0), 1), round(clamp_val(svy - 4.2, 2.0, MAP_H - 7.0), 1)],
        "east_bakery":    [round(clamp_val(evx + ev_bak_dx, 2.5, MAP_W - 8.0), 1), round(clamp_val(evy - 4.6, 2.0, MAP_H - 7.0), 1)],
        "south_farm":     [round(clamp_val(svx + sv_frm_dx, 2.5, MAP_W - 8.0), 1), round(clamp_val(svy - 2.4, 2.0, MAP_H - 7.0), 1)],
        "east_market":    [round(clamp_val(evx - 3.2, 2.5, MAP_W - 9.0), 1), round(clamp_val(evy + 2.2, 2.0, MAP_H - 5.5), 1)],
        "south_workshop": [round(clamp_val(svx + sv_wrk_dx, 2.5, MAP_W - 8.0), 1), round(clamp_val(svy - 4.0, 2.0, MAP_H - 7.0), 1)],
    }

    fx, fy = tile_nodes["forest"]
    trees = [
        {"tx": round(clamp_val(fx - 3.2, 1.5, MAP_W - 5.0), 1), "ty": round(clamp_val(fy - 3.4, 1.2, MAP_H - 6.0), 1), "sx": tree_mix[0]},
        {"tx": round(clamp_val(fx - 0.2, 1.5, MAP_W - 5.0), 1), "ty": round(clamp_val(fy - 3.8, 1.2, MAP_H - 6.0), 1), "sx": tree_mix[1]},
        {"tx": round(clamp_val(fx - 4.2, 1.5, MAP_W - 5.0), 1), "ty": round(clamp_val(fy - 1.0, 1.5, MAP_H - 5.5), 1), "sx": tree_mix[2]},
        {"tx": round(clamp_val(fx - 1.6, 1.5, MAP_W - 5.0), 1), "ty": round(clamp_val(fy + 1.0, 1.5, MAP_H - 5.5), 1), "sx": tree_mix[3]},
    ]
    rocks = [
        {"tx": round(clamp_val(qrx - 1.6, 2.0, MAP_W - 5.0), 1), "ty": round(clamp_val(qry - 2.4, 1.5, MAP_H - 5.0), 1), "sx": 112, "sy": 224},
        {"tx": round(clamp_val(qrx + 1.0, 2.0, MAP_W - 5.0), 1), "ty": round(clamp_val(qry - 2.6, 1.5, MAP_H - 5.0), 1), "sx": 112, "sy": 256},
        {"tx": round(clamp_val(qrx + 2.2, 2.0, MAP_W - 5.0), 1), "ty": round(clamp_val(qry - 0.5, 1.5, MAP_H - 5.0), 1), "sx": 112, "sy": 224},
        {"tx": round(clamp_val(qrx - 2.4, 2.0, MAP_W - 5.0), 1), "ty": round(clamp_val(qry - 0.3, 1.5, MAP_H - 5.0), 1), "sx": 112, "sy": 256},
    ]

    # Carve organic roads matching the graph edges
    hf_bridge = bridge_dir == "h"
    base_edges = [
        ("hub", "well", True),
        ("well", "west", True),
        ("west", "house1", False),
        ("house1", "forest", True),
        ("hub", "portal", False),
        ("hub", "east", hf_bridge),
        ("east", "bridge", hf_bridge),
        ("bridge", "quarry", hf_bridge),
        ("quarry", "east_village", True),
        ("hub", "south_village", False),
    ]
    base_roads: list[list[int]] = []
    for a, b, hf in base_edges:
        base_roads.extend(_carve_road(*tile_nodes[a], *tile_nodes[b], horizontal_first=hf))
    base_roads.append([int(evx) - 3, int(evy) - 1, int(evx) + 3, int(evy) + 2])
    base_roads.append([int(svx) - 3, int(svy) - 2, int(svx) + 3, int(svy) + 1])
    base_roads.append([int(sites["house1"][0]), int(h1y) - 1, int(sites["house1"][0]) + 4, int(h1y)])

    unlock_roads = {
        "farm":     _carve_road(*tile_nodes["west"], *tile_nodes["farm"], horizontal_first=False),
        "windmill": _carve_road(*tile_nodes["farm"], *tile_nodes["windmill"], horizontal_first=True),
        "market":   _carve_road(*tile_nodes["hub"], *tile_nodes["market"], horizontal_first=False),
        "house2":   _carve_road(*tile_nodes["east"], *tile_nodes["house2"], horizontal_first=False),
        "workshop": _carve_road(*tile_nodes["east"], *tile_nodes["workshop"], horizontal_first=False),
        "tower":    _carve_road(*tile_nodes["hub"], *tile_nodes["tower"], horizontal_first=False),
        "dock":     _carve_road(*tile_nodes["workshop"], *tile_nodes["dock"], horizontal_first=True),
        "torii":    _carve_road(*tile_nodes["farm"], *tile_nodes["torii"], horizontal_first=False),
        "wonder":   _carve_road(*tile_nodes["quarry"], *tile_nodes["wonder"], horizontal_first=False),
    }

    # Scatter lush perimeter and valley groves avoiding water and districts
    occupied = list(tile_nodes.values())
    groves: list[list[int]] = []
    for _ in range(130):
        gx = rng.randint(2, MAP_W - 5)
        gy = rng.randint(2, MAP_H - 5)
        if any(r[0] - 2 <= gx <= r[2] + 2 and r[1] - 2 <= gy <= r[3] + 2 for r in water_rects):
            continue
        if any(abs(gx - ox) < 6.4 and abs(gy - oy) < 5.4 for ox, oy in occupied):
            continue
        if any(abs(gx - ox) < 3.2 and abs(gy - oy) < 3.2 for ox, oy in groves):
            continue
        groves.append([gx, gy])
        if len(groves) >= 34:
            break

    dock_dir = 0 if arch_id in ("rio_transversal", "peninsula_herradura") else (2 if boat_x < dkx else 3)
    work_stations = {
        "chop": [
            [round(trees[0]["tx"] + 2.0, 1), round(trees[0]["ty"] + 2.2, 1), 2],
            [round(trees[1]["tx"] + 1.2, 1), round(trees[1]["ty"] + 2.8, 1), 1],
            [round(trees[2]["tx"] + 2.2, 1), round(trees[2]["ty"] + 2.0, 1), 2],
            [round(trees[3]["tx"] + 1.2, 1), round(trees[3]["ty"] + 0.6, 1), 0],
        ],
        "mine": [
            [round(rocks[0]["tx"] + 0.8, 1), round(rocks[0]["ty"] + 2.0, 1), 1],
            [round(rocks[1]["tx"] + 0.8, 1), round(rocks[1]["ty"] + 2.0, 1), 1],
            [round(rocks[2]["tx"] - 0.4, 1), round(rocks[2]["ty"] + 1.2, 1), 3],
            [round(rocks[3]["tx"] + 1.8, 1), round(rocks[3]["ty"] + 1.2, 1), 2],
        ],
        "farm": [
            [round(sites["farm"][0] + 1.2, 1), round(sites["farm"][1] + 0.8, 1), 0],
            [round(sites["farm"][0] + 2.8, 1), round(sites["farm"][1] + 1.3, 1), 3],
            [round(sites["farm"][0] + 4.2, 1), round(sites["farm"][1] + 0.8, 1), 2],
            [round(sites["farm"][0] + 2.0, 1), round(sites["farm"][1] + 2.1, 1), 1],
        ],
        "fish": [
            [round(dkx, 1), round(dky - 0.2, 1), dock_dir],
            [round(dkx, 1), round(dky + 0.5, 1), dock_dir],
            [round(dkx - 0.3, 1), round(dky - 0.6, 1), dock_dir],
            [round(dkx - 0.3, 1), round(dky + 0.9, 1), dock_dir],
        ],
        "eat": [
            [round(sites["table"][0] + 0.5, 1), round(sites["table"][1] + 0.3, 1), 0],
            [round(sites["table"][0] + 1.5, 1), round(sites["table"][1] + 0.3, 1), 0],
            [round(sites["table"][0] + 2.4, 1), round(sites["table"][1] + 0.3, 1), 2],
            [round(sites["table"][0] - 0.2, 1), round(sites["table"][1] + 0.7, 1), 3],
        ],
        "sleep_house1": [
            [round(sites["house1"][0] + 0.6, 1), round(sites["house1"][1] + 2.8, 1), 0],
            [round(sites["house1"][0] + 1.6, 1), round(sites["house1"][1] + 3.1, 1), 0],
            [round(sites["house1"][0] + 2.6, 1), round(sites["house1"][1] + 3.1, 1), 0],
            [round(sites["house1"][0] + 3.4, 1), round(sites["house1"][1] + 2.8, 1), 0],
        ],
        "sleep_house2": [
            [round(sites["house2"][0] + 0.6, 1), round(sites["house2"][1] + 2.8, 1), 0],
            [round(sites["house2"][0] + 1.6, 1), round(sites["house2"][1] + 3.1, 1), 0],
            [round(sites["house2"][0] + 2.6, 1), round(sites["house2"][1] + 3.1, 1), 0],
            [round(sites["house2"][0] + 3.4, 1), round(sites["house2"][1] + 2.8, 1), 0],
        ],
        "trade": [
            [round(mkx - 1.4, 1), round(mky + 0.4, 1), 1],
            [round(mkx + 1.6, 1), round(mky + 0.4, 1), 1],
            [round(mkx, 1), round(mky + 1.0, 1), 0],
            [round(mkx - 0.6, 1), round(mky + 0.8, 1), 3],
        ],
        "chat": [
            [round(tile_nodes["hub"][0] - 0.8, 1), round(tile_nodes["hub"][1] - 0.1, 1), 3],
            [round(tile_nodes["hub"][0] + 0.8, 1), round(tile_nodes["hub"][1] - 0.1, 1), 2],
            [round(tile_nodes["hub"][0] - 0.4, 1), round(tile_nodes["hub"][1] + 0.7, 1), 3],
            [round(tile_nodes["hub"][0] + 0.5, 1), round(tile_nodes["hub"][1] + 0.7, 1), 2],
        ],
    }

    return ensure_expansion_sites({
        "version": 2,
        "mode": "procedural",
        "archetype": arch_id,
        "archetype_label": arch_label,
        "biome": biome["id"],
        "biome_label": biome["label"],
        "tree_mix": tree_mix,
        "mirror": mirror,
        "tile_nodes": tile_nodes,
        "sites": sites,
        "trees": trees,
        "rocks": rocks,
        "water_rects": water_rects,
        "base_roads": base_roads,
        "unlock_roads": unlock_roads,
        "groves": groves,
        "work_stations": work_stations,
    })


def ensure_expansion_sites(layout: dict[str, Any]) -> dict[str, Any]:
    """Deterministically place late-era monuments and open-world frontier POIs on dry tiles."""
    sites = layout.get("sites")
    tn = layout.get("tile_nodes")
    if not isinstance(sites, dict) or not isinstance(tn, dict):
        return layout
    required = (
        "academy", "observatory", "airship_dock", "citadel", "astral_spire",
        "ruins", "crystal_cave", "ranger_camp", "forest_shrine",
    )
    if all(k in sites for k in required):
        return layout

    water_rects = layout.get("water_rects") or []
    existing_pts: list[tuple[float, float]] = []
    for k, v in sites.items():
        if isinstance(v, list) and len(v) == 2 and all(isinstance(c, (int, float)) for c in v):
            existing_pts.append((float(v[0]), float(v[1])))
    pr = sites.get("plaza_rect")
    if isinstance(pr, list) and len(pr) == 4:
        existing_pts.append(((pr[0] + pr[2]) * 0.5, (pr[1] + pr[3]) * 0.5))
    for rk in layout.get("rocks") or []:
        existing_pts.append((float(rk["tx"]), float(rk["ty"])))
    for tr in layout.get("trees") or []:
        existing_pts.append((float(tr["tx"]), float(tr["ty"])))

    def is_clear(tx: float, ty: float, w: float, h: float) -> bool:
        if tx < 2.5 or tx + w > MAP_W - 2.5 or ty < 2.0 or ty + h > MAP_H - 2.5:
            return False
        for x0, y0, x1, y1 in water_rects:
            if tx + w + 1.2 >= x0 and tx - 1.2 <= x1 and ty + h + 1.2 >= y0 and ty - 1.2 <= y1:
                return False
        cx, cy = tx + w * 0.5, ty + h * 0.5
        for ex, ey in existing_pts:
            if abs(cx - (ex + 2.0)) < 5.0 and abs(cy - (ey + 1.8)) < 4.5:
                return False
        return True

    specs: list[tuple[str, float, float, Any, str | None]] = [
        ("academy",       3.2, 3.2, tn.get("tower") or tn["hub"],        "tower"),
        ("observatory",   3.2, 3.2, tn.get("wonder") or tn["quarry"],    "wonder"),
        ("airship_dock",  3.2, 5.0, tn.get("east_village") or tn["hub"], "east_village"),
        ("citadel",       4.2, 5.5, tn.get("hub"),                       "hub"),
        ("astral_spire",  4.0, 4.2, tn.get("wonder") or tn["torii"],     "wonder"),
        # Open-World Wilderness Points of Interest (off-road adventure landmarks!)
        ("ruins",         3.2, 3.2, [69.0, 6.5],                         None),
        ("crystal_cave",  3.2, 3.2, [67.0, 36.0],                        None),
        ("ranger_camp",   3.2, 3.2, [7.5, 34.5],                         None),
        ("forest_shrine", 3.2, 3.2, [42.0, 37.5],                        None),
    ]
    offsets = [
        (0.0, 0.0), (-5.5, -1.5), (5.5, -1.5), (-5.5, 4.2), (5.5, 4.2), (0.0, -5.8), (0.0, 5.8),
        (-8.5, 0.5), (8.5, 0.5), (-8.5, -4.8), (8.5, -4.8), (-8.5, 5.5), (8.5, 5.5),
        (-12.0, 2.0), (12.0, 2.0), (-12.0, -4.0), (12.0, -4.0), (0.0, 9.5), (0.0, -9.0),
    ]
    unlock_roads = layout.setdefault("unlock_roads", {})
    for key, w, h, anchor, road_node in specs:
        if key in sites:
            continue
        ax, ay = float(anchor[0]), float(anchor[1])
        chosen: list[float] | None = None
        start_offsets = offsets if road_node is None else offsets[1:]
        for dx, dy in start_offsets:
            cand_x = round(ax + dx - w * 0.5, 1)
            cand_y = round(ay + dy - h * 0.5, 1)
            if is_clear(cand_x, cand_y, w, h):
                chosen = [cand_x, cand_y]
                break
        if chosen is None:
            for gy in range(4, MAP_H - 9, 4):
                for gx in range(5, MAP_W - 9, 5):
                    if is_clear(float(gx), float(gy), w, h):
                        chosen = [float(gx), float(gy)]
                        break
                if chosen is not None:
                    break
        if chosen is None:
            chosen = [round(clamp_val(ax + 4.0, 3.0, MAP_W - 8.0), 1), round(clamp_val(ay + 3.0, 2.5, MAP_H - 8.0), 1)]
        sites[key] = chosen
        existing_pts.append((chosen[0], chosen[1]))
        if road_node and key not in unlock_roads and road_node in tn:
            unlock_roads[key] = _carve_road(tn[road_node][0], tn[road_node][1], chosen[0] + w * 0.5, chosen[1] + h * 0.85, horizontal_first=True)

    # Clear ambient perimeter grove trees directly covering expansion monument pads
    new_pads = [sites[k] for k in required if isinstance(sites.get(k), list)]
    if isinstance(layout.get("groves"), list):
        layout["groves"] = [
            g for g in layout["groves"]
            if not any(abs(g[0] - p[0] - 1.5) < 3.6 and abs(g[1] - p[1] - 1.5) < 3.6 for p in new_pads)
        ]
    return layout


def resolve_world_layout(config: dict[str, Any]) -> dict[str, Any]:
    """Resolve explicit v2 layout, auto-upgrade v1 seeded configs to v2, or use classic valley layout."""
    seed = str(config.get("seed") or "").strip()
    existing = config.get("layout")
    if isinstance(existing, dict) and "tile_nodes" in existing:
        if existing.get("mode") == "classic" or existing.get("version") == 2:
            return ensure_expansion_sites(copy.deepcopy(existing))
    if seed:
        return build_procedural_layout(seed)
    return build_classic_layout()


def generate_world(template: dict[str, Any], world_id: str, name: str, seed: str) -> dict[str, Any]:
    """Return a new world with deterministic Spanish residents, biome palette, and v2 procedural map."""
    if not world_id.strip() or not name.strip() or not seed:
        raise ValueError("El identificador, nombre y semilla no pueden estar vacíos")
    world = copy.deepcopy(template)
    layout = build_procedural_layout(seed)
    biome = next((b for b in BIOMES if b["id"] == layout["biome"]), BIOMES[0])

    world.update(
        world_id=world_id,
        name=name,
        seed=seed,
        season=biome["season"],
        biome=biome["id"],
        layout=layout,
    )

    # Ensure 4 distinct first names AND 4 distinct surnames per village so residents are easy to follow!
    digest = hashlib.sha256(f"people-v2::{seed}".encode("utf-8")).digest()
    rng = random.Random(int.from_bytes(digest[:16], "big"))
    count = len(world["npcs"])
    firsts = rng.sample(FIRST_NAMES, count)
    lasts = rng.sample(SURNAMES, count)
    sprites = rng.sample(SPRITES, min(count, len(SPRITES)))
    roles = rng.sample(ROLES, min(count, len(ROLES)))
    colors = rng.sample(NPC_COLORS, min(count, len(NPC_COLORS)))

    for idx, npc in enumerate(world["npcs"]):
        npc["name"] = f"{firsts[idx]} {lasts[idx]}"
        npc["sprite"] = sprites[idx % len(sprites)]
        npc["role"] = roles[idx % len(roles)]
        npc["color"] = colors[idx % len(colors)]

    world.setdefault("palette", {})["ground_tint"] = biome["ground_tint"]
    return world
