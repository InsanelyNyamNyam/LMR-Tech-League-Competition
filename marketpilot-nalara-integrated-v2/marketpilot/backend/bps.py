"""Klien WebAPI BPS untuk data penduduk dan kelompok umur per kabupaten/kota.

Dokumentasi resmi: https://webapi.bps.go.id/documentation/ (openapi.yaml)

Alur:
  1. Cocokkan nama provinsi/kabupaten/kota -> domain_id BPS (mis. Kota Denpasar = 5171)
  2. Cari tabel dinamis "penduduk menurut kelompok umur" di domain itu
     (ID tabel berbeda tiap wilayah, jadi dicari lewat subjek -> variabel)
  3. Pakai tahun pilihan pengguna, atau bila kosong tahun terbaru yang tidak melebihi tahun
     berjalan (tabel proyeksi BPS bisa memuat tahun sampai 2035). Baca datacontent, normalkan
     jadi daftar kelompok umur

Catatan keamanan:
  * API key dipakai sebagai segmen URL. Pesan error tidak pernah memuat URL
    asli supaya key tidak bocor ke log atau ke browser.
  * Semua respons di-cache supaya kuota/rate limit BPS tidak habis.
"""
from __future__ import annotations

import asyncio
import difflib
import logging
import os
import re
import time
from datetime import date, datetime, timezone
from typing import Any

import httpx

# httpx mencatat URL lengkap (termasuk key) pada level INFO. Matikan.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
log = logging.getLogger("marketpilot.bps")

# =============================================================================
#  TARUH API KEY BPS KAMU DI SINI (atau set environment variable BPS_API_KEY)
#  Jangan commit file ini ke repository publik jika key sudah diisi.
# =============================================================================
BPS_API_KEY_IN_CODE = "ISI_API_KEY_BPS_DI_SINI"
# =============================================================================

_PLACEHOLDER = "ISI_API_KEY_BPS_DI_SINI"
BPS_API_KEY = os.getenv("BPS_API_KEY", "").strip() or BPS_API_KEY_IN_CODE

BASE_URL = "https://webapi.bps.go.id/v1/api"
ATTRIBUTION = "Layanan ini menggunakan API Badan Pusat Statistik (BPS)."

TTL_DOMAIN = 7 * 24 * 3600     # daftar wilayah jarang berubah
TTL_META = 24 * 3600           # daftar subjek/variabel/tahun
TTL_RESULT = 12 * 3600         # hasil akhir per wilayah


class BpsError(Exception):
    """Error yang aman ditampilkan ke pengguna (tidak memuat key)."""

    def __init__(self, code: str, message: str, http_status: int = 502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status


def key_configured() -> bool:
    return bool(BPS_API_KEY) and BPS_API_KEY != _PLACEHOLDER


def _scrub(text: str) -> str:
    return text.replace(BPS_API_KEY, "***") if BPS_API_KEY else text


# ----------------------------------------------------------------------------
# Cache + HTTP
# ----------------------------------------------------------------------------
class TTLCache:
    def __init__(self) -> None:
        self._d: dict[Any, tuple[float, Any]] = {}

    def get(self, key: Any) -> Any:
        item = self._d.get(key)
        if item and item[0] > time.time():
            return item[1]
        self._d.pop(key, None)
        return None

    def set(self, key: Any, value: Any, ttl: int) -> None:
        if len(self._d) > 5000:          # batas kasar supaya memori tidak membengkak
            self._d.clear()
        self._d[key] = (time.time() + ttl, value)

    def clear(self) -> None:
        self._d.clear()


_cache = TTLCache()
_sem = asyncio.Semaphore(3)              # jangan membebani server BPS
_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=10.0),
            headers={"Accept": "application/json", "User-Agent": "MarketPilot/1.0 (analisis pasar UMKM)"},
            follow_redirects=True,
        )
    return _client


def set_client(client: httpx.AsyncClient | None) -> None:
    """Dipakai untuk tes (MockTransport)."""
    global _client
    _client = client


async def aclose() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


async def _fetch_json(path: str, params: dict[str, Any]) -> Any:
    if not key_configured():
        raise BpsError(
            "api_key_missing",
            "API key BPS belum diisi. Isi BPS_API_KEY_IN_CODE di backend/bps.py atau set env var BPS_API_KEY.",
            503,
        )
    url = f"{BASE_URL}/{path}/key/{BPS_API_KEY}"
    client = _get_client()
    last = "tidak diketahui"
    for attempt in range(3):
        try:
            r = await client.get(url, params=params)
        except httpx.HTTPError as e:                 # JANGAN pakai str(e): memuat URL berisi key
            last = type(e).__name__
            await asyncio.sleep(0.6 * (attempt + 1))
            continue
        if r.status_code in (401, 403):
            raise BpsError("api_key_invalid", "API key BPS ditolak. Periksa key dan status aplikasi di webapi.bps.go.id.", 502)
        if r.status_code == 429:
            raise BpsError("rate_limited", "Batas permintaan BPS tercapai. Coba lagi beberapa menit lagi.", 429)
        if r.status_code >= 500:
            last = f"HTTP {r.status_code}"
            await asyncio.sleep(0.6 * (attempt + 1))
            continue
        if r.status_code >= 400:
            raise BpsError("upstream_error", f"Server BPS menjawab HTTP {r.status_code}.", 502)
        try:
            return r.json()
        except ValueError:
            raise BpsError("upstream_error", "Respons BPS bukan JSON yang valid.", 502) from None
    raise BpsError("upstream_error", f"Server BPS tidak merespons ({last}).", 502)


