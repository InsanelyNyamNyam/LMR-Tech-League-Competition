const $ = (id) => document.getElementById(id);
const D = window.MPDemo;
const API_BASE = "";
const OVERPASS_FALLBACKS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];

const state = {
  lat: -8.6535,
  lon: 115.2494,
  radius: 1000,
  locationLabel: "Kesiman Kertalangu, Denpasar",
  areaHint: "Denpasar, Bali, Indonesia",
  competitors: [],
  radarPoints: [],
  score: null,
  priceRange: null,
  activeController: null,
  demo: null,
  regionKey: null,
  regionAuto: false,
  regDomain: null
};

const dirtyViews = { analisis: false, inventaris: false, harga: false };
let analysisNoticeEl = null;

function renderAnalysisDirtyNotice() {
  const wrap = document.querySelector("#v-analisis .wrap");
  if (!wrap) return;
  if (!analysisNoticeEl) {
    analysisNoticeEl = document.createElement("div");
    analysisNoticeEl.setAttribute("role", "status");
    analysisNoticeEl.style.cssText =
      "grid-column:1/-1;padding:10px 14px;border-radius:8px;border:1px solid var(--hot-bd,#FDA29B);background:var(--hot-bg,#FEF3F2);color:var(--hot-tx,#B42318);font-weight:600;font-size:.84rem;display:none";
    analysisNoticeEl.textContent = "Perubahan di Analisis kompetitor belum disimpan ke laporan.";
    wrap.prepend(analysisNoticeEl);
  }
  analysisNoticeEl.style.display = dirtyViews.analisis ? "block" : "none";
}

window.MPStateGuard = Object.assign(window.MPStateGuard || {}, {
  markDirty(key) {
    if (key in dirtyViews) {
      dirtyViews[key] = true;
      if (key === "analisis") renderAnalysisDirtyNotice();
    }
  },
  markClean(key) {
    if (key in dirtyViews) {
      dirtyViews[key] = false;
      if (key === "analisis") renderAnalysisDirtyNotice();
    }
  },
  setDirty(key, val) {
    if (key in dirtyViews) {
      dirtyViews[key] = Boolean(val);
      if (key === "analisis") renderAnalysisDirtyNotice();
    }
  },
  hasDirty: () => dirtyViews.analisis || dirtyViews.inventaris || dirtyViews.harga
});

window.addEventListener("beforeunload", (e) => {
  if (!window.MPStateGuard.hasDirty()) return;
  e.preventDefault();
  e.returnValue = "";
});

["locationQuery", "radiusInput", "categorySelect", "regProv", "regKab", "ageTarget", "ageMin", "ageMax"].forEach((id) => {
  $(id)?.addEventListener("input", () => window.MPStateGuard.markDirty("analisis"));
  $(id)?.addEventListener("change", () => window.MPStateGuard.markDirty("analisis"));
});

const getRadiusMeters = () => {
  const km = parseFloat($("radiusInput")?.value);
  if (Number.isNaN(km) || km <= 0) return 1000;
  return Math.min(5000, Math.max(100, Math.round(km * 1000)));
};
const fmtRadius = (m) => {
  const n = Number(m) || 1000;
  return n >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)} km` : `${n} m`;
};

const hideSelectedBox = () => {
  if ($("selectedPlaceBox")) $("selectedPlaceBox").style.display = "none";
};

const map = window.MPMapAdapter
  ? window.MPMapAdapter.create("map", {
      lat: state.lat,
      lon: state.lon,
      zoom: 14,
      radius: state.radius,
      onClose: hideSelectedBox
    })
  : null;
window.marketPilotMap = map;

const showError = (m) => { const el = $("errorBanner"); if (!el) return; el.style.display = "block"; el.textContent = m; };
const clearError = () => { const el = $("errorBanner"); if (!el) return; el.style.display = "none"; el.textContent = ""; };
const setStatus = (m) => { const el = $("statusBanner"); if (el) el.textContent = m; };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function fetchJsonSafe(url, opts = {}) {
  const res = await fetch(url, opts);
  const ct = res.headers.get("content-type") || "";
  if (!res.ok || !ct.includes("json")) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function addressOf(t = {}) {
  return [t["addr:street"], t["addr:housenumber"], t["addr:suburb"] || t["addr:village"], t["addr:city"] || t["addr:district"]]
    .filter(Boolean)
    .join(", ");
}

function gmaps(p) {
  const pin = `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lon}`;
  if (!p.hasRealName) return { smart: pin, pin };
  const ctx = p.address || state.areaHint || "";
  return { smart: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ctx ? `${p.name}, ${ctx}` : p.name)}`, pin };
}

