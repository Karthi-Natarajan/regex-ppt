"use strict";
// Builds a small presentation in memory, so visitors can try the page without a file.
function sampleDeck() {
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"';
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  const rels = list => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([t, x], i) => `<Relationship Id="rId${i + 1}" Type="${REL}${t}" Target="${x}"/>`).join("")}</Relationships>`;
  const fillOf = c => `<a:solidFill><a:schemeClr val="${c}"/></a:solidFill>`;
  let id = 2;
  const box = ([x, y, w, h], tag = "a") => `<${tag}:xfrm><a:off x="${x * 10000}" y="${y * 10000}"/><a:ext cx="${w * 10000}" cy="${h * 10000}"/></${tag}:xfrm>`;
  const shape = (at, lines, { size = 20, color = "tx1", fill, geom = "rect", align = "l", title, bold, bullet } = {}) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="Shape"/><p:cNvSpPr/><p:nvPr>${title ? '<p:ph type="title"/>' : ""}</p:nvPr></p:nvSpPr><p:spPr>${box(at)}<a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>${fill ? fillOf(fill) : "<a:noFill/>"}</p:spPr><p:txBody><a:bodyPr anchor="ctr"/>${[].concat(lines).map(t => `<a:p><a:pPr algn="${align}"${bullet ? ' marL="342900" indent="-342900"><a:buChar char="•"/></a:pPr>' : "/>"}<a:r><a:rPr sz="${size * 100}"${bold ? ' b="1"' : ""}>${fillOf(color)}</a:rPr><a:t>${t}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;
  const slide = (body, back = "bg1") => `<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${fillOf(back)}</p:bgPr></p:bg><p:spTree>${body}</p:spTree></p:cSld></p:sld>`;
  const cache = (tag, list) => `<c:${tag}Cache>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("")}</c:${tag}Cache>`;
  const kinds = ["Slides", "Layouts", "Pictures", "Themes"], series = [["Small deck", [8, 11, 5, 1]], ["Large deck", [24, 14, 31, 2]]];
  const files = {
    "_rels/.rels": rels([["officeDocument", "ppt/presentation.xml"]]),
    "ppt/presentation.xml": `<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/><p:sldId id="258" r:id="rId3"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": rels([1, 2, 3].map(n => ["slide", `slides/slide${n}.xml`])),
    "ppt/theme/theme1.xml": `<a:theme ${NS} name="Sample"><a:themeElements><a:clrScheme name="Sample">${Object.entries({ dk1: "10222B", lt1: "FFFFFF", dk2: "0C2431", lt2: "E6EBEC", accent1: "1F7A8C", accent2: "E07A3F", accent3: "F2B84B", accent4: "5B8E55", accent5: "7A5C99", accent6: "B93A14", hlink: "1F7A8C", folHlink: "7A5C99" }).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join("")}</a:clrScheme></a:themeElements></a:theme>`,
    "ppt/slideMasters/slideMaster1.xml": `<p:sldMaster ${NS}><p:cSld><p:spTree/></p:cSld></p:sldMaster>`,
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": rels([["theme", "../theme/theme1.xml"]]),
    "ppt/slideLayouts/slideLayout1.xml": `<p:sldLayout ${NS}><p:cSld><p:spTree/></p:cSld></p:sldLayout>`,
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": rels([["slideMaster", "../slideMasters/slideMaster1.xml"]]),
    "ppt/slides/slide1.xml": slide(shape([760, 90, 380, 380], "", { fill: "accent2", geom: "ellipse" }) + shape([900, 330, 260, 260], "", { fill: "accent3", geom: "diamond" }) + shape([80, 180, 700, 180], "A presentation is a ZIP file", { size: 48, color: "bg1", title: true, bold: true }) + shape([80, 380, 640, 80], "Open the Files tab to see what is packed inside.", { size: 22, color: "bg2" }), "dk2"),
    "ppt/slides/slide2.xml": slide(shape([80, 40, 1050, 100], "Files inside two sample decks", { size: 36, title: true, bold: true }) + `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="50" name="Chart"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${box([80, 160, 1050, 480], "p")}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId2"/></a:graphicData></a:graphic></p:graphicFrame>`),
    "ppt/charts/chart1.xml": `<c:chartSpace ${NS}><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${series.map(([n, v], i) => `<c:ser><c:idx val="${i}"/><c:tx><c:strRef>${cache("str", [n])}</c:strRef></c:tx><c:cat><c:strRef>${cache("str", kinds)}</c:strRef></c:cat><c:val><c:numRef>${cache("num", v)}</c:numRef></c:val></c:ser>`).join("")}<c:gapWidth val="80"/></c:barChart><c:catAx/><c:valAx><c:majorGridlines/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/></c:legend></c:chart><c:txPr><a:p><a:pPr><a:defRPr sz="1600"/></a:pPr></a:p></c:txPr></c:chartSpace>`,
    "ppt/slides/slide3.xml": slide(shape([80, 40, 1050, 100], "How a slide is found", { size: 36, title: true, bold: true })
      + ["presentation.xml", "slide list", "slide1.xml"].map((t, i) => shape([80 + i * 365, 190, 340, 150], t, { fill: `accent${[1, 4, 5][i]}`, color: "bg1", geom: "homePlate", align: "ctr", size: 22, bold: true })).join("")
      + shape([80, 390, 1050, 200], ["The slide list decides the order, not the number in the file name", "Each slide has a small .rels file that points to its pictures and charts"], { size: 22, bullet: true })),
    "ppt/notesSlides/notesSlide1.xml": `<p:notes ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>Speaker notes are saved in their own file.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
  };
  const layout = ["slideLayout", "../slideLayouts/slideLayout1.xml"];
  files["ppt/slides/_rels/slide1.xml.rels"] = rels([layout]);
  files["ppt/slides/_rels/slide2.xml.rels"] = rels([layout, ["chart", "../charts/chart1.xml"]]);
  files["ppt/slides/_rels/slide3.xml.rels"] = rels([layout, ["notesSlide", "../notesSlides/notesSlide1.xml"]]);
  return makeZip(Object.entries(files).map(([name, text]) => ({ name, data: new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?>' + text) })));
}
