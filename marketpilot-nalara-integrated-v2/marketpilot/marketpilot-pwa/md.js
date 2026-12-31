/* Ubah Markdown jawaban Nara jadi HTML. Teks di-escape dulu supaya aman. */
(function () {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const inline = (s) => {
    const codes = [];
    return esc(s.replace(/\u0000/g, ""))
      .replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/~~(.+?)~~/g, "<s>$1</s>")
      .replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?![*\w])/g, "$1<i>$2</i>")
      .replace(/&lt;br\s*\/?&gt;/g, "<br>")
      .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  };
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const isSep = (l) => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*(:?-{2,}:?)?\s*$/.test(l || "");
  const ITEM = /^\s*([-*+•]|\d+[.)])\s+(.*)$/;

  window.md = function (text) {
    const lines = String(text ?? "").replace(/\r/g, "").split("\n");
    let out = "", i = 0, m;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*```/.test(l)) {
        const code = [];
        while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
        i++; out += `<pre><code>${esc(code.join("\n"))}</code></pre>`;
      } else if (l.includes("|") && isSep(lines[i + 1])) {
        const row = (line, tag) => `<tr>${cells(line).map((c) => `<${tag}>${inline(c)}</${tag}>`).join("")}</tr>`;
        out += `<div class="md-t"><table>${row(l, "th")}`;
        for (i += 2; i < lines.length && lines[i].includes("|"); i++) out += row(lines[i], "td");
        out += "</table></div>";
      } else if ((m = l.match(/^\s*#{1,6}\s+(.*)$/))) { out += `<h4>${inline(m[1])}</h4>`; i++; }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out += "<hr>"; i++; }
      else if (/^\s*>/.test(l)) { out += `<blockquote>${inline(l.replace(/^\s*>\s?/, ""))}</blockquote>`; i++; }
      else if ((m = l.match(ITEM))) {
        const tag = /\d/.test(m[1]) ? "ol" : "ul";
        out += tag === "ol" ? `<ol start="${parseInt(m[1], 10)}">` : "<ul>";
        while ((m = lines[i]?.match(ITEM)) && (/\d/.test(m[1]) ? "ol" : "ul") === tag) { out += `<li>${inline(m[2])}</li>`; i++; }
        out += `</${tag}>`;
      } else { if (l.trim()) out += `<p>${inline(l)}</p>`; i++; }
    }
    return out;
  };

  document.head.insertAdjacentHTML("beforeend", `<style>
    .md{white-space:normal!important;overflow-wrap:anywhere}
    .md p,.md ul,.md ol,.md pre,.md blockquote,.md h4,.md .md-t{margin:0 0 8px}
    .md>:last-child{margin-bottom:0}
    .md ul,.md ol{padding-left:20px}
    .md .md-t,.md pre{overflow-x:auto}
    .md table{border-collapse:collapse;font-size:12px}
    .md th,.md td{border:1px solid rgba(128,128,128,.4);padding:4px 8px;text-align:left;overflow-wrap:normal}
    .md blockquote{border-left:3px solid #635bff;padding-left:8px}
  </style>`);
})();