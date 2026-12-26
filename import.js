"use strict";
// Turns a .pptx into an editable presentation. The slide drawing code works out every
// inherited size, font and colour; this file reads its answers.
const hexText = c => "#" + c.slice(0, 3).map(v => v.toString(16).padStart(2, "0")).join("");
const refOf = c => c?.ref || (c ? hexText(c) : undefined);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function importDeck(buffer) {
  deck = await readDeck(buffer);
  const good = deck.slides.find(s => s.theme), raw = readTheme(good?.theme), media = new Map(), lost = new Set(), byPath = new Map();
  const map = good ? readMap(good) : MAP, name = first(good?.theme?.doc, "theme")?.getAttribute("name") || "Imported";
  // Theme colours are stored under their role on this slide, so a dark template stays dark
  const c = {}; for (const k of Object.keys(THEMES[0].c)) { const role = { dk1: "tx1", lt1: "bg1", dk2: "tx2", lt2: "bg2" }[k]; c[k] = hexText(raw.colours[role ? map[role] : k] || raw.colours[k] || hex(THEMES[1].c[k])).slice(1).toUpperCase(); }
  const known = THEMES.find(t => t.name === name && same(t.c, c));
  const theme = known ? structuredClone(known) : { name, major: raw.fonts.mj || "Calibri", minor: raw.fonts.mn || "Calibri", c, coverBack: "lt1", coverInk: "dk1", deco: [], cover: [] };
  const swap = Object.fromEntries(Object.entries({ tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" }).map(([role, k]) => [map[role], k]));
  const ref = col => { const r = refOf(col); if (!r || r[0] === "#") return r; const [slot, mod] = r.split("/"), s = swap[slot] || slot; return c[s] ? s + (mod ? "/" + mod : "") : hexText(col); };
  const px = v => Math.round(v / EMU * 100) / 100;
  const keep = async path => { // a picture; returns its id, or null when browsers cannot show it
    if (byPath.has(path)) return byPath.get(path);
    const type = MIME[ext(path)]; let id = null;
    if (type && deck.zip.has(path)) try { const m = await toMedia(new Blob([await deck.zip.read(path)], { type })); id = uid(); media.set(id, m); } catch { id = null; }
    if (!id) lost.add("some pictures");
    byPath.set(path, id); return id;
  };
  const fillFrom = f => {
    if (!f?.main) return null;
    if (/^linear-gradient/.test(f.css) && f.stops) return { g: f.stops.map(ref), a: f.angle };
    return ref(f.main);
  };
  const face = f => !f ? undefined : f.startsWith("+mj") ? "+mj" : f.startsWith("+") ? "+mn" : f;
  const readParas = (paras, base, links) => paras.length ? paras.map(p => {
    const runs = p.runs.map(r => {
      const look = { s: r.s, c: ref(r.c), f: face(r.f), b: r.b, i: r.i, u: r.u, k: r.k, cap: r.cap }, out = { t: r.t };
      for (const k in look) if (look[k] !== undefined && look[k] !== (base[k] ?? false)) out[k] = look[k];
      return out;
    });
    const out = tidyPara({ al: p.al, runs }); if (p.bu) out.bu = p.bu; if (p.lv && p.bu) out.lv = p.lv;
    if (Math.abs(p.sp - 1) > 0.01) out.sp = Math.round(p.sp * 100) / 100; if (p.bef > 0.5) out.bef = Math.round(p.bef * 10) / 10;
    return out;
  }) : [para()];

  const out = { w: px(deck.width), h: px(deck.height), theme, slides: [] };
  for (const [index, s] of deck.slides.entries()) {
    const slide = { id: uid(), lay: "blank", items: [], notes: s.notes || "", trans: "" }; out.slides.push(slide);
    if (s.hidden) slide.hidden = true;
    if (!s.doc) { lost.add(`slide ${index + 1}, which is damaged`); continue; }
    const type = s.layout?.doc.documentElement.getAttribute("type"), mine = known && LAYOUT_KEYS.find(k => LAYOUT_TYPE[k] === type);
    const film = el("div", "film real"), root = s.doc.documentElement;
    paintSlide(film, s, deck);
    if (mine) slide.lay = mine;
    if (known && root.getAttribute("showMasterSp") === "0") slide.plain = true;
    const own = child(child(root, "cSld"), "bg");
    if (own || !mine) {
      const f = film.backFill;
      if (f?.image) { slide.backPic = await keep(f.image) || undefined; } else { const b = fillFrom(f); if (b && b !== backOf(slide, theme)) slide.back = b; }
    }
    const move = child(root, "transition") || first(root, "transition"), kind = move && [...move.children].map(n => n.localName).find(Boolean);
    if (move) slide.trans = { fade: "fade", push: "push", wipe: "wipe" }[kind] || "fade";
    const groups = new Map(), ids = new Map();
    for (const node of film.children) {
      const n = node.info; if (!n || (n.decorative && known)) continue;
      const it = { id: uid(), x: px(n.box.x), y: px(n.box.y), w: px(n.box.w), h: px(n.box.h) };
      if (n.turn) it.rot = Math.round(n.turn * 10) / 10; if (n.flip[0] < 0) it.flipH = true; if (n.flip[1] < 0) it.flipV = true;
      if (n.alt) it.alt = n.alt; if (n.shadow) it.shadow = true;
      const line = n.stroke && { c: ref(n.stroke), w: Math.max(0.25, Math.round(n.lineWidth / 1270) / 10), ...(n.dash ? { dash: "dash" } : {}) };
      const adj = all(child(n.geomNode, "avLst"), "gd").map(g => [g.getAttribute("name"), Number(g.getAttribute("fmla")?.replace("val ", ""))]).filter(a => !isNaN(a[1]));
      if (adj.length) it.adj = adj;
      const words = [...node.children].find(x => x.classList.contains("words"));
      if (n.kind === "graphicFrame") {
        if (n.table) {
          const grid = node.querySelector(".table"), rows = [...n.table.children].filter(x => x.localName === "tr"), cols = all(child(n.table, "tblGrid"), "gridCol").map(x => px(num(x, "w"))), pr = child(n.table, "tblPr");
          Object.assign(it, { type: "table", head: on(pr?.getAttribute("firstRow")), band: on(pr?.getAttribute("bandRow")), cols, rows: rows.map(r => ({ h: px(num(r, "h")), cells: cols.map(() => ({ text: [para()], fill: null })) })) });
          for (const cell of grid.children) {
            const target = it.rows[cell.info.y]?.cells[cell.info.x]; if (!target) continue;
            target.fill = fillFrom(cell.info.fill); const mix = cell.info.fill?.main;
            if (mix?.[3] < 1) { const under = hex(theme.c.lt1); target.fill = hexText(mix.slice(0, 3).map((v, i) => Math.round(v * mix[3] + under[i] * (1 - mix[3])))); }
            if (cell.classList.contains("strong")) restyle(target.text, { b: true });
            if (!it.pad && cell.info.pad && !same(cell.info.pad.map(px), [9.6, 4.8, 9.6, 4.8])) it.pad = cell.info.pad.map(px); target.text = readParas(cell.paras || [], baseLook(it, slide, theme, [cell.info.y, cell.info.x]));
          }
          rows.forEach((r, y) => [...r.children].filter(t => t.localName === "tc").forEach((t, x) => {
            const cell = it.rows[y].cells[x], h = on(t.getAttribute("hMerge")), v = on(t.getAttribute("vMerge")); if (!cell) return;
            if (h || v) cell.gone = (h ? "h" : "") + (v ? "v" : ""); if (num(t, "gridSpan") > 1) cell.cs = num(t, "gridSpan"); if (num(t, "rowSpan") > 1) cell.rs = num(t, "rowSpan");
          }));
          const tone = it.head && it.rows[0]?.cells[0]?.fill; if (typeof tone === "string") it.tone = tone;
          it.rows.forEach((r, y) => r.cells.forEach((x, k) => { const mineToo = { ...x }; delete x.fill; if (!same(cellFill(it, y, k), mineToo.fill)) x.fill = mineToo.fill; }));
        } else if (n.chart) {
          const chart = readChart(n.chart, ref, map); if (!chart) { lost.add("some charts"); continue; }
          Object.assign(it, chart);
        } else { lost.add("embedded objects, video or older diagrams"); continue; }
      } else if (n.kind === "pic") {
        const src = n.image && !n.image.external && await keep(n.image.target); if (!src) { lost.add("some pictures"); continue; }
        const r = child(n.pic, "srcRect"), crop = ["l", "t", "r", "b"].map(k => num(r, k) / 1e5), alpha = first(n.pic, "alphaModFix");
        Object.assign(it, { type: "image", src }); if (crop.some(Boolean)) it.crop = crop; if (alpha) it.op = num(alpha, "amt", 1e5) / 1e5;
        if (n.geom !== "rect" && (POLY[n.geom] || /^(ellipse|roundRect)$/.test(n.geom))) it.geom = n.geom; if (line) it.line = line;
        if (all(n.pic, "duotone").length) lost.add("recoloured picture effects");
      } else if (n.kind === "cxnSp" || n.geom === "line") {
        const end = k => { const e = child(n.ln, k)?.getAttribute("type"); return !!e && e !== "none"; };
        Object.assign(it, { type: "line", line: line || { c: "dk1", w: 1 }, head: end("tailEnd"), tail: end("headEnd") });
        if (n.geom && !/^(line|straightConnector1)$/.test(n.geom)) lost.add("bent connectors (now straight)");
      } else {
        const custom = n.geomNode?.localName === "custGeom";
        Object.assign(it, { type: "shape", geom: POLY[n.geom] || /^(ellipse|roundRect)$/.test(n.geom) ? n.geom : "rect" });
        if (custom) { const d = customPath(n.geomNode, n.box.w, n.box.h); if (d) { it.d = { path: d, w: n.box.w, h: n.box.h }; it.cust = new XMLSerializer().serializeToString(n.geomNode); } }
        else if (n.geom !== it.geom) lost.add("unusual shapes (now rectangles)");
        if (n.fill?.image) { const src = await keep(n.fill.image); if (src && !words) { Object.assign(it, { type: "image", src }); if (it.geom === "rect") delete it.geom; } }
        const f = fillFrom(n.fill); if (f && it.type === "shape") it.fill = f; if (line) it.line = line;
        if (n.fill?.main?.[3] < 1) it.op = n.fill.main[3];
        if (it.type === "shape") {
          if (!f && !line && !custom) it.geom = "text";
          const mark = !n.decorative && n.ph && (n.ph.type === "title" ? "title" : n.ph.type === "body" ? (slide.items.some(x => x.ph === "body") ? "body2" : "body") : null);
          if (mark && !slide.items.some(x => x.ph === mark)) { it.ph = mark; it.prompt = mark === "title" ? "Click to add a title" : "Click to add text"; if (!mine && mark === "title") slide.lay = "content"; }
          if (words) {
            const i = words.info, sizes = words.paras.flatMap(p => p.runs.map(r => r.s)); it.ts = sizes[0] || 18;
            it.anchor = { ctr: "m", b: "b" }[i.anchor] || "t"; const pad = i.pad.map(px); if (!same(pad, [9.6, 4.8, 9.6, 4.8])) it.pad = pad;
            if (i.nowrap) it.nowrap = true; if (/^(vert|eaVert)$/.test(i.vert)) it.vert = "down"; else if (i.vert === "vert270") it.vert = "up";
            it.text = readParas(words.paras, baseLook(it, slide, theme)); addLinks(it.text, n.body, s.rels);
          } else {
            if (!it.fill && !it.line && !it.ph && !it.d) continue; // nothing to see
            it.text = [para()];
            if (it.ph && mine) { // an empty placeholder keeps the look saved with it
              const base = LAYOUTS[slide.lay][1]().find(x => x.ph === it.ph); if (base) { it.ts = base.ts; it.anchor = base.anchor; it.text = base.text; it.prompt = base.prompt; }
            } else { it.anchor = "m"; it.text = [para("", {}, { al: "c" })]; }
          }
        }
      }
      if (n.group) { if (!groups.has(n.group)) groups.set(n.group, uid()); it.g = groups.get(n.group); }
      ids.set(n.id, it.id); slide.items.push(it);
    }
    // Entrance effects
    let count = 0;
    for (const node of all(first(root, "timing"), "cTn")) {
      if (node.getAttribute("presetClass") !== "entr") { if (node.hasAttribute("presetClass")) lost.add("some animations"); continue; }
      const id = first(node, "spTgt")?.getAttribute("spid"), k = { 1: "appear", 2: "fly", 10: "fade" }[node.getAttribute("presetID")] || "fade", n = ++count;
      for (const it of slide.items) if (it.id === ids.get(id) || (it.g && it.g === groups.get(id))) it.anim ||= { k, n };
    }
  }
  if (!out.slides.length) out.slides.push(newSlide("title"));
  deck = null;
  return { doc: out, media, lost: [...lost] };
}
function addLinks(paras, body, rels) {
  const runs = [...body?.children || []].filter(n => n.localName === "p").map(p => [...p.children].filter(r => r.localName === "r"));
  runs.forEach((list, i) => { let at = 0; for (const r of list) {
    const text = first(r, "t")?.textContent || "", id = rel(first(r, "hlinkClick"), "id"), url = rels.get(id)?.target;
    if (text && okLink(url) && paras[i]) { const p = { ...paras[i] }; const holder = [p]; restyle(holder, { h: url, c: undefined, u: undefined }, { p: 0, o: at }, { p: 0, o: at + text.length }); paras[i] = holder[0]; }
    at += text.length;
  } });
}
function readChart(part, ref) {
  const root = first(part.doc, "chart"), groups = [...child(root, "plotArea")?.children || []].filter(n => /Chart$/.test(n.localName)); if (groups.length !== 1) return null;
  const g = groups[0], name = g.localName.replace("3D", ""), kind = { barChart: valOf(g, "barDir") === "bar" ? "bar" : "col", lineChart: "line", areaChart: "area", pieChart: "pie", doughnutChart: "doughnut" }[name];
  const sers = [...g.children].filter(n => n.localName === "ser"); if (!kind || !sers.length) return null;
  const cats = points(child(sers[0], "cat")), count = Math.max(cats.length, ...sers.map(s => points(child(s, "val")).length));
  const ctx = { theme: { colours: {} }, map: MAP };
  const series = sers.map((s, i) => {
    const vals = points(child(s, "val"), count), pr = child(s, "spPr"), fillPart = kind === "line" ? fillNode(child(pr, "ln")) : fillNode(pr), col = fillPart && colour(fillPart, ctx), c = col ? ref(col) : tintHex(part.tints?.series[i]);
    return { name: points(child(s, "tx")).join(" ") || `Series ${i + 1}`, vals: Array.from({ length: count }, (_, k) => vals[k] === undefined || vals[k] === "" || isNaN(vals[k]) ? null : Number(vals[k])), ...(c && c !== `accent${i % 6 + 1}` ? { c } : {}) };
  });
  const t = child(root, "title"), size = num(["catAx", "legend"].map(k => first(child(first(root, k), "txPr"), "defRPr")).find(n => n?.hasAttribute("sz")) || first(child(part.doc.documentElement, "txPr"), "defRPr"), "sz", 1400) / 100, tint = part.tints?.slices && part.tints.slices.map((_, i) => { const p = all(sers[0], "dPt").find(d => valOf(d, "idx") === String(i)), f = fillNode(child(p, "spPr")), col = f && colour(f, ctx); return col ? ref(col) : tintHex(part.tints.slices[i]); }), lpos = valOf(child(root, "legend"), "legendPos");
  return { type: "chart", ...(tint && tint.some((c, i) => c !== `accent${i % 6 + 1}`) ? { tint } : {}), ...(lpos && lpos !== "b" ? { lpos } : {}), kind, ts: size, cats: Array.from({ length: count }, (_, i) => cats[i] ?? String(i + 1)), series, legend: !!child(root, "legend"), title: t ? paragraphs(t).join(" ") : "", stack: /stacked/i.test(valOf(g, "grouping") || ""), labels: all(g, "dLbls").some(d => flag(d, "showVal") || flag(d, "showPercent")) };
}
const tintHex = c => { const m = c?.match(/\d+/g); return m ? hexText(m.slice(0, 3).map(Number)) : undefined; };
// Keeps the picture's bytes; formats PowerPoint may not know become PNG
async function toMedia(blob) {
  const url = URL.createObjectURL(blob), img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error("This picture could not be read."); }
  const w = img.naturalWidth || 640, h = img.naturalHeight || 480;
  if (/^image\/(png|jpeg|gif)$/.test(blob.type)) return { blob, url, w, h };
  const c = document.createElement("canvas"), k = Math.min(1, 4096 / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const png = await new Promise(done => c.toBlob(done, "image/png")); if (!png) throw new Error("This picture could not be read.");
  return { blob: png, url: URL.createObjectURL(png), w, h };
}
