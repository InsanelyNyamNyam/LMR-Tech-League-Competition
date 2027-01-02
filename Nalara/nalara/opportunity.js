(() => {
  "use strict";
  const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
  const PRODUCT_KEY = "mp_products";
  const SALES_KEY = "nl_sales_v2";
  const $ = (id) => document.getElementById(id);
  const idr = (v) => "Rp " + Math.round(Number(v) || 0).toLocaleString("id-ID");
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function fixedCostDetails() {
    return [...document.querySelectorAll("#fixedCostRows .mp-row-cost")].map((row) => ({
      name: row.querySelector(".fixed-cost-name")?.value.trim() || "Biaya lainnya",
      amount: Math.max(0, Number(row.querySelector(".fixed-cost-amount")?.value) || 0),
    }));
  }

  function updateFixedCostSummary() {
    const box = $("fixedCostSummary");
    if (!box) return;
    const salary = Math.max(0, Number($("employeeSalaryInput")?.value) || 0);
    const details = fixedCostDetails();
    const other = details.reduce((sum, item) => sum + item.amount, 0);
    box.textContent = `Total biaya tetap: ${idr(salary + other)} (gaji pegawai ${idr(salary)} + biaya lainnya ${idr(other)})`;
  }

  function addFixedCostRow() {
    const wrap = $("fixedCostRows");
    if (!wrap) return;
    const row = document.createElement("div");
    row.className = "mp-row-cost";
    row.innerHTML = `<div><label>Nama biaya</label><input class="fixed-cost-name" placeholder="Contoh: Listrik, air, internet" /></div>
      <div><label>Biaya per bulan (Rp)</label><input class="fixed-cost-amount" type="number" min="0" value="0" /></div>
      <button class="btn d remove-fixed-cost" type="button" aria-label="Hapus biaya">×</button>`;
    wrap.appendChild(row);
    updateFixedCostSummary();
  }

  function readSharedProducts() {
    let raw = null;
    if (window.MPProducts?.load) {
      raw = window.MPProducts.load();
    } else {
      try { raw = JSON.parse(localStorage.getItem(PRODUCT_KEY)); } catch {}
      if (!Array.isArray(raw) || !raw.length) {
        try { raw = JSON.parse(localStorage.getItem(SALES_KEY)); } catch {}
      }
    }
    if (!Array.isArray(raw)) return [];
    return raw.map((p, idx) => ({
      name: String(p.name || `Produk ${idx + 1}`).trim() || `Produk ${idx + 1}`,
      price: Math.max(0, Number(p.price) || 0),
      hpp: Math.max(0, Number(p.hpp) || 0),
      units: Math.max(0, Number(p.units ?? p.sold ?? 0) || 0),
    })).filter((p) => p.price > 0 && p.units > 0);
  }

  const clamp = (v) => Math.max(0, Math.min(100, v));

  // Produk tanpa target unit tidak bisa dihitung; beri tahu pengguna, jangan diam-diam.
  function excludedProducts() {
    const raw = window.MPProducts?.load?.() || [];
    return raw.filter((p) => !(Number(p.price) > 0 && Number(p.units ?? p.sold ?? 0) > 0)).map((p) => p.name || "Tanpa nama");
  }

  function renderAnalysisProductSummary() {
    const el = $("analysisProdSummary");
    if (!el) return;
    const list = readSharedProducts();
    if (!list.length) {
      el.textContent = "Belum ada produk aktif. Tambahkan di halaman List produk.";
      return;
    }
    const totalUnits = list.reduce((a, p) => a + p.units, 0);
    const estRev = list.reduce((a, p) => a + p.price * p.units, 0);
    el.textContent = `${list.length} produk · target ${totalUnits.toLocaleString("id-ID")} unit/bln · omzet target ${idr(estRev)}`;
  }

  function calcOpportunity() {
    if (typeof state === "undefined" || typeof MPDemo === "undefined") return;
    const capital = Math.max(0, Number($("capitalInput")?.value) || 0);
    const employeeSalary = Math.max(0, Number($("employeeSalaryInput")?.value) || 0);
    const fixedCostItems = fixedCostDetails();
    const otherFixedCost = fixedCostItems.reduce((sum, item) => sum + item.amount, 0);
    const fixedCost = employeeSalary + otherFixedCost;
    const extraVariable = Math.max(0, Number($("variableExtraInput")?.value) || 0);
    const products = readSharedProducts();

    renderAnalysisProductSummary();

    if (!products.length) {
      if (typeof setStatus === "function") setStatus("Tambahkan minimal satu produk dengan harga jual dan target unit/bulan > 0 di halaman List produk.");
      return;
    }

    const totalUnits = products.reduce((a, p) => a + p.units, 0);
    const revenue = products.reduce((a, p) => a + p.price * p.units, 0);
    const weightedPrice = revenue / totalUnits;
    const weightedHpp = products.reduce((a, p) => a + p.hpp * p.units, 0) / totalUnits;
    const contribution = weightedPrice - weightedHpp - extraVariable;
    const grossMargin = weightedPrice > 0 ? ((weightedPrice - weightedHpp) / weightedPrice) * 100 : 0;
    const contributionMargin = weightedPrice > 0 ? (contribution / weightedPrice) * 100 : 0;
    const monthlyContribution = products.reduce((a, p) => a + (p.price - p.hpp - extraVariable) * p.units, 0);
    const monthlyOperatingProfit = monthlyContribution - fixedCost;
    const breakEvenUnits = contribution > 0 ? fixedCost / contribution : null;
    const payback = monthlyOperatingProfit > 0 ? capital / monthlyOperatingProfit : null;

    // Harga per produk: biaya tetap dibagi sebanding biaya variabel tiap produk.
    const marginInput = Number($("targetMarginInput")?.value);
    const targetMargin = Math.max(0, Math.min(80, Number.isFinite(marginInput) ? marginInput : 20)) / 100;
    const totalVariable = products.reduce((a, p) => a + (p.hpp + extraVariable) * p.units, 0);
    const roundUp = (v) => Math.ceil(v / 500 - 1e-9) * 500;
    const pricing = products.map((p) => {
      const floor = totalVariable > 0 ? (p.hpp + extraVariable) * (1 + fixedCost / totalVariable) : fixedCost / totalUnits;
      const suggested = roundUp(floor / (1 - targetMargin));
      const status = p.price < floor ? "Belum menutup biaya" : p.price < floor / (1 - targetMargin) ? "Di bawah target margin" : "Memenuhi target";
      return { name: p.name, price: p.price, floor: Math.ceil(floor), suggested, status };
    });
    const needRaise = pricing.filter((p) => p.status !== "Memenuhi target").length;

    // Persaingan: 100 bila kosong, 50 pada 8 kompetitor/km², turun terus tanpa mentok di 0.
    const scanned = !!state.scanned;
    const capped = !!state.capped;
    const n = scanned ? (state.competitors || []).length : 0;
    const d = scanned && typeof densityOf === "function" ? densityOf(n) : null;
    const lvl = d === null ? null : capped && d < 8 ? "Tidak pasti" : typeof levelOf === "function" ? levelOf(d) : null;
    const competitionScore = d === null || (capped && d < 8) ? 50 : 100 / (1 + d / 8);

    // Pasar: skala logaritmik, 10 ribu orang target = 0, 2 juta = 100 (tingkat kabupaten/kota).
    let marketScore = 50;
    let dInfo = null;
    if (state.demo && typeof targetRange === "function") {
      const t = targetRange();
      const sg = MPDemo.segmentStats(state.demo, t.lo, t.hi);
      marketScore = clamp((Math.log10(Math.max(1, sg.count) / 10000) / Math.log10(200)) * 100);
      dInfo = { label: t.label, count: sg.count, share: +sg.share.toFixed(1) };
    }

    // Keuangan: dinilai dari laba. Impas atau rugi = 0.
    const profitMargin = revenue > 0 ? monthlyOperatingProfit / revenue : 0;
    const safety = breakEvenUnits === null ? 0 : (totalUnits - breakEvenUnits) / totalUnits;
    const profitable = monthlyOperatingProfit > 0;
    const financeScore = !profitable ? 0 :
      clamp((profitMargin / 0.2) * 100) * 0.4 +
      clamp((safety / 0.4) * 100) * 0.3 +
      clamp(((36 - payback) / 24) * 100) * 0.3;

    let score = Math.round(clamp(marketScore * 0.25 + competitionScore * 0.35 + financeScore * 0.4));
    if (!profitable) score = Math.min(score, 40);

    const weighted = (key) => Math.round(products.reduce((a, p, i) => a + pricing[i][key] * p.units, 0) / totalUnits);
    const price = { min: weighted("floor"), optimal: weighted("suggested"), max: Math.max(Math.round(weightedPrice), weighted("suggested")) };
    const paybackText = payback === null ? "Belum tercapai" : payback > 60 ? ">60 bulan" : payback.toFixed(1) + " bulan";

    state.score = score;
    state.priceRange = price;
    state.metrics = {
      competitors: n,
      density_per_km2: d === null ? null : +d.toFixed(2),
      competition_level: lvl,
      payback_months: payback === null ? null : +payback.toFixed(1),
      product_analysis: {
        products,
        pricing,
        target_margin_percent: targetMargin * 100,
        total_units: totalUnits,
        weighted_average_price: +weightedPrice.toFixed(2),
        weighted_average_hpp: +weightedHpp.toFixed(2),
        gross_margin_percent: +grossMargin.toFixed(2),
        contribution_margin_percent: +contributionMargin.toFixed(2),
        monthly_contribution: +monthlyContribution.toFixed(2),
        employee_salary_monthly: employeeSalary,
        other_fixed_cost_items: fixedCostItems,
        other_fixed_cost_monthly: otherFixedCost,
        fixed_cost_monthly: fixedCost,
        monthly_operating_profit: +monthlyOperatingProfit.toFixed(2),
        break_even_units: breakEvenUnits === null ? null : +breakEvenUnits.toFixed(1),
      },
      score_breakdown: {
        market_potential: +marketScore.toFixed(1),
        competition: +competitionScore.toFixed(1),
        financial_feasibility: +financeScore.toFixed(1),
        weights: { market_potential: 0.25, competition: 0.35, financial_feasibility: 0.4 },
      },
      demographic_target: dInfo,
    };

    if (typeof updateMarketKpis === "function") updateMarketKpis();
    if ($("kpiScore")) $("kpiScore").textContent = `${score} / 100`;
    if ($("meter")) $("meter").style.width = score + "%";
    if ($("kpiPriceRange")) $("kpiPriceRange").textContent = needRaise ? `${needRaise} dari ${products.length} perlu naik` : "Sudah memenuhi";
    if ($("kpiPayback")) $("kpiPayback").textContent = paybackText;
    if (!scanned) {
      if ($("kpiDensity")) $("kpiDensity").textContent = "–";
      if ($("kpiLevel")) $("kpiLevel").textContent = "–";
    } else {
      if (capped && $("kpiCompetitors")) $("kpiCompetitors").textContent = n + "+";
      if ($("kpiLevel")) $("kpiLevel").textContent = lvl;
    }

    const excluded = excludedProducts();
    const bd = $("scoreBreakdown");
    if (bd) {
      bd.style.display = "block";
      const row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
      bd.innerHTML =
        row("Potensi pasar (25%)", `${marketScore.toFixed(0)}/100`) +
        row(`Persaingan (35%) · ${d === null ? "belum dipindai" : d.toFixed(1) + (capped ? "+" : "") + " kompetitor/km²"}`, `${competitionScore.toFixed(0)}/100`) +
        row("Kelayakan keuangan (40%)", `${financeScore.toFixed(0)}/100`) +
        row("Margin kontribusi", `${contributionMargin.toFixed(1)}%`) +
        row("Titik impas (BEP)", breakEvenUnits === null ? "Tidak tercapai" : Math.ceil(breakEvenUnits).toLocaleString("id-ID") + " unit/bulan") +
        row("Estimasi laba operasional/bulan", idr(monthlyOperatingProfit)) +
        `<div class="tot"><span>Skor peluang</span><span>${score}/100</span></div>` +
        `<p><b>Cek harga per produk</b> (target margin laba ${Math.round(targetMargin * 100)}%)</p>` +
        pricing.map((p) => row(`${esc(p.name)}<br><small>Sekarang ${idr(p.price)} · impas ${idr(p.floor)} · ${p.status}</small>`, `<span style="white-space:nowrap;margin-left:12px">Saran ≥ ${idr(p.suggested)}</span>`)).join("") +
        `<span class="note">Perkiraan kasar, bukan jaminan. Dianggap semua target unit terjual, belum termasuk pajak. Harga dihitung dari biaya kamu, belum membandingkan harga kompetitor.` +
        `${profitable ? "" : " Karena belum untung, skor dibatasi maksimal 40."}` +
        `${scanned ? "" : " Kompetitor belum dipindai, jadi persaingan memakai nilai netral 50."}` +
        `${capped ? " Hasil peta mencapai batas, jumlah asli bisa lebih banyak." : ""}` +
        `${dInfo ? ` Pasar: ${MPDemo.fmtCount(dInfo.count)} jiwa usia ${esc(dInfo.label)} se-kabupaten/kota, bukan hanya di radiusmu.` : " Data BPS belum diambil, jadi pasar memakai nilai netral 50."}` +
        `${excluded.length ? ` Tidak dihitung karena harga atau target unit kosong: ${esc(excluded.join(", "))}.` : ""}</span>`;
    }
    if (typeof setStatus === "function") {
      setStatus(`Skor peluang ${score}/100 · pasar ${marketScore.toFixed(0)} · persaingan ${competitionScore.toFixed(0)} · keuangan ${financeScore.toFixed(0)}.`);
    }
  }

  function bind() {
    $("btnAddFixedCost")?.addEventListener("click", addFixedCostRow);
    $("fixedCostRows")?.addEventListener("click", (e) => {
      if (e.target.closest(".remove-fixed-cost")) {
        e.target.closest(".mp-row-cost")?.remove();
        updateFixedCostSummary();
      }
    });
    $("fixedCostRows")?.addEventListener("input", updateFixedCostSummary);
    $("employeeSalaryInput")?.addEventListener("input", updateFixedCostSummary);
    $("btnCalcScore")?.addEventListener("click", calcOpportunity);

    window.addEventListener("mp:products-updated", renderAnalysisProductSummary);
    updateFixedCostSummary();
    renderAnalysisProductSummary();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.MPOpportunity = {
    getOverpassUrl: () => OVERPASS_URL,
    calcOpportunity,
    refreshProductSummary: renderAnalysisProductSummary
  };
})();