function selectCompetitor(p) {
  const { smart, pin } = gmaps(p);
  if ($("selectedPlaceBox")) $("selectedPlaceBox").style.display = "flex";
  if ($("selPlaceName")) $("selPlaceName").textContent = p.name;
  if ($("selPlaceMeta")) $("selPlaceMeta").textContent = `OSM ${p.osmType} #${p.osmId} · ${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
  if ($("selPlaceAddress")) $("selPlaceAddress").textContent = p.address ? `Alamat: ${p.address}` : `Area: ${state.areaHint}`;
  if ($("selPlaceGmapsSmart")) $("selPlaceGmapsSmart").href = smart;
  if ($("selPlaceGmapsPin")) $("selPlaceGmapsPin").href = pin;
  map?.setView(p.lat, p.lon, 16);
  drawRadar();
}

document.addEventListener("click", (e) => {
  const box = $("selectedPlaceBox");
  if (!box || box.style.display === "none") return;
  const keep = "#selectedPlaceBox, #competitorList, #map, #radar, .gm-style-iw, .leaflet-popup";
  if (e.composedPath().some((el) => el.matches?.(keep))) return;
  hideSelectedBox();
  map?.closeInfoWindow?.();
});

function renderCompetitors(places) {
  state.competitors = places;
  if ($("competitorList")) $("competitorList").innerHTML = "";
  if ($("listCount")) $("listCount").textContent = places.length;
  if ($("kpiCompetitors")) $("kpiCompetitors").textContent = places.length;
  updateMarketKpis();

  map?.setView(state.lat, state.lon);
  map?.setRadius(state.radius);

  if (!places.length) {
    map?.clearMarkers();
    hideSelectedBox();
    if ($("competitorList")) {
      $("competitorList").innerHTML = '<div class="empty">Tidak ada kompetitor ditemukan dalam radius ini.</div>';
    }
    drawRadar();
    return;
  }

  map?.setMarkers(
    places.map((p) => {
      const { smart, pin } = gmaps(p), name = esc(p.name);
      return {
        lat: p.lat,
        lon: p.lon,
        title: p.name,
        color: "#F79009",
        popupHtml: `<div style="min-width:180px"><b>${name}</b><br><span style="font-size:.76rem;color:#5b6a64">${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span>
          <div style="margin-top:8px;display:grid;gap:5px">
          <a href="${smart}" target="_blank" rel="noopener noreferrer" style="background:#4F46E5;color:#fff;text-decoration:none;padding:5px 8px;border-radius:6px;font-size:.78rem;font-weight:600;text-align:center">Buka di Google Maps ↗</a>
          <a href="${pin}" target="_blank" rel="noopener noreferrer" style="background:#5b6a64;color:#fff;text-decoration:none;padding:4px 8px;border-radius:6px;font-size:.75rem;text-align:center">Pin koordinat ↗</a></div></div>`,
        onClick: () => selectCompetitor(p)
      };
    })
  );

  places.forEach((p) => {
    const { smart } = gmaps(p), name = esc(p.name);
    const row = document.createElement("div");
    row.className = "item";
    row.innerHTML = `<div><b>${name}</b><div class="muted">${esc(p.address || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`)}</div></div>
      <a class="btn s" href="${smart}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Maps ↗</a>`;
    row.addEventListener("click", () => selectCompetitor(p));
    $("competitorList")?.appendChild(row);
  });

  drawRadar();
}

function drawRadar() {
  const c = $("radar");
  if (!c || c.style.display !== "block") return;
  const ctx = c.getContext("2d"), w = c.width, h = c.height, cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.41;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(14,111,126,.3)";
  ctx.lineWidth = 1;
  [0.33, 0.66, 1].forEach((r) => { ctx.beginPath(); ctx.arc(cx, cy, R * r, 0, Math.PI * 2); ctx.stroke(); });
  ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
  ctx.fillStyle = "#635BFF";
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();

  const deg = 1 / 111320;
  state.radarPoints = [];
  state.competitors.forEach((p) => {
    const dx = (p.lon - state.lon) / (deg * Math.cos(state.lat * Math.PI / 180));
    const dy = -(p.lat - state.lat) / deg;
    const px = cx + (dx / state.radius) * R;
    const py = cy + (dy / state.radius) * R;
    state.radarPoints.push({ px, py, place: p });
    ctx.fillStyle = "#F79009";
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
  });
}

$("radar")?.addEventListener("click", (e) => {
  const c = e.currentTarget, r = c.getBoundingClientRect();
  const x = (e.clientX - r.left) * c.width / r.width;
  const y = (e.clientY - r.top) * c.height / r.height;
  const hit = state.radarPoints.find((i) => Math.hypot(x - i.px, y - i.py) <= 12);
  if (hit) selectCompetitor(hit.place);
  else hideSelectedBox();
});

function setView(radar) {
  $("btnViewRadar")?.classList.toggle("on", radar);
  $("btnViewEsri")?.classList.toggle("on", !radar);
  if ($("map")) $("map").style.display = radar ? "none" : "block";
  if ($("radar")) $("radar").style.display = radar ? "block" : "none";
  radar ? drawRadar() : map?.invalidateSize();
}
if ($("btnViewEsri")) $("btnViewEsri").onclick = () => setView(false);
if ($("btnViewRadar")) $("btnViewRadar").onclick = () => setView(true);

$("btnGeocode")?.addEventListener("click", async () => {
  clearError();
  const q = $("locationQuery").value.trim();
  if (!q) return showError("Masukkan nama lokasi terlebih dahulu.");
  setStatus(`Mencari koordinat untuk “${q}”…`);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=id&limit=1&accept-language=id&q=${encodeURIComponent(q)}`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const d = await res.json();
    if (!Array.isArray(d) || !d.length) throw new Error(`Lokasi “${q}” tidak ditemukan.`);
    state.lat = parseFloat(d[0].lat);
    state.lon = parseFloat(d[0].lon);
    state.locationLabel = d[0].display_name;
    const a = d[0].address || {};
    state.areaHint = [a.city || a.town || a.county || a.suburb || "", a.state || "", "Indonesia"].filter(Boolean).join(", ") || q;
    map?.setView(state.lat, state.lon, 15);
    map?.setRadius(state.radius);
    setStatus(`Titik ditemukan: ${state.locationLabel}`);
    drawRadar();
    state.demo = null;
    renderDemo();
    state.regionKey = null;
    syncRegion();
    window.MPStateGuard.markDirty("analisis");
  } catch (err) {
    showError(`Error Nominatim: ${err.message}`);
    setStatus("Pencarian lokasi gagal.");
  }
});

const overlay = $("scanOverlay");
const stageText = (s) => s < 4
  ? "Mengirim permintaan ke server Overpass…"
  : s < 15
    ? "Menunggu antrean server dan mencari toko di sekitar titik…"
    : "Server sedang sibuk, masih menunggu (maksimal 60 detik)…";

function openScan(catLabel) {
  if (!overlay) return;
  if ($("scanRadius")) $("scanRadius").textContent = fmtRadius(state.radius);
  if ($("scanCat")) $("scanCat").textContent = catLabel;
  if ($("scanTime")) $("scanTime").textContent = "0 dtk";
  if ($("scanStage")) $("scanStage").textContent = stageText(0);
  if ($("scanTry")) $("scanTry").textContent = "";
  overlay.classList.add("on");
  $("btnCancelScan")?.focus();
}
const closeScan = () => overlay?.classList.remove("on");
if ($("btnCancelScan")) $("btnCancelScan").onclick = () => state.activeController && state.activeController.abort();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (state.activeController) state.activeController.abort();
    hideSelectedBox();
    map?.closeInfoWindow?.();
  }
});

const REQUEST_TIMEOUT = 60000;
const FAST_FAIL_MS = 8000;
const MAX_TRY = 3;
const abortErr = () => new DOMException("Aborted", "AbortError");
const sleep = (ms, sig) => new Promise((ok, no) => {
  const t = setTimeout(ok, ms);
  sig.addEventListener("abort", () => { clearTimeout(t); no(abortErr()); }, { once: true });
});
let retryNote = "";

function getOverpassEndpoints() {
  const proxy = API_BASE ? `${API_BASE}/api/overpass` : "/api/overpass";
  return [proxy, ...OVERPASS_FALLBACKS];
}

async function queryOverpass(ql, ctrl) {
  const endpoints = getOverpassEndpoints();
  let last;
  for (let eIdx = 0; eIdx < endpoints.length; eIdx++) {
    const url = endpoints[eIdx];
    const isProxy = url.startsWith("/api/overpass") || (API_BASE && url.startsWith(`${API_BASE}/api/overpass`));
    for (let i = 1; i <= MAX_TRY; i++) {
      if ($("scanTry")) $("scanTry").textContent = `Server ${eIdx + 1}/${endpoints.length} · percobaan ${i}/${MAX_TRY}`;
      const tc = new AbortController(), onAbort = () => tc.abort();
      ctrl.signal.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => tc.abort(), REQUEST_TIMEOUT);
      const t0 = Date.now();
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: ql,
          signal: tc.signal
        });
        const ct = res.headers.get("content-type") || "";
        if (!res.ok) {
          let detail = "";
          if (ct.includes("json")) {
            try { const j = await res.json(); detail = j && j.error ? ` - ${j.error}` : ""; } catch {}
          }
          throw new Error(`Overpass HTTP ${res.status}${res.statusText ? " (" + res.statusText + ")" : ""}${detail}`);
        }
        if (!ct.includes("json")) throw new Error(`Respons bukan JSON dari ${url}`);
        return await res.json();
      } catch (err) {
        if (ctrl.signal.aborted) throw abortErr();
        last = tc.signal.aborted ? new Error("server tidak merespons dalam 60 detik") : err;
        if (isProxy) break;
        const failedFast = Date.now() - t0 < FAST_FAIL_MS;
        if (!failedFast || i === MAX_TRY) break;
        retryNote = "Gagal di awal, mencoba lagi otomatis…";
        if ($("scanStage")) $("scanStage").textContent = retryNote;
        await sleep(1000, ctrl.signal);
        retryNote = "";
      } finally {
        clearTimeout(timer);
        ctrl.signal.removeEventListener("abort", onAbort);
      }
    }
    if (eIdx < endpoints.length - 1) {
      retryNote = "Beralih ke server Overpass cadangan…";
      if ($("scanStage")) $("scanStage").textContent = retryNote;
    }
  }
  throw last;
}

$("btnScanOverpass")?.addEventListener("click", async () => {
  clearError();
  if (!navigator.onLine) return showError("Tidak ada koneksi internet. Sambungkan dulu, lalu pindai lagi.");
  state.radius = getRadiusMeters();
  map?.setRadius(state.radius);
  const tag = $("categorySelect").value;
  if (Number.isNaN(state.lat) || Number.isNaN(state.lon)) return showError("Koordinat belum valid. Klik “Cari titik” terlebih dahulu.");
  syncRegion();

  const ql = `[out:json][timeout:60];(node${tag}(around:${state.radius},${state.lat},${state.lon});way${tag}(around:${state.radius},${state.lat},${state.lon}););out center 100;`;
  const ctrl = new AbortController();
  state.activeController = ctrl;
  const btn = $("btnScanOverpass");
  btn.disabled = true;
  const t0 = Date.now();
  openScan($("categorySelect").selectedOptions[0].textContent);
  setStatus("Memindai kompetitor…");
  const timer = setInterval(() => {
    const sec = Math.floor((Date.now() - t0) / 1000);
    if ($("scanTime")) $("scanTime").textContent = sec + " dtk";
    if ($("scanStage")) $("scanStage").textContent = retryNote || stageText(sec);
  }, 1000);

  try {
    const json = await queryOverpass(ql, ctrl);
    const places = (Array.isArray(json.elements) ? json.elements : []).map((el) => {
      const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
      if (typeof lat !== "number" || typeof lon !== "number") return null;
      const t = el.tags || {}, raw = (t.name || "").trim();
      return {
        osmId: el.id,
        osmType: el.type,
        name: raw || `Tanpa nama (${el.type} #${el.id})`,
        hasRealName: !!raw,
        address: addressOf(t),
        lat,
        lon
      };
    }).filter(Boolean);
    renderCompetitors(places);
    window.MPStateGuard.markDirty("analisis");
    setStatus(`Selesai: ${places.length} kompetitor ditemukan dalam ${((Date.now() - t0) / 1000).toFixed(1)} detik.`);
  } catch (err) {
    const cancelled = err.name === "AbortError";
    renderCompetitors([]);
    showError(cancelled
      ? "Pemindaian dibatalkan."
      : `Error Overpass API: ${err.message}\nDaftar kompetitor dikosongkan. Tidak ada data simulasi yang ditampilkan.`);
    setStatus(cancelled ? "Pemindaian dibatalkan." : "Pemindaian berhenti (0 hasil).");
  } finally {
    clearInterval(timer);
    retryNote = "";
    state.activeController = null;
    btn.disabled = false;
    closeScan();
  }
});

