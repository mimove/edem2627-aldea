"""Regressions for the current village, independent from a real game session."""

import asyncio
import json
import os
import unittest
import uuid
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from backend.main import (
    BUILDINGS,
    NODES,
    InteractBody,
    StimulusBody,
    WorldStore,
    compute_npc_rank,
    compute_village_era,
    find_path,
)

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

    def test_villagers_expose_their_origin_world(self) -> None:
        state = self.world.snapshot()
        self.assertTrue(all(npc.get("origin_world_id") == self.world.world_id for npc in state["npcs"]))

    def test_villagers_expose_a_stable_origin_identifier(self) -> None:
        state = self.world.snapshot()
        self.assertTrue(all(npc.get("origin_npc_id") == npc["npc_id"] for npc in state["npcs"]))

    def test_failed_bootstrap_does_not_leave_a_postgres_connection(self) -> None:
        connection = MagicMock()
        with patch("backend.main.DATABASE_URL", "postgresql://test"), \
             patch("backend.main.psycopg.connect", return_value=connection), \
             patch("backend.main.time.sleep"), \
             patch.object(self.world, "_bootstrap_db", side_effect=RuntimeError("fallo")):
            self.world.connect_db()
        self.assertIsNone(self.world.conn)
        self.assertEqual(self.world.db_mode, "memory")
        self.assertEqual(connection.close.call_count, 7)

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

    def test_fishing_dock_unlocks_fishing_skill_and_food_harvest(self) -> None:
        self.world.unlocked_buildings.append("dock")
        before_food = self.world.resources["food"]
        before_xp = self.npc["skill_xp"].get("pesca", 0)
        self.npc["node"] = "dock"
        self.npc["pending_action"] = "fish"
        self.world._complete_work(self.npc)
        self.assertGreater(self.world.resources["food"], before_food)
        self.assertTrue(
            self.npc["skill_xp"]["pesca"] > before_xp or self.npc["skills"]["pesca"] > 1
        )
        self.assertTrue(any(event["action"] == "fish" for event in self.world.recent_events))

    def test_village_eras_and_villager_ranks_with_pets_progress(self) -> None:
        era1 = compute_village_era(0)
        era5 = compute_village_era(35)
        self.assertEqual(era1["tier"], 1)
        self.assertEqual(era5["tier"], 5)
        self.assertIn("Legendaria", era5["name"])

        novice = compute_npc_rank({"npc_id": "npc_1", "level": 3})
        master = compute_npc_rank({"npc_id": "npc_1", "level": 28})
        legend = compute_npc_rank({"npc_id": "npc_2", "level": 52})
        self.assertIsNone(novice["pet"])
        self.assertIsNotNone(master["pet"])
        self.assertEqual(legend["rank_tier"], 4)
        self.assertIn("Leyenda", legend["rank_title"])
        self.assertIsNotNone(legend["pet"])

    def test_portal_arrival_spawns_at_portal_and_grants_cultural_gift(self) -> None:
        incoming = {
            "origin_world_id": "aldea-remota",
            "origin_npc_id": "npc_1",
            "name": "Valeria Torres",
            "role": "Exploradora",
            "sprite": "princess",
            "color": "#ff7aa2",
            "hunger": 20.0,
            "energy": 85.0,
            "mood": 90.0,
            "credits": 40,
            "skills": {"agricultura": 4, "tala": 3, "mineria": 3, "construccion": 4, "comercio": 3, "pesca": 2},
            "skill_xp": {"agricultura": 0, "tala": 0, "mineria": 0, "construccion": 0, "comercio": 0, "pesca": 0},
            "level": 14,
            "trips_count": 1,
        }
        self.world.conn = MagicMock()
        self.world.travel_ledger = MagicMock()
        self.world.travel_ledger.receive.return_value = True
        self.world.travel_ledger.presences.return_value = [
            {
                "origin_world_id": "aldea-remota",
                "origin_npc_id": "npc_1",
                "status": "active",
                "destination": None,
                "unreachable_since": None,
                "payload": dict(incoming),
            }
        ]
        before_wood = self.world.resources["wood"]
        before_food = self.world.resources["food"]
        operation = {
            "operation_id": "op-" + uuid.uuid4().hex,
            "source": "aldea-remota",
            "destination": self.world.world_id,
            "npc": incoming,
        }
        asyncio.run(self.world.accept_travel(operation))
        visitor_id = self.world._local_npc_id(incoming)
        visitor = self.world.npcs[visitor_id]
        self.assertEqual(visitor["node"], "portal")
        self.assertGreaterEqual(visitor["trips_count"], 1)
        self.assertIn(self.world.world_id, visitor["visited_worlds"])
        self.assertEqual(self.world.resources["wood"], before_wood + 5)
        self.assertEqual(self.world.resources["food"], before_food + 5)
        self.assertTrue(any(tx["kind"] == "arrive" for tx in self.world.travel_transits))

    def test_clickable_map_bonus_and_guild_project_boost(self) -> None:
        self.world._spawn_map_bonus()
        self.assertEqual(len(self.world.map_bonuses), 1)
        bonus_id = self.world.map_bonuses[0]["id"]
        before_total = sum(self.world.resources.values())
        asyncio.run(self.world.claim_map_bonus(bonus_id))
        self.assertEqual(len(self.world.map_bonuses), 0)
        self.assertGreater(sum(self.world.resources.values()), before_total)

        for n in self.world.npcs.values():
            n["credits"] = 50
        before_wood = self.world.resources["wood"]
        before_stone = self.world.resources["stone"]
        snap = asyncio.run(self.world.boost_next_project())
        self.assertEqual(self.world.resources["wood"], before_wood + 28)
        self.assertEqual(self.world.resources["stone"], before_stone + 24)
        self.assertEqual(snap["state"]["total_credits"], 80)

        for n in self.world.npcs.values():
            n["credits"] = 80
            n["hunger"] = 75
        banquet_snap = asyncio.run(self.world.host_royal_banquet())
        self.assertEqual(banquet_snap["state"]["weather"], "festival")
        self.assertEqual(banquet_snap["state"]["total_credits"], 120)
        self.assertLess(self.npc["hunger"], 20)

    def test_civilization_eras_tech_tree_aurora_and_expansion_monuments(self) -> None:
        # 1. Verify 8 Eras & 7 Mythic Villager Ranks
        self.assertEqual(compute_village_era(52)["tier"], 6)
        self.assertEqual(compute_village_era(72)["tier"], 7)
        self.assertEqual(compute_village_era(96)["tier"], 8)
        mythic = compute_npc_rank({"npc_id": "npc_1", "level": 75})
        archon = compute_npc_rank({"npc_id": "npc_2", "level": 108})
        self.assertEqual(mythic["rank_tier"], 5)
        self.assertEqual(archon["rank_tier"], 6)

        # 2. Verify all 5 expansion monuments sit on dry land outside water_rects
        sites = self.world.layout["sites"]
        wrects = self.world.layout["water_rects"]
        for key in ("academy", "observatory", "airship_dock", "citadel", "astral_spire"):
            self.assertIn(key, sites)
            sx, sy = sites[key]
            for x0, y0, x1, y1 in wrects:
                self.assertFalse(x0 <= sx <= x1 and y0 <= sy <= y1, f"{key} overlapped water")

        # 3. Verify research action generates Science & levels up ciencia skill
        self.world.unlocked_buildings.extend(["tower", "academy", "observatory"])
        before_sci = self.world.resources["science"]
        self.npc["node"] = "tower"
        self.npc["pending_action"] = "research"
        self.world._complete_work(self.npc)
        self.assertGreater(self.world.resources["science"], before_sci)

        # 4. Verify Aurora stimulus spawns Starlight Meteorite & doubles Science
        aurora_snap = asyncio.run(self.world.apply_stimulus(StimulusBody(source="ci", kind="aurora")))
        self.assertEqual(aurora_snap["state"]["weather"], "aurora")
        meteor = next((b for b in self.world.map_bonuses if b["kind"] == "meteorite"), None)
        self.assertIsNotNone(meteor)
        sci_pre_meteor = self.world.resources["science"]
        asyncio.run(self.world.claim_map_bonus(meteor["id"]))
        self.assertGreaterEqual(self.world.resources["science"], sci_pre_meteor + 22)

        # 5. Verify researching a Civilization Tech deducts Science and applies permanently
        self.world.resources["science"] = 60
        tech_snap = asyncio.run(self.world.research_tech("fauna_bond"))
        self.assertIn("fauna_bond", tech_snap["state"]["unlocked_techs"])
        self.assertEqual(tech_snap["state"]["resources"]["science"], 5)

    def test_open_world_quests_frontier_pois_and_offroad_exploration(self) -> None:
        # 1. Verify all 4 wilderness frontier POIs sit on dry land outside water_rects
        sites = self.world.layout["sites"]
        wrects = self.world.layout["water_rects"]
        for poi in ("ruins", "crystal_cave", "ranger_camp", "forest_shrine"):
            self.assertIn(poi, sites)
            sx, sy = sites[poi]
            for x0, y0, x1, y1 in wrects:
                self.assertFalse(x0 <= sx <= x1 and y0 <= sy <= y1, f"{poi} overlapped water")

        # 2. Spawn an open-world quest, assign an NPC, and complete all quest stages
        spawn_snap = asyncio.run(self.world.spawn_quest_endpoint())
        self.assertEqual(len(spawn_snap["state"]["active_quests"]), 1)
        quest = self.world.active_quests[0]
        qid = quest["id"]
        steps_needed = quest["steps_needed"]

        assign_snap = asyncio.run(self.world.assign_quest_endpoint(qid))
        assigned_q = next(q for q in assign_snap["state"]["active_quests"] if q["id"] == qid)
        self.assertGreaterEqual(len(assigned_q["assigned_npcs"]), 1)

        hero = next(n for n in self.world.npcs.values() if n.get("pending_target") == qid)
        self.assertIsNotNone(hero["free_target"])

        before_done = self.world.quests_completed
        for _ in range(steps_needed):
            hero["pending_action"] = "quest"
            hero["pending_target"] = qid
            self.world._complete_work(hero)

        self.assertEqual(self.world.quests_completed, before_done + 1)
        self.assertFalse(any(q["id"] == qid for q in self.world.active_quests))

        # 3. Free off-road wilderness exploration to a dry frontier tile
        rx, ry = sites["ruins"]
        before_credits = hero["credits"]
        asyncio.run(self.world.interact_npc(hero["npc_id"], InteractBody(command="explore", tx=rx, ty=ry)))
        self.assertEqual(hero["pending_action"], "explore")
        self.world._complete_work(hero)
        self.assertGreater(hero["credits"], before_credits)

    def test_architectural_ages_and_golden_age_splendor_mechanic(self) -> None:
        # 1. Verify Age of Empires 4-stage architectural evolution mapping across Eras 1..8
        self.assertEqual(compute_village_era(0)["arch_age"], 1)
        self.assertEqual(compute_village_era(10)["arch_age"], 2)
        self.assertEqual(compute_village_era(20)["arch_age"], 3)
        self.assertEqual(compute_village_era(52)["arch_age"], 4)

        # 2. Verify Golden Age charges from splendor and boosts production x1.5 when active
        self.assertFalse(self.world.snapshot()["state"]["golden_age"]["active"])
        self.npc["pending_action"] = "chop"
        w0 = self.world.resources["wood"]
        self.world._complete_work(self.npc)
        normal_gain = self.world.resources["wood"] - w0

        self.world._add_splendor(100)
        snap = self.world.snapshot()
        self.assertTrue(snap["state"]["golden_age"]["active"])
        self.assertEqual(snap["state"]["golden_age"]["count"], 1)

        w1 = self.world.resources["wood"]
        self.npc["pending_action"] = "chop"
        self.world._complete_work(self.npc)
        golden_gain = self.world.resources["wood"] - w1
        self.assertGreater(golden_gain, normal_gain)

    def test_epic_world_boss_relics_traits_miracle_and_achievements(self) -> None:
        # 1. Every villager exposes a deterministic RPG personality trait
        snap0 = self.world.snapshot()
        for npc in snap0["npcs"]:
            self.assertTrue(npc.get("trait_name"))
            self.assertTrue(npc.get("trait_icon"))

        # 2. Spawn & rally against an Epic World Boss, defeat it, unlock a Legendary Relic & Achievement
        boss_snap = asyncio.run(self.world.spawn_boss_endpoint("crystal_dragon"))
        wb = boss_snap["state"]["world_boss"]
        self.assertIsNotNone(wb)
        self.assertEqual(wb["kind"], "crystal_dragon")
        self.assertTrue(wb["face"].startswith("/static/assets/bosses/"))
        self.assertGreaterEqual(wb["ty"], 7.0)
        for boss_kind in ("runic_colossus", "abyssal_leviathan", "astral_phoenix", "crystal_dragon"):
            swapped = asyncio.run(self.world.spawn_boss_endpoint(kind=boss_kind))["state"]["world_boss"]
            self.assertEqual(swapped["kind"], boss_kind)
            face_file = ROOT / "frontend" / swapped["face"].removeprefix("/static/")
            self.assertTrue(face_file.is_file(), f"Missing CC0 boss face sprite: {face_file}")
        # Calling spawn without kind preserves active alive boss
        unchanged = asyncio.run(self.world.spawn_boss_endpoint())["state"]["world_boss"]
        self.assertEqual(unchanged["kind"], "crystal_dragon")
        wb = unchanged
        hp_total = wb["hp"]

        rally_snap = asyncio.run(self.world.rally_boss_endpoint())
        self.assertEqual(len(rally_snap["state"]["world_boss"]["assigned_npcs"]), len(self.world.npcs))

        hero = next(iter(self.world.npcs.values()))
        for _ in range(hp_total):
            if self.world.world_boss is None:
                break
            hero["pending_action"] = "boss"
            self.world._complete_work(hero)

        self.assertIsNone(self.world.world_boss)
        self.assertEqual(self.world.bosses_defeated, 1)
        self.assertEqual(len(self.world.unlocked_relics), 1)
        # Verify bosses do NOT auto-spawn during early/frequent ticks and can be dismissed via kind='clear'
        for _ in range(220):
            asyncio.run(self.world.step())
        self.assertIsNone(self.world.world_boss)
        asyncio.run(self.world.spawn_boss_endpoint(kind="runic_colossus"))
        self.assertIsNotNone(self.world.world_boss)
        cleared = asyncio.run(self.world.spawn_boss_endpoint(kind="clear"))
        self.assertIsNone(cleared["state"]["world_boss"])
        post_boss = self.world.snapshot()
        slayer = next(a for a in post_boss["state"]["achievements"] if a["id"] == "dragon_slayer")
        self.assertTrue(slayer["unlocked"])

        # 3. Cast Solar Miracle (-150 gold -> crop_stage 1.0, +energy, +splendor)
        for n in self.world.npcs.values():
            n["credits"] = 60
            n["energy"] = 35
        self.world.crop_stage = 0.25
        mir_snap = asyncio.run(self.world.cast_solar_miracle())
        self.assertEqual(mir_snap["state"]["crop_stage"], 1.0)
        self.assertTrue(mir_snap["state"]["miracle_active"])
        self.assertGreater(self.npc["energy"], 75)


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
