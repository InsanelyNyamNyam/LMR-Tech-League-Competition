/* Nalara shell: login (tampilan saja), onboarding, navigasi, tema, laporan. */
(() => {
"use strict";
const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
const S = {
  g(k, d) { try { const v = localStorage.getItem("mp_" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  s(k, v) { try { localStorage.setItem("mp_" + k, JSON.stringify(v)); return true; } catch { return false; } },
  x(k) { try { localStorage.removeItem("mp_" + k); } catch {} },
};
const ico = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const NAV = [["beranda", "Beranda", "Beranda", '<path d="M3 11l9-8 9 8v10H3z"/>'], ["analisis", "Analisis kompetitor", "Analisis", '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'],
  ["wawasan", "Wawasan pasar", "Wawasan", '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'], ["laporan", "Laporan", "Laporan", '<path d="M6 3h9l4 4v14H6z"/>'],
  ["performa", "Performa bisnis", "Performa", '<path d="M3 17l6-6 4 4 8-8"/>'],
  ["inventaris", "Inventaris", "Stok", '<path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/>'],
  ["harga", "List produk", "Produk", '<path d="M20 12l-8 8-8-8V4h8l8 8z"/>'],
  ["strategi", "Strategi AI", "Strategi", '<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>'], ["nara", "Nara AI", "Nara", '<path d="M4 5h16v11H9l-5 4z"/>'], ["akun", "Akun", "Akun", '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>']];
const LBL = Object.fromEntries(NAV.map((n) => [n[0], n[1]]));
const LOGO = '<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#101828" stroke="#344054"/><circle cx="16" cy="16" r="9" fill="none" stroke="#22D3EE" stroke-width="2.4"/><circle cx="16" cy="16" r="3.2" fill="#0F766E"/></svg>Nalara';
["logoA", "logoO", "logoS", "logoT"].forEach((id) => { const el = $(id); if (el) el.innerHTML = LOGO; });
$("sideNav").innerHTML = NAV.map((n) => `<a href="#/${n[0]}" data-nav="${n[0]}">${ico(n[3])}${n[1]}</a>`).join("");

const MOBILE_MAIN = ["beranda", "analisis", "laporan", "nara", "akun"];
const mobileLinks = NAV.filter((n) => MOBILE_MAIN.includes(n[0])).map((n) => `<a href="#/${n[0]}" data-nav="${n[0]}">${ico(n[3])}${n[2]}</a>`).join("");
const moreBtn = `<button type="button" id="bNavMore" aria-expanded="false" aria-controls="sideDrawer">${ico('<path d="M4 6h16M4 12h16M4 18h16"/>')}<span>Menu</span></button>`;
$("bNav").innerHTML = mobileLinks + moreBtn;

const sideDrawer = $("sideDrawer"), sideBackdrop = $("sideBackdrop");
function toggleDrawer(open) {
  if (!sideDrawer || !sideBackdrop) return;
  const isOpen = open ?? !sideDrawer.classList.contains("open");
  sideDrawer.classList.toggle("open", isOpen);
  sideBackdrop.hidden = !isOpen;
  const btn = $("bNavMore");
  if (btn) btn.setAttribute("aria-expanded", String(isOpen));
}
$("bNavMore")?.addEventListener("click", () => toggleDrawer());
sideBackdrop?.addEventListener("click", () => toggleDrawer(false));
$("sideNav").addEventListener("click", (e) => { if (e.target.closest("a")) toggleDrawer(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleDrawer(false); });

const fmtN = (n) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const fdate = (iso) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
const ini = (n) => (n || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const first = (n) => (n || "").trim().split(/\s+/)[0] || "";
const nameFromMail = (m) => m.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const dist = (a, b, c, d) => { const R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const fmtRad = (m) => { const n = Number(m) || 1000; return n >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)} km` : `${n} m`; };
const user = () => S.g("user", null), biz = () => S.g("biz", null), reps = () => S.g("reps", []);

const mq = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const t = S.g("theme", "system"), dark = t === "dark" || (t === "system" && mq.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  q('meta[name="theme-color"]').content = dark ? "#0B1220" : "#101828";
  $("thBtn").setAttribute("aria-label", dark ? "Ganti ke mode terang" : "Ganti ke mode gelap");
  qa("[data-th]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.th === t)));
}
const setTheme = (t) => { S.s("theme", t); applyTheme(); };
mq.addEventListener("change", applyTheme);
$("thBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
qa("[data-th]").forEach((b) => { b.onclick = () => setTheme(b.dataset.th); });

let tt;
function toast(m, bad) { const t = $("toast"); t.textContent = m; t.className = "show" + (bad ? " bad" : ""); clearTimeout(tt); tt = setTimeout(() => { t.className = ""; }, 3800); }
function ask(title, text, ok) {
  return new Promise((res) => { const d = $("dlgC"); $("dlgT").textContent = title; $("dlgP").textContent = text; $("dlgOk").textContent = ok; d.returnValue = ""; d.onclose = () => res(d.returnValue === "ok"); d.showModal(); });
}

window.MPUI = { ask, toast, drawer: toggleDrawer }; // dipakai juga oleh nalara.js

function closeMenus() { qa(".menu").forEach((m) => { m.hidden = true; }); qa(".mwrap > button").forEach((b) => b.setAttribute("aria-expanded", "false")); }
function wireMenu(btn, menu) { btn.addEventListener("click", (e) => { e.stopPropagation(); const open = menu.hidden; closeMenus(); if (open) { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); } }); }
wireMenu($("pBtn"), $("pMenu")); wireMenu($("bellBtn"), $("bellMenu"));
document.addEventListener("click", (e) => { if (!e.target.closest(".mwrap")) closeMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const o = qa(".menu").find((m) => !m.hidden); if (o) { closeMenus(); o.previousElementSibling.focus(); } } });
$("pMenu").addEventListener("click", (e) => { if (e.target.closest("a")) closeMenus(); });

function setAv(el, u) { const p = S.g("photo", null); el.textContent = ""; if (p) { const i = document.createElement("img"); i.src = p; i.alt = ""; el.appendChild(i); } else el.textContent = ini(u.name); }
function chrome() {
  const u = user() || {}, b = biz() || {};
  ["avTop", "avMenu", "avAcc"].forEach((id) => setAv($(id), u));
  $("pNameTop").textContent = first(u.name); $("pmName").textContent = u.name || ""; $("pmMail").textContent = u.email || "";
  $("pBtn").setAttribute("aria-label", "Menu profil " + (u.name || ""));
  $("sideBiz").innerHTML = `<b>${esc(b.name || "")}</b>${esc(b.catLabel || "")}`;
}

function authMode(m) {
  const su = m === "daftar";
  qa("#authForm .su").forEach((e) => { e.hidden = !su; }); qa("#authForm .li").forEach((e) => { e.hidden = su; });
  $("authT").textContent = su ? "Buat akun Nalara" : "Masuk ke Nalara";
  $("authS").className = "muted"; $("authS").innerHTML = su ? 'Sudah punya akun? <a href="#/masuk">Masuk</a>' : 'Belum punya akun? <a href="#/daftar">Buat akun</a>';
  $("authGo").textContent = su ? "Buat akun" : "Masuk"; $("a_pw").autocomplete = su ? "new-password" : "current-password";
  clearErr($("authForm"));
}
function bad(id, msg) {
  const el = $(id); el.setAttribute("aria-invalid", "true");
  const host = el.closest(".pw") || el.closest("label") || el; let e = host.nextElementSibling;
  if (!e || !e.classList.contains("fe")) { e = document.createElement("div"); e.className = "fe"; e.setAttribute("role", "alert"); host.after(e); }
  e.textContent = msg;
}
function clearErr(root) { qa(".fe", root).forEach((e) => { if (!e.id) e.remove(); else e.textContent = ""; }); qa("[aria-invalid]", root).forEach((e) => e.removeAttribute("aria-invalid")); }
function login(u) { S.s("user", u); location.hash = biz() ? "#/beranda" : "#/mulai"; if (location.hash === "#/beranda" || location.hash === "#/mulai") route(); }
$("authForm").addEventListener("submit", (e) => {
  e.preventDefault(); clearErr($("authForm"));
  const su = !$("a_name").closest(".su").hidden, mail = $("a_mail").value.trim(); let f = null;
  const chk = (ok, id, m) => { if (!ok) { bad(id, m); f = f || id; } };
  if (su) chk($("a_name").value.trim(), "a_name", "Isi nama lengkap.");
  chk(/^\S+@\S+\.\S+$/.test(mail), "a_mail", "Isi email yang valid, misalnya nama@usaha.id.");
  chk($("a_pw").value.length >= (su ? 8 : 1), "a_pw", su ? "Kata sandi minimal 8 karakter." : "Isi kata sandi.");
  if (su) { chk($("a_pw2").value === $("a_pw").value, "a_pw2", "Kata sandi tidak sama."); chk($("a_terms").checked, "a_terms", "Centang persetujuan untuk melanjutkan."); }
  if (f) { $(f).focus(); return; }
  login({ name: su ? $("a_name").value.trim() : nameFromMail(mail), email: mail });
});
$("authG").onclick = () => login({ name: "Pengguna Google", email: "pengguna@contoh.id" });
$("pwTog").onclick = () => { const p = $("a_pw"), show = p.type === "password"; p.type = show ? "text" : "password"; $("pwTog").setAttribute("aria-pressed", String(show)); $("pwTog").setAttribute("aria-label", show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"); };
function logout() { S.x("user"); location.hash = "#/masuk"; route(); }
const confirmLogout = () => ask("Keluar dari Nalara?", "Profil usaha dan laporan tetap tersimpan di perangkat ini.", "Keluar").then((ok) => ok && logout());
$("mLogout").onclick = () => { closeMenus(); confirmLogout(); }; $("aLogout").onclick = confirmLogout;
$("aReset").onclick = () => ask("Hapus semua data di perangkat ini?", "Profil usaha, laporan, dan pengaturan akan dihapus. Tindakan ini tidak bisa dibatalkan.", "Hapus data").then((ok) => { if (ok) { ["user", "biz", "reps", "photo", "nt", "form_peluang", "tour", "products", "ai_strategy", "history", "chat"].forEach(S.x); ["nl_sales_v2", "nl_inv_v2", "nl_dec_v2"].forEach((k) => localStorage.removeItem(k)); toast("Data di perangkat ini sudah dihapus."); logout(); } });

const TYPES = ["Toko fisik", "Online", "Keduanya"];
$("o_cat").innerHTML = $("categorySelect").innerHTML;
$("o_aud").innerHTML = Object.entries(MPDemo.PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join("");
$("o_type").innerHTML = TYPES.map((t, i) => `<label class="chk" style="margin-right:14px"><input type="radio" name="o_t" value="${t}" ${i ? "" : "checked"}> ${t}</label>`).join("");
let step = 1, editing = false, omap;
const OB = ["name", "desc", "addr", "lat", "lon", "price", "size", "aud", "prods", "notes"];
function fillOb(b) {
  OB.forEach((k) => { if (b[k] != null) $("o_" + k).value = b[k]; });
  if (b.cat) $("o_cat").value = b.cat; if (!b.aud) $("o_aud").value = "15-64";
  const r = q(`input[name=o_t][value="${b.type || TYPES[0]}"]`); if (r) r.checked = true;
  $("o_search").value = ""; $("o_locerr").textContent = "";
}
function readOb() {
  const b = {}; OB.forEach((k) => { b[k] = $("o_" + k).value.trim(); });
  b.cat = $("o_cat").value; b.catLabel = $("o_cat").selectedOptions[0].textContent; b.type = q("input[name=o_t]:checked").value;
  b.city = (S.g("biz", {}).addr === b.addr && S.g("biz", {}).city) || b.addr.split(",").slice(-3, -2).join("").trim() || ""; return b;
}
function obStart() { const b = biz(); editing = !!b; fillOb(b || {}); step = 1; obShow(1); $("obSave").textContent = editing ? "Mengubah profil usaha" : "Tersimpan di perangkat ini"; }
function obShow(n) {
  step = n; qa(".obb").forEach((s) => { s.hidden = +s.dataset.s !== n; });
  qa("#stp li").forEach((li, i) => { li.classList.toggle("done", i + 1 < n); if (i + 1 === n && n <= 4) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); li.firstChild.textContent = i + 1 < n ? "✓" : String(i + 1); });
  if (n === 2) obMap(); if (n === 4) obSummary(); window.scrollTo(0, 0);
}
function obMap() {
  const la = parseFloat($("o_lat").value), lo = parseFloat($("o_lon").value), ok = !isNaN(la) && !isNaN(lo);
  const cLat = ok ? la : -8.65, cLon = ok ? lo : 115.21;
  if (!omap && window.MPMapAdapter) {
    omap = window.MPMapAdapter.create("omap", {
      lat: cLat,
      lon: cLon,
      zoom: ok ? 15 : 11,
      radius: 200,
      onMapClick: (lat, lon) => pin(lat, lon, false)
    });
  }
  setTimeout(() => omap?.invalidateSize(), 60);
  if (ok) {
    omap?.setView(la, lo, 15);
    omap?.setMarkers([{ lat: la, lon: lo, title: "Lokasi usaha", color: "#22D3EE" }]);
  } else {
    omap?.clearMarkers();
  }
}
function pin(la, lo, zoom) {
  $("o_lat").value = la.toFixed(6);
  $("o_lon").value = lo.toFixed(6);
  omap?.setView(la, lo, zoom ? 16 : undefined);
  omap?.setMarkers([{ lat: la, lon: lo, title: "Lokasi usaha", color: "#22D3EE" }]);
  $("o_locerr").textContent = "";
}
["o_lat", "o_lon"].forEach((id) => $(id).addEventListener("change", obMap));
$("o_find").onclick = async () => {
  const t = $("o_search").value.trim(); if (!t) return;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=id&limit=1&accept-language=id&q=${encodeURIComponent(t)}`);
    const d = await r.json(); if (!d.length) throw new Error("Lokasi tidak ditemukan. Coba nama jalan atau kelurahan.");
    pin(+d[0].lat, +d[0].lon, true); $("o_addr").value = d[0].display_name;
  } catch (e) { $("o_locerr").textContent = /tidak ditemukan/.test(e.message) ? e.message : "Pencarian gagal. Periksa koneksi internet lalu coba lagi."; }
};
$("o_geo").onclick = () => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => pin(p.coords.latitude, p.coords.longitude, true), () => { $("o_locerr").textContent = "Lokasi tidak bisa dibaca. Izinkan akses lokasi atau klik peta."; }) : ($("o_locerr").textContent = "Peramban ini tidak mendukung lokasi.");
function obValid(n) {
  clearErr($("onb"));
  if (n === 1 && !$("o_name").value.trim()) { bad("o_name", "Isi nama usaha."); $("o_name").focus(); return false; }
  if (n === 2) { const la = parseFloat($("o_lat").value), lo = parseFloat($("o_lon").value);
    if (isNaN(la) || isNaN(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) { $("o_locerr").textContent = "Pilih lokasi: cari alamat, klik peta, atau isi latitude dan longitude."; return false; }
    if (!$("o_addr").value.trim()) $("o_addr").value = `${la.toFixed(5)}, ${lo.toFixed(5)}`; }
  return true;
}
qa("[data-next]").forEach((b) => { b.onclick = () => obValid(step) && obShow(step + 1); });
qa("[data-prev]").forEach((b) => { b.onclick = () => obShow(step - 1); });
function obSummary() {
  const b = readOb(), rows = [["Nama usaha", b.name, 1], ["Jenis usaha", b.catLabel + " · " + b.type, 1], ["Alamat", b.addr, 2], ["Koordinat", `${b.lat}, ${b.lon}`, 2], ["Harga jual", b.price, 3], ["Skala", b.size, 3], ["Target usia", MPDemo.PRESETS[b.aud].label, 3], ["Produk utama", b.prods || "–", 3]];
  $("o_sum").innerHTML = rows.map(([a, v, s]) => `<dt>${a}</dt><dd>${esc(v)} <button class="btn s" type="button" data-goto="${s}">Ubah</button></dd>`).join("");
}
$("o_sum").addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) obShow(+g.dataset.goto); });
$("o_done").onclick = () => {
  S.s("biz", readOb()); applied = "";
  if (editing) { toast("Profil usaha diperbarui."); location.hash = "#/akun"; } else { $("o_wel").textContent = "Selamat datang, " + first((user() || {}).name) + "!"; obShow(5); }
};

let applied = "";
function applyBiz() {
  const b = biz(); if (!b) return; const sig = JSON.stringify([b.lat, b.lon, b.cat, b.aud]); if (sig === applied) return; applied = sig;
  if ($("locationQuery")) $("locationQuery").value = b.addr || "";
  if (b.cat && $("categorySelect")) $("categorySelect").value = b.cat;
  const la = parseFloat(b.lat), lo = parseFloat(b.lon);
  if (!Number.isNaN(la) && !Number.isNaN(lo)) {
    state.lat = la; state.lon = lo;
    map?.setView(state.lat, state.lon, 15);
    map?.setRadius(state.radius);
    state.regionKey = null;
    syncRegion();
  }
  state.demo = null; renderDemo();
  if (b.aud && $("ageTarget")) {
    $("ageTarget").value = b.aud;
    $("ageTarget").dispatchEvent(new Event("change"));
  }
}

/* Tombol "Titik toko" di halaman Analisis kompetitor */
$("btnGoStore")?.addEventListener("click", () => {
  const b = biz();
  const la = parseFloat(b?.lat), lo = parseFloat(b?.lon);
  if (Number.isNaN(la) || Number.isNaN(lo)) {
    return toast("Titik toko belum diatur di profil usaha.", true);
  }
  if ($("locationQuery") && b?.addr) $("locationQuery").value = b.addr;
  state.lat = la;
  state.lon = lo;
  map?.setView(la, lo, 15);
  map?.setRadius(state.radius);
  state.regionKey = null;
  syncRegion?.();
  toast("Peta dipindahkan ke titik toko.");
});

/* Tombol opsional switch manual ke Leaflet fallback jika ada */
qa("[data-map-fallback]").forEach((btn) => {
  btn.addEventListener("click", () => {
    window.MPMapAdapter?.fallbackToLeaflet?.();
    toast("Beralih ke peta alternatif (World Street Map).");
  });
});

const greet = () => { const h = new Date().getHours(); return h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam"; };
const stripHtml = (items) => items.map(([a, b, c]) => `<div><small>${esc(a)}</small><b>${esc(b)}</b><small>${esc(c || "")}</small></div>`).join("");
let hm;
function renderHome() {
  const b = biz(), u = user(), list = reps(), last = list[0];
  $("hHello").textContent = `${greet()}, ${first(u.name)}`;
  $("hSub").textContent = `${b.name}, ${b.catLabel.toLowerCase()}. ${b.addr}. Target pembeli: ${MPDemo.PRESETS[b.aud].label.toLowerCase()}.`;
  $("hEmpty").hidden = !!last; $("hStrip").hidden = !last;
  if (last) $("hStrip").innerHTML = stripHtml([["Kompetitor ditemukan", String(last.n), `dalam radius ${fmtRad(last.radius)}`], ["Kepadatan", last.density == null ? "–" : fmtN(last.density) + "/km²", last.level ? "persaingan " + last.level.toLowerCase() : ""],
    ["Skor peluang", last.score == null ? "–" : last.score + " / 100", fdate(last.at)], ["Penduduk target", last.target ? MPDemo.fmtCount(last.target.count) : "–", last.demo ? `${last.demo.region}, ${last.demo.year}` : "data BPS belum diambil"]]);
  $("hHist").innerHTML = (list.slice(0, 3).map((r) => `<li><span><b>${esc(r.cat)}, ${fmtRad(r.radius)}</b><br><span class="muted">${fdate(r.at)}</span></span><span class="muted">Skor ${r.score ?? "–"}</span></li>`).join("") || '<li class="muted">Belum ada analisis.</li>') + (list.length ? '<li><a href="#/laporan">Lihat semua laporan</a></li>' : "");
  $("hComp").innerHTML = (last && last.comps.length ? last.comps.slice(0, 3).map((c) => `<li><b>${esc(c.name)}</b><span class="muted">${Math.round(dist(+b.lat, +b.lon, c.lat, c.lon))} m</span></li>`).join("") : '<li class="muted">Belum ada kompetitor yang tersimpan.</li>');

  const cLat = +b.lat, cLon = +b.lon, r = last ? last.radius : 1000;
  if (!hm && window.MPMapAdapter) {
    hm = window.MPMapAdapter.create("hmap", { lat: cLat, lon: cLon, zoom: 14, radius: r, scrollWheelZoom: false });
    window.marketPilotHomeMap = hm;
  }
  hm?.invalidateSize();
  hm?.setView(cLat, cLon, 14);
  hm?.setRadius(r);
  const compMarkers = ((last && last.comps) || []).map((p) => ({
    lat: p.lat,
    lon: p.lon,
    title: p.name,
    color: "#F79009",
    popupHtml: `<b>${esc(p.name)}</b><br><span style="font-size:.78rem;color:#5b6a64">${Math.round(dist(cLat, cLon, p.lat, p.lon))} m</span>`
  }));
  compMarkers.push({ lat: cLat, lon: cLon, title: b.name || "Lokasi usaha", color: "#22D3EE" });
  hm?.setMarkers(compMarkers);
}
function enterTool() {
  applyBiz();
  window.MPOpportunity?.refreshProductSummary?.();
  map?.invalidateSize();
  drawRadar();
}
function saveReport() {
  if (!state.competitors.length && state.score === null) return toast("Pindai kompetitor dulu, baru simpan laporan.", true);
  if (state.score === null) window.MPOpportunity?.calcOpportunity?.();
  const m = state.metrics || {}, r = { id: Date.now(), at: new Date().toISOString(), loc: $("locationQuery").value.trim() || "Titik terpilih", lat: state.lat, lon: state.lon, radius: state.radius,
    cat: $("categorySelect").selectedOptions[0].textContent, n: state.competitors.length, density: m.density_per_km2 ?? null, level: m.competition_level ?? null, score: state.score, price: state.priceRange, payback: m.payback_months ?? null, target: m.demographic_target || null,
    demo: state.demo ? { region: state.demo.region.name, year: state.demo.dataset.year, total: state.demo.total, groups: state.demo.groups.map((g) => ({ label: g.label, lo: g.lo, hi: g.hi, value: g.value })) } : null,
    comps: state.competitors.slice(0, 100).map((c) => ({ name: c.name, lat: c.lat, lon: c.lon, addr: c.address })) };
  const list = [r, ...reps()].slice(0, 20);
  toast(S.s("reps", list) ? "Laporan disimpan. Buka lewat menu Laporan." : "Penyimpanan penuh. Hapus laporan lama dulu.", !S.g("reps", []).length);
}
qa("#btnSaveRep").forEach((btn) => { btn.onclick = saveReport; });

/* wawasan */
$("wAge").innerHTML = $("o_aud").innerHTML;
$("wAge").onchange = () => { $("ageTarget").value = $("wAge").value; $("ageTarget").dispatchEvent(new Event("change")); renderInsights(); };
$("wLoad").onclick = async () => { applyBiz(); $("wLoad").disabled = true; await loadDemographics(); $("wLoad").disabled = false; $("wStatus").textContent = $("bpsStatus").textContent; $("wStatus").classList.toggle("bad", $("bpsStatus").classList.contains("bad")); renderInsights(); };
function barRow(label, value, max, inside, text) {
  const row = document.createElement("div"); row.className = "br" + (inside ? " in" : ""); row.setAttribute("role", "listitem");
  const l = document.createElement("span"); l.className = "bl"; l.textContent = label; const bt = document.createElement("span"); bt.className = "bt"; const i = document.createElement("i"); i.style.width = (max ? value / max * 100 : 0) + "%"; bt.appendChild(i);
  const v = document.createElement("span"); v.className = "bv"; v.textContent = text; row.append(l, bt, v); return row;
}
function renderInsights() {
  applyBiz(); const d = state.demo, n = state.competitors.length; $("wAge").value = $("ageTarget").value;
  $("wSub").textContent = d ? `${d.region.name}, data BPS tahun ${d.dataset.year}` : "Wilayah usahamu";
  const cachedComps = state.competitors.length ? state.competitors : (reps()[0]?.comps || []);
  $("wEmpty").hidden = !!(d || n || cachedComps.length); $("wOut").hidden = !d; $("wDirP").hidden = !n;
  const ins = [];
  if (d) {
    const t = targetRange(), s = MPDemo.segmentStats(d, t.lo, t.hi), pr = MPDemo.segmentStats(d, 15, 64), dep = MPDemo.dependencyRatio(d);
    $("wStrip").innerHTML = stripHtml([["Total penduduk", MPDemo.fmtCount(d.total), d.region.name], ["Penduduk target", `${MPDemo.fmtCount(s.count)} (${s.share.toFixed(0)}%)`, t.label], ["Usia produktif (15–64)", pr.share.toFixed(0) + "%", "dari total penduduk"], ["Rasio ketergantungan", dep === null ? "–" : dep.toFixed(0), "per 100 penduduk usia produktif"]]);
    const bars = $("wBars"); bars.textContent = ""; const max = Math.max(...d.groups.map((g) => g.value), 1);
    d.groups.forEach((g) => bars.appendChild(barRow(g.label, g.value, max, g.lo <= t.hi && (g.hi === null ? Infinity : g.hi) >= t.lo, MPDemo.fmtCount(g.value))));
    $("wSrc").textContent = `Sumber: BPS, “${d.dataset.title}”, tahun ${d.dataset.year}${d.dataset.is_projection ? " (proyeksi)" : ""}. Batang berwarna = target usia.`;
    ins.push(["", "Fakta · BPS", `Penduduk ${d.region.name} sekitar ${MPDemo.fmtCount(d.total)} jiwa; ${MPDemo.fmtCount(s.count)} (${s.share.toFixed(0)}%) berada di target usia ${t.label.toLowerCase()}.`]);
    if (d.sex) ins.push(["", "Fakta · BPS", `Rasio jenis kelamin ${d.sex.ratio.toLocaleString("id-ID")} laki-laki per 100 perempuan.`]);
  }
  let lvl = null;
  if (n) {
    const dens = densityOf(n); lvl = levelOf(dens);
    ins.push(["e", "Estimasi", `Kepadatan ${fmtN(dens)} tempat per km² (persaingan ${lvl.toLowerCase()}) dari ${n} tempat OpenStreetMap dalam radius ${fmtRad(state.radius)}. OSM bisa belum lengkap.`]);
    const c = { Utara: 0, Timur: 0, Selatan: 0, Barat: 0 };
    state.competitors.forEach((p) => { const dy = p.lat - state.lat, dx = p.lon - state.lon; c[Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? "Utara" : "Selatan") : (dx > 0 ? "Timur" : "Barat")]++; });
    const mx = Math.max(...Object.values(c)), box = $("wDir"); box.textContent = ""; Object.entries(c).forEach(([k, v]) => box.appendChild(barRow(k, v, mx, v === Math.min(...Object.values(c)), String(v))));
    const sparse = Object.entries(c).sort((a, b) => a[1] - b[1])[0]; $("wDirT").textContent = `Arah paling sepi: ${sparse[0]} (${sparse[1]} dari ${n} kompetitor). Jadikan titik awal survei lapangan, bukan kesimpulan.`;
  }
  if (d || n) {
    const tips = []; if (lvl) tips.push(lvl === "Tinggi" ? "Persaingan tinggi: cari titik lain atau bedakan produk dan harga." : lvl === "Sedang" ? "Persaingan sedang: pasar masih bisa dimasuki bila produkmu punya pembeda jelas." : "Persaingan rendah: pastikan permintaannya memang ada.");
    if (d) { const t = targetRange(), s = MPDemo.segmentStats(d, t.lo, t.hi); tips.push(s.count < 30000 ? "Penduduk target di wilayah ini kecil. Pertimbangkan wilayah atau segmen usia lain." : "Penduduk target cukup besar untuk menopang usaha lokal."); }
    tips.push("Survei lapangan dulu sebelum memutuskan."); ins.push(["r", "Rekomendasi otomatis (berbasis aturan)", tips.join(" ")]);
  }
  $("wIns").innerHTML = ins.map(([c, t, x], i) => `<div class="ins" ${i ? "" : 'style="border-top:0"'}><span class="tag ${c}">${esc(t)}</span><p>${esc(x)}</p></div>`).join("");

  if ($("wCompP")) $("wCompP").hidden = !cachedComps.length;
  if ($("wCompList") && cachedComps.length) {
    const b = biz();
    if ($("wCompSub")) $("wCompSub").textContent = `${cachedComps.length} tempat dari cache pindai terakhir.`;
    $("wCompList").innerHTML = cachedComps.map((c) => {
      const m = b && !Number.isNaN(+b.lat) && !Number.isNaN(+b.lon) ? `${Math.round(dist(+b.lat, +b.lon, c.lat, c.lon))} m` : "";
      return `<li><b>${esc(c.name)}</b>${m ? `<span class="muted">${m}</span>` : ""}</li>`;
    }).join("");
  }
}

/* laporan */
let repQ = "", openId = null; const sel = [];
const metric = (r) => [["Kompetitor", r.n], ["Kepadatan (/km²)", r.density], ["Skor peluang", r.score], ["Penduduk target", r.target ? r.target.count : null]];
function renderReports() {
  const all = reps(), f = repQ.toLowerCase(), list = all.filter((r) => !f || (r.loc + " " + r.cat).toLowerCase().includes(f));
  $("rEmpty").hidden = all.length > 0; $("rTbl").hidden = !all.length;
  $("rBody").innerHTML = list.map((r) => `<tr><td><input type="checkbox" data-cmp="${r.id}" aria-label="Pilih ${esc(r.loc)} untuk dibandingkan" ${sel.includes(r.id) ? "checked" : ""} style="width:auto;min-height:0"></td><td>${fdate(r.at)}</td><td>${esc(r.loc)}</td><td>${esc(r.cat)}</td><td>${fmtRad(r.radius)}</td><td>${r.n}</td><td>${r.score ?? "–"}</td><td style="white-space:nowrap"><button class="btn s" data-open="${r.id}" type="button">Buka</button> <button class="btn s d" data-del="${r.id}" type="button">Hapus</button></td></tr>`).join("") || `<tr><td colspan="8" class="muted">Tidak ada laporan yang cocok dengan “${esc(repQ)}”.</td></tr>`;
  $("rCmp").textContent = `Bandingkan (${sel.length}/2)`; $("rCmp").disabled = sel.length !== 2; showPrev(); showCmp(false);
}
function showPrev() {
  const r = reps().find((x) => x.id === openId), p = $("prevPnl"); p.hidden = !r; if (!r) return;
  const bars = r.demo ? r.demo.groups.map((g) => `<div class="br" role="listitem"><span class="bl">${esc(g.label)}</span><span class="bt"><i style="width:${g.value / Math.max(...r.demo.groups.map((x) => x.value)) * 100}%"></i></span><span class="bv">${MPDemo.fmtCount(g.value)}</span></div>`).join("") : "";
  p.innerHTML = `<div class="hd"><div><h2 style="font-size:1.2rem">${esc(r.loc)}</h2><p class="muted" style="margin:2px 0 0">${esc(r.cat)}, radius ${fmtRad(r.radius)}, ${fdate(r.at)}</p></div><div class="row np"><button class="btn p" data-pdf type="button">Ekspor PDF</button><button class="btn" data-close type="button">Tutup</button></div></div>
  <div class="strip" style="padding:16px 0">${stripHtml([["Kompetitor", String(r.n)], ["Kepadatan", r.density == null ? "–" : fmtN(r.density) + "/km²", r.level ? "persaingan " + r.level.toLowerCase() : ""], ["Skor peluang", r.score == null ? "–" : r.score + " / 100"], ["Penduduk target", r.target ? MPDemo.fmtCount(r.target.count) : "–", r.target ? r.target.label : ""]])}</div>
  ${r.comps.length ? `<h3>Kompetitor terdekat</h3><div class="tscroll"><table class="tbl"><tr><th>Nama</th><th>Jarak</th></tr>${r.comps.map((c) => ({ ...c, d: dist(r.lat, r.lon, c.lat, c.lon) })).sort((a, b) => a.d - b.d).slice(0, 15).map((c) => `<tr><td>${esc(c.name)}</td><td>${Math.round(c.d)} m</td></tr>`).join("")}</table></div>` : ""}
  ${bars ? `<h3 style="margin-top:16px">Penduduk menurut kelompok umur: ${esc(r.demo.region)}, ${esc(r.demo.year)}</h3><div class="bars" role="list">${bars}</div>` : ""}
  <p class="muted" style="margin-top:16px">Sumber: OpenStreetMap${r.demo ? " dan BPS. Layanan ini menggunakan API Badan Pusat Statistik (BPS). Bukan produk resmi BPS." : "."}</p>`;
}
function showCmp(on) {
  const p = $("cmpPnl"); p.hidden = !on; if (!on) return; const [a, b] = sel.map((id) => reps().find((r) => r.id === id));
  const ma = metric(a), mb = metric(b), dl = (x, y) => (x == null || y == null ? "–" : (y - x > 0 ? "+" : "") + fmtN(y - x));
  p.innerHTML = `<div class="hd"><h2>Perbandingan</h2><button class="btn" data-ccl type="button">Tutup</button></div><div class="tscroll"><table class="tbl"><tr><th></th><th>${esc(a.loc)}<br><span class="muted">${fdate(a.at)}</span></th><th>${esc(b.loc)}<br><span class="muted">${fdate(b.at)}</span></th><th>Selisih (kanan − kiri)</th></tr>${ma.map(([k, v], i) => `<tr><td>${k}</td><td>${v == null ? "–" : fmtN(v)}</td><td>${mb[i][1] == null ? "–" : fmtN(mb[i][1])}</td><td>${dl(v, mb[i][1])}</td></tr>`).join("")}</table></div>`;
}
$("rBody").addEventListener("click", (e) => {
  const o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]"), c = e.target.closest("[data-cmp]");
  if (o) { openId = +o.dataset.open; showPrev(); $("prevPnl").scrollIntoView({ behavior: "smooth" }); }
  if (d) ask("Hapus laporan ini?", "Laporan dihapus dari perangkat ini dan tidak bisa dikembalikan.", "Hapus").then((ok) => { if (ok) { const id = +d.dataset.del; S.s("reps", reps().filter((r) => r.id !== id)); sel.splice(0, sel.length, ...sel.filter((x) => x !== id)); if (openId === id) openId = null; renderReports(); toast("Laporan dihapus."); } });
  if (c) { const id = +c.dataset.cmp; if (c.checked) { sel.push(id); if (sel.length > 2) sel.shift(); } else sel.splice(sel.indexOf(id), 1); renderReports(); }
});
$("rCmp").onclick = () => { showCmp(true); $("cmpPnl").scrollIntoView({ behavior: "smooth" }); };
$("v-laporan").addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) { openId = null; showPrev(); }
  if (e.target.closest("[data-ccl]")) showCmp(false);
  if (e.target.closest("[data-pdf]")) { document.body.classList.add("printing"); print(); }
});
addEventListener("afterprint", () => document.body.classList.remove("printing"));
$("tbq").addEventListener("input", () => { repQ = $("tbq").value.trim(); renderReports(); });
$("tbSearch").addEventListener("submit", (e) => { e.preventDefault(); repQ = $("tbq").value.trim(); if (location.hash === "#/laporan") renderReports(); else location.hash = "#/laporan"; });

