(function () {
  const K_SALES = "nl_sales_v2";
  const K_INV   = "nl_inv_v2";
  const K_DEC   = "nl_dec_v2";

  const DEFAULT_SALES = [
    { id: "s1", name: "Es Kopi Susu Aren", price: 24000, hpp: 9000, sold: 512, lastMonth: 460 },
    { id: "s2", name: "Rice Bowl Ayam Sambal Matah", price: 32000, hpp: 13500, sold: 284, lastMonth: 265 },
    { id: "s3", name: "Matcha Latte", price: 28000, hpp: 9500, sold: 196, lastMonth: 210 },
    { id: "s4", name: "Croissant Butter", price: 22000, hpp: 10000, sold: 145, lastMonth: 120 }
  ];

  const DEFAULT_INV = [
    { id: "i1", name: "Biji Kopi House Blend", stock: 3.5, unit: "kg", min: 5, usagePerDay: 0.9 },
    { id: "i2", name: "Susu UHT Full Cream", stock: 18, unit: "liter", min: 12, usagePerDay: 3.0 },
    { id: "i3", name: "Sirup Gula Aren", stock: 2.2, unit: "liter", min: 4, usagePerDay: 0.75 },
    { id: "i4", name: "Cup 16oz + Lid", stock: 420, unit: "pcs", min: 300, usagePerDay: 45 }
  ];

  const load = (k, def) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) && v.length ? v : def; }
    catch { return def; }
  };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const rp = (n) => "Rp" + Math.round(n || 0).toLocaleString("id-ID");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

  function getTotals() {
    const items = load(K_SALES, DEFAULT_SALES);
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
    const inv = load(K_INV, DEFAULT_INV);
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

  /* ================= 1. PERFORMA BISNIS (LIVE INPUT + STATISTIK) ================= */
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
        <td><b>${esc(p.name)}</b><div class="muted" style="font-size:11.5px">Jual ${rp(p.price)} · HPP ${rp(p.hpp)}</div></td>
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
        <td class="num"><button class="btn s d" data-del-sale="${p.id}" type="button" title="Hapus">&times;</button></td>
      </tr>`;
    }).join("");

    el.innerHTML = `<div class="page">
      <div class="hd">
        <div>
          <h1>Performa Bisnis</h1>
          <p class="muted" style="margin:4px 0 0">Masukkan jumlah terjual per bulan—semua statistik, laba kotor, dan simulasi AI langsung terhitung otomatis.</p>
        </div>
      </div>

      <div class="nl-grid">
        <div class="nl-kpi"><small>Total Omzet Bulan Ini</small><b>${rp(rev)}</b><span class="trend ${revGrowth >= 0 ? "" : "down"}">${revGrowth >= 0 ? "+" : ""}${revGrowth.toFixed(1)}% vs bln lalu</span></div>
        <div class="nl-kpi"><small>Laba Kotor</small><b>${rp(profit)}</b><span class="trend neutral">Modal HPP ${rp(cost)}</span></div>
        <div class="nl-kpi"><small>Margin Kotor</small><b>${margin.toFixed(1)}%</b><span class="trend ${margin >= 50 ? "" : "down"}">${margin >= 50 ? "Sehat" : "Perlu optimasi"}</span></div>
        <div class="nl-kpi"><small>Total Terjual / Bulan</small><b>${units.toLocaleString("id-ID")}</b><span class="trend neutral">Rata-rata ${rp(aov)}/unit</span></div>
      </div>

      <div class="nl-card">
        <div class="nl-card-h"><h3>Tambah Produk / Input Penjualan Bulanan</h3></div>
        <form id="nlAddSaleForm" class="nl-form-grid">
          <div><label for="nsName">Nama Menu / Produk</label><input id="nsName" required placeholder="Contoh: Es Teh Kampul" /></div>
          <div><label for="nsPrice">Harga Jual (Rp)</label><input id="nsPrice" type="number" min="100" step="500" required placeholder="15000" /></div>
          <div><label for="nsHpp">HPP / Modal (Rp)</label><input id="nsHpp" type="number" min="0" step="500" required placeholder="6000" /></div>
          <div><label for="nsSold">Terjual / Bln (unit)</label><input id="nsSold" type="number" min="0" required placeholder="120" /></div>
          <div><label for="nsLast">Bln Lalu (opsional)</label><input id="nsLast" type="number" min="0" placeholder="100" /></div>
          <div><button class="btn p" type="submit" style="width:100%">+ Tambah</button></div>
        </form>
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
              <th class="num"></th>
            </tr>
          </thead>
          <tbody>${rows || `<tr><td colspan="8" class="nl-empty">Belum ada data produk. Tambahkan di form atas.</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;

    el.querySelector("#nlAddSaleForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const list = load(K_SALES, DEFAULT_SALES);
      const sold = +document.getElementById("nsSold").value || 0;
      const last = +document.getElementById("nsLast").value || sold;
      list.push({
        id: "s" + Date.now(),
        name: document.getElementById("nsName").value.trim(),
        price: +document.getElementById("nsPrice").value || 0,
        hpp: +document.getElementById("nsHpp").value || 0,
        sold,
        lastMonth: last
      });
      save(K_SALES, list);
      renderPerforma();
      updateNaraTips();
    });

    el.querySelectorAll("[data-sold]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const list = load(K_SALES, DEFAULT_SALES).map((p) =>
          p.id === inp.dataset.sold ? { ...p, sold: Math.max(0, +inp.value || 0) } : p
        );
        save(K_SALES, list);
        renderPerforma();
        updateNaraTips();
      });
    });

    el.querySelectorAll("[data-del-sale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = load(K_SALES, DEFAULT_SALES).filter((p) => p.id !== btn.dataset.delSale);
        save(K_SALES, list);
        renderPerforma();
        updateNaraTips();
      });
    });
  }

  /* ================= 2. INVENTARIS (LIVE INPUT + HARI TAHAN) ================= */
  function renderInventaris() {
    const el = document.getElementById("v-inventaris");
    if (!el) return;
    const inv = load(K_INV, DEFAULT_INV);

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
      </div>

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

    el.querySelector("#nlAddInvForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const list = load(K_INV, DEFAULT_INV);
      list.push({
        id: "i" + Date.now(),
        name: document.getElementById("niName").value.trim(),
        stock: +document.getElementById("niStock").value || 0,
        unit: document.getElementById("niUnit").value.trim(),
        min: +document.getElementById("niMin").value || 0,
        usagePerDay: +document.getElementById("niUse").value || 0.1
      });
      save(K_INV, list);
      renderInventaris();
      updateNaraTips();
    });

    el.querySelectorAll("[data-stock]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const list = load(K_INV, DEFAULT_INV).map((i) =>
          i.id === inp.dataset.stock ? { ...i, stock: Math.max(0, +inp.value || 0) } : i
        );
        save(K_INV, list);
        renderInventaris();
        updateNaraTips();
      });
    });

    el.querySelectorAll("[data-del-inv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        save(K_INV, load(K_INV, DEFAULT_INV).filter((i) => i.id !== btn.dataset.delInv));
        renderInventaris();
        updateNaraTips();
      });
    });
  }

  /* ================= 3. PENENTUAN HARGA PRODUK ================= */
  function renderHarga() {
    const el = document.getElementById("v-harga");
    if (!el) return;
    el.innerHTML = `<div class="page">
      <div class="hd"><div><h1>Penentuan Harga Produk</h1><p class="muted" style="margin:4px 0 0">Hitung HPP, target margin, dan posisi harga dibanding kompetitor sekitar.</p></div></div>
      <div class="nl-card">
        <div class="nl-slider-row"><label>HPP per Porsi <b id="prHppV">Rp11.000</b></label><input id="prHpp" type="range" min="3000" max="50000" step="500" value="11000" /></div>
        <div class="nl-slider-row"><label>Target Margin Kotor (%) <b id="prMarV">60%</b></label><input id="prMar" type="range" min="20" max="85" step="1" value="60" /></div>
        <div class="nl-slider-row"><label>Harga Rata-rata Kompetitor <b id="prCompV">Rp26.000</b></label><input id="prComp" type="range" min="8000" max="80000" step="1000" value="26000" /></div>
        <div class="nl-grid" style="margin-top:16px;margin-bottom:0">
          <div class="nl-kpi"><small>Rekomendasi Harga Jual</small><b id="prRec">Rp27.500</b></div>
          <div class="nl-kpi"><small>Profit per Porsi</small><b id="prProf">Rp16.500</b></div>
          <div class="nl-kpi"><small>Posisi vs Kompetitor</small><b id="prPos">+5,8%</b></div>
        </div>
      </div>
    </div>`;
    const upd = () => {
      const hpp = +document.getElementById("prHpp").value;
      const mar = +document.getElementById("prMar").value;
      const comp = +document.getElementById("prComp").value;
      const rec = hpp / (1 - mar / 100);
      const diff = comp > 0 ? ((rec - comp) / comp) * 100 : 0;
      document.getElementById("prHppV").textContent = rp(hpp);
      document.getElementById("prMarV").textContent = mar + "%";
      document.getElementById("prCompV").textContent = rp(comp);
      document.getElementById("prRec").textContent = rp(rec);
      document.getElementById("prProf").textContent = rp(rec - hpp);
      document.getElementById("prPos").textContent = (diff >= 0 ? "+" : "") + diff.toFixed(1) + "%";
    };
    ["prHpp", "prMar", "prComp"].forEach((id) => document.getElementById(id).addEventListener("input", upd));
    upd();
  }

  /* ================= 4. PUSAT STRATEGI AI (DYNAMIC DARI DATA USER) ================= */
  function buildDecisions() {
    const { items, margin, revGrowth } = getTotals();
    const inv = load(K_INV, DEFAULT_INV);
    const crit = inv.filter((i) => i.usagePerDay > 0 && (i.stock / i.usagePerDay) <= 4);
    const lowestMargin = [...items].sort((a, b) => ((a.price - a.hpp) / a.price) - ((b.price - b.hpp) / b.price))[0];
    const saved = {};
    try { (JSON.parse(localStorage.getItem(K_DEC)) || []).forEach((d) => { saved[d.id] = d.status; }); } catch {}

    const list = [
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
        evidence: lowestMargin
          ? `Margin saat ini ${(((lowestMargin.price - lowestMargin.hpp) / lowestMargin.price) * 100).toFixed(1)}% (rata-rata usaha Anda ${margin.toFixed(1)}%).`
          : `Margin kotor keseluruhan berada di ${margin.toFixed(1)}%.`,
        impact: "+3–5% margin bersih",
        status: saved["d-price"] || "pending"
      }
    ];
    return list;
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

  window.Nalara = {
    onRoute(r) {
      if (r === "performa") renderPerforma();
      if (r === "inventaris") renderInventaris();
      if (r === "harga") renderHarga();
      if (r === "strategi") renderStrategi();
      updateNaraTips();
    },
    init: setupNara
  };
  document.addEventListener("DOMContentLoaded", setupNara);
})();