def _validate(resp: Any) -> dict:
    if not isinstance(resp, dict):
        raise BpsError("upstream_error", "Format respons BPS tidak dikenali.", 502)
    status = resp.get("status")
    if status is not None and str(status).strip().upper() != "OK":
        msg = _scrub(str(resp.get("message") or resp.get("error") or status))
        if re.search(r"\bkey\b|token|api", msg, re.I):
            raise BpsError("api_key_invalid", "API key BPS tidak valid atau belum aktif.", 502)
        raise BpsError("upstream_error", f"BPS: {msg[:200]}", 502)
    return resp


async def _get(path: str, params: dict[str, Any] | None = None, ttl: int = TTL_META) -> dict:
    params = {k: v for k, v in (params or {}).items() if v is not None}
    ck = (path, tuple(sorted(params.items())))
    hit = _cache.get(ck)
    if hit is not None:
        return hit
    async with _sem:
        data = _validate(await _fetch_json(path, params))
    _cache.set(ck, data, ttl)
    return data


def _split(resp: dict) -> tuple[dict, list]:
    """Format list BPS: data = [ {page,pages,...}, [baris...] ]."""
    data = resp.get("data")
    if isinstance(data, list) and len(data) >= 2 and isinstance(data[0], dict) and isinstance(data[1], list):
        return data[0], data[1]
    return {}, []


async def _list_all(path: str, params: dict[str, Any] | None = None, max_pages: int = 20, ttl: int = TTL_META) -> list[dict]:
    """Ambil semua halaman. Halaman 1 dulu (untuk tahu jumlah halaman), sisanya paralel (dibatasi _sem)."""
    first = await _get(path, {**(params or {}), "page": 1}, ttl)
    meta, items = _split(first)
    rows: list[dict] = [i for i in items if isinstance(i, dict)]
    try:
        pages = int(meta.get("pages") or 1)
    except (TypeError, ValueError):
        pages = 1
    pages = min(pages, max_pages)
    if pages > 1 and items:
        rest = await asyncio.gather(*(_get(path, {**(params or {}), "page": p}, ttl) for p in range(2, pages + 1)))
        for resp in rest:
            rows.extend(i for i in _split(resp)[1] if isinstance(i, dict))
    return rows


# ----------------------------------------------------------------------------
# Pencocokan nama wilayah -> domain BPS
# ----------------------------------------------------------------------------
_NOISE = {"kota", "kabupaten", "kab", "provinsi", "prov", "administrasi", "adm", "regency", "city", "province"}
_PROV_NOISE = _NOISE | {"daerah", "khusus", "istimewa", "ibukota", "ibu", "dki", "di", "special", "region", "capital", "of", "the"}


def _tokens(s: str, noise: set[str]) -> list[str]:
    out = []
    for t in re.findall(r"[a-z0-9]+", s.lower()):
        t = "kepulauan" if t == "kep" else t
        if t not in noise:
            out.append(t)
    return out


def infer_kind(text: str | None) -> str | None:
    """'kota' / 'kabupaten' dari teks nama, atau None bila tidak ada petunjuk."""
    if not text:
        return None
    toks = set(re.findall(r"[a-z]+", text.lower()))
    if toks & {"kabupaten", "kab", "regency"}:
        return "kabupaten"
    if toks & {"kota", "city"}:
        return "kota"
    return None


def kind_of_domain(domain_id: str) -> str:
    """Kode BPS/Kemendagri: 2 digit terakhir 01-70 = kabupaten, >=71 = kota."""
    try:
        return "kota" if int(str(domain_id)[2:4]) >= 71 else "kabupaten"
    except ValueError:
        return "kabupaten"


# Nama lama/alternatif -> bentuk yang dipakai bersama (kedua sisi dipetakan, jadi ejaan mana pun cocok).
_ALIASES = {
    "toba samosir": "toba",              # Kab. Toba Samosir berganti nama jadi Toba (2020)
    "mamuju utara": "pasangkayu",        # Kab. Mamuju Utara -> Pasangkayu (2017)
}


def _key(name: str, noise: set[str]) -> str:
    k = " ".join(_tokens(name, noise))
    return _ALIASES.get(k, k)


def _ratio(a: str, b: str) -> float:
    """Kemiripan, dibandingkan dengan dan tanpa spasi ("tanjung pinang" ~ "tanjungpinang")."""
    return max(
        difflib.SequenceMatcher(None, a, b).ratio(),
        difflib.SequenceMatcher(None, a.replace(" ", ""), b.replace(" ", "")).ratio(),
    )