/* akun */
const BIZ_ROWS = [["Nama usaha", "name"], ["Jenis usaha", "catLabel"], ["Tipe", "type"], ["Alamat", "addr"], ["Harga jual", "price"], ["Skala", "size"], ["Produk utama", "prods"]];
function renderAccount() {
  const u = user(), b = biz(); $("p_name").value = u.name; $("p_mail").value = u.email; setAv($("avAcc"), u);
  $("a_biz").innerHTML = BIZ_ROWS.map(([l, k]) => `<dt>${l}</dt><dd>${esc(b[k] || "–")}</dd>`).join("") + `<dt>Target usia</dt><dd>${MPDemo.PRESETS[b.aud].label}</dd>`;
  const nt = S.g("nt", { rep: true, bps: false, tip: false }); qa("[data-nt]").forEach((c) => { c.checked = !!nt[c.dataset.nt]; });
  $("s_err").textContent = ""; $("s_new").value = $("s_new2").value = "";
}
qa("[data-nt]").forEach((c) => c.addEventListener("change", () => { S.s("nt", Object.fromEntries(qa("[data-nt]").map((x) => [x.dataset.nt, x.checked]))); toast("Preferensi notifikasi disimpan."); }));
$("p_save").onclick = () => {
  clearErr($("v-akun")); const n = $("p_name").value.trim(), m = $("p_mail").value.trim(); let f = null;
  if (!n) { bad("p_name", "Isi nama lengkap."); f = "p_name"; } if (!/^\S+@\S+\.\S+$/.test(m)) { bad("p_mail", "Isi email yang valid."); f = f || "p_mail"; }
  if (f) return $(f).focus(); S.s("user", { name: n, email: m }); chrome(); toast("Profil disimpan.");
};
$("photoBtn").onclick = () => $("photoIn").click(); $("photoDel").onclick = () => { S.x("photo"); chrome(); toast("Foto dihapus."); };
$("photoIn").onchange = () => {
  const f = $("photoIn").files[0]; if (!f) return; const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { const c = document.createElement("canvas"), s = Math.min(img.width, img.height), z = 160; c.width = c.height = z; c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, z, z); URL.revokeObjectURL(url); S.s("photo", c.toDataURL("image/jpeg", .85)); chrome(); toast("Foto profil diperbarui."); };
  img.onerror = () => toast("File itu bukan gambar yang bisa dibaca.", true); img.src = url; $("photoIn").value = "";
};
$("s_save").onclick = () => {
  const a = $("s_new").value, b = $("s_new2").value; $("s_err").textContent = a.length < 8 ? "Kata sandi baru minimal 8 karakter." : a !== b ? "Kata sandi tidak sama." : "";
  if (!$("s_err").textContent) { toast("Kata sandi valid, tetapi tidak disimpan karena belum ada server akun."); $("s_new").value = $("s_new2").value = ""; }
};

