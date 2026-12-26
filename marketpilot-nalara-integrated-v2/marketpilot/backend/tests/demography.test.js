// Jalankan: node backend/tests/demography.test.js
const assert = require("assert");
const D = require("../../marketpilot-pwa/demography.js");

const ages = ["0-4","5-9","10-14","15-19","20-24","25-29","30-34","35-39","40-44","45-49","50-54","55-59","60-64","65-69","70-74","75+"];
const groups = ages.map((l) => { const m = l.match(/(\d+)-(\d+)/); return m ? { label: l, lo: +m[1], hi: +m[2], value: 1000 } : { label: l, lo: 75, hi: null, value: 1000 }; });
const demo = { total: 16000, groups };

// rentang yang pas dengan batas kelompok
assert.strictEqual(D.sumRange(groups, 0, Infinity), 16000);
assert.strictEqual(D.sumRange(groups, 0, 14), 3000);
assert.strictEqual(D.sumRange(groups, 15, 29), 3000);
assert.strictEqual(D.sumRange(groups, 15, 64), 10000);
assert.strictEqual(D.sumRange(groups, 60, Infinity), 4000);   // 60-64, 65-69, 70-74, 75+
assert.strictEqual(D.sumRange(groups, 65, Infinity), 3000);
// rentang yang memotong kelompok: dibagi rata per tahun (5 tahun -> 1000/5 = 200/tahun)
assert.strictEqual(D.sumRange(groups, 17, 21), 3 * 200 + 2 * 200);   // 17-19 (3 th) + 20-21 (2 th)
assert.strictEqual(D.sumRange(groups, 0, 0), 200);
// rentang di luar data / data kosong
assert.strictEqual(D.sumRange(groups, 200, 300), 0);
assert.strictEqual(D.sumRange([], 0, 10), 0);
assert.strictEqual(D.sumRange(null, 0, 10), 0);
// nilai non-angka diabaikan
assert.strictEqual(D.sumRange([{ lo: 0, hi: 4, value: null }, { lo: 5, hi: 9, value: 10 }], 0, 9), 10);
// tabel dengan kelompok lebar (0-14, 15-64, 65+)
const wide = [{ lo: 0, hi: 14, value: 300 }, { lo: 15, hi: 64, value: 600 }, { lo: 65, hi: null, value: 100 }];
assert.strictEqual(D.sumRange(wide, 15, 64), 600);
assert.strictEqual(D.sumRange(wide, 65, Infinity), 100);
assert.strictEqual(D.sumRange(wide, 0, Infinity), 1000);

// statistik segmen
const s = D.segmentStats(demo, 15, 64);
assert.strictEqual(s.count, 10000);
assert.ok(Math.abs(s.share - 62.5) < 1e-9);
assert.strictEqual(D.segmentStats({ total: 0, groups }, 0, 14).share, 0);

// rasio ketergantungan = (3000 + 3000) / 10000 = 60
assert.ok(Math.abs(D.dependencyRatio(demo) - 60) < 1e-9);
assert.strictEqual(D.dependencyRatio({ groups: [{ lo: 0, hi: 14, value: 5 }] }), null);

// ambang skor
assert.deepStrictEqual([2e6, 1e6, 999999, 300000, 100000, 30000, 29999, 0].map(D.scoreAdjust), [8, 8, 5, 5, 2, 0, -5, -5]);

// format angka (id-ID)
assert.strictEqual(D.fmtCount(950), "950");
assert.ok(/^187 rb$/.test(D.fmtCount(187432)));
assert.ok(/^1,2 jt$/.test(D.fmtCount(1234567)));

// alamat Nominatim -> wilayah
assert.deepStrictEqual(D.regionFromAddress({ city: "Denpasar", state: "Bali" }), { province: "Bali", regency: "Denpasar", kind: "kota" });
assert.deepStrictEqual(D.regionFromAddress({ county: "Kabupaten Badung", city: "Kuta", state: "Bali" }), { province: "Bali", regency: "Kabupaten Badung", kind: "kabupaten" });
assert.strictEqual(D.regionFromAddress({ state: "Bali" }), null);
// nama berawalan Kabupaten/Kota di kunci mana pun menang atas nama kuncinya (jenis dari awalan, bukan dari kunci)
assert.deepStrictEqual(D.regionFromAddress({ city: "Kabupaten Bandung", state: "Jawa Barat" }), { province: "Jawa Barat", regency: "Kabupaten Bandung", kind: "kabupaten" });
assert.deepStrictEqual(D.regionFromAddress({ state_district: "Kota Yogyakarta", state: "Daerah Istimewa Yogyakarta" }), { province: "Daerah Istimewa Yogyakarta", regency: "Kota Yogyakarta", kind: "kota" });
assert.deepStrictEqual(D.regionFromAddress({ city: "Kuta", county: "Kabupaten Badung", state: "Bali" }).regency, "Kabupaten Badung");
// tidak ada di kunci alamat, hanya di display_name
assert.deepStrictEqual(D.regionFromAddress({ village: "Sanur", state: "Bali" }, "Sanur, Kota Denpasar, Bali, 80228, Indonesia"), { province: "Bali", regency: "Kota Denpasar", kind: "kota" });
assert.deepStrictEqual(D.regionFromAddress({ suburb: "X", state: "Bali" }, "X, Kab. Gianyar, Bali, Indonesia"), { province: "Bali", regency: "Kab. Gianyar", kind: "kabupaten" });
// "Kotabaru" bukan awalan "Kota"
assert.strictEqual(D.regionFromAddress({ county: "Kotabaru", state: "Kalimantan Selatan" }).kind, "kabupaten");
assert.strictEqual(D.regionFromAddress({ village: "Sanur", state: "Bali" }, "Sanur, Denpasar Selatan, Bali, Indonesia"), null);
assert.strictEqual(D.regionFromAddress(undefined), null);

// preset lengkap
for (const [k, p] of Object.entries(D.PRESETS)) assert.ok(typeof p.lo === "number" && p.hi >= p.lo && p.label, k);

console.log("demography.js: semua tes lulus");