def _match(query: str, rows: list[dict], noise: set[str], min_ratio: float = 0.88, loose: bool = False, exact_only: bool = False) -> list[dict]:
    """Cocokkan nama ke baris domain.

    Urutan: sama persis (urutan kata/spasi diabaikan) -> mirip (>= min_ratio) -> bila ``loose``,
    nama yang kata-katanya terkandung satu sama lain, hanya jika hasilnya tunggal.
    ``loose`` + ambang lebih rendah aman dipakai bila daftar sudah dipersempit ke satu provinsi.
    """
    q = _key(query, noise)
    if not q:
        return []
    qset, qc = set(q.split()), q.replace(" ", "")
    exact, fuzzy, contain = [], [], []
    for r in rows:
        k = _key(str(r.get("domain_name", "")), noise)
        if not k:
            continue
        kset = set(k.split())
        if kset == qset or k.replace(" ", "") == qc:
            exact.append(r)
            continue
        ratio = _ratio(q, k)
        if ratio >= min_ratio:
            fuzzy.append((ratio, r))
        elif loose and (qset < kset or kset < qset):
            contain.append(r)
    if exact or exact_only:
        return exact
    if fuzzy:
        return [r for _, r in sorted(fuzzy, key=lambda x: -x[0])]
    return contain if len(contain) == 1 else []


def suggest(query: str, rows: list[dict], noise: set[str] = _NOISE, limit: int = 6, floor: float = 0.6) -> list[dict]:
    """Wilayah yang paling mirip dengan ``query`` (untuk 'maksud kamu ...?')."""
    q = _key(query, noise)
    if not q:
        return []
    scored = [(_ratio(q, _key(str(r.get("domain_name", "")), noise)), r) for r in rows]
    return [r for s, r in sorted(scored, key=lambda x: -x[0]) if s >= floor][:limit]


async def _provinces() -> list[dict]:
    rows = await _list_all("domain/type/prov", None, max_pages=10, ttl=TTL_DOMAIN)
    return [r for r in rows if r.get("domain_id")]


async def _all_regencies() -> list[dict]:
    # ~514 kabupaten/kota dengan 10 baris per halaman = ~52 halaman. Batas lama (30 halaman) memotong
    # daftar di sekitar NTT, sehingga Kalimantan, Sulawesi, Maluku, dan Papua tidak pernah ditemukan.
    rows = await _list_all("domain/type/kab", None, max_pages=80, ttl=TTL_DOMAIN)
    return [r for r in rows if r.get("domain_id")]


async def _regencies(prov_id: str | None) -> list[dict]:
    """Kabupaten/kota satu provinsi (atau semuanya bila prov_id kosong).

    Hasil kabbyprov divalidasi lewat 2 digit awal kode domain; bila kosong atau tidak terfilter
    (mis. parameter prov diabaikan server), jatuh ke daftar lengkap lalu difilter sendiri.
    """
    if not prov_id:
        return await _all_regencies()
    pre = str(prov_id)[:2]
    rows = await _list_all("domain/type/kabbyprov", {"prov": prov_id}, max_pages=10, ttl=TTL_DOMAIN)
    scoped = [r for r in rows if r.get("domain_id") and str(r["domain_id"]).startswith(pre)]
    if scoped:
        return scoped
    return [r for r in await _all_regencies() if str(r["domain_id"]).startswith(pre)]


def _region_dict(row: dict, province: dict | None) -> dict:
    did = str(row["domain_id"])
    return {
        "domain_id": did,
        "name": str(row.get("domain_name", did)),
        "kind": kind_of_domain(did),
        "province": (province or {}).get("domain_name"),
        "province_domain_id": (province or {}).get("domain_id"),
    }


def _narrow_kind(found: list[dict], kind: str | None) -> list[dict]:
    if kind:
        narrowed = [r for r in found if kind_of_domain(r["domain_id"]) == kind]
        return narrowed or found
    return found


async def _find(name: str, kind: str | None, scope_id: str | None) -> tuple[list[dict], list[dict]]:
    """Cari ``name`` -> (kandidat yang sudah dipersempit jenisnya, daftar yang dipakai).

    Urutan sengaja "persis dulu, mirip belakangan": cocok persis di provinsi -> cocok persis di seluruh
    Indonesia -> mirip di provinsi (ambang lebih longgar) -> mirip di seluruh Indonesia. Kalau mirip
    didahulukan, "Kota Bandung" yang provinsinya keliru terdeteksi sebagai Bali akan nyasar ke "Badung".
    """
    if not scope_id:
        regs = await _regencies(None)
        return _narrow_kind(_match(name, regs, _NOISE), kind), regs
    scoped = await _regencies(scope_id)
    found = _narrow_kind(_match(name, scoped, _NOISE, exact_only=True), kind)
    if found:
        return found, scoped
    regs = await _regencies(None)
    found = _narrow_kind(_match(name, regs, _NOISE, exact_only=True), kind)
    if found:
        return found, regs
    found = _narrow_kind(_match(name, scoped, _NOISE, 0.8, loose=True), kind)
    if found:
        return found, scoped
    return _narrow_kind(_match(name, regs, _NOISE), kind), regs


async def list_regions(province_id: str | None = None) -> dict:
    """Daftar nama resmi BPS untuk dropdown/datalist manual (pilihan dari daftar ini pasti cocok)."""
    if not province_id:
        rows = await _provinces()
        return {"provinces": sorted(({"domain_id": str(r["domain_id"]), "name": str(r.get("domain_name", ""))} for r in rows), key=lambda x: x["name"])}
    rows = await _regencies(province_id)
    return {"province_id": province_id, "regencies": sorted(
        ({"domain_id": str(r["domain_id"]), "name": str(r.get("domain_name", "")), "kind": kind_of_domain(r["domain_id"])} for r in rows),
        key=lambda x: x["name"])}