/* ---------- router ---------- */
const VIEW = { beranda: renderHome, analisis: enterTool, wawasan: renderInsights, laporan: renderReports, performa: () => window.Nalara?.onRoute("performa"), inventaris: () => window.Nalara?.onRoute("inventaris"), harga: () => window.Nalara?.onRoute("harga"), strategi: () => window.Nalara?.onRoute("strategi"), nara: () => window.MPAI?.open(), akun: renderAccount };
function route() {
  let r = location.hash.replace(/^#\/?/, "").split("?")[0], u = user(), b = biz();
  if (!u) r = r === "daftar" ? "daftar" : "masuk";
  else if (["", "masuk", "daftar"].includes(r)) r = b ? "beranda" : "mulai";
  else if (!b) r = "mulai"; else if (!LBL[r] && r !== "mulai") r = "beranda";
  if (location.hash !== "#/" + r) history.replaceState(null, "", "#/" + r);
  closeMenus();
  toggleDrawer(false);
  const auth = r === "masuk" || r === "daftar", onb = r === "mulai";
  $("auth").hidden = !auth; $("onb").hidden = !onb; $("app").hidden = auth || onb;
  document.title = (auth ? (r === "daftar" ? "Buat akun" : "Masuk") : onb ? "Atur usaha" : LBL[r]) + " · Nalara";
  if (auth) authMode(r); else if (onb) obStart();
  else {
    qa(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + r));
    qa("[data-nav]").forEach((a) => { if (a.dataset.nav === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    chrome(); VIEW[r](); q("#main").focus({ preventScroll: true });
  }
  window.scrollTo(0, 0);
}
/* ---------- input "Peluang dan harga" tersimpan + peringatan belum disimpan ---------- */
{
  const KEY = "mp_form_peluang";
  const FIELDS = ["capitalInput", "employeeSalaryInput", "variableExtraInput", "targetMarginInput"];
  const values = (sel) => [...document.querySelectorAll(sel)].map((el) => el.value);

  // ---------- Analisis kompetitor: peluang dan harga ----------
  const readPeluang = () => ({
    fields: FIELDS.map((id) => $(id)?.value ?? ""),
    costs: [...document.querySelectorAll("#fixedCostRows .mp-row-cost")].map((row) => [
      row.querySelector(".fixed-cost-name")?.value ?? "",
      row.querySelector(".fixed-cost-amount")?.value ?? "",
    ]),
  });

  function writePeluang(data) {
    const wrap = $("fixedCostRows");
    if (!wrap || !Array.isArray(data?.fields) || !Array.isArray(data?.costs)) return;
    FIELDS.forEach((id, i) => { if ($(id)) $(id).value = data.fields[i] ?? $(id).defaultValue; });
    wrap.querySelectorAll(".mp-row-cost").forEach((row) => row.remove());
    data.costs.forEach(([name, amount]) => {
      $("btnAddFixedCost")?.click();
      const row = wrap.querySelector(".mp-row-cost:last-child");
      if (!row) return;
      row.querySelector(".fixed-cost-name").value = name;
      row.querySelector(".fixed-cost-amount").value = amount;
    });
    $("employeeSalaryInput")?.dispatchEvent(new Event("input")); // perbarui total biaya tetap
  }

  // ---------- Apa saja yang dianggap belum disimpan ----------
  let savedInputs, savedComps = state.competitors, savedDemo = state.demo;
  const scanDirty = () =>
    (state.competitors !== savedComps && state.competitors.length > 0) ||
    (state.demo !== savedDemo && !!state.demo);
  const analisisDirty = () =>
    scanDirty() || (savedInputs !== undefined && JSON.stringify(readPeluang()) !== savedInputs);
  const viewDirty = (id) => {
    const el = $(id);
    return !!el && (el.dataset.draft === "1" || [...el.querySelectorAll("input:not([type=search])")].some((i) => i.value !== i.defaultValue));
  };
  const pages = {
    analisis: analisisDirty,
    harga: () => viewDirty("v-harga"),
    inventaris: () => viewDirty("v-inventaris"),
  };

  // Jalan setelah opportunity.js memasang tombol "tambah biaya".
  function init() {
    try { writePeluang(JSON.parse(localStorage.getItem(KEY))); } catch {}
    savedInputs = JSON.stringify(readPeluang());
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  // Input peluang di-cache saat hitung skor / simpan laporan,
  // tapi peringatan baru hilang setelah "Simpan laporan".
  let lastReport;
  document.addEventListener("click", (e) => {
    if (e.target.closest("#btnSaveRep")) lastReport = reps()[0]?.id;
  }, true);
  document.addEventListener("click", (e) => {
    const save = e.target.closest("#btnSaveRep");
    if (!save && !e.target.closest("#btnCalcScore")) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(readPeluang()));
    } catch { return; }
    if (!save) return;
    savedInputs = JSON.stringify(readPeluang());
    if (reps()[0]?.id !== lastReport) { savedComps = state.competitors; savedDemo = state.demo; }
  });

  // ---------- Pindah halaman di dalam aplikasi ----------
  const pageOf = (url) => (url.split("#/")[1] || "").split("?")[0];
  let asking = false, allow = null;

  // Semua pindah halaman lewat sini dulu sebelum route() dijalankan.
  addEventListener("hashchange", (e) => {
    const from = pageOf(e.oldURL), to = pageOf(e.newURL);
    const skip = from === to || to === "masuk" || to === allow || !pages[from]?.();
    allow = null;
    if (skip) return route();
    const target = new URL(e.newURL).hash;
    history.replaceState(null, "", "#/" + from);
    if (asking) return;
    asking = true;
    const stays = from === "analisis"; // hasil analisis masih ada selama web tidak ditutup
    ask(
      "Perubahan belum disimpan",
      stays ? "Hasil analisis belum disimpan dan akan hilang kalau web ditutup atau di-reload." : "Kalau pindah halaman sekarang, perubahanmu akan hilang.",
      stays ? "Tetap pindah" : "Buang perubahan"
    ).then((ok) => {
      asking = false;
      if (!ok) return;
      if (!stays) { const el = $("v-" + from); el.innerHTML = ""; el.dataset.draft = ""; }
      else allow = pageOf(target);
      location.hash = target;
    });
  });

  // ---------- Tutup tab / reload / keluar web ----------
  addEventListener("beforeunload", (e) => {
    if (!Object.values(pages).some((dirty) => dirty())) return;
    e.preventDefault();
    e.returnValue = "";
  });
  console.info("Peringatan belum-disimpan aktif (v2)");
}
applyTheme(); route();
})();
