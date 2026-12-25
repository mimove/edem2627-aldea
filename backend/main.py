from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    import psycopg
    from psycopg.rows import dict_row
    from psycopg.types.json import Jsonb
except Exception:  # pragma: no cover
    psycopg = None
    dict_row = None
    Jsonb = None

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("edem-village")

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
INIT_SQL_PATH = ROOT / "init.sql"
WORLD_CONFIG_PATH = Path(os.environ.get("WORLD_CONFIG", str(ROOT / "world.json")))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
TICK_SECONDS = float(os.environ.get("TICK_SECONDS", "0.14"))

# Native pixel-art tile grid: 80 x 46 tiles @ 16px (1280 x 736)
MAP_TW = 80.0
MAP_TH = 46.0

ACTION_EMOJI = {
    "chop": "🪓",
    "mine": "⛏️",
    "farm": "🌾",
    "eat": "🍙",
    "sleep": "💤",
    "trade": "🪙",
    "chat": "💬",
    "build": "🏗️",
    "gift": "🎁",
    "stimulus": "📡",
    "level_up": "⭐",
    "reset": "↺",
    "idle": "🚶",
}

SOCIAL_LINES = [
    ("¡Cómo crece la aldea!", "Da gusto trabajar así."),
    ("¿Qué tal el bosque?", "¡Sacando buena madera!"),
    ("El río baja cristalino.", "Ideal para el molino."),
    ("¿Vamos luego al mercado?", "¡Hecho, guardo monedas!"),
    ("Huele a pan recién hecho.", "Lucía encendió el horno."),
    ("La cantera brilla hoy.", "¡Vetas llenas de mineral!"),
    ("Con lluvia el huerto vuela.", "¡Cosecha doble esta tarde!"),
    ("¿Viste al perrito?", "Estaba jugando en el puente."),
]

# Exact tile-space waypoints (tx, ty) matching autotiled dirt roads & wooden bridge
TILE_NODES: dict[str, tuple[float, float]] = {
    "hub":      (19.5, 10.8),  # Central cobblestone plaza
    "well":     (16.2, 10.6),  # Stone well (west of plaza)
    "west":     (12.5, 10.6),  # West avenue junction
    "house1":   (12.6, 6.6),   # Starting homestead porch (NW)
    "forest":   (7.2, 6.6),    # Forest logging clearing (far NW)
    "farm":     (11.5, 15.0),  # Huerto & scarecrow (SW)
    "windmill": (6.6, 15.2),   # Spinning Windmill hill (far SW)
    "market":   (19.2, 15.4),  # Market bazaar (S)
    "tower":    (18.5, 6.8),   # Cloud IoT Watchtower (N)
    "east":     (24.0, 10.6),  # East avenue junction
    "house2":   (23.5, 6.6),   # Crimson Inn / 2nd house (NE, west of river)
    "workshop": (24.8, 14.8),  # Forge, Watermill & Lanterns (SE, riverbank)
    "bridge":   (29.5, 10.6),  # Wooden bridge crossing the eastern river
    "quarry":   (33.8, 8.8),   # Granite & crystal quarry (far NE across river)
    "east_village": (52.0, 10.6),
    "south_village": (19.5, 32.0),
}

NODES: dict[str, tuple[float, float]] = {
    k: (tx / MAP_TW, ty / MAP_TH) for k, (tx, ty) in TILE_NODES.items()
}

NEIGHBORS: dict[str, list[str]] = {
    "hub":      ["well", "east", "market", "tower"],
    "well":     ["hub", "west"],
    "west":     ["well", "house1", "farm"],
    "house1":   ["west", "forest"],
    "forest":   ["house1"],
    "farm":     ["west", "windmill"],
    "windmill": ["farm"],
    "market":   ["hub", "south_village"],
    "tower":    ["hub"],
    "east":     ["hub", "house2", "workshop", "bridge"],
    "house2":   ["east"],
    "workshop": ["east"],
    "bridge":   ["east", "quarry"],
    "quarry":   ["bridge", "east_village"],
    "east_village": ["quarry"],
    "south_village": ["market"],
}

# Exact work-station spots (in tile coords) so villagers stand right next to trees, rocks, crops, tables, scaffolds!
WORK_STATIONS: dict[str, list[tuple[float, float, int]]] = {
    # (tx, ty, facing_dir: 0=down, 1=up, 2=left, 3=right)
    "chop": [
        (5.4, 5.2, 2),
        (7.8, 5.0, 1),
        (4.0, 7.0, 2),
        (6.0, 8.2, 0),
    ],
    "mine": [
        (33.2, 7.8, 1),
        (35.4, 7.6, 1),
        (35.8, 9.0, 3),
        (32.6, 9.2, 2),
    ],
    "farm": [
        (9.6, 15.6, 0),
        (11.4, 16.2, 3),
        (13.0, 15.6, 2),
        (10.4, 17.0, 1),
    ],
    "eat": [
        (15.3, 6.0, 0),
        (16.3, 6.0, 0),
        (17.2, 6.0, 2),
        (14.6, 6.5, 3),
    ],
    "sleep_house1": [
        (10.3, 5.5, 0),
        (10.3, 6.5, 0),
        (11.4, 6.3, 0),
        (13.8, 6.3, 0),
    ],
    "sleep_house2": [
        (21.4, 6.3, 0),
        (22.5, 6.5, 0),
        (24.6, 6.5, 0),
        (25.6, 6.3, 0),
    ],
    "trade": [
        (17.6, 15.8, 1),
        (20.8, 15.8, 1),
        (19.2, 16.4, 0),
        (18.4, 16.2, 3),
    ],
    "chat": [
        (18.7, 10.7, 3),
        (20.3, 10.7, 2),
        (19.1, 11.5, 3),
        (20.0, 11.5, 2),
    ],
}

# 7-stage Age of Empires progression!
BUILDINGS: list[dict[str, Any]] = [
    {"id": "farm",     "name": "Huerto",             "wood": 10, "stone": 0,  "bonus": "Desbloquea cultivos de comida"},
    {"id": "well",     "name": "Pozo de piedra",     "wood": 8,  "stone": 10, "bonus": "+Ánimo y riego del valle"},
    {"id": "market",   "name": "Mercado del Valle",  "wood": 16, "stone": 12, "bonus": "Comercio de monedas de oro"},
    {"id": "house2",   "name": "Posada Roja",        "wood": 22, "stone": 18, "bonus": "2ª vivienda y descanso rápido"},
    {"id": "windmill", "name": "Molino de Viento",   "wood": 26, "stone": 20, "bonus": "Cosecha de comida ×2"},
    {"id": "workshop", "name": "Forja y Molino Agua","wood": 30, "stone": 24, "bonus": "Faroles nocturnos y +tala/cantera"},
    {"id": "tower",    "name": "Torre Cloud IoT",    "wood": 36, "stone": 30, "bonus": "Antena de señales y +XP global"},
    {"id": "farm_2", "base": "farm", "name": "Huerto mejorado", "wood": 42, "stone": 30, "bonus": "+3 comida por cosecha"},
    {"id": "market_2", "base": "market", "name": "Mercado mejorado", "wood": 48, "stone": 38, "bonus": "+10 monedas por venta"},
    {"id": "workshop_2", "base": "workshop", "name": "Forja mejorada", "wood": 56, "stone": 45, "bonus": "+2 madera y piedra por trabajo"},
    {"id": "east_village", "name": "Aldea del Este", "wood": 64, "stone": 50, "bonus": "+2 madera por trabajo"},
    {"id": "south_village", "name": "Aldea del Sur", "wood": 72, "stone": 58, "bonus": "+2 comida por cosecha"},
    {"id": "east_bakery", "base": "east_village", "site": [60, 9], "name": "Panadería del Este", "wood": 78, "stone": 62, "bonus": "+2 comida por cosecha"},
    {"id": "south_farm", "base": "south_village", "site": [26, 32], "name": "Granja del Sur", "wood": 84, "stone": 68, "bonus": "+3 comida por cosecha"},
    {"id": "east_market", "base": "east_village", "site": [51, 15], "name": "Mercado del Este", "wood": 90, "stone": 74, "bonus": "+8 monedas por venta"},
    {"id": "south_workshop", "base": "south_village", "site": [12, 31], "name": "Taller del Sur", "wood": 96, "stone": 80, "bonus": "+2 piedra por trabajo"},
]

