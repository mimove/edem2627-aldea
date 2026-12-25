"""Regressions for the current village, independent from a real game session."""

import asyncio
import json
import os
import unittest
import uuid
from pathlib import Path

from fastapi import HTTPException

from backend.main import BUILDINGS, NODES, InteractBody, StimulusBody, WorldStore, find_path

ROOT = Path(__file__).resolve().parents[1]


def new_world() -> WorldStore:
    config = json.loads((ROOT / "world.json").read_text(encoding="utf-8"))
    config["world_id"] = "ci-" + uuid.uuid4().hex
    return WorldStore(config)


class VillageBehaviorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.world = new_world()
        self.npc = next(iter(self.world.npcs.values()))

    def test_snapshot_contains_resources_and_villagers(self) -> None:
        state = self.world.snapshot()
        self.assertTrue({"npc_1", "npc_2", "npc_3", "npc_4"} <= {npc["npc_id"] for npc in state["npcs"]})
        self.assertTrue({"wood", "stone", "food"} <= state["state"]["resources"].keys())
        self.assertIn("next_building", state["state"])
        self.assertTrue({"npc_id", "hunger", "energy", "mood", "skills"} <= state["npcs"][0].keys())

    def test_ration_consumes_food_and_reduces_hunger(self) -> None:
        self.world.resources["food"] = 2
        self.npc["hunger"] = 70
        asyncio.run(self.world.interact_npc(self.npc["npc_id"], InteractBody(command="feed")))
        self.assertEqual(self.world.resources["food"], 0)
        self.assertEqual(self.npc["hunger"], 15)
        self.assertTrue(any(event["action"] == "gift" for event in self.world.recent_events))

    def test_ration_fails_without_food(self) -> None:
        self.world.resources["food"] = 0
        hunger = self.npc["hunger"]
        with self.assertRaises(HTTPException) as error:
            asyncio.run(self.world.interact_npc(self.npc["npc_id"], InteractBody(command="feed")))
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.npc["hunger"], hunger)

    def test_meal_consumes_available_food(self) -> None:
        self.world.resources["food"] = 3
        self.npc["hunger"] = 90
        self.npc["pending_action"] = "eat"
        self.world._complete_work(self.npc)
        self.assertEqual(self.world.resources["food"], 0)
        self.assertLess(self.npc["hunger"], 90)
        self.assertEqual(self.world.recent_events[0]["value"], -3)

    def test_hungry_villager_seeks_food(self) -> None:
        self.npc.update(hunger=80, energy=80, mood=80)
        self.world._assign_next_task(self.npc)
        self.assertEqual(self.npc["pending_action"], "eat")
        self.assertEqual(self.npc["path"][-1] if self.npc["path"] else self.npc["node"], "house1")

    def test_construction_and_future_upgrades_remain_available(self) -> None:
        self.world.unlocked_buildings = [building["id"] for building in BUILDINGS]
        next_building = self.world._next_building()
        self.assertIn(next_building["base"], {"farm", "market", "workshop", "east_village", "south_village"})
        self.assertGreater(next_building["wood"], 0)
        self.assertGreater(next_building["stone"], 0)
        self.assertEqual(find_path("hub", "east_village")[-1], "east_village")
        self.assertEqual(find_path("hub", "south_village")[-1], "south_village")

    def test_existing_settlements_have_local_work_stations(self) -> None:
        self.npc["node"] = "south_village"
        x, y, _ = self.world._station_pos("farm", self.npc)
        sx, sy = NODES["south_village"]
        self.assertLess(abs(x - sx), 0.15)
        self.assertLess(abs(y - sy), 0.1)
        self.npc["node"] = "east_village"
        x, y, _ = self.world._station_pos("trade", self.npc)
        ex, ey = NODES["east_village"]
        self.assertLess(abs(x - ex), 0.15)
        self.assertLess(abs(y - ey), 0.15)

    def test_work_reduces_mood_and_gives_resources(self) -> None:
        self.npc["mood"] = 80
        before = self.world.resources["wood"]
        self.npc["pending_action"] = "chop"
        self.world._complete_work(self.npc)
        self.assertLess(self.npc["mood"], 80)
        self.assertGreater(self.world.resources["wood"], before)
        self.assertTrue(any(event["action"] == "chop" for event in self.world.recent_events))

    def test_stimulus_updates_weather_and_records_event(self) -> None:
        asyncio.run(self.world.apply_stimulus(StimulusBody(source="ci", kind="rain", value=10)))
        self.assertEqual(self.world.weather, "rain")
        self.assertTrue(any(event["action"] == "stimulus" for event in self.world.recent_events))


@unittest.skipUnless(os.environ.get("DATABASE_URL"), "DATABASE_URL is required for PostgreSQL integration")
class PostgreSQLContractTests(unittest.TestCase):
    def test_state_events_and_skills_survive_restart(self) -> None:
        import psycopg
        from psycopg import sql
        from psycopg.rows import dict_row

        schema = "ci_village_" + uuid.uuid4().hex
        conn = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, row_factory=dict_row)
        try:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
            conn.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(schema)))
            conn.execute((ROOT / "init.sql").read_text(encoding="utf-8"))
            world = new_world()
            world.conn = conn
            world._bootstrap_db()
            npc = next(iter(world.npcs.values()))
            npc["hunger"] = 53
            npc["mood"] = 34
            npc["skills"]["tala"] = 4
            npc["skill_xp"]["tala"] = 11
            npc["level"] = 4
            world.unlocked_buildings = ["farm", "east_village", "east_village_2"]
            world._persist_event(npc["npc_id"], "test", "ci", message="persistencia")
            world._persist_state()
            restored = WorldStore(world.config)
            restored.conn = conn
            restored._bootstrap_db()
            saved = restored.npcs[npc["npc_id"]]
            self.assertEqual((saved["hunger"], saved["mood"], saved["level"]), (53, 34, 4))
            self.assertEqual((saved["skills"]["tala"], saved["skill_xp"]["tala"]), (4, 11))
            self.assertIn("east_village_2", restored.unlocked_buildings)
            self.assertTrue(any(event["action"] == "test" for event in restored.recent_events))
            rows = conn.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = %s", (schema,)).fetchall()
            self.assertTrue({"worlds", "world_state", "npcs", "npc_events"} <= {row["table_name"] for row in rows})
        finally:
            conn.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema)))
            conn.close()


if __name__ == "__main__":
    unittest.main()
