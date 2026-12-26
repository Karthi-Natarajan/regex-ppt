"use strict";
// The presentation being edited, its themes and layouts, and how each object is drawn.
// Positions are in pixels on a 1280 x 720 slide (1 px = 9525 EMU). Text sizes are in points.
const EMU = 9525, PT = 4 / 3;
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- Themes ---------- */
// c: dk1 is the text colour and lt1 the background. deco: shapes behind every slide; cover: behind title slides.
const colourSet = list => Object.fromEntries(["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"].map((k, i) => [k, list.split(" ")[i]]));
const THEMES = [
  { name: "Harbour", major: "Bahnschrift", minor: "Segoe UI", c: colourSet("10222B FFFFFF 0C2431 E6EBEC 1F7A8C E07A3F F2B84B 5B8E55 7A5C99 B93A14 1F7A8C 7A5C99"),
    coverBack: "dk2", coverInk: "lt1", deco: [["rect", 0, 0, 20, 720, "accent1"]], cover: [["ellipse", 860, 70, 480, 480, "accent2"], ["diamond", 1010, 380, 300, 300, "accent3"]] },
  { name: "Plain", major: "Calibri", minor: "Calibri", c: colourSet("1B1F24 FFFFFF 3C4650 EEF0F2 2F6DB5 E0793A 4C9A6A C2453F 7A62A8 D9A925 2F6DB5 7A62A8"),
    coverBack: "lt1", coverInk: "dk1", deco: [], cover: [["rect", 80, 520, 160, 8, "accent1"]] },
  { name: "Night", major: "Segoe UI Semibold", minor: "Segoe UI", c: colourSet("F3F5F4 15191E C9D3D1 232A31 5CC8C0 FF8A5C F6CF65 8FB8FF D49BE0 9BD46A 8FB8FF D49BE0"),
    coverBack: "lt1", coverInk: "dk1", deco: [["rect", 0, 700, 1280, 20, "lt2"]], cover: [["rect", 0, 0, 1280, 26, "accent1"], ["ellipse", 960, 300, 560, 560, "lt2"], ["ellipse", 1060, 400, 360, 360, "accent2"]] },
  { name: "Journal", major: "Georgia", minor: "Georgia", c: colourSet("1D1D1F FFFFFF 5B1F24 F1EDEE A32D2D 2D5F7A C28B2C 5E7D4F 7B5578 4A4A4F 2D5F7A 7B5578"),
    coverBack: "accent1", coverInk: "lt1", deco: [["rect", 80, 40, 1120, 3, "accent1"]], cover: [["rect", 40, 40, 1200, 3, "lt1"], ["rect", 40, 677, 1200, 3, "lt1"]] },
  { name: "Meadow", major: "Trebuchet MS", minor: "Trebuchet MS", c: colourSet("1C2B1E FFFFFF 1E4A34 EDF3EA 2F7D4F F0A830 D9593D 3B7EA1 8A6BAF 90A83A 3B7EA1 8A6BAF"),
    coverBack: "dk2", coverInk: "lt1", deco: [["rect", 0, 690, 1280, 30, "accent1"]], cover: [["ellipse", -200, 520, 1000, 500, "accent1"], ["ellipse", 500, 580, 1100, 500, "accent6"], ["ellipse", 1000, 80, 150, 150, "accent2"]] },
  { name: "Signal", major: "Arial Black", minor: "Arial", c: colourSet("111111 FFFFFF 111111 F2F2F0 111111 FFD23F E4572E 2E86AB 6B7A8F A3A3A0 2E86AB 6B7A8F"),
    coverBack: "accent2", coverInk: "dk1", deco: [["rect", 0, 0, 1280, 22, "accent2"]], cover: [["rect", 0, 600, 1280, 120, "accent1"]] },
  { name: "Berry", major: "Century Gothic", minor: "Century Gothic", c: colourSet("2B1030 FFFFFF 4A1942 F6EDF4 B0306A F2994A 5B3E96 2A9D8F E9C46A 7D4E8A 5B3E96 7D4E8A"),
    coverBack: "dk2", coverInk: "lt1", deco: [["ellipse", 1180, -90, 190, 190, "accent1"]], cover: [["ellipse", 900, -140, 560, 560, "accent1"], ["ellipse", 1090, 330, 260, 260, "accent2"]] },
  { name: "Brick", major: "Cambria", minor: "Calibri", c: colourSet("2A2320 FFFFFF 43342E F3EFEC C0532F 3F6C7D E2A93B 6E8B4E 8C6A8E 9A8478 3F6C7D 8C6A8E"),
    coverBack: "lt2", coverInk: "dk1", deco: [["rect", 0, 0, 1280, 14, "accent1"]], cover: [["rect", 1020, 0, 40, 720, "accent3"], ["rect", 1060, 0, 220, 720, "accent1"]] },
];
const FONTS = ["Arial", "Arial Black", "Bahnschrift", "Calibri", "Cambria", "Candara", "Century Gothic", "Comic Sans MS", "Consolas", "Constantia", "Corbel", "Courier New", "Garamond", "Georgia", "Impact", "Segoe Print", "Segoe Script", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana"];

/* ---------- Colours: "accent1", "accent1/40" (40% lighter), "accent1/-25" (25% darker) or "#rrggbb" ---------- */
function rgbOf(ref, theme) {
  if (!ref) return [0, 0, 0];
  if (ref[0] === "#") return hex(ref.slice(1));
  const [slot, mod] = ref.split("/"), rgb = hex(theme.c[slot]);
  if (!mod) return rgb;
  const [h, s, l] = toHsl(rgb), m = Number(mod) / 100;
  return fromHsl([h, s, clamp(m > 0 ? l * (1 - m) + m : l * (1 + m), 0, 1)]).map(c => clamp(Math.round(c), 0, 255));
}
const hexOf = (ref, theme) => "#" + rgbOf(ref, theme).map(c => c.toString(16).padStart(2, "0")).join("");
// A fill is a colour, or { g: [colour, colour], a: angle }
const cssFill = (f, theme) => !f ? "transparent" : f.g ? `linear-gradient(${f.a + 90}deg, ${f.g.map(c => hexOf(c, theme)).join(", ")})` : hexOf(f, theme);

/* ---------- Layouts ---------- */
const run = (t = "", look = {}) => ({ ...look, t });
const para = (t = "", look = {}, more = {}) => ({ al: "l", ...more, runs: [run(t, look)] });
const holder = (ph, x, y, w, h, ts, prompt, more = {}) => ({ id: uid(), type: "shape", geom: "text", ph, prompt, x, y, w, h, ts, anchor: "t", text: [para("", {}, more.para)], ...more.item });
const BULLET = { bu: "•", bef: 8 };
const LAYOUTS = {
  title: ["Title slide", () => [holder("title", 80, 190, 760, 190, 54, "Click to add a title", { item: { anchor: "b" } }), holder("body", 80, 400, 760, 100, 24, "Click to add a subtitle")]],
  content: ["Title and text", () => [holder("title", 80, 50, 1120, 100, 36, "Click to add a title", { item: { anchor: "m" } }), holder("body", 80, 170, 1120, 490, 24, "Click to add text", { para: BULLET })]],
  two: ["Two columns", () => [holder("title", 80, 50, 1120, 100, 36, "Click to add a title", { item: { anchor: "m" } }), holder("body", 80, 170, 545, 490, 22, "Click to add text", { para: BULLET }), holder("body2", 655, 170, 545, 490, 22, "Click to add text", { para: BULLET })]],
  only: ["Title only", () => [holder("title", 80, 50, 1120, 100, 36, "Click to add a title", { item: { anchor: "m" } })]],
  section: ["Section", () => [holder("title", 80, 250, 760, 160, 44, "Click to add a section name", { item: { anchor: "m" } })]],
  blank: ["Blank", () => []],
};
const isCover = slide => slide.lay === "title" || slide.lay === "section";
const newSlide = lay => ({ id: uid(), lay, items: LAYOUTS[lay][1](), notes: "", trans: "" });
const newDoc = theme => ({ w: 1280, h: 720, theme: structuredClone(theme), slides: [newSlide("title")] });

/* ---------- Text ---------- */
// The look that applies where a piece of text does not set its own
function baseLook(it, slide, theme, cell) {
  if (it.type === "table") return cell[0] === 0 && it.head ? { s: it.ts || 16, c: "lt1", f: "+mn", b: true } : { s: it.ts || 16, c: "dk1", f: "+mn" };
  const title = it.ph === "title", ink = isCover(slide) && !slide.back ? theme.coverInk : "dk1";
  return { s: it.ts || 18, c: it.geom === "text" ? ink : "lt1", f: title ? "+mj" : "+mn", b: false };
}
const faceOf = (f, theme) => f === "+mj" ? theme.major : f === "+mn" ? theme.minor : f;
const RUN_KEYS = ["s", "c", "f", "b", "i", "u", "k", "h", "cap"];
const lookOf = r => Object.fromEntries(RUN_KEYS.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
const plain = paras => paras.map(p => p.runs.map(r => r.t).join("").replaceAll("\v", "\n")).join("\n");
const hasText = paras => paras?.some(p => p.runs.some(r => r.t));

function drawText(root, paras, base, theme) {
  root.replaceChildren(...paras.map(p => {
    const line = el("p"), { runs, ...rest } = p, big = Math.max(...runs.map(r => r.s ?? base.s));
    line.dataset.p = JSON.stringify(rest);
    line.style.textAlign = { c: "center", r: "right", j: "justify" }[p.al] || "left";
    line.style.lineHeight = 1.2 * (p.sp || 1);
    if (p.bef) line.style.marginTop = p.bef * PT + "px";
    const step = 27, level = p.lv || 0;
    if (p.bu || level) line.style.paddingLeft = (level + (p.bu ? 1 : 0)) * step + "px";
    line.style.fontSize = big * PT + "px";
    if (p.bu) {
      const first = { ...base, ...lookOf(runs[0]) };
      line.className = p.bu === "1" ? "num" : "dot"; line.dataset.mark = p.bu; line.dataset.lv = Math.min(level, 4);
      line.style.setProperty("--mark", hexOf(p.bc || first.c, theme)); line.style.setProperty("--back", step + "px");
      line.style.fontFamily = `"${faceOf(first.f, theme)}"`; line.style.fontSize = first.s * PT + "px";
    }
    for (const r of runs) {
      const s = el("span", "", r.t.replaceAll("\v", "\n")), look = { ...base, ...lookOf(r) };
      s.dataset.r = JSON.stringify(lookOf(r));
      Object.assign(s.style, { fontSize: look.s * PT + "px", color: look.h ? hexOf("hlink", theme) : hexOf(look.c, theme), fontFamily: `"${faceOf(look.f, theme).replace(/["\\]/g, "")}", Carlito, "Segoe UI", sans-serif`,
        fontWeight: look.b ? 700 : 400, fontStyle: look.i ? "italic" : "normal", textTransform: look.cap === "all" ? "uppercase" : "none", fontVariantCaps: look.cap === "small" ? "small-caps" : "normal", textDecoration: [(look.u || look.h) && "underline", look.k && "line-through"].filter(Boolean).join(" ") || "none" });
      line.append(s);
    }
    const last = runs.at(-1);
    if (runs.every(r => !r.t)) line.lastChild.append(el("br")); else if (last.t.endsWith("\v")) line.append(el("br"));
    return line;
  }));
}
// Reads the text back after the browser has changed it
function readText(root) {
  const out = [];
  let props = { al: "l" }, look = {};
  for (const p of root.children) {
    if (p.dataset.p) props = JSON.parse(p.dataset.p);
    const runs = [], walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const start = p.querySelector("[data-r]"); if (start) look = JSON.parse(start.dataset.r);
    for (let n; (n = walker.nextNode());) {
      const holder = n.parentElement.closest("[data-r]"); if (holder) look = JSON.parse(holder.dataset.r);
      if (n.data) runs.push(run(n.data.replace(/\r?\n/g, "\v").replaceAll("\u200b", ""), look));
    }
    out.push(tidyPara({ ...props, runs: runs.length ? runs : [run("", look)] }));
  }
  return out;
}
const sameLook = (a, b) => RUN_KEYS.every(k => a[k] === b[k]);
function tidyPara(p) {
  const runs = [];
  for (const r of p.runs) if (r.t) runs.length && sameLook(runs.at(-1), r) ? runs.at(-1).t += r.t : runs.push({ ...r });
  return { ...p, runs: runs.length ? runs : [{ ...p.runs[0], t: "" }] };
}
const paraLength = p => p.runs.reduce((n, r) => n + r.t.length, 0);
function part(p, from, to) {
  const out = []; let at = 0;
  for (const r of p.runs) { const a = Math.max(from - at, 0), b = Math.min(to - at, r.t.length); if (b > a) out.push({ ...r, t: r.t.slice(a, b) }); at += r.t.length; }
  return out;
}
// Change the look of the text between a and b ({ p: paragraph, o: offset }); without them, all of it
function restyle(paras, change, a = { p: 0, o: 0 }, b = { p: paras.length - 1, o: Infinity }) {
  for (let i = a.p; i <= b.p; i++) {
    const p = paras[i], n = paraLength(p), from = i === a.p ? a.o : 0, to = i === b.p ? Math.min(b.o, n) : n;
    paras[i] = tidyPara({ ...p, runs: n ? [...part(p, 0, from), ...part(p, from, to).map(r => ({ ...r, ...change })), ...part(p, to, n)] : [{ ...p.runs[0], ...change }] });
  }
}
function replaceText(paras, a, b, text, change = {}) {
  const A = paras[a.p], before = part(A, 0, a.o), after = part(paras[b.p], b.o, Infinity);
  const look = { ...lookOf(before.at(-1) || A.runs[0]), ...change }, lines = text.split(/\r\n|\r|\n/);
  paras.splice(a.p, b.p - a.p + 1, ...lines.map((t, i) => tidyPara({ ...A, runs: [...(i ? [] : before), run(t, look), ...(i === lines.length - 1 ? after : [])] })));
  return { p: a.p + lines.length - 1, o: lines.length > 1 ? lines.at(-1).length : a.o + text.length };
}

/* ---------- Drawing objects ---------- */
const adjust = it => (d, i = 0) => (it.adj?.[i]?.[1] ?? d) / 100000;
function outline(it, w, h) {
  if (it.d) return it.d.path;
  if (POLY[it.geom]) return "M" + POLY[it.geom](w, h, adjust(it)).map(p => p.join(" ")).join("L") + "Z";
  if (it.geom === "ellipse") return `M0 ${h / 2}A${w / 2} ${h / 2} 0 0 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 0 1 0 ${h / 2}Z`;
  const r = it.geom === "roundRect" ? Math.min(w, h) * Math.min(0.5, adjust(it)(16667)) : 0;
  return r ? `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z` : `M0 0H${w}V${h}H0Z`;
}
const DASH = { dash: [4, 3], sysDot: [1, 1.5] };
function drawItem(it, slide, doc, media, prompts) {
  const theme = doc.theme, box = el("div", "it " + it.type), w = Math.max(it.w, 1), h = Math.max(it.h, 1);
  box.dataset.id = it.id;
  Object.assign(box.style, { left: it.x + "px", top: it.y + "px", width: it.w + "px", height: it.h + "px" });
  if (it.rot) box.style.transform = `rotate(${it.rot}deg)`;
  const art = el("div", "art"); box.append(art);
  if (it.flipH || it.flipV) art.style.transform = `scale(${it.flipH ? -1 : 1}, ${it.flipV ? -1 : 1})`;
  if (it.op !== undefined) art.style.opacity = it.op;
  if (it.shadow) art.style.filter = "drop-shadow(3px 4px 5px rgb(0 0 0 / .35))";
  const stroke = it.line && { stroke: hexOf(it.line.c, theme), "stroke-width": it.line.w * PT, ...(DASH[it.line.dash] ? { "stroke-dasharray": DASH[it.line.dash].map(n => n * it.line.w * PT).join(" ") } : {}) };
  if (it.type === "line") {
    const s = svg("svg", { width: w, height: h }), L = Math.hypot(it.w, it.h) || 1, ux = it.w / L, uy = it.h / L, size = Math.max(9, it.line.w * PT * 3.2);
    const head = (x, y, d) => svg("path", { d: `M${x} ${y}L${x - d * ux * size - uy * size / 2} ${y - d * uy * size + ux * size / 2}L${x - d * ux * size + uy * size / 2} ${y - d * uy * size - ux * size / 2}Z`, fill: stroke.stroke });
    const cut = size * 0.8;
    s.append(svg("line", { x1: 0, y1: 0, x2: it.w, y2: it.h, stroke: "transparent", "stroke-width": 18 }),
      svg("line", { x1: it.tail ? ux * cut : 0, y1: it.tail ? uy * cut : 0, x2: it.w - (it.head ? ux * cut : 0), y2: it.h - (it.head ? uy * cut : 0), ...stroke }));
    if (it.head) s.append(head(it.w, it.h, 1)); if (it.tail) s.append(head(0, 0, -1));
    art.append(s);
  } else if (it.type === "image") {
    const frame = el("div", "frame"), i = el("img"), m = media.get(it.src), c = it.crop || [0, 0, 0, 0], cw = 1 - c[0] - c[2], ch = 1 - c[1] - c[3];
    i.alt = it.alt || ""; i.draggable = false; if (m) i.src = m.url;
    Object.assign(i.style, { width: 100 / cw + "%", height: 100 / ch + "%", left: -c[0] / cw * 100 + "%", top: -c[1] / ch * 100 + "%" });
    if (it.geom && it.geom !== "rect") frame.style.clipPath = `path("${outline(it, w, h)}")`;
    frame.append(i); art.append(frame);
    if (stroke) { const s = svg("svg", { width: w, height: h }); s.append(svg("path", { d: outline(it, w, h), fill: "none", ...stroke })); art.append(s); }
  } else if (it.type === "chart") {
    const chart = chartPart(it), ctx = { theme: { colours: Object.fromEntries(Object.entries(theme.c).map(([k, v]) => [k, hex(v)])), fonts: {} }, map: MAP };
    const picture = drawChart(chart, it.w * EMU, it.h * EMU, ctx); if (picture) art.append(picture);
  } else if (it.type === "table") {
    const grid = el("div", "grid"), sum = it.cols.reduce((a, b) => a + b, 0);
    grid.style.gridTemplateColumns = it.cols.map(c => c / sum * it.w + "px").join(" ");
    grid.style.gridTemplateRows = it.rows.map(r => `minmax(${r.h}px, auto)`).join(" ");
    it.rows.forEach((r, y) => r.cells.forEach((cell, x) => {
      if (cell.gone) return;
      const c = el("div", "cell"), t = el("div", "tx"); c.dataset.cell = y + "," + x; c.style.gridArea = `${y + 1} / ${x + 1} / span ${cell.rs || 1} / span ${cell.cs || 1}`;
      if (it.pad) c.style.padding = it.pad.map((_, i) => it.pad[(i + 1) % 4] + "px").join(" ");
      c.style.background = cssFill(cellFill(it, y, x), theme); c.style.borderColor = hexOf("lt1", theme);
      drawText(t, cell.text, baseLook(it, slide, theme, [y, x]), theme); c.append(t); grid.append(c);
    }));
    art.append(grid);
  } else {
    const s = svg("svg", it.d ? { width: w, height: h, viewBox: `0 0 ${it.d.w} ${it.d.h}`, preserveAspectRatio: "none" } : { width: w, height: h });
    let paint = it.fill ? hexOf(it.fill.g ? it.fill.g[0] : it.fill, theme) : "none";
    if (it.fill?.g) {
      const id = "g" + uid(), a = it.fill.a * Math.PI / 180, x = Math.cos(a) / 2, y = Math.sin(a) / 2, g = svg("linearGradient", { id, x1: 0.5 - x, y1: 0.5 - y, x2: 0.5 + x, y2: 0.5 + y });
      it.fill.g.forEach((c, i, l) => g.append(svg("stop", { offset: i / (l.length - 1), "stop-color": hexOf(c, theme) })));
      s.append(g); paint = `url(#${id})`;
    }
    s.append(svg("path", { d: outline(it, w, h), fill: paint, ...stroke, ...(it.d ? { "vector-effect": "non-scaling-stroke" } : {}) }));
    if (it.fill || it.line) art.append(s);
    if (it.text) {
      const area = el("div", "words2"), t = el("div", "tx"), pad = it.pad || [9.6, 4.8, 9.6, 4.8], room = SPACE[it.geom];
      const [l, top, r, b] = !room ? [0, 0, 0, 0] : typeof room === "function" ? room(w, h, adjust(it)) : room;
      area.style.inset = [top * h + pad[1], r * w + pad[2], b * h + pad[3], l * w + pad[0]].map(v => v + "px").join(" ");
      area.style.justifyContent = { m: "center", b: "flex-end" }[it.anchor] || "flex-start";
      if (it.nowrap) t.style.whiteSpace = "pre";
      if (it.vert) area.classList.add(it.vert);
      drawText(t, it.text, baseLook(it, slide, theme), theme); area.append(t); box.append(area);
      if (prompts && it.ph && !hasText(it.text)) {
        box.classList.add("vacant"); const q = el("div", "prompt", it.prompt || "Click to add text"), look = { ...baseLook(it, slide, theme), ...lookOf(it.text[0].runs[0]) };
        Object.assign(q.style, { fontSize: look.s * PT + "px", fontFamily: `"${faceOf(look.f, theme)}"`, color: hexOf(look.c, theme), textAlign: { c: "center", r: "right" }[it.text[0].al] || "left", paddingLeft: it.text[0].bu ? "27px" : 0 });
        area.append(q);
      }
    }
  }
  return box;
}
function cellFill(it, y, x) {
  const own = it.rows[y].cells[x].fill; if (own !== undefined) return own;
  const tone = it.tone || "accent1";
  return it.head && y === 0 ? tone : it.band && (y - (it.head ? 1 : 0)) % 2 === 0 ? tone + "/80" : tone + "/92";
}
const backOf = (slide, theme) => slide.back || (isCover(slide) ? theme.coverBack : "lt1");
const decoOf = (slide, theme) => slide.plain ? [] : (isCover(slide) ? theme.cover : theme.deco) || [];
function drawSlide(slide, doc, media, prompts) {
  const page = el("div", "page"), theme = doc.theme;
  Object.assign(page.style, { width: doc.w + "px", height: doc.h + "px", background: cssFill(backOf(slide, theme), theme) });
  const picture = media.get(slide.backPic); if (picture) { page.style.background = `url("${picture.url}") center / 100% 100%`; }
  const sx = doc.w / 1280, sy = doc.h / 720;
  if (!slide.backPic) for (const [geom, x, y, w, h, fill] of decoOf(slide, theme)) { const d = drawItem({ id: "", type: "shape", geom, x: x * sx, y: y * sy, w: w * sx, h: h * sy, fill }, slide, doc, media); d.className = "deco"; page.append(d); }
  for (const it of slide.items) {
    try { page.append(drawItem(it, slide, doc, media, prompts)); } catch (e) { console.error("Could not draw", it.type, e); }
  }
  return page;
}
// A small copy of a slide that fills its parent
function miniature(slide, doc, media, width) {
  const frame = el("div", "mini"), page = drawSlide(slide, doc, media, false), k = width / doc.w;
  frame.style.width = width + "px"; frame.style.height = doc.h * k + "px"; page.style.transform = `scale(${k})`;
  frame.append(page); return frame;
}

/* ---------- Charts: the same XML is drawn here and saved in the file ---------- */
const xmlText = s => String(s ?? "").replace(/[^\t\n\r\u0020-\ud7ff\ud800-\udfff\ue000-\ufffd]/g, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const CHARTS = { col: "Columns", bar: "Bars", line: "Line", area: "Area", pie: "Pie", doughnut: "Ring" };
const letterOf = n => { let s = ""; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
function chartXml(it, workbook) {
  const round = it.kind === "pie" || it.kind === "doughnut", series = round ? it.series.slice(0, 1) : it.series, n = it.cats.length;
  const clr = r => `<a:solidFill>${xmlColour(r)}</a:solidFill>`, size = Math.round((it.ts || 14) * 100);
  const cache = (tag, list) => `<c:${tag}Cache>${tag === "num" ? "<c:formatCode>General</c:formatCode>" : ""}<c:ptCount val="${list.length}"/>${list.map((v, i) => v === null || v === "" ? "" : `<c:pt idx="${i}"><c:v>${xmlText(v)}</c:v></c:pt>`).join("")}</c:${tag}Cache>`;
  const ser = series.map((s, i) => {
    const c = s.c || `accent${i % 6 + 1}`, L = letterOf(i + 1);
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>Sheet1!$${L}$1</c:f>${cache("str", [s.name])}</c:strRef></c:tx>`
      + (round ? "" : it.kind === "line" ? `<c:spPr><a:ln w="28575" cap="rnd">${clr(c)}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${clr(c)}</c:spPr></c:marker>` : `<c:spPr>${clr(c)}</c:spPr>${it.kind === "area" ? "" : '<c:invertIfNegative val="0"/>'}`)
      + (round ? it.cats.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${clr(it.tint?.[k] || `accent${k % 6 + 1}`)}<a:ln w="19050">${clr("lt1")}</a:ln></c:spPr></c:dPt>`).join("") : "")
      + (it.labels ? `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}">${clr(round ? "lt1" : "dk1")}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>${it.kind === "line" ? '<c:dLblPos val="t"/>' : ""}<c:showLegendKey val="0"/><c:showVal val="${round ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${round ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : "")
      + `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${n + 1}</c:f>${cache("str", it.cats)}</c:strRef></c:cat><c:val><c:numRef><c:f>Sheet1!$${L}$2:$${L}$${n + 1}</c:f>${cache("num", it.cats.map((_, k) => Number.isFinite(s.vals[k]) ? s.vals[k] : null))}</c:numRef></c:val>${it.kind === "line" ? '<c:smooth val="0"/>' : ""}</c:ser>`;
  }).join("");
  const grouping = it.stack ? "stacked" : it.kind === "line" || it.kind === "area" ? "standard" : "clustered", ids = '<c:axId val="111111"/><c:axId val="222222"/>', side = it.kind === "bar";
  const body = {
    col: () => `<c:barChart><c:barDir val="${side ? "bar" : "col"}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${it.stack ? '<c:overlap val="100"/>' : ""}${ids}</c:barChart>`,
    line: () => `<c:lineChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${ids}</c:lineChart>`,
    area: () => `<c:areaChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}${ids}</c:areaChart>`,
    pie: () => `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`,
    doughnut: () => `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`,
  }[side ? "col" : it.kind]();
  const words = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}">${clr("dk1")}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
  const axes = round ? "" : `<c:catAx><c:axId val="111111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${side ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${words}<c:crossAx val="222222"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${side ? "b" : "l"}"/><c:majorGridlines><c:spPr><a:ln w="9525">${clr(luma("dk1", it) )}</a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${words}<c:crossAx val="111111"/><c:crosses val="autoZero"/></c:valAx>`;
  const title = it.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size + 400}" b="1">${clr("dk1")}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="${size + 400}" b="1">${clr("dk1")}</a:rPr><a:t>${xmlText(it.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="${it.title ? 0 : 1}"/><c:plotArea><c:layout/>${body}${axes}</c:plotArea>${it.legend ? `<c:legend><c:legendPos val="${it.lpos || "b"}"/><c:overlay val="0"/>${words}</c:legend>` : ""}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${words}${workbook ? '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData>' : ""}</c:chartSpace>`;
}
const luma = () => "lt2/-10";
const chartPart = it => ({ doc: new DOMParser().parseFromString(chartXml(it), "application/xml"), rels: new Map() });
// A colour in the file format. PowerPoint keeps the theme link, so its own theme picker works too.
function xmlColour(ref, alpha) {
  const extra = alpha !== undefined && alpha < 1 ? `<a:alpha val="${Math.round(alpha * 100000)}"/>` : "";
  if (ref[0] === "#") return `<a:srgbClr val="${ref.slice(1).toUpperCase()}">${extra}</a:srgbClr>`;
  const [slot, mod] = ref.split("/"), name = { dk1: "tx1", lt1: "bg1", dk2: "tx2", lt2: "bg2" }[slot] || slot, m = Number(mod);
  return `<a:schemeClr val="${name}">${mod ? m > 0 ? `<a:lumMod val="${(100 - m) * 1000}"/><a:lumOff val="${m * 1000}"/>` : `<a:lumMod val="${(100 + m) * 1000}"/>` : ""}${extra}</a:schemeClr>`;
}
