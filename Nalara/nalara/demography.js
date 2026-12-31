/* Fungsi murni untuk analisis demografi (tanpa DOM) supaya mudah dites. */
(function (root) {
  "use strict";

  // Pilihan target usia pembeli. Batas mengikuti kelompok 5 tahunan BPS (15, 30, 60, 65).
  const PRESETS = {
    "0-inf": { lo: 0, hi: Infinity, label: "Semua usia" },
    "0-14": { lo: 0, hi: 14, label: "Anak-anak (0–14)" },
    "15-29": { lo: 15, hi: 29, label: "Remaja & dewasa muda (15–29)" },
    "30-59": { lo: 30, hi: 59, label: "Dewasa (30–59)" },
    "15-64": { lo: 15, hi: 64, label: "Usia produktif (15–64)" },
    "60-inf": { lo: 60, hi: Infinity, label: "Lansia (60+)" },
  };

  // Kelompok terbuka ("75+") dianggap selebar 15 tahun saat dipotong proporsional.
  const OPEN_WIDTH = 15;

  /** Jumlah penduduk usia [lo, hi] (inklusif). Kelompok yang terpotong dibagi rata per tahun. */
  function sumRange(groups, lo, hi) {
    let total = 0;
    for (const g of groups || []) {
      if (typeof g.value !== "number" || !isFinite(g.value)) continue;
      const gLo = g.lo;
      const gHi = g.hi === null || g.hi === undefined ? gLo + OPEN_WIDTH - 1 : g.hi;
      const overlap = Math.min(hi, gHi) - Math.max(lo, gLo) + 1;
      if (overlap <= 0) continue;
      total += g.value * Math.min(1, overlap / (gHi - gLo + 1));
    }
    return Math.round(total);
  }

  /** Penduduk target + persentase dari total. */
  function segmentStats(demo, lo, hi) {
    const total = demo && demo.total ? demo.total : 0;
    const count = sumRange(demo && demo.groups, lo, hi);
    return { count, share: total > 0 ? (count / total) * 100 : 0 };
  }

  /** Rasio ketergantungan = (0–14 + 65+) / (15–64) x 100. */
  function dependencyRatio(demo) {
    const kids = sumRange(demo.groups, 0, 14), old = sumRange(demo.groups, 65, Infinity), work = sumRange(demo.groups, 15, 64);
    return work > 0 ? ((kids + old) / work) * 100 : null;
  }

  /**
   * Penyesuaian skor peluang dari ukuran pasar demografis (penduduk target di kabupaten/kota).
   * Ini heuristik sederhana, sama sifatnya dengan ambang lain di skor: sesuaikan dengan data riil.
   */
  function scoreAdjust(count) {
    if (count >= 1000000) return 8;
    if (count >= 300000) return 5;
    if (count >= 100000) return 2;
    if (count >= 30000) return 0;
    return -5;
  }

  /** 187.432 -> "187 rb", 1.234.567 -> "1,2 jt", 950 -> "950" (format Indonesia). */
  function fmtCount(n) {
    const f = (v, d) => v.toLocaleString("id-ID", { maximumFractionDigits: d });
    if (n >= 1e6) return f(n / 1e6, 1) + " jt";
    if (n >= 1e4) return f(n / 1e3, 0) + " rb";
    return f(n, 0);
  }

  /**
   * Objek alamat Nominatim (+ display_name) -> {province, regency, kind}, atau null.
   * Nama kabupaten/kota di OSM tidak seragam (kunci county/regency/city/municipality, kadang tanpa
   * awalan, kadang hanya ada di display_name), jadi urutannya: nilai berawalan "Kabupaten"/"Kota" di
   * kunci mana pun -> segmen display_name berawalan itu -> kunci standar. Jenis diambil dari awalan
   * nama lebih dulu (lebih dapat dipercaya daripada nama kuncinya).
   */
  function regionFromAddress(a, displayName) {
    a = a || {};
    const province = a.state || a.province || "";
    const PREFIX = /^\s*(kabupaten|kab\.?|kota)(\s|$)/i;
    const kindOf = (name, hint) => (/^\s*(kabupaten|kab\.?)(\s|$)/i.test(name) ? "kabupaten" : /^\s*kota(\s|$)/i.test(name) ? "kota" : hint);
    const skip = ["country", "country_code", "state", "province", "region", "postcode"];
    for (const k of Object.keys(a)) {
      const v = a[k];
      if (!skip.includes(k) && typeof v === "string" && PREFIX.test(v)) return { province, regency: v.trim(), kind: kindOf(v, "") };
    }
    for (const seg of String(displayName || "").split(",")) {
      if (PREFIX.test(seg)) return { province, regency: seg.trim(), kind: kindOf(seg, "") };
    }
    const order = [["regency", "kabupaten"], ["county", "kabupaten"], ["city", "kota"], ["municipality", "kota"], ["state_district", ""]];
    for (const [k, kind] of order) if (a[k]) return { province, regency: a[k], kind: kindOf(a[k], kind) };
    return null;
  }

  const api = { PRESETS, sumRange, segmentStats, dependencyRatio, scoreAdjust, fmtCount, regionFromAddress };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MPDemo = api;
})(typeof self !== "undefined" ? self : this);
