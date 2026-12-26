import sys
from pathlib import Path

import asyncio

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bps  # noqa: E402
import geo  # noqa: E402
import main  # noqa: E402
from test_bps import FakeBps, KEY  # noqa: E402

ORIG_FETCH = bps._fetch_json


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(bps, "BPS_API_KEY", KEY)
    bps._cache.clear()
    bps._sem = asyncio.Semaphore(3)
    main._hits.clear()
    monkeypatch.setattr(bps, "_fetch_json", FakeBps())
    with TestClient(main.app) as c:
        yield c


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok", "bps_key_configured": True}


def test_demographics_ok(client):
    r = client.get("/api/bps/demographics", params={"province": "Bali", "regency": "Denpasar", "kind": "kota"})
    j = r.json()
    assert r.status_code == 200 and j["status"] == "ok" and j["region"]["name"] == "Kota Denpasar"
    assert KEY not in r.text


def test_demographics_ambiguous(client):
    j = client.get("/api/bps/demographics", params={"regency": "Bandung"}).json()
    assert j["status"] == "ambiguous" and len(j["candidates"]) == 2
    j2 = client.get("/api/bps/demographics", params={"domain": "3273"}).json()
    assert j2["status"] == "ok" and j2["region"]["domain_id"] == "3273"


def test_validation(client):
    assert client.get("/api/bps/demographics").status_code == 400
    assert client.get("/api/bps/demographics", params={"regency": "x", "kind": "desa"}).status_code == 422
    assert client.get("/api/bps/demographics", params={"domain": "abc"}).status_code == 422


def test_region_not_found_is_404_json(client):
    r = client.get("/api/bps/demographics", params={"province": "Bali", "regency": "Atlantis"})
    assert r.status_code == 404 and r.json()["code"] == "region_not_found"


def test_missing_key_503(client, monkeypatch):
    monkeypatch.setattr(bps, "BPS_API_KEY", bps._PLACEHOLDER)
    monkeypatch.setattr(bps, "_fetch_json", ORIG_FETCH)   # pakai fungsi asli yang memeriksa key
    bps._cache.clear()
    r = client.get("/api/bps/demographics", params={"regency": "Denpasar"})
    assert r.status_code == 503 and r.json()["code"] == "api_key_missing"
    assert client.get("/api/health").json()["bps_key_configured"] is False


def test_rate_limit(client, monkeypatch):
    monkeypatch.setattr(main, "RATE_PER_MIN", 3)
    codes = [client.get("/api/bps/candidates", params={"domain": "5171"}).status_code for _ in range(5)]
    assert codes[:3] == [200, 200, 200] and codes[3:] == [429, 429]


def test_candidates_debug(client):
    j = client.get("/api/bps/candidates", params={"domain": "5171"}).json()
    assert j["candidates"][0]["var_id"] == 77


def test_year_param_and_available_years(client, monkeypatch):
    from test_bps import PROJ_YEARS
    monkeypatch.setattr(bps, "_fetch_json", FakeBps(years=PROJ_YEARS))
    bps._cache.clear()
    j = client.get("/api/bps/demographics", params={"domain": "5171"}).json()
    assert j["selected_year"] == 2026 and j["available_years"][0] == {"year": 2026, "future": False}
    j2 = client.get("/api/bps/demographics", params={"domain": "5171", "year": 2024}).json()
    assert j2["selected_year"] == 2024


def test_year_validation_and_unavailable(client, monkeypatch):
    from test_bps import PROJ_YEARS
    monkeypatch.setattr(bps, "_fetch_json", FakeBps(years=PROJ_YEARS))
    bps._cache.clear()
    assert client.get("/api/bps/demographics", params={"domain": "5171", "year": "abc"}).status_code == 422
    assert client.get("/api/bps/demographics", params={"domain": "5171", "year": 1800}).status_code == 422
    r = client.get("/api/bps/demographics", params={"domain": "5171", "year": 2001})
    assert r.status_code == 404 and r.json()["code"] == "year_unavailable"


def test_geo_region_endpoint(client, monkeypatch):
    async def fake_nominatim(lat, lon, zoom):
        return {"address": {"city": "Denpasar", "state": "Bali"}, "display_name": "Denpasar, Bali"}
    monkeypatch.setattr(geo, "_nominatim", fake_nominatim)
    monkeypatch.setattr(geo, "MIN_GAP", 0.0)
    j = client.get("/api/geo/region", params={"lat": -8.65, "lon": 115.21}).json()
    assert j["status"] == "ok" and j["domain_id"] == "5171" and j["regency"] == "Kota Denpasar"
    assert client.get("/api/geo/region").status_code == 422


def test_geo_region_upstream_error_is_json(client, monkeypatch):
    async def boom(lat, lon, zoom):
        raise bps.BpsError("geo_unavailable", "Nominatim tidak bisa dihubungi.", 502)
    monkeypatch.setattr(geo, "_nominatim", boom)
    monkeypatch.setattr(geo, "MIN_GAP", 0.0)
    r = client.get("/api/geo/region", params={"lat": -8.65, "lon": 115.21})
    assert r.status_code == 502 and r.json()["code"] == "geo_unavailable"


def test_regions_lists(client):
    provs = client.get("/api/bps/regions").json()["provinces"]
    assert {"domain_id": "5100", "name": "Bali"} in provs
    regs = client.get("/api/bps/regions", params={"province": "5100"}).json()["regencies"]
    assert "Kota Denpasar" in [r["name"] for r in regs]
    assert client.get("/api/bps/regions", params={"province": "Bali"}).status_code == 422


def test_typo_returns_suggestions_with_message(client):
    j = client.get("/api/bps/demographics", params={"regency": "Jembrena"}).json()
    assert j["status"] == "ambiguous" and j["candidates"][0]["domain_id"] == "5101" and "Jembrena" in j["message"]
