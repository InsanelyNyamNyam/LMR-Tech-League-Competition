/* Tour pengguna baru: overlay gelap, kotak sorot, garis, dan langkah. */
(function () {
  const STEPS = [
    ["beranda", "Ini ringkasan usahamu. Mulai dari sini."],
    ["analisis", "Klik di sini untuk mencari kompetitor di sekitar usahamu."],
    ["wawasan", "Lihat wawasan pasar di daerahmu."],
    ["laporan", "Hasil analisis yang tersimpan ada di sini."],
    ["performa", "Catat jumlah terjual dan pantau omzet serta laba."],
    ["inventaris", "Atur stok bahan dan lihat mana yang hampir habis."],
    ["harga", "Isi produk, harga jual, dan HPP. Lengkapi ini dulu agar AI paham tokomu."],
    ["strategi", "Tulis masalahmu, lalu AI menyusun 3 strategi."],
    ["akun", "Ubah data akunmu di sini."],
    ["#bellBtn", "Notifikasi muncul di sini."],
    ["nara", "Tanya Nara, asisten AI, soal tokomu."]
  ];
  const css = `#tour{position:fixed;inset:0;z-index:10000}
  #tour .hole{position:fixed;border:2px solid #22d3ee;border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.72)}
  #tour svg{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;stroke:#22d3ee;fill:#22d3ee;stroke-width:2}
  #tour .card{position:fixed;width:min(290px,calc(100vw - 24px));box-sizing:border-box;padding:16px;border-radius:14px;background:#fff;color:#111827;font-size:14px;line-height:1.5}
  #tour .card p{margin:6px 0 12px}
  #tour .card div{display:flex;justify-content:flex-end;gap:8px}
  #tour button{border:0;border-radius:8px;padding:8px 14px;cursor:pointer;font:inherit;background:#e5e7eb;color:#111827}
  #tour button.next{background:#0F766E;color:#fff}`;
  let i = 0, root = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  const seen = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; };

  // Di ponsel, halaman yang tidak ada di menu bawah ditunjukkan lewat side menu.
  const viaDrawer = (key) => key[0] !== "#" && seen(document.getElementById("bNav")) && !document.querySelector(`#bNav a[href="#/${key}"]`);

  function target(key) {
    if (key[0] === "#") return document.querySelector(key);
    location.hash = "#/" + key;
    if (viaDrawer(key)) return document.querySelector(`#sideNav a[href="#/${key}"]`);
    const nav = [...document.querySelectorAll(`#sideNav a[href="#/${key}"], #bNav a[href="#/${key}"]`)].find(seen);
    return nav || document.querySelector(`#v-${key} h1`);
  }

  function place() {
    if (!root) return;
    const el = target(STEPS[i][0]);
    const card = root.querySelector(".card"), hole = root.querySelector(".hole"), svg = root.querySelector("svg");
    if (el && !seen(el)) el.scrollIntoView({ block: "center", behavior: "instant" });
    const W = innerWidth, H = innerHeight, G = 56, w = card.offsetWidth, h = card.offsetHeight;
    if (!seen(el)) {
      hole.style.cssText = "left:50%;top:50%;width:0;height:0;border:0";
      card.style.left = (W - w) / 2 + "px"; card.style.top = (H - h) / 2 + "px"; svg.innerHTML = ""; return;
    }
    const r = el.getBoundingClientRect(), b = { l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 };
    hole.style.cssText = `left:${b.l}px;top:${b.t}px;width:${b.r - b.l}px;height:${b.b - b.t}px`;
    const cx = clamp((b.l + b.r - w) / 2, 12, W - w - 12), cy = clamp((b.t + b.b - h) / 2, 12, H - h - 12);
    let x, y;
    if (b.r + G + w < W && b.r - b.l < W / 2) { x = b.r + G; y = cy; }
    else if (b.b + G + h < H) { x = cx; y = b.b + G; }
    else if (b.t - G - h > 0) { x = cx; y = b.t - G - h; }
    else { x = b.l - G - w > 0 ? b.l - G - w : cx; y = cy; }
    card.style.left = x + "px"; card.style.top = y + "px";
    const px = clamp(x + w / 2, b.l, b.r), py = clamp(y + h / 2, b.t, b.b);
    svg.innerHTML = `<line x1="${px}" y1="${py}" x2="${clamp(px, x, x + w)}" y2="${clamp(py, y, y + h)}"/><circle cx="${px}" cy="${py}" r="4"/>`;
  }

  function show() {
    root.querySelector("small").textContent = `Langkah ${i + 1}/${STEPS.length}`;
    root.querySelector("p").textContent = STEPS[i][1];
    root.querySelector(".next").textContent = i === STEPS.length - 1 ? "Selesai" : "Selanjutnya";
    const step = i, key = STEPS[i][0];
    target(key);
    // tunggu pindah halaman (yang menutup drawer), baru buka/tutup drawer, lalu sorot
    setTimeout(() => {
      if (!root || step !== i) return;
      window.MPUI.drawer(viaDrawer(key));
      setTimeout(() => {
        if (!root || step !== i) return;
        place(); root.querySelector(".next").focus({ preventScroll: true });
      }, 300);
    }, 80);
  }

  function end() {
    root?.remove(); root = null;
    window.MPUI.drawer(false);
    try { localStorage.setItem("mp_tour", "1"); } catch {}
    location.hash = "#/beranda";
  }

  function start() {
    if (root) return;
    i = 0;
    root = document.createElement("div");
    root.id = "tour";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.innerHTML = `<div class="hole"></div><svg></svg><div class="card"><small></small><p></p><div><button type="button" class="lewati">Lewati</button><button type="button" class="next">Selanjutnya</button></div></div>`;
    document.body.appendChild(root);
    root.querySelector(".lewati").onclick = end;
    root.querySelector(".next").onclick = () => { if (++i >= STEPS.length) end(); else show(); };
    show();
  }

  addEventListener("resize", place);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && root) end(); });
  addEventListener("load", () => {
    document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
    const app = document.getElementById("app");
    const auto = () => { if (!app.hidden && !localStorage.getItem("mp_tour")) setTimeout(start, 600); };
    new MutationObserver(auto).observe(app, { attributes: true, attributeFilter: ["hidden"] });
    auto();
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "btn"; btn.textContent = "Putar ulang tutorial"; btn.style.margin = "16px";
    btn.onclick = start;
    document.getElementById("v-akun")?.appendChild(btn);
  });
  window.MPTour = { start };
})();
