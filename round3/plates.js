
(function () {
  const F = "'DIN Alternate','Bahnschrift','DIN Condensed','Arial Narrow',sans-serif";
  const H = "'PingFang SC','Heiti SC','Microsoft YaHei','Noto Sans SC',sans-serif";
  const J = "'Hiragino Sans','Yu Gothic','Noto Sans JP',sans-serif";
  const K = "'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  const S = "'Snell Roundhand','Brush Script MT','Segoe Script',cursive";
  const SERIF = "'Didot','Bodoni 72','Times New Roman',serif";
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const svg = (w, h, inner) =>
    `<svg class="plate-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img">${inner}</svg>`;
  const T = (x, y, s, size, fill, o = {}) =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${o.a || "middle"}" font-family="${o.f || F}" font-weight="${o.w || 700}" letter-spacing="${o.ls || 0}"${o.len ? ` textLength="${o.len}" lengthAdjust="spacingAndGlyphs"` : ""}${o.style ? ` style="${o.style}"` : ""}>${s}</text>`;
  const fit = (t, per, max) => Math.round(Math.min(max, per * Math.max(1, [...t].length)));
  const base = (w, h, bg, o = {}) => {
    const r = o.r ?? 10, i = o.inset ?? 6;
    return (
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${r}" fill="${bg}" stroke="${o.edge || "rgba(0,0,0,.35)"}" stroke-width="2"/>` +
      (o.line ? `<rect x="${i}" y="${i}" width="${w - 2 * i}" height="${h - 2 * i}" rx="${Math.max(2, r - i / 2)}" fill="none" stroke="${o.line}" stroke-width="${o.lw || 3}"/>` : "")
    );
  };
  const holes = (pts, c = "rgba(0,0,0,.28)") => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${c}"/>`).join("");
  const stars = (cx, cy, r, c = "#ffcc00") =>
    Array.from({ length: 12 }, (_, k) => {
      const a = (k / 12) * Math.PI * 2;
      return `<circle cx="${(cx + r * Math.sin(a)).toFixed(1)}" cy="${(cy - r * Math.cos(a)).toFixed(1)}" r="1.9" fill="${c}"/>`;
    }).join("");

  
  function eu(t, o) {
    const w = o.w || 520, h = o.h || 110, bg = o.bg || "#fff", fg = o.fg || "#111";
    const bw = o.cc ? 46 : 0, rw = o.right ? 46 : 0, bc = o.band || "#003399";
    let s = base(w, h, bg, { line: o.line === undefined ? fg : o.line, lw: 3, r: 9 });
    if (o.cc) {
      s += `<rect x="5" y="5" width="${bw}" height="${h - 10}" rx="6" fill="${bc}"/><rect x="28" y="5" width="${bw - 23}" height="${h - 10}" fill="${bc}"/>`;
      s += o.nostars ? "" : stars(28, 36, 13);
      s += T(28, h - 16, o.cc, 24, "#fff", { f: F });
    }
    if (o.right) {
      s += `<rect x="${w - 5 - rw}" y="5" width="${rw}" height="${h - 10}" rx="6" fill="${bc}"/><rect x="${w - 5 - rw}" y="5" width="${rw - 23}" height="${h - 10}" fill="${bc}"/>`;
      s += T(w - 5 - rw / 2, h - 16, o.right, 22, "#fff");
    }
    const cx = (bw + 5 + w - rw - 5) / 2;
    s += T(cx, h * 0.5 + 31, esc(t), 88, fg, { f: o.f || F, len: fit(t, 44, w - bw - rw - 56), ls: 2 });
    if (o.foot) s += T(cx, h - 9, o.foot, 11, fg, { w: 600, ls: 1.5 });
    return svg(w, h, s);
  }

  
  function us(t, o) {
    const w = o.w || 305, h = o.h || 152, fg = o.fg || "#111";
    let s = base(w, h, o.bg || "#fff", { line: o.line || "rgba(0,0,0,.18)", lw: 2, r: 13, inset: 5 });
    if (o.art) s += o.art(w, h);
    s += holes([[24, 17], [w - 24, 17], [24, h - 17], [w - 24, h - 17]]);
    if (o.top) s += T(w / 2, h * 0.235, o.top, o.topSize || h * 0.16, o.topFill || fg, { f: o.topFont || F, w: o.topW || 700, ls: o.topLs ?? 2 });
    s += T(w / 2, h * 0.735, esc(t), h * 0.52, fg, { len: fit(t, w * 0.118, w - 44), ls: 1 });
    if (o.bottom) s += T(w / 2, h * 0.925, o.bottom, h * 0.085, o.bottomFill || fg, { w: 600, ls: 1.5 });
    return svg(w, h, s);
  }

  
  function cn(t, o) {
    const w = o.w || 440, h = 140, fg = o.fg || "#fff";
    const chars = [...t];
    let s = "";
    if (o.grad) s += `<defs><linearGradient id="${o.grad}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4fbf2"/><stop offset="1" stop-color="#34b352"/></linearGradient></defs>`;
    s += base(w, h, o.grad ? `url(#${o.grad})` : o.bg, { line: o.line || fg, lw: 3.5, r: 12, inset: 7 });
    s += holes([[w * 0.2, 15], [w * 0.8, 15]], "rgba(255,255,255,.45)");
    const body = `<tspan font-family="${H}" font-weight="900">${esc(chars[0] || "")}</tspan>${esc(chars.slice(1).join(""))}`;
    s += T(w / 2, 106, body, 94, fg, { len: fit(t, 50, w - 56) });
    return svg(w, h, s);
  }

  const L = [
    { id: "blank-long", name: "Blank · Long", region: "Blank", size: [520, 110], fmt: "Anything goes", def: "YOUR TEXT", draw: (t) => eu(t, { line: "#111" }) },
    { id: "blank-us", name: "Blank · Americas", region: "Blank", size: [305, 152], fmt: "Anything goes", def: "YOURS", draw: (t) => us(t, {}) },
    { id: "blank-cn", name: "Blank · 440 × 140", region: "Blank", size: [440, 140], fmt: "Anything goes", def: "CUSTOM", draw: (t) => svg(440, 140, base(440, 140, "#fff", { line: "#111", lw: 3.5, r: 12, inset: 7 }) + T(220, 104, esc(t), 90, "#111", { len: fit(t, 50, 380) })) },
    { id: "blank-tall", name: "Blank · Two rows", region: "Blank", size: [330, 165], fmt: "Anything goes", def: "AB 12", draw: (t) => svg(330, 165, base(330, 165, "#fff", { line: "#111", lw: 3, r: 10 }) + T(165, 60, "TOP ROW", 34, "#111", { ls: 3 }) + T(165, 142, esc(t), 86, "#111", { len: fit(t, 46, 270) })) },
    { id: "cn-blue", name: "China · Passenger", region: "Asia", size: [440, 140], fmt: "Province + letter + 5 characters", def: "京A·88D62", draw: (t) => cn(t, { bg: "#1b4db3" }) },
    { id: "cn-green", name: "China · New energy", region: "Asia", size: [480, 140], fmt: "Province + letter + 6 characters", def: "粤B·D12345", draw: (t) => cn(t, { w: 480, grad: "gcn" + Math.random().toString(36).slice(2, 7), fg: "#111", line: "#111" }) },
    { id: "cn-yellow", name: "China · Heavy vehicle", region: "Asia", size: [440, 140], fmt: "Province + letter + 5 characters", def: "沪A·3K907", draw: (t) => cn(t, { bg: "#f2c200", fg: "#111", line: "#111" }) },
    { id: "jp", name: "Japan · Private", region: "Asia", size: [330, 165], fmt: "Office + class / kana + 4 digits", def: "12-34",
      draw: (t) => svg(330, 165, base(330, 165, "#fff", { line: "#0b5d3b", lw: 3, r: 10 }) + holes([[38, 30], [292, 30]], "#9aa") +
        T(165, 58, "品川 330", 44, "#0b5d3b", { f: J, w: 800, ls: 2 }) + T(48, 132, "さ", 46, "#0b5d3b", { f: J, w: 800 }) +
        T(198, 143, esc(t), 100, "#0b5d3b", { len: fit(t, 44, 230) })) },
    { id: "kr", name: "South Korea · Passenger", region: "Asia", size: [520, 110], fmt: "3 digits + hangul + 4 digits", def: "123가 4568", draw: (t) => eu(t, { cc: "KOR", band: "#1d4fa3", nostars: true, f: K }) },
    { id: "kp", name: "North Korea · State", region: "Asia", size: [520, 110], fmt: "City + 2 digits - 4 digits", def: "평양 12-3456", draw: (t) => eu(t, { bg: "#1c3f94", fg: "#fff", f: K }) },
    { id: "in", name: "India · Private", region: "Asia", size: [500, 120], fmt: "State + district + letters + 4 digits", def: "MH 12 AB 1234", draw: (t) => eu(t, { w: 500, h: 120, cc: "IND", nostars: true }) },
    { id: "de", name: "Germany", region: "Europe", size: [520, 110], fmt: "District + letters + digits", def: "B MW 1234", draw: (t) => eu(t, { cc: "D" }) },
    { id: "uk", name: "United Kingdom · Rear", region: "Europe", size: [520, 111], fmt: "2 letters + age code + 3 letters", def: "AB12 CDE", draw: (t) => eu(t, { cc: "UK", bg: "#f6cf17", line: null, nostars: true }) },
    { id: "fr", name: "France", region: "Europe", size: [520, 110], fmt: "AA-123-AA", def: "AB-123-CD", draw: (t) => eu(t, { cc: "F", right: "75" }) },
    { id: "nl", name: "Netherlands", region: "Europe", size: [520, 110], fmt: "Three groups of digits and letters", def: "12-ABC-3", draw: (t) => eu(t, { cc: "NL", bg: "#f5c518" }) },
    { id: "it", name: "Italy", region: "Europe", size: [520, 110], fmt: "AA 123 AA", def: "AB 123 CD", draw: (t) => eu(t, { cc: "I", right: "RM", line: null }) },
    { id: "ch", name: "Switzerland", region: "Europe", size: [520, 110], fmt: "Canton + up to 6 digits", def: "ZH 123456",
      draw: (t) => svg(520, 110, base(520, 110, "#fff", { r: 9 }) + `<rect x="20" y="33" width="44" height="44" rx="5" fill="#d52b1e"/><rect x="37" y="41" width="10" height="28" fill="#fff"/><rect x="28" y="50" width="28" height="10" fill="#fff"/>` +
        T(290, 86, esc(t), 88, "#111", { len: fit(t, 44, 400), ls: 2 })) },
    { id: "us-ca", name: "USA · California", region: "North America", size: [305, 152], fmt: "1ABC234", def: "7XYZ482", draw: (t) => us(t, { fg: "#14275c", top: "California", topFont: S, topFill: "#c8102e", topSize: 34, topLs: 0, bottom: "dmv.ca.gov", bottomFill: "#c8102e" }) },
    { id: "us-ny", name: "USA · New York", region: "North America", size: [305, 152], fmt: "ABC-1234", def: "KLM-5521", draw: (t) => us(t, { bg: "#f2b01e", fg: "#11224d", top: "NEW YORK", bottom: "EMPIRE STATE" }) },
    { id: "us-tx", name: "USA · Texas", region: "North America", size: [305, 152], fmt: "ABC-1234", def: "RDG-7741", draw: (t) => us(t, { top: "TEXAS", bottom: "THE LONE STAR STATE", art: (w) => `<path transform="translate(${w - 58} 13) scale(.9)" d="M12 0l3.5 8.2 8.9.8-6.7 5.9 2 8.7L12 19l-7.7 4.6 2-8.7L-.4 9l8.9-.8z" fill="#111"/>` }) },
    { id: "us-co", name: "USA · Colorado", region: "North America", size: [305, 152], fmt: "ABC-123", def: "MTN-303", draw: (t) => us(t, { bg: "#0f6a43", fg: "#fff", line: "rgba(255,255,255,.5)", bottom: "COLORADO", art: (w, h) => `<path d="M6 ${h * 0.4} L52 18 L84 44 L128 10 L170 46 L214 16 L258 40 L${w - 6} 22 V7 H6z" fill="#fff"/>` }) },
    { id: "ca-on", name: "Canada · Ontario", region: "North America", size: [305, 152], fmt: "ABCD 123", def: "CKWT 482", draw: (t) => us(t, { fg: "#123a8c", top: "ONTARIO", bottom: "YOURS TO DISCOVER" }) },
    { id: "mx", name: "Mexico · Mexico City", region: "North America", size: [305, 152], fmt: "A12-BCD", def: "M48-KTR", draw: (t) => us(t, { top: "CDMX", topFill: "#d6006d", bottom: "MÉXICO · TRANSPORTE PRIVADO", art: (w, h) => `<rect x="6" y="${h - 30}" width="${w - 12}" height="5" fill="#d6006d"/>` }) },
    { id: "br", name: "Brazil · Mercosur", region: "South America", size: [400, 130], fmt: "ABC1D23", def: "BRA2E19",
      draw: (t) => svg(400, 130, base(400, 130, "#fff", { line: "#111", lw: 3, r: 10 }) + `<rect x="7" y="7" width="386" height="27" rx="6" fill="#0a3a99"/>` + T(200, 27, "BRASIL", 19, "#fff", { ls: 5 }) + T(26, 122, "BR", 13, "#111", { w: 800 }) +
        T(208, 113, esc(t), 86, "#111", { len: fit(t, 46, 330), ls: 2 })) },
    { id: "ar", name: "Argentina · Mercosur", region: "South America", size: [400, 130], fmt: "AB 123 CD", def: "AG 759 LT",
      draw: (t) => svg(400, 130, base(400, 130, "#fff", { line: "#111", lw: 3, r: 10 }) + `<rect x="7" y="7" width="386" height="27" rx="6" fill="#0a3a99"/>` + T(200, 27, "REPÚBLICA ARGENTINA", 15, "#fff", { ls: 3 }) +
        T(200, 113, esc(t), 86, "#111", { len: fit(t, 40, 340), ls: 2 })) },
    { id: "eg", name: "Egypt · Private", region: "Africa", size: [350, 170], fmt: "Digits + Arabic letters", def: "١٢٣٤",
      draw: (t) => svg(350, 170, base(350, 170, "#fff", { line: "#111", lw: 3, r: 10 }) + `<rect x="7" y="7" width="336" height="50" rx="6" fill="#58b3e6"/>` + T(96, 42, "EGYPT", 28, "#111", { ls: 3 }) + T(254, 44, "مصر", 34, "#111", { f: "'Geeza Pro','Arial',sans-serif" }) +
        `<rect x="173.5" y="57" width="3" height="106" fill="#111"/>` + T(90, 138, esc(t), 70, "#111", { f: "'Geeza Pro','Arial',sans-serif", len: fit(t, 34, 150) }) + T(262, 134, "أ ب ج", 58, "#111", { f: "'Geeza Pro','Arial',sans-serif" })) },
    { id: "za", name: "South Africa · Gauteng", region: "Africa", size: [520, 113], fmt: "AB 12 CD GP", def: "BX 47 KL GP", draw: (t) => eu(t, { h: 113, fg: "#0b2a6b", line: "#0b2a6b" }) },
    { id: "ng", name: "Nigeria · Lagos", region: "Africa", size: [305, 152], fmt: "ABC-123DE", def: "LSD-482KJ", draw: (t) => us(t, { fg: "#0a3a8c", top: "LAGOS", topFill: "#0a7a3b", bottom: "CENTRE OF EXCELLENCE", bottomFill: "#0a7a3b" }) },
    { id: "ke", name: "Kenya", region: "Africa", size: [520, 110], fmt: "KAA 123A", def: "KDG 482X", draw: (t) => eu(t, { bg: "#f6cf17", line: "#111" }) },
    { id: "au-nsw", name: "Australia · New South Wales", region: "Oceania", size: [372, 134], fmt: "AB·12·CD", def: "CX·48·KT", draw: (t) => us(t, { w: 372, h: 134, bg: "#ffd21a", bottom: "NEW SOUTH WALES" }) },
    { id: "au-vic", name: "Australia · Victoria", region: "Oceania", size: [372, 134], fmt: "1AB·2CD", def: "1KT·4XR", draw: (t) => us(t, { w: 372, h: 134, fg: "#123a8c", bottom: "VICTORIA – THE EDUCATION STATE" }) },
    { id: "au-qld", name: "Australia · Queensland", region: "Oceania", size: [372, 134], fmt: "123·AB4", def: "482·KT7", draw: (t) => us(t, { w: 372, h: 134, fg: "#7a1230", bottom: "QUEENSLAND – SUNSHINE STATE" }) },
    { id: "nz", name: "New Zealand", region: "Oceania", size: [360, 125], fmt: "ABC123", def: "KTR482", draw: (t) => eu(t, { w: 360, h: 125, bg: "#fff", line: "#111" }) },
    { id: "x-neon", name: "Neon City", region: "Fictional", size: [520, 110], fmt: "Anything goes", def: "NE0N-77",
      draw: (t) => svg(520, 110, base(520, 110, "#0c0718", { line: "#ff2bd6", lw: 2.5, r: 9, edge: "#000" }) + T(260, 26, "NIGHT CITY · SECTOR 7", 13, "#35e6ff", { ls: 6, w: 600 }) +
        T(260, 92, esc(t), 76, "#fff", { len: fit(t, 52, 440), ls: 4, style: "filter:drop-shadow(0 0 5px #ff2bd6) drop-shadow(0 0 12px #ff2bd6)" })) },
    { id: "x-sunset", name: "Sunset Highway", region: "Fictional", size: [305, 152], fmt: "Anything goes", def: "DSRT·77",
      draw: (t) => us(t, { bg: "#f3e2bd", fg: "#4a2313", top: "SUNSET VALLEY", topFill: "#4a2313", bottom: "EST. 1977", art: (w, h) => `<rect x="6" y="${h * 0.3}" width="${w - 12}" height="9" fill="#e9a23b"/><rect x="6" y="${h * 0.3 + 9}" width="${w - 12}" height="9" fill="#d9632a"/><rect x="6" y="${h * 0.3 + 18}" width="${w - 12}" height="9" fill="#a8321f"/>` }) },
    { id: "x-mars", name: "Mars Colony", region: "Fictional", size: [520, 110], fmt: "Anything goes", def: "OLY-2099",
      draw: (t) => svg(520, 110, base(520, 110, "#b5462a", { line: "#ffe9d6", lw: 2.5, r: 9 }) + `<circle cx="60" cy="55" r="30" fill="#e98a52"/><circle cx="50" cy="46" r="7" fill="#c96a3b"/><circle cx="70" cy="64" r="10" fill="#c96a3b"/><circle cx="72" cy="40" r="4" fill="#c96a3b"/>` +
        T(300, 28, "MARS COLONY · OLYMPUS", 13, "#ffe9d6", { ls: 5, w: 600 }) + T(300, 92, esc(t), 74, "#ffe9d6", { len: fit(t, 46, 370), ls: 3 })) },
    { id: "x-mono", name: "Black Tie", region: "Fictional", size: [520, 110], fmt: "Anything goes", def: "ONE·0001",
      draw: (t) => svg(520, 110, base(520, 110, "#16171a", { line: "#f2f2f2", lw: 1.2, r: 4, inset: 9, edge: "#000" }) + T(260, 82, esc(t), 70, "#f2f2f2", { f: SERIF, w: 400, len: fit(t, 50, 430), ls: 6 }) + T(260, 100, "PRIVATE", 8, "#f2f2f2", { w: 500, ls: 6 })) },
    { id: "x-ocean", name: "Archipelago", region: "Fictional", size: [440, 140], fmt: "Anything goes", def: "ISL·4821",
      draw: (t) => svg(440, 140, base(440, 140, "#0f7c8a", { line: "#fff", lw: 3, r: 12, inset: 7 }) + `<path d="M8 112 q18 -14 36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 t36 0 V132 H8z" fill="#0a5f6b"/>` +
        T(220, 34, "ARCHIPELAGO FEDERATION", 14, "#d6f6f2", { ls: 5, w: 600 }) + T(220, 100, esc(t), 76, "#fff", { len: fit(t, 46, 380), ls: 3 })) },
  ];

  const byId = Object.fromEntries(L.map((p) => [p.id, p]));
  const state = { id: "cn-blue", text: null, region: "All" };
  const REGIONS = ["All", "Blank", "Asia", "Europe", "North America", "South America", "Africa", "Oceania", "Fictional"];
  const $$ = (q, r = document) => [...r.querySelectorAll(q)];

  function tile(p) {
    return `<button class="tile${p.id === state.id ? " on" : ""}" data-pick="${p.id}" title="${p.name}"><span class="tile-plate">${p.draw(p.def)}</span><span class="tile-name">${p.name}</span><span class="tile-sub">${p.size[0]} × ${p.size[1]} mm</span></button>`;
  }
  function paint() {
    const p = byId[state.id], text = state.text ?? p.def;
    $$("[data-stage]").forEach((e) => (e.innerHTML = p.draw(text || " ")));
    const info = { name: p.name, region: p.region, fmt: p.fmt, w: p.size[0] + " mm", h: p.size[1] + " mm", size: `${p.size[0]} × ${p.size[1]} mm`, px: `${Math.round((p.size[0] / 25.4) * 300)} × ${Math.round((p.size[1] / 25.4) * 300)} px` };
    $$("[data-info]").forEach((e) => (e.textContent = info[e.dataset.info] ?? ""));
    $$("[data-text]").forEach((e) => { if (document.activeElement !== e) e.value = text; });
    $$("[data-gallery]").forEach((g) => {
      const lim = +g.dataset.limit || 999;
      if (g.dataset.grouped !== undefined) {
        g.innerHTML = REGIONS.slice(1).filter((r) => state.region === "All" || r === state.region)
          .map((r) => `<section class="g-sec"><h3 class="g-head">${r}<span>${L.filter((p) => p.region === r).length} samples</span></h3><div class="g-row">${L.filter((p) => p.region === r).map(tile).join("")}</div></section>`).join("");
      } else g.innerHTML = L.filter((p) => state.region === "All" || p.region === state.region).slice(0, lim).map(tile).join("");
    });
    $$("[data-filters]").forEach((f) => (f.innerHTML = REGIONS.map((r) => `<button class="chip${r === state.region ? " on" : ""}" data-filter="${r}">${r}</button>`).join("")));
  }
  document.addEventListener("click", (e) => {
    const pick = e.target.closest("[data-pick]"), f = e.target.closest("[data-filter]"), th = e.target.closest("[data-theme-set]");
    if (pick) { state.id = pick.dataset.pick; state.text = null; paint(); }
    if (f) { state.region = f.dataset.filter; paint(); }
    if (th) { document.body.dataset.theme = th.dataset.themeSet; $$("[data-theme-set]").forEach((b) => b.classList.toggle("on", b === th)); }
  });
  document.addEventListener("input", (e) => { if (e.target.matches("[data-text]")) { state.text = e.target.value; paint(); } });
  document.addEventListener("DOMContentLoaded", paint);
  window.Plates = { list: L, byId, state, paint };
})();
