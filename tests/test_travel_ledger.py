"""Persistence and replay checks for travel between independent databases."""

import os
import json
import asyncio
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import psycopg
from psycopg import sql
from psycopg.rows import dict_row

from backend.travel import TravelLedger
from backend.main import WorldStore


@unittest.skipUnless(os.environ.get("DATABASE_URL"), "DATABASE_URL is required")
class TravelLedgerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connections = []
        self.schemas = []
        for world in ("valle", "vm"):
            conn = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, row_factory=dict_row)
            schema = "travel_" + uuid.uuid4().hex
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
            conn.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(schema)))
            self.connections.append(conn)
            self.schemas.append(schema)
        self.source = TravelLedger(self.connections[0], "valle")
        self.destination = TravelLedger(self.connections[1], "vm")
        self.npc = {"origin_world_id": "valle", "origin_npc_id": "npc_1", "name": "Lucía"}
        self.source.register(self.npc)

    def tearDown(self) -> None:
        for conn, schema in zip(self.connections, self.schemas):
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
            conn.close()

    def test_retry_after_acceptance_is_idempotent(self) -> None:
        operation = self.source.depart(self.npc, "vm")
        self.assertEqual(self.source.presences()[0]["status"], "outgoing")
        self.destination.receive(operation)
        self.destination.receive(operation)
        self.assertEqual(len(self.destination.presences()), 1)
        self.source.confirm(operation["operation_id"])
        self.assertEqual(self.source.presences()[0]["status"], "away")
        self.assertEqual(self.destination.presences()[0]["status"], "active")

    def test_retry_of_old_transfer_cannot_revive_a_departed_visitor(self) -> None:
        operation = self.source.depart(self.npc, "vm")
        self.destination.receive(operation)
        self.source.confirm(operation["operation_id"])
        self.destination.depart(self.npc, "valle")
        self.destination.receive(operation)
        self.assertEqual(self.destination.presences()[0]["status"], "outgoing")

    def test_second_departure_of_same_villager_is_rejected(self) -> None:
        self.source.depart(self.npc, "vm")
        with self.assertRaises(ValueError):
            self.source.depart(self.npc, "vm")

    def test_outgoing_operation_survives_ledger_restart(self) -> None:
        operation = self.source.depart(self.npc, "vm")
        restored = TravelLedger(self.connections[0], "valle")
        restored.register(self.npc)
        self.assertEqual(restored.pending(), [operation])

    def test_world_does_not_restore_a_villager_with_pending_departure(self) -> None:
        root = Path(__file__).resolve().parents[1]
        conn = self.connections[0]
        conn.execute("DELETE FROM travel_presence")
        conn.execute((root / "init.sql").read_text(encoding="utf-8"))
        config = json.loads((root / "world.json").read_text(encoding="utf-8"))
        config["world_id"] = "valle"
        first = WorldStore(config)
        first.conn = conn
        first._bootstrap_db()
        first.enable_travel()
        npc = first.npcs["npc_1"]
        first.travel_ledger.depart(npc, "vm")
        restored = WorldStore(config)
        restored.conn = conn
        restored._bootstrap_db()
        restored.enable_travel()
        self.assertNotIn("npc_1", restored.npcs)

    def test_world_transfer_keeps_origin_and_is_idempotent(self) -> None:
        root = Path(__file__).resolve().parents[1]
        config = json.loads((root / "world.json").read_text(encoding="utf-8"))
        worlds = []
        for conn, world_id in zip(self.connections, ("valle", "vm")):
            conn.execute("DELETE FROM travel_presence")
            conn.execute((root / "init.sql").read_text(encoding="utf-8"))
            world = WorldStore({**config, "world_id": world_id})
            world.conn = conn
            world._bootstrap_db()
            world.enable_travel()
            worlds.append(world)
        operation = asyncio.run(worlds[0].begin_travel("npc_1", "vm"))
        self.assertNotIn("npc_1", worlds[0].npcs)
        asyncio.run(worlds[1].accept_travel(operation))
        asyncio.run(worlds[1].accept_travel(operation))
        visitors = [n for n in worlds[1].npcs.values() if n["origin_world_id"] == "valle"]
        self.assertEqual(len(visitors), 1)
        self.assertEqual(visitors[0]["origin_npc_id"], "npc_1")

    def test_retry_restores_accepted_visitor_after_local_registration_error(self) -> None:
        root = Path(__file__).resolve().parents[1]
        config = json.loads((root / "world.json").read_text(encoding="utf-8"))
        conn = self.connections[1]
        conn.execute((root / "init.sql").read_text(encoding="utf-8"))
        world = WorldStore({**config, "world_id": "vm"})
        world.conn = conn
        world._bootstrap_db()
        world.enable_travel()
        source = WorldStore({**config, "world_id": "valle"})
        npc = source.npcs["npc_1"]
        operation = self.source.depart(npc, "vm")
        with patch.object(world, "_register_travel_npc", side_effect=RuntimeError("error")):
            with self.assertRaises(RuntimeError):
                asyncio.run(world.accept_travel(operation))
        asyncio.run(world.accept_travel(operation))
        visitor = next(n for n in world.npcs.values() if n["origin_world_id"] == "valle")
        row = conn.execute("SELECT npc_id FROM npcs WHERE npc_id = %s", (visitor["npc_id"],)).fetchone()
        self.assertIsNotNone(row)

    def test_disconnect_timer_persists_and_resets_after_reconnection(self) -> None:
        operation = self.source.depart(self.npc, "vm")
        self.destination.receive(operation)
        self.destination.observe_home(self.npc, reachable=False)
        self.connections[1].execute("UPDATE travel_presence SET unreachable_since = NOW() - INTERVAL '30 seconds'")
        restored = TravelLedger(self.connections[1], "vm")
        self.assertGreaterEqual(restored.observe_home(self.npc, reachable=False), 30)
        self.assertIsNone(restored.observe_home(self.npc, reachable=True))
