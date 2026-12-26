# MarketPilot + data penduduk BPS

PWA analisis kompetitor/lokasi UMKM, kini dengan **jumlah penduduk dan sebaran kelompok umur** per kabupaten/kota dari WebAPI BPS.

```
marketpilot-pwa/   frontend: index.html (shell), app.js (shell), tool.js (alat analisis), app.css, demography.js, sw.js
backend/           FastAPI: proxy BPS + geocoding + penyaji PWA
```

## 0. Antarmuka web

Satu aplikasi dengan rute hash: `#/masuk`, `#/daftar`, `#/mulai` (onboarding 4 langkah), `#/beranda`, `#/analisis`, `#/wawasan`, `#/laporan`, `#/akun`.

- **Masuk dan daftar hanya tampilan.** Tidak ada pengecekan akun: email berformat benar dan sandi apa pun diterima. Kata sandi tidak disimpan. Belum ada server akun.
- **Menu profil**: klik avatar di kanan atas untuk profil, ubah profil usaha, laporan, pilihan tema, dan keluar (Esc atau klik di luar menutupnya).
- **Mode gelap/terang**: tombol bulan/matahari di topbar, atau dari menu profil dan halaman Akun. Pilihan: Terang, Gelap, Sistem (default). Tersimpan di perangkat.
- **Profil usaha dari onboarding** (nama, jenis usaha, lokasi dari peta, harga, target usia) mengisi alat Analisis secara otomatis: titik, jenis usaha, dan target usia.
- **Laporan** disimpan di `localStorage` perangkat ini (maksimal 20): buka, bandingkan dua laporan, hapus, ekspor PDF lewat dialog cetak.
- Data lokal memakai kunci berawalan `mp_` (`mp_user`, `mp_biz`, `mp_reps`, `mp_theme`, ...). Menu Akun punya tombol "Hapus data di perangkat ini".
- `tool.js` adalah alat analisis (pindai OSM, BPS, skor, agen) dan hanya diubah warna petanya. Logikanya tidak diubah.

## 1. Isi API key BPS

Buka `backend/bps.py`, cari blok ini dan tempel key kamu:

```python
BPS_API_KEY_IN_CODE = "ISI_API_KEY_BPS_DI_SINI"
```

Alternatif yang lebih aman: `export BPS_API_KEY=...` (env var menang atas isi file).

> **Jangan push file ini ke repo publik setelah key diisi.** Ketentuan WebAPI BPS (pasal 3.4 dan 9.3) melarang key ada di kode publik atau di sisi klien. Itu sebabnya key hanya ada di backend, tidak pernah dikirim ke browser. Kalau repo lomba harus publik, pakai env var.

## 2. Jalankan

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Buka http://localhost:8000 (uvicorn menyajikan PWA dan API dari satu origin).

Cek cepat: `http://localhost:8000/api/health` harus menampilkan `"bps_key_configured": true`.

## 3. Cara kerja

1. **Provinsi, kabupaten/kota, dan jenis terisi otomatis** dari titik pusat pindai. Reverse geocoding (Nominatim) dilakukan **di backend** (`GET /api/geo/region`): User-Agent sesuai kebijakan Nominatim, jeda 1 request/detik, hasil di-cache, dan beberapa zoom dicoba bila yang pertama kosong. Semua kandidat nama dari OSM (kunci `county`/`regency`/`city`/`municipality`, nilai berawalan "Kabupaten"/"Kota", segmen `display_name`) langsung dicocokkan ke daftar domain BPS, lalu kolom diisi dengan **nama resmi BPS** dan kode domainnya disimpan, sehingga tombol "Ambil data penduduk" memakai kode itu tanpa menebak ejaan lagi. Bila backend tidak menjawab, browser memanggil Nominatim langsung (cadangan). Pengisian terjadi saat halaman dibuka, saat **Cari titik**, saat koordinat diubah (ditunda sebentar sampai selesai mengetik), dan saat **Pindai kompetitor**. Isian yang kamu ubah manual tidak ditimpa selama titiknya sama; pindah titik berarti wilayah dideteksi ulang. Bila data BPS sudah tampil dan wilayahnya berubah, data dikosongkan dan perlu diambil ulang.
   **Isian manual**: kolom Provinsi dan Kabupaten/kota punya daftar pilihan nama resmi BPS (`GET /api/bps/regions`). Nama yang dipilih dari daftar pasti cocok. Bila titik jatuh di laut atau di luar batas kabupaten/kota, pesan di bawah kolom menjelaskannya (geser titik sedikit ke daratan).