const areaKm2 = () => Math.PI * Math.pow(state.radius / 1000, 2);
const densityOf = (n) => n / areaKm2();
const levelOf = (d) => d < 3 ? "Rendah" : d < 8 ? "Sedang" : "Tinggi";
function updateMarketKpis() {
  const d = densityOf(state.competitors.length);
  if ($("kpiDensity")) $("kpiDensity").textContent = d.toFixed(1) + "/km²";
  if ($("kpiLevel")) $("kpiLevel").textContent = levelOf(d);
}

(function initAgeSelect() {
  const sel = $("ageTarget");
  if (!sel || !D?.PRESETS) return;
  Object.entries(D.PRESETS).forEach(([k, p]) => {
    const o = document.createElement("option");
    o.value = k;
    o.textContent = p.label;
    sel.appendChild(o);
  });
  const c = document.createElement("option");
  c.value = "custom";
  c.textContent = "Rentang kustom…";
  sel.appendChild(c);
  sel.value = "15-64";
})();

const setBps = (m, bad = false) => {
  const el = $("bpsStatus");
  if (!el) return;
  el.textContent = m;
  el.classList.toggle("bad", bad);
};

function targetRange() {
  const v = $("ageTarget")?.value || "15-64";
  if (v !== "custom") return D.PRESETS[v];
  let lo = parseInt($("ageMin")?.value, 10), hi = parseInt($("ageMax")?.value, 10);
  if (Number.isNaN(lo)) lo = 0;
  if (Number.isNaN(hi)) hi = Infinity;
  if (hi < lo) [lo, hi] = [hi, lo];
  return { lo, hi, label: hi === Infinity ? `${lo} tahun ke atas` : `${lo}–${hi} tahun` };
}

