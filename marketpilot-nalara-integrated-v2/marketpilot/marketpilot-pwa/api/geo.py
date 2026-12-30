"""Koordinat -> kabupaten/kota (reverse geocoding Nominatim), lalu dicocokkan ke domain BPS.

Dilakukan di backend (bukan di browser) karena:
  * kebijakan Nominatim mewajibkan User-Agent yang mengidentifikasi aplikasi dan maksimal 1 request/detik;
    browser tidak bisa mengatur User-Agent, dan banyak pengguna berarti mudah terkena blokir/429;
  * hasilnya bisa di-cache dan langsung dicocokkan ke nama resmi BPS (plus kode domain), jadi
    tombol "Ambil data penduduk" tidak perlu menebak-nebak ejaan lagi.

Nama dari OSM sering tidak seragam: kadang di kunci `county`, `regency`, `city`, atau `municipality`,
kadang tanpa awalan "Kabupaten"/"Kota", kadang hanya ada di `display_name`. Karena itu semua sumber
dikumpulkan sebagai kandidat, lalu dicocokkan satu per satu ke daftar BPS.
"""
from __future__ import annotations

import asyncio
import os
import re
import time
from typing import Any

import httpx

import bps

NOMINATIM_URL = os.getenv("NOMINATIM_URL", "https://nominatim.openstreetmap.org/reverse")
NOMINATIM_EMAIL = os.getenv("NOMINATIM_EMAIL", "").strip()      # disarankan diisi (kebijakan Nominatim)
USER_AGENT = "MarketPilot/1.0 (analisis pasar UMKM)" + (f" contact:{NOMINATIM_EMAIL}" if NOMINATIM_EMAIL else "")

# zoom 14 = tingkat kelurahan: alamat yang dikembalikan memuat seluruh induk administratifnya (kab/kota, provinsi).
# 10 (kota) dan 8 (kabupaten) hanya cadangan bila zoom 14 tidak menghasilkan kandidat.
ZOOMS = (14, 10, 8)
MIN_GAP = 1.1                       # detik antar request ke Nominatim (batas kebijakan: 1/detik)
TTL_REVERSE = 24 * 3600
TTL_EMPTY = 3600

# Kotak batas Indonesia (dengan sedikit margin).
LAT_RANGE, LON_RANGE = (-11.5, 6.5), (94.0, 142.0)

_next_at = 0.0


async def _throttle() -> None:
    """Jaga jarak antar request ke Nominatim. Tidak ada await antara baca dan tulis, jadi aman untuk banyak task."""
    global _next_at
    now = time.monotonic()
    wait = max(0.0, _next_at - now)
    _next_at = max(now, _next_at) + MIN_GAP
    if wait:
        await asyncio.sleep(wait)


async def _nominatim(lat: float, lon: float, zoom: int) -> dict:
    await _throttle()
    params: dict[str, Any] = {
        "format": "json", "addressdetails": 1, "zoom": zoom, "accept-language": "id",
        "lat": f"{lat:.6f}", "lon": f"{lon:.6f}",
    }
    if NOMINATIM_EMAIL:
        params["email"] = NOMINATIM_EMAIL
    try:
        r = await bps._get_client().get(NOMINATIM_URL, params=params, headers={"User-Agent": USER_AGENT})
    except httpx.HTTPError as e:
        raise bps.BpsError("geo_unavailable", f"Layanan geocoding (Nominatim) tidak bisa dihubungi ({type(e).__name__}).", 502) from None
    if r.status_code == 429:
        raise bps.BpsError("geo_rate_limited", "Batas permintaan Nominatim tercapai. Coba lagi beberapa saat.", 429)
    if r.status_code >= 400:
        raise bps.BpsError("geo_unavailable", f"Nominatim menjawab HTTP {r.status_code}.", 502)
    try:
        data = r.json()
    except ValueError:
        raise bps.BpsError("geo_unavailable", "Respons Nominatim bukan JSON yang valid.", 502) from None
    return data if isinstance(data, dict) else {}