async def match_region(province: str | None, names: list[dict]) -> dict | None:
    """Cocokkan kandidat nama dari reverse geocoding ke domain BPS. ``names`` = [{name, kind}].

    Dicoba satu per satu (paling pasti dulu), mula-mula di dalam provinsi terdeteksi, lalu seluruh
    Indonesia (provinsi dari OSM bisa beda ejaan atau provinsi baru). Mengembalikan None bila tidak
    ada yang cocok tunggal.
    """
    provinces = await _provinces()
    by_id = {str(p["domain_id"]): p for p in provinces}
    prov_row = None
    if province:
        m = _match(province, provinces, _PROV_NOISE, 0.8, loose=True)
        prov_row = m[0] if m else None
    scope = str(prov_row["domain_id"]) if prov_row else None
    for c in names:
        found, _ = await _find(c["name"], c.get("kind") or infer_kind(c["name"]), scope)
        if len(found) == 1:
            return _region_dict(found[0], by_id.get(str(found[0]["domain_id"])[:2] + "00"))
    return None


async def resolve_region(province: str | None, regency: str | None, kind: str | None, domain: str | None) -> dict:
    """Kembalikan {'region': {...}} bila pasti, atau {'candidates': [...]} bila ambigu/mirip."""
    provinces = await _provinces()
    by_id = {str(p["domain_id"]): p for p in provinces}

    if domain:
        pid = domain[:2] + "00"
        row = next((r for r in await _regencies(pid) if str(r["domain_id"]) == domain), None)
        if not row:
            raise BpsError("region_not_found", f"Domain BPS {domain} tidak ditemukan.", 404)
        return {"region": _region_dict(row, by_id.get(pid))}

    if not regency:
        raise BpsError("bad_request", "Isi nama kabupaten/kota.", 400)

    prov_row = None
    if province:
        m = _match(province, provinces, _PROV_NOISE, 0.8, loose=True)
        prov_row = m[0] if m else None

    kind = kind or infer_kind(regency)
    found, regs = await _find(regency, kind, str(prov_row["domain_id"]) if prov_row else None)
    if not found:
        close = suggest(regency, regs)
        if close:                                   # tidak ada yang persis, tapi ada yang mirip: biarkan pengguna memilih
            return {"candidates": [_region_dict(r, by_id.get(str(r["domain_id"])[:2] + "00")) for r in close], "suggested": True}
        where = f" di {prov_row['domain_name']}" if prov_row else ""
        raise BpsError("region_not_found", f"Wilayah “{regency}”{where} tidak cocok dengan daftar domain BPS. Pilih dari daftar yang muncul saat mengetik, atau periksa ejaan.", 404)

    cands = [_region_dict(r, by_id.get(str(r["domain_id"])[:2] + "00")) for r in found]
    if len(cands) > 1:
        return {"candidates": cands}
    return {"region": cands[0]}


# ----------------------------------------------------------------------------
# Penemuan tabel "penduduk menurut kelompok umur"
# ----------------------------------------------------------------------------
_AGE_TITLE = re.compile(r"kelompok\s+umur|golongan\s+umur|kelompok\s+usia|age\s+group", re.I)
_BAD_TITLE = re.compile(r"persentase|rasio|kepadatan|laju|rata-rata|angka|median|indeks|proporsi|distribusi|percent|ratio", re.I)
_NATIONAL_TITLE = re.compile(r"menurut\s+provinsi|provinsi\s+dan|by\s+province", re.I)


def score_title(title: str) -> int:
    t = title or ""
    s = 0
    if _AGE_TITLE.search(t):
        s += 5
    if re.search(r"penduduk|population", t, re.I):
        s += 3
    if re.search(r"jenis\s+kelamin|sex", t, re.I):
        s += 1
    if _BAD_TITLE.search(t):
        s -= 6
    if _NATIONAL_TITLE.search(t):
        s -= 8
    return s


async def find_candidates(domain: str) -> list[dict]:
    subs = await _list_all(f"list/model/subject/domain/{domain}", {"lang": "ind"}, max_pages=12)
    sub_ids = [s["sub_id"] for s in subs if s.get("sub_id") is not None and re.search(r"penduduk|kependudukan|demograf", str(s.get("title", "")), re.I)]

    found: dict[Any, dict] = {}

    async def collect(params: dict[str, Any], pages: int) -> None:
        for r in await _list_all(f"list/model/var/domain/{domain}", {"lang": "ind", **params}, max_pages=pages):
            title = str(r.get("title", ""))
            if r.get("var_id") is not None and _AGE_TITLE.search(title):
                found[r["var_id"]] = r

    for use_area in (1, None):            # area=1 = hanya variabel milik domain ini; cadangan tanpa filter
        for sid in sub_ids[:3]:
            await collect({"subject": sid, "area": use_area}, 15)
        if found:
            break
    if not found:                         # subjek tidak ditemukan: sisir variabel (dibatasi)
        await collect({"area": 1}, 25)

    ranked = sorted(found.values(), key=lambda r: -score_title(str(r.get("title", ""))))
    return [r for r in ranked if score_title(str(r.get("title", ""))) > 0][:4]


