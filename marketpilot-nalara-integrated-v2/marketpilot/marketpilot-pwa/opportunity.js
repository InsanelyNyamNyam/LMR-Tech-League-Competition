(() => {
  "use strict";
  const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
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

  function productInputs() {
    return [...document.querySelectorAll("#productRows .mp-row-prod")].map((row) => ({
      name: row.querySelector(".product-name")?.value.trim() || "Produk tanpa nama",
      price: Math.max(0, Number(row.querySelector(".product-price")?.value) || 0),
      hpp: Math.max(0, Number(row.querySelector(".product-hpp")?.value) || 0),
      units: Math.max(0, Number(row.querySelector(".product-units")?.value) || 0),
    })).filter((p) => p.price > 0 && p.units > 0);
  }

  function addProductRow() {
    const wrap = $("productRows");
    if (!wrap) return;
    const row = document.createElement("div");
    row.className = "mp-row-prod";
    row.innerHTML = `<div><label>Nama produk</label><input class="product-name" placeholder="Nama produk" /></div>
      <div><label>Harga jual (Rp)</label><input class="product-price" type="number" min="0" value="25000" /></div>
      <div><label>HPP/unit (Rp)</label><input class="product-hpp" type="number" min="0" value="9000" /></div>
      <div><label>Target unit/bulan</label><input class="product-units" type="number" min="0" value="100" /></div>
      <button class="btn d remove-product" type="button" aria-label="Hapus produk">×</button>`;
    wrap.appendChild(row);
  }

  function calcOpportunity() {
    if (typeof state === "undefined" || typeof MPDemo === "undefined") return;
    const capital = Math.max(0, Number($("capitalInput")?.value) || 0);
    const employeeSalary = Math.max(0, Number($("employeeSalaryInput")?.value) || 0);
    const fixedCostItems = fixedCostDetails();
    const otherFixedCost = fixedCostItems.reduce((sum, item) => sum + item.amount, 0);
    const fixedCost = employeeSalary + otherFixedCost;
    const extraVariable = Math.max(0, Number($("variableExtraInput")?.value) || 0);
    const products = productInputs();

    if (!products.length) {
      if (typeof setStatus === "function") setStatus("Masukkan minimal satu produk dengan harga jual dan target unit/bulan > 0.");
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
    $("btnAddFixedCost")?.addEventListener("click", addFixedCostRow);
    $("fixedCostRows")?.addEventListener("click", (e) => {
      if (e.target.closest(".remove-fixed-cost")) {
        e.target.closest(".mp-row-cost")?.remove();
        updateFixedCostSummary();
      }
    });
    $("fixedCostRows")?.addEventListener("input", updateFixedCostSummary);
    $("employeeSalaryInput")?.addEventListener("input", updateFixedCostSummary);

    $("btnAddProduct")?.addEventListener("click", addProductRow);
    $("productRows")?.addEventListener("click", (e) => {
      if (e.target.closest(".remove-product")) {
        const rows = document.querySelectorAll("#productRows .mp-row-prod");
        if (rows.length > 1) e.target.closest(".mp-row-prod")?.remove();
        else if (typeof setStatus === "function") setStatus("Minimal satu produk harus tersedia.");
      }
    });

    $("btnCalcScore")?.addEventListener("click", calcOpportunity);
    updateFixedCostSummary();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.MPOpportunity = { getOverpassUrl: () => OVERPASS_URL, calcOpportunity };
})();
