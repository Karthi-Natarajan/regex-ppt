"use strict";
// Draws a slide with its real colours, fonts and backgrounds. Uses the helpers in app.js.

const num = (node, name, fallback = 0) => { const v = node?.getAttribute(name); return v === null || v === undefined || v === "" || isNaN(v) ? fallback : Number(v); };
const on = v => v === "1" || v === "true";
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- Colours ---------- */
const PRESET = { dk: "dark", lt: "light", med: "medium" };
const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
function named(name) {
  probe.fillStyle = "#000"; probe.fillStyle = name.replace(/^(dk|lt|med)(?=[A-Z])/, m => PRESET[m]).toLowerCase();
  return hex(probe.fillStyle.slice(1));
}
const hex = s => /^[0-9a-f]{6}$/i.test(s || "") ? [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)) : [0, 0, 0];
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl([h, s, l]) {
  const f = n => { const k = (n + h * 12) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}
const linear = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const gamma = c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
// ctx: { theme, map }. own: the colour that "phClr" stands for inside a theme style.
function colour(holder, ctx, own) {
  const node = holder && [...holder.children].find(c => /Clr$/.test(c.localName));
  if (!node) return null;
  const val = node.getAttribute("val"), kind = node.localName;
  let rgb, a = 1;
  if (kind === "schemeClr") {
    if (val === "phClr") { if (!own) return null; rgb = own.slice(0, 3); a = own[3]; }
    else rgb = ctx.theme.colours[ctx.map[val] || val] || [0, 0, 0];
  } else if (kind === "sysClr") rgb = hex(node.getAttribute("lastClr") || (val === "window" ? "FFFFFF" : "000000"));
  else if (kind === "prstClr") rgb = named(val);
  else if (kind === "scrgbClr") rgb = ["r", "g", "b"].map(k => gamma(num(node, k) / 100000));
  else if (kind === "hslClr") rgb = fromHsl([num(node, "hue") / 21600000, num(node, "sat") / 100000, num(node, "lum") / 100000]);
  else rgb = hex(val);
  for (const m of node.children) {
    const v = num(m, "val") / 100000, k = m.localName;
    if (k === "alpha") a = v;
    else if (k === "shade") rgb = rgb.map(c => gamma(linear(c) * v));
    else if (k === "tint") rgb = rgb.map(c => gamma(linear(c) * v + 1 - v));
    else if (/^(lum|sat|hue)(Mod|Off)?$/.test(k)) {
      const hsl = toHsl(rgb), i = { hue: 0, sat: 1, lum: 2 }[k.slice(0, 3)];
      const x = i === 0 && !k.endsWith("Mod") ? num(m, "val") / 21600000 : v;
      hsl[i] = k.endsWith("Mod") ? hsl[i] * x : k.endsWith("Off") ? hsl[i] + x : x;
      rgb = fromHsl([((hsl[0] % 1) + 1) % 1, clamp(hsl[1], 0, 1), clamp(hsl[2], 0, 1)]);
    } else if (k === "inv") rgb = rgb.map(c => 255 - c);
    else if (k === "gray") rgb = Array(3).fill(0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2]);
  }
  const out = [...rgb.map(c => clamp(Math.round(c), 0, 255)), a];
  // Remember the theme colour's name, so the editor can keep following the theme
  if (kind === "schemeClr") {
    const base = val === "phClr" ? own.ref : ctx.map[val] || val, mods = [...node.children].filter(m => m.localName !== "alpha"), v = n => num(mods.find(m => m.localName === n), "val") / 1000;
    if (base && !mods.length) out.ref = base;
    else if (base && !base.includes("/") && mods.every(m => /^lum(Mod|Off)$/.test(m.localName))) out.ref = `${base}/${v("lumOff") ? Math.round(v("lumOff")) : Math.round(v("lumMod")) - 100}`;
  }
  return out;
}
const css = c => `rgb(${c[0]} ${c[1]} ${c[2]} / ${c[3]})`;