def _year_of(label: Any) -> int:
    m = re.search(r"(19|20)\d{2}", str(label))
    return int(m.group(0)) if m else -1


def _current_year() -> int:
    """Tahun berjalan. Dipisah jadi fungsi supaya mudah dipatok di tes."""
    return date.today().year


async def _all_periods(domain: str, var_id: Any) -> list[dict]:
    rows = await _list_all(f"list/model/th/domain/{domain}", {"var": var_id, "lang": "ind"}, max_pages=5)
    return [r for r in rows if r.get("th_id") is not None]


def _select_periods(rows: list[dict], year: int | None = None, limit: int = 2) -> list[dict]:
    """Pilih periode yang akan dicoba dibaca.

    * year diberikan -> hanya periode tahun itu (boleh tahun depan, bila pengguna memilihnya sendiri).
    * year kosong    -> terbaru yang TIDAK melewati tahun berjalan.
      Tabel proyeksi penduduk BPS memuat deretan tahun ke depan (mis. sampai 2035);
      mengambil tahun terbesar akan menghasilkan angka 2035, bukan kondisi saat ini.
    """
    if year is not None:
        return [r for r in rows if _year_of(r.get("th")) == year][:1]
    now = _current_year()
    upto_now = [r for r in rows if 0 < _year_of(r.get("th")) <= now]
    if upto_now:
        return sorted(upto_now, key=lambda r: -_year_of(r.get("th")))[:limit]
    # Semua periode ada di masa depan (jarang): ambil yang paling dekat dengan sekarang.
    dated = [r for r in rows if _year_of(r.get("th")) > 0]
    return sorted(dated or rows, key=lambda r: _year_of(r.get("th")))[:limit]


async def _latest_periods(domain: str, var_id: Any, limit: int = 2) -> list[dict]:
    return _select_periods(await _all_periods(domain, var_id), None, limit)


def _year_options(rows: list[dict]) -> list[dict]:
    """Daftar tahun untuk dropdown: tahun <= sekarang (terbaru dulu), lalu tahun ke depan (naik)."""
    now = _current_year()
    years = sorted({y for y in (_year_of(r.get("th")) for r in rows) if y > 0})
    past = [y for y in reversed(years) if y <= now]
    future = [y for y in years if y > now]
    return [{"year": y, "future": False} for y in past] + [{"year": y, "future": True} for y in future]


_PROJECTION = re.compile(r"proyeksi|projection", re.I)


def is_projection(title: str) -> bool:
    """True bila judul tabel menandakan angka proyeksi, bukan hasil sensus/survei."""
    return bool(_PROJECTION.search(title or ""))


# ----------------------------------------------------------------------------
# Parsing tabel
# ----------------------------------------------------------------------------
_TIME_AXIS = re.compile(r"semester|triwulan|kuartal|quarter|bulan|skenario|scenario|(?<!\d)(19|20)\d{2}(?!\d)", re.I)


class LayoutError(Exception):
    """Tabel ditemukan tetapi susunannya tidak bisa dibaca sebagai kelompok umur."""


_RANGE = re.compile(
    r"^\s*\(?\s*(?:(?:kelompok\s+|golongan\s+)?(?:umur|usia)\s*:?\s*|age\s*:?\s*)?"
    r"(\d{1,3})\s*(?:-|–|—|s\.?d\.?|sampai|to)\s*(\d{1,3})\b",
    re.I,
)
_OPEN = re.compile(r"(\d{1,3})\s*(?:tahun|thn|th)?\s*(?:ke\s*atas|keatas|lebih|and\s*over|plus|\+)", re.I)
_UNDER = re.compile(r"^\s*(?:<|di\s*bawah|under)\s*(\d{1,3})", re.I)
_TOTAL = re.compile(r"^\s*(jumlah|total|semua|seluruh|all)\b", re.I)
_MALE = re.compile(r"laki|pria|\bmale\b", re.I)
_FEMALE = re.compile(r"perempuan|wanita|female", re.I)


def parse_age_label(label: str) -> tuple[int, int | None] | None:
    """'15-19' -> (15, 19); '75+' / '75 Tahun ke Atas' -> (75, None); '<1' -> (0, 0)."""
    s = str(label or "").strip()
    m = _RANGE.search(s)
    if m:
        lo, hi = int(m.group(1)), int(m.group(2))
        return (lo, hi) if hi >= lo else None
    m = _OPEN.search(s)
    if m:
        return int(m.group(1)), None
    m = _UNDER.search(s)
    if m:
        return 0, max(int(m.group(1)) - 1, 0)
    return None


def _num(v: Any) -> float | None:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(" ", "")
    if s in {"", "-", "–", "…", "...", "null", "NA", "n.a."}:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _unit_factor(unit: str) -> float:
    u = (unit or "").lower()
    if re.search(r"persen|percent|%", u):
        raise LayoutError("tabel berisi persentase, bukan jumlah jiwa")
    if "juta" in u or "million" in u:
        return 1_000_000.0
    if "ribu" in u or "thousand" in u or "000" in u:
        return 1_000.0
    return 1.0


