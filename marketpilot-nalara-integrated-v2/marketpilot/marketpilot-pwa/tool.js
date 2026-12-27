const $ = (id) => document.getElementById(id);
const D = window.MPDemo;
// Alamat backend FastAPI. Kosong = backend yang sama dengan halaman ini (uvicorn menyajikan PWA + API).
// Isi mis. "https://api.contoh.id" bila PWA di-host terpisah (lalu set CORS_ORIGINS di backend).
const API_BASE = "";
const state = {lat:-8.6535,lon:115.2494,radius:1000,locationLabel:"Kesiman Kertalangu, Denpasar",areaHint:"Denpasar, Bali, Indonesia",
  competitors:[],radarPoints:[],score:null,priceRange:null,agentSteps:[],hitlDecision:"PENDING_APPROVAL",activeController:null,demo:null,regionKey:null,regionAuto:false,regDomain:null};

const map = L.map("map").setView([state.lat,state.lon],14); window.marketPilotMap = map;
L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:"Tiles &copy; Esri"}).addTo(map);
const markers = L.layerGroup().addTo(map);
const circle = L.circle([state.lat,state.lon],{radius:state.radius,color:"#635BFF",fillColor:"#635BFF",fillOpacity:.08}).addTo(map);

const showError = (m) => {$("errorBanner").style.display="block";$("errorBanner").textContent=m;};
const clearError = () => {$("errorBanner").style.display="none";$("errorBanner").textContent="";};
const setStatus = (m) => {$("statusBanner").textContent=m;};
const idr = (v) => "Rp " + Math.round(v).toLocaleString("id-ID");
const esc = (s) => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

function addressOf(t={}){
  return [t["addr:street"],t["addr:housenumber"],t["addr:suburb"]||t["addr:village"],t["addr:city"]||t["addr:district"]].filter(Boolean).join(", ");
}
function gmaps(p){
  const pin = `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lon}`;
  if(!p.hasRealName) return {smart:pin,pin};
  const ctx = p.address || state.areaHint || "";
  return {smart:`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ctx?`${p.name}, ${ctx}`:p.name)}`,pin};
}

function selectCompetitor(p){
  const {smart,pin} = gmaps(p);
  $("selectedPlaceBox").style.display = "flex";
  $("selPlaceName").textContent = p.name;
  $("selPlaceMeta").textContent = `OSM ${p.osmType} #${p.osmId} · ${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
  $("selPlaceAddress").textContent = p.address ? `Alamat: ${p.address}` : `Area: ${state.areaHint}`;
  $("selPlaceGmapsSmart").href = smart;
  $("selPlaceGmapsPin").href = pin;
  map.setView([p.lat,p.lon],Math.max(map.getZoom(),16));
  drawRadar();
}

function renderCompetitors(places){
  state.competitors = places;
  markers.clearLayers();
  $("competitorList").innerHTML = "";
  $("listCount").textContent = places.length;
  $("kpiCompetitors").textContent = places.length; updateMarketKpis();
  circle.setLatLng([state.lat,state.lon]).setRadius(state.radius);
  if(!places.length){
    $("competitorList").innerHTML = '<div class="empty">Tidak ada kompetitor ditemukan dalam radius ini.</div>';
    drawRadar(); return;
  }
  places.forEach((p) => {
    const {smart,pin} = gmaps(p), name = esc(p.name);
    const m = L.circleMarker([p.lat,p.lon],{radius:7,color:"#fff",weight:2,fillColor:"#F79009",fillOpacity:1}).addTo(markers);
    m.bindPopup(`<div style="min-width:180px"><b>${name}</b><br><span style="font-size:.76rem;color:#5b6a64">${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span>
      <div style="margin-top:8px;display:grid;gap:5px">
      <a href="${smart}" target="_blank" rel="noopener noreferrer" style="background:#4F46E5;text-decoration:none;padding:5px 8px;border-radius:6px;font-size:.78rem;font-weight:600;text-align:center">Buka di Google Maps ↗</a>
      <a href="${pin}" target="_blank" rel="noopener noreferrer" style="background:#5b6a64;text-decoration:none;padding:4px 8px;border-radius:6px;font-size:.75rem;text-align:center">Pin koordinat ↗</a></div></div>`);
    m.on("click",() => selectCompetitor(p));
    const row = document.createElement("div");
    row.className = "item";
    row.innerHTML = `<div><b>${name}</b><div class="muted">${esc(p.address || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`)}</div></div>
      <a class="btn s" href="${smart}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Maps ↗</a>`;
    row.addEventListener("click",() => selectCompetitor(p));
    $("competitorList").appendChild(row);
  });
  drawRadar();
}

function drawRadar(){
  const c = $("radar");
  if(c.style.display !== "block") return;
  const ctx = c.getContext("2d"), w = c.width, h = c.height, cx = w/2, cy = h/2, R = Math.min(w,h)*.41;
  ctx.clearRect(0,0,w,h);
  ctx.strokeStyle = "rgba(14,111,126,.3)"; ctx.lineWidth = 1;
  [.33,.66,1].forEach((r) => {ctx.beginPath();ctx.arc(cx,cy,R*r,0,Math.PI*2);ctx.stroke();});
  ctx.beginPath();ctx.moveTo(cx-R,cy);ctx.lineTo(cx+R,cy);ctx.moveTo(cx,cy-R);ctx.lineTo(cx,cy+R);ctx.stroke();
  ctx.fillStyle = "#635BFF";ctx.beginPath();ctx.arc(cx,cy,6,0,Math.PI*2);ctx.fill();
  const deg = 1/111320;
  state.radarPoints = [];
  state.competitors.forEach((p) => {
    const dx = (p.lon-state.lon)/(deg*Math.cos(state.lat*Math.PI/180)), dy = -(p.lat-state.lat)/deg;
    const px = cx+(dx/state.radius)*R, py = cy+(dy/state.radius)*R;
    state.radarPoints.push({px,py,place:p});
    ctx.fillStyle = "#F79009";ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);ctx.fill();
  });
}
$("radar").addEventListener("click",(e) => {
  const c = e.currentTarget, r = c.getBoundingClientRect();
  const x = (e.clientX-r.left)*c.width/r.width, y = (e.clientY-r.top)*c.height/r.height;
  const hit = state.radarPoints.find((i) => Math.hypot(x-i.px,y-i.py) <= 12);
  if(hit) selectCompetitor(hit.place);
});
function setView(radar){
  $("btnViewRadar").classList.toggle("on",radar);
  $("btnViewEsri").classList.toggle("on",!radar);
  $("map").style.display = radar ? "none" : "block";
  $("radar").style.display = radar ? "block" : "none";
  radar ? drawRadar() : map.invalidateSize();
}
$("btnViewEsri").onclick = () => setView(false);
$("btnViewRadar").onclick = () => setView(true);
$("btnClearErrors").onclick = clearError;

