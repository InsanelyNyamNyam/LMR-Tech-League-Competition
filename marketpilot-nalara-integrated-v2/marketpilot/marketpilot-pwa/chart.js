/* Diagram batang penjualan bulanan di halaman Performa Bisnis. */
(function () {
  const KEY = "mp_history"; // { "2026-12": { idProduk: unit } }
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const label = (m) => new Date(m + "-01T00:00").toLocaleDateString("id-ID", { month: "short", year: "2-digit" });
  const METRIC = { omzet: "Omzet", laba: "Laba Kotor", unit: "Total Penjualan (unit)" };
  const COLOR = { omzet: "#635bff", laba: "#10b981", unit: "#f59e0b" };
  let metric = "semua", pick = "", demo = false;

  function products(el) {
    return [...el.querySelectorAll("[data-sold]")].map((inp) => {
      const row = inp.closest("tr"), m = row.textContent.match(/Jual\s*Rp\s*([\d.]+).*?HPP\s*Rp\s*([\d.]+)/);
      const num = (s) => Number((s || "0").replace(/\./g, ""));
      return { id: inp.dataset.sold, name: row.querySelector("b").textContent, price: num(m?.[1]), hpp: num(m?.[2]), sold: +inp.value || 0, last: (() => {
        const s = (get("nl_sales_v2") || []).find((x) => x.id === inp.dataset.sold);
        const g = parseFloat(row.querySelector(".nl-badge")?.textContent) || 0;
        return s?.lastMonth ?? Math.round((+inp.value || 0) / (1 + g / 100));
      })() };
    });
  }

  function draw() {
    const el = document.getElementById("v-performa"), page = el?.querySelector(".page");
    if (!page) return;
    page.querySelector("#mpChart")?.remove();
    page.querySelector("#mpHist")?.remove();
    const list = products(el);
    if (!list.length) return;
    const now = new Date(), cur = ym(now), history = get(KEY) || {};
    if (get("mp_products")) { history[cur] = Object.fromEntries(list.map((p) => [p.id, p.sold])); put(history); }

    const last12 = Array.from({ length: 12 }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
    const prevM = last12[10];
    history[prevM] = { ...Object.fromEntries(list.map((p) => [p.id, p.last])), ...history[prevM] };
    const months = demo ? last12 : [...new Set([...Object.keys(history), ...last12])].sort();
    const chosen = list.filter((p) => !pick || p.id === pick);
    const value = (m, mi, metric) => {
      const rec = m === cur ? Object.fromEntries(list.map((p) => [p.id, p.sold])) : history[m];
      if (!demo && !chosen.some((p) => rec?.[p.id] != null)) return null;
      return chosen.reduce((sum, p) => {
        const units = demo ? Math.round(p.sold * (0.7 + mi * 0.025 + Math.sin(mi * 1.7) * 0.1)) : rec[p.id] || 0;
        return sum + units * (metric === "omzet" ? p.price : metric === "laba" ? p.price - p.hpp : 1);
      }, 0);
    };
    const keys = metric === "semua" ? Object.keys(METRIC) : [metric];
    const data = months.map((m, i) => ({ m, v: Object.fromEntries(keys.map((k) => [k, value(m, i, k)])) }));
    const rupiah = Math.max(1, ...data.flatMap((d) => [d.v.omzet || 0, d.v.laba || 0]));
    const unit = Math.max(1, ...data.map((d) => d.v.unit || 0));
    const fmt = (k, v) => (k === "unit" ? "" : "Rp") + v.toLocaleString("id-ID");
    const short = (k, v) => (k === "unit" ? "" : "Rp") + new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 }).format(v);
    const change = (k, i) => {
      const v = data[i].v[k], prev = data[i - 1]?.v[k];
      if (v == null || !(prev > 0)) return "";
      const pct = ((v - prev) / prev) * 100;
      return `<small style="display:block;color:${pct >= 0 ? "#10b981" : "#ef4444"}">${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct).toFixed(1)}%</small>`;
    };
    const bar = (k, d, i) => { const v = d.v[k] || 0; return `<div style="flex:1;max-width:44px;height:100%;display:flex;flex-direction:column;justify-content:flex-end" title="${METRIC[k]} ${label(d.m)}: ${d.v[k] == null ? "belum ada data" : fmt(k, v)}">
      <small style="font-size:10px;white-space:nowrap">${d.v[k] == null ? "" : short(k, v)}</small>
      <div class="mp-bar" style="animation-delay:${i * 90}ms;height:${v > 0 ? (v / (k === "unit" ? unit : rupiah)) * 80 : 0}%;background:${COLOR[k]};border-radius:6px 6px 0 0"></div></div>`; };

    page.querySelector(".nl-grid").insertAdjacentHTML("beforebegin", `<div id="mpChart" class="nl-card">
      <div class="nl-card-h"><h3>Grafik Penjualan per Bulan${demo ? " (DATA CONTOH)" : ""}</h3></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <select id="cMetric" aria-label="Jenis angka"><option value="semua">Semua</option>${Object.entries(METRIC).map(([k, v]) => `<option value="${k}" ${k === metric ? "selected" : ""}>${v}</option>`).join("")}</select>
        <select id="cPick" aria-label="Produk"><option value="">Semua produk</option>${list.map((p) => `<option value="${esc(p.id)}" ${p.id === pick ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
        <button id="cDemo" type="button" class="btn s">${demo ? "Tampilkan data asli" : "Lihat data contoh"}</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:12px;font-size:12px">${keys.map((k) => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${COLOR[k]}"></i> ${METRIC[k]}</span>`).join("")}</div>
      <div class="mp-scroll" style="overflow-x:auto"><div style="display:flex;align-items:flex-end;justify-content:space-around;gap:8px;height:240px;min-width:${data.length * (keys.length * 26 + 12)}px;padding-top:12px">
        ${data.map((d, i) => `<div style="flex:1;height:100%;display:flex;flex-direction:column;text-align:center">
          <div style="flex:1;min-height:0;display:flex;justify-content:center;gap:3px">${keys.map((k) => bar(k, d, i)).join("")}</div><span style="font-size:11px">${label(d.m)}</span></div>`).join("")}
      </div></div>
      ${keys.length === 3 ? `<small class="muted">Tinggi batang unit memakai skala sendiri, terpisah dari Rupiah.</small>` : ""}
      </div>`);
    page.insertAdjacentHTML("beforeend", `<div id="mpHist" class="nl-card">
      <div class="tscroll"><table class="nl-table"><thead><tr><th>Bulan</th>${keys.map((k) => `<th class="num">${METRIC[k]}</th>`).join("")}</tr></thead>
        <tbody>${data.map((d, i) => ({ d, i })).filter(({ d }) => d.v[keys[0]] != null).reverse().map(({ d, i }) => `<tr><td>${label(d.m)}</td>${keys.map((k) => `<td class="num">${fmt(k, d.v[k])}${change(k, i)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <form id="cForm" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
        <b style="width:100%">Isi penjualan bulan sebelumnya</b>
        <input name="m" type="month" required max="${ym(new Date(now.getFullYear(), now.getMonth() - 1, 1))}" aria-label="Bulan">
        <select name="p" aria-label="Produk yang diisi">${list.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>
        <input name="u" type="number" min="0" required placeholder="Unit terjual" aria-label="Unit terjual">
        <button class="btn p">Simpan</button>
      </form>
      <small class="muted">Omzet dan laba dihitung dengan harga dan HPP saat ini.</small></div>`);

    const box = page.querySelector("#mpChart"), form = page.querySelector("#cForm");
    const sc = box.querySelector(".mp-scroll");
    if (sc) sc.scrollLeft = sc.scrollWidth; // mulai dari bulan terbaru
    box.querySelector("#cMetric").onchange = (e) => { metric = e.target.value; draw(); };
    box.querySelector("#cPick").onchange = (e) => { pick = e.target.value; draw(); };
    box.querySelector("#cDemo").onclick = () => { demo = !demo; draw(); };
    form.onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(form), h = get(KEY) || {}, m = f.get("m");
      if (!/^\d{4}-\d{2}$/.test(m) || m >= cur) return;
      (h[m] ||= {})[f.get("p")] = Math.max(0, +f.get("u") || 0);
      put(h); demo = false; draw();
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.head.insertAdjacentHTML("beforeend", `<style>.mp-bar{transform-origin:bottom;animation:mpGrow .8s cubic-bezier(.2,.8,.2,1) both}
      @keyframes mpGrow{from{transform:scaleY(0)}}
      @media (prefers-reduced-motion:reduce){.mp-bar{animation:none}}</style>`);
    const el = document.getElementById("v-performa");
    if (!el) return;
    new MutationObserver(draw).observe(el, { childList: true });
    draw();
  });
})();
