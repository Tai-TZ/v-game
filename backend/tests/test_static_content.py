"""The site's own copy of the content reads, in frontend/public/content.

Every committed file must be what the API answers on the same path, and every open zone and level
must have one: a page reads its file first, so a stale file is a stale page.

A failure after a change to zones.json, a level file, the golden files or the block registry
means: rerun ``uv run vgame-export-content`` and commit the files.
"""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from vgame.api.static_content import OUT_DIR, main
from vgame.content.repository import load_catalog


def _files(root: Path) -> list[str]:
    return sorted(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file())


@pytest.mark.parametrize("name", _files(OUT_DIR))
def test_committed_file_is_the_api_answer(client: TestClient, name: str) -> None:
    response = client.get(f"/api/{name.removesuffix('.json')}")

    assert response.status_code == 200
    assert json.loads((OUT_DIR / name).read_text(encoding="utf-8")) == response.json()


def test_every_zone_and_every_open_level_has_a_file() -> None:
    zones = load_catalog().zones
    expected = {"zones.json", "blocks.json"}
    expected |= {f"zones/{zone.id}.json" for zone in zones}
    expected |= {
        f"levels/{level.id}.json"
        for zone in zones
        if zone.status == "open"
        for level in zone.levels
        if level.status == "open"
    }

    assert set(_files(OUT_DIR)) == expected


def test_export_writes_the_committed_files_and_drops_a_closed_level(tmp_path: Path) -> None:
    (tmp_path / "levels").mkdir()
    (tmp_path / "levels" / "da-dong.json").write_text("{}", encoding="utf-8")

    assert main(["--out", str(tmp_path)]) == 0

    assert _files(tmp_path) == _files(OUT_DIR)
    for name in _files(OUT_DIR):
        assert (tmp_path / name).read_bytes() == (OUT_DIR / name).read_bytes(), name