SKILL_FOR_ACTION = {
    "chop": "tala",
    "mine": "canteria",
    "farm": "agricultura",
    "trade": "comercio",
    "build": "construccion",
}

WORK_DURATION_TICKS = {
    "chop": 22,
    "mine": 24,
    "farm": 20,
    "build": 28,
    "eat": 18,
    "sleep": 28,
    "trade": 18,
    "chat": 18,
}

MOOD_LOW = 35
MEAL_FOOD_COST = 4
RATION_FOOD_COST = 2
WORK_MOOD_COST = {"chop": 14, "mine": 16, "farm": 12, "build": 14}

DEFAULT_SPRITES = ["woman", "hunter", "villager3", "noble", "villager1", "princess", "monk", "villager4"]


def find_path(start: str, goal: str) -> list[str]:
    if start == goal:
        return [goal]
    queue = [[start]]
    seen = {start}
    while queue:
        path = queue.pop(0)
        node = path[-1]
        for nxt in NEIGHBORS.get(node, []):
            if nxt in seen:
                continue
            new_p = path + [nxt]
            if nxt == goal:
                return new_p
            seen.add(nxt)
            queue.append(new_p)
    return [goal]


def clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, v))


class StimulusBody(BaseModel):
    source: str = "external"
    kind: str = "generic"
    value: float | None = None
    tension_delta: float = 0.0
    message: str | None = None


class SimControlBody(BaseModel):
    paused: bool | None = None
    speed: float | None = None
    reset_village: bool | None = None


class InteractBody(BaseModel):
    command: str = "greet"
    task: str | None = None


