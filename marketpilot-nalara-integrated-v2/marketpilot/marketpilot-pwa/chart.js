/* Diagram batang penjualan bulanan di halaman Performa Bisnis. */
(function () {
  const KEY = "mp_history"; // { "2026-12": { idProduk: unit } }
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const label = (m) => new Date(m + "-01T00:00").toLocaleDateString("id-ID", { month: "short", year: "2-digit" });
  const METRIC = { omzet: "Omzet", laba: "Laba Kotor", unit: "Unit Terjual" };
  let metric = "omzet", pick = "", demo = false;

  function products(el) {
    return [...el.querySelectorAll("[data-sold]")].map((inp) => {
      const row = inp.closest("tr"), m = row.textContent.match(/Jual\s*Rp\s*([\d.]+).*?HPP\s*Rp\s*([\d.]+)/);
      const num = (s) => Number((s || "0").replace(/\./g, ""));
      return { id: inp.dataset.sold, name: row.querySelector("b").textContent, price: num(m?.[1]), hpp: num(m?.[2]), sold: +inp.value || 0 };
    });
  }

  function draw() {
    const el = document.getElementById("v-performa"), page = el?.querySelector(".page");
    if (!page) return;
    page.querySelector("#mpChart")?.remove();
    const list = products(el);
    if (!list.length) return;
    const now = new Date(), cur = ym(now), history = get(KEY) || {};
    if (get("mp_products")) { history[cur] = Object.fromEntries(list.map((p) => [p.id, p.sold])); put(history); }

    const last12 = Array.from({ length: 12 }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
    const months = [...new Set([...Object.keys(history), ...last12])].sort();
    const chosen = list.filter((p) => !pick || p.id === pick);
    const value = (m, mi) => {
      const rec = m === cur ? Object.fromEntries(list.map((p) => [p.id, p.sold])) : history[m];
      if (!demo && !chosen.some((p) => rec?.[p.id] != null)) return null;
      return chosen.reduce((sum, p) => {
        const units = demo ? Math.round(p.sold * (0.7 + mi * 0.025 + Math.sin(mi * 1.7) * 0.1)) : rec[p.id] || 0;
        return sum + units * (metric === "omzet" ? p.price : metric === "laba" ? p.price - p.hpp : 1);
      }, 0);
    };
    const data = months.map((m, i) => ({ m, v: value(m, i) }));
    const max = Math.max(1, ...data.map((d) => d.v || 0));
    const fmt = (v) => (metric === "unit" ? "" : "Rp") + v.toLocaleString("id-ID");
    data.forEach((d, i) => { const prev = data[i - 1]?.v; d.pct = d.v != null && prev > 0 ? ((d.v - prev) / prev) * 100 : null; });
    const color = (d) => (d.pct == null ? "#635bff" : d.pct >= 0 ? "#10b981" : "#ef4444");
    const change = (d) => (d.pct == null ? "—" : `${d.pct >= 0 ? "▲" : "▼"} ${Math.abs(d.pct).toFixed(1)}%`);

    page.insertAdjacentHTML("beforeend", `<div id="mpChart" class="nl-card">
      <div class="nl-card-h"><h3>${METRIC[metric]} per Bulan${demo ? " (DATA CONTOH)" : ""}</h3></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <select id="cMetric" aria-label="Jenis angka">${Object.entries(METRIC).map(([k, v]) => `<option value="${k}" ${k === metric ? "selected" : ""}>${v}</option>`).join("")}</select>
        <select id="cPick" aria-label="Produk"><option value="">Semua produk</option>${list.map((p) => `<option value="${esc(p.id)}" ${p.id === pick ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
        <button id="cDemo" type="button" class="btn s">${demo ? "Tampilkan data asli" : "Lihat data contoh"}</button>
      </div>
      <div style="overflow-x:auto"><div style="display:flex;align-items:flex-end;gap:8px;height:220px;min-width:${data.length * 44}px;padding-top:12px">
        ${data.map((d) => `<div style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;text-align:center;font-size:11px" title="${label(d.m)}: ${d.v == null ? "belum ada data" : fmt(d.v)}">
          <div style="height:${d.v > 0 ? (d.v / max) * 85 : 0}%;background:${color(d)};border-radius:6px 6px 0 0"></div><span>${label(d.m)}</span></div>`).join("")}
      </div></div>
      <div class="tscroll"><table class="nl-table"><thead><tr><th>Bulan</th><th class="num">${METRIC[metric]}</th><th class="num">Perubahan</th></tr></thead>
        <tbody>${data.filter((d) => d.v != null).reverse().map((d) => `<tr><td>${label(d.m)}</td><td class="num">${fmt(d.v)}</td><td class="num" style="color:${color(d)}">${change(d)}</td></tr>`).join("")}</tbody></table></div>
      <form id="cForm" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
        <b style="width:100%">Isi penjualan bulan sebelumnya</b>
        <input name="m" type="month" required max="${ym(new Date(now.getFullYear(), now.getMonth() - 1, 1))}" aria-label="Bulan">
        <select name="p" aria-label="Produk yang diisi">${list.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>
        <input name="u" type="number" min="0" required placeholder="Unit terjual" aria-label="Unit terjual">
        <button class="btn p">Simpan</button>
      </form>
      <small class="muted">Omzet dan laba dihitung dengan harga dan HPP saat ini.</small></div>`);

    const box = page.querySelector("#mpChart"), form = box.querySelector("#cForm");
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
    const el = document.getElementById("v-performa");
    if (!el) return;
    new MutationObserver(draw).observe(el, { childList: true });
    draw();
  });
})();