const MAP = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
function readTheme(part) {
  const theme = { colours: {}, fonts: {}, fills: [], lines: [], backgrounds: [], rels: part?.rels || new Map() }, doc = part?.doc;
  for (const c of first(doc, "clrScheme")?.children || []) theme.colours[c.localName] = (colour(c, { theme, map: {} }) || [0, 0, 0]).slice(0, 3);
  if (!doc) Object.assign(theme.colours, { dk1: [0, 0, 0], lt1: [255, 255, 255] });
  for (const [k, n] of [["mj", "majorFont"], ["mn", "minorFont"]]) theme.fonts[k] = first(first(doc, n), "latin")?.getAttribute("typeface");
  theme.fills = [...first(doc, "fillStyleLst")?.children || []];
  theme.lines = [...first(doc, "lnStyleLst")?.children || []];
  theme.backgrounds = [...first(doc, "bgFillStyleLst")?.children || []];
  return theme;
}
function readMap(slide) {
  const map = { ...MAP }, set = n => { for (const a of n?.attributes || []) map[a.name] = a.value; };
  set(child(slide.master?.doc.documentElement, "clrMap"));
  set(first(child(slide.layout?.doc.documentElement, "clrMapOvr"), "overrideClrMapping"));
  set(first(child(slide.doc?.documentElement, "clrMapOvr"), "overrideClrMapping"));
  return map;
}

/* ---------- Fills and lines ---------- */
const FILLS = ["noFill", "solidFill", "gradFill", "blipFill", "pattFill", "grpFill"];
const fillNode = holder => holder && [...holder.children].find(c => FILLS.includes(c.localName));
// Returns undefined (not set), null (no fill), { css } or { image, blip }
function fill(node, ctx, rels, own, group) {
  if (!node) return undefined;
  const kind = node.localName;
  if (kind === "noFill") return null;
  if (kind === "grpFill") return group;
  if (kind === "solidFill") { const c = colour(node, ctx, own); return c ? { css: css(c), main: c } : undefined; }
  if (kind === "pattFill") { const c = colour(child(node, "bgClr"), ctx, own) || colour(child(node, "fgClr"), ctx, own); return c && { css: css(c), main: c }; }
  if (kind === "blipFill") { const r = rels.get(rel(first(node, "blip"), "embed")); return r && !r.external ? { image: r.target, node } : null; }
  const stops = all(node, "gs").map(g => [num(g, "pos") / 1000, colour(g, ctx, own)]).filter(s => s[1]).sort((a, b) => a[0] - b[0]);
  if (!stops.length) return undefined;
  const path = child(node, "path"), list = s => s.map(([p, c]) => `${css(c)} ${p}%`).join(", ");
  if (!path) return { stops: stops.map(s => s[1]), angle: num(child(node, "lin"), "ang") / 60000, css: `linear-gradient(${num(child(node, "lin"), "ang") / 60000 + 90}deg in srgb-linear, ${list(stops)})`, main: stops[0][1] };
  const to = child(path, "fillToRect"), x = (num(to, "l") + 100000 - num(to, "r")) / 2000, y = (num(to, "t") + 100000 - num(to, "b")) / 2000;
  return { css: `radial-gradient(farthest-corner at ${x}% ${y}% in srgb-linear, ${list(stops)})`, main: stops[0][1] };
}
function themed(list, idx, ref, ctx) {
  const node = list[idx - 1];
  return node && fill(node, ctx, ctx.theme.rels, colour(ref, ctx) || undefined);
}
function lineOf(node, ctx, own) {
  if (!node) return undefined;
  const f = fill(fillNode(node), ctx, new Map(), own);
  return { width: node.hasAttribute("w") ? num(node, "w") : undefined, fill: f, dash: child(node, "prstDash")?.getAttribute("val") };
}