2. Backend mencocokkan nama ke `domain_id` BPS (mis. Kota Denpasar = `5171`). Urutan: cocok persis di provinsi, cocok persis se-Indonesia, baru cocok mirip (spasi/urutan kata diabaikan, ada alias nama lama seperti Toba Samosir = Toba). Bila tidak ada yang persis tetapi ada yang mirip, UI menampilkan tombol "Maksud kamu salah satu ini?" alih-alih error.
3. Backend mencari tabel "penduduk menurut kelompok umur" untuk domain itu (ID tabel beda tiap wilayah) dan memakai **tahun terbaru yang tidak melebihi tahun berjalan** (tahun diambil dari jam server, jadi otomatis ikut berganti). Tabel proyeksi BPS memuat tahun sampai 2035; tahun masa depan tidak dipilih otomatis. Bila judul tabel memuat kata "proyeksi", UI menampilkan label "proyeksi tahun …" karena angkanya estimasi resmi, bukan hasil sensus.
   **Dropdown "Tahun data"** muncul setelah data dimuat. Isinya hanya tahun yang benar-benar ada di BPS untuk wilayah itu: tahun s.d. sekarang (terbaru di atas), lalu grup "Proyeksi ke depan". Mengganti tahun tidak mengulang pencarian wilayah, dan bila gagal, data sebelumnya tetap tampil. Tombol "Ambil data penduduk BPS" selalu kembali ke tahun terbaru.
4. Frontend menghitung penduduk pada **target usia** pilihanmu, menampilkan grafik, dan memakainya di **skor peluang** (baris "Pasar demografi"), pipeline agen, dan JSON output.

Endpoint:
- `GET /api/bps/demographics?province=Bali&regency=Denpasar&kind=kota` (atau `?domain=5171`), opsional `&year=2024`. Respons memuat `selected_year`, `available_years` (`[{year, future}]`), dan `dataset.is_projection` / `dataset.is_future`. Tahun yang tidak ada di BPS menghasilkan 404 `year_unavailable`.
- `GET /api/geo/region?lat=-8.65&lon=115.21` -> `{status, province, regency, kind, domain_id, matched}`; `status: not_found` + `message` bila titik di laut/di luar Indonesia. Set `NOMINATIM_EMAIL` (env) agar permintaan ke Nominatim mencantumkan kontakmu.
- `GET /api/bps/regions` (daftar provinsi) dan `?province=5100` (kabupaten/kota provinsi itu), untuk pilihan manual.
- `GET /api/bps/table?domain=6271` (opsional `&year=2026`): diagnosis angka aneh. Menampilkan satuan, label sumbu tabel, beberapa sel mentah, dan hasil pembacaannya.
- `GET /api/bps/candidates?domain=5171` untuk diagnosis: tabel BPS apa yang ditemukan

Hasil di-cache di memori per wilayah dan per tahun (12 jam; daftar wilayah 7 hari) dan dibatasi 30 request/menit per IP supaya kuota key tidak habis.

## 4. Tes

```bash
cd backend && python -m pytest tests -q      # tes backend
node tests/demography.test.js                # tes logika umur/skor di frontend
```

## 5. Catatan

- **Skor demografi adalah heuristik**: ambang ukuran pasar ada di `scoreAdjust()` (`demography.js`). Sesuaikan dengan data riilmu.
- Wilayah otomatis diambil dari **titik pusat** pindai. Bila radius besar dan melewati batas kabupaten/kota, sisanya tidak ikut terdeteksi. Ubah kolom wilayah manual bila ingin kabupaten/kota yang lain.
- Data BPS tingkat kabupaten/kota, bukan radius 1 km. Jadi ini mengukur kedalaman pasar wilayah, bukan jumlah calon pembeli di sekitar titik.
- Bila PWA di-host terpisah dari backend: isi `API_BASE` di `index.html` dan set `CORS_ORIGINS=https://domainmu` di backend. Di belakang reverse proxy, batas per-IP perlu membaca `X-Forwarded-For`.
- Atribusi wajib BPS sudah ada di footer. Penggunaan komersial perlu persetujuan BPS (ketentuan pasal 6).
- Riwayat data ke MySQL (rencana kamu) belum dibuat: cache saat ini hanya di memori.


## UI flow update

Frontend now opens with Login / Sign up, then requires a two-step business onboarding before the main workspace. The dashboard navigation includes Home, Competitor analysis, Market insights, Reports, and Account & settings. The original scanner and BPS demographic controls are retained inside Competitor analysis.

**Prototype limitation:** login accounts and business profiles are stored in browser `localStorage` for demo purposes only. This is not production authentication; do not use real passwords or sensitive customer data. For production, implement server-side password hashing, sessions, and a persistent database.