$("btnGeocode").addEventListener("click", async () => {
  clearError();
  const q = $("locationQuery").value.trim();
  if(!q) return showError("Masukkan nama lokasi terlebih dahulu.");
  setStatus(`Mencari koordinat untuk “${q}”…`);
  try{
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=id&limit=1&accept-language=id&q=${encodeURIComponent(q)}`,{headers:{Accept:"application/json"}});
    if(!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const d = await res.json();
    if(!Array.isArray(d) || !d.length) throw new Error(`Lokasi “${q}” tidak ditemukan.`);
    state.lat = parseFloat(d[0].lat); state.lon = parseFloat(d[0].lon); state.locationLabel = d[0].display_name;
    const a = d[0].address || {};
    state.areaHint = [a.city||a.town||a.county||a.suburb||"",a.state||"","Indonesia"].filter(Boolean).join(", ") || q;
    $("latInput").value = state.lat.toFixed(6); $("lonInput").value = state.lon.toFixed(6);
    map.setView([state.lat,state.lon],15); circle.setLatLng([state.lat,state.lon]);
    setStatus(`Titik ditemukan: ${state.locationLabel}`); drawRadar();
    state.demo = null; renderDemo();
    state.regionKey = null; syncRegion();          // wilayah mengikuti titik baru
  }catch(err){ showError(`Error Nominatim: ${err.message}`); setStatus("Pencarian lokasi gagal."); }
});

/* ---- Dialog loading ---- */
const overlay = $("scanOverlay");
const stageText = (s) => s < 4 ? "Mengirim permintaan ke server Overpass…"
  : s < 15 ? "Menunggu antrean server dan mencari toko di sekitar titik…"
  : "Server sedang sibuk, masih menunggu (maksimal 60 detik)…";
function openScan(catLabel){
  $("scanRadius").textContent = state.radius + " m";
  $("scanCat").textContent = catLabel;
  $("scanTime").textContent = "0 dtk";
  $("scanStage").textContent = stageText(0);
  $("scanTry").textContent = "";
  overlay.classList.add("on");
  $("btnCancelScan").focus();
}
const closeScan = () => overlay.classList.remove("on");
$("btnCancelScan").onclick = () => state.activeController && state.activeController.abort();
document.addEventListener("keydown",(e) => {if(e.key==="Escape" && state.activeController) state.activeController.abort();});

const REQUEST_TIMEOUT = 60000;  // batas tunggu tiap percobaan: 60 detik
const FAST_FAIL_MS = 8000;      // gagal kurang dari 8 detik = dianggap gagal di awal, langsung coba lagi
const MAX_TRY = 5;
const abortErr = () => new DOMException("Aborted","AbortError");
const sleep = (ms,sig) => new Promise((ok,no) => {
  const t = setTimeout(ok,ms);
  sig.addEventListener("abort",() => {clearTimeout(t);no(abortErr());},{once:true});
});
let retryNote = "";

async function queryOverpass(ql,url,ctrl){
  let last;
  for(let i=1;i<=MAX_TRY;i++){
    $("scanTry").textContent = i > 1 ? `Percobaan ${i} dari ${MAX_TRY}` : "";
    const tc = new AbortController(), onAbort = () => tc.abort();
    ctrl.signal.addEventListener("abort",onAbort,{once:true});
    const timer = setTimeout(() => tc.abort(),REQUEST_TIMEOUT);
    const t0 = Date.now();
    try{
      const res = await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:ql,signal:tc.signal});
      if(!res.ok){
        let detail = "";
        try{ const j = await res.json(); detail = j && j.error ? ` - ${j.error}` : ""; }catch{}
        throw new Error(`Overpass HTTP ${res.status}${res.statusText ? " ("+res.statusText+")" : ""}${detail}`);
      }
      return await res.json();
    }catch(err){
      if(ctrl.signal.aborted) throw abortErr();
      last = tc.signal.aborted ? new Error("server tidak merespons dalam 60 detik") : err;
      const failedFast = Date.now() - t0 < FAST_FAIL_MS;
      if(!failedFast || i === MAX_TRY) break;
      retryNote = "Gagal di awal, mencoba lagi otomatis…";
      $("scanStage").textContent = retryNote;
      await sleep(1000,ctrl.signal);
      retryNote = "";
    }finally{
      clearTimeout(timer); ctrl.signal.removeEventListener("abort",onAbort);
    }
  }
  throw last;
}

$("btnScanOverpass").addEventListener("click", async () => {
  clearError();
  if(!navigator.onLine) return showError("Tidak ada koneksi internet. Sambungkan dulu, lalu pindai lagi.");
  state.lat = parseFloat($("latInput").value); state.lon = parseFloat($("lonInput").value);
  state.radius = parseInt($("radiusInput").value,10) || 1000;
  const tag = $("categorySelect").value;
  const endpoint = `${API_BASE}/api/overpass`;
  if(Number.isNaN(state.lat) || Number.isNaN(state.lon)) return showError("Latitude atau longitude tidak valid.");
  syncRegion();                                    // isi provinsi, kabupaten/kota, jenis dari titik pindai (paralel dengan Overpass)

  const ql = `[out:json][timeout:60];(node${tag}(around:${state.radius},${state.lat},${state.lon});way${tag}(around:${state.radius},${state.lat},${state.lon}););out center 100;`;
  const ctrl = new AbortController(); state.activeController = ctrl;
  const btn = $("btnScanOverpass"); btn.disabled = true;
  const t0 = Date.now();
  openScan($("categorySelect").selectedOptions[0].textContent);
  setStatus("Memindai kompetitor…");
  const timer = setInterval(() => {
    const sec = Math.floor((Date.now()-t0)/1000);
    $("scanTime").textContent = sec + " dtk";
    $("scanStage").textContent = retryNote || stageText(sec);
  },1000);
  try{
    const json = await queryOverpass(ql,endpoint,ctrl);
    const places = (Array.isArray(json.elements) ? json.elements : []).map((el) => {
      const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
      if(typeof lat !== "number" || typeof lon !== "number") return null;
      const t = el.tags || {}, raw = (t.name || "").trim();
      return {osmId:el.id,osmType:el.type,name:raw || `Tanpa nama (${el.type} #${el.id})`,hasRealName:!!raw,address:addressOf(t),lat,lon};
    }).filter(Boolean);
    renderCompetitors(places);
    setStatus(`Selesai: ${places.length} kompetitor ditemukan dalam ${((Date.now()-t0)/1000).toFixed(1)} detik.`);
  }catch(err){
    const cancelled = err.name === "AbortError";
    renderCompetitors([]);
    showError(cancelled ? "Pemindaian dibatalkan." :
      `Error Overpass API: ${err.message}\nDaftar kompetitor dikosongkan. Tidak ada data simulasi yang ditampilkan.`);
    setStatus(cancelled ? "Pemindaian dibatalkan." : "Pemindaian berhenti (0 hasil).");
  }finally{
    clearInterval(timer); retryNote = ""; state.activeController = null; btn.disabled = false; closeScan();
  }
});