/* ---------- Shapes ---------- */
const POLY = {
  triangle: (w, h, a) => [[w * a(50000), 0], [w, h], [0, h]], rtTriangle: (w, h) => [[0, 0], [w, h], [0, h]],
  diamond: (w, h) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]],
  parallelogram: (w, h, a) => { const d = Math.min(w, h) * a(25000); return [[d, 0], [w, 0], [w - d, h], [0, h]]; },
  trapezoid: (w, h, a) => { const d = Math.min(w, h) * a(25000); return [[d, 0], [w - d, 0], [w, h], [0, h]]; },
  hexagon: (w, h, a) => { const d = Math.min(w, h) * a(25000); return [[d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]]; },
  chevron: (w, h, a) => { const d = Math.min(w, h) * a(50000); return [[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]]; },
  homePlate: (w, h, a) => { const d = Math.min(w, h) * a(50000); return [[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]]; },
  rightArrow: (w, h, a) => { const t = h * (1 - a(50000)) / 2, d = Math.min(w, h) * a(50000, 1); return [[0, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [0, h - t]]; },
  downArrow: (w, h, a) => { const t = w * (1 - a(50000)) / 2, d = Math.min(w, h) * a(50000, 1); return [[t, 0], [w - t, 0], [w - t, h - d], [w, h - d], [w / 2, h], [0, h - d], [t, h - d]]; },
  star5: (w, h) => Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.191 : 0.5, t = i * Math.PI / 5; return [w * (0.5 + r * Math.sin(t) * 1.05), h * (0.5 - r * Math.cos(t)) * 1.05]; }),
};
POLY.octagon = (w, h, a) => { const d = Math.min(w, h) * a(29289); return [[d, 0], [w - d, 0], [w, d], [w, h - d], [w - d, h], [d, h], [0, h - d], [0, d]]; };
POLY.pentagon = (w, h) => [[w / 2, 0], [w, h * 0.382], [w * 0.809, h], [w * 0.191, h], [0, h * 0.382]];
POLY.plus = (w, h, a) => { const d = Math.min(w, h) * a(25000); return [[d, 0], [w - d, 0], [w - d, d], [w, d], [w, h - d], [w - d, h - d], [w - d, h], [d, h], [d, h - d], [0, h - d], [0, d], [d, d]]; };
POLY.leftRightArrow = (w, h, a) => { const t = h * (1 - a(50000)) / 2, d = Math.min(w, h) * a(50000, 1); return [[0, h / 2], [d, 0], [d, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [d, h - t], [d, h]]; };
POLY.wedgeRectCallout = (w, h, a) => { const x = a(-20833), y = a(62500, 1); return Math.abs(y) < Math.abs(x) || y < 0 ? [[0, 0], [w, 0], [w, h], [0, h]] : [[0, 0], [w, 0], [w, h], [w * (x < 0 ? 5 : 10) / 12, h], [w * (0.5 + x), h * (0.5 + y)], [w * (x < 0 ? 2 : 7) / 12, h], [0, h]]; };
POLY.leftArrow = (w, h, a) => POLY.rightArrow(w, h, a).map(([x, y]) => [w - x, y]);
POLY.upArrow = (w, h, a) => POLY.downArrow(w, h, a).map(([x, y]) => [x, h - y]);

// Where text sits inside shapes that are not boxes: left, top, right, bottom
const SPACE = {
  ellipse: [0.146, 0.146, 0.146, 0.146], triangle: [0.25, 0.5, 0.25, 0], diamond: [0.25, 0.25, 0.25, 0.25], hexagon: [0.12, 0.12, 0.12, 0.12], star5: [0.31, 0.38, 0.31, 0.23],
  chevron: (w, h, a) => { const d = Math.min(w, h) * a(50000) / w; return [d, 0, d, 0]; },
  homePlate: (w, h, a) => [0, 0, Math.min(w, h) * a(50000) / w / 2, 0],
};
function customPath(geom, w, h) {
  let d = "";
  for (const path of all(geom, "path")) {
    const sx = w / (num(path, "w") || w), sy = h / (num(path, "h") || h);
    let x = 0, y = 0;
    for (const step of path.children) {
      const pts = all(step, "pt").map(p => [Number(p.getAttribute("x")) * sx, Number(p.getAttribute("y")) * sy]);
      if (pts.flat().some(isNaN)) return null; // uses formulas: fall back to a plain box
      const kind = step.localName;
      if (kind === "close") { d += "Z"; continue; }
      if (kind === "arcTo") {
        const v = ["wR", "hR", "stAng", "swAng"].map(k => Number(step.getAttribute(k)));
        if (v.some(isNaN)) return null;
        const rx = v[0] * sx, ry = v[1] * sy, a0 = v[2] / 10800000 * Math.PI, sweep = clamp(v[3] / 10800000 * Math.PI, -6.283, 6.283);
        x += rx * (Math.cos(a0 + sweep) - Math.cos(a0)); y += ry * (Math.sin(a0 + sweep) - Math.sin(a0));
        d += `A${rx} ${ry} 0 ${Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 1 : 0} ${x} ${y}`; continue;
      }
      if (!pts.length) continue;
      d += { moveTo: "M", lnTo: "L", cubicBezTo: "C", quadBezTo: "Q" }[kind] + pts.map(p => p.join(" ")).join(" ");
      [x, y] = pts.at(-1);
    }
  }
  return d || null;
}
const svg = (tag, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
let clipId = 0;

function paintSlide(film, slide, deck) {
  const theme = readTheme(slide.theme), ctx = { theme, map: readMap(slide) }, W = deck.width, H = deck.height;
  const unit = emu => emu / W * 100 + "cqw", parents = [slide.layout, slide.master];
  const showImage = (target, path, blip, src) => imageUrl(deck.zip, path).then(u => {
    if (!u) return;
    const i = el("img"); i.src = u; i.alt = "";
    const l = num(src, "l") / 1e5, t = num(src, "t") / 1e5, w = 1 - l - num(src, "r") / 1e5, h = 1 - t - num(src, "b") / 1e5;
    if (w > 0 && h > 0) Object.assign(i.style, { width: 100 / w + "%", height: 100 / h + "%", left: -l / w * 100 + "%", top: -t / h * 100 + "%" });
    const alpha = first(blip, "alphaModFix"); if (alpha) i.style.opacity = num(alpha, "amt", 100000) / 100000;
    target.append(i);
  });
  const applyFill = (target, f) => {
    if (!f) return;
    if (f.css) { target.style.background = css(f.main); target.style.background = f.css; }
    else if (f.image) showImage(target, f.image, first(f.node, "blip"), child(f.node, "srcRect"));
  };

  // Background: the slide's own, else the layout's, else the master's
  film.style.background = "#fff";
  for (const part of [slide, ...parents]) {
    const bg = child(child(part?.doc.documentElement, "cSld"), "bg");
    if (!bg) continue;
    const ref = child(bg, "bgRef"), idx = num(ref, "idx");
    const f = ref ? idx > 1000 ? themed(theme.backgrounds, idx - 1000, ref, ctx) : themed(theme.fills, idx, ref, ctx)
      : fill(fillNode(child(bg, "bgPr")), ctx, part.rels);
    film.backFill = f; const layer = el("div", "ink"); applyFill(layer, f); film.append(layer);
    break;
  }

  function text(target, body, look) {
    const { styles, fallback, own, vertical } = look;
    const scale = num(first(body, "normAutofit"), "fontScale", 100000) / 100000, tight = num(first(body, "normAutofit"), "lnSpcReduction") / 100000;
    const bodies = [child(body, "bodyPr"), ...look.bodies];
    const prop = name => bodies.find(b => b?.hasAttribute(name))?.getAttribute(name);
    const inset = (name, d) => unit(Number(prop(name) ?? d));
    target.style.padding = [inset("tIns", 45720), inset("rIns", 91440), inset("bIns", 45720), inset("lIns", 91440)].join(" ");
    target.style.justifyContent = { ctr: "center", b: "flex-end" }[look.anchor || prop("anchor")] || "flex-start";
    if (on(prop("anchorCtr"))) target.style.alignItems = "center";
    if (prop("wrap") === "none") target.classList.add("nowrap");
    const vert = prop("vert");
    if (vert && vert !== "horz" && !vertical) target.classList.add(vert === "vert270" ? "up" : "down");
    const counters = [], paras = target.paras = [];
    target.info = { ...target.info, anchor: look.anchor || prop("anchor") || "t", pad: ["lIns", "tIns", "rIns", "bIns"].map((n, i) => Number(prop(n) ?? (i % 2 ? 45720 : 91440))), nowrap: prop("wrap") === "none", vert };
    for (const p of [...body.children].filter(c => c.localName === "p")) {
      const pPr = child(p, "pPr"), lvl = num(pPr, "lvl");
      const level = s => child(s, `lvl${lvl + 1}pPr`) || child(s, "defPPr");
      const near = styles.map(level).filter(Boolean), far = fallback.map(level).filter(Boolean), chain = [pPr, ...near, ...far].filter(Boolean);
      const attr = name => chain.find(s => s.hasAttribute(name))?.getAttribute(name);
      const node = name => { for (const s of chain) { const n = child(s, name); if (n) return n; } };
      const runStyle = rPr => {
        const a = [rPr, ...near.map(s => child(s, "defRPr"))].filter(Boolean), b = far.map(s => child(s, "defRPr")).filter(Boolean), list = [...a, ...b];
        const get = name => list.find(s => s.hasAttribute(name))?.getAttribute(name);
        const paint = set => { for (const s of set) { const f = fill(fillNode(s), ctx, new Map()); if (f?.main) return f.main; } };
        const link = child(rPr, "hlinkClick");
        const c = link && theme.colours.hlink ? [...theme.colours.hlink, 1] : paint(a) || own || paint(b) || [...(theme.colours[ctx.map.tx1] || [0, 0, 0]), 1];
        let face = list.map(s => child(s, "latin")?.getAttribute("typeface")).find(Boolean) || look.font || "+mn-lt";
        const rawFace = face;
        if (face.startsWith("+")) face = theme.fonts[face.slice(1, 3)] || "Calibri";
        const size = (Number(get("sz")) || 1800) / 100 * scale;
        return { c, face: rawFace, color: css(c), size, fontSize: unit(size * 12700), fontFamily: `"${face.replace(/["\\]/g, "")}", Calibri, Carlito, "Segoe UI", sans-serif`,
          fontWeight: on(get("b")) ? "700" : "400", fontStyle: on(get("i")) ? "italic" : "normal", textTransform: get("cap") === "all" ? "uppercase" : "none", fontVariantCaps: get("cap") === "small" ? "small-caps" : "normal",
          textDecoration: [(link || (get("u") && get("u") !== "none")) && "underline", get("strike") && get("strike") !== "noStrike" && "line-through"].filter(Boolean).join(" ") || "none",
          letterSpacing: get("spc") ? unit(Number(get("spc")) * 127) : "normal", shift: Number(get("baseline")) || 0 };
      };
      const put = (n, s) => { const { size, shift, c, face, ...rest } = s; Object.assign(n.style, rest); if (shift) { n.style.verticalAlign = shift > 0 ? "super" : "sub"; n.style.fontSize = unit(size * 12700 * 0.66); } };
      const para = { runs: [] }; paras.push(para);
      const note = (t, s) => para.runs.push({ t, cap: s.textTransform === "uppercase" ? "all" : s.fontVariantCaps === "small-caps" ? "small" : undefined, s: Math.round(s.size * 10) / 10, c: s.c, f: s.face, b: s.fontWeight === "700", i: s.fontStyle === "italic", u: s.textDecoration.includes("underline"), k: s.textDecoration.includes("line-through") });
      const line = el("p"), runs = [...p.children].filter(c => ["r", "br", "fld"].includes(c.localName));
      const base = runStyle(child(runs.find(r => r.localName !== "br"), "rPr") || child(p, "endParaRPr"));
      line.style.fontSize = base.fontSize; line.style.fontFamily = base.fontFamily;
      line.style.textAlign = { ctr: "center", r: "right", just: "justify", dist: "justify" }[attr("algn")] || "left";
      const spacing = name => { const n = node(name), pct = child(n, "spcPct"), pts = child(n, "spcPts"); return pct ? { pct: num(pct, "val") / 100000 } : pts ? { pts: num(pts, "val") / 100 } : null; };
      const ln = spacing("lnSpc");
      line.style.lineHeight = ln?.pts ? unit(ln.pts * 12700) : String(1.2 * Math.max(0.5, (ln?.pct ?? 1) - tight));
      for (const [name, side] of [["spcBef", "marginTop"], ["spcAft", "marginBottom"]]) {
        const s = spacing(name);
        if (s && !(name === "spcBef" && !target.childElementCount)) line.style[side] = unit((s.pts ?? s.pct * base.size * 1.2) * scale * 12700);
      }
      Object.assign(para, { al: { ctr: "c", r: "r", just: "j", dist: "j" }[attr("algn")] || "l", lv: lvl, sp: ln?.pct ?? 1, bef: spacing("spcBef")?.pts ?? (spacing("spcBef")?.pct || 0) * base.size * 1.2 });
      const marL = Number(attr("marL")) || 0, indent = Number(attr("indent")) || 0;
      line.style.paddingLeft = unit(marL); line.style.textIndent = unit(indent);
      const bullet = chain.map(s => [...s.children].find(c => ["buNone", "buChar", "buAutoNum"].includes(c.localName))).find(Boolean);
      const hasText = runs.some(r => first(r, "t")?.textContent);
      if (hasText && bullet?.localName === "buAutoNum") { counters[lvl] = (counters[lvl] ?? num(bullet, "startAt", 1) - 1) + 1; counters.length = lvl + 1; } else if (hasText) counters.length = Math.min(counters.length, lvl);
      if (hasText && bullet && bullet.localName !== "buNone") {
        const font = node("buFont")?.getAttribute("typeface") || "", raw = bullet.getAttribute("char") || "", type = bullet.getAttribute("type") || "";
        const letter = n => String.fromCharCode(97 + (n - 1) % 26);
        let mark = raw;
        if (bullet.localName === "buAutoNum") { const n = counters[lvl]; mark = (type.endsWith("ParenBoth") ? "(" : "") + (type.startsWith("alphaLc") ? letter(n) : type.startsWith("alphaUc") ? letter(n).toUpperCase() : n) + (/Paren(R|Both)$/.test(type) ? ")" : "."); }
        else if (/wingdings/i.test(font)) mark = { "§": "▪", "ü": "✓", "Ø": "➢", "q": "❑", "v": "❖", "l": "●", "n": "■", "à": "→" }[raw] || "•";
        else if (/symbol/i.test(font)) mark = "•";
        para.bu = bullet.localName === "buAutoNum" ? "1" : mark;
        const b = el("span", "mark", mark), c = colour(node("buClr"), ctx);
        put(b, { ...base, textDecoration: "none" }); if (c) b.style.color = css(c);
        const pct = node("buSzPct"); if (pct) b.style.fontSize = unit(base.size * num(pct, "val", 100000) / 100000 * 12700);
        b.style.minWidth = unit(Math.max(0, -indent)); line.append(b);
      }
      for (const r of runs) {
        if (r.localName === "br") { line.append(el("br")); note("\v", base); continue; }
        const s = el("span", "", first(r, "t")?.textContent || ""); const rs = runStyle(child(r, "rPr")); put(s, rs); note(s.textContent, rs); line.append(s);
      }
      if (!runs.length) note("", base);
      if (!runs.length || runs.at(-1).localName === "br") line.append(el("br"));
      target.append(line);
    }
  }

  function table(target, tbl, h) {
    const pr = child(tbl, "tblPr"), style = all(deck.tableStyles, "tblStyle").find(s => s.getAttribute("styleId") === child(pr, "tableStyleId")?.textContent);
    const cols = all(child(tbl, "tblGrid"), "gridCol").map(c => num(c, "w")), rows = [...tbl.children].filter(c => c.localName === "tr");
    const grid = el("div", "table");
    grid.style.gridTemplateColumns = cols.map(c => c + "fr").join(" ");
    grid.style.gridTemplateRows = rows.map(r => `minmax(${unit(num(r, "h"))}, auto)`).join(" ");
    const firstRow = on(pr?.getAttribute("firstRow")), banded = on(pr?.getAttribute("bandRow")), firstCol = on(pr?.getAttribute("firstCol"));
    rows.forEach((row, y) => [...row.children].filter(c => c.localName === "tc").forEach((tc, x) => {
      if (on(tc.getAttribute("hMerge")) || on(tc.getAttribute("vMerge"))) return;
      const cell = el("div", "words"), tcPr = child(tc, "tcPr");
      cell.style.gridArea = `${y + 1} / ${x + 1} / span ${num(tc, "rowSpan", 1)} / span ${num(tc, "gridSpan", 1)}`;
      const parts = [firstRow && y === 0 && "firstRow", firstCol && x === 0 && "firstCol", banded && !(firstRow && y === 0) && ((y - (firstRow ? 1 : 0)) % 2 ? "band2H" : "band1H"), "wholeTbl"].filter(Boolean).map(n => child(style, n)).filter(Boolean);
      let f = fill(fillNode(tcPr), ctx, new Map()), own = null, bold = false;
      for (const p of parts) {
        if (f === undefined) f = fill(fillNode(child(child(p, "tcStyle"), "fill")), ctx, new Map());
        const tx = child(p, "tcTxStyle"); own = own || colour(tx, ctx); bold = bold || tx?.getAttribute("b") === "on";
      }
      applyFill(cell, f);
      const side = { lnL: ["left", "borderLeft"], lnR: ["right", "borderRight"], lnT: ["top", "borderTop"], lnB: ["bottom", "borderBottom"] };
      for (const k in side) {
        let l = lineOf(child(tcPr, k), ctx);
        if (!l) for (const p of parts) {
          const b = child(child(p, "tcStyle"), "tcBdr"), edge = { lnL: x === 0, lnR: x === cols.length - 1, lnT: y === 0, lnB: y === rows.length - 1 }[k];
          const holder = child(b, edge || p.localName !== "wholeTbl" ? side[k][0] : k === "lnL" || k === "lnR" ? "insideV" : "insideH");
          l = lineOf(child(holder, "ln"), ctx); if (l) break;
        }
        if (l?.fill?.css && l.fill.main) cell.style[side[k][1]] = `${unit(l.width || 12700)} solid ${css(l.fill.main)}`;
      }
      const attrs = document.createElementNS("urn:cell", "bodyPr");
      for (const [a, b] of [["marL", "lIns"], ["marR", "rIns"], ["marT", "tIns"], ["marB", "bIns"]]) if (tcPr?.hasAttribute(a)) attrs.setAttribute(b, tcPr.getAttribute(a));
      const body = child(tc, "txBody");
      cell.info = { x, y, fill: f };
      if (body) text(cell, body, { styles: [], fallback: [deck.defaults], own, bodies: [attrs], anchor: tcPr?.getAttribute("anchor") || "t" });
      if (bold) cell.classList.add("strong");
      grid.append(cell);
    }));
    target.append(grid);
  }

  function shape(node, t, part, decorative, group) {
    const kind = node.localName, ph = phOf(node);
    if (decorative && ph) return;
    if (on(first(node.firstElementChild, "cNvPr")?.getAttribute("hidden"))) return;
    const family = ph && !decorative ? parentShapes(ph, parents.map(p => p?.doc)) : [];
    const spPr = child(node, "spPr"), props = [spPr, ...family.map(s => child(s, "spPr"))];
    const xfrm = kind === "graphicFrame" ? child(node, "xfrm") : props.map(p => child(p, "xfrm")).find(Boolean);
    const box = place(xfrm, child(spPr, "xfrm") || kind === "graphicFrame" ? t : START);
    if (!box) return;
    const holder = el("div", "shape");
    Object.assign(holder.style, { left: box.x / W * 100 + "%", top: box.y / H * 100 + "%", width: box.w / W * 100 + "%", height: box.h / H * 100 + "%" });
    const turn = num(xfrm, "rot") / 60000; if (turn) holder.style.transform = `rotate(${turn}deg)`;
    const flip = [on(xfrm.getAttribute("flipH")) ? -1 : 1, on(xfrm.getAttribute("flipV")) ? -1 : 1], flipped = flip[0] < 0 || flip[1] < 0;
    film.append(holder);
    let outer = null; for (let n = node.parentElement; n; n = n.parentElement) if (n.localName === "grpSp") outer = n;
    const info = holder.info = { kind, box, turn, flip, ph, decorative, id: first(node.firstElementChild, "cNvPr")?.getAttribute("id"), name: first(node.firstElementChild, "cNvPr")?.getAttribute("name"), alt: first(node.firstElementChild, "cNvPr")?.getAttribute("descr"), group: outer && first(outer, "cNvPr")?.getAttribute("id") };
    if (kind === "graphicFrame") {
      const tbl = first(node, "tbl");
      const data = first(node, "graphicData"), chart = slide.parts?.get(rel(child(data, "chart"), "id"));
      const model = slide.parts?.get(rel(child(data, "relIds"), "dm")), drawing = model && slide.parts.get(first(model.doc, "dataModelExt")?.getAttribute("relId"));
      const picture = chart && drawChart(chart, box.w, box.h, ctx);
      info.table = tbl; info.chart = chart;
      if (tbl) table(holder, tbl, box.h);
      else if (picture) { applyFill(holder, fill(fillNode(child(chart.doc.documentElement, "spPr")), ctx, chart.rels)); holder.append(picture); }
      else if (drawing) { holder.remove(); tree(first(drawing.doc, "spTree"), { ox: box.x, oy: box.y, sx: 1, sy: 1 }, drawing, false); }
      else holder.append(el("div", "later", /chart/.test(first(node, "graphicData")?.getAttribute("uri")) ? "Chart" : model ? "Diagram: " + (all(model.doc, "pt").map(n => paragraphs(n).join(" ")).filter(Boolean).join(", ") || "no text") : "Object"));
      return;
    }
    const style = child(node, "style"), fillRef = child(style, "fillRef"), lnRef = child(style, "lnRef"), fontRef = child(style, "fontRef");
    let f; for (const p of props) if ((f = fill(fillNode(p), ctx, part.rels, undefined, group)) !== undefined) break;
    if (f === undefined && fillRef) f = themed(theme.fills, num(fillRef, "idx"), fillRef, ctx);
    const refLine = lnRef && lineOf(theme.lines[num(lnRef, "idx") - 1], ctx, colour(lnRef, ctx) || undefined);
    const lines = [...props.map(p => lineOf(child(p, "ln"), ctx)), refLine].filter(Boolean);
    const stroke = lines.map(l => l.fill).find(x => x !== undefined), width = lines.map(l => l.width).find(x => x !== undefined) ?? 9525, dash = lines.map(l => l.dash).find(Boolean);
    const line = stroke?.main && { stroke: css(stroke.main), width: unit(Math.max(width, W / 2400)), dash: dash && dash !== "solid" };

    const geomNode = props.map(p => child(p, "prstGeom") || child(p, "custGeom")).find(Boolean), geom = geomNode?.getAttribute("prst") || "rect";
    const adj = (d, i = 0) => { const g = all(child(geomNode, "avLst"), "gd")[i]?.getAttribute("fmla")?.match(/^val (-?\d+)$/); return (g ? Number(g[1]) : d) / 100000; };
    Object.assign(info, { fill: f, stroke: stroke?.main, lineWidth: width, dash: line?.dash, geom, geomNode, ln: props.map(p => child(p, "ln")).find(Boolean), shadow: !!first(child(spPr, "effectLst"), "outerShdw") });
    const ink = el("div", "ink"); if (flipped) ink.style.transform = `scale(${flip})`;
    const stroked = shapeNode => { shapeNode.style.cssText = `fill:none;stroke:${line.stroke};stroke-width:${line.width}`; if (line.dash) shapeNode.style.strokeDasharray = `calc(${line.width} * 4) calc(${line.width} * 3)`; };
    if (kind === "cxnSp" || geom === "line") {
      if (line) { const s = svg("svg", { class: "stroke" }), l = svg("line", { x1: 0, y1: 0, x2: "100%", y2: "100%" }); stroked(l); s.append(l); ink.append(s); holder.append(ink); }
      return;
    }
    const w = box.w || 1, h = box.h || 1;
    const d = geomNode?.localName === "custGeom" ? customPath(geomNode, w, h) : POLY[geom] && "M" + POLY[geom](w, h, adj).map(p => p.join(" ")).join("L") + "Z";
    const area = el("div", "ink");
    if (d) {
      const id = "clip" + ++clipId, s = svg("svg", { class: "stroke", viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: "none" });
      const clip = svg("clipPath", { id, clipPathUnits: "objectBoundingBox" }); clip.append(svg("path", { d, transform: `scale(${1 / w} ${1 / h})` }));
      s.append(clip); area.style.clipPath = `url(#${id})`;
      if (line) { const p = svg("path", { d, "vector-effect": "non-scaling-stroke" }); stroked(p); s.append(p); }
      ink.append(area, s);
    } else {
      const r = geom === "ellipse" ? "50%" : /^round/i.test(geom) ? unit(Math.min(w, h) * Math.min(0.5, adj(16667))) : "";
      area.style.borderRadius = r; ink.append(area);
      if (line) { const edge = el("div", "ink"); edge.style.borderRadius = r; edge.style.border = `${line.width} ${line.dash ? "dashed" : "solid"} ${line.stroke}`; edge.style.margin = `calc(${line.width} / -2)`; ink.append(edge); }
    }
    applyFill(area, f);
    if (kind === "pic") {
      const pic = info.pic = child(node, "blipFill"), r = info.image = part.rels.get(rel(first(pic, "blip"), "embed"));
      if (r && !r.external) { if (MIME[ext(r.target)]) showImage(area, r.target, first(pic, "blip"), child(pic, "srcRect")); else holder.append(el("div", "later", `.${ext(r.target)} picture`)); }
    }
    holder.append(ink);
    const body = child(node, "txBody"); info.body = body;
    if (body && all(body, "t").some(x => x.textContent)) {
      const words = el("div", "words"), bodies = family.map(s => child(child(s, "txBody"), "bodyPr"));
      const styles = [child(body, "lstStyle"), ...family.map(s => child(child(s, "txBody"), "lstStyle"))].filter(Boolean);
      const tx = child(slide.master?.doc.documentElement, "txStyles");
      const big = ph && child(tx, ph.type === "title" ? "titleStyle" : ["dt", "ftr", "sldNum"].includes(ph.type) ? "otherStyle" : "bodyStyle");
      text(words, body, { styles: big ? [...styles, big] : styles, fallback: [deck.defaults].filter(Boolean), own: colour(fontRef, ctx), bodies,
        font: fontRef && { major: "+mj-lt", minor: "+mn-lt" }[fontRef.getAttribute("idx")] });
      const pad = SPACE[geom];
      if (pad) { const [l, t, r, b] = typeof pad === "function" ? pad(w, h, adj) : pad; words.style.inset = [t, r, b, l].map(v => v * 100 + "%").join(" "); }
      holder.append(words);
    }
  }
  function tree(node, t, part, decorative, group) {
    for (const n of node?.children || []) {
      const kind = n.localName;
      if (kind === "AlternateContent") {
        const a = child(n, "Choice"), b = child(n, "Fallback");
        tree(b?.childElementCount && !first(a, "graphicFrame") ? b : a, t, part, decorative, group);
      } else if (kind === "grpSp") {
        const pr = child(n, "grpSpPr"), f = fill(fillNode(pr), ctx, part.rels, undefined, group);
        tree(n, groupTransform(child(pr, "xfrm"), t), part, decorative, f === undefined ? group : f);
      } else if (["sp", "pic", "graphicFrame", "cxnSp"].includes(kind)) shape(n, t, part, decorative, group);
    }
  }
  const shows = part => !["0", "false"].includes(part?.doc.documentElement.getAttribute("showMasterSp"));
  if (slide.master && shows(slide) && shows(slide.layout)) tree(first(slide.master.doc, "spTree"), START, slide.master, true);
  if (slide.layout && shows(slide)) tree(first(slide.layout.doc, "spTree"), START, slide.layout, true);
  tree(first(slide.doc, "spTree"), START, slide, false);
}
