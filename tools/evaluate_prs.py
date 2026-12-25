#!/usr/bin/env python3
"""
Evaluador de Pull Requests para mimove/edem2627-aldea.

Uso (profesor / agente IA):
    python3 tools/evaluate_prs.py
    python3 tools/evaluate_prs.py --markdown > reporte_prs.md

Inspecciona todas las PRs abiertas con GitHub CLI (`gh`), verifica estado de CI,
respeto al contrato SQL (`init.sql`), archivos tocados y ficha en `propuestas/`,
para seleccionar y fusionar lo mejor de cada alumno en el Mundo Definitivo.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from typing import Any


def gh_json(args: list[str]) -> Any:
    res = subprocess.run(["gh", *args], capture_output=True, text=True, check=False)
    if res.returncode != 0:
        sys.stderr.write(f"Error ejecutando gh {' '.join(args)}:\n{res.stderr}\n")
        sys.exit(1)
    return json.loads(res.stdout or "[]")


def classify_layers(files: list[str]) -> list[str]:
    layers = []
    if any(f.startswith("frontend/") for f in files):
        layers.append("🎨 Frontend/Visual")
    if any(f.startswith("backend/") for f in files):
        layers.append("⚙️ Simulación/API")
    if "init.sql" in files:
        layers.append("🗄️ SQL Schema")
    if "world.json" in files:
        layers.append("🌍 World Config")
    if any(f.startswith("propuestas/") and not f.endswith("_plantilla.md") for f in files):
        layers.append("📄 Ficha Propuesta")
    return layers or ["📦 Otros"]


def main() -> None:
    parser = argparse.ArgumentParser(description="Evalúa PRs abiertas de alumnos en edem2627-aldea")
    parser.add_argument("--repo", default="mimove/edem2627-aldea", help="Repositorio owner/name")
    parser.add_argument("--state", default="open", choices=["open", "closed", "all"])
    parser.add_argument("--markdown", action="store_true", help="Imprimir reporte Markdown listo para IA")
    args = parser.parse_args()

    prs = gh_json([
        "pr", "list",
        "--repo", args.repo,
        "--state", args.state,
        "--limit", "100",
        "--json", "number,title,author,headRefName,additions,deletions,files,statusCheckRollup,body,url",
    ])

    if not prs:
        print(f"No hay PRs ({args.state}) en {args.repo} todavía.")
        return

    print(f"# Evaluación de PRs · {args.repo} ({len(prs)} encontradas)\n")
    print("| PR | Autor | Título | CI | Capas | +Líneas/-Líneas | ¿Toca init.sql? |")
    print("|---:|-------|--------|:--:|-------|----------------:|:---------------:|")

    for pr in prs:
        num = pr["number"]
        author = (pr.get("author") or {}).get("login", "unknown")
        title = pr["title"].replace("|", "/")
        files = [f["path"] for f in (pr.get("files") or [])]
        checks = pr.get("statusCheckRollup") or []
        if not checks:
            ci = "⏳"
        elif all((c.get("conclusion") or c.get("state")) in ("SUCCESS", "NEUTRAL", "SKIPPED") for c in checks):
            ci = "✅"
        elif any((c.get("conclusion") or c.get("state")) in ("FAILURE", "ERROR", "TIMED_OUT") for c in checks):
            ci = "❌"
        else:
            ci = "🔄"

        layers = ", ".join(classify_layers(files))
        adds, dels = pr.get("additions", 0), pr.get("deletions", 0)
        touches_sql = "⚠️ Sí" if "init.sql" in files else "✅ Intacto"
        print(f"| [#{num}]({pr['url']}) | `@{author}` | {title} | {ci} | {layers} | `+{adds} / -{dels}` | {touches_sql} |")

    if args.markdown:
        print("\n---\n## Detalle por PR para fusión en el Mundo Definitivo\n")
        for pr in prs:
            num = pr["number"]
            author = (pr.get("author") or {}).get("login", "unknown")
            files = [f["path"] for f in (pr.get("files") or [])]
            print(f"### PR #{num} · {pr['title']} (`@{author}`)")
            print(f"- **Rama:** `{pr['headRefName']}` · **URL:** {pr['url']}")
            print(f"- **Archivos ({len(files)}):** {', '.join(f'`{p}`' for p in files[:15])}")
            body = (pr.get("body") or "").strip()
            if body:
                snippet = "\n".join(line for line in body.splitlines() if not line.strip().startswith("<!--"))[:700]
                print(f"\n{snippet}\n")


if __name__ == "__main__":
    main()
