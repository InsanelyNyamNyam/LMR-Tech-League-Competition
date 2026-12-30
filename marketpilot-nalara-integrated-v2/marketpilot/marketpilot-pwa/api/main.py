"""MarketPilot backend: proxy aman ke WebAPI BPS & Overpass + penyaji PWA.

Jalankan:
    cd backend
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000
lalu buka http://localhost:8000
"""
from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import Depends, FastAPI, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

import ai
import bps
import geo

RATE_PER_MIN = int(os.getenv("RATE_PER_MIN", "30"))
FRONTEND_DIR = Path(os.getenv("FRONTEND_DIR", Path(__file__).resolve().parent.parent / "marketpilot-pwa"))
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_TIMEOUT = float(os.getenv("OVERPASS_TIMEOUT", "60.0"))
OVERPASS_UA = os.getenv(
    "OVERPASS_USER_AGENT",
    "MarketPilot/1.0 (analisis pasar UMKM)",
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    await bps.aclose()


app = FastAPI(title="MarketPilot API", version="1.0", lifespan=lifespan)

if CORS_ORIGINS:  # hanya perlu bila PWA di-host di domain berbeda dari backend
    app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])

_hits: dict[str, deque] = defaultdict(deque)


def _rate_limit(request: Request) -> None:
    """Batas per IP agar kuota API key BPS tidak habis dipakai orang lain."""
    ip = request.client.host if request.client else "?"
    now = time.monotonic()
    q = _hits[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= RATE_PER_MIN:
        raise bps.BpsError("rate_limited", "Terlalu banyak permintaan. Coba lagi sebentar lagi.", 429)
    q.append(now)
    if len(_hits) > 2000:
        for k in [k for k, v in _hits.items() if not v]:
            del _hits[k]


@app.exception_handler(bps.BpsError)
async def bps_error_handler(_: Request, exc: bps.BpsError):
    return JSONResponse({"status": "error", "code": exc.code, "message": exc.message}, status_code=exc.http_status)


app.include_router(ai.router, dependencies=[Depends(_rate_limit)])


@app.get("/api/health")
async def health():
    return {"status": "ok", "bps_key_configured": bps.key_configured()}


@app.post("/api/overpass")
async def proxy_overpass(request: Request):
    """Proxy query Overpass QL ke overpass-api.de lewat backend (timeout 60 detik)."""
    _rate_limit(request)
    ql = await request.body()
    if not ql or not ql.strip():
        return JSONResponse({"error": "Query Overpass kosong."}, status_code=400)

    try:
        async with httpx.AsyncClient(timeout=OVERPASS_TIMEOUT) as client:
            r = await client.post(
                OVERPASS_URL,
                content=ql,
                headers={
                    "Content-Type": "text/plain;charset=UTF-8",
                    "Accept": "application/json",
                    "User-Agent": OVERPASS_UA,
                },
            )
    except httpx.TimeoutException:
        return JSONResponse({"error": "server tidak merespons dalam 60 detik"}, status_code=504)
    except httpx.HTTPError as e:
        return JSONResponse({"error": f"Gagal menghubungi Overpass ({type(e).__name__})"}, status_code=502)

    return Response(
        content=r.content,
        status_code=r.status_code,
        media_type=r.headers.get("content-type", "application/json"),
    )


@app.get("/api/bps/demographics")
async def demographics(
    request: Request,
    province: str | None = Query(None, max_length=80),
    regency: str | None = Query(None, max_length=80),
    kind: str | None = Query(None, pattern="^(kota|kabupaten)$"),
    domain: str | None = Query(None, pattern=r"^\d{4}$"),
    year: int | None = Query(None, ge=1990, le=2100, description="Tahun data. Kosong = terbaru yang tidak melebihi tahun berjalan."),
):
    """Jumlah penduduk dan sebaran kelompok umur satu kabupaten/kota (sumber: BPS)."""
    _rate_limit(request)
    if not domain and not (regency and regency.strip()):
        raise bps.BpsError("bad_request", "Isi 'regency' (nama kabupaten/kota) atau 'domain' (kode BPS 4 digit).", 400)
    return await bps.get_demographics(province=province, regency=regency, kind=kind, domain=domain, year=year)


@app.get("/api/geo/region")
async def geo_region(request: Request, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)):
    """Koordinat -> provinsi + kabupaten/kota (nama resmi BPS dan kode domain bila cocok)."""
    _rate_limit(request)
    return await geo.region_for(lat, lon)


@app.get("/api/bps/regions")
async def regions(request: Request, province: str | None = Query(None, pattern=r"^\d{4}$", description="Kode domain provinsi (mis. 5100). Kosong = daftar provinsi.")):
    """Nama resmi BPS untuk pilihan manual: daftar provinsi, atau kabupaten/kota satu provinsi."""
    _rate_limit(request)
    return await bps.list_regions(province)


@app.get("/api/bps/candidates")
async def candidates(request: Request, domain: str = Query(..., pattern=r"^\d{4}$")):
    """Diagnosis: tabel BPS apa yang ditemukan untuk satu domain (mis. 5171 = Kota Denpasar)."""
    _rate_limit(request)
    return await bps.debug_candidates(domain)


@app.get("/api/bps/table")
async def table(request: Request, domain: str = Query(..., pattern=r"^\d{4}$"), year: int | None = Query(None, ge=1990, le=2100)):
    """Diagnosis: struktur mentah tabel BPS yang dipakai (sumbu, satuan, sel contoh) dan hasil pembacaannya."""
    _rate_limit(request)
    return await bps.debug_table(domain, year)


STATIC_DIR = Path(__file__).resolve().parent.parent
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
