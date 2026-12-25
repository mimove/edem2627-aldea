"""Exercise real HTTP travel across separate applications and PostgreSQL schemas."""

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
import uuid
from pathlib import Path

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@unittest.skipUnless(os.environ.get("DATABASE_URL"), "DATABASE_URL is required")
class TravelEndToEndTests(unittest.TestCase):
    def setUp(self):
        self.admin = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
        self.tmp = tempfile.TemporaryDirectory()
        self.schemas = []
        self.processes = {}
        self.addCleanup(self.cleanup_resources)
        self.ports = {}
        for world in ("a", "b", "c"):
            port = free_port()
            while port in self.ports.values():
                port = free_port()
            self.ports[world] = port
        self.configs = {}
        template = json.loads((ROOT / "world.json").read_text(encoding="utf-8"))
        for world in self.ports:
            schema = "travel_e2e_" + uuid.uuid4().hex
            self.admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
            self.schemas.append(schema)
            config = {**template, "world_id": world}
            path = Path(self.tmp.name) / f"{world}.json"
            path.write_text(json.dumps(config), encoding="utf-8")
            peers = {other: f"http://127.0.0.1:{port}" for other, port in self.ports.items() if other != world}
            self.configs[world] = {
                **os.environ,
                "DATABASE_URL": make_conninfo(os.environ["DATABASE_URL"], options=f"-csearch_path={schema}"),
                "WORLD_CONFIG": str(path), "TRAVEL_PEERS": json.dumps(peers),
                "TRAVEL_TOKEN": "isolated-test-token", "TRAVEL_STRANDED_SECONDS": "3",
            }
        for world in self.ports:
            self.start(world)
        for world in self.ports:
            self.wait_for(lambda: self.state(world)["state"]["db_mode"] == "postgres")

    def cleanup_resources(self):
        for process in self.processes.values():
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)
        for schema in self.schemas:
            self.admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
        self.admin.close()
        self.tmp.cleanup()

    def start(self, world):
        self.processes[world] = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", str(self.ports[world])],
            cwd=ROOT, env=self.configs[world], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )

    def state(self, world):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.ports[world]}/api/state", timeout=2) as response:
            return json.load(response)

    def wait_for(self, condition, timeout=20):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            try:
                result = condition()
                if result:
                    return result
            except (OSError, KeyError):
                pass
            time.sleep(0.25)
        self.fail("No se alcanzó el estado esperado dentro del plazo")

    def resident(self, world):
        return next((n for n in self.state(world)["npcs"]
                     if n["origin_world_id"] == "a" and n["origin_npc_id"] == "npc_1"), None)

    def send(self, world, npc_id, destination):
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.ports[world]}/api/npcs/{npc_id}/travel",
            data=json.dumps({"destination": destination}).encode(),
            headers={"Content-Type": "application/json"}, method="POST",
        )
        with urllib.request.urlopen(request, timeout=3) as response:
            self.assertEqual(json.load(response)["status"], "outgoing")

    def test_three_villages_reconcile_after_a_disconnection(self):
        self.send("a", "npc_1", "b")
        visitor = self.wait_for(lambda: self.resident("b"))
        self.assertIsNone(self.resident("a"))
        self.send("b", visitor["npc_id"], "c")
        visitor = self.wait_for(lambda: self.resident("c"))
        self.assertIsNone(self.resident("b"))
        self.processes["a"].terminate()
        self.processes["a"].wait(timeout=10)
        self.wait_for(lambda: not self.resident("c") and any(
            row["origin_world_id"] == "a" and row["origin_npc_id"] == "npc_1" and row["status"] == "outgoing"
            for row in self.state("c")["travel"]["away"]
        ))
        self.start("a")
        restored = self.wait_for(lambda: self.resident("a"))
        self.assertEqual(restored["npc_id"], "npc_1")
        self.assertIsNone(self.resident("b"))
        self.assertIsNone(self.resident("c"))
