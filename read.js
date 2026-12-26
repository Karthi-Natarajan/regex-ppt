"use strict";
// Regex PPT: reads a .pptx in the browser. No libraries, no uploads.

/* ---------- ZIP ---------- */
const MAX_PART = 300 * 1024 * 1024; // refuse absurdly large unpacked parts

class Zip {
  constructor(buffer) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
    this.entries = new Map(); // lower-case path -> entry
    const v = this.view, n = buffer.byteLength;
    if (n >= 8 && v.getUint32(0) === 0xd0cf11e0)
      throw new Error("This is an old .ppt or a password-protected file. Save it as a normal .pptx and try again.");
    let end = -1;
    for (let i = n - 22; i >= Math.max(0, n - 65557); i--)
      if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error("This is not a .pptx file, or it is damaged.");
    const count = v.getUint16(end + 10, true);
    let p = v.getUint32(end + 16, true);
    if (count === 0xffff || p === 0xffffffff) throw new Error("This file is too large for Regex PPT (ZIP64).");
    for (let i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error("The file list inside this .pptx is damaged.");
      const nameLen = v.getUint16(p + 28, true);
      const path = new TextDecoder().decode(this.bytes.subarray(p + 46, p + 46 + nameLen));
      if (!path.endsWith("/")) this.entries.set(path.toLowerCase(), {
        path, method: v.getUint16(p + 10, true),
        crc: v.getUint32(p + 16, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true),
      });
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  }
  has(path) { return this.entries.has(path.toLowerCase()); }
  async read(path) {
    const e = this.entries.get(path.toLowerCase());
    if (!e) throw new Error("Missing part: " + path);
    const start = e.at + 30 + this.view.getUint16(e.at + 26, true) + this.view.getUint16(e.at + 28, true);
    const data = this.bytes.subarray(start, start + e.packed);
    if (e.method === 0) return data;
    if (e.method !== 8) throw new Error("Unsupported compression in " + e.path);
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_PART) { await reader.cancel(); throw new Error(e.path + " is too large to open."); }
      chunks.push(value);
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  async xml(path) {
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(await this.read(path)), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("Damaged XML in " + path);
    return doc;
  }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = data => { let c = -1; for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
// Pictures are already compressed, so they are stored as they are.
function makeZip(files) {
  const parts = [], list = [], date = 0x21; let at = 0, listSize = 0;
  for (const { name, data } of files) {
    const path = new TextEncoder().encode(name), crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30)), row = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x04034b50, true); row.setUint32(0, 0x02014b50, true); row.setUint16(4, 20, true);
    for (const [v, o] of [[head, 4], [row, 6]]) {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, date, true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true);
      v.setUint16(o + 22, path.length, true);
    }
    row.setUint32(42, at, true);
    parts.push(head.buffer, path, data); list.push(row.buffer, path);
    at += 30 + path.length + data.length; listSize += 46 + path.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, listSize, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...list, end.buffer], { type: "application/zip" });
}