const areaKm2 = () => Math.PI * Math.pow(state.radius/1000,2);
const densityOf = (n) => n / areaKm2();
const levelOf = (d) => d < 3 ? "Rendah" : d < 8 ? "Sedang" : "Tinggi";
function updateMarketKpis(){
  const d = densityOf(state.competitors.length);
  $("kpiDensity").textContent = d.toFixed(1) + "/km²";
  $("kpiLevel").textContent = levelOf(d);
}


/* ---- Demografi BPS (lewat backend proxy; API key tidak pernah ada di browser) ---- */
(function initAgeSelect(){
  const sel = $("ageTarget");
  Object.entries(D.PRESETS).forEach(([k,p]) => {const o = document.createElement("option"); o.value = k; o.textContent = p.label; sel.appendChild(o);});
  const c = document.createElement("option"); c.value = "custom"; c.textContent = "Rentang kustom…"; sel.appendChild(c);
  sel.value = "15-64";
})();
const setBps = (m,bad=false) => {$("bpsStatus").textContent = m; $("bpsStatus").classList.toggle("bad",bad);};
function targetRange(){
  const v = $("ageTarget").value;
  if(v !== "custom") return D.PRESETS[v];
  let lo = parseInt($("ageMin").value,10), hi = parseInt($("ageMax").value,10);
  if(Number.isNaN(lo)) lo = 0;
  if(Number.isNaN(hi)) hi = Infinity;
  if(hi < lo) [lo,hi] = [hi,lo];
  return {lo,hi,label:hi === Infinity ? `${lo} tahun ke atas` : `${lo}–${hi} tahun`};
}
/* Daftar nama resmi BPS (datalist) untuk isian manual: nama yang dipilih dari daftar pasti cocok di backend. */
const regionIndex = {prov:new Map(),kab:new Map()};      // nama (huruf kecil) -> {id, kind}
const regencyLoaded = new Set();
async function loadProvinceList(){
  try{
    const j = await (await fetch(`${API_BASE}/api/bps/regions`,{headers:{Accept:"application/json"}})).json();
    const dl = $("dlProv"); dl.textContent = "";
    (j.provinces || []).forEach((p) => {regionIndex.prov.set(p.name.toLowerCase(),{id:p.domain_id}); dl.appendChild(new Option(p.name));});
  }catch(e){ /* tanpa backend/key BPS: isian manual tetap bisa diketik bebas */ }
}
async function loadRegencyList(provId){
  if(!provId || regencyLoaded.has(provId)) return;
  try{
    const j = await (await fetch(`${API_BASE}/api/bps/regions?province=${provId}`,{headers:{Accept:"application/json"}})).json();
    if(!j.regencies) return;
    regencyLoaded.add(provId);
    const dl = $("dlKab"); dl.textContent = "";
    j.regencies.forEach((r) => {regionIndex.kab.set(r.name.toLowerCase(),{id:r.domain_id,kind:r.kind}); dl.appendChild(new Option(r.name));});
  }catch(e){}
}
/** Kode domain bila teks persis sama dengan nama resmi BPS di daftar; selain itu null (backend yang mencocokkan). */
function domainFromInputs(){
  const hit = regionIndex.kab.get($("regKab").value.trim().toLowerCase());
  if(!hit) return null;
  const p = regionIndex.prov.get($("regProv").value.trim().toLowerCase());
  return p && p.id.slice(0,2) !== hit.id.slice(0,2) ? null : hit.id;       // provinsi diubah: nama lama tidak berlaku
}
function fillRegion(r){
  if(!r || r.notFound || !r.regency) return false;
  $("regProv").value = r.province || ""; $("regKab").value = r.regency; $("regKind").value = r.kind || "";
  state.regDomain = r.domain_id || null;
  if(r.domain_id) loadRegencyList(r.domain_id.slice(0,2) + "00");
  return true;
}
/** Wilayah dari koordinat. Lewat backend (User-Agent benar, di-cache, langsung dicocokkan ke kode BPS);
 *  bila backend tidak menjawab, langsung ke Nominatim dari browser. */