const regionIndex = { prov: new Map(), kab: new Map() };
const regencyLoaded = new Set();

async function loadProvinceList() {
  try {
    const j = await fetchJsonSafe(`${API_BASE}/api/bps/regions`, { headers: { Accept: "application/json" } });
    const dl = $("dlProv");
    if (!dl) return;
    dl.textContent = "";
    (j.provinces || []).forEach((p) => {
      regionIndex.prov.set(p.name.toLowerCase(), { id: p.domain_id });
      dl.appendChild(new Option(p.name));
    });
  } catch (e) {}
}

async function loadRegencyList(provId) {
  if (!provId || regencyLoaded.has(provId)) return;
  try {
    const j = await fetchJsonSafe(`${API_BASE}/api/bps/regions?province=${provId}`, { headers: { Accept: "application/json" } });
    if (!j.regencies) return;
    regencyLoaded.add(provId);
    const dl = $("dlKab");
    if (!dl) return;
    dl.textContent = "";
    j.regencies.forEach((r) => {
      regionIndex.kab.set(r.name.toLowerCase(), { id: r.domain_id, kind: r.kind });
      dl.appendChild(new Option(r.name));
    });
  } catch (e) {}
}

function domainFromInputs() {
  const hit = regionIndex.kab.get(($("regKab")?.value || "").trim().toLowerCase());
  if (!hit) return null;
  const p = regionIndex.prov.get(($("regProv")?.value || "").trim().toLowerCase());
  return p && p.id.slice(0, 2) !== hit.id.slice(0, 2) ? null : hit.id;
}