def parse_population_table(resp: dict, region_name: str = "") -> dict:
    """Ubah respons 'getData' BPS menjadi daftar kelompok umur.

    Sumbu tabel bisa berbeda: (umur x jenis kelamin), (kecamatan x umur), dst.
    Fungsi ini mendeteksi sumbu umur dari label, lalu menjumlahkan sumbu lainnya.
    """
    var = (resp.get("var") or [{}])[0]
    var_id = var.get("val")
    content = resp.get("datacontent")
    if var_id is None or not isinstance(content, dict) or not content:
        raise LayoutError("datacontent kosong")

    vervars = resp.get("vervar") or [{"val": 0, "label": ""}]
    turvars = resp.get("turvar") or [{"val": 0, "label": ""}]
    tahun = (resp.get("tahun") or [None])[0]
    if tahun is None:
        raise LayoutError("periode tidak ada")
    turth_list = resp.get("turtahun") or [{"val": 0, "label": "Tahun"}]
    turth = next((t for t in turth_list if str(t.get("label", "")).lower() in {"tahun", "tahunan"}), turth_list[0])
    factor = _unit_factor(str(var.get("unit", "")))

    def cell(v: dict, t: dict) -> float | None:
        # kode kunci = id vervar + id var + id turvar + id tahun + id turtahun
        key = f"{v['val']}{var_id}{t['val']}{tahun['val']}{turth['val']}"
        n = _num(content.get(key))
        return None if n is None else n * factor

    def age_hits(items: list[dict]) -> int:
        return sum(1 for i in items if parse_age_label(str(i.get("label", ""))) is not None)

    ver_age, tur_age = age_hits(vervars), age_hits(turvars)
    if max(ver_age, tur_age) < 3:
        raise LayoutError("tidak ada sumbu kelompok umur pada tabel ini")
    age_on_vervar = ver_age >= tur_age
    age_items = vervars if age_on_vervar else turvars
    other_items = turvars if age_on_vervar else vervars
    warnings: list[str] = []

    # Beberapa tabel BPS menaruh nama wilayah pada sumbu yang sama dengan
    # kelompok umur (mis. vervar = [0-4, ..., 75+, "Kalimantan Tengah"]),
    # sementara sumbu lainnya hanya berisi placeholder "Tidak ada".
    # Pastikan label wilayah eksplisit pada sumbu umur cocok dengan wilayah
    # yang diminta; kalau tidak, kemungkinan ini tabel wilayah induk.
    if region_name:
        extra_axis_labels = [
            str(o.get("label", "")).strip()
            for o in age_items
            if parse_age_label(str(o.get("label", ""))) is None
            and not _TOTAL.search(str(o.get("label", "")))
            and str(o.get("label", "")).strip()
        ]
        if extra_axis_labels:
            wanted_region = " ".join(_tokens(region_name, _NOISE))
            matching_labels = [
                label for label in extra_axis_labels
                if " ".join(_tokens(label, _NOISE)) == wanted_region
            ]
            if not matching_labels:
                raise LayoutError(
                    "label wilayah pada sumbu kelompok umur ("
                    + ", ".join(extra_axis_labels[:3])
                    + f") tidak cocok dengan wilayah yang diminta ({region_name})"
                )

    # Sumbu lain berisi deret tahun (mis. tabel proyeksi 2020..2030): JANGAN dijumlahkan, itu melipatgandakan
    # penduduk sebanyak jumlah tahun. Pakai satu tahun saja (tahun periode tabel, atau yang terbaru).
    year_like = [o for o in other_items if re.search(r"(?<!\d)(19|20)\d{2}(?!\d)", str(o.get("label", "")))]
    if len({_year_of(o.get("label")) for o in year_like}) >= 2 and len(year_like) >= 0.6 * len(other_items):
        want = _year_of(tahun.get("label"))
        pick = next((o for o in year_like if _year_of(o.get("label")) == want), None) or max(year_like, key=lambda o: _year_of(o.get("label")))
        warnings.append(f"Tabel memuat {len(year_like)} tahun pada satu sumbu; hanya tahun {str(pick.get('label')).strip()} yang dipakai.")
        other_items = [pick]

    def get(age_item: dict, other_item: dict) -> float | None:
        return cell(age_item, other_item) if age_on_vervar else cell(other_item, age_item)

    # --- sumbu lain: jenis kelamin atau wilayah ---
    labels = [str(o.get("label", "")) for o in other_items]
    male = next((o for o in other_items if _MALE.search(str(o.get("label", "")))), None)
    female = next((o for o in other_items if _FEMALE.search(str(o.get("label", "")))), None)
    rn = " ".join(_tokens(region_name, _NOISE)) if region_name else ""

    # Satu label pada sumbu non-umur sering berarti tabel ini sebenarnya milik
    # wilayah induk (mis. domain kota 6271 tetapi labelnya "Kalimantan Tengah").
    # Jangan menganggap satu-satunya baris itu otomatis sebagai total wilayah yang
    # diminta. Placeholder dan label gabungan jenis kelamin tetap diperbolehkan.
    if region_name and len(other_items) == 1:
        only_label = str(other_items[0].get("label", "")).strip()
        only_key = " ".join(_tokens(only_label, _NOISE))
        placeholder = not only_key or only_key in {"tidak ada", "none", "n a"}
        combined_sex = bool(re.search(r"\blk\s*\+\s*pr\b|laki.?laki\s*\+\s*perempuan", only_label, re.I))
        time_axis = bool(_TIME_AXIS.search(only_label))
        if not placeholder and not combined_sex and not time_axis and only_key != rn:
            raise LayoutError(
                f"label wilayah tabel ({only_label}) tidak cocok dengan wilayah yang diminta ({region_name})"
            )

    total_o = next((o for o in other_items if _TOTAL.search(str(o.get("label", "")))), None)
    if total_o is None and rn:
        total_o = next((o for o in other_items if " ".join(_tokens(str(o.get("label", "")), _NOISE)) == rn), None)

    def total_for(age_item: dict) -> float | None:
        if total_o is not None:
            return get(age_item, total_o)
        if male is not None and female is not None:
            m, f = get(age_item, male), get(age_item, female)
            return None if m is None and f is None else (m or 0) + (f or 0)
        if len(other_items) == 1:
            return get(age_item, other_items[0])
        if any(_TIME_AXIS.search(str(o.get("label", ""))) for o in other_items):
            # jangan menjumlahkan waktu/skenario: hasilnya berlipat ganda diam-diam. Biarkan tabel lain dicoba.
            raise LayoutError("sumbu lain berisi waktu/skenario, bukan wilayah (" + ", ".join(labels[:4]) + ", …)")
        if len(other_items) <= 80:                       # mis. kecamatan tanpa baris total
            vals = [get(age_item, o) for o in other_items]
            vals = [v for v in vals if v is not None]
            return sum(vals) if vals else None
        raise LayoutError("sumbu lain terlalu banyak dan tanpa baris total")

    if total_o is None and not (male and female) and len(other_items) > 1:
        warnings.append("Tabel tidak punya baris total; angka dijumlahkan dari " + f"{len(other_items)} baris ({labels[0]}, …).")

    groups, reported_total = [], None
    seen: set[tuple[int, int | None]] = set()
    for a in age_items:
        label = str(a.get("label", "")).strip()
        parsed = parse_age_label(label)
        if parsed is None:
            if _TOTAL.search(label):
                reported_total = total_for(a)
            continue
        if parsed in seen:
            continue
        seen.add(parsed)
        groups.append({"label": label, "lo": parsed[0], "hi": parsed[1], "value": total_for(a)})

    ok = [g for g in groups if g["value"] is not None]
    if len(ok) < 3 or len(ok) < 0.6 * len(groups):
        raise LayoutError("angka per kelompok umur tidak lengkap")
    if len(ok) < len(groups):
        warnings.append(f"{len(groups) - len(ok)} kelompok umur tidak punya angka dan dilewati.")
    groups = sorted(ok, key=lambda g: g["lo"])

    # Kelompok yang memuat kelompok lain (mis. "0-14" bersama "0-4","5-9","10-14", atau "65+" bersama "65-69"...)
    # dihitung ganda bila dijumlahkan: buang yang lebih kasar, simpan yang paling rinci.
    def _end(g: dict) -> int:
        return g["hi"] if g["hi"] is not None else 10**6

    nested = [g for g in groups if any(o is not g and o["lo"] >= g["lo"] and _end(o) <= _end(g) for o in groups)]
    if nested and len(nested) < len(groups):
        groups = [g for g in groups if all(g is not n for n in nested)]
        warnings.append("Kelompok umur yang tumpang tindih dibuang agar tidak terhitung ganda: " + ", ".join(n["label"] for n in nested) + ".")
    for g in groups:
        g["value"] = round(g["value"])

    summed = sum(g["value"] for g in groups)
    total = round(reported_total) if reported_total else summed
    if reported_total and abs(reported_total - summed) > 0.02 * max(reported_total, 1):
        warnings.append("Jumlah kelompok umur berbeda >2% dari angka total yang dilaporkan tabel.")

    sex = None
    if male is not None and female is not None:
        ms = [get(a, male) for a in age_items if parse_age_label(str(a.get("label", ""))) is not None]
        fs = [get(a, female) for a in age_items if parse_age_label(str(a.get("label", ""))) is not None]
        m_sum, f_sum = sum(x for x in ms if x is not None), sum(x for x in fs if x is not None)
        if m_sum and f_sum:
            sex = {"male": round(m_sum), "female": round(f_sum), "ratio": round(m_sum / f_sum * 100, 1)}

    return {
        "groups": groups,
        "total": total,
        "sex": sex,
        "unit": str(var.get("unit", "")) or "Jiwa",
        "year": str(tahun.get("label", "")),
        "warnings": warnings,
    }


