import asyncio
import sys
from pathlib import Path

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import bps  # noqa: E402

KEY = "RAHASIA123"


@pytest.fixture(autouse=True)
def _setup(monkeypatch):
    monkeypatch.setattr(bps, "BPS_API_KEY", KEY)
    monkeypatch.setattr(bps, "_current_year", lambda: 2026)
    bps._cache.clear()
    bps._sem = asyncio.Semaphore(3)        # tiap tes pakai event loop baru (asyncio.run)
    bps.set_client(None)
    yield
    bps.set_client(None)


# ---------- helper membuat respons BPS palsu (bentuk mengikuti openapi.yaml) ----------
def listing(rows, page=1, pages=1):
    return {"status": "OK", "data-availability": "available", "data": [{"page": page, "pages": pages, "per_page": 10, "count": len(rows), "total": len(rows)}, rows]}


AGES = ["0-4", "5-9", "10-14", "15-19", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65-69", "70-74", "75+"]


def table_age_by_sex(var_id=77, th_id=123, unit="Jiwa", with_total_row=True):
    """vervar = kelompok umur, turvar = jenis kelamin (+Jumlah)."""
    vervar = [{"val": 100 + i, "label": a} for i, a in enumerate(AGES)]
    if with_total_row:
        vervar.append({"val": 999, "label": "Jumlah"})
    turvar = [{"val": 1, "label": "Laki-laki"}, {"val": 2, "label": "Perempuan"}, {"val": 3, "label": "Jumlah"}]
    content = {}
    for i, v in enumerate(vervar):
        m, f = 1000 + i * 10, 900 + i * 10
        for t, val in ((1, m), (2, f), (3, m + f)):
            if v["val"] == 999:
                val = sum(1000 + j * 10 + 900 + j * 10 for j in range(len(AGES))) if t == 3 else (sum(1000 + j * 10 for j in range(len(AGES))) if t == 1 else sum(900 + j * 10 for j in range(len(AGES))))
            content[f"{v['val']}{var_id}{t}{th_id}0"] = val
    return {
        "status": "OK", "data-availability": "available",
        "var": [{"val": var_id, "label": "Jumlah Penduduk Menurut Kelompok Umur dan Jenis Kelamin", "unit": unit}],
        "turvar": turvar, "labelvervar": "Kelompok Umur", "vervar": vervar,
        "tahun": [{"val": th_id, "label": "2023"}], "turtahun": [{"val": 0, "label": "Tahun"}],
        "datacontent": content,
    }


def table_kecamatan_by_age(var_id=88, th_id=124):
    """vervar = kecamatan, turvar = kelompok umur (tanpa baris total)."""
    kec = [{"val": 10 + i, "label": f"Kecamatan {n}"} for i, n in enumerate(["A", "B", "C"])]
    turvar = [{"val": 50 + i, "label": a} for i, a in enumerate(["0-14", "15-64", "65+"])]
    content = {}
    for k in kec:
        for t in turvar:
            content[f"{k['val']}{var_id}{t['val']}{th_id}0"] = 100 * (t["val"] - 49)
    return {
        "status": "OK", "data-availability": "available",
        "var": [{"val": var_id, "label": "Penduduk menurut Kecamatan dan Kelompok Umur", "unit": "Jiwa"}],
        "turvar": turvar, "vervar": kec,
        "tahun": [{"val": th_id, "label": "2022"}], "turtahun": [{"val": 0, "label": "Tahun"}],
        "datacontent": content,
    }


# ------------------------------- parsing label -------------------------------
@pytest.mark.parametrize("label,expected", [
    ("0-4", (0, 4)), ("0 - 4", (0, 4)), ("05-09", (5, 9)), ("10–14 Tahun", (10, 14)),
    ("Kelompok Umur 15-19", (15, 19)), ("75+", (75, None)), ("75 Tahun ke Atas", (75, None)),
    ("65 Keatas", (65, None)), ("<1", (0, 0)), ("Kecamatan 0-4", None), ("Umur: 20-24", (20, 24)), ("Jumlah", None), ("Laki-laki", None), ("Kecamatan 1", None),
])
def test_parse_age_label(label, expected):
    assert bps.parse_age_label(label) == expected


# ---------------------------------- parsing tabel ----------------------------------
def test_parse_age_by_sex_with_total_row():
    out = bps.parse_population_table(table_age_by_sex(), "Kota Denpasar")
    assert [g["label"] for g in out["groups"]][:2] == ["0-4", "5-9"]
    assert out["groups"][0]["value"] == 1000 + 900
    assert out["groups"][-1]["hi"] is None and out["groups"][-1]["lo"] == 75
    assert out["total"] == sum(g["value"] for g in out["groups"])
    assert out["sex"]["male"] > out["sex"]["female"] and out["sex"]["ratio"] > 100
    assert out["year"] == "2023" and not out["warnings"]


def test_parse_ribu_jiwa_is_scaled():
    out = bps.parse_population_table(table_age_by_sex(unit="Ribu Jiwa"), "")
    assert out["groups"][0]["value"] == 1900 * 1000


def test_parse_percent_table_rejected():
    with pytest.raises(bps.LayoutError):
        bps.parse_population_table(table_age_by_sex(unit="Persen"), "")


def test_parse_rejects_singleton_axis_for_wrong_region():
    r = table_age_by_sex()
    # Simulasikan tabel level provinsi: hanya ada satu label wilayah,
    # sedangkan pemanggil meminta data Kota Palangka Raya.
    original = r["datacontent"]
    r["turvar"] = [{"val": 0, "label": "Kalimantan Tengah"}]
    r["datacontent"] = {}
    for v in r["vervar"]:
        r["datacontent"][f"{v['val']}77101230"] = original.get(f"{v['val']}77131230")
    with pytest.raises(bps.LayoutError, match="tidak cocok"):
        bps.parse_population_table(r, "Kota Palangka Raya")


def test_parse_rejects_parent_province_label_appended_to_age_axis():
    r = table_age_by_sex(var_id=214, th_id=240, unit="Ribuan")
    # Bentuk tabel var 214: label provinsi berada di vervar bersama kelompok umur,
    # sedangkan turvar hanya placeholder "Tidak ada".
    r["vervar"].append({"val": 500, "label": "Kalimantan Tengah"})
    r["turvar"] = [{"val": 0, "label": "Tidak ada"}]
    r["datacontent"] = {
        f"{v['val']}21402400": 255.4 for v in r["vervar"] if v["val"] != 500
    }
    with pytest.raises(bps.LayoutError, match="tidak cocok"):
        bps.parse_population_table(r, "Palangka Raya")


def test_parse_kecamatan_by_age_sums_rows():
    out = bps.parse_population_table(table_kecamatan_by_age(), "Kota X")
    assert [g["label"] for g in out["groups"]] == ["0-14", "15-64", "65+"]
    assert out["groups"][0]["value"] == 100 * 3      # 3 kecamatan x 100
    assert out["groups"][1]["value"] == 200 * 3
    assert any("total" in w.lower() for w in out["warnings"])


def test_parse_non_age_table_rejected():
    r = table_age_by_sex()
    for v in r["vervar"]:
        v["label"] = "Kecamatan " + v["label"]
    for t in r["turvar"]:
        t["label"] = "Lainnya"
    with pytest.raises(bps.LayoutError):
        bps.parse_population_table(r, "")


def test_parse_missing_cells_are_skipped_with_warning():
    r = table_age_by_sex()
    # hapus satu sel total untuk grup pertama dan kedua
    for k in [k for k in r["datacontent"] if k.startswith("100") and k.endswith("3" + "123" + "0")]:
        del r["datacontent"][k]
    out = bps.parse_population_table(r, "")
    assert len(out["groups"]) == len(AGES) - 1 and out["warnings"]


# ------------------------------- pencocokan wilayah -------------------------------
PROVS = [
    {"domain_id": "5100", "domain_name": "Bali"},
    {"domain_id": "3100", "domain_name": "DKI Jakarta"},
    {"domain_id": "3400", "domain_name": "DI Yogyakarta"},
]
BALI_REG = [
    {"domain_id": "5171", "domain_name": "Kota Denpasar"},
    {"domain_id": "5103", "domain_name": "Kabupaten Badung"},
    {"domain_id": "5101", "domain_name": "Kabupaten Jembrana"},
]
ALL_KAB = BALI_REG + [
    {"domain_id": "3204", "domain_name": "Kabupaten Bandung"},
    {"domain_id": "3273", "domain_name": "Kota Bandung"},
    {"domain_id": "3174", "domain_name": "Kota Administrasi Jakarta Selatan"},
]


class FakeBps:
    """Meniru WebAPI BPS: key harus benar, lalu rute berdasarkan path."""

    def __init__(self, tables=None, subjects=None, variables=None, years=None):
        self.calls = []
        self.years = years or [{"th_id": 122, "th": "2022"}, {"th_id": 123, "th": "2023"}, {"th_id": 121, "th": "2021"}]
        self.tables = tables or {"77": table_age_by_sex()}
        self.subjects = subjects if subjects is not None else [{"sub_id": 12, "title": "Kependudukan"}, {"sub_id": 13, "title": "Pertanian"}]
        self.variables = variables if variables is not None else [
            {"var_id": 77, "title": "Jumlah Penduduk Menurut Kelompok Umur dan Jenis Kelamin", "sub_id": 12, "sub_name": "Kependudukan", "unit": "Jiwa"},
            {"var_id": 55, "title": "Kepadatan Penduduk Menurut Kecamatan", "sub_id": 12, "sub_name": "Kependudukan", "unit": "Jiwa/km2"},
        ]

    async def __call__(self, path, params):
        self.calls.append((path, dict(params)))
        if path == "domain/type/prov":
            return listing(PROVS)
        if path == "domain/type/kabbyprov":
            return listing(BALI_REG if params["prov"] == "5100" else [])
        if path == "domain/type/kab":
            return listing(ALL_KAB)
        if path.startswith("list/model/subject/domain/"):
            return listing(self.subjects)
        if path.startswith("list/model/var/domain/"):
            rows = [v for v in self.variables if str(v["sub_id"]) == str(params.get("subject", v["sub_id"]))]
            return listing(rows)
        if path.startswith("list/model/th/domain/"):
            return listing(self.years)
        if path.startswith("list/model/data/domain/"):
            var = path.split("/var/")[1].split("/")[0]
            return self.tables[var]
        raise AssertionError("path tidak diduga: " + path)


@pytest.fixture
def fake(monkeypatch):
    f = FakeBps()
    monkeypatch.setattr(bps, "_fetch_json", f)
    return f


def run(coro):
    return asyncio.run(coro)


def test_resolve_denpasar(fake):
    out = run(bps.resolve_region("Bali", "Denpasar", "kota", None))
    assert out["region"]["domain_id"] == "5171" and out["region"]["kind"] == "kota" and out["region"]["province"] == "Bali"


def test_resolve_infers_kind_and_handles_prefix(fake):
    assert run(bps.resolve_region("Bali", "Kabupaten Badung", None, None))["region"]["domain_id"] == "5103"
    assert run(bps.resolve_region("Provinsi Bali", "Kota Denpasar", None, None))["region"]["domain_id"] == "5171"


def test_resolve_province_aliases(fake):
    # "Daerah Khusus Ibukota Jakarta" -> DKI Jakarta; tanpa kecocokan wilayah -> not found
    with pytest.raises(bps.BpsError) as e:
        run(bps.resolve_region("Daerah Khusus Ibukota Jakarta", "Tidak Ada", None, None))
    assert e.value.code == "region_not_found"


def test_resolve_ambiguous_without_kind_and_resolved_with_kind(fake):
    out = run(bps.resolve_region(None, "Bandung", None, None))
    assert {c["domain_id"] for c in out["candidates"]} == {"3204", "3273"}
    assert run(bps.resolve_region(None, "Bandung", "kota", None))["region"]["domain_id"] == "3273"
    assert run(bps.resolve_region(None, "Jakarta Selatan", None, None))["region"]["domain_id"] == "3174"


def test_resolve_by_domain_code(fake):
    assert run(bps.resolve_region(None, None, None, "5103"))["region"]["name"] == "Kabupaten Badung"


def test_kind_of_domain():
    assert bps.kind_of_domain("5171") == "kota" and bps.kind_of_domain("5103") == "kabupaten" and bps.kind_of_domain("3273") == "kota"


# -------------------------------- alur lengkap --------------------------------
def test_get_demographics_end_to_end_and_cached(fake):
    out = run(bps.get_demographics(province="Bali", regency="Denpasar", kind="kota"))
    assert out["status"] == "ok" and out["region"]["domain_id"] == "5171"
    assert out["dataset"]["var_id"] == 77 and out["dataset"]["year"] == "2023"
    assert out["total"] > 0 and len(out["groups"]) == len(AGES)
    assert out["attribution"] == bps.ATTRIBUTION
    n = len(fake.calls)
    out2 = run(bps.get_demographics(province="Bali", regency="Denpasar", kind="kota"))
    assert out2 == out and len(fake.calls) == n      # semua dari cache, tidak ada request BPS baru


def test_picks_latest_year_and_skips_density_table(fake):
    run(bps.get_demographics(province="Bali", regency="Denpasar", kind="kota"))
    data_calls = [c for c in fake.calls if c[0].startswith("list/model/data/")]
    assert len(data_calls) == 1 and "/var/77/th/123" in data_calls[0][0]    # tahun 2023, bukan tabel kepadatan


PROJ_YEARS = [{"th_id": 120 + i, "th": str(2020 + i)} for i in range(16)]    # 2020..2035


def test_never_picks_future_projection_year(monkeypatch):
    """Regresi: tabel proyeksi BPS sampai 2035 tidak boleh membuat data tampil sebagai 2035."""
    f = FakeBps(years=PROJ_YEARS)
    monkeypatch.setattr(bps, "_fetch_json", f)
    periods = run(bps._latest_periods("5171", 77))
    assert [p["th"] for p in periods] == ["2026", "2025"]
    run(bps.get_demographics(domain="5171"))
    data_calls = [c for c in f.calls if c[0].startswith("list/model/data/")]
    assert "/th/126" in data_calls[0][0] and not any("/th/135" in c[0] for c in data_calls)   # 126 = 2026, 135 = 2035


def test_all_future_periods_picks_nearest(monkeypatch):
    f = FakeBps(years=[{"th_id": 1, "th": "2035"}, {"th_id": 2, "th": "2030"}, {"th_id": 3, "th": "2028"}])
    monkeypatch.setattr(bps, "_fetch_json", f)
    assert [p["th"] for p in run(bps._latest_periods("5171", 77))] == ["2028", "2030"]


def test_current_year_period_is_allowed(monkeypatch):
    f = FakeBps(years=[{"th_id": 1, "th": "2026"}, {"th_id": 2, "th": "2025"}, {"th_id": 3, "th": "2027"}])
    monkeypatch.setattr(bps, "_fetch_json", f)
    assert run(bps._latest_periods("5171", 77))[0]["th"] == "2026"


# ------------------------------ pilihan tahun (dropdown) ------------------------------
def _data_paths(f):
    return [c[0] for c in f.calls if c[0].startswith("list/model/data/")]


def test_available_years_past_desc_then_future_asc(monkeypatch):
    monkeypatch.setattr(bps, "_fetch_json", FakeBps(years=PROJ_YEARS))
    out = run(bps.get_demographics(domain="5171"))
    ys = out["available_years"]
    assert [y["year"] for y in ys] == [2026, 2025, 2024, 2023, 2022, 2021, 2020] + list(range(2027, 2036))
    assert all(not y["future"] for y in ys[:7]) and all(y["future"] for y in ys[7:])


def test_default_is_current_year_not_future(monkeypatch):
    monkeypatch.setattr(bps, "_fetch_json", FakeBps(years=PROJ_YEARS))
    out = run(bps.get_demographics(domain="5171"))
    assert out["selected_year"] == 2026 and out["dataset"]["is_future"] is False


def test_explicit_year_is_used(monkeypatch):
    f = FakeBps(years=PROJ_YEARS)
    monkeypatch.setattr(bps, "_fetch_json", f)
    out = run(bps.get_demographics(domain="5171", year=2024))
    assert out["selected_year"] == 2024 and "/th/124" in _data_paths(f)[0]


def test_explicit_future_year_allowed_and_flagged(monkeypatch):
    f = FakeBps(years=PROJ_YEARS)
    monkeypatch.setattr(bps, "_fetch_json", f)
    out = run(bps.get_demographics(domain="5171", year=2030))
    assert out["selected_year"] == 2030 and out["dataset"]["is_future"] is True and "/th/130" in _data_paths(f)[0]


def test_unavailable_year_gives_clear_error(monkeypatch):
    monkeypatch.setattr(bps, "_fetch_json", FakeBps(years=PROJ_YEARS))
    with pytest.raises(bps.BpsError) as e:
        run(bps.get_demographics(domain="5171", year=2001))
    assert e.value.code == "year_unavailable" and e.value.http_status == 404 and "2020" in e.value.message and "2035" in e.value.message


def test_cache_is_keyed_by_year(monkeypatch):
    f = FakeBps(years=PROJ_YEARS)
    monkeypatch.setattr(bps, "_fetch_json", f)
    latest = run(bps.get_demographics(domain="5171"))
    y2024 = run(bps.get_demographics(domain="5171", year=2024))
    assert latest["selected_year"] == 2026 and y2024["selected_year"] == 2024     # tidak tercampur lewat cache
    n = len(f.calls)
    assert run(bps.get_demographics(domain="5171"))["selected_year"] == 2026
    assert run(bps.get_demographics(domain="5171", year=2024))["selected_year"] == 2024
    assert len(f.calls) == n                                                      # keduanya kini dari cache


@pytest.mark.parametrize("title,expected", [
    ("Proyeksi Penduduk Menurut Kelompok Umur dan Jenis Kelamin", True),
    ("Population Projection by Age Group", True),
    ("Jumlah Penduduk Menurut Kelompok Umur", False),
    ("", False),
])
def test_is_projection(title, expected):
    assert bps.is_projection(title) is expected


def test_dataset_flags_projection_title(monkeypatch):
    f = FakeBps(variables=[{"var_id": 77, "title": "Proyeksi Penduduk Menurut Kelompok Umur dan Jenis Kelamin", "sub_id": 12, "sub_name": "Kependudukan", "unit": "Jiwa"}])
    monkeypatch.setattr(bps, "_fetch_json", f)
    assert run(bps.get_demographics(domain="5171"))["dataset"]["is_projection"] is True


def test_dataset_flags_non_projection(fake):
    assert run(bps.get_demographics(domain="5171"))["dataset"]["is_projection"] is False


def test_falls_back_to_next_candidate_when_layout_unreadable(monkeypatch):
    bad = table_age_by_sex(var_id=66)
    bad["var"][0]["unit"] = "Persen"
    f = FakeBps(
        tables={"66": bad, "77": table_age_by_sex()},
        variables=[
            {"var_id": 66, "title": "Penduduk Menurut Kelompok Umur dan Jenis Kelamin", "sub_id": 12, "sub_name": "x"},
            {"var_id": 77, "title": "Jumlah Penduduk Menurut Kelompok Umur", "sub_id": 12, "sub_name": "x"},
        ],
    )
    monkeypatch.setattr(bps, "_fetch_json", f)
    out = run(bps.get_demographics(domain="5171"))
    assert out["dataset"]["var_id"] == 77


def test_no_dataset_error(monkeypatch):
    monkeypatch.setattr(bps, "_fetch_json", FakeBps(variables=[{"var_id": 1, "title": "Luas Wilayah", "sub_id": 12}]))
    with pytest.raises(bps.BpsError) as e:
        run(bps.get_demographics(domain="5171"))
    assert e.value.code == "no_dataset"


def test_missing_key_is_reported(monkeypatch):
    monkeypatch.setattr(bps, "BPS_API_KEY", bps._PLACEHOLDER)
    with pytest.raises(bps.BpsError) as e:
        run(bps.get_demographics(domain="5171"))
    assert e.value.code == "api_key_missing" and e.value.http_status == 503


def test_bps_error_status_with_key_message(monkeypatch):
    async def bad(path, params):
        return {"status": "Error", "message": "API key tidak valid"}
    monkeypatch.setattr(bps, "_fetch_json", bad)
    with pytest.raises(bps.BpsError) as e:
        run(bps.get_demographics(domain="5171"))
    assert e.value.code == "api_key_invalid"


# ------------------------------- keamanan key -------------------------------
def test_key_never_leaks_in_network_error():
    def boom(request: httpx.Request):
        raise httpx.ConnectError("gagal konek ke " + str(request.url), request=request)

    bps.set_client(httpx.AsyncClient(transport=httpx.MockTransport(boom)))
    with pytest.raises(bps.BpsError) as e:
        run(bps._fetch_json("domain/type/prov", {}))
    assert KEY not in e.value.message and KEY not in repr(e.value) and e.value.code == "upstream_error"


def test_http_403_and_429_mapped():
    for status, code in ((403, "api_key_invalid"), (429, "rate_limited")):
        bps.set_client(httpx.AsyncClient(transport=httpx.MockTransport(lambda r, s=status: httpx.Response(s))))
        with pytest.raises(bps.BpsError) as e:
            run(bps._fetch_json("domain/type/prov", {}))
        assert e.value.code == code


def test_url_puts_key_as_last_path_segment():
    seen = {}

    def handler(request: httpx.Request):
        seen["url"] = str(request.url)
        return httpx.Response(200, json=listing([]))

    bps.set_client(httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    run(bps._fetch_json("list/model/th/domain/5171", {"var": 77, "lang": "ind", "page": 1}))
    assert seen["url"].startswith(f"https://webapi.bps.go.id/v1/api/list/model/th/domain/5171/key/{KEY}?")


# ------------------------- pencocokan lebih toleran + paginasi -------------------------
def _regs(*pairs):
    return [{"domain_id": i, "domain_name": n} for i, n in pairs]


def test_match_ignores_spacing_and_word_order():
    rows = _regs(("2172", "Kota Tanjungpinang"), ("1604", "Kabupaten Batanghari"))
    assert bps._match("Kota Tanjung Pinang", rows, bps._NOISE)[0]["domain_id"] == "2172"
    assert bps._match("Batang Hari", rows, bps._NOISE)[0]["domain_id"] == "1604"


def test_match_old_and_new_names_via_alias():
    rows = _regs(("1212", "Kabupaten Toba"))
    assert bps._match("Kabupaten Toba Samosir", rows, bps._NOISE)[0]["domain_id"] == "1212"


def test_loose_match_only_inside_province_and_only_if_unique():
    rows = _regs(("5101", "Kabupaten Jembrana"), ("5171", "Kota Denpasar"))
    assert bps._match("Jembrena", rows, bps._NOISE, 0.88) == []                          # 0,875: di bawah ambang nasional
    assert bps._match("Jembrena", rows, bps._NOISE, 0.8, loose=True)[0]["domain_id"] == "5101"
    two = _regs(("1", "Kabupaten Sumba Barat"), ("2", "Kabupaten Sumba Timur"))
    assert bps._match("Sumba", two, bps._NOISE, 0.99, loose=True) == []                  # dua kandidat -> jangan menebak


def test_typo_gives_suggestions_instead_of_error(fake):
    out = run(bps.resolve_region(None, "Jembrena", None, None))
    assert out["suggested"] and out["candidates"][0]["domain_id"] == "5101"
    res = run(bps.get_demographics(regency="Jembrena"))
    assert res["status"] == "ambiguous" and "Jembrena" in res["message"]


def test_province_misdetected_falls_back_to_nationwide(fake):
    # provinsi dari OSM keliru (Jawa Barat tidak ada di daftar fake), tapi kota cocok persis di seluruh Indonesia
    out = run(bps.resolve_region("Provinsi Antah Berantah", "Kota Denpasar", None, None))
    assert out["region"]["domain_id"] == "5171"
    # provinsi benar tapi kota tercatat di provinsi lain -> tetap ketemu lewat pencarian nasional
    assert run(bps.resolve_region("Bali", "Kota Bandung", None, None))["region"]["domain_id"] == "3273"


def _paged_fake(per=10):
    rows = [{"domain_id": f"{11 + i // 9:02d}{i % 9 + 1:02d}", "domain_name": f"Kabupaten Filler{i}"} for i in range(515)]
    rows.append({"domain_id": "6471", "domain_name": "Kota Balikpapan"})     # baris ke-516, jauh melewati batas lama 300
    calls = []

    async def fn(path, params):
        calls.append((path, dict(params)))
        if path == "domain/type/prov":
            return listing([{"domain_id": "6400", "domain_name": "Kalimantan Timur"}])
        if path == "domain/type/kabbyprov":
            return listing([])
        if path == "domain/type/kab":
            page = params.get("page", 1)
            return listing(rows[(page - 1) * per: page * per], page=page, pages=-(-len(rows) // per))
        raise AssertionError(path)
    return fn, calls


def test_full_regency_list_is_not_truncated(monkeypatch):
    fn, calls = _paged_fake()
    monkeypatch.setattr(bps, "_fetch_json", fn)
    rows = run(bps._all_regencies())
    assert len(rows) == 516 and rows[-1]["domain_id"] == "6471"
    assert sum(1 for p, _ in calls if p == "domain/type/kab") == 52


def test_domain_beyond_old_300_row_limit_is_found(monkeypatch):
    fn, _ = _paged_fake()
    monkeypatch.setattr(bps, "_fetch_json", fn)
    assert run(bps.resolve_region(None, None, None, "6471"))["region"]["name"] == "Kota Balikpapan"
    assert run(bps.resolve_region("Kalimantan Timur", "Balikpapan", None, None))["region"]["domain_id"] == "6471"


def test_kabbyprov_ignoring_prov_param_is_filtered_by_code_prefix(monkeypatch):
    allrows = ALL_KAB

    async def fn(path, params):
        if path == "domain/type/prov":
            return listing(PROVS)
        return listing(allrows)                      # kabbyprov dan kab sama-sama mengembalikan SEMUA baris
    monkeypatch.setattr(bps, "_fetch_json", fn)
    got = run(bps._regencies("5100"))
    assert {r["domain_id"] for r in got} == {"5171", "5103", "5101"}


def test_match_region_uses_kind_hint_and_province(fake):
    m = run(bps.match_region("Jawa Barat", [{"name": "Bandung", "kind": "kota"}]))
    assert m["domain_id"] == "3273" and m["name"] == "Kota Bandung"
    m = run(bps.match_region("Bali", [{"name": "Kuta", "kind": "kota"}, {"name": "Kabupaten Badung", "kind": "kabupaten"}]))
    assert m["domain_id"] == "5103" and m["province"] == "Bali"
    assert run(bps.match_region("Bali", [{"name": "Atlantis", "kind": None}])) is None


def test_list_regions(fake):
    provs = run(bps.list_regions())["provinces"]
    assert {"domain_id": "5100", "name": "Bali"} in provs
    regs = run(bps.list_regions("5100"))["regencies"]
    assert [r["name"] for r in regs] == ["Kabupaten Badung", "Kabupaten Jembrana", "Kota Denpasar"]
    assert regs[2]["kind"] == "kota"


# ------------------- tabel proyeksi dengan sumbu tahun / kelompok umur tumpang tindih -------------------
def table_age_by_year(var_id=91, th_id=130, years=range(2020, 2031), per_group=100):
    """vervar = kelompok umur, turvar = tahun proyeksi (tanpa baris total). Tiap sel = per_group."""
    vervar = [{"val": 100 + i, "label": a} for i, a in enumerate(AGES)]
    turvar = [{"val": 500 + i, "label": str(y)} for i, y in enumerate(years)]
    content = {f"{v['val']}{var_id}{t['val']}{th_id}0": per_group for v in vervar for t in turvar}
    return {
        "status": "OK", "data-availability": "available",
        "var": [{"val": var_id, "label": "Proyeksi Penduduk menurut Kelompok Umur", "unit": "Jiwa"}],
        "turvar": turvar, "vervar": vervar,
        "tahun": [{"val": th_id, "label": "2025"}], "turtahun": [{"val": 0, "label": "Tahun"}],
        "datacontent": content,
    }


def test_year_axis_is_not_summed_across_years():
    out = bps.parse_population_table(table_age_by_year(), "Kota Palangka Raya")
    assert out["total"] == 100 * len(AGES)                      # BUKAN 100 x 16 x 11 tahun
    assert any("2025" in w for w in out["warnings"])


def test_year_axis_without_matching_year_uses_latest():
    out = bps.parse_population_table(table_age_by_year(years=range(2030, 2034)), "")
    assert out["total"] == 100 * len(AGES) and any("2033" in w for w in out["warnings"])


def test_overlapping_age_groups_are_not_double_counted():
    r = table_age_by_sex()
    extra = [{"val": 700, "label": "0-14"}, {"val": 701, "label": "15-64"}, {"val": 702, "label": "65+"}]
    base_total = sum(1000 + j * 10 + 900 + j * 10 for j in range(len(AGES)))
    for e in extra:
        r["vervar"].insert(0, e)
        for t in (1, 2, 3):
            r["datacontent"][f"{e['val']}771{t}"[:0] + f"{e['val']}77{t}1230"] = 12345
    out = bps.parse_population_table(r, "")
    assert out["total"] == base_total and len(out["groups"]) == len(AGES)
    assert any("tumpang tindih" in w for w in out["warnings"])


def test_year_labels_with_decoration_are_still_detected():
    r = table_age_by_year()
    for v in r["turvar"]:
        v["label"] = v["label"] + "*"                     # mis. "2026*" (proyeksi)
    out = bps.parse_population_table(r, "")
    assert out["total"] == 100 * len(AGES)


def test_time_or_scenario_axis_is_never_summed():
    r = table_age_by_year(years=range(2025, 2027))
    labels = ["Semester 1", "Semester 2"]
    for v, l in zip(r["turvar"], labels):
        v["label"] = l
    with pytest.raises(bps.LayoutError) as e:
        bps.parse_population_table(r, "")
    assert "Semester 1" in str(e.value)


def test_debug_table_reports_axes_and_parse(fake):
    out = run(bps.debug_table("5171"))
    t = out["tables"][0]
    assert t["unit"] == "Jiwa" and t["vervar_count"] == len(AGES) + 1 and "Jumlah" in t["turvar"]
    assert t["parsed"]["total"] > 0


def test_population_search_skips_parent_region_table_and_uses_city(monkeypatch):
    province = table_age_by_sex(var_id=214, th_id=2024)
    original = province["datacontent"]
    province["turvar"] = [{"val": 0, "label": "Kalimantan Tengah"}]
    province["datacontent"] = {
        f"{v['val']}214020240": original.get(f"{v['val']}214320240")
        for v in province["vervar"]
    }

    city = table_age_by_sex(var_id=215, th_id=2024)
    city["var"][0]["label"] = "Proyeksi Penduduk Menurut Kelompok Umur Laki-Laki dan Perempuan"

    async def fake_candidates(domain):
        assert domain == "6271"
        return [
            {"var_id": 214, "title": "Proyeksi Penduduk Kalimantan Tengah Menurut Kelompok Umur"},
            {"var_id": 215, "title": "Proyeksi Penduduk 2020-2035 Menurut Kelompok Umur Laki-Laki dan Perempuan"},
        ]

    async def fake_periods(domain, var_id):
        return [{"th_id": 2024, "th": "2024"}]

    async def fake_get(path, params, ttl=None):
        return province if "/var/214/" in path else city

    monkeypatch.setattr(bps, "find_candidates", fake_candidates)
    monkeypatch.setattr(bps, "_all_periods", fake_periods)
    monkeypatch.setattr(bps, "_get", fake_get)

    out = run(bps._population_for_domain("6271", "Kota Palangka Raya", 2024))
    assert out["dataset"]["var_id"] == 215
