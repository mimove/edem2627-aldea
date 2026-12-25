"""Durable village presence and idempotent transfer records."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from psycopg.types.json import Jsonb


class TravelLedger:
    """Record ownership transitions inside one village's PostgreSQL database."""

    def __init__(self, conn: Any, world_id: str) -> None:
        self.conn = conn
        self.world_id = world_id
        conn.execute("""
            CREATE TABLE IF NOT EXISTS travel_presence (
                world_id TEXT NOT NULL,
                origin_world_id TEXT NOT NULL,
                origin_npc_id TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('active', 'outgoing', 'away')),
                payload JSONB NOT NULL,
                operation_id TEXT,
                destination TEXT,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY (world_id, origin_world_id, origin_npc_id)
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS travel_receipts (
                world_id TEXT NOT NULL,
                operation_id TEXT NOT NULL,
                operation JSONB NOT NULL,
                accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY (world_id, operation_id)
            )
        """)
        conn.execute("ALTER TABLE travel_presence ADD COLUMN IF NOT EXISTS unreachable_since TIMESTAMPTZ")

    def register(self, npc: dict[str, Any]) -> None:
        self.conn.execute("""
            INSERT INTO travel_presence (world_id, origin_world_id, origin_npc_id, status, payload)
            VALUES (%s, %s, %s, 'active', %s) ON CONFLICT DO NOTHING
        """, (self.world_id, npc["origin_world_id"], npc["origin_npc_id"], Jsonb(npc)))

    def presences(self) -> list[dict[str, Any]]:
        return self.conn.execute(
            "SELECT * FROM travel_presence WHERE world_id = %s ORDER BY origin_world_id, origin_npc_id",
            (self.world_id,),
        ).fetchall()

    def pending(self) -> list[dict[str, Any]]:
        return [
            {"operation_id": row["operation_id"], "source": self.world_id,
             "destination": row["destination"], "npc": row["payload"]}
            for row in self.presences() if row["status"] == "outgoing"
        ]

    def save_active(self, npc: dict[str, Any]) -> None:
        self.conn.execute("""
            UPDATE travel_presence SET payload = %s, updated_at = NOW()
            WHERE world_id = %s AND origin_world_id = %s AND origin_npc_id = %s AND status = 'active'
        """, (Jsonb(npc), self.world_id, npc["origin_world_id"], npc["origin_npc_id"]))

    def observe_home(self, npc: dict[str, Any], *, reachable: bool) -> float | None:
        row = self.conn.execute("""
            UPDATE travel_presence
            SET unreachable_since = CASE WHEN %s THEN NULL ELSE COALESCE(unreachable_since, NOW()) END
            WHERE world_id = %s AND origin_world_id = %s AND origin_npc_id = %s AND status = 'active'
            RETURNING EXTRACT(EPOCH FROM (NOW() - unreachable_since)) AS elapsed
        """, (reachable, self.world_id, npc["origin_world_id"], npc["origin_npc_id"])).fetchone()
        return float(row["elapsed"]) if row and row["elapsed"] is not None else None

    def depart(self, npc: dict[str, Any], destination: str) -> dict[str, Any]:
        if destination == self.world_id:
            raise ValueError("El destino debe ser otra aldea")
        operation = {
            "operation_id": str(uuid4()), "source": self.world_id,
            "destination": destination, "npc": npc,
        }
        updated = self.conn.execute("""
            UPDATE travel_presence SET status = 'outgoing', payload = %s, operation_id = %s,
                destination = %s, updated_at = NOW()
            WHERE world_id = %s AND origin_world_id = %s AND origin_npc_id = %s AND status = 'active'
            RETURNING operation_id
        """, (Jsonb(npc), operation["operation_id"], destination, self.world_id,
              npc["origin_world_id"], npc["origin_npc_id"])).fetchone()
        if not updated:
            raise ValueError("El aldeano no está disponible en esta aldea")
        return operation

    def receive(self, operation: dict[str, Any]) -> bool:
        if operation["destination"] != self.world_id or operation["source"] == self.world_id:
            raise ValueError("Destino u origen de viaje inválido")
        npc = operation["npc"]
        with self.conn.transaction():
            receipt = self.conn.execute("""
                INSERT INTO travel_receipts (world_id, operation_id, operation)
                VALUES (%s, %s, %s) ON CONFLICT DO NOTHING RETURNING operation_id
            """, (self.world_id, operation["operation_id"], Jsonb(operation))).fetchone()
            if not receipt:
                previous = self.conn.execute(
                    "SELECT operation FROM travel_receipts WHERE world_id = %s AND operation_id = %s",
                    (self.world_id, operation["operation_id"]),
                ).fetchone()
                if previous["operation"] != operation:
                    raise ValueError("La operación ya existe con otros datos")
                return False
            accepted = self.conn.execute("""
                INSERT INTO travel_presence (world_id, origin_world_id, origin_npc_id, status, payload)
                VALUES (%s, %s, %s, 'active', %s)
                ON CONFLICT (world_id, origin_world_id, origin_npc_id) DO UPDATE
                SET status = 'active', payload = EXCLUDED.payload, operation_id = NULL,
                    destination = NULL, unreachable_since = NULL, updated_at = NOW()
                WHERE travel_presence.status = 'away'
                RETURNING status
            """, (self.world_id, npc["origin_world_id"], npc["origin_npc_id"], Jsonb(npc))).fetchone()
            if not accepted:
                raise ValueError("El aldeano ya está presente o en tránsito")
            return True

    def confirm(self, operation_id: str) -> None:
        self.conn.execute("""
            UPDATE travel_presence SET status = 'away', updated_at = NOW()
            WHERE world_id = %s AND operation_id = %s AND status = 'outgoing'
        """, (self.world_id, operation_id))
