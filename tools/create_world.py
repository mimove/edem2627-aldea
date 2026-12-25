#!/usr/bin/env python3
"""Create a new village configuration without overwriting an existing one."""

import argparse
import json
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.worldgen import generate_world  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Generar los habitantes iniciales de una aldea")
    parser.add_argument("--world-id", required=True, help="Identificador único de la aldea")
    parser.add_argument("--name", required=True, help="Nombre visible de la aldea")
    parser.add_argument("--seed", help="Semilla reproducible; si se omite se genera una")
    parser.add_argument("--output", type=Path, required=True, help="Archivo nuevo de configuración")
    args = parser.parse_args()
    seed = args.seed or secrets.token_hex(8)
    template = json.loads((ROOT / "world.json").read_text(encoding="utf-8"))
    world = generate_world(template, args.world_id, args.name, seed)
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(world, output, ensure_ascii=False, indent=2)
        output.write("\n")
    layout = world.get("layout") or {}
    biome = layout.get("biome_label", "Valle Esmeralda")
    arch = layout.get("archetype_label", "Mapa Procedural")
    names = ", ".join(npc["name"] for npc in world.get("npcs", []))
    print(f"Aldea creada en {args.output}; semilla: {seed}; geografía: {arch}; bioma: {biome}; habitantes: {names}")


if __name__ == "__main__":
    main()