class WorldStore:
    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config
        self.world_id: str = config["world_id"]
        self.conn = None
        self.db_mode = "memory"

        self.day_count: int = 1
        self.hour: float = 8.5
        start_res = config.get("starting_resources") or {}
        self.resources: dict[str, int] = {
            "wood": int(start_res.get("wood", 6)),
            "stone": int(start_res.get("stone", 4)),
            "food": int(start_res.get("food", 16)),
        }
        self.unlocked_buildings: list[str] = []
        self.build_progress: dict[str, float] = {}
        self.weather: str = "sunny"          # sunny | rain | festival
        self.weather_ticks: int = 0
        self.stimulus_banner: dict[str, Any] | None = None
        self.stimulus_ticks: int = 0
        self.supply_chest_ticks: int = 0
        self.felled_trees: dict[int, int] = {}  # tree_idx -> ticks until regrow
        self.crop_stage: float = 0.35           # 0.0 -> 1.0 visual crop maturity
        self.total_events_Estimate: int = 0

        self.external_signal: dict[str, Any] | None = None
        self.paused: bool = False
        self.speed: float = 1.0
        self.tick_count: int = 0
        self.recent_events: list[dict[str, Any]] = []
        self.npcs: dict[str, dict[str, Any]] = {}
        self.clients: set[asyncio.Queue[str]] = set()
        self._lock = asyncio.Lock()

        self._init_npcs()

    def _init_npcs(self) -> None:
        self.npcs.clear()
        start_nodes = ["house1", "hub", "west", "east"]
        for i, raw in enumerate(self.config["npcs"]):
            nd = start_nodes[i % len(start_nodes)]
            sx, sy = self._slot_pos(nd, i)
            sprite = raw.get("sprite") or DEFAULT_SPRITES[i % len(DEFAULT_SPRITES)]
            self.npcs[raw["id"]] = {
                "npc_id": raw["id"],
                "slot": i,
                "name": raw["name"],
                "role": raw["role"],
                "color": raw["color"],
                "sprite": sprite,
                "hunger": random.uniform(14, 30),
                "energy": random.uniform(76, 96),
                "mood": random.uniform(80, 96),
                "credits": 25,
                "x": sx,
                "y": sy,
                "facing": 0,
                "node": nd,
                "path": [],
                "pending_action": None,
                "pending_target": None,
                "station_idx": i % 4,
                "moving": False,
                "working": False,
                "work_ticks_left": 0,
                "work_ticks_total": 1,
                "action_progress": 0.0,
                "celebrate_ticks": 0,
                "boost_ticks": 0,
                "slow": False,
                "current_action": "idle",
                "task_label": "Explorando la aldea",
                "wait_ticks": random.randint(3, 10),
                "bubble": "",
                "bubble_ticks": 0,
                "speech": "",
                "speech_ticks": 0,
                "reward_text": "",
                "reward_ticks": 0,
                "skills": {"tala": 1, "canteria": 1, "agricultura": 1, "comercio": 1, "construccion": 1},
                "skill_xp": {"tala": 0, "canteria": 0, "agricultura": 0, "comercio": 0, "construccion": 0},
                "level": 1,
            }

    def _slot_pos(self, node: str, slot: int) -> tuple[float, float]:
        bx, by = NODES[node]
        offsets = [(-0.008, -0.004), (0.008, -0.004), (-0.006, 0.009), (0.006, 0.009)]
        ox, oy = offsets[slot % len(offsets)]
        return (bx + ox, by + oy)

    def _station_pos(self, act: str, n: dict[str, Any]) -> tuple[float, float, int]:
        slot = n["slot"]
        if act == "sleep":
            key = "sleep_house2" if n["node"] == "house2" else "sleep_house1"
            tx, ty, facing = WORK_STATIONS[key][slot % 4]
            return (tx / MAP_TW, ty / MAP_TH, facing)
        if act == "build":
            target_id = n.get("pending_target") or n["node"]
            target = self._next_building() or {}
            btx, bty = target.get("site", TILE_NODES.get(target.get("base", target_id), TILE_NODES["hub"]))
            offsets = [(-1.3, 0.4, 3), (1.3, 0.4, 2), (-0.7, 1.1, 1), (0.7, 1.1, 1)]
            ox, oy, facing = offsets[slot % 4]
            return ((btx + ox) / MAP_TW, (bty + oy) / MAP_TH, facing)
        if act == "chat" and n["node"] in ("east_village", "south_village"):
            tx, ty = TILE_NODES[n["node"]]
            return ((tx + (slot % 2 - 0.5)) / MAP_TW, (ty + 0.5) / MAP_TH, 0)
        local_stations = {
            ("farm", "south_village"): (27.0, 32.0),
            ("trade", "east_village"): (51.0, 15.0),
            ("mine", "south_village"): (12.0, 30.0),
        }
        if (act, n["node"]) in local_stations:
            tx, ty = local_stations[(act, n["node"])]
            return ((tx + (slot % 2 - 0.5)) / MAP_TW, (ty + 0.4) / MAP_TH, 0)
        if act in WORK_STATIONS:
            idx = n.get("station_idx", slot) % len(WORK_STATIONS[act])
            tx, ty, facing = WORK_STATIONS[act][idx]
            return (tx / MAP_TW, ty / MAP_TH, facing)
        sx, sy = self._slot_pos(n["node"], slot)
        return (sx, sy, 0)

    def connect_db(self) -> None:
        if not DATABASE_URL or psycopg is None:
            log.warning("Running in memory mode (no PostgreSQL).")
            return
        for attempt in range(1, 8):
            try:
                conn = psycopg.connect(DATABASE_URL, autocommit=True, row_factory=dict_row)
                if INIT_SQL_PATH.exists():
                    conn.execute(INIT_SQL_PATH.read_text(encoding="utf-8"))
                self.conn = conn
                self.db_mode = "postgres"
                log.info("Connected to PostgreSQL (%s)", self.world_id)
                self._bootstrap_db()
                return
            except Exception as exc:
                log.warning("DB connect attempt %d failed: %s", attempt, exc)
                time.sleep(1.5)
        log.error("Falling back to memory mode.")

    def close_db(self) -> None:
        if self.conn is not None:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None

    def _bootstrap_db(self) -> None:
        assert self.conn is not None
        self.conn.execute(
            """
            INSERT INTO worlds (world_id, name, theme)
            VALUES (%s, %s, %s)
            ON CONFLICT (world_id) DO UPDATE SET name = EXCLUDED.name, theme = EXCLUDED.theme
            """,
            (self.world_id, self.config["name"], self.config["theme"]),
        )
        self.conn.execute(
            """
            INSERT INTO world_state (world_id, phase, tension, day_count)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (world_id) DO NOTHING
            """,
            (self.world_id, "calm", 0.0, self.day_count),
        )
        ws = self.conn.execute(
            "SELECT day_count, external_signal FROM world_state WHERE world_id = %s",
            (self.world_id,),
        ).fetchone()
        if ws:
            self.day_count = int(ws["day_count"])
            sig = ws["external_signal"]
            if isinstance(sig, dict):
                self.external_signal = sig
                self.hour = float(sig.get("hour", self.hour))
                if isinstance(sig.get("resources"), dict):
                    self.resources = {k: int(v) for k, v in sig["resources"].items()}
                if isinstance(sig.get("unlocked_buildings"), list):
                    valid_ids = {b["id"] for b in BUILDINGS}
                    self.unlocked_buildings = [b for b in sig["unlocked_buildings"] if isinstance(b, str) and (b in valid_ids or re.fullmatch(r"(?:farm|market|workshop|east_village|south_village)_(?:[2-9]|[1-9][0-9]+)", b))]
                if isinstance(sig.get("weather"), str):
                    self.weather = sig["weather"]

        for n in self.npcs.values():
            self.conn.execute(
                """
                INSERT INTO npcs (npc_id, world_id, name, role, color, hunger, energy, mood, credits, x, y, current_action)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (world_id, npc_id) DO UPDATE
                SET name = EXCLUDED.name, role = EXCLUDED.role, color = EXCLUDED.color
                """,
                (
                    n["npc_id"], self.world_id, n["name"], n["role"], n["color"],
                    n["hunger"], n["energy"], n["mood"], n["credits"], n["x"], n["y"], n["current_action"],
                ),
            )

        saved_npcs = self.conn.execute(
            "SELECT npc_id, hunger, energy, mood, credits FROM npcs WHERE world_id = %s",
            (self.world_id,),
        ).fetchall()
        progress = (self.external_signal or {}).get("npc_progress", {})
        for saved in saved_npcs:
            npc = self.npcs.get(saved["npc_id"])
            if not npc:
                continue
            for key in ("hunger", "energy", "mood", "credits"):
                npc[key] = saved[key]
            saved_progress = progress.get(npc["npc_id"], {})
            for key in ("skills", "skill_xp", "level"):
                if key in saved_progress:
                    npc[key] = saved_progress[key]

        evs = self.conn.execute(
            """
            SELECT event_id, npc_id, target_npc_id, action, location, value, payload_json, created_at
            FROM npc_events WHERE world_id = %s ORDER BY created_at DESC LIMIT 24
            """,
            (self.world_id,),
        ).fetchall()
        cnt = self.conn.execute(
            "SELECT COUNT(*) AS c FROM npc_events WHERE world_id = %s",
            (self.world_id,),
        ).fetchone()
        self.total_events_Estimate = int(cnt["c"]) if cnt else len(evs)
        self.recent_events = [
            {
                "event_id": int(e["event_id"]),
                "npc_id": e["npc_id"],
                "npc_name": self.npcs.get(e["npc_id"], {}).get("name", e["npc_id"]),
                "action": e["action"],
                "emoji": ACTION_EMOJI.get(e["action"], "•"),
                "location": e["location"],
                "value": e["value"],
                "message": (e["payload_json"] or {}).get("message") if isinstance(e["payload_json"], dict) else None,
                "ts": e["created_at"].isoformat(),
            }
            for e in evs
        ]

    def _persist_event(
        self,
        npc_id: str,
        action: str,
        location: str | None = None,
        target_npc_id: str | None = None,
        value: float | None = None,
        message: str | None = None,
        extra: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {}
        if message:
            payload["message"] = message
        if extra:
            payload.update(extra)
        ev_id = int(time.time() * 1000) % 1_000_000_000
        ts_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

        if self.conn is not None and Jsonb is not None:
            try:
                row = self.conn.execute(
                    """
                    INSERT INTO npc_events (world_id, npc_id, target_npc_id, action, location, value, payload_json)
                    VALUES (%s,%s,%s,%s,%s,%s,%s)
                    RETURNING event_id, created_at
                    """,
                    (self.world_id, npc_id, target_npc_id, action, location, value, Jsonb(payload) if payload else None),
                ).fetchone()
                if row:
                    ev_id = int(row["event_id"])
                    ts_iso = row["created_at"].isoformat()
            except Exception as exc:
                log.warning("Event persist failed: %s", exc)

        self.total_events_Estimate += 1
        ev = {
            "event_id": ev_id,
            "npc_id": npc_id,
            "npc_name": self.npcs.get(npc_id, {}).get("name", "Sistema" if npc_id == "system" else npc_id),
            "action": action,
            "emoji": ACTION_EMOJI.get(action, "•"),
            "location": location,
            "value": value,
            "message": message,
            "ts": ts_iso,
        }
        self.recent_events.insert(0, ev)
        del self.recent_events[30:]
        return ev

    def _persist_state(self) -> None:
        if self.conn is None:
            return
        try:
            sig = dict(self.external_signal) if isinstance(self.external_signal, dict) else {}
            sig["resources"] = self.resources
            sig["unlocked_buildings"] = self.unlocked_buildings
            sig["hour"] = round(self.hour, 2)
            sig["weather"] = self.weather
            sig["npc_progress"] = {
                npc_id: {key: n[key] for key in ("skills", "skill_xp", "level")}
                for npc_id, n in self.npcs.items()
            }
            self.external_signal = sig
            self.conn.execute(
                """
                UPDATE world_state
                SET phase='calm', tension=0, day_count=%s, external_signal=%s, updated_at=NOW()
                WHERE world_id=%s
                """,
                (self.day_count, Jsonb(sig) if Jsonb else None, self.world_id),
            )
            for n in self.npcs.values():
                self.conn.execute(
                    """
                    UPDATE npcs
                    SET hunger=%s, energy=%s, mood=%s, credits=%s, x=%s, y=%s, current_action=%s, updated_at=NOW()
                    WHERE world_id=%s AND npc_id=%s
                    """,
                    (
                        n["hunger"], n["energy"], n["mood"], n["credits"],
                        n["x"], n["y"], n["current_action"], self.world_id, n["npc_id"],
                    ),
                )
        except Exception as exc:
            log.warning("State persist failed: %s", exc)

    def _next_building(self) -> dict[str, Any] | None:
        for b in BUILDINGS:
            if b["id"] not in self.unlocked_buildings:
                return b
        # Upgrade the least developed settlement or building next.
        bases = ("east_village", "south_village", "farm", "market", "workshop")
        levels = {base: max([1] + [int(item[len(base) + 1:]) for item in self.unlocked_buildings
                                    if re.fullmatch(re.escape(base) + r"_[0-9]+", item)]) for base in bases}
        base = min(bases, key=lambda item: levels[item])
        level = levels[base] + 1
        completed = sum(value - 1 for value in levels.values())
        names = {"farm": "Huerto", "market": "Mercado", "workshop": "Forja",
                 "east_village": "Aldea del Este", "south_village": "Aldea del Sur"}
        bonuses = {"farm": "+3 comida por cosecha", "market": "+10 monedas por venta",
                   "workshop": "+2 madera y piedra por trabajo", "east_village": "+2 madera por trabajo",
                   "south_village": "+2 comida por cosecha"}
        return {"id": f"{base}_{level}", "base": base, "level": level,
                "name": f"{names[base]} nivel {level}", "wood": min(100000, 75 + completed * 10),
                "stone": min(100000, 60 + completed * 8), "bonus": bonuses[base]}

    def _gain_xp(self, n: dict[str, Any], action: str) -> None:
        skill = SKILL_FOR_ACTION.get(action)
        if not skill:
            return
        tower_bonus = 6 if "tower" in self.unlocked_buildings else 0
        n["skill_xp"][skill] = n["skill_xp"].get(skill, 0) + random.randint(15, 23) + tower_bonus
        cur = n["skills"].get(skill, 1)
        needed = cur * 42
        if n["skill_xp"][skill] >= needed:
            n["skill_xp"][skill] -= needed
            n["skills"][skill] = cur + 1
            n["level"] = 1 + sum(v - 1 for v in n["skills"].values())
            n["celebrate_ticks"] = 22
            n["bubble"] = "⭐"
            n["bubble_ticks"] = 24
            n["reward_text"] = f"⭐ {skill.capitalize()} Nv.{cur + 1}"
            n["reward_ticks"] = 24
            self._persist_event(
                n["npc_id"], "level_up", skill, value=cur + 1,
                message=f"⭐ {n['name']} subió {skill} a nivel {cur + 1}",
            )

    def _set_task(self, n: dict[str, Any], act: str, dest: str, label: str, target_id: str | None = None) -> None:
        n["pending_action"] = act
        n["pending_target"] = target_id
        n["working"] = False
        n["action_progress"] = 0.0
        if act == "chop":
            avail = [i for i in range(4) if i not in self.felled_trees]
            n["station_idx"] = random.choice(avail) if avail else (n["slot"] % 4)
        else:
            n["station_idx"] = n["slot"] % 4
        n["path"] = find_path(n["node"], dest)[1:]
        n["task_label"] = label

    def _assign_next_task(self, n: dict[str, Any]) -> None:
        is_night = self.hour >= 21.5 or self.hour < 5.5

        # Priority 1: survival needs
        if n["hunger"] > 62 and self.resources["food"] > 0:
            self._set_task(n, "eat", "house1", "Hambriento → a comer")
            return
        if n["energy"] < 26 or (is_night and n["energy"] < 82):
            dest = "house2" if ("house2" in self.unlocked_buildings and n["slot"] % 2 == 1) else "house1"
            lbl = "Noche → a dormir" if is_night else "Agotado → a descansar"
            self._set_task(n, "sleep", dest, lbl)
            return

        # Unhappy villagers take a social break before returning to work.
        if n["mood"] < MOOD_LOW:
            self._set_task(n, "chat", "hub", "Desanimado → a charlar 💬")
            return

        # Priority 2: cooperative Age of Empires construction when resources ready!
        nxt = self._next_building()
        if nxt and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
            dest = nxt.get("base", nxt["id"])
            dest = dest if dest in NODES else "hub"
            self._set_task(n, "build", dest, f"Construir {nxt['name']}", target_id=nxt["id"])
            return

        # Priority 3: smart gathering weighted by village needs + villager specialty
        w_chop = 1.6 + (2.6 if nxt and self.resources["wood"] < nxt["wood"] else 0.0)
        w_mine = 1.3 + (2.7 if nxt and self.resources["stone"] < nxt["stone"] else 0.0)
        food_target = max(40, len(self.npcs) * 20)
        w_farm = (2.4 if self.resources["food"] < 15 else 1.2) if "farm" in self.unlocked_buildings and self.resources["food"] < food_target else 0.0
        w_trade = 1.5 if "market" in self.unlocked_buildings else 0.0
        w_chat = (1.6 if self.weather == "festival" else 0.85) if not is_night else 0.2

        role_low = n["role"].lower()
        if "carpint" in role_low or "leñad" in role_low or "explor" in role_low:
            w_chop *= 1.35
        elif "agric" in role_low or "panad" in role_low or "chef" in role_low:
            if w_farm > 0:
                w_farm *= 1.45
        elif "comerc" in role_low:
            if w_trade > 0:
                w_trade *= 1.5

        choices = [(k, w) for k, w in [("chop", w_chop), ("mine", w_mine), ("farm", w_farm), ("trade", w_trade), ("chat", w_chat)] if w > 0]
        act = random.choices([k for k, _ in choices], weights=[w for _, w in choices], k=1)[0]

        dest_map = {
            "chop": "forest",
            "mine": random.choice(["quarry"] + (["south_village"] if "south_workshop" in self.unlocked_buildings else [])),
            "farm": random.choice(["farm"] + (["south_village"] if "south_farm" in self.unlocked_buildings else [])),
            "trade": random.choice(["market"] + (["east_village"] if "east_market" in self.unlocked_buildings else [])),
            "chat": random.choice(["hub"] + (["well"] if "well" in self.unlocked_buildings else []) + [v for v in ("east_village", "south_village") if v in self.unlocked_buildings]),
        }
        label_map = {
            "chop": "Hacia el bosque 🪵",
            "mine": "Hacia la cantera 🪨",
            "farm": "Hacia el huerto 🌾",
            "trade": "Hacia el mercado 🪙",
            "chat": "Hacia la plaza 💬",
        }
        dest = dest_map[act]
        if dest == "south_village":
            label_map[act] = "Hacia la aldea del Sur 🌾"
        elif dest == "east_village":
            label_map[act] = "Hacia la aldea del Este 🏘️"
        self._set_task(n, act, dest, label_map[act])

    def _begin_work(self, n: dict[str, Any]) -> None:
        act = n["pending_action"]
        if not act:
            return
        # Check if building was already finished by another cooperative villager while walking
        if act == "build":
            nxt = self._next_building()
            if not nxt or nxt["id"] != n.get("pending_target") or self.resources["wood"] < nxt["wood"] or self.resources["stone"] < nxt["stone"]:
                n["pending_action"] = None
                n["pending_target"] = None
                n["current_action"] = "idle"
                n["wait_ticks"] = 4
                return

        sx, sy, facing = self._station_pos(act, n)
        n["x"], n["y"], n["facing"] = sx, sy, facing
        n["moving"] = False
        n["working"] = True
        n["current_action"] = act
        dur = max(8, int(WORK_DURATION_TICKS.get(act, 20) / max(1.0, self.speed * 0.45)))
        if act in WORK_MOOD_COST and n["mood"] < MOOD_LOW:
            dur = int(dur * 1.5)
        n["work_ticks_total"] = dur
        n["work_ticks_left"] = dur
        n["action_progress"] = 0.02
        n["bubble"] = ACTION_EMOJI.get(act, "✨")
        n["bubble_ticks"] = dur + 6

        work_labels = {
            "chop": "Talando madera…",
            "mine": "Picando mineral…",
            "farm": "Cuidando cultivos…",
            "build": f"Construyendo {(self._next_building() or {}).get('name', 'obra')}…",
            "eat": "Comiendo junto al horno…",
            "sleep": "Durmiendo plácidamente…",
            "trade": "Negociando en el puesto…",
            "chat": "Charlando en la plaza…",
        }
        n["task_label"] = work_labels.get(act, "Trabajando…")

        if act == "chat":
            others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
            partner = min(others, key=lambda o: (o["x"] - n["x"]) ** 2 + (o["y"] - n["y"]) ** 2) if others else None
            pair = random.choice(SOCIAL_LINES)
            n["speech"] = pair[0]
            n["speech_ticks"] = dur + 8
            if partner and ((partner["x"] - n["x"]) ** 2 + (partner["y"] - n["y"]) ** 2) < 0.05:
                partner["speech"] = pair[1]
                partner["speech_ticks"] = dur + 8

    def _complete_work(self, n: dict[str, Any]) -> None:
        act = n["pending_action"] or n["current_action"]
        target_id = n.get("pending_target")
        n["pending_action"] = None
        n["pending_target"] = None
        n["working"] = False
        n["action_progress"] = 0.0
        n["current_action"] = "idle"

        workshop_bonus = (1 if "workshop" in self.unlocked_buildings else 0) + 2 * sum(bool(re.fullmatch(r"workshop_[0-9]+", b)) for b in self.unlocked_buildings)

        if act in ("chop", "mine", "farm"):
            n["mood"] = clamp(n["mood"] - WORK_MOOD_COST[act])

        if act == "chop":
            gain = 2 + n["skills"].get("tala", 1) + workshop_bonus + (2 * sum(bool(re.fullmatch(r"east_village(?:_[0-9]+)?", b)) for b in self.unlocked_buildings))
            self.resources["wood"] += gain
            n["energy"] = clamp(n["energy"] - 7)
            n["task_label"] = f"Taló +{gain} madera"
            n["reward_text"] = f"+{gain} 🪵"
            n["reward_ticks"] = 20
            self.felled_trees[n.get("station_idx", 0) % 4] = 95
            self._gain_xp(n, "chop")
            self._persist_event(n["npc_id"], "chop", "bosque", value=gain, message=f"{n['name']} taló +{gain} madera")

        elif act == "mine":
            gain = 2 + n["skills"].get("canteria", 1) + workshop_bonus + (2 if "south_workshop" in self.unlocked_buildings else 0)
            self.resources["stone"] += gain
            n["energy"] = clamp(n["energy"] - 8)
            n["task_label"] = f"Picó +{gain} piedra"
            n["reward_text"] = f"+{gain} 🪨"
            n["reward_ticks"] = 20
            self._gain_xp(n, "mine")
            location = "aldea_sur" if n["node"] == "south_village" else "cantera"
            self._persist_event(n["npc_id"], "mine", location, value=gain, message=f"{n['name']} extrajo +{gain} piedra" + (" en la aldea del Sur" if location == "aldea_sur" else ""))

        elif act == "farm":
            mult = 2 if "windmill" in self.unlocked_buildings else 1
            rain_bonus = 2 if self.weather == "rain" else 0
            gain = (2 + n["skills"].get("agricultura", 1)) * mult + rain_bonus + (3 * sum(bool(re.fullmatch(r"farm_[0-9]+", b)) for b in self.unlocked_buildings)) + (2 * sum(bool(re.fullmatch(r"south_village(?:_[0-9]+)?", b)) for b in self.unlocked_buildings)) + (2 if "east_bakery" in self.unlocked_buildings else 0) + (3 if "south_farm" in self.unlocked_buildings else 0)
            self.resources["food"] += gain
            self.crop_stage = 0.22
            n["energy"] = clamp(n["energy"] - 5)
            n["task_label"] = f"Cosechó +{gain} comida"
            n["reward_text"] = f"+{gain} 🌾"
            n["reward_ticks"] = 20
            self._gain_xp(n, "farm")
            self._persist_event(n["npc_id"], "farm", "huerto", value=gain, message=f"{n['name']} cosechó +{gain} comida")

        elif act == "build":
            nxt = self._next_building()
            if nxt and (target_id is None or nxt["id"] == target_id) and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
                self.resources["wood"] -= nxt["wood"]
                self.resources["stone"] -= nxt["stone"]
                self.unlocked_buildings.append(nxt["id"])
                self.build_progress.pop(nxt["id"], None)
                n["mood"] = clamp(n["mood"] - WORK_MOOD_COST["build"])
                for villager in self.npcs.values():
                    villager["mood"] = clamp(villager["mood"] + 12)
                n["celebrate_ticks"] = 26
                n["speech"] = f"¡{nxt['name']} listo!"
                n["speech_ticks"] = 28
                n["reward_text"] = f"🏗️ {nxt['name']}"
                n["reward_ticks"] = 28
                n["task_label"] = f"Construyó {nxt['name']}"
                self._gain_xp(n, "build")
                self._persist_event(
                    n["npc_id"], "build", nxt["id"], value=len(self.unlocked_buildings),
                    message=f"🏗️ ¡{n['name']} inauguró {nxt['name']}!",
                    extra={"building_id": nxt["id"], "bonus": nxt["bonus"]},
                )
                self._persist_state()

        elif act == "eat":
            if self.resources["food"] > 0:
                food_used = min(MEAL_FOOD_COST, self.resources["food"])
                self.resources["food"] -= food_used
                n["hunger"] = clamp(n["hunger"] - 68)
                n["energy"] = clamp(n["energy"] + 10)
                n["mood"] = clamp(n["mood"] + 10)
                n["task_label"] = "Recargó fuerzas"
                n["reward_text"] = "🍙 ¡Delicioso!"
                n["reward_ticks"] = 18
                self._persist_event(n["npc_id"], "eat", "casa", value=-food_used, message=f"{n['name']} comió pan recién horneado (-{food_used} comida)")

        elif act == "sleep":
            bonus = 75 if n["node"] == "house2" else 65
            n["energy"] = clamp(n["energy"] + bonus)
            n["mood"] = clamp(n["mood"] + 8)
            n["task_label"] = "Descansado al 100%"
            n["reward_text"] = "+⚡ Energía"
            n["reward_ticks"] = 18
            self._persist_event(n["npc_id"], "sleep", n["node"], value=bonus, message=f"{n['name']} descansó en {n['node']}")

        elif act == "trade":
            gain = random.randint(10, 20) + n["skills"].get("comercio", 1) * 3 + (10 * sum(bool(re.fullmatch(r"market_[0-9]+", b)) for b in self.unlocked_buildings)) + (8 if "east_market" in self.unlocked_buildings else 0)
            n["credits"] += gain
            n["mood"] = clamp(n["mood"] + 6)
            n["reward_text"] = f"+{gain} 🪙"
            n["reward_ticks"] = 20
            n["task_label"] = f"Vendió por +{gain} 🪙"
            self._gain_xp(n, "trade")
            location = "aldea_este" if n["node"] == "east_village" else "mercado"
            self._persist_event(n["npc_id"], "trade", location, value=gain, message=f"{n['name']} comerció (+{gain} monedas)" + (" en la aldea del Este" if location == "aldea_este" else ""))

        elif act == "chat":
            well_bonus = 4 if "well" in self.unlocked_buildings else 0
            n["mood"] = clamp(n["mood"] + 22 + well_bonus)
            n["task_label"] = "Charla animada"
            self._persist_event(n["npc_id"], "chat", "plaza", value=1, message=f"{n['name']}: \"{n['speech'] or '¡Buen día!'}\"")

        n["wait_ticks"] = max(4, int(10 / max(1.0, self.speed * 0.5)))

    async def step(self) -> None:
        async with self._lock:
            if self.paused:
                return
            self.tick_count += 1

            # Simulated 24h day/night clock
            self.hour += 0.022 * self.speed
            if self.hour >= 24.0:
                self.hour -= 24.0
                self.day_count += 1

            # Weather, crop growth, tree regrowth & transient banners
            if self.weather_ticks > 0:
                self.weather_ticks -= 1
                if self.weather_ticks == 0:
                    self.weather = "sunny"
            if self.stimulus_ticks > 0:
                self.stimulus_ticks -= 1
                if self.stimulus_ticks == 0:
                    self.stimulus_banner = None
            if self.supply_chest_ticks > 0:
                self.supply_chest_ticks -= 1

            if "farm" in self.unlocked_buildings:
                growth_rate = 0.009 if self.weather == "rain" else 0.0045
                if "well" in self.unlocked_buildings:
                    growth_rate *= 1.3
                self.crop_stage = min(1.0, self.crop_stage + growth_rate * self.speed)

            for tidx in list(self.felled_trees.keys()):
                self.felled_trees[tidx] -= int(max(1, self.speed))
                if self.felled_trees[tidx] <= 0:
                    del self.felled_trees[tidx]

            dt_scale = TICK_SECONDS / 0.7
            for n in self.npcs.values():
                if not (n["working"] and n["current_action"] == "sleep"):
                    n["hunger"] = clamp(n["hunger"] + 0.48 * self.speed * dt_scale)
                    n["energy"] = clamp(n["energy"] - 0.36 * self.speed * dt_scale)
                else:
                    # Smooth live energy recovery while visibly sleeping!
                    n["energy"] = clamp(n["energy"] + 1.2 * self.speed * dt_scale)

                n["slow"] = (n["hunger"] > 66 or n["energy"] < 24) and n["boost_ticks"] <= 0
                for timer_key in ("bubble_ticks", "speech_ticks", "reward_ticks", "celebrate_ticks", "boost_ticks"):
                    if n[timer_key] > 0:
                        n[timer_key] -= 1

                # Phase A: walking along road graph
                if n["path"]:
                    nxt_node = n["path"][0]
                    tx, ty = self._slot_pos(nxt_node, n["slot"])
                    dx = tx - n["x"]
                    dy = ty - n["y"]
                    dist = (dx * dx + dy * dy) ** 0.5
                    speed_mult = 1.45 if n["boost_ticks"] > 0 else (0.50 if n["slow"] else 1.0)
                    step_len = 0.0046 * self.speed * speed_mult
                    if abs(dx) > abs(dy):
                        n["facing"] = 2 if dx < 0 else 3
                    else:
                        n["facing"] = 1 if dy < 0 else 0

                    if dist > step_len:
                        n["x"] += (dx / dist) * step_len
                        n["y"] += (dy / dist) * step_len
                        n["moving"] = True
                        n["working"] = False
                        n["current_action"] = "idle"
                    else:
                        n["x"], n["y"] = tx, ty
                        n["node"] = nxt_node
                        n["path"].pop(0)
                        if not n["path"]:
                            n["moving"] = False
                            self._begin_work(n)

                # Phase B: actively performing animated on-site work!
                elif n["working"]:
                    n["moving"] = False
                    n["work_ticks_left"] -= 1
                    done_ratio = 1.0 - (n["work_ticks_left"] / max(1, n["work_ticks_total"]))
                    n["action_progress"] = round(clamp(done_ratio * 100.0, 2.0, 100.0) / 100.0, 3)
                    if n["current_action"] == "build" and n.get("pending_target"):
                        bid = n["pending_target"]
                        self.build_progress[bid] = max(self.build_progress.get(bid, 0.0), n["action_progress"])
                    if n["work_ticks_left"] <= 0:
                        self._complete_work(n)

                # Phase C: already at destination node with pending_action, or idle cooldown
                else:
                    n["moving"] = False
                    if n["pending_action"]:
                        self._begin_work(n)
                    elif n["wait_ticks"] > 0:
                        n["wait_ticks"] -= 1
                    else:
                        self._assign_next_task(n)
                        if n["pending_action"] and not n["path"]:
                            self._begin_work(n)

            if self.tick_count % 22 == 0:
                self._persist_state()
            await self._broadcast()

    async def interact_npc(self, npc_id: str, body: InteractBody | None = None) -> dict[str, Any]:
        cmd = (body.command if body else "greet").lower()
        async with self._lock:
            n = self.npcs.get(npc_id)
            if not n:
                raise HTTPException(status_code=404, detail="NPC not found")

            if cmd == "feed":
                if self.resources["food"] < RATION_FOOD_COST:
                    raise HTTPException(status_code=409, detail="No hay comida suficiente para una ración")
                self.resources["food"] -= RATION_FOOD_COST
                n["hunger"] = clamp(n["hunger"] - 55)
                n["mood"] = clamp(n["mood"] + 12)
                n["celebrate_ticks"] = 16
                n["bubble"] = "🍙"
                n["bubble_ticks"] = 22
                n["reward_text"] = "-55 Hambre 🍙"
                n["reward_ticks"] = 22
                n["speech"] = "¡Gracias por la comida!"
                n["speech_ticks"] = 22
                self._persist_event(n["npc_id"], "gift", n["node"], value=55, message=f"🍙 Diste una ración a {n['name']} (-{RATION_FOOD_COST} comida)")

            elif cmd == "boost":
                n["energy"] = clamp(n["energy"] + 50)
                n["boost_ticks"] = 90
                n["celebrate_ticks"] = 14
                n["bubble"] = "⚡"
                n["bubble_ticks"] = 22
                n["reward_text"] = "⚡ ¡Velocidad!"
                n["reward_ticks"] = 22
                n["speech"] = "¡A tope de energía!"
                n["speech_ticks"] = 22
                self._persist_event(n["npc_id"], "gift", n["node"], value=50, message=f"⚡ Impulso de energía para {n['name']}")

            elif cmd == "assign" and body and body.task:
                task = body.task
                dest_for = {
                    "chop": ("forest", "Orden: ir a talar 🪵"),
                    "mine": ("quarry", "Orden: ir a cantera 🪨"),
                    "farm": ("farm" if "farm" in self.unlocked_buildings else "forest", "Orden: cosechar 🌾"),
                    "trade": ("market" if "market" in self.unlocked_buildings else "hub", "Orden: comerciar 🪙"),
                    "sleep": ("house2" if "house2" in self.unlocked_buildings and n["slot"] % 2 == 1 else "house1", "Orden: ir a descansar 💤"),
                    "chat": ("hub", "Orden: ir a charlar 💬"),
                }
                if task == "build":
                    nxt = self._next_building()
                    if nxt:
                        if self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
                            dest = nxt.get("base", nxt["id"])
                            self._set_task(n, "build", dest if dest in NODES else "hub", f"Orden: construir {nxt['name']}", target_id=nxt["id"])
                            n["speech"] = f"¡Voy a construir {nxt['name']}!"
                        else:
                            need_wood = self.resources["wood"] < nxt["wood"]
                            act_g = "chop" if need_wood else "mine"
                            self._set_task(n, act_g, "forest" if need_wood else "quarry", f"Reuniendo para {nxt['name']}")
                            n["speech"] = f"Faltan recursos para {nxt['name']}, ¡voy!"
                elif task in dest_for:
                    actual_act = "chop" if (task == "farm" and "farm" not in self.unlocked_buildings) else (
                        "chat" if (task == "trade" and "market" not in self.unlocked_buildings) else task
                    )
                    dest, lbl = dest_for[task]
                    self._set_task(n, actual_act, dest, lbl)
                    n["speech"] = "¡En marcha!"
                n["speech_ticks"] = 20
                if n["pending_action"] and not n["path"]:
                    self._begin_work(n)
                self._persist_event(n["npc_id"], "stimulus", n["node"], value=1, message=f"🎯 Asignaste '{task}' a {n['name']}")

            else:
                n["mood"] = clamp(n["mood"] + 8)
                n["celebrate_ticks"] = 12
                n["bubble"] = "👋"
                n["bubble_ticks"] = 20
                n["speech"] = random.choice(["¡Hola! 👋", "¡Qué gran día en el valle!", "¡Seguimos construyendo!", "¡Todo persiste en Postgres!"])
                n["speech_ticks"] = 22
                self._persist_event(n["npc_id"], "chat", n["node"], value=1, message=f"👋 Saludaste a {n['name']}")

            await self._broadcast()
            return self.snapshot()

    async def apply_stimulus(self, body: StimulusBody) -> dict[str, Any]:
        async with self._lock:
            kind = (body.kind or "generic").lower().strip()
            msg = body.message

            if kind in ("rain", "storm", "lluvia"):
                self.weather = "rain"
                self.weather_ticks = 260
                msg = msg or "🌧️ Frente de lluvia sobre el valle (cultivos ×2 velocidad)"
            elif kind in ("sun", "sunny", "clear", "sol"):
                self.weather = "sunny"
                self.weather_ticks = 0
                msg = msg or "☀️ Cielo despejado y soleado en la aldea"
            elif kind in ("festival", "fiesta", "celebrate"):
                self.weather = "festival"
                self.weather_ticks = 240
                for n in self.npcs.values():
                    n["mood"] = clamp(n["mood"] + 20)
                    n["celebrate_ticks"] = 24
                msg = msg or "🌸 ¡Festival del Valle! Pétalos, fuegos y +20 ánimo"
            elif kind in ("supply", "drop", "chest", "suministros"):
                self.resources["wood"] += 12
                self.resources["stone"] += 12
                self.resources["food"] += 10
                self.supply_chest_ticks = 140
                for n in self.npcs.values():
                    n["celebrate_ticks"] = 16
                msg = msg or "📦 ¡Cofre Cloud recibido en la plaza! (+12🪵 +12🪨 +10🌾)"
            else:
                msg = msg or f"📡 Señal IoT [{body.source}/{body.kind}]: {body.value if body.value is not None else 'OK'}"

            self.stimulus_banner = {
                "source": body.source,
                "kind": kind,
                "value": body.value,
                "message": msg,
                "ts": time.strftime("%H:%M:%S"),
            }
            self.stimulus_ticks = 95

            sig = dict(self.external_signal) if isinstance(self.external_signal, dict) else {}
            sig["last_stimulus"] = {
                "source": body.source,
                "kind": body.kind,
                "value": body.value,
                "message": msg,
                "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
            self.external_signal = sig
            self._persist_event("system", "stimulus", "torre_iot", value=body.value, message=msg, extra={"source": body.source, "kind": body.kind})
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def reset_village(self) -> dict[str, Any]:
        async with self._lock:
            self.day_count = 1
            self.hour = 8.5
            start_res = self.config.get("starting_resources") or {}
            self.resources = {
                "wood": int(start_res.get("wood", 6)),
                "stone": int(start_res.get("stone", 4)),
                "food": int(start_res.get("food", 16)),
            }
            self.unlocked_buildings = []
            self.build_progress = {}
            self.weather = "sunny"
            self.weather_ticks = 0
            self.felled_trees = {}
            self.crop_stage = 0.35
            self._init_npcs()
            self._persist_event("system", "reset", "aldea", value=1, message="↺ Aldea reiniciada a Día 1 (1 casa inicial)")
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    def get_sql_telemetry(self) -> dict[str, Any]:
        queries = {
            "recent": (
                "SELECT event_id, npc_id, action, location, value, created_at\n"
                "FROM npc_events\n"
                f"WHERE world_id = '{self.world_id}'\n"
                "ORDER BY created_at DESC LIMIT 10;"
            ),
            "by_action": (
                "SELECT action, COUNT(*) AS total_eventos,\n"
                "       COALESCE(ROUND(SUM(value)::numeric, 1), 0) AS suma_valor\n"
                "FROM npc_events\n"
                f"WHERE world_id = '{self.world_id}'\n"
                "GROUP BY action ORDER BY total_eventos DESC;"
            ),
            "by_npc": (
                "SELECT n.name, n.role, n.credits, ROUND(n.mood::numeric, 0) AS animo,\n"
                "       COUNT(e.event_id) AS acciones_registradas\n"
                "FROM npcs n LEFT JOIN npc_events e\n"
                "  ON n.world_id = e.world_id AND n.npc_id = e.npc_id\n"
                f"WHERE n.world_id = '{self.world_id}'\n"
                "GROUP BY n.npc_id, n.name, n.role, n.credits, n.mood\n"
                "ORDER BY acciones_registradas DESC;"
            ),
            "world_state": (
                "SELECT world_id, day_count, external_signal, updated_at\n"
                "FROM world_state\n"
                f"WHERE world_id = '{self.world_id}';"
            ),
        }

        if self.conn is not None:
            try:
                cnt_row = self.conn.execute(
                    "SELECT COUNT(*) AS c FROM npc_events WHERE world_id = %s",
                    (self.world_id,),
                ).fetchone()
                total = int(cnt_row["c"]) if cnt_row else 0
                r_recent = self.conn.execute(
                    """
                    SELECT event_id, npc_id, action, COALESCE(location, '—') AS location,
                           value, to_char(created_at, 'HH24:MI:SS') AS hora
                    FROM npc_events WHERE world_id = %s ORDER BY created_at DESC LIMIT 10
                    """,
                    (self.world_id,),
                ).fetchall()
                r_action = self.conn.execute(
                    """
                    SELECT action, COUNT(*) AS total_eventos,
                           COALESCE(ROUND(SUM(value)::numeric, 1), 0)::float AS suma_valor
                    FROM npc_events WHERE world_id = %s
                    GROUP BY action ORDER BY total_eventos DESC
                    """,
                    (self.world_id,),
                ).fetchall()
                r_npc = self.conn.execute(
                    """
                    SELECT n.name, n.role, n.credits, ROUND(n.mood::numeric, 0)::int AS animo,
                           COUNT(e.event_id) AS acciones_registradas
                    FROM npcs n LEFT JOIN npc_events e
                      ON n.world_id = e.world_id AND n.npc_id = e.npc_id
                    WHERE n.world_id = %s
                    GROUP BY n.npc_id, n.name, n.role, n.credits, n.mood
                    ORDER BY acciones_registradas DESC
                    """,
                    (self.world_id,),
                ).fetchall()
                r_ws = self.conn.execute(
                    """
                    SELECT world_id, day_count, external_signal,
                           to_char(updated_at, 'HH24:MI:SS') AS actualizado
                    FROM world_state WHERE world_id = %s
                    """,
                    (self.world_id,),
                ).fetchall()
                return {
                    "db_mode": self.db_mode,
                    "world_id": self.world_id,
                    "total_events": total,
                    "queries": queries,
                    "results": {
                        "recent": [dict(x) for x in r_recent],
                        "by_action": [dict(x) for x in r_action],
                        "by_npc": [dict(x) for x in r_npc],
                        "world_state": [
                            {**dict(x), "external_signal": json.dumps(x["external_signal"], ensure_ascii=False)}
                            for x in r_ws
                        ],
                    },
                }
            except Exception as exc:
                log.warning("SQL telemetry fallback: %s", exc)

        # In-memory fallback so local dev without Docker still displays live tables
        by_act: dict[str, dict[str, Any]] = {}
        for e in self.recent_events:
            a = e["action"]
            rec = by_act.setdefault(a, {"action": a, "total_eventos": 0, "suma_valor": 0.0})
            rec["total_eventos"] += 1
            if e["value"] is not None:
                rec["suma_valor"] = round(rec["suma_valor"] + float(e["value"]), 1)

        return {
            "db_mode": self.db_mode,
            "world_id": self.world_id,
            "total_events": self.total_events_Estimate,
            "queries": queries,
            "results": {
                "recent": [
                    {
                        "event_id": e["event_id"],
                        "npc_id": e["npc_id"],
                        "action": e["action"],
                        "location": e["location"] or "—",
                        "value": e["value"],
                        "hora": e["ts"][11:19] if len(e["ts"]) >= 19 else e["ts"],
                    }
                    for e in self.recent_events[:10]
                ],
                "by_action": sorted(by_act.values(), key=lambda x: -x["total_eventos"]),
                "by_npc": [
                    {
                        "name": n["name"],
                        "role": n["role"],
                        "credits": n["credits"],
                        "animo": round(n["mood"]),
                        "acciones_registradas": sum(1 for e in self.recent_events if e["npc_id"] == n["npc_id"]),
                    }
                    for n in self.npcs.values()
                ],
                "world_state": [
                    {
                        "world_id": self.world_id,
                        "day_count": self.day_count,
                        "external_signal": json.dumps(
                            {"resources": self.resources, "unlocked_buildings": self.unlocked_buildings, "weather": self.weather},
                            ensure_ascii=False,
                        ),
                        "actualizado": time.strftime("%H:%M:%S"),
                    }
                ],
            },
        }

    def snapshot(self) -> dict[str, Any]:
        hh = int(self.hour)
        mm = int((self.hour - hh) * 60)
        return {
            "world": {
                "world_id": self.world_id,
                "name": self.config["name"],
                "theme": self.config.get("theme", "village"),
                "season": self.config.get("season", "spring"),
                "grid": {"width": int(MAP_TW), "height": int(MAP_TH)},
                "palette": self.config.get("palette", {}),
            },
            "state": {
                "resources": self.resources,
                "unlocked_buildings": self.unlocked_buildings,
                "all_buildings": BUILDINGS,
                "next_building": self._next_building(),
                "build_progress": self.build_progress,
                "weather": self.weather,
                "crop_stage": round(self.crop_stage, 2),
                "felled_trees": list(self.felled_trees.keys()),
                "supply_chest": self.supply_chest_ticks > 0,
                "stimulus_banner": self.stimulus_banner,
                "total_events": self.total_events_Estimate,
                "day_count": self.day_count,
                "hour": round(self.hour, 2),
                "clock": f"{hh:02d}:{mm:02d}",
                "paused": self.paused,
                "speed": self.speed,
                "db_mode": self.db_mode,
            },
            "npcs": list(self.npcs.values()),
            "events": self.recent_events[:18],
        }

    async def _broadcast(self) -> None:
        if not self.clients:
            return
        payload = json.dumps(self.snapshot(), ensure_ascii=False)
        dead: list[asyncio.Queue[str]] = []
        for q in list(self.clients):
            try:
                if q.full():
                    q.get_nowait()
                q.put_nowait(payload)
            except Exception:
                dead.append(q)
        for q in dead:
            self.clients.discard(q)


def load_config() -> dict[str, Any]:
    return json.loads(WORLD_CONFIG_PATH.read_text(encoding="utf-8"))


store = WorldStore(load_config())


async def sim_loop() -> None:
    while True:
        await asyncio.sleep(TICK_SECONDS)
        try:
            await store.step()
        except Exception as exc:
            log.exception("Simulation tick error: %s", exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.connect_db()
    task = asyncio.create_task(sim_loop())
    try:
        yield
    finally:
        task.cancel()
        store.close_db()


app = FastAPI(title="EDEM Virtual Village", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(str(FRONTEND_DIR / "index.html"))


@app.get("/favicon.ico")
async def favicon() -> FileResponse:
    return FileResponse(str(FRONTEND_DIR / "assets/chars/woman_face.png"), media_type="image/png")


@app.get("/api/state")
async def get_state() -> dict[str, Any]:
    return store.snapshot()


@app.get("/api/sql")
async def get_sql() -> dict[str, Any]:
    return store.get_sql_telemetry()


@app.post("/api/npcs/{npc_id}/interact")
async def interact_npc(npc_id: str, body: InteractBody | None = None) -> dict[str, Any]:
    return await store.interact_npc(npc_id, body)


@app.post("/api/stimulus")
async def stimulus(body: StimulusBody) -> dict[str, Any]:
    return await store.apply_stimulus(body)


@app.post("/api/sim")
async def sim_control(body: SimControlBody) -> dict[str, Any]:
    if body.reset_village:
        return await store.reset_village()
    if body.paused is not None:
        store.paused = body.paused
    if body.speed is not None:
        store.speed = max(1.0, min(8.0, body.speed))
    await store._broadcast()
    return store.snapshot()


@app.get("/events")
async def sse_events() -> StreamingResponse:
    q: asyncio.Queue[str] = asyncio.Queue(maxsize=4)
    store.clients.add(q)

    async def gen():
        try:
            yield f"data: {json.dumps(store.snapshot(), ensure_ascii=False)}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            store.clients.discard(q)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
