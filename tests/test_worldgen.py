"""Seeded village creation must be repeatable and preserve its template."""

import copy
import json
import unittest
from pathlib import Path

from backend.main import NEIGHBORS, WorldStore, find_path
from backend.worldgen import generate_world, resolve_world_layout

ROOT = Path(__file__).resolve().parents[1]


class WorldGenerationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.template = json.loads((ROOT / "world.json").read_text(encoding="utf-8"))

    def test_seed_reproduces_names_and_world_configuration(self) -> None:
        original = copy.deepcopy(self.template)
        first = generate_world(self.template, "aldea-a", "Aldea A", "clase-1")
        second = generate_world(self.template, "aldea-a", "Aldea A", "clase-1")
        self.assertEqual(first, second)
        self.assertEqual(self.template, original)
        self.assertEqual(first["world_id"], "aldea-a")
        self.assertEqual(first["seed"], "clase-1")
        self.assertIn("ground_tint", first["palette"])
        self.assertIn("layout", first)
        self.assertEqual(first["layout"]["mode"], "procedural")
        self.assertEqual(len({npc["name"] for npc in first["npcs"]}), len(first["npcs"]))

    def test_different_seeds_produce_different_people(self) -> None:
        first = generate_world(self.template, "a", "A", "1")
        second = generate_world(self.template, "b", "B", "2")
        self.assertNotEqual([n["name"] for n in first["npcs"]], [n["name"] for n in second["npcs"]])
        self.assertEqual([n["id"] for n in first["npcs"]], [n["id"] for n in self.template["npcs"]])

    def test_different_seeds_generate_distinct_procedural_maps_and_valid_graph(self) -> None:
        seeds = ("edem-local-20261225", "edem-vm-20261225", "valencia-1", "pirineos-2", "costa-3", "bosque-4")
        worlds = [
            generate_world(self.template, f"w-{idx}", f"Mundo {idx}", seed)
            for idx, seed in enumerate(seeds)
        ]
        self.assertNotEqual(worlds[0]["layout"]["archetype"], worlds[1]["layout"]["archetype"])
        self.assertNotEqual(worlds[0]["layout"]["biome"], worlds[1]["layout"]["biome"])
        hubs = {tuple(w["layout"]["tile_nodes"]["hub"]) for w in worlds}
        archetypes = {w["layout"]["archetype"] for w in worlds}
        self.assertGreater(len(hubs), 3)
        self.assertGreater(len(archetypes), 2)

        for world_cfg in worlds:
            store = WorldStore(world_cfg)
            snap = store.snapshot()
            layout = snap["world"]["layout"]
            self.assertEqual(layout["mode"], "procedural")
            self.assertEqual(layout["version"], 2)
            # Verify no river or lake ever overflows the map edges (80x46)
            for x0, y0, x1, y1 in layout["water_rects"]:
                self.assertGreaterEqual(x0, 4)
                self.assertLessEqual(x1, 75)
                self.assertGreaterEqual(y0, 2)
                self.assertLessEqual(y1, 41)
            for node_name in NEIGHBORS:
                self.assertIn(node_name, layout["tile_nodes"])
                path = find_path("hub", node_name)
                self.assertEqual(path[-1], node_name)
            for action in ("chop", "mine", "farm", "fish", "eat", "trade", "sleep_house1"):
                self.assertTrue(len(layout["work_stations"][action]) >= 2)

    def test_legacy_seeded_config_upgrades_to_procedural_while_unseeded_stays_classic(self) -> None:
        classic_layout = resolve_world_layout(self.template)
        self.assertEqual(classic_layout["mode"], "classic")

        legacy_seeded = copy.deepcopy(self.template)
        legacy_seeded["world_id"] = "aldea-vm-02"
        legacy_seeded["seed"] = "vm-semilla-legacy"
        legacy_seeded["layout"] = {"mode": "procedural", "tile_nodes": {"hub": [19, 10]}}  # v1 stale layout
        upgraded = resolve_world_layout(legacy_seeded)
        self.assertEqual(upgraded["mode"], "procedural")
        self.assertEqual(upgraded["version"], 2)
        self.assertIn("portal", upgraded["sites"])
        self.assertIn("dock", upgraded["sites"])
