import asyncio
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bps  # noqa: E402
import geo  # noqa: E402
from test_bps import FakeBps, KEY  # noqa: E402


@pytest.fixture(autouse=True)
def _setup(monkeypatch):
    monkeypatch.setattr(bps, "BPS_API_KEY", KEY)
    monkeypatch.setattr(geo, "MIN_GAP", 0.0)
    bps._cache.clear()
    bps._sem = asyncio.Semaphore(3)
    bps.set_client(None)
    monkeypatch.setattr(bps, "_fetch_json", FakeBps())


def run(coro):
    return asyncio.run(coro)


def fake_nominatim(monkeypatch, by_zoom):
    """by_zoom: {zoom: respons-dict atau Exception}. Mengembalikan daftar zoom yang dipanggil."""
    zooms = []

    async def fn(lat, lon, zoom):
        zooms.append(zoom)
        r = by_zoom.get(zoom, {})
        if isinstance(r, Exception):
            raise r
        return r
    monkeypatch.setattr(geo, "_nominatim", fn)
    return zooms


# ------------------------------ ekstraksi kandidat ------------------------------
def names(addr, display=""):
    return [(c["name"], c["kind"]) for c in geo.extract_names(addr, display)]


def test_extract_kota_from_city_key():
    assert names({"city": "Denpasar", "state": "Bali"}) == [("Denpasar", "kota")]


def test_extract_prefixed_value_in_any_key_comes_first_and_sets_kind_from_prefix():
    # OSM kadang menaruh kabupaten di kunci "city": jenis harus dari awalan nama, bukan dari kuncinya
    assert names({"city": "Kabupaten Bandung", "state": "Jawa Barat"})[0] == ("Kabupaten Bandung", "kabupaten")
    assert names({"village": "Sanur", "county": "Badung", "city": "Kuta"})[:2] == [("Badung", "kabupaten"), ("Kuta", "kota")]


def test_extract_from_display_name_only():
    assert names({"village": "Sanur", "state": "Bali"}, "Sanur, Kota Denpasar, Bali, 80228, Indonesia") == [("Kota Denpasar", "kota")]


def test_extract_skips_subunits_dedupes_and_ignores_empty():
    assert names({"county": "Kecamatan Kuta", "state": "Bali"}) == []
    assert names({"county": "Kabupaten Badung", "regency": "Kabupaten Badung"}, "Kuta, Kabupaten Badung, Bali") == [("Kabupaten Badung", "kabupaten")]
    assert names({}, "") == [] and names(None, None) == []


# ----------------------------------- alur lengkap -----------------------------------
def test_region_for_matches_bps_and_returns_domain(monkeypatch):
    fake_nominatim(monkeypatch, {14: {"address": {"city": "Denpasar", "state": "Bali"}, "display_name": "Denpasar, Bali"}})
    out = run(geo.region_for(-8.65, 115.21))
    assert out["status"] == "ok" and out["matched"] is True
    assert (out["domain_id"], out["regency"], out["kind"], out["province"]) == ("5171", "Kota Denpasar", "kota", "Bali")


def test_region_for_tries_next_zoom_when_first_has_no_candidates(monkeypatch):
    zooms = fake_nominatim(monkeypatch, {
        14: {"address": {"village": "Sanur", "state": "Bali"}},
        10: {"address": {"county": "Kabupaten Badung", "state": "Bali"}},
    })
    out = run(geo.region_for(-8.7, 115.17))
    assert zooms == [14, 10] and out["domain_id"] == "5103"


def test_region_for_not_matched_still_returns_osm_names(monkeypatch):
    fake_nominatim(monkeypatch, {14: {"address": {"county": "Kabupaten Antah", "state": "Bali"}}})
    out = run(geo.region_for(-8.5, 115.2))
    assert out["status"] == "ok" and out["matched"] is False and out["domain_id"] is None and out["regency"] == "Kabupaten Antah"


def test_region_for_without_bps_key_still_fills_from_osm(monkeypatch):
    monkeypatch.setattr(bps, "BPS_API_KEY", bps._PLACEHOLDER)
    fake_nominatim(monkeypatch, {14: {"address": {"city": "Denpasar", "state": "Bali"}}})
    out = run(geo.region_for(-8.65, 115.21))
    assert out["status"] == "ok" and out["matched"] is False and out["regency"] == "Denpasar"


def test_region_for_sea_point_is_not_found_with_helpful_message(monkeypatch):
    zooms = fake_nominatim(monkeypatch, {14: {"error": "Unable to geocode"}, 10: {"error": "Unable to geocode"}, 8: {"error": "Unable to geocode"}})
    out = run(geo.region_for(-8.9, 115.5))
    assert zooms == [14, 10, 8] and out["status"] == "not_found" and "laut" in out["message"]


def test_region_for_outside_indonesia(monkeypatch):
    zooms = fake_nominatim(monkeypatch, {})
    assert run(geo.region_for(48.85, 2.35))["status"] == "not_found" and zooms == []


def test_region_for_network_error_is_raised_but_partial_failure_is_not(monkeypatch):
    err = bps.BpsError("geo_unavailable", "x", 502)
    fake_nominatim(monkeypatch, {14: err, 10: err, 8: err})
    with pytest.raises(bps.BpsError) as e:
        run(geo.region_for(-8.65, 115.21))
    assert e.value.code == "geo_unavailable"
    bps._cache.clear()
    fake_nominatim(monkeypatch, {14: {"address": {"city": "Denpasar", "state": "Bali"}}, 10: err})
    assert run(geo.region_for(-8.65, 115.21))["domain_id"] == "5171"


def test_region_for_is_cached(monkeypatch):
    zooms = fake_nominatim(monkeypatch, {14: {"address": {"city": "Denpasar", "state": "Bali"}}})
    run(geo.region_for(-8.65001, 115.21001))
    run(geo.region_for(-8.65002, 115.21002))       # ~ titik yang sama (pembulatan 3 desimal)
    assert zooms == [14]


def test_throttle_spaces_requests(monkeypatch):
    monkeypatch.setattr(geo, "MIN_GAP", 0.05)
    monkeypatch.setattr(geo, "_next_at", 0.0)

    async def go():
        import time
        t0 = time.monotonic()
        await asyncio.gather(*(geo._throttle() for _ in range(4)))
        return time.monotonic() - t0
    assert run(go()) >= 0.14                        # 4 request -> minimal 3 jeda