/* ---------- File names: this is the regex part ---------- */
const KINDS = [
  ["Slides", /^ppt\/slides\/slide\d+\.xml$/i],
  ["Speaker notes", /^ppt\/notesSlides\/notesSlide\d+\.xml$/i],
  ["Layouts and masters", /^ppt\/(slideLayouts|slideMasters|notesMasters|handoutMasters)\/[^/]+\.xml$/i],
  ["Pictures", /^ppt\/media\/.+\.(png|jpe?g|gif|bmp|tiff?|svg|emf|wmf|wdp|webp|ico)$/i],
  ["Audio and video", /^ppt\/media\//i],
  ["Themes and styles", /^ppt\/(theme\/[^/]+|tableStyles)\.xml$/i],
  ["Charts and diagrams", /^ppt\/(charts|diagrams|drawings)\/[^/]+$/i],
  ["Comments", /^ppt\/(comments\/.+|commentAuthors\.xml|authors\.xml)$/i],
  ["Embedded files, fonts and macros", /^ppt\/(embeddings\/|fonts\/|activeX\/|vbaProject)/i],
  ["Links between files", /\.rels$/i],
  ["Presentation settings", /^ppt\/(presentation|presProps|viewProps)\.xml$/i],
  ["Document details", /^(docProps|docMetadata|customXml)\//i],
  ["Other", /./],
];
const kindOf = path => KINDS.find(([, re]) => re.test(path))[0];
const PICTURE = KINDS.find(k => k[0] === "Pictures")[1];
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp", ico: "image/x-icon" };
const ext = path => path.split(".").pop().toLowerCase();

/* ---------- XML helpers ---------- */
const all = (node, name) => node ? [...node.getElementsByTagNameNS("*", name)] : [];
const first = (node, name) => node ? node.getElementsByTagNameNS("*", name)[0] : undefined;
const child = (node, name) => node && [...node.children].find(c => c.localName === name);
// r:id style attributes: same local name, but in the relationships namespace
const rel = (node, name) => node && [...node.attributes].find(a => a.localName === name && a.namespaceURI)?.value;

function resolve(from, target) {
  if (target.startsWith("/")) return target.slice(1);
  const out = from.split("/").slice(0, -1);
  for (const s of target.split("/")) s === ".." ? out.pop() : s !== "." && out.push(s);
  return out.join("/");
}
async function links(zip, part) {
  const cut = part.lastIndexOf("/") + 1;
  const path = part.slice(0, cut) + "_rels/" + part.slice(cut) + ".rels";
  const map = new Map();
  if (!zip.has(path)) return map;
  for (const r of all(await zip.xml(path), "Relationship")) {
    const external = r.getAttribute("TargetMode") === "External", target = r.getAttribute("Target") || "";
    map.set(r.getAttribute("Id"), {
      type: (r.getAttribute("Type") || "").split("/").pop(),
      target: external ? target : resolve(part, target), external,
    });
  }
  return map;
}
const linked = (map, type) => [...map.values()].find(r => r.type === type && !r.external)?.target;

/* ---------- Slides ---------- */
const paragraph = p => all(p, "*").map(n => n.localName === "t" ? n.textContent : n.localName === "br" ? "\n" : "").join("");
const paragraphs = node => all(node, "p").map(paragraph).filter(t => t.trim());

function place(xfrm, t) {
  const off = child(xfrm, "off"), size = child(xfrm, "ext");
  if (!off || !size) return null;
  const n = (e, a) => Number(e.getAttribute(a)) || 0;
  return { x: t.ox + n(off, "x") * t.sx, y: t.oy + n(off, "y") * t.sy, w: n(size, "cx") * t.sx, h: n(size, "cy") * t.sy };
}
function groupTransform(xfrm, t) {
  const box = place(xfrm, t), co = child(xfrm, "chOff"), ce = child(xfrm, "chExt");
  if (!box || !co || !ce) return t;
  const sx = box.w / (Number(ce.getAttribute("cx")) || 1), sy = box.h / (Number(ce.getAttribute("cy")) || 1);
  return { sx, sy, ox: box.x - Number(co.getAttribute("x")) * sx, oy: box.y - Number(co.getAttribute("y")) * sy };
}
const START = { ox: 0, oy: 0, sx: 1, sy: 1 };
const phOf = shape => {
  const ph = first(shape.firstElementChild, "ph");
  if (!ph) return null;
  const type = ph.getAttribute("type") || "body";
  return { type: type === "ctrTitle" ? "title" : type === "obj" || type === "subTitle" ? "body" : type, idx: ph.getAttribute("idx") };
};
const vertOf = shape => first(shape, "bodyPr")?.getAttribute("vert");
// A placeholder without its own position or text direction takes it from the layout, then the master.
function inherited(ph, parents, get) {
  for (const s of parentShapes(ph, parents)) { const v = get(s); if (v) return v; }
  return null;
}
// The layout is matched by number first; the master only by type.
function parentShapes(ph, parents) {
  const found = []; let type = ph.type;
  parents.forEach((doc, i) => {
    const shapes = all(doc, "sp").map(s => ({ s, ph: phOf(s) })).filter(x => x.ph);
    const hit = (!i && ph.idx && shapes.find(x => x.ph.idx === ph.idx)) || shapes.find(x => x.ph.type === type)
      || (i && !["title", "dt", "ftr", "sldNum"].includes(type) && shapes.find(x => x.ph.type === "body"));
    if (hit) { found.push(hit.s); if (!i) type = hit.ph.type; }
  });
  return found;
}
function walk(tree, t, parents, rels, out) {
  for (const node of tree ? tree.children : []) {
    const kind = node.localName;
    if (kind === "AlternateContent") {
      walk(child(node, "Choice") || child(node, "Fallback"), t, parents, rels, out);
    } else if (kind === "grpSp") {
      walk(node, groupTransform(child(child(node, "grpSpPr"), "xfrm"), t), parents, rels, out);
    } else if (["sp", "pic", "graphicFrame", "cxnSp"].includes(kind)) {
      const ph = phOf(node);
      const box = place(kind === "graphicFrame" ? child(node, "xfrm") : child(child(node, "spPr"), "xfrm"), t)
        || (ph && inherited(ph, parents, s => place(child(child(s, "spPr"), "xfrm"), START)));
      const size = all(node, "rPr").map(r => Number(r.getAttribute("sz"))).find(Boolean);
      out.push({
        kind, box, vert: vertOf(node) || (ph && inherited(ph, parents, vertOf)), title: ph?.type === "title", text: paragraphs(node),
        size: size ? size / 100 : ph?.type === "title" ? 40 : 18,
        named: first(node.firstElementChild, "cNvPr")?.getAttribute("descr") || "", sizes: all(node, "rPr").map(r => Number(r.getAttribute("sz")) / 100).filter(Boolean),
        image: kind === "pic" ? rels.get(rel(first(node, "blip"), "embed")) : null,
      });
    }
  }
  return out;
}

async function readDeck(buffer) {
  const zip = new Zip(buffer);
  const root = await links(zip, "");
  const main = linked(root, "officeDocument") || "ppt/presentation.xml";
  if (!zip.has(main) || !/^ppt\//i.test(main)) throw new Error("This file has no presentation inside. Is it really a .pptx?");
  const doc = await zip.xml(main), mainRels = await links(zip, main);
  const sz = first(doc, "sldSz");
  const width = Number(sz?.getAttribute("cx")) || 9144000, height = Number(sz?.getAttribute("cy")) || 6858000;

  // The real order is the list in presentation.xml, not the numbers in the file names.
  const order = all(first(doc, "sldIdLst"), "sldId").map(s => mainRels.get(rel(s, "id"))?.target).filter(Boolean);
  const cache = new Map();
  const cached = async path => {
    if (!path || !zip.has(path)) return null;
    if (!cache.has(path)) cache.set(path, { doc: await zip.xml(path), rels: await links(zip, path) });
    return cache.get(path);
  };
  const slides = [];
  for (const path of order) {
    try {
      const xml = await zip.xml(path), rels = await links(zip, path);
      const layout = await cached(linked(rels, "slideLayout"));
      const master = layout && await cached(linked(layout.rels, "slideMaster"));
      const shapes = walk(first(xml, "spTree"), START, [layout?.doc, master?.doc].filter(Boolean), rels, []);
      const notesPath = linked(rels, "notesSlide");
      let notes = "";
      if (notesPath && zip.has(notesPath))
        notes = all(await zip.xml(notesPath), "sp").filter(s => phOf(s)?.type === "body").flatMap(paragraphs).join("\n");
      const theme = master && await cached(linked(master.rels, "theme"));
      const parts = new Map(); // charts and diagrams used on this slide
      for (const [id, r] of rels) if (/^(chart|diagramData|diagramDrawing)$/.test(r.type) && !r.external) parts.set(id, await cached(r.target).catch(() => null));
      slides.push({ parts, path, doc: xml, rels, layout, master, theme, shapes, notes, hidden: ["0", "false"].includes(xml.documentElement.getAttribute("show")) });
    } catch (e) {
      slides.push({ path, shapes: [], notes: "", hidden: false, error: e.message });
    }
  }
  const stylesPath = linked(mainRels, "tableStyles");
  const tableStyles = stylesPath && zip.has(stylesPath) ? await zip.xml(stylesPath).catch(() => null) : null;
  const core = linked(root, "core-properties"), details = {};
  if (core && zip.has(core)) for (const n of (await zip.xml(core).catch(() => null))?.documentElement.children || []) details[n.localName] = n.textContent;
  return { zip, width, height, slides, tableStyles, details, defaults: first(doc, "defaultTextStyle"), files: [...zip.entries.values()] };
}

/* ---------- Small helpers ---------- */
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text; // textContent only: file content never becomes HTML
  return n;
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const bytes = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
let deck = null, urls = new Map();
function imageUrl(zip, path) {
  const type = MIME[ext(path)];
  if (!type || !zip.has(path)) return Promise.resolve(null);
  if (!urls.has(path)) urls.set(path, zip.read(path).then(b => URL.createObjectURL(new Blob([b], { type }))).catch(() => null));
  return urls.get(path);
}
