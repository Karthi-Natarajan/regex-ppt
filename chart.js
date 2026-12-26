"use strict";
// Draws the common chart types from the numbers saved in the file.
const points = (node, count) => {
  const out = [], cache = first(node, "strCache") || first(node, "numCache") || first(node, "strLit") || first(node, "numLit") || first(node, "lvl");
  for (const p of all(cache, "pt")) out[num(p, "idx")] = first(p, "v")?.textContent ?? "";
  out.length = Math.min(5000, Math.max(out.length, count || 0));
  return out;
};
const flag = (node, name) => { const n = child(node, name); return !!n && !["0", "false"].includes(n.getAttribute("val")); };
const valOf = (node, name) => child(node, name)?.getAttribute("val");
function niceStep(range, parts) {
  const raw = range / parts || 1, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
// Returns an SVG, or null when the chart type is not supported.
function drawChart(part, width, height, ctx) {
  const root = first(part.doc, "chart"), plot = child(root, "plotArea");
  if (!plot) return null;
  const kinds = ["barChart", "bar3DChart", "lineChart", "line3DChart", "areaChart", "area3DChart", "pieChart", "pie3DChart", "doughnutChart"];
  const groups = [...plot.children].filter(c => /Chart$/.test(c.localName));
  if (!groups.length || groups.some(g => !kinds.includes(g.localName))) return null;
  const W = width / 12700, H = height / 12700, out = svg("svg", { class: "stroke", viewBox: `0 0 ${W} ${H}` });
  const paint = (node, fallback) => { const f = fill(fillNode(child(node, "spPr")), ctx, part.rels); return f?.main ? css(f.main) : f === null ? "none" : fallback; };
  const accent = i => { const c = ctx.theme.colours[`accent${i % 6 + 1}`] || [90, 120, 140], k = 1 - Math.floor(i / 6) * 0.25; return css([...c.map(x => Math.round(x * Math.max(0.3, k))), 1]); };
  const base = first(child(part.doc.documentElement, "txPr"), "defRPr"), size = clamp(num(base, "sz", 1000) / 100, 5, 24);
  const ink = css(fill(fillNode(base), ctx, part.rels)?.main || [...(ctx.theme.colours[ctx.map.tx1] || [0, 0, 0]), 1]);
  const put = (tag, attrs) => { const n = svg(tag, attrs); out.append(n); return n; };
  const sizeOf = node => { const z = first(child(node, "txPr"), "defRPr")?.getAttribute("sz"); return z ? clamp(Number(z) / 100, 5, 24) : size; };
  // Old chart styles: 1 is grey, 2 uses every accent, 3 to 8 use shades of one accent
  const style = (num(first(part.doc, "style"), "val", 2) % 100 - 1) % 8;
  const shade = (i, count) => {
    if (style === 1) return accent(i);
    const grey = style === 0, base = grey ? [110, 110, 110] : ctx.theme.colours[`accent${style - 1}`] || [90, 120, 140], f = -0.7 + 1.4 * (i + 1) / (count + 1);
    return css([...base.map(c => Math.round(clamp(gamma(f < 0 ? linear(c) * (1 + f) : linear(c) * (1 - f) + f), 0, 255))), 1]);
  };
  const label = (x, y, value, anchor = "middle", s = size, paint = ink) => { const t = put("text", { x, y, "text-anchor": anchor, "font-size": s, fill: paint }); t.textContent = value; return t; };
  const show = (v, code) => /%/.test(code || "") ? +(v * 100).toFixed(1) + "%" : Math.abs(v) >= 1000 && /,/.test(code || "") ? Math.round(v).toLocaleString("en") : String(+v.toFixed(2));

  let n = 0;
  const data = groups.map(g => ({ g, kind: g.localName, series: all(g, "ser").map(s => {
    const values = points(child(s, "val")).map(v => v === undefined || v === "" ? null : Number(v)).map(v => Number.isFinite(v) ? v : null), i = num(child(s, "idx"), "val", n++);
    return { node: s, name: points(child(s, "tx"))[0] || first(child(s, "tx"), "v")?.textContent || `Series ${i + 1}`, values, cats: points(child(s, "cat")), i, colour: paint(s, null), code: first(child(s, "val"), "formatCode")?.textContent };
  }) }));
  const series = data.flatMap(d => d.series), round = /pie|doughnut/.test(data[0].kind);
  if (!series.length) return null;
  const cats = series.map(s => s.cats).sort((a, b) => b.length - a.length)[0], total = Math.max(...series.map(s => s.values.length), 1);
  for (const s of series) if (!s.colour || s.colour === "none") {
    const lineFill = fill(fillNode(child(child(s.node, "spPr"), "ln")), ctx, part.rels);
    s.colour = lineFill?.main ? css(lineFill.main) : s.colour || shade(s.i, series.length);
  }

  let L = 4, T = 4, R = W - 4, B = H - 4;
  const title = child(root, "title"), words = title && (all(title, "t").map(t => t.textContent).join("") || (series.length === 1 ? series[0].name : ""));
  if (words && !flag(root, "autoTitleDeleted")) { const t = label(W / 2, T + size * 1.5, words, "middle", size * 1.3); if (all(title, "rPr").some(r => on(r.getAttribute("b")))) t.setAttribute("font-weight", 700); T += size * 2.4; }
  const legend = child(root, "legend");
  const slices = round && Array.from({ length: total }, (_, i) => paint(all(series[0].node, "dPt").find(d => valOf(d, "idx") === String(i)), null) || shade(i, total));
  part.tints = { series: series.map(s => s.colour), slices }; // read by the editor when it opens a file
  if (legend) {
    const size = sizeOf(legend);
    const items = round ? slices.map((c, i) => [c, cats[i] ?? String(i + 1)]) : series.map(s => [s.colour, s.name]), pos = valOf(legend, "legendPos") || "r";
    const wide = items.map(([, t]) => size * (1.6 + 0.52 * String(t).length));
    if (pos === "t" || pos === "b") {
      const y = pos === "t" ? T + size : B - size * 0.4; let x = (W - wide.reduce((a, b) => a + b, 0)) / 2;
      items.forEach(([c, t], i) => { put("rect", { x, y: y - size * 0.6, width: size * 0.6, height: size * 0.6, fill: c }); label(x + size * 0.85, y, t, "start", size); x += wide[i]; });
      pos === "t" ? T += size * 1.8 : B -= size * 1.8;
    } else {
      const w = Math.min(W * 0.4, Math.max(...wide)), x = pos === "l" ? L : R - w; let y = (T + B) / 2 - items.length * size * 0.7 + size;
      for (const [c, t] of items) { put("rect", { x, y: y - size * 0.6, width: size * 0.6, height: size * 0.6, fill: c }); label(x + size * 0.85, y, t, "start", size); y += size * 1.4; }
      pos === "l" ? L += w + size / 2 : R -= w + size / 2;
    }
  }
  if (R - L < 10 || B - T < 10) return out;

  if (round) {
    const values = series[0].values.map(v => Math.max(0, v || 0)), sum = values.reduce((a, b) => a + b, 0) || 1, cx = (L + R) / 2, cy = (T + B) / 2, r = Math.min(R - L, B - T) / 2 * 0.95;
    const hole = data[0].kind === "doughnutChart" ? r * num(child(data[0].g, "holeSize"), "val", 50) / 100 : 0;
    let a = num(child(data[0].g, "firstSliceAng"), "val") / 180 * Math.PI;
    const at = (ang, rad) => `${cx + rad * Math.sin(ang)} ${cy - rad * Math.cos(ang)}`;
    const labels = child(series[0].node, "dLbls") || child(data[0].g, "dLbls");
    const labelInk = css(colour(fillNode(first(child(labels, "txPr"), "defRPr")), ctx) || [...(ctx.theme.colours[ctx.map.tx1] || [0, 0, 0]), 1]);
    values.forEach((v, i) => {
      const sweep = Math.min(v / sum, 0.99999) * 2 * Math.PI, big = sweep > Math.PI ? 1 : 0, b = a + sweep;
      if (v) put("path", { d: hole ? `M${at(a, r)}A${r} ${r} 0 ${big} 1 ${at(b, r)}L${at(b, hole)}A${hole} ${hole} 0 ${big} 0 ${at(a, hole)}Z` : `M${cx} ${cy}L${at(a, r)}A${r} ${r} 0 ${big} 1 ${at(b, r)}Z`, fill: slices[i], stroke: "#fff", "stroke-width": 0.7 });
      const t = flag(labels, "showPercent") ? Math.round(v / sum * 100) + "%" : flag(labels, "showVal") ? show(v, series[0].code) : "";
      if (v && t) { const m = (a + b) / 2, q = hole ? (r + hole) / 2 : r * 0.65; label(cx + q * Math.sin(m), cy - q * Math.cos(m) + size * 0.35, t, "middle", size, labelInk); }
      a = b;
    });
    return out;
  }

  const side = valOf(data[0].g, "barDir") === "bar", valAx = child(plot, "valAx"), catAx = child(plot, "catAx") || child(plot, "dateAx");
  const mode = d => valOf(d.g, "grouping") || "standard", stacked = d => /stacked/i.test(mode(d));
  let lo = 0, hi = 0;
  for (const d of data) {
    const full = mode(d) === "percentStacked";
    for (let i = 0; i < total; i++) {
      const vs = d.series.map(s => s.values[i] || 0);
      if (full) { const t = vs.reduce((a, b) => a + Math.abs(b), 0) || 1; d.series.forEach(s => { if (s.values[i]) s.values[i] /= t; }); hi = 1; }
      else if (stacked(d)) { hi = Math.max(hi, vs.filter(v => v > 0).reduce((a, b) => a + b, 0)); lo = Math.min(lo, vs.filter(v => v < 0).reduce((a, b) => a + b, 0)); }
      else { hi = Math.max(hi, ...vs); lo = Math.min(lo, ...vs); }
    }
  }
  const scaling = child(valAx, "scaling"), fixed = name => { const v = valOf(scaling, name); return v === null || v === undefined || isNaN(v) ? undefined : Number(v); };
  if (hi === lo) hi = lo + 1;
  let step = Number(valOf(valAx, "majorUnit")); if (!(step > 0)) step = niceStep(hi - lo, clamp((side ? (R - L) / 3 : B - T) / (sizeOf(valAx) * 1.6), 2, 10));
  const percent = data.every(d => mode(d) === "percentStacked");
  const max = fixed("max") ?? (percent ? 1 : (Math.floor(hi / step + 0.05) + 1) * step), min = fixed("min") ?? (lo < 0 ? Math.floor(lo / step) * step : 0);
  if (!(max > min)) return null;
  if ((max - min) / step > 40) step = niceStep(max - min, 5);
  const ticks = []; for (let v = min; v <= max + step / 1000; v += step) ticks.push(v);
  const code = percent ? "0%" : child(valAx, "numFmt")?.getAttribute("formatCode") || series[0].code, marks = ticks.map(v => show(v, code));
  const vs = sizeOf(valAx), cs = sizeOf(catAx);
  const valWide = flag(valAx, "delete") ? 0 : side ? vs * 1.5 : Math.max(...marks.map(m => m.length)) * vs * 0.55 + vs * 0.5;
  const catWide = flag(catAx, "delete") ? 0 : side ? Math.min(W * 0.35, Math.max(1, ...cats.map(c => String(c ?? "").length)) * cs * 0.52 + cs * 0.5) : cs * 1.5;
  side ? (L += catWide, B -= valWide, R -= size) : (L += valWide, B -= catWide, T += size * 0.5);
  if (R - L < 5 || B - T < 5) return out;
  const pos = v => { const k = (clamp(v, min, max) - min) / (max - min); return side ? L + k * (R - L) : B - k * (B - T); };
  ticks.forEach((v, i) => {
    const p = pos(v);
    if (child(valAx, "majorGridlines")) put("line", side ? { x1: p, x2: p, y1: T, y2: B, stroke: ink, "stroke-opacity": 0.2, "stroke-width": 0.6 } : { x1: L, x2: R, y1: p, y2: p, stroke: ink, "stroke-opacity": 0.2, "stroke-width": 0.6 });
    if (valWide) side ? label(p, B + vs * 1.2, marks[i], "middle", vs) : label(L - vs * 0.4, p + vs * 0.35, marks[i], "end", vs);
  });
  const band = (side ? B - T : R - L) / total, zero = pos(0), mid = i => side ? B - (i + 0.5) * band : L + (i + 0.5) * band;
  if (catWide) {
    const every = side ? Math.ceil(cs * 1.1 / band) : Math.ceil(Math.max(1, ...cats.map(c => String(c ?? "").length)) * cs * 0.45 / band);
    for (let i = 0; i < total; i += Math.max(1, every)) side ? label(L - cs * 0.4, mid(i) + cs * 0.35, cats[i] ?? i + 1, "end", cs) : label(mid(i), B + cs * 1.2, cats[i] ?? i + 1, "middle", cs);
  }
  for (const d of data) {
    const up = Array(total).fill(0), down = Array(total).fill(0), stack = stacked(d);
    if (/^bar/.test(d.kind)) {
      const gap = num(child(d.g, "gapWidth"), "val", 150) / 100, lap = stack ? 1 : num(child(d.g, "overlap"), "val") / 100, k = stack ? 1 : d.series.length;
      const bar = band / (k - (k - 1) * lap + gap), start = -(bar * (k - (k - 1) * lap)) / 2;
      d.series.forEach((s, j) => s.values.forEach((v, i) => {
        if (!v) return;
        const from = stack ? v > 0 ? up[i] : down[i] : 0; if (stack) v > 0 ? up[i] += v : down[i] += v;
        const a = pos(from), b = pos(from + v), offset = start + (stack ? 0 : j * bar * (1 - lap)), c = side ? mid(i) - offset - bar : mid(i) + offset;
        const own = paint(all(s.node, "dPt").find(p => valOf(p, "idx") === String(i)), null) || (flag(d.g, "varyColors") && series.length === 1 && !fillNode(child(s.node, "spPr")) ? shade(i, total) : s.colour);
        put("rect", side ? { x: Math.min(a, b), y: c, width: Math.abs(a - b), height: bar, fill: own } : { x: c, y: Math.min(a, b), width: bar, height: Math.abs(a - b), fill: own });
        const labels = child(s.node, "dLbls") || child(d.g, "dLbls");
        if (flag(labels, "showVal")) side ? label(stack ? (a + b) / 2 : b + size * 0.3, c + bar / 2 + size * 0.35, show(v, s.code), stack ? "middle" : "start") : label(c + bar / 2, stack ? (a + b) / 2 + size * 0.35 : b - size * 0.3, show(v, s.code));
      }));
    } else for (const s of d.series) {
      const tops = [], floor = [];
      s.values.forEach((v, i) => { if (v === null && !stack) return; floor.push([mid(i), pos(up[i])]); const y = (stack ? up[i] : 0) + (v || 0); if (stack) up[i] = y; tops.push([mid(i), pos(y)]); });
      if (!tops.length) continue;
      if (/^area/.test(d.kind)) put("polygon", { points: [...tops, ...(stack ? floor.reverse() : [[tops.at(-1)[0], zero], [tops[0][0], zero]])].join(" "), fill: s.colour });
      else {
        put("polyline", { points: tops.join(" "), fill: "none", stroke: s.colour, "stroke-width": 2, "stroke-linejoin": "round" });
        if (flag(d.g, "marker") && valOf(child(s.node, "marker"), "symbol") !== "none") for (const [x, y] of tops) put("circle", { cx: x, cy: y, r: 2.4, fill: s.colour });
      }
      if (flag(child(s.node, "dLbls") || child(d.g, "dLbls"), "showVal")) { let k = 0; s.values.forEach(v => { if (v === null) { if (stack) k++; return; } const [x, y] = tops[k++]; label(x, y - size * 0.5, show(v, s.code)); }); }
    }
  }
  put("line", side ? { x1: zero, x2: zero, y1: T, y2: B, stroke: ink, "stroke-opacity": 0.5 } : { x1: L, x2: R, y1: zero, y2: zero, stroke: ink, "stroke-opacity": 0.5 });
  return out;
}