# ----------------------------------------------------------------------------
# Orkestrasi
# ----------------------------------------------------------------------------
async def _population_for_domain(domain: str, region_name: str, year: int | None = None) -> dict:
    cands = await find_candidates(domain)
    if not cands:
        raise BpsError("no_dataset", "Tabel penduduk menurut kelompok umur tidak ditemukan untuk wilayah ini di WebAPI BPS.", 404)

    reasons: list[str] = []
    years_seen: set[int] = set()
    for var in cands:
        rows = await _all_periods(domain, var["var_id"])
        options = _year_options(rows)
        years_seen.update(o["year"] for o in options)
        for period in _select_periods(rows, year, 2):
            resp = await _get(
                f"list/model/data/domain/{domain}/var/{var['var_id']}/th/{period['th_id']}",
                {"lang": "ind"},
                ttl=TTL_META,
            )
            if str(resp.get("data-availability", "available")).lower() not in {"available"}:
                reasons.append(f"{var.get('title')} ({period.get('th')}): data tidak tersedia")
                continue
            try:
                parsed = parse_population_table(resp, region_name)
            except LayoutError as e:
                reasons.append(f"{var.get('title')} ({period.get('th')}): {e}")
                continue
            chosen = _year_of(period.get("th"))
            parsed["dataset"] = {
                "var_id": var["var_id"],
                "title": str(var.get("title", "")),
                "subject": str(var.get("sub_name", "")),
                "year": parsed["year"],
                "is_projection": is_projection(str(var.get("title", ""))),
                "is_future": chosen > _current_year(),
            }
            parsed["selected_year"] = chosen
            parsed["available_years"] = options
            return parsed
    if year is not None and year not in years_seen:
        avail = f" Tahun yang tersedia: {min(years_seen)}–{max(years_seen)}." if years_seen else ""
        raise BpsError("year_unavailable", f"Data tahun {year} tidak tersedia untuk wilayah ini.{avail}", 404)
    log.warning("Tabel kandidat gagal dibaca untuk domain %s: %s", domain, "; ".join(reasons)[:500])
    raise BpsError("unsupported_layout", "Tabel penduduk ditemukan tetapi susunannya belum bisa dibaca otomatis (" + (reasons[0] if reasons else "tanpa detail") + ").", 422)


