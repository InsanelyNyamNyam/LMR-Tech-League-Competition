/* pintasan di Beranda */
addEventListener("load", () => {
  const head = document.querySelector("#v-beranda .page>:first-child");
  head?.insertAdjacentHTML("afterend", `<nav class="quick" aria-label="Pintasan">${[
    ["performa", "Catat penjualan", "Omzet dan target"], ["inventaris", "Cek stok", "Bahan hampir habis"],
    ["strategi", "Susun strategi", "3 saran dari AI"], ["nara", "Tanya Nara", "Obrolan soal tokomu"]
  ].map(([r, t, d]) => `<a href="#/${r}">${t}<span>${d}</span></a>`).join("")}</nav>`);
});