function fillRegion(r) {
  if (!r || r.notFound || !r.regency) return false;
  if ($("regProv")) $("regProv").value = r.province || "";
  if ($("regKab")) $("regKab").value = r.regency;
  state.regDomain = r.domain_id || null;
  if (r.domain_id) loadRegencyList(r.domain_id.slice(0, 2) + "00");
  return true;
}

async function reverseRegion(lat = state.lat, lon = state.lon) {
  try {
    const j = await fetchJsonSafe(`${API_BASE}/api/geo/region?lat=${lat}&lon=${lon}`, { headers: { Accept: "application/json" } });
    if (j && j.status === "ok") return { province: j.province || "", regency: j.regency, kind: j.kind || "", domain_id: j.domain_id || null };
    if (j && j.status === "not_found") return { notFound: j.message || true };
  } catch (e) {}
  return reverseRegionDirect(lat, lon);
}

async function reverseRegionDirect(lat, lon) {
  for (const zoom of [14, 10]) {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=${zoom}&accept-language=id&lat=${lat}&lon=${lon}`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const j = await res.json(), r = D.regionFromAddress(j.address, j.display_name);
    if (r) return r;
  }
  return null;
}

const ptKey = (lat, lon) => `${lat.toFixed(5)},${lon.toFixed(5)}`;
let regionReq = 0, regionTimer = null;

async function syncRegion() {
  const lat = state.lat, lon = state.lon;
  if (Number.isNaN(lat) || Number.isNaN(lon)) return false;
  const key = ptKey(lat, lon);
  if (key === state.regionKey && ($("regKab")?.value || "").trim()) return true;
  const mine = ++regionReq;
  try {
    const r = await reverseRegion(lat, lon);
    if (mine !== regionReq) return false;
    const before = [$("regProv")?.value || "", $("regKab")?.value || ""].join("|");
    if (!fillRegion(r)) {
      state.regionKey = null;
      return false;
    }
    state.regionKey = key;
    state.regionAuto = true;
    if (state.demo && before !== [$("regProv")?.value || "", $("regKab")?.value || ""].join("|")) {
      state.demo = null;
      renderDemo();
      setBps("Wilayah berubah mengikuti titik pindai. Ambil ulang data BPS.");
    }
    return true;
  } catch (e) {
    if (mine !== regionReq) return false;
    return false;
  }
}

function renderDemo() {
  const d = state.demo;
  if ($("demoOut")) $("demoOut").hidden = !d;
  if (!d) return;
  const t = targetRange(), s = D.segmentStats(d, t.lo, t.hi), prod = D.segmentStats(d, 15, 64);
  $("dTotal").textContent = D.fmtCount(d.total);
  $("dTargetLbl").textContent = `Target: ${t.label}`;
  $("dTarget").textContent = `${D.fmtCount(s.count)} (${s.share.toFixed(0)}%)`;
  $("dProd").textContent = prod.share.toFixed(0) + "%";
  const dep = D.dependencyRatio(d), parts = [];
  if (d.sex) parts.push(`Laki-laki ${D.fmtCount(d.sex.male)} · perempuan ${D.fmtCount(d.sex.female)} (rasio jenis kelamin ${d.sex.ratio.toLocaleString("id-ID")})`);
  if (dep !== null) parts.push(`Rasio ketergantungan ${dep.toFixed(0)} per 100 penduduk usia produktif`);
  $("dExtra").textContent = parts.join(" · ");
  const box = $("ageBars");
  box.textContent = "";
  const max = Math.max(...d.groups.map((g) => g.value), 1);
  d.groups.forEach((g) => {
    const inside = g.lo <= t.hi && (g.hi === null ? Infinity : g.hi) >= t.lo;
    const row = document.createElement("div");
    row.className = "br" + (inside ? " in" : "");
    row.setAttribute("role", "listitem");
    const l = document.createElement("span"); l.className = "bl"; l.textContent = g.label;
    const bt = document.createElement("span"); bt.className = "bt";
    const i = document.createElement("i"); i.style.width = (g.value / max * 100) + "%"; bt.appendChild(i);
    const v = document.createElement("span"); v.className = "bv"; v.textContent = D.fmtCount(g.value);
    row.append(l, bt, v);
    box.appendChild(row);
  });
  $("dSource").textContent = `Sumber: BPS, “${d.dataset.title}”, ${yearLabel(d.dataset)}, ${d.region.name}.` + (d.warnings && d.warnings.length ? " Catatan: " + d.warnings.join(" ") : "");
}

function yearLabel(ds) { return (ds && (ds.is_projection || ds.is_future) ? "proyeksi " : "") + "tahun " + (ds ? ds.year : ""); }
function renderYears(d) {
  const sel = $("yearSel"), ys = d.available_years || [];
  if ($("yearWrap")) $("yearWrap").hidden = ys.length < 2;
  if (!sel) return;
  sel.textContent = "";
  const past = ys.filter((y) => !y.future), fut = ys.filter((y) => y.future);
  past.forEach((y, i) => sel.add(new Option(i === 0 ? `${y.year} (terbaru)` : String(y.year), String(y.year))));
  if (fut.length) {
    const g = document.createElement("optgroup");
    g.label = "Proyeksi ke depan";
    fut.forEach((y) => g.appendChild(new Option(`${y.year} (proyeksi)`, String(y.year))));
    sel.appendChild(g);
  }
  sel.value = String(d.selected_year);
}

async function loadDemographics(domainOverride, year) {
  if (!navigator.onLine) {
    if (state.demo && $("yearSel")) $("yearSel").value = String(state.demo.selected_year);
    return setBps("Tidak ada koneksi internet.", true);
  }
  const keepOnFail = year != null && !!state.demo;
  const btn = $("btnBps"), ysel = $("yearSel");
  if (btn) btn.disabled = true;
  if (ysel) ysel.disabled = true;
  if ($("bpsPick")) $("bpsPick").hidden = true;
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    if (!domainOverride) {
      if (Number.isNaN(state.lat) || Number.isNaN(state.lon)) throw new Error("Koordinat belum valid. Cari titik terlebih dahulu.");
      if (state.regionKey !== ptKey(state.lat, state.lon) || !($("regKab")?.value || "").trim()) {
        setBps("Mencari kabupaten/kota dari koordinat…");
        if (!(await syncRegion())) throw new Error("Wilayah belum terisi. Pilih kabupaten/kota atau ketik manual.");
      }
    }
    const q = new URLSearchParams();
    if (year != null) q.set("year", year);
    const dom = domainOverride || state.regDomain || domainFromInputs();
    if (dom) q.set("domain", dom);
    else {
      const kab = ($("regKab")?.value || "").trim();
      if (!kab) throw new Error("Isi nama kabupaten/kota.");
      q.set("regency", kab);
      const pv = ($("regProv")?.value || "").trim();
      if (pv) q.set("province", pv);
    }
    setBps("Mengambil data dari BPS… (pertama kali bisa 10–60 detik, berikutnya cepat)");
    let j = null;
    try {
      const res = await fetch(`${API_BASE}/api/bps/demographics?${q}`, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      const ct = res.headers.get("content-type") || "";
      if (!res.ok || !ct.includes("json")) throw new Error(`Backend BPS tidak tersedia (HTTP ${res.status}). Pastikan backend FastAPI aktif atau atur API_BASE.`);
      j = await res.json();
    } catch (e) {
      if (e.name === "AbortError") throw e;
      throw new Error(e.message || "Backend BPS tidak bisa dihubungi.");
    }
    if (j.status === "ambiguous") {
      setBps(j.message || "Ada beberapa wilayah dengan nama itu. Pilih salah satu:");
      const pick = $("bpsPick");
      pick.textContent = "";
      j.candidates.forEach((c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn s";
        b.textContent = c.name + (c.province ? ` (${c.province})` : "");
        b.onclick = () => {
          fillRegion({ province: c.province, regency: c.name, kind: c.kind, domain_id: c.domain_id });
          loadDemographics(c.domain_id);
        };
        pick.appendChild(b);
      });
      pick.hidden = false;
      return;
    }
    if (j.status !== "ok") throw new Error(j.message || "Gagal mengambil data BPS.");
    state.demo = j;
    renderYears(j);
    renderDemo();
    setBps(`Data BPS ${yearLabel(j.dataset)} untuk ${j.region.name}.`);
    if (state.score !== null) window.MPOpportunity?.calcOpportunity?.();
  } catch (err) {
    if (keepOnFail && ysel) ysel.value = String(state.demo.selected_year);
    else { state.demo = null; renderDemo(); }
    setBps(err.name === "AbortError" ? "Permintaan ke backend melebihi 90 detik. Coba lagi." : err.message, true);
  } finally {
    clearTimeout(timer);
    if (btn) btn.disabled = false;
    if (ysel) ysel.disabled = false;
  }
}

$("btnBps")?.addEventListener("click", () => loadDemographics());
$("yearSel")?.addEventListener("change", () => {
  if (state.demo) loadDemographics(state.demo.region.domain_id, parseInt($("yearSel").value, 10));
});
$("ageTarget")?.addEventListener("change", () => {
  if ($("ageCustom")) $("ageCustom").hidden = $("ageTarget").value !== "custom";
  renderDemo();
  if (state.score !== null) window.MPOpportunity?.calcOpportunity?.();
});
["ageMin", "ageMax"].forEach((id) => $(id)?.addEventListener("input", () => {
  renderDemo();
  if (state.score !== null) window.MPOpportunity?.calcOpportunity?.();
}));
$("radiusInput")?.addEventListener("input", () => {
  state.radius = getRadiusMeters();
  map?.setRadius(state.radius);
  clearTimeout(regionTimer);
  regionTimer = setTimeout(syncRegion, 400);
});
$("regProv")?.addEventListener("input", () => {
  const p = regionIndex.prov.get($("regProv").value.trim().toLowerCase());
  if (p) loadRegencyList(p.id);
  state.regDomain = domainFromInputs();
});
$("regKab")?.addEventListener("input", () => { state.regDomain = domainFromInputs(); });
["regProv", "regKab"].forEach((id) => $(id)?.addEventListener("input", () => {
  state.regionAuto = false;
  regionReq++;
  state.regionKey = ptKey(state.lat, state.lon);
  if (state.demo) {
    state.demo = null;
    renderDemo();
    setBps("Wilayah diubah. Ambil ulang data BPS.");
  }
}));

if (navigator.onLine) { loadProvinceList(); syncRegion(); }
addEventListener("online", () => { if (!state.regionKey && !($("regKab")?.value || "").trim()) syncRegion(); });

if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
let installEvt = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; if ($("btnInstall")) $("btnInstall").hidden = false; });
if ($("btnInstall")) $("btnInstall").onclick = async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice;
  installEvt = null;
  $("btnInstall").hidden = true;
};
addEventListener("appinstalled", () => { if ($("btnInstall")) $("btnInstall").hidden = true; });
const syncNet = () => { if ($("offlineBar")) $("offlineBar").hidden = navigator.onLine; };
addEventListener("online", syncNet);
addEventListener("offline", syncNet);
syncNet();