async function reverseRegion(lat = state.lat, lon = state.lon){
  try{
    const res = await fetch(`${API_BASE}/api/geo/region?lat=${lat}&lon=${lon}`,{headers:{Accept:"application/json"}});
    const j = await res.json();
    if(j && j.status === "ok") return {province:j.province || "",regency:j.regency,kind:j.kind || "",domain_id:j.domain_id || null};
    if(j && j.status === "not_found") return {notFound:j.message || true};
  }catch(e){ /* backend tidak ada atau error: pakai jalur langsung */ }
  return reverseRegionDirect(lat,lon);
}
async function reverseRegionDirect(lat,lon){
  // zoom 14 memuat seluruh induk administratif di alamat; 10 sebagai cadangan
  for(const zoom of [14,10]){
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=${zoom}&accept-language=id&lat=${lat}&lon=${lon}`,{headers:{Accept:"application/json"}});
    if(!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const j = await res.json(), r = D.regionFromAddress(j.address,j.display_name);
    if(r) return r;
  }
  return null;
}

/* ---- Provinsi, kabupaten/kota, dan jenis otomatis mengikuti titik pusat + radius pindai ---- */
const ptKey = (lat,lon) => `${lat.toFixed(5)},${lon.toFixed(5)}`;
let regionReq = 0, regionTimer = null;
function regHint(msg,bad = false){ const e = $("regHint"); e.textContent = msg; e.classList.toggle("bad",bad); }
function scopeText(lat,lon){
  const r = parseInt($("radiusInput").value,10) || 1000;
  return `titik pusat pindai (${lat.toFixed(4)}, ${lon.toFixed(4)}), radius ${r} m`;
}
/** Isi kolom wilayah dari titik pusat pindai. Isian manual untuk titik yang sama tidak ditimpa. Mengembalikan true bila wilayah siap. */
async function syncRegion(){
  const lat = parseFloat($("latInput").value), lon = parseFloat($("lonInput").value);
  if(Number.isNaN(lat) || Number.isNaN(lon)) return false;
  const key = ptKey(lat,lon), scope = scopeText(lat,lon);
  if(key === state.regionKey && $("regKab").value.trim()){
    regHint(state.regionAuto ? `Terisi otomatis dari ${scope}.` : `Diisi manual untuk ${scope}.`); return true;
  }
  const mine = ++regionReq;                         // hanya jawaban permintaan terbaru yang dipakai
  regHint("Mendeteksi wilayah dari titik pindai…");
  try{
    const r = await reverseRegion(lat,lon);
    if(mine !== regionReq) return false;
    const before = [$("regProv").value,$("regKab").value,$("regKind").value].join("|");
    if(!fillRegion(r)){
      state.regionKey = null;
      regHint((r && typeof r.notFound === "string" ? r.notFound : "Wilayah tidak terdeteksi dari koordinat.") + " Pilih kabupaten/kota dari daftar di bawah, atau ketik manual.",true);
      return false;
    }
    state.regionKey = key; state.regionAuto = true;
    if(state.demo && before !== [$("regProv").value,$("regKab").value,$("regKind").value].join("|")){
      state.demo = null; renderDemo(); setBps("Wilayah berubah mengikuti titik pindai. Ambil ulang data BPS.");
    }
    regHint(`Terisi otomatis dari ${scope}.`); return true;
  }catch(e){
    if(mine !== regionReq) return false;
    regHint(`Gagal mendeteksi wilayah otomatis (${e.message}). Isi manual atau coba lagi.`,true); return false;
  }
}
function renderDemo(){
  const d = state.demo;
  $("demoOut").hidden = !d;
  if(!d) return;
  const t = targetRange(), s = D.segmentStats(d,t.lo,t.hi), prod = D.segmentStats(d,15,64);
  $("dTotal").textContent = D.fmtCount(d.total);
  $("dTargetLbl").textContent = `Target: ${t.label}`;
  $("dTarget").textContent = `${D.fmtCount(s.count)} (${s.share.toFixed(0)}%)`;
  $("dProd").textContent = prod.share.toFixed(0) + "%";
  const dep = D.dependencyRatio(d), parts = [];
  if(d.sex) parts.push(`Laki-laki ${D.fmtCount(d.sex.male)} · perempuan ${D.fmtCount(d.sex.female)} (rasio jenis kelamin ${d.sex.ratio.toLocaleString("id-ID")})`);
  if(dep !== null) parts.push(`Rasio ketergantungan ${dep.toFixed(0)} per 100 penduduk usia produktif`);
  $("dExtra").textContent = parts.join(" · ");
  const box = $("ageBars"); box.textContent = "";
  const max = Math.max(...d.groups.map((g) => g.value), 1);
  d.groups.forEach((g) => {
    const inside = g.lo <= t.hi && (g.hi === null ? Infinity : g.hi) >= t.lo;
    const row = document.createElement("div"); row.className = "br" + (inside ? " in" : ""); row.setAttribute("role","listitem");
    const l = document.createElement("span"); l.className = "bl"; l.textContent = g.label;
    const bt = document.createElement("span"); bt.className = "bt"; const i = document.createElement("i"); i.style.width = (g.value / max * 100) + "%"; bt.appendChild(i);
    const v = document.createElement("span"); v.className = "bv"; v.textContent = D.fmtCount(g.value);
    row.append(l,bt,v); box.appendChild(row);
  });
  $("dSource").textContent = `Sumber: BPS, “${d.dataset.title}”, ${yearLabel(d.dataset)}, ${d.region.name}.` + (d.warnings && d.warnings.length ? " Catatan: " + d.warnings.join(" ") : "");
}
/** "tahun 2026" atau "proyeksi tahun 2026" bila tabel BPS berupa proyeksi penduduk. */
function yearLabel(ds){ return (ds && (ds.is_projection || ds.is_future) ? "proyeksi " : "") + "tahun " + (ds ? ds.year : ""); }
/** Isi dropdown tahun dari daftar yang benar-benar ada di BPS: tahun s.d. sekarang, lalu grup "Proyeksi ke depan". */
function renderYears(d){
  const sel = $("yearSel"), ys = d.available_years || [];
  $("yearWrap").hidden = ys.length < 2; sel.textContent = "";
  const past = ys.filter((y) => !y.future), fut = ys.filter((y) => y.future);
  past.forEach((y,i) => sel.add(new Option(i === 0 ? `${y.year} (terbaru)` : String(y.year), String(y.year))));
  if(fut.length){
    const g = document.createElement("optgroup"); g.label = "Proyeksi ke depan";
    fut.forEach((y) => g.appendChild(new Option(`${y.year} (proyeksi)`, String(y.year))));
    sel.appendChild(g);
  }
  sel.value = String(d.selected_year);
}
async function loadDemographics(domainOverride, year){
  if(!navigator.onLine){ if(state.demo) $("yearSel").value = String(state.demo.selected_year); return setBps("Tidak ada koneksi internet.",true); }
  const keepOnFail = year != null && !!state.demo;      // ganti tahun gagal: tampilkan lagi data sebelumnya
  const btn = $("btnBps"), ysel = $("yearSel"); btn.disabled = true; ysel.disabled = true; $("bpsPick").hidden = true;
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(),90000);
  try{
    if(!domainOverride){
      state.lat = parseFloat($("latInput").value); state.lon = parseFloat($("lonInput").value);
      if(Number.isNaN(state.lat) || Number.isNaN(state.lon)) throw new Error("Latitude atau longitude tidak valid.");
      if(state.regionKey !== ptKey(state.lat,state.lon) || !$("regKab").value.trim()){
        setBps("Mencari kabupaten/kota dari koordinat…");
        if(!(await syncRegion())) throw new Error($("regHint").textContent || "Wilayah belum terisi. Pilih kabupaten/kota dari daftar atau ketik manual.");
      }
    }
    const q = new URLSearchParams();
    if(year != null) q.set("year",year);
    const dom = domainOverride || state.regDomain || domainFromInputs();    // kode BPS pasti > menebak dari ejaan
    if(dom) q.set("domain",dom);
    else{
      const kab = $("regKab").value.trim(); if(!kab) throw new Error("Isi nama kabupaten/kota.");
      q.set("regency",kab);
      const pv = $("regProv").value.trim(); if(pv) q.set("province",pv);
      const kd = $("regKind").value; if(kd) q.set("kind",kd);
    }
    setBps("Mengambil data dari BPS… (pertama kali bisa 10–60 detik, berikutnya cepat)");
    let res, j = null;
    try{ res = await fetch(`${API_BASE}/api/bps/demographics?${q}`,{signal:ctrl.signal,headers:{Accept:"application/json"}}); j = await res.json(); }
    catch(e){ if(e.name === "AbortError") throw e; if(!res) throw new Error("Backend tidak bisa dihubungi. Jalankan backend FastAPI (lihat README) atau atur API_BASE."); }
    if(!j) throw new Error(`Backend tidak ditemukan atau menjawab bukan JSON (HTTP ${res.status}). Jalankan backend FastAPI (lihat README).`);
    if(j.status === "ambiguous"){
      setBps(j.message || "Ada beberapa wilayah dengan nama itu. Pilih salah satu:");
      const pick = $("bpsPick"); pick.textContent = "";
      j.candidates.forEach((c) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "btn s";
        b.textContent = c.name + (c.province ? ` (${c.province})` : "");
        b.onclick = () => { fillRegion({province:c.province,regency:c.name,kind:c.kind,domain_id:c.domain_id}); loadDemographics(c.domain_id); };
        pick.appendChild(b);
      });
      pick.hidden = false; return;
    }
    if(j.status !== "ok") throw new Error(j.message || "Gagal mengambil data BPS.");
    state.demo = j; renderYears(j); renderDemo();
    setBps(`Data BPS ${yearLabel(j.dataset)} untuk ${j.region.name}.`);
    if(state.score !== null) $("btnCalcScore").click();   // skor ikut diperbarui
  }catch(err){
    if(keepOnFail) ysel.value = String(state.demo.selected_year);
    else{ state.demo = null; renderDemo(); }
    setBps(err.name === "AbortError" ? "Permintaan ke backend melebihi 90 detik. Coba lagi." : err.message,true);
  }finally{ clearTimeout(timer); btn.disabled = false; ysel.disabled = false; }
}
$("btnBps").addEventListener("click",() => loadDemographics());          // tombol utama selalu kembali ke tahun terbaru
$("yearSel").addEventListener("change",() => {
  if(state.demo) loadDemographics(state.demo.region.domain_id, parseInt($("yearSel").value,10));
});
$("ageTarget").addEventListener("change",() => {
  $("ageCustom").hidden = $("ageTarget").value !== "custom";
  renderDemo(); if(state.score !== null) $("btnCalcScore").click();
});
["ageMin","ageMax"].forEach((id) => $(id).addEventListener("input",() => {renderDemo(); if(state.score !== null) $("btnCalcScore").click();}));
["latInput","lonInput"].forEach((id) => $(id).addEventListener("input",() => {
  if(state.demo){state.demo = null; renderDemo(); setBps("Koordinat berubah. Ambil ulang data BPS untuk wilayah baru.");}
  clearTimeout(regionTimer); regionTimer = setTimeout(syncRegion,900);       // tunggu pengguna selesai mengetik
}));
$("radiusInput").addEventListener("input",() => { clearTimeout(regionTimer); regionTimer = setTimeout(syncRegion,400); });   // hanya menyegarkan keterangan jangkauan
$("regProv").addEventListener("input",() => {              // nama provinsi persis dari daftar BPS -> muat daftar kab/kota-nya
  const p = regionIndex.prov.get($("regProv").value.trim().toLowerCase()); if(p) loadRegencyList(p.id);
  state.regDomain = domainFromInputs();
});
$("regKab").addEventListener("input",() => { state.regDomain = domainFromInputs(); });     // persis nama BPS = kode pasti
$("regKind").addEventListener("input",() => { state.regDomain = domainFromInputs(); });
["regProv","regKab","regKind"].forEach((id) => $(id).addEventListener("input",() => {
  state.regionAuto = false; regionReq++;                    // isian manual menang atas deteksi otomatis yang masih berjalan
  const la = parseFloat($("latInput").value), lo = parseFloat($("lonInput").value);
  if(!Number.isNaN(la) && !Number.isNaN(lo)){ state.regionKey = ptKey(la,lo); regHint(`Diisi manual untuk ${scopeText(la,lo)}.`); }
  if(state.demo){state.demo = null; renderDemo(); setBps("Wilayah diubah. Ambil ulang data BPS.");}
}));

$("btnCalcScore").addEventListener("click",() => {
  const capital = parseFloat($("capitalInput").value) || 0, hpp = parseFloat($("baseCostInput").value) || 0, units = parseFloat($("unitsInput").value) || 0;
  const n = state.competitors.length, d = densityOf(n), lvl = levelOf(d);
  const f = lvl === "Tinggi" ? 1.45 : lvl === "Sedang" ? 1.65 : 1.85;
  const price = {min:Math.round(hpp*1.25),optimal:Math.round(hpp*f),max:Math.round(hpp*(f+.35))};
  const monthlyProfit = (price.optimal - hpp) * units;
  const payback = monthlyProfit > 0 ? capital / monthlyProfit : null;
  const penalty = Math.min(50,Math.round(d*4));
  const pb = payback === null ? -15 : payback <= 6 ? 15 : payback <= 12 ? 8 : payback <= 24 ? 0 : -10;
  let dAdj = 0, dInfo = null;
  if(state.demo){const t = targetRange(), sg2 = D.segmentStats(state.demo,t.lo,t.hi); dAdj = D.scoreAdjust(sg2.count); dInfo = {label:t.label,count:sg2.count,share:+sg2.share.toFixed(1),adjustment:dAdj};}
  const score = Math.max(5,Math.min(98,70 - penalty + pb + dAdj));
  const pbText = payback === null ? "–" : payback > 60 ? ">60 bln" : payback.toFixed(1) + " bln";
  state.score = score; state.priceRange = price;
  state.metrics = {competitors:n,density_per_km2:+d.toFixed(2),competition_level:lvl,payback_months:payback===null?null:+payback.toFixed(1),
    score_breakdown:{base:70,competition_penalty:-penalty,payback_adjustment:pb,demographic_adjustment:dInfo ? dAdj : null},demographic_target:dInfo};
  updateMarketKpis();
  $("kpiScore").textContent = `${score} / 100`; $("meter").style.width = score + "%";
  $("kpiPriceRange").textContent = idr(price.optimal);
  $("kpiPayback").textContent = pbText;
  const sg = (v) => (v >= 0 ? "+" : "−") + Math.abs(v);
  const bd = $("scoreBreakdown"); bd.style.display = "block";
  bd.innerHTML = `<div><span>Nilai dasar</span><span>70</span></div>
    <div><span>Persaingan (${d.toFixed(1)} toko/km²)</span><span>${sg(-penalty)}</span></div>
    <div><span>Balik modal (${pbText})</span><span>${sg(pb)}</span></div>
    ${dInfo ? `<div><span>Pasar demografi (${esc(dInfo.label)}: ${D.fmtCount(dInfo.count)} jiwa)</span><span>${sg(dAdj)}</span></div>` : ""}
    <div class="tot"><span>Skor akhir</span><span>${score}</span></div>
    <span class="note">Rentang harga: ${idr(price.min)} – ${idr(price.max)}. Balik modal = modal ÷ laba kotor per bulan, belum termasuk biaya tetap seperti sewa dan gaji.${dInfo ? " Penyesuaian demografi memakai ambang sederhana atas jumlah penduduk target di kabupaten/kota (≥1 jt: +8, ≥300 rb: +5, ≥100 rb: +2, ≥30 rb: 0, di bawahnya −5)." : ""}${n >= 100 ? " Data dibatasi 100 titik, jumlah kompetitor sebenarnya bisa lebih banyak." : ""}</span>`;
  setStatus(`Skor peluang ${score}/100 · persaingan ${lvl.toLowerCase()} · harga rekomendasi ${idr(price.optimal)}.`);
});

$("btnRunAgents").addEventListener("click",() => {
  if(state.score === null) $("btnCalcScore").click();
  const dm = state.metrics.demographic_target;
  const demoLine = state.demo && dm ? ` Demografi BPS ${esc(yearLabel(state.demo.dataset))} (${esc(state.demo.region.name)}): ${D.fmtCount(state.demo.total)} penduduk; target ${esc(dm.label)} ${D.fmtCount(dm.count)} jiwa (${dm.share.toLocaleString("id-ID")}%).` : "";
  state.agentSteps = [
    {agent:"1. Planner",output:`Target area (${state.lat.toFixed(4)}, ${state.lon.toFixed(4)}) radius ${state.radius} m.`},
    {agent:"2. Market & Spatial",output:`Ditemukan ${state.competitors.length} kompetitor dari OpenStreetMap (${state.metrics.density_per_km2}/km², persaingan ${state.metrics.competition_level.toLowerCase()}).${demoLine}`},
    {agent:"3. Pricing Synthesizer",output:`Skor peluang ${state.score}/100; harga rekomendasi ${idr(state.priceRange.optimal)}, balik modal ${state.metrics.payback_months ?? "tidak tercapai"} bulan.`},
    {agent:"4. Drafter",output:"Rencana siap diverifikasi pada tahap persetujuan manusia."}
  ];
  $("agentLog").innerHTML = state.agentSteps.map((s) => `<div class="agent"><b>${s.agent}:</b> ${s.output}</div>`).join("");
  updateJson();
});

function updateJson(){
  $("jsonOutput").textContent = JSON.stringify({
    timestamp:new Date().toISOString(),mode:"100%_LIVE_ONLY",
    location:{query:$("locationQuery").value.trim(),resolved_name:state.locationLabel,area_hint:state.areaHint,lat:state.lat,lon:state.lon,radius_m:state.radius},
    live_competitor_count:state.competitors.length,market:state.metrics||null,
    demographics:state.demo ? {source:"BPS",attribution:state.demo.attribution,region:state.demo.region,dataset:state.demo.dataset,total_population:state.demo.total,sex:state.demo.sex,age_groups:state.demo.groups.map((g) => ({label:g.label,lo:g.lo,hi:g.hi,value:g.value})),warnings:state.demo.warnings} : null,
    competitors:state.competitors.map((c) => {const l = gmaps(c);return {osm_id:c.osmId,osm_type:c.osmType,name:c.name,address:c.address||null,lat:c.lat,lon:c.lon,google_maps_place_url:l.smart,google_maps_pin_url:l.pin};}),
    opportunity_score:state.score,recommended_price_idr:state.priceRange,agents:state.agentSteps,
    human_in_the_loop:{status:state.hitlDecision,notes:$("hitlNotes").value.trim()}
  },null,2);
}
function decide(code,msg){
  state.hitlDecision = code;
  if(!state.agentSteps.length) $("btnRunAgents").click();
  updateJson(); setStatus(msg);
}
$("btnApprove").onclick = () => decide("APPROVED","Rencana disetujui (APPROVED).");
$("btnReject").onclick = () => decide("REJECTED_FOR_REVISION","Rencana ditolak, perlu revisi (REJECTED_FOR_REVISION).");

/* ---- isi wilayah untuk titik awal saat halaman dibuka, dan coba lagi saat koneksi kembali ---- */
if(navigator.onLine){ loadProvinceList(); syncRegion(); }
addEventListener("online",() => { if(!state.regionKey && !$("regKab").value.trim()) syncRegion(); });

/* ---- PWA ---- */
if("serviceWorker" in navigator) addEventListener("load",() => navigator.serviceWorker.register("sw.js").catch(() => {}));
let installEvt = null;
addEventListener("beforeinstallprompt",(e) => {e.preventDefault(); installEvt = e; $("btnInstall").hidden = false;});
$("btnInstall").onclick = async () => {if(!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("btnInstall").hidden = true;};
addEventListener("appinstalled",() => {$("btnInstall").hidden = true;});
const syncNet = () => {$("offlineBar").hidden = navigator.onLine;};
addEventListener("online",syncNet); addEventListener("offline",syncNet); syncNet();
