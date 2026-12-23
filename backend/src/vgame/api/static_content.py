"""The content reads of the API as static files of the site.

``vgame-export-content`` writes ``frontend/public/content/<path>.json`` for every ``GET
/api/<path>`` that answers fixed content: the zone list, each zone, the blocks and each open level.
The browser reads these first, so a zone or a level opens while the free API instance sleeps; the
API is needed only to run a bench. No AI call and no key read.

The files hold exactly what the API answers to anyone: ``LevelSpec.public`` already leaves out
hidden questions, gold and reference graphs. ``tests/test_static_content.py`` compares each
committed file with the API's answer on the same path.
"""

import argparse
import json
from collections.abc import Sequence
from pathlib import Path
from typing import Final

from pydantic import JsonValue

from vgame.api.engine import level_cases
from vgame.api.routes.levels import load_open_level, simulation_public
from vgame.api.routes.zones import ZoneListResponse, ZoneSummary
from vgame.config import Settings
from vgame.content.repository import load_catalog
from vgame.engine.registry import registry_json

OUT_DIR: Final = Path(__file__).resolve().parents[4] / "frontend" / "public" / "content"


def static_content(content_dir: Path) -> dict[str, JsonValue]:
    """Every file by its path under ``/api``, without the extension."""
    zones = load_catalog().zones
    summaries = ZoneListResponse(zones=[ZoneSummary.from_zone(zone) for zone in zones])
    files: dict[str, JsonValue] = {
        "zones": summaries.model_dump(mode="json"),
        "blocks": registry_json(),
    }
    for zone in zones:
        files[f"zones/{zone.id}"] = zone.model_dump(mode="json")
        for meta in zone.levels:
            if zone.status != "open" or meta.status != "open":
                continue
            simulation = simulation_public(meta.id)
            if simulation is None:
                level = load_open_level(meta.id)
                files[f"levels/{meta.id}"] = level.public(level_cases(content_dir, level))
            else:
                files[f"levels/{meta.id}"] = simulation
    return files


def main(argv: Sequence[str] | None = None) -> int:
    """``vgame-export-content``: write every file under ``--out``, and drop the ones left over
    from a level or zone that is no longer there."""
    parser = argparse.ArgumentParser(
        prog="vgame-export-content",
        description="Export the zones, blocks and open levels the API serves as static files.",
    )
    parser.add_argument("--out", type=Path, default=OUT_DIR, help=f"default: {OUT_DIR}")
    out: Path = parser.parse_args(argv).out

    written: set[Path] = set()
    for name, body in static_content(Settings(_env_file=None).content_dir).items():
        path = out / f"{name}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")
        written.add(path)
    for folder in ("zones", "levels"):
        for path in (out / folder).glob("*.json"):
            if path not in written:
                path.unlink()
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
