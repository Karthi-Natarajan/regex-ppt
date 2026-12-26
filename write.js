"use strict";
// Saves the presentation as a real .pptx file.
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const emu = px => Math.round(px * EMU);
const LAYOUT_TYPE = { title: "title", content: "obj", two: "twoObj", only: "titleOnly", section: "secHead", blank: "blank" };
const LAYOUT_KEYS = Object.keys(LAYOUT_TYPE);
const okLink = url => /^(https?:\/\/|mailto:)[^\s]+$/i.test(url || "");

class Rels {
  constructor() { this.list = []; }
  add(type, target, external) {
    const old = this.list.findIndex(r => r[0] === type && r[1] === target);
    return "rId" + (old >= 0 ? old + 1 : this.list.push([type, target, external]));
  }
  xml() { return `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.list.map(([t, x, e], i) => `<Relationship Id="rId${i + 1}" Type="${t.startsWith("http") ? t : REL + t}" Target="${xmlText(x)}"${e ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`; }
}
const solid = (ref, alpha) => `<a:solidFill>${xmlColour(ref, alpha)}</a:solidFill>`;
const fillXml = (f, alpha) => !f ? "<a:noFill/>" : f.g ? `<a:gradFill rotWithShape="1"><a:gsLst>${f.g.map((c, i, l) => `<a:gs pos="${Math.round(i / (l.length - 1) * 100000)}">${xmlColour(c, alpha)}</a:gs>`).join("")}</a:gsLst><a:lin ang="${Math.round((f.a % 360 + 360) % 360 * 60000)}" scaled="0"/></a:gradFill>` : solid(f, alpha);
const lineXml = (l, it = {}, alpha) => !l ? "<a:ln><a:noFill/></a:ln>" : `<a:ln w="${Math.round(l.w * 12700)}">${solid(l.c, alpha)}${l.dash ? `<a:prstDash val="${xmlText(l.dash)}"/>` : ""}${it.type === "line" ? `${it.tail ? '<a:headEnd type="triangle"/>' : ""}${it.head ? '<a:tailEnd type="triangle"/>' : ""}` : ""}</a:ln>`;
const boxXml = (it, tag = "a") => `<${tag}:xfrm${it.rot ? ` rot="${Math.round(((it.rot % 360) + 360) % 360 * 60000)}"` : ""}${it.flipH ? ' flipH="1"' : ""}${it.flipV ? ' flipV="1"' : ""}><a:off x="${emu(it.x)}" y="${emu(it.y)}"/><a:ext cx="${emu(Math.max(0, it.w))}" cy="${emu(Math.max(0, it.h))}"/></${tag}:xfrm>`;
const geomXml = it => it.cust || `<a:prstGeom prst="${xmlText(it.geom === "text" ? "rect" : it.geom || "rect")}"><a:avLst>${(it.adj || []).map(([n, v]) => `<a:gd name="${xmlText(n)}" fmla="val ${Math.round(v)}"/>`).join("")}</a:avLst></a:prstGeom>`;

function parasXml(paras, base, rels) {
  const look = (r, tag) => {
    const l = { ...base, ...lookOf(r) }, link = okLink(l.h) && tag === "rPr";
    const face = l.f === "+mj" ? "+mj-lt" : l.f === "+mn" ? "+mn-lt" : l.f;
    return `<a:${tag} lang="en-US" sz="${Math.round(clamp(l.s, 1, 4000) * 100)}" b="${l.b ? 1 : 0}" i="${l.i ? 1 : 0}"${l.u ? ' u="sng"' : ""}${l.k ? ' strike="sngStrike"' : ""}${l.cap ? ` cap="${l.cap}"` : ""} dirty="0">${link ? "" : solid(l.c)}<a:latin typeface="${xmlText(face)}"/>${link ? `<a:hlinkClick r:id="${rels.add("hyperlink", l.h, true)}"/>` : ""}</a:${tag}>`;
  };
  return paras.map(p => {
    const depth = (p.lv || 0) + (p.bu ? 1 : 0), first = { ...base, ...lookOf(p.runs[0]) };
    const mark = p.bu === "1" ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>' : p.bu ? `<a:buFont typeface="Arial"/><a:buChar char="${xmlText(p.bu)}"/>` : "<a:buNone/>";
    const runs = p.runs.filter(r => r.t).map(r => r.t.split("\v").map(t => t && `<a:r>${look(r, "rPr")}<a:t>${xmlText(t)}</a:t></a:r>`).join(`<a:br>${look({ ...r, h: undefined }, "rPr")}</a:br>`)).join("");
    return `<a:p><a:pPr marL="${emu(depth * 27)}" indent="${p.bu ? -emu(27) : 0}" algn="${{ c: "ctr", r: "r", j: "just" }[p.al] || "l"}"${p.lv ? ` lvl="${Math.min(p.lv, 8)}"` : ""}><a:lnSpc><a:spcPct val="${Math.round((p.sp || 1) * 100000)}"/></a:lnSpc><a:spcBef><a:spcPts val="${Math.round((p.bef || 0) * 100)}"/></a:spcBef>${p.bu ? `<a:buClr>${xmlColour(p.bc || first.c)}</a:buClr>` : ""}${mark}</a:pPr>${runs}${look({ ...p.runs.at(-1), h: undefined }, "endParaRPr")}</a:p>`;
  }).join("");
}
const bodyXml = it => {
  const [l, t, r, b] = it.pad || [9.6, 4.8, 9.6, 4.8];
  return `<a:bodyPr wrap="${it.nowrap ? "none" : "square"}" lIns="${emu(l)}" tIns="${emu(t)}" rIns="${emu(r)}" bIns="${emu(b)}" anchor="${{ m: "ctr", b: "b" }[it.anchor] || "t"}"${it.vert ? ` vert="${it.vert === "up" ? "vert270" : "vert"}"` : ""} rtlCol="0">${it.geom === "text" && !it.ph ? "<a:spAutoFit/>" : "<a:noAutofit/>"}</a:bodyPr><a:lstStyle/>`;
};
const phXml = (it, lay) => it.ph === "title" ? `<p:ph type="${lay === "title" ? "ctrTitle" : "title"}"/>` : it.ph === "body" ? `<p:ph type="${lay === "title" ? "subTitle" : "body"}" idx="1"/>` : it.ph === "body2" ? '<p:ph type="body" idx="2"/>' : "";
const treeXml = inner => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${inner}</p:spTree>`;
const decoXml = (list, doc, from) => list.map(([geom, x, y, w, h, fill], i) => `<p:sp><p:nvSpPr><p:cNvPr id="${from + i}" name="Theme shape ${i + 1}"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr>${boxXml({ x: x * doc.w / 1280, y: y * doc.h / 720, w: w * doc.w / 1280, h: h * doc.h / 720 })}${geomXml({ geom })}${fillXml(fill)}<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`).join("");

function stepsOf(slide) { // what appears on each click; a group counts once
  const seen = new Map();
  for (const it of slide.items) if (it.anim) { const key = it.g || it.id, old = seen.get(key); if (old) old.ids.push(it.id); else seen.set(key, { key, kind: it.anim.k, n: it.anim.n, ids: [it.id] }); }
  for (const s of seen.values()) if (slide.items.some(it => it.g === s.key)) s.ids = slide.items.filter(it => it.g === s.key).map(it => it.id);
  return [...seen.values()].sort((a, b) => a.n - b.n);
}
function timingXml(steps, spid) {
  let id = 3;
  const start = d => `<p:stCondLst><p:cond delay="${d}"/></p:stCondLst>`;
  const one = s => {
    const target = `<p:tgtEl><p:spTgt spid="${spid.get(s.key)}"/></p:tgtEl>`, attr = n => `<p:attrNameLst><p:attrName>${n}</p:attrName></p:attrNameLst>`;
    const [preset, sub] = { appear: [1, 0], fade: [10, 0], fly: [2, 4] }[s.kind] || [1, 0], a = id++, b = id++, c = id++;
    const set = `<p:set><p:cBhvr><p:cTn id="${id++}" dur="1" fill="hold">${start(0)}</p:cTn>${target}${attr("style.visibility")}</p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const move = (name, from, to) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id++}" dur="500" fill="hold"/>${target}${attr(name)}</p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
    const effect = s.kind === "fade" ? `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${id++}" dur="500"/>${target}</p:cBhvr></p:animEffect>` : s.kind === "fly" ? move("ppt_x", "#ppt_x", "#ppt_x") + move("ppt_y", "1+#ppt_h/2", "#ppt_y") : "";
    return `<p:par><p:cTn id="${a}" fill="hold">${start("indefinite")}<p:childTnLst><p:par><p:cTn id="${b}" fill="hold">${start(0)}<p:childTnLst><p:par><p:cTn id="${c}" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold" nodeType="clickEffect">${start(0)}<p:childTnLst>${set}${effect}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  };
  const cond = e => `<p:cond evt="${e}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`;
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${steps.map(one).join("")}</p:childTnLst></p:cTn><p:prevCondLst>${cond("onPrev")}</p:prevCondLst><p:nextCondLst>${cond("onNext")}</p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

// The numbers behind a chart, as a tiny Excel file, so "Edit data" works in PowerPoint
async function workbookOf(it) {
  const text = v => `t="inlineStr"><is><t>${xmlText(v)}</t></is></c>`;
  const rows = [`<row r="1"><c r="A1" ${text("")}${it.series.map((s, i) => `<c r="${letterOf(i + 1)}1" ${text(s.name)}`).join("")}</row>`,
    ...it.cats.map((c, k) => `<row r="${k + 2}"><c r="A${k + 2}" ${text(c)}${it.series.map((s, i) => Number.isFinite(s.vals[k]) ? `<c r="${letterOf(i + 1)}${k + 2}"><v>${s.vals[k]}</v></c>` : "").join("")}</row>`)];
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", root = new Rels(), book = new Rels();
  root.add("officeDocument", "xl/workbook.xml"); book.add("worksheet", "worksheets/sheet1.xml");
  const files = {
    "[Content_Types].xml": `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": root.xml(), "xl/_rels/workbook.xml.rels": book.xml(),
    "xl/workbook.xml": `${HEAD}<workbook xmlns="${main}" xmlns:r="${REL.slice(0, -1)}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/worksheets/sheet1.xml": `${HEAD}<worksheet xmlns="${main}"><sheetData>${rows.join("")}</sheetData></worksheet>`,
  };
  const zip = makeZip(Object.entries(files).map(([name, t]) => ({ name, data: new TextEncoder().encode(t) })));
  return new Uint8Array(await zip.arrayBuffer());
}

async function writeDeck(doc, media, title) {
  const files = new Map(), types = [], enc = new TextEncoder(), theme = doc.theme, exts = new Set(), names = new Map();
  const put = (name, xml, type) => { files.set(name, typeof xml === "string" ? enc.encode(xml) : xml); if (type) types.push([name, type]); };
  const P = "application/vnd.openxmlformats-officedocument.presentationml.", O = "application/vnd.openxmlformats-officedocument.";
  const picture = async id => {
    if (names.has(id)) return names.get(id);
    const m = media.get(id); if (!m) return null;
    const e = { "image/png": "png", "image/jpeg": "jpeg", "image/gif": "gif" }[m.blob.type] || "png", name = `media/image${names.size + 1}.${e}`;
    names.set(id, name); exts.add(e); put("ppt/" + name, new Uint8Array(await m.blob.arrayBuffer()));
    return name;
  };
  const xfrmOf = box => box; let charts = 0;

  // One object. next() hands out the shape numbers.
  async function objectXml(it, slide, rels, next, spid) {
    const id = next(); spid.set(it.id, id);
    const nv = (name, more = "") => `<p:cNvPr id="${id}" name="${xmlText(name)} ${id}"${it.alt ? ` descr="${xmlText(it.alt)}"` : ""}/>${more}`;
    const shadow = it.shadow ? '<a:effectLst><a:outerShdw blurRad="63500" dist="47625" dir="3180000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="35000"/></a:srgbClr></a:outerShdw></a:effectLst>' : "";
    if (it.type === "line") return `<p:cxnSp><p:nvCxnSpPr>${nv("Line")}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${boxXml(it)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${lineXml(it.line, it, it.op)}${shadow}</p:spPr></p:cxnSp>`;
    if (it.type === "image") {
      const name = await picture(it.src); if (!name) return "";
      const c = it.crop, op = it.op !== undefined && it.op < 1 ? `<a:alphaModFix amt="${Math.round(it.op * 100000)}"/>` : "";
      return `<p:pic><p:nvPicPr>${nv("Picture")}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rels.add("image", "../" + name)}">${op}</a:blip>${c ? `<a:srcRect l="${Math.round(c[0] * 1e5)}" t="${Math.round(c[1] * 1e5)}" r="${Math.round(c[2] * 1e5)}" b="${Math.round(c[3] * 1e5)}"/>` : ""}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${boxXml(it)}${geomXml(it)}${lineXml(it.line)}${shadow}</p:spPr></p:pic>`;
    }
    const frame = (name, uri, inner) => `<p:graphicFrame><p:nvGraphicFramePr>${nv(name)}<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${boxXml(xfrmOf({ ...it, rot: 0 }), "p")}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
    if (it.type === "chart") {
      const n = ++charts, cr = new Rels(); cr.add("package", `../embeddings/Microsoft_Excel_Sheet${n}.xlsx`);
      put(`ppt/embeddings/Microsoft_Excel_Sheet${n}.xlsx`, await workbookOf(it)); exts.add("xlsx");
      put(`ppt/charts/chart${n}.xml`, chartXml(it, true), O + "drawingml.chart+xml"); put(`ppt/charts/_rels/chart${n}.xml.rels`, cr.xml());
      return frame("Chart", "chart", `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rels.add("chart", `../charts/chart${n}.xml`)}"/>`);
    }
    if (it.type === "table") {
      const sum = it.cols.reduce((a, b) => a + b, 0), edge = ["L", "R", "T", "B"].map(k => `<a:ln${k} w="12700">${solid("lt1")}</a:ln${k}>`).join("");
      const rows = it.rows.map((r, y) => `<a:tr h="${emu(r.h)}">${r.cells.map((c, x) => `<a:tc${c.cs > 1 ? ` gridSpan="${c.cs}"` : ""}${c.rs > 1 ? ` rowSpan="${c.rs}"` : ""}${c.gone === "h" || c.gone === "hv" ? ' hMerge="1"' : ""}${c.gone === "v" || c.gone === "hv" ? ' vMerge="1"' : ""}><a:txBody><a:bodyPr/><a:lstStyle/>${parasXml(c.text, baseLook(it, slide, theme, [y, x]), rels)}</a:txBody><a:tcPr${it.pad ? ["L", "T", "R", "B"].map((k, i) => ` mar${k}="${emu(it.pad[i])}"`).join("") : ""} anchor="ctr">${edge}${fillXml(cellFill(it, y, x))}</a:tcPr></a:tc>`).join("")}</a:tr>`).join("");
      return frame("Table", "table", `<a:tbl><a:tblPr${it.head ? ' firstRow="1"' : ""}${it.band ? ' bandRow="1"' : ""}><a:tableStyleId>{2D5ABB26-0587-4C30-8999-92F81FD0307C}</a:tableStyleId></a:tblPr><a:tblGrid>${it.cols.map(c => `<a:gridCol w="${emu(c / sum * it.w)}"/>`).join("")}</a:tblGrid>${rows}</a:tbl>`);
    }
    const text = it.text || [para()], ph = phXml(it, slide.lay);
    return `<p:sp><p:nvSpPr>${nv(it.ph === "title" ? "Title" : it.ph ? "Text" : it.geom === "text" ? "TextBox" : "Shape")}<p:cNvSpPr${it.geom === "text" && !it.ph ? ' txBox="1"' : ""}/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${boxXml(it)}${geomXml(it)}${fillXml(it.fill, it.op)}${lineXml(it.line, it, it.op)}${shadow}</p:spPr><p:txBody>${bodyXml(it)}${parasXml(text, baseLook(it, slide, theme), rels)}</p:txBody></p:sp>`;
  }

  const main = new Rels(); main.add("slideMaster", "slideMasters/slideMaster1.xml");
  const slideIds = [];
  for (const [i, slide] of doc.slides.entries()) {
    const rels = new Rels(), spid = new Map(), lay = LAYOUT_KEYS.includes(slide.lay) ? slide.lay : "blank"; let n = 2, inner = "";
    rels.add("slideLayout", `../slideLayouts/slideLayout${LAYOUT_KEYS.indexOf(lay) + 1}.xml`);
    const next = () => n++;
    for (let k = 0; k < slide.items.length; k++) {
      const it = slide.items[k];
      if (!it.g) { inner += await objectXml(it, slide, rels, next, spid); continue; }
      const members = []; while (k < slide.items.length && slide.items[k].g === it.g) members.push(slide.items[k++]); k--;
      const id = next(); spid.set(it.g, id);
      const x = Math.min(...members.map(m => m.x)), y = Math.min(...members.map(m => m.y)), at = `x="${emu(x)}" y="${emu(y)}"`, size = `cx="${emu(Math.max(...members.map(m => m.x + m.w)) - x)}" cy="${emu(Math.max(...members.map(m => m.y + m.h)) - y)}"`;
      let body = ""; for (const m of members) body += await objectXml({ ...m, ph: undefined }, slide, rels, next, spid);
      inner += `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Group ${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off ${at}/><a:ext ${size}/><a:chOff ${at}/><a:chExt ${size}/></a:xfrm></p:grpSpPr>${body}</p:grpSp>`;
    }
    const back = slide.backPic && await picture(slide.backPic);
    const bg = back ? `<p:bg><p:bgPr><a:blipFill><a:blip r:embed="${rels.add("image", "../" + back)}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>` : slide.back ? `<p:bg><p:bgPr>${fillXml(slide.back)}<a:effectLst/></p:bgPr></p:bg>` : "";
    const trans = { fade: "<p:fade/>", push: '<p:push dir="l"/>', wipe: '<p:wipe dir="l"/>' }[slide.trans], steps = stepsOf(slide);
    if (slide.notes) {
      const nr = new Rels(); nr.add("notesMaster", "../notesMasters/notesMaster1.xml"); nr.add("slide", `../slides/slide${i + 1}.xml`);
      put(`ppt/notesSlides/notesSlide${i + 1}.xml`, `${HEAD}<p:notes ${NS}><p:cSld>${treeXml(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${slide.notes.split("\n").map(t => `<a:p>${t ? `<a:r><a:rPr lang="en-US"/><a:t>${xmlText(t)}</a:t></a:r>` : '<a:endParaRPr lang="en-US"/>'}</a:p>`).join("")}</p:txBody></p:sp>`)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`, P + "notesSlide+xml");
      put(`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, nr.xml()); rels.add("notesSlide", `../notesSlides/notesSlide${i + 1}.xml`);
    }
    put(`ppt/slides/slide${i + 1}.xml`, `${HEAD}<p:sld ${NS}${slide.hidden ? ' show="0"' : ""}${slide.plain || back ? ' showMasterSp="0"' : ""}><p:cSld>${bg}${treeXml(inner)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${trans ? `<p:transition spd="med">${trans}</p:transition>` : ""}${steps.length ? timingXml(steps, spid) : ""}</p:sld>`, P + "slide+xml");
    put(`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels.xml());
    slideIds.push(main.add("slide", `slides/slide${i + 1}.xml`));
  }

  // Theme, master and layouts
  const scheme = Object.entries(theme.c).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join(""), font = f => `<a:latin typeface="${xmlText(f)}"/><a:ea typeface=""/><a:cs typeface=""/>`, ph = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const themeXml = `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${xmlText(theme.name)}"><a:themeElements><a:clrScheme name="${xmlText(theme.name)}">${scheme}</a:clrScheme><a:fontScheme name="${xmlText(theme.name)}"><a:majorFont>${font(theme.major)}</a:majorFont><a:minorFont>${font(theme.minor)}</a:minorFont></a:fontScheme><a:fmtScheme name="Simple"><a:fillStyleLst>${ph.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[9525, 19050, 28575].map(w => `<a:ln w="${w}">${ph}</a:ln>`).join("")}</a:lnStyleLst><a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${ph.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  put("ppt/theme/theme1.xml", themeXml, O + "theme+xml"); put("ppt/theme/theme2.xml", themeXml, O + "theme+xml");
  const frameSlide = { lay: "content" }, scaled = it => ({ ...it, x: it.x * doc.w / 1280, y: it.y * doc.h / 720, w: it.w * doc.w / 1280, h: it.h * doc.h / 720 });
  const hold = (it, id, lay) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${it.ph === "title" ? "Title" : "Text"} ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${phXml(it, lay)}</p:nvPr></p:nvSpPr><p:spPr>${boxXml(scaled(it))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody>${bodyXml(it)}${parasXml([para(it.prompt, {}, { ...it.text[0], runs: undefined })], baseLook(it, { lay }, theme), new Rels())}</p:txBody></p:sp>`;
  const level = (n, s, bullet) => `<a:lvl${n}pPr marL="${bullet ? emu(27 * n) : 0}" indent="${bullet ? -emu(27) : 0}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${bullet ? '<a:spcBef><a:spcPts val="800"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>'}<a:defRPr sz="${s * 100}" kern="1200">${solid("dk1")}<a:latin typeface="${s === 36 ? "+mj-lt" : "+mn-lt"}"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`;
  const levels = [24, 20, 18, 16, 16, 16, 16, 16, 16], other = levels.map((_, i) => level(i + 1, 18)).join("");
  const mr = new Rels(), layoutIds = LAYOUT_KEYS.map((_, i) => mr.add("slideLayout", `../slideLayouts/slideLayout${i + 1}.xml`)); mr.add("theme", "../theme/theme1.xml");
  const [mt, mb] = LAYOUTS.content[1]();
  put("ppt/slideMasters/slideMaster1.xml", `${HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr>${solid("lt1")}<a:effectLst/></p:bgPr></p:bg>${treeXml(decoXml(theme.deco || [], doc, 20) + hold(mt, 2) + hold(mb, 3))}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst>${layoutIds.map((id, i) => `<p:sldLayoutId id="${2147483649 + i}" r:id="${id}"/>`).join("")}</p:sldLayoutIdLst><p:txStyles><p:titleStyle>${level(1, 36)}</p:titleStyle><p:bodyStyle>${levels.map((s, i) => level(i + 1, s, true)).join("")}</p:bodyStyle><p:otherStyle>${other}</p:otherStyle></p:txStyles></p:sldMaster>`, P + "slideMaster+xml");
  put("ppt/slideMasters/_rels/slideMaster1.xml.rels", mr.xml());
  LAYOUT_KEYS.forEach((key, i) => {
    const cover = isCover({ lay: key }), lr = new Rels(); lr.add("slideMaster", "../slideMasters/slideMaster1.xml");
    put(`ppt/slideLayouts/slideLayout${i + 1}.xml`, `${HEAD}<p:sldLayout ${NS} type="${LAYOUT_TYPE[key]}" preserve="1"${cover ? ' showMasterSp="0"' : ""}><p:cSld name="${LAYOUTS[key][0]}">${cover ? `<p:bg><p:bgPr>${solid(theme.coverBack)}<a:effectLst/></p:bgPr></p:bg>` : ""}${treeXml((cover ? decoXml(theme.cover || [], doc, 20) : "") + LAYOUTS[key][1]().map((it, k) => hold(it, k + 2, key)).join(""))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`, P + "slideLayout+xml");
    put(`ppt/slideLayouts/_rels/slideLayout${i + 1}.xml.rels`, lr.xml());
  });
  const hasNotes = doc.slides.some(s => s.notes); let notesId = "";
  if (hasNotes) {
    const nr = new Rels(); nr.add("theme", "../theme/theme2.xml"); notesId = main.add("notesMaster", "notesMasters/notesMaster1.xml");
    const nb = (id, type, idx, x, y, w, h, body) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Notes ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}" idx="${idx}"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>${body ? '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Notes</a:t></a:r></a:p></p:txBody>' : ""}</p:sp>`;
    put("ppt/notesMasters/notesMaster1.xml", `${HEAD}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr>${solid("lt1")}<a:effectLst/></p:bgPr></p:bg>${treeXml(nb(2, "sldImg", 2, 685800, 1143000, 5486400, 3086100) + nb(3, "body", 3, 685800, 4400550, 5486400, 3600450, true))}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:notesMaster>`, P + "notesMaster+xml");
    put("ppt/notesMasters/_rels/notesMaster1.xml.rels", nr.xml());
  }
  main.add("theme", "theme/theme1.xml"); main.add("presProps", "presProps.xml"); main.add("viewProps", "viewProps.xml"); main.add("tableStyles", "tableStyles.xml");
  put("ppt/presProps.xml", `${HEAD}<p:presentationPr ${NS}/>`, P + "presProps+xml"); put("ppt/viewProps.xml", `${HEAD}<p:viewPr ${NS}/>`, P + "viewProps+xml");
  put("ppt/tableStyles.xml", `${HEAD}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`, P + "tableStyles+xml");
  put("ppt/presentation.xml", `${HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${hasNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="${notesId}"/></p:notesMasterIdLst>` : ""}<p:sldIdLst>${slideIds.map((id, i) => `<p:sldId id="${256 + i}" r:id="${id}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${emu(doc.w)}" cy="${emu(doc.h)}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle>${other}</p:defaultTextStyle></p:presentation>`, P + "presentation.main+xml");
  put("ppt/_rels/presentation.xml.rels", main.xml());
  const now = new Date().toISOString().slice(0, 19) + "Z", core = "http://schemas.openxmlformats.org/package/2006/";
  put("docProps/core.xml", `${HEAD}<cp:coreProperties xmlns:cp="${core}metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`, "application/vnd.openxmlformats-package.core-properties+xml");
  put("docProps/app.xml", `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Regex PPT</Application><Slides>${doc.slides.length}</Slides></Properties>`, O + "extended-properties+xml");
  const root = new Rels(); root.add("officeDocument", "ppt/presentation.xml"); root.add(core + "relationships/metadata/core-properties", "docProps/core.xml"); root.add("extended-properties", "docProps/app.xml");
  put("_rels/.rels", root.xml());
  const mimes = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", xlsx: O + "spreadsheetml.sheet" };
  const list = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...exts].map(e => `<Default Extension="${e}" ContentType="${mimes[e]}"/>`).join("")}${types.map(([n, t]) => `<Override PartName="/${n}" ContentType="${t}"/>`).join("")}</Types>`;
  return new Blob([makeZip([{ name: "[Content_Types].xml", data: enc.encode(list) }, ...[...files].map(([name, data]) => ({ name, data }))])], { type: P + "presentation" });
}
