(function () {
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const AREA = ["Penjualan & Promosi", "Harga & Produk", "Stok & Operasional"];
  const STAT = { approved: "Disetujui", snoozed: "Ditunda", rejected: "Ditolak" };
  let busy = false, draft = "";

  // hanya data yang benar-benar disimpan pengguna; data contoh tidak dikirim
  function toko() {
    const sales = get("nl_sales_v2") || [], rep = (get("mp_reps") || [])[0];
    return {
      profil: get("mp_biz"),
      produk: (get("mp_products") || []).slice(0, 30).map((p) => {
        const s = sales.find((x) => x.id === p.id);
        return { nama: p.name, harga: p.price, hpp: p.hpp, target: p.units, terjual: s?.sold ?? null, bulanLalu: s?.lastMonth ?? null };
      }),
      stok: (get("nl_inv_v2") || []).slice(0, 30).map(({ id, ...i }) => i),
      analisis: rep ? { lokasi: rep.loc, radius: rep.radius, jumlahKompetitor: rep.n, tingkat: rep.level, skor: rep.score,
        kompetitor: (rep.comps || []).slice(0, 10).map((c) => c.name), penduduk: rep.demo } : null
    };
  }

  async function call(path, body) {
    const r = await fetch((window.API_BASE || "") + "/api/ai/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .catch(() => { throw new Error("Tidak bisa terhubung. Cek internet."); });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : d.message || "Permintaan gagal.");
    return d;
  }

  function strategi(msg = "") {
    const el = document.getElementById("v-strategi");
    const last = get("mp_ai_strategy"), ready = toko().produk.length;
    el.innerHTML = `<div class="page"><div class="hd"><div><h1>Strategi AI</h1>
      <p class="muted">Tulis masalah atau target tokomu, lalu AI menyusun 3 strategi.</p></div></div>
      <div class="nl-card">${ready ? "" : `<p>Simpan dulu daftar produkmu di <a href="#/harga">List produk</a>.</p>`}
        <textarea id="aiQ" rows="3" maxlength="500" style="width:100%" aria-label="Permintaan strategi" placeholder="Contoh: penjualan sore sepi, gimana menaikkannya?">${esc(draft)}</textarea>
        <button id="aiGo" class="btn p" type="button" ${busy || !ready ? "disabled" : ""}>${busy ? "Menyusun…" : "Buat Strategi"}</button>
        <p role="status">${esc(msg)}</p></div>
      ${last ? `<p class="muted">Permintaan: ${esc(last.q)}</p><div class="nl-agent-grid">${last.kartu.map((k, i) => `<div class="nl-agent">
        <div class="role">${AREA[i]}</div><h4>${esc(k.judul)}</h4><p class="muted">${esc(k.alasan)}</p>
        <ul>${k.langkah.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        <div class="nl-actions">${[["approved", "Setujui"], ["snoozed", "Tunda"], ["rejected", "Tolak"]].map(([v, t]) => `<button type="button" class="btn s ${k.status === v ? "p" : ""}" data-i="${i}" data-v="${v}">${t}</button>`).join("")}</div>
        ${k.status ? `<small>Status: ${STAT[k.status]}</small>` : ""}</div>`).join("")}</div>` : ""}</div>`;
    const q = el.querySelector("#aiQ");
    q.oninput = () => { draft = q.value; };
    el.querySelector("#aiGo").onclick = async () => {
      const text = q.value.trim();
      if (text.length < 3) return strategi("Tulis permintaanmu dulu.");
      busy = true; strategi();
      let note = "";
      try {
        const d = await call("strategy", { pesan: text, toko: toko() });
        if (d.relevan) localStorage.setItem("mp_ai_strategy", JSON.stringify({ q: text, kartu: d.kartu }));
        else note = "Permintaan itu di luar topik usaha.";
      } catch (e) { note = e.message; }
      busy = false; strategi(note);
    };
    el.querySelectorAll("[data-v]").forEach((b) => { b.onclick = () => {
      last.kartu[b.dataset.i].status = b.dataset.v;
      localStorage.setItem("mp_ai_strategy", JSON.stringify(last)); strategi();
    }; });
  }

  function chat() {
    const drawer = document.getElementById("naraDrawer");
    drawer.insertAdjacentHTML("beforeend", `<div id="aiLog" class="nara-body" aria-live="polite"></div>
      <form id="aiForm" style="display:flex;gap:6px;padding:10px"><input id="aiIn" autocomplete="off" maxlength="500" required aria-label="Pesan untuk Nara" placeholder="Tanya soal tokomu…" style="flex:1;min-width:0"><button class="btn p">Kirim</button></form>`);
    const log = drawer.querySelector("#aiLog"), form = drawer.querySelector("#aiForm"), input = drawer.querySelector("#aiIn"), history = [];
    const add = (text, me) => {
      const d = document.createElement("div");
      d.className = "nara-tip"; d.style.whiteSpace = "pre-wrap"; if (me) d.style.marginLeft = "32px";
      d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
    };
    let waiting = false;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (waiting || text.length < 3) return;
      waiting = true; input.value = ""; add(text, true);
      const out = add("Mengetik…");
      try {
        const d = await call("chat", { pesan: text, toko: toko(), riwayat: history.slice(-6) });
        out.classList.add("md"); out.innerHTML = window.md(d.jawaban); log.scrollTop = out.offsetTop - log.offsetTop;
        history.push({ role: "user", content: text }, { role: "assistant", content: String(d.jawaban).slice(0, 4000) });
      } catch (err) { out.textContent = err.message; }
      waiting = false;
    };
  }
  document.addEventListener("DOMContentLoaded", chat);
  window.MPAI = { strategi: () => strategi() };
})();