async def get_demographics(*, province: str | None = None, regency: str | None = None, kind: str | None = None, domain: str | None = None, year: int | None = None) -> dict:
    resolved = await resolve_region(province, regency, kind, domain)
    if "candidates" in resolved:
        out = {"status": "ambiguous", "candidates": resolved["candidates"], "attribution": ATTRIBUTION}
        if resolved.get("suggested"):
            out["message"] = f"Wilayah “{regency}” tidak persis ada di daftar BPS. Maksud kamu salah satu ini?"
        return out

    region = resolved["region"]
    ck = ("result", region["domain_id"], year)      # tahun ikut kunci cache: tahun berbeda = hasil berbeda
    hit = _cache.get(ck)
    if hit is None:
        parsed = await _population_for_domain(region["domain_id"], region["name"], year)
        hit = {
            "status": "ok",
            "region": region,
            "dataset": parsed.pop("dataset"),
            **parsed,
            "attribution": ATTRIBUTION,
            "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        _cache.set(ck, hit, TTL_RESULT)
    return hit


async def debug_candidates(domain: str) -> dict:
    """Untuk diagnosis: tabel mana yang dipilih dan kenapa."""
    cands = await find_candidates(domain)
    return {
        "domain": domain,
        "candidates": [{"var_id": c.get("var_id"), "title": c.get("title"), "score": score_title(str(c.get("title", "")))} for c in cands],
    }


async def debug_table(domain: str, year: int | None = None) -> dict:
    """Diagnosis: struktur mentah tabel yang dipilih (sumbu, satuan, beberapa sel) + hasil pembacaannya."""
    cands = await find_candidates(domain)
    resolved = await resolve_region(None, None, None, domain)
    region_name = resolved.get("region", {}).get("name", "")
    out: dict[str, Any] = {
        "domain": domain,
        "region": region_name,
        "candidates": [{"var_id": c.get("var_id"), "title": c.get("title")} for c in cands],
        "tables": [],
    }
    for var in cands[:2]:
        rows = await _all_periods(domain, var["var_id"])
        for period in _select_periods(rows, year, 1):
            resp = await _get(f"list/model/data/domain/{domain}/var/{var['var_id']}/th/{period['th_id']}", {"lang": "ind"}, ttl=TTL_META)
            lab = lambda items, n=40: [str(i.get("label", "")) for i in (items or [])][:n]       # noqa: E731
            content = resp.get("datacontent") if isinstance(resp.get("datacontent"), dict) else {}
            t: dict[str, Any] = {
                "var_id": var["var_id"], "title": var.get("title"), "period": period.get("th"),
                "unit": (resp.get("var") or [{}])[0].get("unit"),
                "tahun": lab(resp.get("tahun")), "turtahun": lab(resp.get("turtahun")),
                "vervar_count": len(resp.get("vervar") or []), "vervar": lab(resp.get("vervar")),
                "turvar_count": len(resp.get("turvar") or []), "turvar": lab(resp.get("turvar")),
                "cells": len(content), "sample_cells": dict(list(content.items())[:6]),
            }
            try:
                parsed = parse_population_table(resp, region_name)
                t["parsed"] = {"total": parsed["total"], "first_groups": parsed["groups"][:3], "warnings": parsed["warnings"]}
            except LayoutError as e:
                t["parsed"] = {"layout_error": str(e)}
            out["tables"].append(t)
    return out
