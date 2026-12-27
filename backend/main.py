from __future__ import annotations

import asyncio
import copy
import hmac
import json
import logging
import math
import os
import random
import re
import time
import urllib.error
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.travel import TravelLedger
from backend.worldgen import build_classic_layout, resolve_world_layout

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
TRAVEL_TOKEN = os.environ.get("TRAVEL_TOKEN", "")
TRAVEL_PEERS: dict[str, str] = json.loads(os.environ.get("TRAVEL_PEERS") or "{}")
TRAVEL_RETRY_SECONDS = 3
TRAVEL_STRANDED_SECONDS = max(1, int(os.environ.get("TRAVEL_STRANDED_SECONDS", "300")))


def _send_travel(url: str, operation: dict[str, Any]) -> None:
    request = urllib.request.Request(
        f"{url.rstrip('/')}/api/travel/receive",
        data=json.dumps(operation, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Village-Token": TRAVEL_TOKEN},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        if response.status != 200:
            raise RuntimeError(f"Respuesta inesperada: {response.status}")


def _home_reachable(url: str, world_id: str) -> bool:
    try:
        with urllib.request.urlopen(f"{url.rstrip('/')}/api/state", timeout=3) as response:
            data = json.load(response)
            return data["world"]["world_id"] == world_id and data["state"]["db_mode"] == "postgres"
    except (OSError, ValueError, KeyError, TypeError):
        return False


# Native pixel-art tile grid: 80 x 46 tiles @ 16px (1280 x 736)
MAP_TW = 80.0
MAP_TH = 46.0

ACTION_EMOJI = {
    "chop": "🪓",
    "mine": "⛏️",
    "farm": "🌾",
    "fish": "🎣",
    "research": "🔮",
    "tech": "🧬",
    "quest": "⚔️",
    "boss": "🐉",
    "relic": "🏺",
    "miracle": "✨",
    "explore": "🧭",
    "eat": "🍙",
    "sleep": "💤",
    "trade": "🪙",
    "chat": "💬",
    "build": "🏗️",
    "gift": "🎁",
    "stimulus": "📡",
    "level_up": "⭐",
    "travel_depart": "🌀",
    "travel_arrive": "🌍",
    "reset": "↺",
    "idle": "🚶",
}

SOCIAL_LINES = [
    ("¡Cómo crece la aldea!", "Da gusto trabajar así."),
    ("¿Qué tal el bosque?", "¡Sacando buena madera!"),
    ("El río baja cristalino.", "Ideal para el molino y pescar."),
    ("¿Vamos luego al mercado?", "¡Hecho, guardo monedas!"),
    ("Huele a pan recién hecho.", "El horno está a pleno rendimiento."),
    ("La cantera brilla hoy.", "¡Vetas llenas de mineral!"),
    ("Con lluvia el huerto vuela.", "¡Cosecha doble esta tarde!"),
    ("¿Viste el Portal de Mundos?", "Dicen que conecta con otras aldeas."),
]

# Default classic nodes exported for backward-compatibility with existing tests
_CLASSIC = build_classic_layout()
TILE_NODES: dict[str, tuple[float, float]] = {
    k: (float(v[0]), float(v[1])) for k, v in _CLASSIC["tile_nodes"].items()
}
NODES: dict[str, tuple[float, float]] = {
    k: (tx / MAP_TW, ty / MAP_TH) for k, (tx, ty) in TILE_NODES.items()
}

NEIGHBORS: dict[str, list[str]] = {
    "hub":           ["well", "east", "market", "tower", "portal"],
    "portal":        ["hub"],
    "well":          ["hub", "west"],
    "west":          ["well", "house1", "farm"],
    "house1":        ["west", "forest"],
    "forest":        ["house1"],
    "farm":          ["west", "windmill", "torii"],
    "windmill":      ["farm"],
    "torii":         ["farm"],
    "market":        ["hub", "south_village"],
    "tower":         ["hub"],
    "east":          ["hub", "house2", "workshop", "bridge"],
    "house2":        ["east"],
    "workshop":      ["east", "dock"],
    "dock":          ["workshop"],
    "bridge":        ["east", "quarry"],
    "quarry":        ["bridge", "east_village", "wonder"],
    "wonder":        ["quarry"],
    "east_village":  ["quarry"],
    "south_village": ["market"],
}

WORK_STATIONS: dict[str, list[tuple[float, float, int]]] = {
    k: [(float(s[0]), float(s[1]), int(s[2])) for s in rows]
    for k, rows in _CLASSIC["work_stations"].items()
}

# Multi-era Age of Empires building & wonder progression!
BUILDINGS: list[dict[str, Any]] = [
    {"id": "farm",           "name": "Huerto",              "wood": 10,  "stone": 0,  "bonus": "Desbloquea cultivos de comida"},
    {"id": "well",           "name": "Pozo de piedra",      "wood": 8,   "stone": 10, "bonus": "+Ánimo y riego del valle"},
    {"id": "market",         "name": "Mercado del Valle",   "wood": 16,  "stone": 12, "bonus": "Comercio de monedas de oro"},
    {"id": "house2",         "name": "Posada Roja",         "wood": 22,  "stone": 18, "bonus": "2ª vivienda y descanso rápido"},
    {"id": "windmill",       "name": "Molino de Viento",    "wood": 26,  "stone": 20, "bonus": "Cosecha de comida ×2"},
    {"id": "workshop",       "name": "Forja y Molino Agua", "wood": 30,  "stone": 24, "bonus": "Faroles nocturnos y +tala/cantera"},
    {"id": "tower",          "name": "Torre Cloud IoT",     "wood": 36,  "stone": 30, "bonus": "Antena de señales y +XP global"},
    {"id": "dock",           "name": "Embarcadero y Pesca", "wood": 40,  "stone": 28, "bonus": "Desbloquea pesca en la laguna 🎣"},
    {"id": "farm_2",         "base": "farm",     "name": "Huerto mejorado",     "wood": 44, "stone": 32, "bonus": "+3 comida por cosecha"},
    {"id": "torii",          "name": "Santuario Torii",     "wood": 48,  "stone": 36, "bonus": "Jardín zen: menor fatiga de ánimo"},
    {"id": "market_2",       "base": "market",   "name": "Mercado mejorado",    "wood": 52, "stone": 40, "bonus": "+10 monedas por venta"},
    {"id": "workshop_2",     "base": "workshop", "name": "Forja mejorada",      "wood": 58, "stone": 46, "bonus": "+2 madera y piedra por trabajo"},
    {"id": "east_village",   "name": "Aldea del Este",      "wood": 64,  "stone": 50, "bonus": "+2 madera por trabajo"},
    {"id": "south_village",  "name": "Aldea del Sur",       "wood": 72,  "stone": 58, "bonus": "+2 comida por cosecha"},
    {"id": "east_bakery",    "base": "east_village",  "name": "Panadería del Este", "wood": 78, "stone": 62, "bonus": "+2 comida por cosecha"},
    {"id": "south_farm",     "base": "south_village", "name": "Granja del Sur",     "wood": 84, "stone": 68, "bonus": "+3 comida por cosecha"},
    {"id": "east_market",    "base": "east_village",  "name": "Mercado del Este",   "wood": 90,  "stone": 74,  "bonus": "+8 monedas por venta"},
    {"id": "south_workshop", "base": "south_village", "name": "Taller del Sur",     "wood": 96,  "stone": 80,  "bonus": "+2 piedra por trabajo"},
    {"id": "academy",        "base": "tower",         "name": "Gran Academia Real", "wood": 104, "stone": 86,  "bonus": "Desbloquea investigación de Ciencia 🔮"},
    {"id": "wonder",         "name": "Gran Maravilla Solar","wood": 115, "stone": 95, "bonus": "Monumento legendario: +50% XP y rayos solares"},
    {"id": "observatory",    "base": "wonder",        "name": "Observatorio Astral","wood": 132, "stone": 110, "bonus": "Ciencia ×2 y atrae Meteoritos Estelares ☄️"},
    {"id": "airship_dock",   "base": "east_village",  "name": "Puerto de Dirigibles","wood": 148,"stone": 124, "bonus": "Despliega Nave Aérea Real 🎈 y +comercio aéreo"},
    {"id": "citadel",        "base": "hub",           "name": "Ciudadela Imperial", "wood": 166, "stone": 140, "bonus": "+4 recursos por trabajo y descanso imperial"},
    {"id": "astral_spire",   "base": "wonder",        "name": "Obelisco Cósmico",   "wood": 188, "stone": 160, "bonus": "+75% XP global, pilar de luz astral y +Ciencia"},
]

TECH_TREE: list[dict[str, Any]] = [
    {"id": "precision_irrigation",  "tier": 1, "icon": "💧", "name": "Riego de Precisión",        "cost": 15,  "bonus": "Cultivos ×1.5 velocidad y +3 🌾 por cosecha"},
    {"id": "runic_metallurgy",      "tier": 1, "icon": "⚒️", "name": "Metalurgia Rúnica",         "cost": 25,  "bonus": "+3 🪵 y +3 🪨 en cada tala y cantera"},
    {"id": "silk_guilds",           "tier": 2, "icon": "🧭", "name": "Rutas de Seda y Gremios",   "cost": 40,  "bonus": "+40% 🪙 en comercio y pesca"},
    {"id": "fauna_bond",            "tier": 2, "icon": "🐾", "name": "Vínculo con la Fauna",      "cost": 55,  "bonus": "Mascotas desde Nv.10 y -25% gasto de energía"},
    {"id": "quantum_iot",           "tier": 3, "icon": "📡", "name": "Red IoT Cuántica",          "cost": 75,  "bonus": "+45% XP en todas las profesiones y telemetría activa"},
    {"id": "imperial_airships",     "tier": 3, "icon": "🎈", "name": "Aeronáutica Imperial",      "cost": 100, "bonus": "Despliega Dirigible Real extra 🎈 y +30% velocidad al caminar"},
    {"id": "dimensional_resonance", "tier": 4, "icon": "🌀", "name": "Resonancia Interdimensional","cost": 135, "bonus": "Portal Astral potenciado (+15🔮 +25🪙 por viaje y más meteoritos)"},
    {"id": "solar_ascension",       "tier": 4, "icon": "☀️", "name": "Ascensión Solar",           "cost": 180, "bonus": "Edad de Oro: polvo estelar, +100% XP y +6🔮 cada amanecer"},
]

QUEST_TEMPLATES: list[dict[str, Any]] = [
    {
        "id": "ruins_cipher", "icon": "🗿", "title": "Códice de las Ruinas", "poi": "ruins",
        "skill": "ciencia", "steps": 2, "elite": False,
        "desc": "Descifrar glifos ancestrales grabados en el monolito salvaje",
        "rewards": {"science": 28, "credits": 50},
        "reward_summary": "+28🔮 +50🪙",
    },
    {
        "id": "crystal_expedition", "icon": "💎", "title": "Expedición a la Gruta", "poi": "crystal_cave",
        "skill": "canteria", "steps": 2, "elite": False,
        "desc": "Extraer geodas luminosas en los riscos de cristal",
        "rewards": {"stone": 32, "science": 20},
        "reward_summary": "+32🪨 +20🔮",
    },
    {
        "id": "ranger_patrol", "icon": "⛺", "title": "Patrulla de la Frontera", "poi": "ranger_camp",
        "skill": "tala", "steps": 1, "elite": False,
        "desc": "Asegurar los senderos exteriores y recuperar suministros",
        "rewards": {"wood": 30, "food": 22, "credits": 40},
        "reward_summary": "+30🪵 +22🌾 +40🪙",
    },
    {
        "id": "spirit_offering", "icon": "🐸", "title": "Altar del Espíritu Verde", "poi": "forest_shrine",
        "skill": "agricultura", "steps": 1, "elite": False,
        "desc": "Restaurar el santuario del bosque para bendecir el valle",
        "rewards": {"food": 28, "science": 16, "mood": 25},
        "reward_summary": "+28🌾 +16🔮 +25😊",
    },
    {
        "id": "lost_caravan", "icon": "🐪", "title": "Escolta de Caravana", "poi": "ranger_camp",
        "skill": "comercio", "steps": 2, "elite": False,
        "desc": "Guiar un carromato mercante cargado de mercancías",
        "rewards": {"credits": 92, "wood": 20, "stone": 20},
        "reward_summary": "+92🪙 +20🪵 +20🪨",
    },
    {
        "id": "astral_rift", "icon": "🌀", "title": "Anomalía Dimensional", "poi": "ruins",
        "skill": "ciencia", "steps": 2, "elite": False,
        "desc": "Estabilizar ecos interdimensionales con sensores arcanos",
        "rewards": {"science": 42, "credits": 64},
        "reward_summary": "+42🔮 +64🪙",
    },
    {
        "id": "lake_leviathan", "icon": "🐉", "title": "Leyenda de las Aguas", "poi": "forest_shrine",
        "skill": "pesca", "steps": 2, "elite": False,
        "desc": "Rastrear al gran pez dorado legendario del manantial",
        "rewards": {"food": 38, "credits": 76, "science": 18},
        "reward_summary": "+38🌾 +76🪙 +18🔮",
    },
    {
        "id": "legendary_relic", "icon": "👑", "title": "Reliquia del Rey Antiguo", "poi": "crystal_cave",
        "skill": "construccion", "steps": 3, "elite": True,
        "desc": "Misión cooperativa de élite: desenterrar cámara real olvidada",
        "rewards": {"wood": 46, "stone": 46, "science": 38, "credits": 120},
        "reward_summary": "★ +46🪵 +46🪨 +38🔮 +120🪙",
    },
]

RELIC_CATALOG: list[dict[str, Any]] = [
    {"id": "crown_first_king", "icon": "👑", "name": "Corona del Primer Rey",      "bonus": "+35% carga de Esplendor hacia Edad de Oro"},
    {"id": "valkyrie_blade",   "icon": "🗡️", "name": "Hoja Solar de Valquiria",    "bonus": "Golpes críticos ×2 contra Jefes Épicos"},
    {"id": "alexandria_codex", "icon": "📜", "name": "Códice de Alejandría",       "bonus": "+5 🔮 Ciencia extra en cada investigación"},
    {"id": "chalice_plenty",   "icon": "🏆", "name": "Cáliz de la Abundancia",     "bonus": "+5 🌾 extra en cada cosecha y pesca"},
    {"id": "wind_sextant",     "icon": "🧭", "name": "Sextante de los Vientos",    "bonus": "+35% 🪙 Oro en comercio y misiones"},
    {"id": "golem_heart",      "icon": "💎", "name": "Corazón del Coloso",         "bonus": "+4 🪵 y +4 🪨 en cada tala y cantera"},
    {"id": "phoenix_feather",  "icon": "🪶", "name": "Pluma del Fénix Astral",     "bonus": "+25% velocidad de movimiento de héroes"},
    {"id": "multiverse_orb",   "icon": "🔮", "name": "Orbe del Multiverso",        "bonus": "+30% XP global en todas las profesiones"},
]

EPIC_BOSS_TEMPLATES: list[dict[str, Any]] = [
    {
        "kind": "crystal_dragon", "icon": "🐉", "name": "Dragón Celeste de Cristal", "poi": "crystal_cave",
        "face": "/static/assets/bosses/dragon_blue_face.png",
        "max_hp": 4, "skill": "canteria",
        "desc": "Un colosal dragón celeste alado despierta sobre la Gruta de Cristales; ¡reúne a los héroes!",
        "rewards": {"stone": 55, "science": 60, "credits": 200},
        "reward_summary": "🏺 Reliquia +55🪨 +60🔮 +200🪙",
    },
    {
        "kind": "runic_colossus", "icon": "👹", "name": "Shogun Coloso Carmesí", "poi": "ruins",
        "face": "/static/assets/bosses/samurai_red_face.png",
        "max_hp": 4, "skill": "construccion",
        "desc": "El titán acorazado de doble katana custodia las Ruinas Ancestrales",
        "rewards": {"wood": 55, "stone": 70, "science": 48, "credits": 180},
        "reward_summary": "🏺 Reliquia +55🪵 +70🪨 +48🔮 +180🪙",
    },
    {
        "kind": "abyssal_leviathan", "icon": "🐉", "name": "Gran Wyrm Esmeralda", "poi": "forest_shrine",
        "face": "/static/assets/bosses/dragon_green_face.png",
        "max_hp": 4, "skill": "pesca",
        "desc": "El dragón serpentino de escamas esmeralda y oro emerge junto al Altar del Espíritu",
        "rewards": {"food": 75, "science": 50, "credits": 210},
        "reward_summary": "🏺 Reliquia +75🌾 +50🔮 +210🪙",
    },
    {
        "kind": "astral_phoenix", "icon": "🦅", "name": "Gran Tengu Solar", "poi": "ranger_camp",
        "face": "/static/assets/bosses/tengu_red_face.png",
        "max_hp": 5, "skill": "ciencia",
        "desc": "Señor alado de las tormentas solares que desafía a toda la civilización",
        "rewards": {"wood": 60, "stone": 60, "science": 80, "credits": 260},
        "reward_summary": "🏺 Reliquia +60🪵 +60🪨 +80🔮 +260🪙",
    },
]

ACHIEVEMENTS_CATALOG: list[dict[str, str]] = [
    {"id": "master_builder",   "icon": "🏛️", "name": "Arquitecto Imperial",   "desc": "Construir 8 o más obras en la aldea"},
    {"id": "frontier_heroes",  "icon": "⚔️", "name": "Héroes de la Frontera", "desc": "Completar 5 misiones del mundo abierto"},
    {"id": "dragon_slayer",    "icon": "🐉", "name": "Cazador de Colosos",    "desc": "Derrotar un Jefe Épico cooperativo"},
    {"id": "relic_keeper",     "icon": "🏺", "name": "Museo de Reliquias",    "desc": "Reunir 3 o más Reliquias Legendarias"},
    {"id": "enlightenment",    "icon": "🧬", "name": "Ilustración Científica","desc": "Investigar las 8 Tecnologías"},
    {"id": "golden_dynasty",   "icon": "🌟", "name": "Dinastía Dorada",       "desc": "Alcanzar una Edad de Oro Imperial"},
    {"id": "living_legends",   "icon": "👑", "name": "Cuna de Leyendas",      "desc": "Elevar a un habitante a Nv.45+ Leyenda"},
    {"id": "cosmic_utopia",    "icon": "☀️", "name": "Utopía Cósmica",        "desc": "Alcanzar la Era 8 · Utopía Solar Eterna"},
]

NPC_TRAITS: tuple[tuple[str, str, str], ...] = (
    ("🔥", "Incansable", "Gasta menos energía y ánimo al trabajar"),
    ("🍀", "Afortunado", "Encuentra monedas extra en sus tareas"),
    ("🧠", "Erudito", "Domina códices y misiones arcanas"),
    ("⚡", "Paso Veloz", "Recorre los senderos a gran velocidad"),
    ("🤝", "Carismático", "Inspira alegría a toda la plaza"),
    ("🛡️", "Valiente", "Siempre acude primero a Jefes y Misiones"),
    ("🌟", "Bendecido", "Aprende oficios con facilidad innata"),
    ("🔨", "Virtuoso", "Manos prodigiosas para grandes obras"),
)

ALL_SKILLS = ("tala", "canteria", "agricultura", "comercio", "construccion", "pesca", "ciencia")

SKILL_FOR_ACTION = {
    "chop": "tala",
    "mine": "canteria",
    "farm": "agricultura",
    "fish": "pesca",
    "trade": "comercio",
    "build": "construccion",
    "research": "ciencia",
}

SKILL_SPECIALTY_TITLE = {
    "tala": "Guardabosques",
    "canteria": "Maestro Cantero",
    "agricultura": "Agrónomo",
    "pesca": "Capitán Lacustre",
    "comercio": "Mercader Real",
    "construccion": "Arquitecto",
    "ciencia": "Sabio Astral",
}

PET_POOL = ("cat", "dog", "frog", "chickenW")

WORK_DURATION_TICKS = {
    "chop": 22,
    "mine": 24,
    "farm": 20,
    "fish": 20,
    "research": 20,
    "quest": 22,
    "boss": 16,
    "explore": 16,
    "build": 28,
    "eat": 18,
    "sleep": 28,
    "trade": 18,
    "chat": 18,
}

MOOD_LOW = 35
MEAL_FOOD_COST = 4
RATION_FOOD_COST = 2
WORK_MOOD_COST = {"chop": 14, "mine": 16, "farm": 12, "fish": 8, "research": 8, "quest": 6, "boss": 4, "explore": 4, "build": 14}

DEFAULT_SPRITES = ["woman", "hunter", "villager3", "noble", "villager1", "princess", "monk", "villager4"]


def compute_village_era(built_count: int, tech_count: int = 0) -> dict[str, Any]:
    score = built_count + tech_count * 2
    if score >= 95:
        base = {"tier": 8, "name": "Utopía Solar Eterna", "icon": "☀️", "score": score, "next_at": None}
    elif score >= 68:
        base = {"tier": 7, "name": "Civilización Astral", "icon": "☄️", "score": score, "next_at": 95}
    elif score >= 48:
        base = {"tier": 6, "name": "Imperio Arcano", "icon": "🔮", "score": score, "next_at": 68}
    elif score >= 35:
        base = {"tier": 5, "name": "Metrópoli Legendaria", "icon": "✨", "score": score, "next_at": 48}
    elif score >= 18:
        base = {"tier": 4, "name": "Ciudadela Dorada", "icon": "👑", "score": score, "next_at": 35}
    elif score >= 9:
        base = {"tier": 3, "name": "Villa Comarcal", "icon": "🏰", "score": score, "next_at": 18}
    elif score >= 4:
        base = {"tier": 2, "name": "Aldea Fluvial", "icon": "🏘️", "score": score, "next_at": 9}
    else:
        base = {"tier": 1, "name": "Asentamiento", "icon": "🌱", "score": score, "next_at": 4}

    tier = base["tier"]
    if tier >= 6:
        base["arch_age"], base["arch_label"] = 4, "Edad Arcana y Astral"
    elif tier >= 4:
        base["arch_age"], base["arch_label"] = 3, "Edad Imperial Dorada"
    elif tier == 3:
        base["arch_age"], base["arch_label"] = 2, "Edad de la Piedra"
    else:
        base["arch_age"], base["arch_label"] = 1, "Edad de la Madera"
    return base


def compute_npc_rank(n: dict[str, Any], fauna_bond: bool = False) -> dict[str, Any]:
    skills = n.get("skills") or {}
    for sk in ALL_SKILLS:
        skills.setdefault(sk, 1)
    lvl = max(1, int(n.get("level") or (1 + sum(max(0, int(v) - 1) for v in skills.values()))))
    top_skill = max(ALL_SKILLS, key=lambda k: int(skills.get(k, 1)))
    spec = SKILL_SPECIALTY_TITLE.get(top_skill, "Aldeano")

    if lvl >= 100:
        tier, badge, prefix = 6, "☀️", "Arconte Astral"
    elif lvl >= 70:
        tier, badge, prefix = 5, "⚡", "Campeón Mítico"
    elif lvl >= 45:
        tier, badge, prefix = 4, "👑", "Leyenda"
    elif lvl >= 25:
        tier, badge, prefix = 3, "🌟", "Gran Maestro"
    elif lvl >= 12:
        tier, badge, prefix = 2, "⭐", "Maestro"
    elif lvl >= 5:
        tier, badge, prefix = 1, "🔨", "Oficial"
    else:
        tier, badge, prefix = 0, "🌱", "Aprendiz"

    id_hash = abs(hash(f"{n.get('origin_world_id', '')}:{n.get('origin_npc_id', n.get('npc_id', ''))}"))
    slot_idx = id_hash % len(PET_POOL)
    tr_ic, tr_nm, tr_ds = NPC_TRAITS[(id_hash // 7) % len(NPC_TRAITS)]
    has_pet = tier >= 3 or (fauna_bond and lvl >= 10)
    pet = PET_POOL[slot_idx] if has_pet else None
    return {
        "rank_tier": tier,
        "rank_badge": badge,
        "rank_title": f"{badge} {prefix} · {spec}" if tier >= 1 else f"{badge} {prefix}",
        "top_skill": top_skill,
        "pet": pet,
        "trait_icon": tr_ic,
        "trait_name": tr_nm,
        "trait_desc": tr_ds,
    }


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
    tx: float | None = None
    ty: float | None = None


class QuestAssignBody(BaseModel):
    npc_id: str | None = None


class TravelRequest(BaseModel):
    destination: str


class TravelOperation(BaseModel):
    operation_id: str
    source: str
    destination: str
    npc: dict[str, Any]


class WorldStore:
    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config
        self.world_id: str = config["world_id"]
        self.layout: dict[str, Any] = resolve_world_layout(config)
        self.tile_nodes: dict[str, tuple[float, float]] = {
            k: (float(v[0]), float(v[1])) for k, v in self.layout["tile_nodes"].items()
        }
        self.nodes: dict[str, tuple[float, float]] = {
            k: (tx / MAP_TW, ty / MAP_TH) for k, (tx, ty) in self.tile_nodes.items()
        }
        self.work_stations: dict[str, list[tuple[float, float, int]]] = {
            k: [(float(s[0]), float(s[1]), int(s[2])) for s in rows]
            for k, rows in self.layout["work_stations"].items()
        }

        self.conn = None
        self.db_mode = "memory"
        self.travel_ledger: TravelLedger | None = None

        self.day_count: int = 1
        self.hour: float = 8.5
        start_res = config.get("starting_resources") or {}
        self.resources: dict[str, int] = {
            "wood": int(start_res.get("wood", 6)),
            "stone": int(start_res.get("stone", 4)),
            "food": int(start_res.get("food", 16)),
            "science": int(start_res.get("science", 0)),
        }
        self.unlocked_buildings: list[str] = []
        self.unlocked_techs: list[str] = []
        self.build_progress: dict[str, float] = {}
        self.weather: str = "sunny"          # sunny | rain | festival | aurora
        self.weather_ticks: int = 0
        self.stimulus_banner: dict[str, Any] | None = None
        self.stimulus_ticks: int = 0
        self.supply_chest_ticks: int = 0
        self.felled_trees: dict[int, int] = {}
        self.crop_stage: float = 0.35
        self.total_events_Estimate: int = 0
        self.travel_transits: list[dict[str, Any]] = []
        self.map_bonuses: list[dict[str, Any]] = []
        self.active_quests: list[dict[str, Any]] = []
        self.quests_completed: int = 0
        self.golden_age_points: int = 0
        self.golden_age_ticks: int = 0
        self.golden_ages_count: int = 0
        self.unlocked_relics: list[str] = []
        self.world_boss: dict[str, Any] | None = None
        self.bosses_defeated: int = 0
        self.miracle_ticks: int = 0

        self.external_signal: dict[str, Any] | None = None
        self.paused: bool = False
        self.speed: float = 1.0
        self.tick_count: int = 0
        self.recent_events: list[dict[str, Any]] = []
        self.npcs: dict[str, dict[str, Any]] = {}
        self.clients: set[asyncio.Queue[str]] = set()
        self._lock = asyncio.Lock()

        self._init_npcs()

    def _enrich_npc(self, npc: dict[str, Any]) -> dict[str, Any]:
        npc.setdefault("skills", {})
        npc.setdefault("skill_xp", {})
        for sk in ALL_SKILLS:
            npc["skills"].setdefault(sk, 1)
            npc["skill_xp"].setdefault(sk, 0)
        npc["level"] = 1 + sum(max(0, int(v) - 1) for v in npc["skills"].values())
        npc.setdefault("trips_count", 0)
        npc.setdefault("visited_worlds", [])
        npc.update(compute_npc_rank(npc, fauna_bond="fauna_bond" in self.unlocked_techs))
        return npc

    def _init_npcs(self) -> None:
        self.npcs.clear()
        start_nodes = ["house1", "hub", "west", "east"]
        for i, raw in enumerate(self.config["npcs"]):
            nd = start_nodes[i % len(start_nodes)]
            sx, sy = self._slot_pos(nd, i)
            sprite = raw.get("sprite") or DEFAULT_SPRITES[i % len(DEFAULT_SPRITES)]
            npc = {
                "npc_id": raw["id"],
                "origin_world_id": self.world_id,
                "origin_npc_id": raw["id"],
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
                "free_target": None,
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
                "wait_ticks": random.randint(1, 4),
                "bubble": "",
                "bubble_ticks": 0,
                "speech": "",
                "speech_ticks": 0,
                "reward_text": "",
                "reward_ticks": 0,
                "skills": {sk: 1 for sk in ALL_SKILLS},
                "skill_xp": {sk: 0 for sk in ALL_SKILLS},
                "level": 1,
                "trips_count": 0,
                "visited_worlds": [],
            }
            self.npcs[raw["id"]] = self._enrich_npc(npc)

    def _slot_pos(self, node: str, slot: int) -> tuple[float, float]:
        bx, by = self.nodes.get(node, self.nodes["hub"])
        offsets = [(-0.008, -0.004), (0.008, -0.004), (-0.006, 0.009), (0.006, 0.009)]
        ox, oy = offsets[slot % len(offsets)]
        return (bx + ox, by + oy)

    def _local_npc_id(self, npc: dict[str, Any]) -> str:
        if npc["origin_world_id"] == self.world_id:
            return npc["origin_npc_id"]
        identity = json.dumps([npc["origin_world_id"], npc["origin_npc_id"]], ensure_ascii=False)
        return f"visitor_{uuid5(NAMESPACE_URL, identity).hex}"

    def _record_transit_fx(self, kind: str, npc: dict[str, Any], peer: str, fx_x: float | None = None, fx_y: float | None = None) -> None:
        px, py = self.nodes.get("portal", self.nodes["hub"])
        self.travel_transits.insert(0, {
            "id": f"{kind}-{int(time.time() * 1000)}-{random.randint(100, 999)}",
            "kind": kind,
            "name": npc.get("name", "Viajero"),
            "sprite": npc.get("sprite", "villager1"),
            "color": npc.get("color", "#38bdf8"),
            "origin_world_id": npc.get("origin_world_id", self.world_id),
            "peer": peer,
            "from_x": round(fx_x if fx_x is not None else px, 4),
            "from_y": round(fx_y if fx_y is not None else py, 4),
            "portal_x": round(px, 4),
            "portal_y": round(py, 4),
            "ttl": 40,
        })
        del self.travel_transits[8:]

    def enable_travel(self) -> None:
        if self.conn is None:
            raise RuntimeError("Los viajes requieren PostgreSQL")
        self.travel_ledger = TravelLedger(self.conn, self.world_id)
        for npc in self.npcs.values():
            self.travel_ledger.register(npc)
        for row in self.travel_ledger.presences():
            npc = row["payload"]
            npc_id = self._local_npc_id(npc)
            if row["status"] == "active":
                npc["npc_id"] = npc_id
                npc.setdefault("slot", 0)
                npc.setdefault("facing", 0)
                npc.setdefault("moving", False)
                npc.setdefault("working", False)
                npc.setdefault("work_ticks_left", 0)
                npc.setdefault("work_ticks_total", 1)
                npc.setdefault("action_progress", 0.0)
                npc.setdefault("current_action", "idle")
                npc.setdefault("pending_action", None)
                npc.setdefault("wait_ticks", 1)
                npc.setdefault("path", [])
                node_key = npc.get("node")
                if node_key not in self.nodes:
                    npc["node"] = "portal"
                    npc["x"], npc["y"] = self._slot_pos("portal", int(npc.get("slot", 0)))
                    npc["path"] = []
                    npc["working"] = False
                    npc["current_action"] = "idle"
                else:
                    nx, ny = self.nodes[node_key]
                    dist_sq = (float(npc.get("x", nx)) - nx) ** 2 + (float(npc.get("y", ny)) - ny) ** 2
                    if dist_sq > 0.02 or (npc.get("working") and int(npc.get("work_ticks_left", 0)) <= 0):
                        npc["x"], npc["y"] = self._slot_pos(node_key, int(npc.get("slot", 0)))
                        npc["path"] = []
                        npc["working"] = False
                        npc["current_action"] = "idle"
                        npc["wait_ticks"] = 1
                self._enrich_npc(npc)
                self.npcs[npc_id] = npc
                self._register_travel_npc(npc)
            else:
                self.npcs.pop(npc_id, None)

    async def begin_travel(self, npc_id: str, destination: str) -> dict[str, Any]:
        async with self._lock:
            if self.travel_ledger is None:
                raise HTTPException(status_code=503, detail="Viajes no disponibles")
            npc = self.npcs.get(npc_id)
            if npc is None:
                raise HTTPException(status_code=404, detail="Aldeano no encontrado")
            depart_copy = copy.deepcopy(npc) if "copy" in globals() else dict(npc)
            depart_copy["skills"] = dict(npc.get("skills") or {})
            depart_copy["skill_xp"] = dict(npc.get("skill_xp") or {})
            depart_copy["visited_worlds"] = list(npc.get("visited_worlds") or [])
            depart_copy["trips_count"] = int(npc.get("trips_count", 0)) + 1
            try:
                operation = self.travel_ledger.depart(depart_copy, destination)
            except ValueError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            old_x, old_y = npc["x"], npc["y"]
            del self.npcs[npc_id]
            self._record_transit_fx("depart", depart_copy, destination, old_x, old_y)
            self._persist_event(
                npc_id, "travel_depart", "portal",
                message=f"🌀 {npc['name']} cruzó el Portal hacia {destination}",
                extra={
                    "operation_id": operation["operation_id"],
                    "destination": destination,
                    "origin_world_id": npc["origin_world_id"],
                    "origin_npc_id": npc["origin_npc_id"],
                },
            )
            await self._broadcast()
            return operation

    async def accept_travel(self, operation: dict[str, Any]) -> None:
        async with self._lock:
            if self.travel_ledger is None:
                raise HTTPException(status_code=503, detail="Viajes no disponibles")
            try:
                accepted = self.travel_ledger.receive(operation)
            except ValueError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            incoming = operation["npc"]
            rows = [
                row for row in self.travel_ledger.presences()
                if row["origin_world_id"] == incoming["origin_world_id"]
                and row["origin_npc_id"] == incoming["origin_npc_id"]
                and row["status"] == "active"
            ]
            if rows:
                npc_id = self._local_npc_id(incoming)
                npc = self.npcs.get(npc_id) or rows[0]["payload"].copy()
                npc["npc_id"] = npc_id
                npc.setdefault("slot", 0)
                npc.setdefault("facing", 0)
                npc.setdefault("moving", False)
                npc.setdefault("working", False)
                npc.setdefault("current_action", "idle")
                npc.setdefault("pending_action", None)
                npc.setdefault("task_label", "Llegando por el Portal")
                npc.setdefault("wait_ticks", 0)
                npc.setdefault("work_ticks", 0)
                npc.setdefault("boost_ticks", 0)
                npc.setdefault("bubble_ticks", 0)
                npc.setdefault("speech_ticks", 0)
                npc.setdefault("reward_ticks", 0)
                npc.setdefault("celebrate_ticks", 0)
                if accepted or npc.get("node") not in self.nodes:
                    # Spawn cleanly at THIS world's Stone Portal Archway!
                    px, py = self._slot_pos("portal", int(npc.get("slot", 0)))
                    npc["node"] = "portal"
                    npc["x"], npc["y"] = px, py
                    npc["path"] = find_path("portal", "hub")[1:]
                    npc["working"] = False
                    npc["pending_action"] = "chat"
                    npc["celebrate_ticks"] = 30
                    visited = list(npc.get("visited_worlds") or [])
                    if self.world_id != npc["origin_world_id"] and self.world_id not in visited:
                        visited.append(self.world_id)
                    if operation["source"] not in visited and operation["source"] != npc["origin_world_id"]:
                        visited.append(operation["source"])
                    npc["visited_worlds"] = visited[-8:]

                    if accepted:
                        res_sci_bonus = 15 if "dimensional_resonance" in self.unlocked_techs else 6
                        self.resources["science"] = self.resources.get("science", 0) + res_sci_bonus
                        if npc["origin_world_id"] == self.world_id:
                            coin_bonus = 50 if "dimensional_resonance" in self.unlocked_techs else 25
                            npc["credits"] = int(npc.get("credits", 25)) + coin_bonus
                            npc["mood"] = clamp(float(npc.get("mood", 80)) + 22)
                            npc["speech"] = f"¡De vuelta de {operation['source']} con +{res_sci_bonus}🔮!"
                            npc["speech_ticks"] = 32
                            npc["reward_text"] = f"🏠 +{coin_bonus}🪙 +{res_sci_bonus}🔮"
                            npc["reward_ticks"] = 28
                        else:
                            # Cultural gift from visiting ambassador!
                            self.resources["wood"] += 5
                            self.resources["stone"] += 5
                            self.resources["food"] += 5
                            npc["mood"] = clamp(float(npc.get("mood", 80)) + 20)
                            npc["speech"] = f"¡Saludos desde {npc['origin_world_id']}! 🎁"
                            npc["speech_ticks"] = 34
                            npc["reward_text"] = f"🌍 {npc['origin_world_id']}"
                            npc["reward_ticks"] = 28

                self._enrich_npc(npc)
                self._register_travel_npc(npc)
                self.npcs[npc_id] = npc
                if self.travel_ledger is not None:
                    self.travel_ledger.save_active(npc)

            if accepted:
                self._record_transit_fx("arrive", npc if rows else incoming, operation["source"])
                gift_note = " (+5🪵 +5🪨 +5🌾 de cortesía)" if incoming.get("origin_world_id") != self.world_id else " (+25🪙 de su viaje)"
                self._persist_event(
                    npc_id if rows else incoming["npc_id"], "travel_arrive", "portal",
                    message=f"🌍 {incoming['name']} llegó por el Portal desde {operation['source']}{gift_note}",
                    extra={
                        "operation_id": operation["operation_id"],
                        "source": operation["source"],
                        "origin_world_id": incoming["origin_world_id"],
                        "origin_npc_id": incoming["origin_npc_id"],
                    },
                )
                self._persist_state()
            if rows:
                await self._broadcast()

    def _register_travel_npc(self, npc: dict[str, Any]) -> None:
        assert self.conn is not None
        self.conn.execute("""
            INSERT INTO npcs (npc_id, world_id, name, role, color, hunger, energy, mood, credits, x, y, current_action)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (world_id, npc_id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role,
                color = EXCLUDED.color, hunger = EXCLUDED.hunger, energy = EXCLUDED.energy,
                mood = EXCLUDED.mood, credits = EXCLUDED.credits, x = EXCLUDED.x, y = EXCLUDED.y,
                current_action = EXCLUDED.current_action, updated_at = NOW()
        """, (npc["npc_id"], self.world_id, npc["name"], npc["role"], npc["color"],
              npc["hunger"], npc["energy"], npc["mood"], npc["credits"], npc["x"], npc["y"],
              npc["current_action"]))

    def _station_pos(self, act: str, n: dict[str, Any]) -> tuple[float, float, int]:
        slot = n["slot"]
        sites = self.layout["sites"]
        if act == "sleep":
            key = "sleep_house2" if n["node"] == "house2" else "sleep_house1"
            tx, ty, facing = self.work_stations[key][slot % 4]
            return (tx / MAP_TW, ty / MAP_TH, facing)
        if act == "build":
            target_id = n.get("pending_target") or n["node"]
            target = self._next_building() or {}
            site_key = target.get("id") if target.get("id") in sites else target.get("base", target_id)
            if site_key in sites and len(sites[site_key]) == 2:
                btx, bty = float(sites[site_key][0]) + 1.5, float(sites[site_key][1]) + 2.0
            else:
                btx, bty = self.tile_nodes.get(target.get("base", target_id), self.tile_nodes["hub"])
            offsets = [(-1.3, 0.4, 3), (1.3, 0.4, 2), (-0.7, 1.1, 1), (0.7, 1.1, 1)]
            ox, oy, facing = offsets[slot % 4]
            return ((btx + ox) / MAP_TW, (bty + oy) / MAP_TH, facing)
        if act == "chat" and n["node"] in ("east_village", "south_village", "portal"):
            tx, ty = self.tile_nodes[n["node"]]
            return ((tx + (slot % 2 - 0.5)) / MAP_TW, (ty + 0.5) / MAP_TH, 0)
        if (act, n["node"]) == ("farm", "south_village"):
            sf = sites["south_farm"]
            return ((float(sf[0]) + 1.5 + (slot % 2 - 0.5)) / MAP_TW, (float(sf[1]) + 2.4) / MAP_TH, 0)
        if (act, n["node"]) == ("trade", "east_village"):
            em = sites["east_market"]
            return ((float(em[0]) + 2.5 + (slot % 2 - 0.5)) / MAP_TW, (float(em[1]) + 2.0) / MAP_TH, 0)
        if (act, n["node"]) == ("mine", "south_village"):
            sw = sites["south_workshop"]
            return ((float(sw[0]) + 1.8 + (slot % 2 - 0.5)) / MAP_TW, (float(sw[1]) + 2.6) / MAP_TH, 0)
        if act == "research":
            site_key = (
                "observatory" if ("observatory" in self.unlocked_buildings and n["node"] == "wonder")
                else "academy" if ("academy" in self.unlocked_buildings and "academy" in sites)
                else "tower"
            )
            anc = sites.get(site_key) or self.tile_nodes.get("tower") or self.tile_nodes["hub"]
            return ((float(anc[0]) + 1.5 + (slot % 2 - 0.5) * 1.1) / MAP_TW, (float(anc[1]) + 2.7) / MAP_TH, 1)
        if act in ("quest", "explore", "boss"):
            if act == "boss" and self.world_boss:
                offsets = [(-1.4, 0.9, 3), (1.4, 0.9, 2), (-0.8, 1.5, 1), (0.8, 1.5, 1)]
                ox, oy, facing = offsets[slot % 4]
                return (
                    clamp(float(self.world_boss["tx"]) + ox, 2.5, MAP_TW - 2.5) / MAP_TW,
                    clamp(float(self.world_boss["ty"]) + oy, 2.5, MAP_TH - 2.5) / MAP_TH,
                    facing,
                )
            q = next((item for item in self.active_quests if item["id"] == n.get("pending_target")), None) if act == "quest" else None
            if q:
                offsets = [(-1.0, 0.7, 3), (1.0, 0.7, 2), (-0.5, 1.3, 1), (0.5, 1.3, 1)]
                ox, oy, facing = offsets[slot % 4]
                return (clamp(q["tx"] + ox, 2.5, MAP_TW - 2.5) / MAP_TW, clamp(q["ty"] + oy, 2.5, MAP_TH - 2.5) / MAP_TH, facing)
            return (float(n["x"]), float(n["y"]), int(n.get("facing", 0)))
        if act in self.work_stations:
            idx = n.get("station_idx", slot) % len(self.work_stations[act])
            tx, ty, facing = self.work_stations[act][idx]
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
                self.close_db()
                self.db_mode = "memory"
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
                had_science = isinstance(sig.get("resources"), dict) and "science" in sig["resources"]
                if isinstance(sig.get("resources"), dict):
                    self.resources = {k: int(v) for k, v in sig["resources"].items()}
                if isinstance(sig.get("unlocked_buildings"), list):
                    valid_ids = {b["id"] for b in BUILDINGS}
                    self.unlocked_buildings = [
                        b for b in sig["unlocked_buildings"]
                        if isinstance(b, str) and (
                            b in valid_ids
                            or re.fullmatch(r"(?:farm|market|workshop|east_village|south_village|academy|wonder)_(?:[2-9]|[1-9][0-9]+)", b)
                        )
                    ]
                if not had_science:
                    self.resources["science"] = len(self.unlocked_buildings) * 3
                else:
                    self.resources.setdefault("science", 0)
                if isinstance(sig.get("unlocked_techs"), list):
                    valid_techs = {t["id"] for t in TECH_TREE}
                    self.unlocked_techs = [t for t in sig["unlocked_techs"] if isinstance(t, str) and t in valid_techs]
                if isinstance(sig.get("quests_completed"), (int, float)):
                    self.quests_completed = max(0, int(sig["quests_completed"]))
                if isinstance(sig.get("active_quests"), list):
                    self.active_quests = [
                        q for q in sig["active_quests"]
                        if isinstance(q, dict) and {"id", "title", "tx", "ty", "steps_done", "steps_needed"} <= q.keys()
                    ][:3]
                if isinstance(sig.get("golden_age_points"), (int, float)):
                    self.golden_age_points = max(0, min(100, int(sig["golden_age_points"])))
                if isinstance(sig.get("golden_age_ticks"), (int, float)):
                    self.golden_age_ticks = max(0, int(sig["golden_age_ticks"]))
                if isinstance(sig.get("golden_ages_count"), (int, float)):
                    self.golden_ages_count = max(0, int(sig["golden_ages_count"]))
                if isinstance(sig.get("unlocked_relics"), list):
                    valid_relics = {r["id"] for r in RELIC_CATALOG}
                    self.unlocked_relics = [r for r in sig["unlocked_relics"] if isinstance(r, str) and r in valid_relics]
                if isinstance(sig.get("bosses_defeated"), (int, float)):
                    self.bosses_defeated = max(0, int(sig["bosses_defeated"]))
                if isinstance(sig.get("world_boss"), dict) and {"id", "kind", "name", "tx", "ty", "hp", "max_hp"} <= sig["world_boss"].keys():
                    if int(sig["world_boss"]["hp"]) > 0:
                        self.world_boss = sig["world_boss"]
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
            for key in ("skills", "skill_xp", "level", "trips_count", "visited_worlds"):
                if key in saved_progress:
                    npc[key] = saved_progress[key]
            self._enrich_npc(npc)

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
            sig["unlocked_techs"] = self.unlocked_techs
            sig["quests_completed"] = self.quests_completed
            sig["active_quests"] = self.active_quests
            sig["golden_age_points"] = self.golden_age_points
            sig["golden_age_ticks"] = self.golden_age_ticks
            sig["golden_ages_count"] = self.golden_ages_count
            sig["unlocked_relics"] = self.unlocked_relics
            sig["bosses_defeated"] = self.bosses_defeated
            sig["world_boss"] = self.world_boss
            sig["hour"] = round(self.hour, 2)
            sig["weather"] = self.weather
            prev_prog = dict(sig.get("npc_progress") or {})
            for npc_id, n in self.npcs.items():
                prev_prog[npc_id] = {
                    key: n.get(key)
                    for key in ("skills", "skill_xp", "level", "trips_count", "visited_worlds")
                }
            sig["npc_progress"] = prev_prog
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
                if self.travel_ledger is not None:
                    self.travel_ledger.save_active(n)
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
        bases = ("east_village", "south_village", "farm", "market", "workshop", "academy", "wonder")
        levels = {
            base: max(
                [1] + [
                    int(item[len(base) + 1:])
                    for item in self.unlocked_buildings
                    if re.fullmatch(re.escape(base) + r"_[0-9]+", item)
                ]
            )
            for base in bases
        }
        base = min(bases, key=lambda item: levels[item])
        level = levels[base] + 1
        completed = sum(value - 1 for value in levels.values())
        names = {
            "farm": "Huerto",
            "market": "Mercado",
            "workshop": "Forja",
            "east_village": "Aldea del Este",
            "south_village": "Aldea del Sur",
            "academy": "Gran Academia",
            "wonder": "Maravilla Solar",
        }
        bonuses = {
            "farm": "+3 comida por cosecha",
            "market": "+10 monedas por venta",
            "workshop": "+2 madera y piedra por trabajo",
            "east_village": "+2 madera por trabajo",
            "south_village": "+2 comida por cosecha",
            "academy": "+3 Ciencia 🔮 por investigación",
            "wonder": "+15% XP global y esplendor",
        }
        return {
            "id": f"{base}_{level}",
            "base": base,
            "level": level,
            "name": f"{names[base]} nivel {level}",
            "wood": min(100000, 75 + completed * 10),
            "stone": min(100000, 60 + completed * 8),
            "bonus": bonuses[base],
        }

    def _gain_xp(self, n: dict[str, Any], action: str) -> None:
        skill = SKILL_FOR_ACTION.get(action)
        if not skill:
            return
        self._enrich_npc(n)
        tower_bonus = 6 if "tower" in self.unlocked_buildings else 0
        raw_xp = float(random.randint(15, 23) + tower_bonus)
        if "wonder" in self.unlocked_buildings:
            wonder_lvls = sum(bool(re.fullmatch(r"wonder_[0-9]+", b)) for b in self.unlocked_buildings)
            raw_xp *= (1.5 + 0.15 * wonder_lvls)
        if "astral_spire" in self.unlocked_buildings:
            raw_xp *= 1.75
        if "quantum_iot" in self.unlocked_techs:
            raw_xp *= 1.45
        if "solar_ascension" in self.unlocked_techs:
            raw_xp *= 2.0
        if "multiverse_orb" in self.unlocked_relics:
            raw_xp *= 1.30
        if self.weather == "aurora":
            raw_xp *= 1.5
        if self.golden_age_ticks > 0:
            raw_xp *= 1.5
        if n.get("origin_world_id") != self.world_id:
            raw_xp *= 1.45

        n["skill_xp"][skill] = n["skill_xp"].get(skill, 0) + int(raw_xp)
        cur = n["skills"].get(skill, 1)
        needed = cur * 42
        if n["skill_xp"][skill] >= needed:
            n["skill_xp"][skill] -= needed
            n["skills"][skill] = cur + 1
            self.resources["science"] = self.resources.get("science", 0) + 2
            old_tier = n.get("rank_tier", 0)
            self._enrich_npc(n)
            new_tier = n.get("rank_tier", 0)
            n["celebrate_ticks"] = 28 if new_tier > old_tier else 22
            n["bubble"] = n["rank_badge"] if new_tier > old_tier else "⭐"
            n["bubble_ticks"] = 24
            n["reward_text"] = (
                f"{n['rank_title']}!"
                if new_tier > old_tier
                else f"⭐ {skill.capitalize()} Nv.{cur + 1}"
            )
            n["reward_ticks"] = 15
            self._add_splendor(2)
            self._persist_event(
                n["npc_id"], "level_up", skill, value=cur + 1,
                message=f"⭐ {n['name']} subió {skill} a nivel {cur + 1} ({n['rank_title']})",
            )

    def _add_splendor(self, pts: int) -> None:
        if pts <= 0:
            return
        if "crown_first_king" in self.unlocked_relics:
            pts = int(round(pts * 1.35))
        if self.golden_age_ticks > 0:
            return
        self.golden_age_points += pts
        if self.golden_age_points >= 100:
            self.golden_age_points = 0
            self.golden_age_ticks = 180
            self.golden_ages_count += 1
            for villager in self.npcs.values():
                villager["mood"] = clamp(villager["mood"] + 25)
                villager["energy"] = clamp(villager["energy"] + 20)
                villager["celebrate_ticks"] = max(villager.get("celebrate_ticks", 0), 24)
            msg = f"🌟 ¡EDAD DE ORO IMPERIAL #{self.golden_ages_count}! Producción, Oro, Ciencia y XP ×1.5"
            self.stimulus_banner = {
                "source": "imperio",
                "kind": "golden_age",
                "value": self.golden_ages_count,
                "message": msg,
                "ts": time.strftime("%H:%M:%S"),
            }
            self.stimulus_ticks = 45
            self._persist_event("system", "level_up", "imperio", value=self.golden_ages_count, message=msg)

    def _unlock_next_relic(self) -> dict[str, Any] | None:
        missing = [r for r in RELIC_CATALOG if r["id"] not in self.unlocked_relics]
        if not missing:
            return None
        relic = missing[0]
        self.unlocked_relics.append(relic["id"])
        self._persist_event(
            "system", "relic", "museo", value=len(self.unlocked_relics),
            message=f"🏺 ¡Reliquia Legendaria descubierta: {relic['icon']} {relic['name']}! ({relic['bonus']})",
            extra={"relic_id": relic["id"]},
        )
        return relic

    def _pick_boss_arena(self, anchor_tx: float, anchor_ty: float) -> tuple[float, float]:
        wrects = self.layout.get("water_rects") or []
        sites = self.layout.get("sites") or {}
        groves = self.layout.get("groves") or []
        site_centers: list[tuple[float, float]] = []
        for val in sites.values():
            if isinstance(val, list) and len(val) == 2:
                site_centers.append((float(val[0]) + 1.5, float(val[1]) + 1.8))
            elif isinstance(val, list) and len(val) == 4:
                site_centers.append(((float(val[0]) + float(val[2])) * 0.5, (float(val[1]) + float(val[3])) * 0.5))

        offsets = [
            (0.0, 5.2), (-5.2, 3.8), (5.2, 3.8), (-5.8, 0.4), (5.8, 0.4),
            (-4.6, -4.6), (4.6, -4.6), (0.0, -5.2), (-7.2, 2.5), (7.2, 2.5),
            (0.0, 7.2), (-7.0, -2.5), (7.0, -2.5), (-3.5, 6.2), (3.5, 6.2),
        ]
        candidates: list[tuple[float, float]] = [
            (
                round(clamp(anchor_tx + ox, 6.5, MAP_TW - 6.5), 1),
                round(clamp(anchor_ty + oy, 7.5, MAP_TH - 4.5), 1),
            )
            for ox, oy in offsets
        ]
        candidates.extend([(58.0, 31.0), (11.0, 31.0), (58.0, 10.5), (36.0, 32.0)])

        best_pt = (round(clamp(anchor_tx, 6.5, MAP_TW - 6.5), 1), round(clamp(anchor_ty + 4.5, 7.5, MAP_TH - 4.5), 1))
        best_score = -1e9
        for ctx, cty in candidates:
            in_water = any(
                (rx0 - 2.0) <= ctx <= (rx1 + 2.0) and (ry0 - 2.0) <= cty <= (ry1 + 2.0)
                for rx0, ry0, rx1, ry1 in wrects
            )
            if in_water:
                continue
            score = -math.hypot(ctx - anchor_tx, cty - anchor_ty) * 1.2
            for sx, sy in site_centers:
                d_site = math.hypot(ctx - sx, cty - sy)
                if d_site < 4.2:
                    score -= (4.2 - d_site) * 30.0
            for gx, gy in groves:
                d_tree = math.hypot(ctx - (float(gx) + 1.2), cty - (float(gy) + 1.6))
                if d_tree < 3.0:
                    score -= (3.0 - d_tree) * 26.0
            for q in self.active_quests:
                d_q = math.hypot(ctx - float(q.get("tx", 0)), cty - float(q.get("ty", 0)))
                if d_q < 6.0:
                    score -= (6.0 - d_q) * 35.0
            if score > best_score:
                best_score = score
                best_pt = (ctx, cty)
        return best_pt

    def _spawn_epic_boss(self, force_kind: str | None = None) -> dict[str, Any]:
        valid_forced = next((b for b in EPIC_BOSS_TEMPLATES if b["kind"] == force_kind), None) if force_kind else None
        if (
            self.world_boss is not None
            and int(self.world_boss.get("hp", 0)) > 0
            and (valid_forced is None or self.world_boss.get("kind") == valid_forced["kind"])
        ):
            return self.world_boss
        tpl = valid_forced or random.choice(EPIC_BOSS_TEMPLATES)
        sites = self.layout.get("sites") or {}
        anchor = sites.get(tpl["poi"])
        if isinstance(anchor, list) and len(anchor) == 2:
            atx, aty = float(anchor[0]) + 1.5, float(anchor[1]) + 2.0
        else:
            atx, aty = 60.0, 31.0
        btx, bty = self._pick_boss_arena(atx, aty)
        era_tier = compute_village_era(len(self.unlocked_buildings), len(self.unlocked_techs))["tier"]
        max_hp = int(tpl["max_hp"]) + (1 if era_tier >= 5 else 0)
        self.world_boss = {
            "id": f"boss-{int(time.time() * 1000)}-{random.randint(10, 99)}",
            "kind": tpl["kind"],
            "icon": tpl["icon"],
            "face": tpl.get("face", "/static/assets/bosses/dragon_blue_face.png"),
            "name": tpl["name"],
            "desc": tpl["desc"],
            "poi": tpl["poi"],
            "skill": tpl["skill"],
            "tx": btx,
            "ty": bty,
            "hp": max_hp,
            "max_hp": max_hp,
            "rewards": dict(tpl["rewards"]),
            "reward_summary": tpl["reward_summary"],
            "ttl": 260,
        }
        for n in self.npcs.values():
            if n.get("pending_action") == "boss" or n.get("current_action") == "boss":
                self._set_open_world_task(
                    n, "boss", btx, bty,
                    f"⚔️ ¡{self.world_boss['icon']} {self.world_boss['name']}!",
                    target_id=self.world_boss["id"],
                )
        return self.world_boss

    def _compute_achievements(self, era_tier: int) -> list[dict[str, Any]]:
        max_lvl = max((int(n.get("level", 1)) for n in self.npcs.values()), default=1)
        checks = {
            "master_builder": len(self.unlocked_buildings) >= 8,
            "frontier_heroes": self.quests_completed >= 5,
            "dragon_slayer": self.bosses_defeated >= 1,
            "relic_keeper": len(self.unlocked_relics) >= 3,
            "enlightenment": len(self.unlocked_techs) >= len(TECH_TREE),
            "golden_dynasty": self.golden_ages_count >= 1,
            "living_legends": max_lvl >= 45,
            "cosmic_utopia": era_tier >= 8,
        }
        return [{**a, "unlocked": bool(checks.get(a["id"]))} for a in ACHIEVEMENTS_CATALOG]

    def _segment_clear_of_water(self, x0: float, y0: float, x1: float, y1: float) -> bool:
        wrects = self.layout.get("water_rects") or []
        for step_i in range(1, 14):
            u = step_i / 14.0
            sx = x0 + (x1 - x0) * u
            sy = y0 + (y1 - y0) * u
            for rx0, ry0, rx1, ry1 in wrects:
                if rx0 - 0.3 <= sx <= rx1 + 0.3 and ry0 - 0.3 <= sy <= ry1 + 0.3:
                    return False
        return True

    def _pick_gateway_node(self, tx: float, ty: float) -> str:
        dry_candidates = [
            (nd, (ntx - tx) ** 2 + (nty - ty) ** 2)
            for nd, (ntx, nty) in self.tile_nodes.items()
            if self._segment_clear_of_water(ntx, nty, tx, ty)
        ]
        if dry_candidates:
            return min(dry_candidates, key=lambda item: item[1])[0]
        return min(self.tile_nodes.items(), key=lambda item: (item[1][0] - tx) ** 2 + (item[1][1] - ty) ** 2)[0]

    def _set_task(self, n: dict[str, Any], act: str, dest: str, label: str, target_id: str | None = None) -> None:
        if dest not in self.nodes:
            dest = "hub"
        if n.get("node") not in self.nodes:
            n["node"] = "hub"
        n["pending_action"] = act
        n["pending_target"] = target_id
        n["free_target"] = None
        n["working"] = False
        n["action_progress"] = 0.0
        if act == "chop":
            avail = [i for i in range(4) if i not in self.felled_trees]
            n["station_idx"] = random.choice(avail) if avail else (n["slot"] % 4)
        else:
            n["station_idx"] = n["slot"] % 4
        cur_nx, cur_ny = self.nodes[n["node"]]
        off_road = ((float(n.get("x", cur_nx)) - cur_nx) ** 2 + (float(n.get("y", cur_ny)) - cur_ny) ** 2) > 0.0018
        road_steps = find_path(n["node"], dest)[1:]
        n["path"] = ([n["node"]] + road_steps) if off_road else road_steps
        n["task_label"] = label

    def _set_open_world_task(
        self, n: dict[str, Any], act: str, tx: float, ty: float, label: str, target_id: str | None = None
    ) -> None:
        gw = self._pick_gateway_node(tx, ty)
        self._set_task(n, act, gw, label, target_id=target_id)
        offsets = [(-0.9, 0.6), (0.9, 0.6), (-0.4, 1.1), (0.4, 1.1)]
        ox, oy = offsets[int(n.get("slot", 0)) % 4]
        ftx = clamp(tx + ox, 2.5, MAP_TW - 2.5) / MAP_TW
        fty = clamp(ty + oy, 2.5, MAP_TH - 2.5) / MAP_TH
        n["free_target"] = [round(ftx, 4), round(fty, 4)]

    def _spawn_world_quest(self) -> dict[str, Any] | None:
        if len(self.active_quests) >= 3:
            return None
        active_tids = {q.get("template_id") for q in self.active_quests}
        active_pois = {q.get("poi") for q in self.active_quests}
        pool = (
            [t for t in QUEST_TEMPLATES if t["id"] not in active_tids and t["poi"] not in active_pois]
            or [t for t in QUEST_TEMPLATES if t["id"] not in active_tids]
            or list(QUEST_TEMPLATES)
        )
        tpl = random.choice(pool)
        sites = self.layout.get("sites") or {}
        anchor = sites.get(tpl["poi"])
        if isinstance(anchor, list) and len(anchor) == 2:
            qtx = round(clamp(float(anchor[0]) + 1.6, 4.0, MAP_TW - 4.5), 1)
            qty = round(clamp(float(anchor[1]) + 2.2, 3.5, MAP_TH - 4.0), 1)
        else:
            groves = self.layout.get("groves") or [[16, 20]]
            gx, gy = random.choice(groves)
            qtx = round(clamp(float(gx) + 1.2, 5.0, MAP_TW - 5.5), 1)
            qty = round(clamp(float(gy) + 1.2, 5.0, MAP_TH - 5.5), 1)
        era_mult = max(1, compute_village_era(len(self.unlocked_buildings), len(self.unlocked_techs))["tier"] // 3)
        scaled_rewards = {
            k: (v if k == "mood" else int(round(v * (1.0 + 0.22 * (era_mult - 1)))))
            for k, v in tpl["rewards"].items()
        }
        summary_parts = []
        for k, icon in (("wood", "🪵"), ("stone", "🪨"), ("food", "🌾"), ("science", "🔮"), ("credits", "🪙"), ("mood", "😊")):
            if k in scaled_rewards:
                summary_parts.append(f"+{scaled_rewards[k]}{icon}")
        quest = {
            "id": f"q-{int(time.time() * 1000)}-{random.randint(10, 99)}",
            "template_id": tpl["id"],
            "icon": tpl["icon"],
            "title": tpl["title"],
            "desc": tpl["desc"],
            "poi": tpl["poi"],
            "skill": tpl["skill"],
            "elite": bool(tpl.get("elite")),
            "tx": qtx,
            "ty": qty,
            "steps_done": 0,
            "steps_needed": int(tpl["steps"]),
            "rewards": scaled_rewards,
            "reward_summary": ("★ " if tpl.get("elite") else "") + " ".join(summary_parts),
            "ttl": 540,
        }
        self.active_quests.append(quest)
        return quest

    def _assign_next_task(self, n: dict[str, Any]) -> None:
        is_night = self.hour >= 21.5 or self.hour < 5.5

        # Priority 1: survival needs (eat before getting exhausted; staggered night rest)
        if n["hunger"] > 54 and self.resources["food"] > 0:
            eat_dest = "east_village" if (n.get("node") == "east_village" and "east_bakery" in self.unlocked_buildings) else "house1"
            self._set_task(n, "eat", eat_dest, "A reponer fuerzas 🍙")
            return
        night_sleep_thresh = 54 + (int(n.get("slot", 0)) % 4) * 7
        if n["energy"] < 26 or (is_night and n["energy"] < night_sleep_thresh):
            dest = "house2" if ("house2" in self.unlocked_buildings and n["slot"] % 2 == 1) else "house1"
            lbl = "Noche → a descansar" if is_night else "Agotado → a descansar"
            self._set_task(n, "sleep", dest, lbl)
            return

        # Unhappy villagers take a social break (or visit Torii sanctuary!)
        if n["mood"] < MOOD_LOW:
            dest = "torii" if ("torii" in self.unlocked_buildings and random.random() < 0.4) else "hub"
            self._set_task(n, "chat", dest, "Desanimado → a charlar 💬")
            return

        # Priority 1B: EPIC WORLD BOSS ENCOUNTER — brave & healthy heroes rally to defend the realm!
        if self.world_boss and int(self.world_boss.get("hp", 0)) > 0 and n["energy"] >= 36 and n["hunger"] <= 56:
            brave = n.get("trait_name") == "Valiente" or random.random() < 0.62
            if brave:
                self._set_open_world_task(
                    n, "boss", float(self.world_boss["tx"]), float(self.world_boss["ty"]),
                    f"⚔️ ¡{self.world_boss['icon']} {self.world_boss['name']}!",
                    target_id=self.world_boss["id"],
                )
                return

        # Priority 2: cooperative Age of Empires construction when resources ready!
        nxt = self._next_building()
        if nxt and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
            dest = nxt.get("base", nxt["id"])
            dest = dest if dest in self.nodes else "hub"
            self._set_task(n, "build", dest, f"Construir {nxt['name']}", target_id=nxt["id"])
            return

        # Priority 3: smart gathering weighted by village needs + villager specialty
        w_chop = 1.6 + (2.6 if nxt and self.resources["wood"] < nxt["wood"] else 0.0)
        w_mine = 1.3 + (2.7 if nxt and self.resources["stone"] < nxt["stone"] else 0.0)
        food_target = max(40, len(self.npcs) * 20)
        w_farm = (2.4 if self.resources["food"] < 15 else 1.2) if "farm" in self.unlocked_buildings and self.resources["food"] < food_target else 0.0
        w_fish = (1.8 if self.resources["food"] < 25 else 1.05) if "dock" in self.unlocked_buildings else 0.0
        w_trade = 1.5 if "market" in self.unlocked_buildings else 0.0
        can_research = "academy" in self.unlocked_buildings or "tower" in self.unlocked_buildings
        unresearched = len(self.unlocked_techs) < len(TECH_TREE)
        w_research = ((2.2 if unresearched else 1.25) * (1.6 if self.weather == "aurora" else 1.0)) if can_research else 0.0
        w_quest = 2.5 if (self.active_quests and n["energy"] >= 40 and n["hunger"] <= 50) else 0.0
        w_chat = (1.7 if self.weather == "festival" else (1.3 if 19.2 <= self.hour <= 21.2 else 0.85)) if not is_night else 0.2

        role_low = n["role"].lower()
        if "explor" in role_low or "cazad" in role_low or "guard" in role_low:
            if w_quest > 0:
                w_quest *= 1.65
        if "carpint" in role_low or "leñad" in role_low or "explor" in role_low:
            w_chop *= 1.35
        elif "agric" in role_low or "panad" in role_low or "chef" in role_low or "herbor" in role_low:
            if w_farm > 0:
                w_farm *= 1.45
        elif "pesc" in role_low:
            if w_fish > 0:
                w_fish *= 1.7
        elif "comerc" in role_low:
            if w_trade > 0:
                w_trade *= 1.5
        elif "sab" in role_low or "alquim" in role_low or "ingen" in role_low or "arq" in role_low:
            if w_research > 0:
                w_research *= 1.55

        choices = [
            (k, w) for k, w in [
                ("chop", w_chop), ("mine", w_mine), ("farm", w_farm),
                ("fish", w_fish), ("trade", w_trade), ("research", w_research),
                ("quest", w_quest), ("chat", w_chat),
            ] if w > 0
        ]
        act = random.choices([k for k, _ in choices], weights=[w for _, w in choices], k=1)[0]

        if act == "quest" and self.active_quests:
            # Pick quest needing cooperative help or matching villager specialty
            best_q = min(
                self.active_quests,
                key=lambda q: (
                    sum(1 for o in self.npcs.values() if o.get("pending_target") == q["id"])
                    - (1 if q.get("elite") else 0)
                    - (0.5 if q.get("skill") == n.get("top_skill") else 0)
                ),
            )
            self._set_open_world_task(
                n, "quest", best_q["tx"], best_q["ty"],
                f"Misión: {best_q['icon']} {best_q['title']}",
                target_id=best_q["id"],
            )
            return

        chat_spots = ["hub"] + (["well"] if "well" in self.unlocked_buildings else []) + (["torii"] if "torii" in self.unlocked_buildings else []) + [v for v in ("east_village", "south_village") if v in self.unlocked_buildings]
        research_spots = ["tower"] + (["wonder"] if "observatory" in self.unlocked_buildings else [])
        dest_map = {
            "chop": "forest",
            "mine": random.choice(["quarry"] + (["south_village"] if "south_workshop" in self.unlocked_buildings else [])),
            "farm": random.choice(["farm"] + (["south_village"] if "south_farm" in self.unlocked_buildings else [])),
            "fish": "dock",
            "trade": random.choice(["market"] + (["east_village"] if "east_market" in self.unlocked_buildings else [])),
            "research": random.choice(research_spots),
            "chat": random.choice(chat_spots),
        }
        label_map = {
            "chop": "Hacia el bosque 🪵",
            "mine": "Hacia la cantera 🪨",
            "farm": "Hacia el huerto 🌾",
            "fish": "Hacia el embarcadero 🎣",
            "trade": "Hacia el mercado 🪙",
            "research": "Hacia la Academia 🔮" if "academy" in self.unlocked_buildings else "Hacia Torre IoT 🔮",
            "chat": "Hacia la plaza 💬",
        }
        dest = dest_map[act]
        if dest == "south_village":
            label_map[act] = "Hacia la aldea del Sur 🌾"
        elif dest == "east_village":
            label_map[act] = "Hacia la aldea del Este 🏘️"
        elif dest == "torii":
            label_map[act] = "Hacia el Santuario Torii ⛩️"
        self._set_task(n, act, dest, label_map[act])

    def _begin_work(self, n: dict[str, Any]) -> None:
        act = n["pending_action"]
        if not act:
            return
        if act == "build":
            nxt = self._next_building()
            if not nxt or nxt["id"] != n.get("pending_target") or self.resources["wood"] < nxt["wood"] or self.resources["stone"] < nxt["stone"]:
                n["pending_action"] = None
                n["pending_target"] = None
                n["current_action"] = "idle"
                n["wait_ticks"] = 4
                return
        if act == "boss":
            if not self.world_boss or int(self.world_boss.get("hp", 0)) <= 0:
                n["pending_action"] = None
                n["pending_target"] = None
                n["free_target"] = None
                n["current_action"] = "idle"
                n["wait_ticks"] = 2
                return
        if act == "quest":
            q_live = next((item for item in self.active_quests if item["id"] == n.get("pending_target")), None)
            if not q_live:
                n["pending_action"] = None
                n["pending_target"] = None
                n["free_target"] = None
                n["current_action"] = "idle"
                n["wait_ticks"] = 2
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
            "fish": "Pescando en la laguna…",
            "research": "Investigando códices y estrellas…",
            "quest": f"Resolviendo misión {(next((q['title'] for q in self.active_quests if q['id'] == n.get('pending_target')), 'en tierras salvajes'))}…",
            "boss": f"⚔️ ¡Combatiendo a {(self.world_boss or {}).get('name', 'Coloso')}!",
            "explore": "Explorando rincón salvaje…",
            "build": f"Construyendo {(self._next_building() or {}).get('name', 'obra')}…",
            "eat": "Comiendo junto al horno…",
            "sleep": "Durmiendo plácidamente…",
            "trade": "Negociando en el puesto…",
            "chat": "Charlando animadamente…",
        }
        n["task_label"] = work_labels.get(act, "Trabajando…")

        if act == "chat":
            others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
            partner = min(others, key=lambda o: (o["x"] - n["x"]) ** 2 + (o["y"] - n["y"]) ** 2) if others else None
            if n.get("origin_world_id") != self.world_id:
                pair = random.choice([
                    (f"¡Vengo de {n['origin_world_id']}!", "¡Bienvenido a nuestra tierra!"),
                    (f"En {n['origin_world_id']} los ríos son distintos.", "¡Cuéntanos más de tu aldea!"),
                    ("¡Qué hospitalaria es esta aldea!", "¡Aquí tienes tu segunda casa!"),
                ])
            else:
                pair = random.choice(SOCIAL_LINES)
            n["speech"] = pair[0]
            n["speech_ticks"] = dur + 8
            if partner and ((partner["x"] - n["x"]) ** 2 + (partner["y"] - n["y"]) ** 2) < 0.06:
                partner["speech"] = pair[1]
                partner["speech_ticks"] = dur + 8
        elif act == "quest":
            n["speech"] = random.choice([
                "¡Investigando este hallazgo!",
                "¡Casi tengo la clave!",
                "¡Por la gloria de la aldea!",
                "¡Qué lugar tan increíble!",
            ])
            n["speech_ticks"] = dur + 4
        elif act == "boss":
            n["speech"] = random.choice([
                "¡Por la gloria de nuestra aldea!",
                "¡Ataque conjunto, héroes!",
                "¡No retrocederemos!",
                "¡Fuego arcano, ahora!",
            ])
            n["speech_ticks"] = dur + 4

    def _complete_work(self, n: dict[str, Any]) -> None:
        act = n["pending_action"] or n["current_action"]
        target_id = n.get("pending_target")
        n["pending_action"] = None
        n["pending_target"] = None
        n["working"] = False
        n["action_progress"] = 0.0
        n["current_action"] = "idle"
        self._enrich_npc(n)

        workshop_bonus = (1 if "workshop" in self.unlocked_buildings else 0) + 2 * sum(
            bool(re.fullmatch(r"workshop_[0-9]+", b)) for b in self.unlocked_buildings
        )
        citadel_bonus = 4 if "citadel" in self.unlocked_buildings else 0
        metal_bonus = (3 if "runic_metallurgy" in self.unlocked_techs else 0) + (4 if "golem_heart" in self.unlocked_relics else 0)
        irr_bonus = (3 if "precision_irrigation" in self.unlocked_techs else 0) + (5 if "chalice_plenty" in self.unlocked_relics else 0)
        energy_mult = 0.75 if "fauna_bond" in self.unlocked_techs else 1.0
        silk_mult = (1.4 if "silk_guilds" in self.unlocked_techs else 1.0) * (1.35 if "wind_sextant" in self.unlocked_relics else 1.0)
        gold_age_mult = 1.5 if self.golden_age_ticks > 0 else 1.0
        zen_factor = (0.72 if "torii" in self.unlocked_buildings else 1.0) * (0.5 if self.weather in ("festival", "aurora") or self.golden_age_ticks > 0 else 1.0)

        if act in ("chop", "mine", "farm", "fish", "research", "quest", "boss", "explore"):
            n["mood"] = clamp(n["mood"] - WORK_MOOD_COST[act] * zen_factor)

        if act == "chop":
            gain = int(round((2 + n["skills"].get("tala", 1) + workshop_bonus + citadel_bonus + metal_bonus + (
                2 * sum(bool(re.fullmatch(r"east_village(?:_[0-9]+)?", b)) for b in self.unlocked_buildings)
            )) * gold_age_mult))
            self.resources["wood"] += gain
            n["energy"] = clamp(n["energy"] - 7 * energy_mult)
            n["task_label"] = f"Taló +{gain} madera"
            n["reward_text"] = f"+{gain} 🪵"
            n["reward_ticks"] = 20
            self.felled_trees[n.get("station_idx", 0) % 4] = 95
            self._gain_xp(n, "chop")
            self._persist_event(n["npc_id"], "chop", "bosque", value=gain, message=f"{n['name']} taló +{gain} madera")

        elif act == "mine":
            gain = int(round((2 + n["skills"].get("canteria", 1) + workshop_bonus + citadel_bonus + metal_bonus + (2 if "south_workshop" in self.unlocked_buildings else 0)) * gold_age_mult))
            self.resources["stone"] += gain
            n["energy"] = clamp(n["energy"] - 8 * energy_mult)
            n["task_label"] = f"Picó +{gain} piedra"
            n["reward_text"] = f"+{gain} 🪨"
            n["reward_ticks"] = 20
            self._gain_xp(n, "mine")
            location = "aldea_sur" if n["node"] == "south_village" else "cantera"
            self._persist_event(
                n["npc_id"], "mine", location, value=gain,
                message=f"{n['name']} extrajo +{gain} piedra" + (" en la aldea del Sur" if location == "aldea_sur" else ""),
            )

        elif act == "farm":
            mult = 2 if "windmill" in self.unlocked_buildings else 1
            rain_bonus = 2 if self.weather == "rain" else 0
            gain = int(round((
                (2 + n["skills"].get("agricultura", 1)) * mult
                + rain_bonus + citadel_bonus + irr_bonus
                + (3 * sum(bool(re.fullmatch(r"farm_[0-9]+", b)) for b in self.unlocked_buildings))
                + (2 * sum(bool(re.fullmatch(r"south_village(?:_[0-9]+)?", b)) for b in self.unlocked_buildings))
                + (2 if "east_bakery" in self.unlocked_buildings else 0)
                + (3 if "south_farm" in self.unlocked_buildings else 0)
            ) * gold_age_mult))
            self.resources["food"] += gain
            self.crop_stage = 0.22
            n["energy"] = clamp(n["energy"] - 5 * energy_mult)
            n["task_label"] = f"Cosechó +{gain} comida"
            n["reward_text"] = f"+{gain} 🌾"
            n["reward_ticks"] = 20
            self._gain_xp(n, "farm")
            self._persist_event(n["npc_id"], "farm", "huerto", value=gain, message=f"{n['name']} cosechó +{gain} comida")

        elif act == "fish":
            fish_food = int(round((3 + n["skills"].get("pesca", 1) + (2 if self.weather == "rain" else 0)) * gold_age_mult))
            fish_gold = int(round((5 + n["skills"].get("pesca", 1) * 2) * silk_mult * gold_age_mult))
            self.resources["food"] += fish_food
            n["credits"] += fish_gold
            n["mood"] = clamp(n["mood"] + 10)
            n["energy"] = clamp(n["energy"] - 4 * energy_mult)
            n["task_label"] = f"Pescó +{fish_food}🐟 +{fish_gold}🪙"
            n["reward_text"] = f"🎣 +{fish_food}🐟"
            n["reward_ticks"] = 22
            self._gain_xp(n, "fish")
            self._persist_event(
                n["npc_id"], "fish", "embarcadero", value=fish_food,
                message=f"🎣 {n['name']} pescó en la laguna (+{fish_food} comida, +{fish_gold} monedas)",
            )

        elif act == "research":
            acad_lvls = (1 if "academy" in self.unlocked_buildings else 0) + sum(
                bool(re.fullmatch(r"academy_[0-9]+", b)) for b in self.unlocked_buildings
            )
            base_sci = (
                2 + n["skills"].get("ciencia", 1)
                + acad_lvls * 3
                + (4 if "observatory" in self.unlocked_buildings else 0)
                + (5 if "astral_spire" in self.unlocked_buildings else 0)
                + (5 if "alexandria_codex" in self.unlocked_relics else 0)
            )
            sci_gain = int(round(base_sci * (2 if self.weather == "aurora" else 1) * gold_age_mult))
            self.resources["science"] = self.resources.get("science", 0) + sci_gain
            n["mood"] = clamp(n["mood"] + 8)
            n["energy"] = clamp(n["energy"] - 4 * energy_mult)
            n["task_label"] = f"Investigó +{sci_gain} Ciencia 🔮"
            n["reward_text"] = f"+{sci_gain} 🔮"
            n["reward_ticks"] = 22
            self._gain_xp(n, "research")
            loc = "observatorio" if ("observatory" in self.unlocked_buildings and n["node"] == "wonder") else "academia"
            self._persist_event(
                n["npc_id"], "research", loc, value=sci_gain,
                message=f"🔮 {n['name']} generó +{sci_gain} Ciencia en {loc}",
            )

        elif act == "build":
            nxt = self._next_building()
            if nxt and (target_id is None or nxt["id"] == target_id) and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
                self.resources["wood"] -= nxt["wood"]
                self.resources["stone"] -= nxt["stone"]
                self.unlocked_buildings.append(nxt["id"])
                self.build_progress.pop(nxt["id"], None)
                sci_b = 8 if self.weather == "aurora" else 4
                self.resources["science"] = self.resources.get("science", 0) + sci_b
                n["mood"] = clamp(n["mood"] - WORK_MOOD_COST["build"] * zen_factor)
                for villager in self.npcs.values():
                    villager["mood"] = clamp(villager["mood"] + 12)
                n["celebrate_ticks"] = 26
                n["speech"] = f"¡{nxt['name']} listo!"
                n["speech_ticks"] = 28
                n["reward_text"] = f"🏗️ {nxt['name']} +{sci_b}🔮"
                n["reward_ticks"] = 28
                n["task_label"] = f"Construyó {nxt['name']}"
                self._gain_xp(n, "build")
                self._add_splendor(18)
                self._persist_event(
                    n["npc_id"], "build", nxt["id"], value=len(self.unlocked_buildings),
                    message=f"🏗️ ¡{n['name']} inauguró {nxt['name']}! (+{sci_b}🔮)",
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
            bonus = 88 if "citadel" in self.unlocked_buildings else (75 if n["node"] == "house2" else 65)
            n["energy"] = clamp(n["energy"] + bonus)
            n["mood"] = clamp(n["mood"] + (16 if "citadel" in self.unlocked_buildings else 8))
            n["task_label"] = "Descansado al 100%"
            n["reward_text"] = "+⚡ Energía"
            n["reward_ticks"] = 18
            self._persist_event(n["npc_id"], "sleep", n["node"], value=bonus, message=f"{n['name']} descansó en {n['node']}")

        elif act == "trade":
            base_gain = (
                random.randint(10, 20)
                + n["skills"].get("comercio", 1) * 3
                + (10 * sum(bool(re.fullmatch(r"market_[0-9]+", b)) for b in self.unlocked_buildings))
                + (8 if "east_market" in self.unlocked_buildings else 0)
                + (12 if "airship_dock" in self.unlocked_buildings else 0)
            )
            gain = int(round(base_gain * silk_mult * gold_age_mult * (1.5 if self.weather == "festival" else 1.0)))
            n["credits"] += gain
            n["mood"] = clamp(n["mood"] + 6)
            n["reward_text"] = f"+{gain} 🪙"
            n["reward_ticks"] = 20
            n["task_label"] = f"Vendió por +{gain} 🪙"
            self._gain_xp(n, "trade")
            location = "aldea_este" if n["node"] == "east_village" else "mercado"
            self._persist_event(
                n["npc_id"], "trade", location, value=gain,
                message=f"{n['name']} comerció (+{gain} monedas)" + (" en la aldea del Este" if location == "aldea_este" else ""),
            )

        elif act == "chat":
            well_bonus = (4 if "well" in self.unlocked_buildings else 0) + (6 if n["node"] == "torii" else 0)
            n["mood"] = clamp(n["mood"] + 22 + well_bonus)
            n["task_label"] = "Charla animada"
            loc = "santuario" if n["node"] == "torii" else "plaza"
            self._persist_event(n["npc_id"], "chat", loc, value=1, message=f"{n['name']}: \"{n['speech'] or '¡Buen día!'}\"")

        elif act == "explore":
            coins_found = random.randint(9, 18)
            sci_found = random.randint(4, 9)
            food_found = random.randint(4, 8)
            n["credits"] += coins_found
            self.resources["science"] = self.resources.get("science", 0) + sci_found
            self.resources["food"] += food_found
            n["mood"] = clamp(n["mood"] + 12)
            n["energy"] = clamp(n["energy"] - 4 * energy_mult)
            n["celebrate_ticks"] = 16
            n["reward_text"] = f"🧭 +{coins_found}🪙 +{sci_found}🔮"
            n["reward_ticks"] = 22
            n["task_label"] = f"Exploró (+{coins_found}🪙 +{sci_found}🔮)"
            self._gain_xp(n, "research")
            self._persist_event(
                n["npc_id"], "explore", "frontera", value=coins_found,
                message=f"🧭 {n['name']} exploró tierras salvajes (+{coins_found}🪙, +{sci_found}🔮, +{food_found}🌾)",
            )

        elif act == "quest":
            q = next((item for item in self.active_quests if item["id"] == target_id), None)
            n["energy"] = clamp(n["energy"] - 5 * energy_mult)
            q_skill_act = next((a for a, sk in SKILL_FOR_ACTION.items() if sk == (q or {}).get("skill")), "research")
            self._gain_xp(n, q_skill_act)
            if q:
                q["steps_done"] = int(q.get("steps_done", 0)) + 1
                if q["steps_done"] >= q["steps_needed"]:
                    self.active_quests = [item for item in self.active_quests if item["id"] != q["id"]]
                    self.quests_completed += 1
                    rw = q.get("rewards") or {}
                    for rk in ("wood", "stone", "food", "science"):
                        if rk in rw:
                            self.resources[rk] = self.resources.get(rk, 0) + int(rw[rk])
                    if "credits" in rw:
                        share = max(12, int(rw["credits"]) // max(1, len(self.npcs)))
                        n["credits"] += int(rw["credits"]) - share * (len(self.npcs) - 1)
                        for other in self.npcs.values():
                            if other["npc_id"] != n["npc_id"]:
                                other["credits"] += share
                    mood_boost = int(rw.get("mood", 14))
                    for villager in self.npcs.values():
                        villager["mood"] = clamp(villager["mood"] + mood_boost)
                        villager["celebrate_ticks"] = max(villager.get("celebrate_ticks", 0), 22)
                    self._gain_xp(n, q_skill_act)
                    self._add_splendor(14 if q.get("elite") else 9)
                    relic_won = self._unlock_next_relic() if q.get("elite") else None
                    n["speech"] = f"¡Misión {q['title']} completada!"
                    n["speech_ticks"] = 20
                    n["reward_text"] = f"🏺 {relic_won['name']}" if relic_won else f"⚔️ {q['reward_summary']}"
                    n["reward_ticks"] = 18
                    n["task_label"] = f"Completó {q['title']}!"
                    msg = f"⚔️ ¡{n['name']} completó la misión «{q['icon']} {q['title']}»! ({q['reward_summary']})"
                    self._persist_event(n["npc_id"], "quest", q.get("poi", "frontera"), value=self.quests_completed, message=msg)
                    self._persist_state()
                else:
                    n["reward_text"] = f"⚔️ {q['steps_done']}/{q['steps_needed']}"
                    n["reward_ticks"] = 20
                    n["task_label"] = f"Avanzó {q['title']} ({q['steps_done']}/{q['steps_needed']})"
                    # Continue solving next stage right on site if healthy!
                    if n["energy"] >= 28 and n["hunger"] <= 68:
                        n["pending_action"] = "quest"
                        n["pending_target"] = q["id"]

        elif act == "boss":
            wb = self.world_boss
            n["energy"] = clamp(n["energy"] - 5 * energy_mult)
            b_skill_act = next((a for a, sk in SKILL_FOR_ACTION.items() if sk == (wb or {}).get("skill")), "mine")
            self._gain_xp(n, b_skill_act)
            if wb and int(wb.get("hp", 0)) > 0:
                dmg = 2 if ("valkyrie_blade" in self.unlocked_relics or int(n.get("rank_tier", 0)) >= 5) else 1
                wb["hp"] = max(0, int(wb["hp"]) - dmg)
                if wb["hp"] <= 0:
                    self.world_boss = None
                    self.bosses_defeated += 1
                    rw = wb.get("rewards") or {}
                    for rk in ("wood", "stone", "food", "science"):
                        if rk in rw:
                            self.resources[rk] = self.resources.get(rk, 0) + int(rw[rk])
                    total_c = int(rw.get("credits", 180))
                    share = max(20, total_c // max(1, len(self.npcs)))
                    for villager in self.npcs.values():
                        villager["credits"] += share
                        villager["mood"] = clamp(villager["mood"] + 28)
                        villager["celebrate_ticks"] = max(villager.get("celebrate_ticks", 0), 36)
                        if villager.get("pending_action") == "boss":
                            villager["pending_action"] = None
                            villager["pending_target"] = None
                    relic = self._unlock_next_relic()
                    if relic is None:
                        self.resources["science"] = self.resources.get("science", 0) + 35
                    self._gain_xp(n, b_skill_act)
                    self._add_splendor(46)
                    relic_tag = f" + 🏺 {relic['name']}" if relic else " +35🔮"
                    n["speech"] = f"¡{wb['name']} derrotado!"
                    n["speech_ticks"] = 34
                    n["reward_text"] = f"🏆 ¡VICTORIA!{relic_tag}"
                    n["reward_ticks"] = 32
                    n["task_label"] = f"Derrotó a {wb['name']}!"
                    msg = f"🐉 ¡VICTORIA ÉPICA! {n['name']} y la aldea derrotaron a «{wb['icon']} {wb['name']}»{relic_tag}"
                    self.stimulus_banner = {"source": "epico", "kind": "boss_victory", "value": self.bosses_defeated, "message": msg, "ts": time.strftime("%H:%M:%S")}
                    self.stimulus_ticks = 95
                    self._persist_event(n["npc_id"], "boss", wb.get("poi", "frontera"), value=self.bosses_defeated, message=msg)
                    self._persist_state()
                else:
                    n["reward_text"] = f"⚔️ CRÍTICO -{dmg}♥ ({wb['hp']}/{wb['max_hp']})" if dmg > 1 else f"⚔️ -{dmg}♥ ({wb['hp']}/{wb['max_hp']})"
                    n["reward_ticks"] = 20
                    n["task_label"] = f"Golpeó a {wb['name']} ({wb['hp']}/{wb['max_hp']} ♥)"
                    if n["energy"] >= 24 and n["hunger"] <= 72:
                        n["pending_action"] = "boss"
                        n["pending_target"] = wb["id"]

        n["wait_ticks"] = 2

    async def step(self) -> None:
        async with self._lock:
            if self.paused:
                return
            self.tick_count += 1

            self.hour += 0.022 * self.speed
            if self.hour >= 24.0:
                self.hour -= 24.0
                self.day_count += 1
                dawn_sci = (
                    (4 if "astral_spire" in self.unlocked_buildings else 0)
                    + (4 if "airship_dock" in self.unlocked_buildings else 0)
                    + (6 if "solar_ascension" in self.unlocked_techs else 0)
                )
                if dawn_sci > 0:
                    self.resources["science"] = self.resources.get("science", 0) + dawn_sci
                if "airship_dock" in self.unlocked_buildings or "imperial_airships" in self.unlocked_techs:
                    for villager in self.npcs.values():
                        villager["credits"] += 15

            if self.weather_ticks > 0:
                self.weather_ticks -= 1
                if self.weather_ticks == 0:
                    self.weather = "sunny"
            if self.golden_age_ticks > 0:
                self.golden_age_ticks -= 1
            if self.miracle_ticks > 0:
                self.miracle_ticks -= 1
            if self.stimulus_ticks > 0:
                self.stimulus_ticks -= 1
                if self.stimulus_ticks == 0:
                    self.stimulus_banner = None
            if self.supply_chest_ticks > 0:
                self.supply_chest_ticks -= 1
            if self.travel_transits:
                for tr in self.travel_transits:
                    tr["ttl"] -= 1
                self.travel_transits = [tr for tr in self.travel_transits if tr["ttl"] > 0]

            if "farm" in self.unlocked_buildings:
                growth_rate = 0.009 if self.weather == "rain" else 0.0045
                if "well" in self.unlocked_buildings:
                    growth_rate *= 1.3
                if "precision_irrigation" in self.unlocked_techs:
                    growth_rate *= 1.5
                self.crop_stage = min(1.0, self.crop_stage + growth_rate * self.speed)

            for tidx in list(self.felled_trees.keys()):
                self.felled_trees[tidx] -= int(max(1, self.speed))
                if self.felled_trees[tidx] <= 0:
                    del self.felled_trees[tidx]

            # Interactive clickable map discoveries (subtle & calm: at most 1 at a time, sporadic interval!)
            if self.map_bonuses:
                for mb in self.map_bonuses:
                    mb["ttl"] -= 1
                self.map_bonuses = [mb for mb in self.map_bonuses if mb["ttl"] > 0]
            bonus_interval = 180 if "dimensional_resonance" in self.unlocked_techs else 240
            if len(self.map_bonuses) < 1 and self.tick_count % bonus_interval == 90:
                self._spawn_map_bonus()

            # Dynamic Open-World NPC Quests & Frontier Expeditions (serene pace: 1 background quest at a time!)
            engaged_qids = {n.get("pending_target") for n in self.npcs.values() if n.get("pending_action") == "quest" or n.get("current_action") == "quest"}
            for q in self.active_quests:
                if q["id"] not in engaged_qids:
                    q["ttl"] = int(q.get("ttl", 500)) - 1
            self.active_quests = [q for q in self.active_quests if int(q.get("ttl", 1)) > 0]
            if len(self.active_quests) < 1 and (self.tick_count == 35 or self.tick_count % 180 == 90):
                self._spawn_world_quest()

            # Dynamic Cooperative World Boss Encounters — VERY RARE, SPORADIC EPIC EVENT!
            if self.world_boss is not None:
                engaged_boss = any(n.get("pending_action") == "boss" or n.get("current_action") == "boss" for n in self.npcs.values())
                if not engaged_boss:
                    self.world_boss["ttl"] = int(self.world_boss.get("ttl", 260)) - 1
                    if self.world_boss["ttl"] <= 0:
                        self.world_boss = None
            elif self.tick_count >= 1800 and self.tick_count % 2600 == 1800 and random.random() < 0.45:
                wb = self._spawn_epic_boss()
                msg = f"🐉 ¡EVENTO ÉPICO EN LA FRONTERA! «{wb['icon']} {wb['name']}» ha aparecido ({wb['reward_summary']})"
                self.stimulus_banner = {"source": "frontera", "kind": "boss", "value": wb["max_hp"], "message": msg, "ts": time.strftime("%H:%M:%S")}
                self.stimulus_ticks = 55

            dt_scale = TICK_SECONDS / 0.7
            walk_tech_mult = (
                (1.30 if "imperial_airships" in self.unlocked_techs else 1.0)
                * (1.20 if "airship_dock" in self.unlocked_buildings else 1.0)
                * (1.25 if "phoenix_feather" in self.unlocked_relics else 1.0)
            )
            drain_mult = 0.75 if "fauna_bond" in self.unlocked_techs else 1.0
            for n in self.npcs.values():
                if not (n["working"] and n["current_action"] == "sleep"):
                    n["hunger"] = clamp(n["hunger"] + 0.36 * self.speed * dt_scale)
                    n["energy"] = clamp(n["energy"] - 0.32 * drain_mult * self.speed * dt_scale)
                else:
                    n["energy"] = clamp(n["energy"] + 1.3 * self.speed * dt_scale)
                if self.weather in ("festival", "aurora"):
                    n["mood"] = clamp(n["mood"] + 0.28 * self.speed * dt_scale)

                n["slow"] = (n["hunger"] > 84 or n["energy"] < 16) and n["boost_ticks"] <= 0
                for timer_key in ("bubble_ticks", "speech_ticks", "reward_ticks", "celebrate_ticks", "boost_ticks"):
                    if n.get(timer_key, 0) > 0:
                        n[timer_key] -= 1

                # Phase A: walking along road graph
                if n["path"]:
                    nxt_node = n["path"][0]
                    tx, ty = self._slot_pos(nxt_node, n["slot"])
                    dx = tx - n["x"]
                    dy = ty - n["y"]
                    dist = (dx * dx + dy * dy) ** 0.5
                    rank_speed = (1.0 + min(0.24, n.get("rank_tier", 0) * 0.04)) * walk_tech_mult
                    speed_mult = 1.45 if n["boost_ticks"] > 0 else (0.50 if n["slow"] else rank_speed)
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
                        if not n["path"] and not n.get("free_target"):
                            n["moving"] = False
                            self._begin_work(n)

                # Phase A2: Free off-road Open-World trekking from gateway road node to wilderness POI!
                elif n.get("free_target"):
                    ftx, fty = float(n["free_target"][0]), float(n["free_target"][1])
                    dx = ftx - n["x"]
                    dy = fty - n["y"]
                    dist = (dx * dx + dy * dy) ** 0.5
                    rank_speed = (1.0 + min(0.24, n.get("rank_tier", 0) * 0.04)) * walk_tech_mult
                    speed_mult = 1.45 if n["boost_ticks"] > 0 else (0.50 if n["slow"] else rank_speed)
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
                        n["x"], n["y"] = ftx, fty
                        n["free_target"] = None
                        n["moving"] = False
                        self._begin_work(n)

                # Phase B: actively performing animated on-site work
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
                        if n["pending_action"] and not n["path"] and not n.get("free_target"):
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
                    "fish": ("dock" if "dock" in self.unlocked_buildings else "hub", "Orden: ir a pescar 🎣"),
                    "trade": ("market" if "market" in self.unlocked_buildings else "hub", "Orden: comerciar 🪙"),
                    "research": ("wonder" if "observatory" in self.unlocked_buildings else ("tower" if ("tower" in self.unlocked_buildings or "academy" in self.unlocked_buildings) else "hub"), "Orden: investigar Ciencia 🔮"),
                    "sleep": ("house2" if "house2" in self.unlocked_buildings and n["slot"] % 2 == 1 else "house1", "Orden: ir a descansar 💤"),
                    "chat": ("hub", "Orden: ir a charlar 💬"),
                }
                if task == "build":
                    nxt = self._next_building()
                    if nxt:
                        if self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
                            dest = nxt.get("base", nxt["id"])
                            self._set_task(n, "build", dest if dest in self.nodes else "hub", f"Orden: construir {nxt['name']}", target_id=nxt["id"])
                            n["speech"] = f"¡Voy a construir {nxt['name']}!"
                        else:
                            need_wood = self.resources["wood"] < nxt["wood"]
                            act_g = "chop" if need_wood else "mine"
                            self._set_task(n, act_g, "forest" if need_wood else "quarry", f"Reuniendo para {nxt['name']}")
                            n["speech"] = f"Faltan recursos para {nxt['name']}, ¡voy!"
                elif task in dest_for:
                    actual_act = (
                        "chop" if (task == "farm" and "farm" not in self.unlocked_buildings)
                        else "chat" if (task == "fish" and "dock" not in self.unlocked_buildings)
                        else "chat" if (task == "trade" and "market" not in self.unlocked_buildings)
                        else "chat" if (task == "research" and "tower" not in self.unlocked_buildings and "academy" not in self.unlocked_buildings)
                        else task
                    )
                    dest, lbl = dest_for[task]
                    self._set_task(n, actual_act, dest, lbl)
                    n["speech"] = "¡En marcha!"
                n["speech_ticks"] = 20
                if n["pending_action"] and not n["path"] and not n.get("free_target"):
                    self._begin_work(n)
                self._persist_event(n["npc_id"], "stimulus", n["node"], value=1, message=f"🎯 Asignaste '{task}' a {n['name']}")

            elif cmd == "explore" and body and body.tx is not None and body.ty is not None:
                etx = round(clamp(float(body.tx), 2.5, MAP_TW - 2.5), 1)
                ety = round(clamp(float(body.ty), 2.5, MAP_TH - 2.5), 1)
                # Ensure target tile is dry land
                for rx0, ry0, rx1, ry1 in (self.layout.get("water_rects") or []):
                    if rx0 - 0.5 <= etx <= rx1 + 0.5 and ry0 - 0.5 <= ety <= ry1 + 0.5:
                        raise HTTPException(status_code=409, detail="Ese punto está sobre el agua")
                self._set_open_world_task(n, "explore", etx, ety, f"🧭 Explorar ({int(etx)}, {int(ety)})")
                n["speech"] = "¡A explorar tierras salvajes!"
                n["speech_ticks"] = 22
                if n["pending_action"] and not n["path"] and not n.get("free_target"):
                    self._begin_work(n)
                self._persist_event(n["npc_id"], "explore", "frontera", value=1, message=f"🧭 Enviaste a {n['name']} a explorar ({int(etx)}, {int(ety)})")

            else:
                n["mood"] = clamp(n["mood"] + 8)
                n["celebrate_ticks"] = 12
                n["bubble"] = "👋"
                n["bubble_ticks"] = 20
                if n.get("origin_world_id") != self.world_id:
                    n["speech"] = f"¡Saludos desde {n['origin_world_id']}! 👋"
                else:
                    n["speech"] = random.choice(["¡Hola! 👋", "¡Qué gran día en el valle!", "¡Seguimos creciendo!", "¡Todo persiste en Postgres!"])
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
            elif kind in ("aurora", "meteor", "cosmos", "estrellas"):
                self.weather = "aurora"
                self.weather_ticks = 280
                self.resources["science"] = self.resources.get("science", 0) + 8
                for n in self.npcs.values():
                    n["mood"] = clamp(n["mood"] + 18)
                    n["celebrate_ticks"] = 24
                if len(self.map_bonuses) < 3:
                    self._spawn_map_bonus(force_kind="meteorite")
                msg = msg or "☄️ ¡Aurora Astral y Lluvia de Estrellas! (+8🔮 Ciencia, XP ×1.5, Ciencia ×2)"
            elif kind in ("golden_age", "edad_oro"):
                self.golden_age_points = 0
                self.golden_age_ticks = 320
                self.golden_ages_count += 1
                for n in self.npcs.values():
                    n["mood"] = clamp(n["mood"] + 25)
                    n["celebrate_ticks"] = 30
                msg = msg or f"🌟 ¡Edad de Oro Imperial #{self.golden_ages_count}! Producción, Oro, Ciencia y XP ×1.5"
            elif kind in ("boss", "dragon", "jefe", "coloso"):
                wb = self._spawn_epic_boss()
                msg = msg or f"🐉 ¡{wb['icon']} {wb['name']} ha despertado en la frontera! ({wb['reward_summary']})"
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
            if self.travel_ledger is not None and any(
                row["status"] != "active" or row["origin_world_id"] != self.world_id
                for row in self.travel_ledger.presences()
            ):
                raise HTTPException(status_code=409, detail="No se puede reiniciar con viajes pendientes o visitantes")
            self.day_count = 1
            self.hour = 8.5
            start_res = self.config.get("starting_resources") or {}
            self.resources = {
                "wood": int(start_res.get("wood", 6)),
                "stone": int(start_res.get("stone", 4)),
                "food": int(start_res.get("food", 16)),
                "science": int(start_res.get("science", 0)),
            }
            self.unlocked_buildings = []
            self.unlocked_techs = []
            self.build_progress = {}
            self.weather = "sunny"
            self.weather_ticks = 0
            self.felled_trees = {}
            self.crop_stage = 0.35
            self.travel_transits = []
            self.map_bonuses = []
            self.active_quests = []
            self.quests_completed = 0
            self.golden_age_points = 0
            self.golden_age_ticks = 0
            self.golden_ages_count = 0
            self.unlocked_relics = []
            self.world_boss = None
            self.bosses_defeated = 0
            self.miracle_ticks = 0
            self._init_npcs()
            self._persist_event("system", "reset", "aldea", value=1, message="↺ Aldea reiniciada a Día 1 (1 casa inicial)")
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    def _spawn_map_bonus(self, force_kind: str | None = None) -> None:
        pool = ["chest", "honey", "fish_school"]
        if "observatory" in self.unlocked_buildings or self.weather == "aurora" or "dimensional_resonance" in self.unlocked_techs:
            pool.append("meteorite")
        kind = force_kind or random.choice(pool)
        wrects = self.layout.get("water_rects") or []
        if kind == "fish_school" and wrects:
            r = random.choice(wrects)
            tx = round((r[0] + r[2]) * 0.5 + random.uniform(-0.8, 0.8), 1)
            ty = round((r[1] + r[3]) * 0.5 + random.uniform(-0.6, 0.6), 1)
            label = "🐟 Banco Dorado · ¡clic!"
        else:
            kind = "chest" if kind == "fish_school" else kind
            groves = self.layout.get("groves") or [[16, 20]]
            gx, gy = random.choice(groves)
            tx = round(clamp(float(gx) + 1.2, 5.0, MAP_TW - 6.0), 1)
            ty = round(clamp(float(gy) + 1.2, 5.0, MAP_TH - 6.0), 1)
            if kind == "meteorite":
                label = "☄️ Meteorito Estelar · ¡clic!"
            elif kind == "chest":
                label = "🎁 Cofre del Valle · ¡clic!"
            else:
                label = "🍯 Panal Silvestre · ¡clic!"
        self.map_bonuses.append({
            "id": f"mb-{int(time.time() * 1000)}-{random.randint(10, 99)}",
            "kind": kind,
            "label": label,
            "tx": tx,
            "ty": ty,
            "ttl": 250,
        })

    async def claim_map_bonus(self, bonus_id: str) -> dict[str, Any]:
        async with self._lock:
            target = next((b for b in self.map_bonuses if b["id"] == bonus_id), None)
            if target is None:
                raise HTTPException(status_code=404, detail="Hallazgo ya recogido")
            self.map_bonuses = [b for b in self.map_bonuses if b["id"] != bonus_id]
            kind = target["kind"]
            if kind == "meteorite":
                self.resources["science"] = self.resources.get("science", 0) + 22
                self.resources["stone"] += 18
                each = max(10, 48 // max(1, len(self.npcs)))
                for n in self.npcs.values():
                    n["credits"] += each
                msg = f"☄️ ¡Meteorito Estelar estudiado! (+22🔮 Ciencia, +18🪨 y +{each}🪙 por aldeano)"
            elif kind == "chest":
                self.resources["wood"] += 18
                self.resources["stone"] += 18
                self.resources["science"] = self.resources.get("science", 0) + 4
                msg = "🎁 ¡Cofre del Valle abierto! (+18🪵 +18🪨 +4🔮)"
            elif kind == "fish_school":
                self.resources["food"] += 15
                each = max(10, 60 // max(1, len(self.npcs)))
                for n in self.npcs.values():
                    n["credits"] += each
                msg = f"🐟 ¡Banco Dorado capturado! (+15🌾 y +{each}🪙 por aldeano)"
            else:
                self.resources["food"] += 16
                for n in self.npcs.values():
                    n["mood"] = clamp(n["mood"] + 16)
                    n["energy"] = clamp(n["energy"] + 15)
                msg = "🍯 ¡Panal Silvestre recolectado! (+16🌾 +16 ánimo)"
            for n in self.npcs.values():
                n["celebrate_ticks"] = max(n.get("celebrate_ticks", 0), 14)
            self.stimulus_banner = {
                "source": "mapa",
                "kind": kind,
                "value": 1,
                "message": msg,
                "ts": time.strftime("%H:%M:%S"),
            }
            self.stimulus_ticks = 60
            self._persist_event("system", "gift", "mapa", value=18, message=msg, extra={"bonus_kind": kind})
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def boost_next_project(self) -> dict[str, Any]:
        async with self._lock:
            cost = 120
            total_coins = sum(int(n.get("credits", 0)) for n in self.npcs.values())
            if total_coins < cost:
                raise HTTPException(status_code=409, detail=f"Necesitas {cost} 🪙 entre tus aldeanos (tienes {total_coins} 🪙)")
            remaining = cost
            for n in sorted(self.npcs.values(), key=lambda item: -int(item.get("credits", 0))):
                take = min(int(n.get("credits", 0)), remaining)
                n["credits"] -= take
                remaining -= take
                if remaining <= 0:
                    break
            self.resources["wood"] += 28
            self.resources["stone"] += 24
            nxt = self._next_building()
            if nxt and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
                dest = nxt.get("base", nxt["id"])
                dest = dest if dest in self.nodes else "hub"
                for n in list(self.npcs.values())[:2]:
                    self._set_task(n, "build", dest, f"Gremio: construir {nxt['name']}", target_id=nxt["id"])
                    n["boost_ticks"] = 70
            msg = f"⚡ Caravana del Gremio contratada (-{cost}🪙 → +28🪵 +24🪨)"
            self.stimulus_banner = {"source": "gremio", "kind": "supply", "value": cost, "message": msg, "ts": time.strftime("%H:%M:%S")}
            self.stimulus_ticks = 65
            self._persist_event("system", "trade", "mercado", value=-cost, message=msg)
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def host_royal_banquet(self) -> dict[str, Any]:
        async with self._lock:
            cost = 200
            total_coins = sum(int(n.get("credits", 0)) for n in self.npcs.values())
            if total_coins < cost:
                raise HTTPException(status_code=409, detail=f"Necesitas {cost} 🪙 para celebrar un Banquete Real")
            remaining = cost
            for n in sorted(self.npcs.values(), key=lambda item: -int(item.get("credits", 0))):
                take = min(int(n.get("credits", 0)), remaining)
                n["credits"] -= take
                remaining -= take
                if remaining <= 0:
                    break
            self.weather = "festival"
            self.weather_ticks = 260
            for n in self.npcs.values():
                n["hunger"] = clamp(n["hunger"] - 65)
                n["energy"] = clamp(n["energy"] + 35)
                n["mood"] = clamp(n["mood"] + 30)
                n["celebrate_ticks"] = 32
                n["reward_text"] = "🎉 ¡Banquete +XP!"
                n["reward_ticks"] = 26
                self._gain_xp(n, random.choice(["chop", "mine", "farm", "fish", "trade", "build"]))
            msg = f"🎉 ¡Gran Banquete Real y Festival! (-{cost}🪙 → aldeanos saciados, +XP y ventas ×1.5)"
            self.stimulus_banner = {"source": "aldea", "kind": "festival", "value": cost, "message": msg, "ts": time.strftime("%H:%M:%S")}
            self.stimulus_ticks = 80
            self._persist_event("system", "gift", "plaza", value=-cost, message=msg)
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def research_tech(self, tech_id: str) -> dict[str, Any]:
        async with self._lock:
            tech = next((t for t in TECH_TREE if t["id"] == tech_id), None)
            if tech is None:
                raise HTTPException(status_code=404, detail="Tecnología no encontrada")
            if tech_id in self.unlocked_techs:
                raise HTTPException(status_code=409, detail="Tecnología ya investigada")
            sci = int(self.resources.get("science", 0))
            if sci < tech["cost"]:
                raise HTTPException(status_code=409, detail=f"Necesitas {tech['cost']} 🔮 Ciencia (tienes {sci} 🔮)")
            self.resources["science"] = sci - tech["cost"]
            self.unlocked_techs.append(tech_id)
            for n in self.npcs.values():
                n["mood"] = clamp(n["mood"] + 18)
                n["celebrate_ticks"] = 30
                n["reward_text"] = f"🧬 {tech['name']}"
                n["reward_ticks"] = 28
                self._enrich_npc(n)
            if tech_id in ("dimensional_resonance", "solar_ascension"):
                self.weather = "aurora"
                self.weather_ticks = max(self.weather_ticks, 240)
            self._add_splendor(26)
            msg = f"🧬 ¡Avance civilizatorio: {tech['icon']} {tech['name']}! ({tech['bonus']})"
            self.stimulus_banner = {"source": "academia", "kind": "tech", "value": tech["cost"], "message": msg, "ts": time.strftime("%H:%M:%S")}
            self.stimulus_ticks = 85
            self._persist_event("system", "tech", "academia", value=tech["cost"], message=msg, extra={"tech_id": tech_id})
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def spawn_quest_endpoint(self) -> dict[str, Any]:
        async with self._lock:
            if len(self.active_quests) >= 3:
                raise HTTPException(status_code=409, detail="Ya hay 3 misiones activas en el mundo")
            q = self._spawn_world_quest()
            if q:
                msg = f"📜 Nueva misión en el mundo: {q['icon']} {q['title']} ({q['reward_summary']})"
                self.stimulus_banner = {"source": "frontera", "kind": "quest", "value": 1, "message": msg, "ts": time.strftime("%H:%M:%S")}
                self.stimulus_ticks = 70
                self._persist_event("system", "quest", q["poi"], value=1, message=msg)
                self._persist_state()
                await self._broadcast()
            return self.snapshot()

    async def assign_quest_endpoint(self, quest_id: str, body: QuestAssignBody | None = None) -> dict[str, Any]:
        async with self._lock:
            q = next((item for item in self.active_quests if item["id"] == quest_id), None)
            if q is None:
                raise HTTPException(status_code=404, detail="Misión ya completada o no disponible")
            npc = self.npcs.get(body.npc_id) if (body and body.npc_id) else None
            if npc is None:
                if not self.npcs:
                    raise HTTPException(status_code=409, detail="No hay aldeanos en la aldea")
                npc = max(self.npcs.values(), key=lambda item: float(item.get("energy", 50)) - float(item.get("hunger", 30)))
            self._set_open_world_task(
                npc, "quest", q["tx"], q["ty"],
                f"Misión: {q['icon']} {q['title']}",
                target_id=q["id"],
            )
            npc["speech"] = f"¡En marcha a {q['title']}!"
            npc["speech_ticks"] = 24
            npc["boost_ticks"] = max(int(npc.get("boost_ticks", 0)), 45)
            if npc["pending_action"] and not npc["path"] and not npc.get("free_target"):
                self._begin_work(npc)
            self._persist_event(npc["npc_id"], "quest", q["poi"], value=1, message=f"⚔️ {npc['name']} partió hacia «{q['icon']} {q['title']}»")
            await self._broadcast()
            return self.snapshot()

    async def spawn_boss_endpoint(self, kind: str | None = None) -> dict[str, Any]:
        async with self._lock:
            if kind in ("clear", "none"):
                self.world_boss = None
                self.stimulus_banner = None
                self.stimulus_ticks = 0
                for n in self.npcs.values():
                    if n.get("pending_action") == "boss" or n.get("current_action") == "boss":
                        n["pending_action"] = None
                        n["pending_target"] = None
                        n["free_target"] = None
                        n["working"] = False
                        n["current_action"] = "idle"
                self._persist_state()
                await self._broadcast()
                return self.snapshot()
            wb = self._spawn_epic_boss(force_kind=kind)
            msg = f"🐉 ¡EVENTO ÉPICO! «{wb['icon']} {wb['name']}» desafía a la aldea ({wb['reward_summary']})"
            self.stimulus_banner = {"source": "frontera", "kind": "boss", "value": wb["hp"], "message": msg, "ts": time.strftime("%H:%M:%S")}
            self.stimulus_ticks = 52
            self._persist_event("system", "boss", wb["poi"], value=wb["hp"], message=msg)
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def rally_boss_endpoint(self) -> dict[str, Any]:
        async with self._lock:
            if not self.world_boss or int(self.world_boss.get("hp", 0)) <= 0:
                self._spawn_epic_boss()
            wb = self.world_boss
            assert wb is not None
            rallied = []
            for npc in self.npcs.values():
                self._set_open_world_task(
                    npc, "boss", float(wb["tx"]), float(wb["ty"]),
                    f"⚔️ ¡{wb['icon']} {wb['name']}!",
                    target_id=wb["id"],
                )
                npc["boost_ticks"] = max(int(npc.get("boost_ticks", 0)), 75)
                npc["energy"] = clamp(float(npc.get("energy", 60)) + 25)
                npc["speech"] = f"¡A por {wb['name']}!"
                npc["speech_ticks"] = 28
                if npc["pending_action"] and not npc["path"] and not npc.get("free_target"):
                    self._begin_work(npc)
                rallied.append(npc["name"].split()[0])
            msg = f"📯 ¡CONVOCATORIA HEROICA! {', '.join(rallied)} cargan juntos contra «{wb['icon']} {wb['name']}»"
            self.stimulus_banner = {"source": "aldea", "kind": "boss", "value": len(rallied), "message": msg, "ts": time.strftime("%H:%M:%S")}
            self.stimulus_ticks = 80
            self._persist_event("system", "boss", wb["poi"], value=len(rallied), message=msg)
            await self._broadcast()
            return self.snapshot()

    async def cast_solar_miracle(self) -> dict[str, Any]:
        async with self._lock:
            cost = 150
            total_coins = sum(int(n.get("credits", 0)) for n in self.npcs.values())
            if total_coins < cost:
                raise HTTPException(status_code=409, detail=f"Necesitas {cost} 🪙 para invocar un Milagro Solar")
            remaining = cost
            for n in sorted(self.npcs.values(), key=lambda item: -int(item.get("credits", 0))):
                take = min(int(n.get("credits", 0)), remaining)
                n["credits"] -= take
                remaining -= take
                if remaining <= 0:
                    break
            self.miracle_ticks = 48
            self.crop_stage = 1.0
            for n in self.npcs.values():
                n["energy"] = clamp(n["energy"] + 50)
                n["mood"] = clamp(n["mood"] + 35)
                n["hunger"] = clamp(n["hunger"] - 30)
                n["boost_ticks"] = max(int(n.get("boost_ticks", 0)), 60)
                n["celebrate_ticks"] = 28
                n["reward_text"] = "✨ ¡Bendición Solar!"
                n["reward_ticks"] = 24
            if len(self.map_bonuses) < 3:
                self._spawn_map_bonus(force_kind="meteorite" if "observatory" in self.unlocked_buildings else "chest")
            self._add_splendor(28)
            msg = f"✨ ¡MILAGRO SOLAR INVOCADO! (-{cost}🪙 → energía, cosecha instantánea, hallazgo en el mapa y +28 Esplendor)"
            self.stimulus_banner = {"source": "cielo", "kind": "miracle", "value": cost, "message": msg, "ts": time.strftime("%H:%M:%S")}
            self.stimulus_ticks = 85
            self._persist_event("system", "miracle", "plaza", value=-cost, message=msg)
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
                            {
                                "resources": self.resources,
                                "unlocked_buildings": self.unlocked_buildings,
                                "unlocked_techs": self.unlocked_techs,
                                "quests_completed": self.quests_completed,
                                "weather": self.weather,
                            },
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
        era = compute_village_era(len(self.unlocked_buildings), len(self.unlocked_techs))
        self.resources.setdefault("science", 0)
        quests_out = []
        for q in self.active_quests:
            heroes = [
                n["name"].split()[0]
                for n in self.npcs.values()
                if (n.get("pending_target") == q["id"] and n.get("pending_action") == "quest")
                or (n.get("current_action") == "quest" and abs(n["x"] * MAP_TW - q["tx"]) < 2.6 and abs(n["y"] * MAP_TH - q["ty"]) < 2.6)
            ]
            quests_out.append({**q, "assigned_npcs": heroes})
        boss_out = None
        if self.world_boss and int(self.world_boss.get("hp", 0)) > 0:
            wb = self.world_boss
            b_heroes = [
                n["name"].split()[0]
                for n in self.npcs.values()
                if n.get("pending_action") == "boss" or n.get("current_action") == "boss"
            ]
            boss_out = {**wb, "assigned_npcs": b_heroes}
        return {
            "world": {
                "world_id": self.world_id,
                "name": self.config["name"],
                "theme": self.config.get("theme", "village"),
                "season": self.config.get("season", "spring"),
                "seed": self.config.get("seed", ""),
                "biome": self.layout.get("biome", "emerald_valley"),
                "biome_label": self.layout.get("biome_label", "Valle Esmeralda"),
                "archetype": self.layout.get("archetype", "classic_valley"),
                "archetype_label": self.layout.get("archetype_label", "Valle Clásico"),
                "grid": {"width": int(MAP_TW), "height": int(MAP_TH)},
                "palette": self.config.get("palette", {}),
                "layout": self.layout,
            },
            "state": {
                "era": era,
                "golden_age": {
                    "active": self.golden_age_ticks > 0,
                    "ticks_left": self.golden_age_ticks,
                    "points": self.golden_age_points,
                    "count": self.golden_ages_count,
                },
                "resources": self.resources,
                "total_credits": sum(int(n.get("credits", 0)) for n in self.npcs.values()),
                "map_bonuses": list(self.map_bonuses),
                "active_quests": quests_out,
                "quests_completed": self.quests_completed,
                "world_boss": boss_out,
                "bosses_defeated": self.bosses_defeated,
                "unlocked_relics": self.unlocked_relics,
                "relic_catalog": RELIC_CATALOG,
                "achievements": self._compute_achievements(era["tier"]),
                "miracle_active": self.miracle_ticks > 0,
                "unlocked_buildings": self.unlocked_buildings,
                "unlocked_techs": self.unlocked_techs,
                "tech_tree": TECH_TREE,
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
            "npcs": [self._enrich_npc(n) for n in self.npcs.values()],
            "events": self.recent_events[:18],
            "travel": {
                "enabled": bool(self.travel_ledger and TRAVEL_TOKEN and TRAVEL_PEERS),
                "peers": list(TRAVEL_PEERS),
                "transits": list(self.travel_transits),
                "away": [
                    {
                        "origin_world_id": row["origin_world_id"],
                        "origin_npc_id": row["origin_npc_id"],
                        "name": row["payload"]["name"],
                        "status": row["status"],
                        "destination": row["destination"],
                    }
                    for row in self.travel_ledger.presences() if row["status"] != "active"
                ] if self.travel_ledger else [],
                "stranded": [
                    {"name": row["payload"]["name"], "origin_world_id": row["origin_world_id"]}
                    for row in self.travel_ledger.presences()
                    if row["status"] == "active" and row["unreachable_since"] is not None
                ] if self.travel_ledger else [],
            },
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


async def travel_loop() -> None:
    while True:
        await asyncio.sleep(TRAVEL_RETRY_SECONDS)
        if not store.travel_ledger or not TRAVEL_TOKEN:
            continue
        async with store._lock:
            pending = store.travel_ledger.pending()
        for operation in pending:
            url = TRAVEL_PEERS.get(operation["destination"])
            if not url:
                continue
            try:
                await asyncio.to_thread(_send_travel, url, operation)
            except (OSError, ValueError, RuntimeError) as exc:
                log.info("Viaje %s pendiente: %s", operation["operation_id"], exc)
                continue
            async with store._lock:
                store.travel_ledger.confirm(operation["operation_id"])
                await store._broadcast()
        await check_stranded_visitors()


async def check_stranded_visitors() -> None:
    async with store._lock:
        visitors = [
            npc.copy() for npc in store.npcs.values()
            if npc["origin_world_id"] != store.world_id and npc["origin_world_id"] in TRAVEL_PEERS
        ]
    homes = {npc["origin_world_id"] for npc in visitors}
    results = await asyncio.gather(*(
        asyncio.to_thread(_home_reachable, TRAVEL_PEERS[home], home) for home in homes
    ))
    reachable = dict(zip(homes, results))
    for npc in visitors:
        async with store._lock:
            current = store.npcs.get(npc["npc_id"])
            if not current or store.travel_ledger is None:
                continue
            elapsed = store.travel_ledger.observe_home(current, reachable=reachable[npc["origin_world_id"]])
        if elapsed is not None and elapsed >= TRAVEL_STRANDED_SECONDS:
            try:
                await store.begin_travel(npc["npc_id"], npc["origin_world_id"])
            except HTTPException:
                log.info("El visitante %s ya no está disponible", npc["npc_id"])


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.connect_db()
    if DATABASE_URL and store.conn is None:
        raise RuntimeError("PostgreSQL no está disponible; no se puede recuperar la presencia de aldeanos")
    if store.conn is not None:
        store.enable_travel()
    task = asyncio.create_task(sim_loop())
    travel_task = asyncio.create_task(travel_loop())
    try:
        yield
    finally:
        task.cancel()
        travel_task.cancel()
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


@app.post("/api/npcs/{npc_id}/travel")
async def start_travel(npc_id: str, body: TravelRequest) -> dict[str, str]:
    if not TRAVEL_TOKEN or body.destination not in TRAVEL_PEERS:
        raise HTTPException(status_code=400, detail="Destino no configurado")
    operation = await store.begin_travel(npc_id, body.destination)
    return {"operation_id": operation["operation_id"], "status": "outgoing"}


@app.post("/api/travel/receive")
async def receive_travel(body: TravelOperation, x_village_token: str | None = Header(default=None)) -> dict[str, str]:
    if not TRAVEL_TOKEN or not hmac.compare_digest(x_village_token or "", TRAVEL_TOKEN):
        raise HTTPException(status_code=401, detail="Credencial de aldea inválida")
    if body.source not in TRAVEL_PEERS or body.destination != store.world_id:
        raise HTTPException(status_code=400, detail="Aldea de origen o destino no configurada")
    required = {
        "origin_world_id", "origin_npc_id", "npc_id", "name", "role", "color", "hunger", "energy",
        "mood", "credits", "x", "y", "current_action", "slot", "node", "path", "skills",
    }
    if not required <= body.npc.keys():
        raise HTTPException(status_code=422, detail="Aldeano incompleto")
    await store.accept_travel(body.model_dump())
    return {"status": "accepted"}


@app.post("/api/npcs/{npc_id}/interact")
async def interact_npc(npc_id: str, body: InteractBody | None = None) -> dict[str, Any]:
    return await store.interact_npc(npc_id, body)


@app.post("/api/stimulus")
async def stimulus(body: StimulusBody) -> dict[str, Any]:
    return await store.apply_stimulus(body)


@app.post("/api/bonuses/{bonus_id}/claim")
async def claim_bonus(bonus_id: str) -> dict[str, Any]:
    return await store.claim_map_bonus(bonus_id)


@app.post("/api/projects/boost")
async def boost_project() -> dict[str, Any]:
    return await store.boost_next_project()


@app.post("/api/projects/banquet")
async def royal_banquet() -> dict[str, Any]:
    return await store.host_royal_banquet()


@app.post("/api/tech/{tech_id}/research")
async def research_technology(tech_id: str) -> dict[str, Any]:
    return await store.research_tech(tech_id)


@app.post("/api/quests/spawn")
async def spawn_quest() -> dict[str, Any]:
    return await store.spawn_quest_endpoint()


@app.post("/api/quests/{quest_id}/assign")
async def assign_quest(quest_id: str, body: QuestAssignBody | None = None) -> dict[str, Any]:
    return await store.assign_quest_endpoint(quest_id, body)


@app.post("/api/boss/spawn")
async def spawn_boss(kind: str | None = None) -> dict[str, Any]:
    return await store.spawn_boss_endpoint(kind=kind)


@app.post("/api/boss/rally")
async def rally_boss() -> dict[str, Any]:
    return await store.rally_boss_endpoint()


@app.post("/api/miracle")
async def solar_miracle() -> dict[str, Any]:
    return await store.cast_solar_miracle()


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
