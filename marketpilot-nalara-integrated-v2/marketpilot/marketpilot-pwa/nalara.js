(function () {
  const K_PRODUCTS = "mp_products";
  const K_SALES    = "nl_sales_v2";
  const K_INV      = "nl_inv_v2";
  const K_DEC      = "nl_dec_v2";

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

  const dirty = { inventaris: false, harga: false };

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

  function unsavedBanner(key, text, saveBtnId) {
    if (!dirty[key]) return "";
    return `<div class="nl-card" style="border-color:#dc2626;background:rgba(239,68,68,.08);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px" role="status">
      <span style="color:#dc2626;font-weight:600;font-size:13.5px">${esc(text)}</span>
      <button class="btn s p" type="button" data-trigger-save="${esc(saveBtnId)}">Simpan sekarang</button>
    </div>`;
  }

  function setDirty(key, v) {
    dirty[key] = Boolean(v);
    if (window.MPStateGuard?.setDirty) window.MPStateGuard.setDirty(key, dirty[key]);
  }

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

  function updateNaraTips() {
    const body = document.getElementById("naraBody");
    if (!body) return;
    const { items, rev, margin, revGrowth } = getTotals();
    const inv = loadArr(K_INV, DEFAULT_INV);
    const crit = inv.filter((i) => i.usagePerDay > 0 && (i.stock / i.usagePerDay) <= 4);
    const top = [...items].sort((a, b) => (b.price * b.sold) - (a.price * a.sold))[0];

    const tips = [
      `<b>Ringkasan Live:</b> Omzet tercatat <b>${rp(rev)}</b> (${revGrowth >= 0 ? "+" : ""}${revGrowth.toFixed(1)}% vs bln lalu) dengan margin kotor <b>${margin.toFixed(1)}%</b>.`,
      top ? `<b>Menu Juara:</b> <i>${esc(top.name)}</i> menyumbang omzet terbesar (${rp(top.price * top.sold)}). Pertimbangkan bundling untuk dongkrak AOV.` : "",
      crit.length
        ? `<b>Peringatan Stok:</b> ${crit.map((c) => `<b>${esc(c.name)}</b> (~${Math.floor(c.stock / c.usagePerDay)} hari)`).join(", ")} segera habis.`
        : `<b>Stok Aman:</b> Semua bahan baku berada di atas ambang kritis 4 hari.`
    ].filter(Boolean);

    body.innerHTML = tips.map((t) => `<div class="nara-tip">${t}</div>`).join("");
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
        <td><b>${esc(p.name)}</b><div class="muted" style="font-size:11.5px">Jual ${rp(p.price)} · HPP ${rp(p.hpp)} · Target ${p.units}</div></td>
        <td class="num"><input class="nl-inline-in" type="number" min="0" data-sold="${p.id}" value="${p.sold}" aria-label="Terjual ${esc(p.name)}" /></td>
        <td class="num"><span class="nl-badge ${growth >= 0 ? "ok" : "crit"}">${growth >= 0 ? "+" : ""}${growth.toFixed(1)}%</span></td>
        <td class="num">${rp(pRev)}</td>
        <td class="num">${rp(pProf)}</td>
        <td class="num">${pMar.toFixed(1)}%</td>
        <td>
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
          <p class="muted" style="margin:4px 0 0">Daftar produk diambil dari <b>List produk</b>. Ubah jumlah terjual per bulan untuk update statistik &amp; simulasi AI.</p>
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
        <table class="nl-table">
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
        updateNaraTips();
      });
    });
  }

  /* ================= 2. INVENTARIS (LIVE INPUT + HARI TAHAN) ================= */
  function renderInventaris() {
    const el = document.getElementById("v-inventaris");
    if (!el) return;
    const inv = loadArr(K_INV, DEFAULT_INV);

    const rows = inv.map((i) => {
      const days = i.usagePerDay > 0 ? Math.floor(i.stock / i.usagePerDay) : 99;
      const cls = i.stock <= i.min || days <= 3 ? (days <= 3 ? "crit" : "warn") : "ok";
      const lbl = cls === "crit" ? "Kritis" : cls === "warn" ? "Perlu Restock" : "Aman";
      return `<tr>
        <td><b>${esc(i.name)}</b></td>
        <td class="num"><input class="nl-inline-in" type="number" step="0.1" min="0" data-stock="${i.id}" value="${i.stock}" /> ${esc(i.unit)}</td>
        <td class="num">${i.min} ${esc(i.unit)}</td>
        <td class="num">${i.usagePerDay} ${esc(i.unit)}/hr</td>
        <td class="num"><b>${days >= 99 ? "—" : days + " hari"}</b></td>
        <td><span class="nl-badge ${cls}">${lbl}</span></td>
        <td class="num"><button class="btn s d" data-del-inv="${i.id}" type="button">&times;</button></td>
      </tr>`;
    }).join("");

    el.innerHTML = `<div class="page">
      <div class="hd">
        <div>
          <h1>Manajemen Inventaris</h1>
          <p class="muted" style="margin:4px 0 0">Update stok fisik bahan baku Anda—sistem menghitung estimasi hari sebelum habis secara otomatis.</p>
        </div>
        <button id="btnSaveInv" class="btn p" type="button">Simpan inventaris</button>
      </div>

      ${unsavedBanner("inventaris", "Ada perubahan stok/bahan di Inventaris yang belum disimpan.", "btnSaveInv")}

      <div class="nl-card">
        <div class="nl-card-h"><h3>Tambah Bahan Baku</h3></div>
        <form id="nlAddInvForm" class="nl-form-grid">
          <div><label for="niName">Nama Bahan</label><input id="niName" required placeholder="Contoh: Gula Pasir" /></div>
          <div><label for="niStock">Stok Saat Ini</label><input id="niStock" type="number" step="0.1" min="0" required placeholder="10" /></div>
          <div><label for="niUnit">Satuan</label><input id="niUnit" required placeholder="kg / liter / pcs" /></div>
          <div><label for="niMin">Batas Aman</label><input id="niMin" type="number" step="0.1" min="0" required placeholder="4" /></div>
          <div><label for="niUse">Pakai / Hari</label><input id="niUse" type="number" step="0.1" min="0.1" required placeholder="1.2" /></div>
          <div><button class="btn p" type="submit" style="width:100%">+ Tambah</button></div>
        </form>
      </div>

      <div class="nl-card tscroll">
        <table class="nl-table">
          <thead>
            <tr><th>Bahan Baku</th><th class="num">Stok Saat Ini</th><th class="num">Batas Aman</th><th class="num">Pemakaian</th><th class="num">Est. Habis</th><th>Status</th><th class="num"></th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;

    const commitInv = (list) => {
      save(K_INV, list);
      setDirty("inventaris", false);
      renderInventaris();
      updateNaraTips();
    };

    el.querySelector("#btnSaveInv")?.addEventListener("click", () => {
      const current = loadArr(K_INV, DEFAULT_INV).map((item) => {
        const inp = el.querySelector(`[data-stock="${item.id}"]`);
        return inp ? { ...item, stock: Math.max(0, +inp.value || 0) } : item;
      });
      commitInv(current);
    });

    el.querySelector("[data-trigger-save="btnSaveInv"]")?.addEventListener("click", () => {
      el.querySelector("#btnSaveInv")?.click();
    });

    el.querySelector("#nlAddInvForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const list = loadArr(K_INV, DEFAULT_INV);
      list.push({
        id: "i" + Date.now(),
        name: document.getElementById("niName").value.trim(),
        stock: +document.getElementById("niStock").value || 0,
        unit: document.getElementById("niUnit").value.trim(),
        min: +document.getElementById("niMin").value || 0,
        usagePerDay: +document.getElementById("niUse").value || 0.1
      });
      save(K_INV, list);
      setDirty("inventaris", true);
      renderInventaris();
      updateNaraTips();
    });

    el.querySelectorAll("[data-stock]").forEach((inp) => {
      inp.addEventListener("input", () => setDirty("inventaris", true));
      inp.addEventListener("change", () => {
        const list = loadArr(K_INV, DEFAULT_INV).map((i) =>
          i.id === inp.dataset.stock ? { ...i, stock: Math.max(0, +inp.value || 0) } : i
        );
        save(K_INV, list);
        setDirty("inventaris", true);
        renderInventaris();
        updateNaraTips();
      });
    });

    el.querySelectorAll("[data-del-inv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        save(K_INV, loadArr(K_INV, DEFAULT_INV).filter((i) => i.id !== btn.dataset.delInv));
        setDirty("inventaris", true);
        renderInventaris();
        updateNaraTips();
      });
    });
  }

  /* ================= 3. LIST PRODUK (TERPUSAT) ================= */
  function renderHarga() {
    const el = document.getElementById("v-harga");
    if (!el) return;
    const items = getCatalog();

    const rowsHtml = items.map((p, idx) => `
      <div class="mp-row-prod" data-prod-id="${esc(p.id)}" data-last-month="${p.lastMonth}" data-sold="${p.sold}">
        <div><label>Nama produk</label><input class="product-name" value="${esc(p.name)}" placeholder="Produk ${idx + 1}" /></div>
        <div><label>Harga jual (Rp)</label><input class="product-price" type="number" min="0" value="${p.price}" /></div>
        <div><label>HPP/unit (Rp)</label><input class="product-hpp" type="number" min="0" value="${p.hpp}" /></div>
        <div><label>Target unit/bulan</label><input class="product-units" type="number" min="0" value="${p.units}" /></div>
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
          <button id="btnAddProduct" class="btn" type="button">＋ Tambah produk</button>
          <button id="btnSaveProducts" class="btn p" type="button">Simpan daftar</button>
        </div>
      </div>

      ${unsavedBanner("harga", "Ada perubahan di List produk yang belum disimpan.", "btnSaveProducts")}

      <section class="pnl">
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

    el.querySelector("#productRows")?.addEventListener("input", () => {
      setDirty("harga", true);
    });

    el.querySelector("#btnAddProduct")?.addEventListener("click", () => {
      const current = readDomRows();
      current.push({
        id: "p" + Date.now(),
        name: `Produk ${current.length + 1}`,
        price: 25000,
        hpp: 9000,
        units: 100,
        sold: 100,
        lastMonth: 100
      });
      syncCatalog(current);
      setDirty("harga", true);
      renderHarga();
      updateNaraTips();
    });

    el.querySelector("#productRows")?.addEventListener("click", (e) => {
      const del = e.target.closest(".remove-product");
      if (!del) return;
      const current = readDomRows();
      if (current.length <= 1) return;
      const rowEl = del.closest(".mp-row-prod");
      const id = rowEl?.dataset.prodId;
      syncCatalog(current.filter((p) => p.id !== id));
      setDirty("harga", true);
      renderHarga();
      updateNaraTips();
    });

    const saveProducts = () => {
      syncCatalog(readDomRows());
      setDirty("harga", false);
      updateNaraTips();
      renderHarga();
    };

    el.querySelector("#btnSaveProducts")?.addEventListener("click", saveProducts);
    el.querySelector("[data-trigger-save="btnSaveProducts"]")?.addEventListener("click", saveProducts);
  }

  /* ================= 4. PUSAT STRATEGI AI (DYNAMIC DARI DATA USER) ================= */
  function buildDecisions() {
    const { items, margin, revGrowth } = getTotals();
    const inv = loadArr(K_INV, DEFAULT_INV);
    const crit = inv.filter((i) => i.usagePerDay > 0 && (i.stock / i.usagePerDay) <= 4);
    const lowestMargin = [...items].sort((a, b) => {
      const ma = a.price > 0 ? (a.price - a.hpp) / a.price : 0;
      const mb = b.price > 0 ? (b.price - b.hpp) / b.price : 0;
      return ma - mb;
    })[0];
    const saved = {};
    try { (JSON.parse(localStorage.getItem(K_DEC)) || []).forEach((d) => { saved[d.id] = d.status; }); } catch {}

    return [
      {
        id: "d-market",
        agent: "Market Analyst",
        title: revGrowth < 0 ? "Dorong promo jam sepi untuk balikkan tren" : "Pertahankan momentum dengan bundling sore",
        evidence: `Berdasarkan input penjualan Anda, tren omzet saat ini ${revGrowth >= 0 ? "+" : ""}${revGrowth.toFixed(1)}% vs bulan lalu.`,
        impact: "+10–16% volume transaksi",
        status: saved["d-market"] || "pending"
      },
      {
        id: "d-inv",
        agent: "Inventory Guard",
        title: crit.length ? `Segera restock ${crit.map((c) => c.name).join(" & ")}` : "Jadwalkan audit stok mingguan",
        evidence: crit.length ? `Tersisa ≤ 4 hari pemakaian berdasarkan data stok yang Anda masukkan.` : `Semua bahan baku masih di atas ambang kritis.`,
        impact: crit.length ? "Cegah lost sales menu utama" : "Jaga efisiensi modal kerja",
        status: saved["d-inv"] || "pending"
      },
      {
        id: "d-price",
        agent: "Pricing Strategist",
        title: lowestMargin ? `Evaluasi harga/HPP ${lowestMargin.name}` : "Optimalkan margin kotor",
        evidence: lowestMargin && lowestMargin.price > 0
          ? `Margin saat ini ${(((lowestMargin.price - lowestMargin.hpp) / lowestMargin.price) * 100).toFixed(1)}% (rata-rata usaha Anda ${margin.toFixed(1)}%).`
          : `Margin kotor keseluruhan berada di ${margin.toFixed(1)}%.`,
        impact: "+3–5% margin bersih",
        status: saved["d-price"] || "pending"
      }
    ];
  }

  function renderStrategi() {
    const el = document.getElementById("v-strategi");
    if (!el) return;
    const { rev: baseRev, cost: baseCost } = getTotals();
    const decs = buildDecisions();

    el.innerHTML = `<div class="page">
      <div class="hd">
        <div>
          <h1>Pusat Strategi AI & Keputusan</h1>
          <p class="muted" style="margin:4px 0 0">Simulator <i>What-If</i> terhubung langsung ke angka penjualan riil yang Anda masukkan di menu <b>Performa Bisnis</b>.</p>
        </div>
      </div>

      <div class="nl-card">
        <div class="nl-card-h">
          <h3>Simulator Skenario What-If</h3>
          <small class="muted">Basis saat ini: Omzet ${rp(baseRev)} · HPP ${rp(baseCost)}</small>
        </div>
        <div class="nl-slider-row"><label>Perubahan Harga (%) <b id="wiPriceV">+5%</b></label><input id="wiPrice" type="range" min="-20" max="25" step="1" value="5" /></div>
        <div class="nl-slider-row"><label>Perubahan Volume Penjualan (%) <b id="wiVolV">+10%</b></label><input id="wiVol" type="range" min="-30" max="40" step="1" value="10" /></div>
        <div class="nl-slider-row"><label>Perubahan Biaya Bahan (%) <b id="wiCostV">0%</b></label><input id="wiCost" type="range" min="-20" max="25" step="1" value="0" /></div>
        <div class="nl-grid" style="margin-bottom:0">
          <div class="nl-kpi"><small>Proyeksi Omzet/Bln</small><b id="wiRev">${rp(baseRev)}</b><span id="wiRevD" class="trend neutral">Δ Rp0</span></div>
          <div class="nl-kpi"><small>Proyeksi Laba Kotor/Bln</small><b id="wiProfit">${rp(baseRev - baseCost)}</b><span id="wiProfD" class="trend neutral">Δ Rp0</span></div>
        </div>
      </div>

      <div class="nl-card">
        <h3>Pusat Keputusan (Human-in-the-Loop)</h3>
        <div class="nl-agent-grid">
          ${decs.map((d) => `
            <div class="nl-agent">
              <div class="role">${d.agent}</div>
              <h4 style="margin:6px 0">${esc(d.title)}</h4>
              <p class="muted" style="font-size:13px;margin:0 0 6px">${esc(d.evidence)}</p>
              <small><b>Dampak:</b> ${esc(d.impact)}</small>
              <div class="nl-actions">
                <button class="btn s ${d.status === "approved" ? "p" : ""}" data-dec="${d.id}" data-act="approved" type="button">Setujui</button>
                <button class="btn s" data-dec="${d.id}" data-act="snoozed" type="button">Tunda</button>
                <button class="btn s d" data-dec="${d.id}" data-act="rejected" type="button">Tolak</button>
              </div>
              ${d.status !== "pending" ? `<small style="display:block;margin-top:8px">Status: <b>${d.status}</b></small>` : ""}
            </div>`).join("")}
        </div>
      </div>
    </div>`;

    const updWi = () => {
      const p = +document.getElementById("wiPrice").value;
      const v = +document.getElementById("wiVol").value;
      const c = +document.getElementById("wiCost").value;
      const rev = baseRev * (1 + p / 100) * (1 + v / 100);
      const cost = baseCost * (1 + c / 100) * (1 + v / 100);
      const prof = rev - cost;
      const dRev = rev - baseRev;
      const dProf = prof - (baseRev - baseCost);
      document.getElementById("wiPriceV").textContent = (p >= 0 ? "+" : "") + p + "%";
      document.getElementById("wiVolV").textContent = (v >= 0 ? "+" : "") + v + "%";
      document.getElementById("wiCostV").textContent = (c >= 0 ? "+" : "") + c + "%";
      document.getElementById("wiRev").textContent = rp(rev);
      document.getElementById("wiProfit").textContent = rp(prof);
      const rBadge = document.getElementById("wiRevD");
      rBadge.textContent = (dRev >= 0 ? "+" : "") + rp(dRev);
      rBadge.className = "trend " + (dRev >= 0 ? "" : "down");
      const pBadge = document.getElementById("wiProfD");
      pBadge.textContent = (dProf >= 0 ? "+" : "") + rp(dProf);
      pBadge.className = "trend " + (dProf >= 0 ? "" : "down");
    };
    ["wiPrice", "wiVol", "wiCost"].forEach((id) => document.getElementById(id).addEventListener("input", updWi));
    updWi();

    el.querySelectorAll("[data-dec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = buildDecisions().map((d) =>
          d.id === btn.dataset.dec ? { ...d, status: btn.dataset.act } : d
        );
        save(K_DEC, list.map(({ id, status }) => ({ id, status })));
        renderStrategi();
      });
    });
  }

  function setupNara() {
    const fab = document.getElementById("naraFab");
    const drw = document.getElementById("naraDrawer");
    const cls = document.getElementById("naraClose");
    const body = drw ? drw.querySelector(".nara-body") : null;
    if (body && !body.id) body.id = "naraBody";
    updateNaraTips();
    if (!fab || !drw) return;
    fab.addEventListener("click", () => { drw.hidden = !drw.hidden; if (!drw.hidden) updateNaraTips(); });
    if (cls) cls.addEventListener("click", () => { drw.hidden = true; });
  }

  window.addEventListener("mp:products-updated", () => {
    updateNaraTips();
    if (document.getElementById("v-performa")?.classList.contains("on")) renderPerforma();
    if (document.getElementById("v-strategi")?.classList.contains("on")) renderStrategi();
  });

  window.Nalara = {
    onRoute(r) {
      if (r === "performa") renderPerforma();
      if (r === "inventaris") renderInventaris();
      if (r === "harga") renderHarga();
      if (r === "strategi") renderStrategi();
      updateNaraTips();
    },
    setDirty,
    init: setupNara
  };
  document.addEventListener("DOMContentLoaded", setupNara);
})();
