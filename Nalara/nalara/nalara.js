(function () {
  const K_PRODUCTS = "mp_products";
  const K_SALES    = "nl_sales_v2";
  const K_INV      = "nl_inv_v2";
  

  const DEFAULT_PRODUCTS = [
    { id: "s1", name: "Es Kopi Susu Aren", price: 24000, hpp: 9000, units: 512, lastMonth: 460 },
    { id: "s2", name: "Rice Bowl Ayam Sambal Matah", price: 32000, hpp: 13500, units: 284, lastMonth: 265 },
    { id: "s3", name: "Matcha Latte", price: 28000, hpp: 9500, units: 196, lastMonth: 210 },
    { id: "s4", name: "Croissant Butter", price: 22000, hpp: 10000, units: 145, lastMonth: 120 }
  ];

  const DEFAULT_INV = [
    { id: "i1", name: "Biji Kopi House Blend", stock: 3.5, unit: "kg", min: 5, usagePerDay: 0.9 },
    { id: "i2", name: "Susu UHT Full Cream", stock: 18, unit: "liter", min: 12, usagePerDay: 3.0 },
    { id: "i3", name: "Sirup Gula Aren", stock: 2.2, unit: "liter", min: 4, usagePerDay: 0.75 },
    { id: "i4", name: "Cup 16oz + Lid", stock: 420, unit: "pcs", min: 300, usagePerDay: 45 }
  ];

  const loadArr = (k, def) => {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return Array.isArray(v) && v.length ? v : def;
    } catch {
      return def;
    }
  };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const rp = (n) => "Rp" + Math.round(n || 0).toLocaleString("id-ID");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

  function normalizeProducts(rawList, salesMap) {
    return rawList.map((p, idx) => {
      const id = p.id || "p" + (idx + 1);
      const prevSales = salesMap.get(id) ?? salesMap.get(p.name) ?? null;
      const units = Math.max(0, Number(p.units ?? p.sold ?? 0) || 0);
      const sold = prevSales != null ? Math.max(0, Number(prevSales.sold ?? units) || 0) : units;
      const lastMonth = Math.max(0, Number(p.lastMonth ?? prevSales?.lastMonth ?? sold) || 0);
      return {
        id,
        name: String(p.name || `Produk ${idx + 1}`).trim() || `Produk ${idx + 1}`,
        price: Math.max(0, Number(p.price) || 0),
        hpp: Math.max(0, Number(p.hpp) || 0),
        units,
        sold,
        lastMonth
      };
    });
  }

  function getCatalog() {
    const salesArr = loadArr(K_SALES, []);
    const salesMap = new Map();
    salesArr.forEach((s) => {
      if (s.id) salesMap.set(s.id, s);
      if (s.name) salesMap.set(s.name, s);
    });

    const rawProd = window.MPProducts?.load
      ? window.MPProducts.load()
      : loadArr(K_PRODUCTS, DEFAULT_PRODUCTS);

    const items = normalizeProducts(rawProd, salesMap);
    return items.length ? items : DEFAULT_PRODUCTS.map((d) => ({ ...d, sold: d.units }));
  }

  function syncCatalog(items, emit = true) {
    const clean = items.map((p, idx) => ({
      id: p.id || "p" + (idx + 1),
      name: String(p.name || `Produk ${idx + 1}`).trim() || `Produk ${idx + 1}`,
      price: Math.max(0, Number(p.price) || 0),
      hpp: Math.max(0, Number(p.hpp) || 0),
      units: Math.max(0, Number(p.units ?? p.sold ?? 0) || 0),
      lastMonth: Math.max(0, Number(p.lastMonth ?? p.sold ?? p.units ?? 0) || 0)
    }));

    if (window.MPProducts?.save) {
      window.MPProducts.save(clean);
    } else {
      save(K_PRODUCTS, clean);
    }

    save(K_SALES, items.map((p, idx) => ({
      id: p.id || "p" + (idx + 1),
      name: p.name,
      price: Math.max(0, Number(p.price) || 0),
      hpp: Math.max(0, Number(p.hpp) || 0),
      sold: Math.max(0, Number(p.sold ?? p.units ?? 0) || 0),
      lastMonth: Math.max(0, Number(p.lastMonth ?? p.sold ?? p.units ?? 0) || 0)
    })));

    if (emit && !window.MPProducts?.save) {
      window.dispatchEvent(new CustomEvent("mp:products-updated", { detail: clean }));
    }
  }

  window.MPProducts = window.MPProducts || {
    KEY: K_PRODUCTS,
    load() {
      const raw = loadArr(K_PRODUCTS, null);
      if (raw) return raw;
      const sales = loadArr(K_SALES, DEFAULT_PRODUCTS);
      return sales.map((s, i) => ({
        id: s.id || "p" + (i + 1),
        name: s.name,
        price: Number(s.price) || 0,
        hpp: Number(s.hpp) || 0,
        units: Number(s.units ?? s.sold ?? 0) || 0,
        lastMonth: Number(s.lastMonth ?? s.sold ?? 0) || 0
      }));
    },
    save(list) {
      save(K_PRODUCTS, list);
      window.dispatchEvent(new CustomEvent("mp:products-updated", { detail: list }));
    }
  };

  function getTotals() {
    const items = getCatalog();
    let rev = 0, cost = 0, units = 0, lastRev = 0;
    items.forEach((p) => {
      rev += p.price * p.sold;
      cost += p.hpp * p.sold;
      units += p.sold;
      lastRev += p.price * (p.lastMonth || p.sold);
    });
    const profit = rev - cost;
    const margin = rev > 0 ? (profit / rev) * 100 : 0;
    const aov = units > 0 ? rev / units : 0;
    const revGrowth = lastRev > 0 ? ((rev - lastRev) / lastRev) * 100 : 0;
    return { items, rev, cost, profit, margin, units, aov, revGrowth };
  }

  /* ================= 1. PERFORMA BISNIS (TANPA INPUT PRODUK) ================= */
  function renderPerforma() {
    const el = document.getElementById("v-performa");
    if (!el) return;
    const { items, rev, cost, profit, margin, units, aov, revGrowth } = getTotals();
    const maxRev = Math.max(...items.map((p) => p.price * p.sold), 1);

    const rows = items.map((p) => {
      const pRev = p.price * p.sold;
      const pProf = (p.price - p.hpp) * p.sold;
      const pMar = p.price > 0 ? ((p.price - p.hpp) / p.price) * 100 : 0;
      const share = rev > 0 ? (pRev / rev) * 100 : 0;
      const growth = p.lastMonth > 0 ? ((p.sold - p.lastMonth) / p.lastMonth) * 100 : 0;
      const barW = (pRev / maxRev) * 100;
      return `<tr>
        <td class="c-name"><div><b>${esc(p.name)}</b><div class="muted" style="font-size:11.5px">Jual ${rp(p.price)} · HPP ${rp(p.hpp)} · Target ${p.units || "—"}</div></div></td>
        <td class="num" data-label="Terjual"><input class="nl-inline-in" type="number" min="0" data-sold="${p.id}" value="${p.sold}" aria-label="Terjual ${esc(p.name)}" /></td>
        <td class="num" data-label="Naik/turun"><span class="nl-badge ${growth >= 0 ? "ok" : "crit"}">${growth >= 0 ? "+" : ""}${growth.toFixed(1)}%</span></td>
        <td class="num" data-label="Omzet">${rp(pRev)}</td>
        <td class="num" data-label="Laba kotor">${rp(pProf)}</td>
        <td class="num" data-label="Margin">${pMar.toFixed(1)}%</td>
        <td data-label="Kontribusi">
          <div class="nl-bar-wrap">
            <div class="nl-bar"><i style="width:${barW.toFixed(1)}%"></i></div>
            <small style="width:42px;text-align:right">${share.toFixed(1)}%</small>
          </div>
        </td>
      </tr>`;
    }).join("");

    el.innerHTML = `<div class="page">
      <div class="hd">
        <div>
          <h1>Performa Bisnis</h1>
          <p class="muted" style="margin:4px 0 0">Daftar produk diambil dari <b>List produk</b>. Ubah jumlah terjual per bulan untuk update statistik.</p>
        </div>
        <a class="btn" href="#/harga">Kelola List produk →</a>
      </div>

      <div class="nl-grid">
        <div class="nl-kpi"><small>Total Omzet Bulan Ini</small><b>${rp(rev)}</b><span class="trend ${revGrowth >= 0 ? "" : "down"}">${revGrowth >= 0 ? "+" : ""}${revGrowth.toFixed(1)}% vs bln lalu</span></div>
        <div class="nl-kpi"><small>Laba Kotor</small><b>${rp(profit)}</b><span class="trend neutral">Modal HPP ${rp(cost)}</span></div>
        <div class="nl-kpi"><small>Margin Kotor</small><b>${margin.toFixed(1)}%</b><span class="trend ${margin >= 50 ? "" : "down"}">${margin >= 50 ? "Sehat" : "Perlu optimasi"}</span></div>
        <div class="nl-kpi"><small>Total Terjual / Bulan</small><b>${units.toLocaleString("id-ID")}</b><span class="trend neutral">Rata-rata ${rp(aov)}/unit</span></div>
      </div>

      <div class="nl-card tscroll">
        <div class="nl-card-h">
          <h3>Tabel Statistik Penjualan per Produk</h3>
          <small class="muted">Ubah angka di kolom <b>Terjual</b> untuk update langsung</small>
        </div>
        <table class="nl-table cards">
          <thead>
            <tr>
              <th>Produk</th>
              <th class="num">Terjual</th>
              <th class="num">MoM</th>
              <th class="num">Omzet</th>
              <th class="num">Laba Kotor</th>
              <th class="num">Margin</th>
              <th>Kontribusi Omzet</th>
            </tr>
          </thead>
          <tbody>${rows || `<tr><td colspan="7" class="nl-empty">Belum ada produk. Tambahkan di menu List produk.</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;

    el.querySelectorAll("[data-sold]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const nextSold = Math.max(0, +inp.value || 0);
        const list = getCatalog().map((p) =>
          p.id === inp.dataset.sold ? { ...p, sold: nextSold } : p
        );
        syncCatalog(list);
        renderPerforma();
      });
    });
  }

  const UNITS = ["kg", "gram", "liter", "ml", "pcs", "pack", "botol", "sak"];
  const query = { inv: "", prod: "" };
  const loadInv = () => {
    try {
      const v = JSON.parse(localStorage.getItem(K_INV));
      return Array.isArray(v) ? v : DEFAULT_INV; // daftar kosong tetap kosong
    } catch {
      return DEFAULT_INV;
    }
  };

  // Pop up form tambah data. onSubmit menerima isian sebagai objek.
  function formDialog(title, fields, onSubmit) {
    const d = document.createElement("dialog");
    d.className = "dg2 fdlg";
    d.setAttribute("aria-label", title);
    d.innerHTML = `<form><h2>${title}</h2>${fields}<div class="fdlg-act"><button class="btn" type="button" data-x>Batal</button><button class="btn p" type="submit">Tambah</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener("close", () => d.remove());
    d.querySelector("[data-x]").addEventListener("click", () => d.close());
    d.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      d.close();
      onSubmit(data);
    });
    d.showModal();
  }

  // Saring baris tanpa menggambar ulang, supaya isian yang belum disimpan tidak hilang.
  function wireSearch(el, key, rowSel, nameOf) {
    const box = el.querySelector("[data-search]");
    const none = el.querySelector("[data-none]");
    const apply = () => {
      query[key] = box.value;
      const q = box.value.trim().toLowerCase();
      let shown = 0;
      const rows = el.querySelectorAll(rowSel);
      rows.forEach((r) => {
        r.hidden = !nameOf(r).toLowerCase().includes(q);
        if (!r.hidden) shown++;
      });
      none.hidden = !(rows.length && !shown);
    };
    box.addEventListener("input", apply);
    apply();
  }

  /* ================= 2. INVENTARIS ================= */
  function renderInventaris() {
    const el = document.getElementById("v-inventaris");
    if (!el) return;
    const inv = loadInv();
    const commit = (list) => { save(K_INV, list); renderInventaris(); };

    const rows = inv.map((i) => {
      const days = i.usagePerDay > 0 ? Math.floor(i.stock / i.usagePerDay) : 99;
      const cls = i.stock <= i.min || days <= 3 ? (days <= 3 ? "crit" : "warn") : "ok";
      const lbl = cls === "crit" ? "Kritis" : cls === "warn" ? "Perlu Restock" : "Aman";
      return `<tr data-name="${esc(i.name)}">
        <td class="c-name"><b>${esc(i.name)}</b></td>
        <td class="num" data-label="Stok saat ini"><span class="qty"><input class="nl-inline-in" type="number" step="any" min="0" data-stock="${esc(i.id)}" value="${i.stock}" aria-label="Stok ${esc(i.name)}" /><span>${esc(i.unit)}</span></span></td>
        <td class="num" data-label="Batas aman">${i.min} ${esc(i.unit)}</td>
        <td class="num" data-label="Pemakaian">${i.usagePerDay} ${esc(i.unit)}/hr</td>
        <td class="num" data-label="Estimasi habis"><b>${days >= 99 ? "—" : days + " hari"}</b></td>
        <td data-label="Status"><span class="nl-badge ${cls}">${lbl}</span></td>
        <td class="num c-del"><button class="btn s d" data-del-inv="${esc(i.id)}" type="button" aria-label="Hapus ${esc(i.name)}">Hapus</button></td>
      </tr>`;
    }).join("");

    el.innerHTML = `<div class="page">
      <div class="hd">
        <div>
          <h1>Manajemen Inventaris</h1>
          <p class="muted" style="margin:4px 0 0">Ubah stok fisik bahan baku; perubahan tersimpan otomatis dan estimasi hari sebelum habis dihitung ulang.</p>
        </div>
        <button id="btnAddInv" class="btn p" type="button">＋ Tambah bahan</button>
      </div>

      <input class="lsearch" type="search" data-search placeholder="Cari bahan baku" aria-label="Cari bahan baku" value="${esc(query.inv)}" />

      <div class="nl-card tscroll">
        <table class="nl-table cards">
          <thead>
            <tr><th>Bahan Baku</th><th class="num">Stok Saat Ini</th><th class="num">Batas Aman</th><th class="num">Pemakaian</th><th class="num">Est. Habis</th><th>Status</th><th class="num"></th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        ${inv.length ? "" : '<div class="nl-empty">Belum ada bahan baku. Klik "Tambah bahan".</div>'}
        <div class="nl-empty" data-none hidden>Tidak ada bahan yang cocok.</div>
      </div>
    </div>`;

    wireSearch(el, "inv", "tbody tr", (r) => r.dataset.name);

    el.querySelector("#btnAddInv").addEventListener("click", () => {
      formDialog("Tambah bahan baku", `
        <label>Nama bahan<input name="label" required pattern=".*\\S.*" placeholder="Contoh: Gula Pasir" /></label>
        <label>Stok saat ini<input name="stock" type="number" inputmode="decimal" step="any" min="0" required placeholder="10" /></label>
        <label>Satuan<select name="unit" required>${UNITS.map((u) => `<option>${u}</option>`).join("")}</select></label>
        <label>Batas aman<input name="min" type="number" inputmode="decimal" step="any" min="0" required placeholder="4" /></label>
        <label>Pemakaian per hari<input name="use" type="number" inputmode="decimal" step="any" min="0" required placeholder="1.2" /></label>`,
      (v) => {
        query.inv = "";
        commit([...loadInv(), { id: "i" + Date.now(), name: v.label.trim(), stock: +v.stock || 0, unit: v.unit, min: +v.min || 0, usagePerDay: +v.use || 0 }]);
      });
    });

    el.querySelectorAll("[data-stock]").forEach((inp) => {
      inp.addEventListener("change", () => {
        commit(loadInv().map((i) => i.id === inp.dataset.stock ? { ...i, stock: Math.max(0, +inp.value || 0) } : i));
      });
    });

    el.querySelectorAll("[data-del-inv]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = loadInv().find((i) => i.id === btn.dataset.delInv);
        if (!item || !(await window.MPUI.ask("Hapus bahan baku?", `"${item.name}" akan dihapus dari inventaris.`, "Hapus"))) return;
        commit(loadInv().filter((i) => i.id !== item.id));
      });
    });
  }

  /* ================= 3. LIST PRODUK (TERPUSAT) ================= */
  function renderHarga() {
    const el = document.getElementById("v-harga");
    if (!el) return;
    const items = getCatalog();
    el.dataset.draft = "";

    const rowsHtml = items.map((p, idx) => `
      <div class="mp-row-prod" data-prod-id="${esc(p.id)}" data-last-month="${p.lastMonth}" data-sold="${p.sold}">
        <div><label>Nama produk</label><input class="product-name" value="${esc(p.name)}" placeholder="Produk ${idx + 1}" /></div>
        <div><label>Harga jual (Rp)</label><input class="product-price" type="number" min="0" value="${p.price}" /></div>
        <div><label>HPP/unit (Rp)</label><input class="product-hpp" type="number" min="0" value="${p.hpp}" /></div>
        <div><label>Target unit/bulan (opsional)</label><input class="product-units" type="number" min="0" value="${p.units || ""}" placeholder="Opsional" /></div>
        <button class="btn d remove-product" type="button" aria-label="Hapus produk">×</button>
      </div>
    `).join("");

    const totalUnits = items.reduce((a, p) => a + (Number(p.units) || 0), 0);
    const estRev = items.reduce((a, p) => a + (Number(p.price) || 0) * (Number(p.units) || 0), 0);

    el.innerHTML = `<div class="page">
      <div class="hd">
        <div>
          <h1>List produk</h1>
          <p class="muted" style="margin:4px 0 0">Satu daftar produk yang dipakai otomatis oleh <b>Analisis kompetitor</b> dan <b>Performa bisnis</b>.</p>
        </div>
        <div class="row">
          <button id="btnAddProduct" class="btn p" type="button">＋ Tambah produk</button>
          <button id="btnSaveProducts" class="btn" type="button">Simpan perubahan</button>
        </div>
      </div>

      <input class="lsearch" type="search" data-search placeholder="Cari produk" aria-label="Cari produk" value="${esc(query.prod)}" />

      <section class="pnl">
        <div class="nl-empty" data-none hidden>Tidak ada produk yang cocok.</div>
        <div id="productRows" style="display:grid;gap:8px">${rowsHtml}</div>
        <div class="muted mt" id="prodListSummary">${items.length} produk · target ${totalUnits.toLocaleString("id-ID")} unit/bln · omzet target ${rp(estRev)}</div>
      </section>
    </div>`;

    const readDomRows = () => [...el.querySelectorAll("#productRows .mp-row-prod")].map((row, i) => ({
      id: row.dataset.prodId || "p" + (Date.now() + i),
      name: row.querySelector(".product-name")?.value.trim() || `Produk ${i + 1}`,
      price: Math.max(0, Number(row.querySelector(".product-price")?.value) || 0),
      hpp: Math.max(0, Number(row.querySelector(".product-hpp")?.value) || 0),
      units: Math.max(0, Number(row.querySelector(".product-units")?.value) || 0),
      sold: Math.max(0, Number(row.dataset.sold ?? row.querySelector(".product-units")?.value) || 0),
      lastMonth: Math.max(0, Number(row.dataset.lastMonth ?? row.dataset.sold ?? 0) || 0)
    }));

    wireSearch(el, "prod", "#productRows .mp-row-prod", (r) => r.querySelector(".product-name").value);

    el.querySelector("#btnAddProduct")?.addEventListener("click", () => {
      formDialog("Tambah produk", `
        <label>Nama produk<input name="label" required pattern=".*\\S.*" placeholder="Contoh: Es Kopi Susu" /></label>
        <label>Harga jual (Rp)<input name="price" type="number" inputmode="numeric" min="0" required placeholder="25000" /></label>
        <label>HPP per unit (Rp)<input name="hpp" type="number" inputmode="numeric" min="0" required placeholder="9000" /></label>
        <label>Target unit per bulan<input name="units" type="number" inputmode="numeric" min="1" required placeholder="100" /></label>`,
      (v) => {
        query.prod = "";
        syncCatalog([...readDomRows(), { id: "p" + Date.now(), name: v.label.trim(), price: +v.price || 0, hpp: +v.hpp || 0, units: +v.units || 0, sold: 0, lastMonth: 0 }]);
        renderHarga();
      });
    });

    el.querySelector("#productRows")?.addEventListener("click", async (e) => {
      const del = e.target.closest(".remove-product");
      if (!del) return;
      if (el.querySelectorAll("#productRows .mp-row-prod").length <= 1) return window.MPUI.toast("Minimal harus ada satu produk.", true);
      const row = del.closest(".mp-row-prod");
      const name = row.querySelector(".product-name").value.trim() || "Produk ini";
      if (!(await window.MPUI.ask("Hapus produk?", `"${name}" akan dihapus dari daftar.`, "Hapus"))) return;
      row.remove();
      syncCatalog(readDomRows());
      renderHarga();
    });

    el.querySelector("#btnSaveProducts")?.addEventListener("click", () => {
      syncCatalog(readDomRows());
      renderHarga();
    });
  }

  function renderStrategi() { window.MPAI?.strategi(); }

  function setupNara() {
    const fab = document.getElementById("naraFab");
    const drw = document.getElementById("naraDrawer");
    const cls = document.getElementById("naraClose");
    if (!fab || !drw) return;
    fab.addEventListener("click", () => { drw.hidden = !drw.hidden; });
    if (cls) cls.addEventListener("click", () => { drw.hidden = true; });
  }

  window.addEventListener("mp:products-updated", () => {
    if (document.getElementById("v-performa")?.classList.contains("on")) renderPerforma();
  });

  window.Nalara = {
    onRoute(r) {
      if (r === "performa") renderPerforma();
      if (r === "inventaris") renderInventaris();
      if (r === "harga") renderHarga();
      if (r === "strategi") renderStrategi();
    },
    init: setupNara
  };
  document.addEventListener("DOMContentLoaded", setupNara);
})();