# ----------------------------------------------------------------------------
# Ekstraksi kandidat nama kabupaten/kota dari alamat Nominatim
# ----------------------------------------------------------------------------
_ADMIN_PREFIX = re.compile(r"^\s*(kabupaten|kab\.?|kota)\b", re.I)
_SUBUNIT = re.compile(r"\b(kecamatan|kelurahan|desa|dusun|kampung|rt|rw)\b", re.I)
_NOT_REGENCY_KEYS = {"country", "country_code", "state", "province", "region", "postcode", "ISO3166-2-lvl3", "ISO3166-2-lvl4"}


def extract_names(address: Any, display_name: str = "") -> list[dict]:
    """Kandidat [{name, kind}] dari yang paling pasti ke yang paling lemah.

    1. Nilai/segmen yang berawalan "Kabupaten"/"Kota" (bentuk resmi, paling pasti).
    2. Kunci standar Nominatim: regency/county (kabupaten), city/municipality (kota), state_district.
    """
    a = address if isinstance(address, dict) else {}
    out: list[dict] = []
    seen: set[tuple[str, str | None]] = set()

    def add(name: Any, hint: str | None = None) -> None:
        name = str(name or "").strip()
        if not name or len(name) > 80 or _SUBUNIT.search(name):
            return
        kind = bps.infer_kind(name) or hint
        sig = (" ".join(bps._tokens(name, bps._NOISE)), kind)
        if not sig[0] or sig in seen:
            return
        seen.add(sig)
        out.append({"name": name, "kind": kind})

    for k, v in a.items():
        if k not in _NOT_REGENCY_KEYS and isinstance(v, str) and _ADMIN_PREFIX.match(v):
            add(v)
    for seg in str(display_name or "").split(","):
        if _ADMIN_PREFIX.match(seg):
            add(seg)
    for k in ("regency", "county"):
        add(a.get(k), "kabupaten")
    for k in ("city", "municipality"):
        add(a.get(k), "kota")
    add(a.get("state_district"))
    return out


async def _reverse(lat: float, lon: float) -> dict:
    """Coba beberapa zoom sampai ada kandidat. Error jaringan hanya dilempar bila tidak ada satu pun respons."""
    province, display, names, got_response, err = "", "", [], False, None
    for zoom in ZOOMS:
        try:
            data = await _nominatim(lat, lon, zoom)
        except bps.BpsError as e:
            err = e
            if got_response or e.code == "geo_rate_limited":
                break
            continue
        got_response = True
        addr = data.get("address") if isinstance(data.get("address"), dict) else {}
        province = province or str(addr.get("state") or addr.get("province") or "")
        display = display or str(data.get("display_name") or "")
        names = extract_names(addr, data.get("display_name") or "")
        if names:
            break
    if not got_response and err:
        raise err
    return {"province": province, "display_name": display, "names": names}


async def region_for(lat: float, lon: float) -> dict:
    if not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]):
        return {"status": "not_found", "message": "Koordinat ini di luar wilayah Indonesia. Periksa lagi latitude dan longitude."}

    ck = ("rev", round(lat, 3), round(lon, 3))              # ~100 m: cukup untuk batas kabupaten/kota
    rev = bps._cache.get(ck)
    if rev is None:
        rev = await _reverse(lat, lon)
        bps._cache.set(ck, rev, TTL_REVERSE if rev["names"] else TTL_EMPTY)

    if not rev["names"]:
        return {
            "status": "not_found",
            "message": "Titik ini tidak masuk batas kabupaten/kota mana pun di peta (mungkin di laut atau di tepi pantai). "
                       "Geser titik sedikit ke daratan, atau pilih kabupaten/kota dari daftar.",
            "province": rev["province"],
            "display_name": rev["display_name"],
        }

    first = rev["names"][0]
    out = {
        "status": "ok", "province": rev["province"], "regency": first["name"], "kind": first["kind"],
        "domain_id": None, "matched": False, "display_name": rev["display_name"],
    }
    if bps.key_configured():
        try:
            m = await bps.match_region(rev["province"], rev["names"])
        except bps.BpsError:
            m = None                                        # BPS sedang bermasalah: tetap kembalikan nama dari OSM
        if m:
            out.update(province=m["province"] or out["province"], regency=m["name"], kind=m["kind"], domain_id=m["domain_id"], matched=True)
    return out
