(() => {
  "use strict";
  const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
  const PRODUCT_KEY = "mp_products";
  const SALES_KEY = "nl_sales_v2";
  const OPP_CACHE_KEY = "mp_opp_inputs_v1";
  const $ = (id) => document.getElementById(id);
  const idr = (v) => "Rp " + Math.round(Number(v) || 0).toLocaleString("id-ID");
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  let hydratingCache = false;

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

  function addFixedCostRow(initial = null) {
    const wrap = $("fixedCostRows");
    if (!wrap) return;
    const row = document.createElement("div");
    row.className = "mp-row-cost";
    row.innerHTML = `<div><label>Nama biaya</label><input class="fixed-cost-name" placeholder="Contoh: Listrik, air, internet" /></div>
      <div><label>Biaya per bulan (Rp)</label><input class="fixed-cost-amount" type="number" min="0" value="0" /></div>
      <button class="btn d remove-fixed-cost" type="button" aria-label="Hapus biaya">×</button>`;
    if (initial) {
      const n = row.querySelector(".fixed-cost-name");
      const a = row.querySelector(".fixed-cost-amount");
      if (n) n.value = initial.name ?? "";
      if (a) a.value = initial.amount ?? 0;
    }
    wrap.appendChild(row);
    updateFixedCostSummary();
  }

  function saveOpportunityCache() {
    const payload = {
      savedAt: new Date().toISOString(),
      capital: $("capitalInput")?.value ?? "25000000",
      employeeSalary: $("employeeSalaryInput")?.value ?? "4000000",
      variableExtra: $("variableExtraInput")?.value ?? "2000",
      fixedCosts: fixedCostDetails(),
    };
    try {
      localStorage.setItem(OPP_CACHE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function loadOpportunityCache() {
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(OPP_CACHE_KEY) || "null");
    } catch {
      raw = null;
    }
    if (!raw) return;

    hydratingCache = true;
    try {
      if ($("capitalInput") && raw.capital !== undefined) $("capitalInput").value = raw.capital;
      if ($("employeeSalaryInput") && raw.employeeSalary !== undefined) $("employeeSalaryInput").value = raw.employeeSalary;
      if ($("variableExtraInput") && raw.variableExtra !== undefined) $("variableExtraInput").value = raw.variableExtra;

      const wrap = $("fixedCostRows");
      if (wrap && Array.isArray(raw.fixedCosts) && raw.fixedCosts.length) {
        wrap.innerHTML = "";
        raw.fixedCosts.forEach((item) => addFixedCostRow(item));
      } else {
        updateFixedCostSummary();
      }
    } finally {
      hydratingCache = false;
    }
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
    saveOpportunityCache();
    window.MPStateGuard?.markClean?.("analisis");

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

    const n = (state.competitors || []).length;
    const d = typeof densityOf === "function" ? densityOf(n) : 0;
    const lvl = typeof levelOf === "function" ? levelOf(d) : "–";
    const competitionScore = Math.max(0, Math.min(100, 100 - d * 12));

    let marketScore = 50;
    let dInfo = null;
    if (state.demo && typeof targetRange === "function") {
      const t = targetRange();
      const sg = MPDemo.segmentStats(state.demo, t.lo, t.hi);
      marketScore = Math.max(0, Math.min(100, Math.round(25 + 25 * Math.log10(Math.max(1, sg.count) / 1000 + 1))));
      dInfo = { label: t.label, count: sg.count, share: +sg.share.toFixed(1) };
    }

    const marginScore = Math.max(0, Math.min(100, (grossMargin / 60) * 100));
    const contributionScore = Math.max(0, Math.min(100, (contributionMargin / 40) * 100));
    const bepScore = breakEvenUnits === null ? 0 : Math.max(0, Math.min(100, 100 - (breakEvenUnits / Math.max(1, totalUnits)) * 50));
    const financeScore = marginScore * 0.4 + contributionScore * 0.35 + bepScore * 0.25;
    const score = Math.round(Math.max(0, Math.min(100, marketScore * 0.4 + competitionScore * 0.3 + financeScore * 0.3)));

    const price = {
      min: Math.round(weightedHpp * 1.25),
      optimal: Math.round(weightedPrice),
      max: Math.round(weightedPrice * 1.15),
    };
    const paybackText = payback === null ? "Belum tercapai" : payback > 60 ? ">60 bulan" : payback.toFixed(1) + " bulan";

    state.score = score;
    state.priceRange = price;
    state.metrics = {
      competitors: n,
      density_per_km2: +d.toFixed(2),
      competition_level: lvl,
      payback_months: payback === null ? null : +payback.toFixed(1),
      product_analysis: {
        products,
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
        weights: { market_potential: 0.4, competition: 0.3, financial_feasibility: 0.3 },
      },
      demographic_target: dInfo,
    };

    if (typeof updateMarketKpis === "function") updateMarketKpis();
    if ($("kpiScore")) $("kpiScore").textContent = `${score} / 100`;
    if ($("meter")) $("meter").style.width = score + "%";
    if ($("kpiPriceRange")) $("kpiPriceRange").textContent = idr(weightedPrice);
    if ($("kpiPayback")) $("kpiPayback").textContent = paybackText;

    const bd = $("scoreBreakdown");
    if (bd) {
      bd.style.display = "block";
      bd.innerHTML = `<div><span>Market potential (40%)</span><b>${marketScore.toFixed(1)}/100</b></div>
        <div><span>Competition (30%) · ${d.toFixed(1)} kompetitor/km²</span><b>${competitionScore.toFixed(1)}/100</b></div>
        <div><span>Financial feasibility (30%)</span><b>${financeScore.toFixed(1)}/100</b></div>
        <div><span>Rata-rata tertimbang harga jual</span><b>${idr(weightedPrice)}</b></div>
        <div><span>Rata-rata tertimbang HPP</span><b>${idr(weightedHpp)}</b></div>
        <div><span>Gross margin</span><b>${grossMargin.toFixed(1)}%</b></div>
        <div><span>Contribution margin</span><b>${contributionMargin.toFixed(1)}%</b></div>
        <div><span>Estimasi BEP</span><b>${breakEvenUnits === null ? "Tidak tercapai" : Math.ceil(breakEvenUnits).toLocaleString("id-ID") + " unit/bulan"}</b></div>
        <div><span>Estimasi laba operasional/bulan</span><b>${idr(monthlyOperatingProfit)}</b></div>
        <div class="tot"><span>Opportunity Score</span><span>${score}/100</span></div>
        <span class="note">Berdasarkan ${products.length} produk dan ${totalUnits.toLocaleString("id-ID")} unit target/bulan.${dInfo ? ` Target demografi ${esc(dInfo.label)}: ${MPDemo.fmtCount(dInfo.count)} jiwa (${dInfo.share}%).` : " Data demografi belum tersedia; komponen pasar memakai skor netral 50/100."}</span>`;
    }
    if (typeof setStatus === "function") {
      setStatus(`Opportunity Score ${score}/100 · market ${marketScore.toFixed(0)} · competition ${competitionScore.toFixed(0)} · finance ${financeScore.toFixed(0)}.`);
    }
  }

  function bind() {
    loadOpportunityCache();

    $("btnAddFixedCost")?.addEventListener("click", () => {
      addFixedCostRow();
      if (!hydratingCache) window.MPStateGuard?.markDirty?.("analisis");
    });
    $("fixedCostRows")?.addEventListener("click", (e) => {
      if (e.target.closest(".remove-fixed-cost")) {
        e.target.closest(".mp-row-cost")?.remove();
        updateFixedCostSummary();
        if (!hydratingCache) window.MPStateGuard?.markDirty?.("analisis");
      }
    });
    $("fixedCostRows")?.addEventListener("input", () => {
      updateFixedCostSummary();
      if (!hydratingCache) window.MPStateGuard?.markDirty?.("analisis");
    });
    $("employeeSalaryInput")?.addEventListener("input", () => {
      updateFixedCostSummary();
      if (!hydratingCache) window.MPStateGuard?.markDirty?.("analisis");
    });
    $("capitalInput")?.addEventListener("input", () => {
      if (!hydratingCache) window.MPStateGuard?.markDirty?.("analisis");
    });
    $("variableExtraInput")?.addEventListener("input", () => {
      if (!hydratingCache) window.MPStateGuard?.markDirty?.("analisis");
    });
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
    saveCache: saveOpportunityCache,
    loadCache: loadOpportunityCache,
    refreshProductSummary: renderAnalysisProductSummary
  };
})();
