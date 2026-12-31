/* pintasan di Beranda */
addEventListener("load", () => {
  const head = document.querySelector("#v-beranda .page>:first-child");
  head?.insertAdjacentHTML("afterend", `<nav class="quick" aria-label="Pintasan">${[
    ["performa", "Catat penjualan", "Omzet dan target"], ["inventaris", "Cek stok", "Bahan hampir habis"],
    ["strategi", "Susun strategi", "3 saran dari AI"], ["nara", "Tanya Nara", "Obrolan soal tokomu"]
  ].map(([r, t, d]) => `<a href="#/${r}">${t}<span>${d}</span></a>`).join("")}</nav>`);
});

/* cegah Chrome menawarkan "Simpan alamat?": form aplikasi ini bukan data pribadi untuk autofill */
(function () {
  const off = () => document.querySelectorAll("form, input:not([type=password]), textarea").forEach((el) => {
    if (el.getAttribute("autocomplete") !== "nalara-off") el.setAttribute("autocomplete", "nalara-off");
  });
  off();
  new MutationObserver(off).observe(document.body, { childList: true, subtree: true });
})();
