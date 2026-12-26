"use strict";
// The slide editor: selecting, moving, typing, undo, saving and the slideshow.

let doc = newDoc(THEMES[0]), media = new Map(), cur = 0, sel = [], ed = null, scale = 1;
let past = [], future = [], last = JSON.stringify(doc), lastTag = "", lastTime = 0, unsaved = false, handle = null, clip = null, guides = [];
const S = () => doc.slides[cur], picked = () => S().items.filter(it => sel.includes(it.id)), byId = id => S().items.find(it => it.id === id);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform), KEY = isMac ? "Cmd" : "Ctrl";

/* ---------- Messages ---------- */
let stateTimer;
function say(text, error) { clearTimeout(stateTimer); $("state").textContent = text; $("state").className = error ? "error" : ""; if (!error) stateTimer = setTimeout(showState, 4000); }
const showState = () => { $("state").className = ""; $("state").textContent = unsaved ? "Not saved to a file yet" : ""; };
function ask(text, yes) {
  $("askText").textContent = text; $("askYes").textContent = yes; $("ask").showModal();
  return new Promise(done => { const end = v => { $("ask").close(); done(v); }; $("askYes").onclick = () => end(true); $("askNo").onclick = () => end(false); $("ask").oncancel = () => done(false); });
}

/* ---------- History ---------- */
function commit(tag = "") {
  const now = JSON.stringify(doc); if (now === last) return;
  if (!(tag && tag === lastTag && Date.now() - lastTime < 1200)) { past.push({ json: last, cur }); if (past.length > 100) past.shift(); }
  last = now; future = []; lastTag = tag; lastTime = Date.now(); unsaved = true;
  if (!$("state").classList.contains("error")) showState();
  keepDraft(); buttons();
}
function travel(from, to) {
  if (!from.length) return;
  const typing = ed; ed = null; to.push({ json: last, cur }); const step = from.pop();
  last = step.json; doc = JSON.parse(last); cur = Math.min(step.cur, doc.slides.length - 1); lastTag = "";
  sel = sel.filter(id => byId(id)); if (typing && byId(typing.id)?.text) { const p = byId(typing.id).text; ed = { ...typing, pending: null, sel: ends(p) }; }
  unsaved = true; keepDraft(); draw(); buttons();
}
const undo = () => travel(past, future), redo = () => travel(future, past);
const buttons = () => { $("undo").disabled = !past.length; $("redo").disabled = !future.length; };
// Make a change, redraw, and remember it for Undo
function change(fn, tag) { fn(); drawStage(); fit(); commit(tag); drawOver(); drawSide(); drawMinis(); }

/* ---------- Drawing the workspace ---------- */
function draw() { drawStage(); drawOver(); drawSide(); drawMinis(); $("notes").value = S().notes || ""; }
function drawStage() {
  const desk = $("desk"), W = desk.clientWidth, H = desk.clientHeight;
  scale = Math.max(0.05, Math.min((W - 48) / doc.w, (H - 56) / doc.h));
  Object.assign($("paper").style, { width: doc.w * scale + "px", height: doc.h * scale + "px", left: (W - doc.w * scale) / 2 + "px", top: (H - doc.h * scale) / 2 + "px" });
  $("canvas").style.transform = `scale(${scale})`;
  $("canvas").replaceChildren(drawSlide(S(), doc, media, true));
  if (ed) openText();
}
const boxOf = id => $("canvas").querySelector(`[data-id="${id}"]`);
function drawOver() {
  const over = $("over"); over.replaceChildren();
  const place = (n, x, y, w, h) => { Object.assign(n.style, { left: x * scale + "px", top: y * scale + "px", width: w * scale + "px", height: h * scale + "px" }); over.append(n); return n; };
  const list = picked();
  for (const it of list) if (it.type !== "line" || it.rot) { const e = place(el("div", "edge" + (ed ? " soft" : "")), it.x, it.y, it.w, it.h); if (it.rot) e.style.transform = `rotate(${it.rot}deg)`; }
  for (const [axis, at] of guides) { const g = el("div", "guide"); Object.assign(g.style, axis === "x" ? { left: at * scale + "px", top: 0, bottom: 0, width: "1px" } : { top: at * scale + "px", left: 0, right: 0, height: "1px" }); over.append(g); }
  if (list.length !== 1 || ed) return;
  const it = list[0], grip = (x, y, name, cursor) => { const g = el("div", "grip" + (name === "turn" ? " turn" : "")); g.dataset.grip = name; g.style.left = x * scale + "px"; g.style.top = y * scale + "px"; if (cursor) g.style.cursor = cursor; over.append(g); };
  if (it.type === "line" && !it.rot) { const [a, b] = lineEnds(it); grip(a.x, a.y, "from", "crosshair"); grip(b.x, b.y, "to", "crosshair"); return; }
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2, curs = ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"];
  for (const [n, sx, sy, a] of [["n", 0, -1, 0], ["ne", 1, -1, 1], ["e", 1, 0, 2], ["se", 1, 1, 3], ["s", 0, 1, 0], ["sw", -1, 1, 1], ["w", -1, 0, 2], ["nw", -1, -1, 3]]) {
    const p = spin(sx * it.w / 2, sy * it.h / 2, it.rot); grip(cx + p.x, cy + p.y, n, curs[(a + Math.round((it.rot || 0) / 45) + 8) % 4]);
  }
  if (it.type !== "table" && it.type !== "chart") { const p = spin(0, -it.h / 2 - 28 / scale, it.rot); grip(cx + p.x, cy + p.y, "turn"); }
}
const spin = (x, y, deg = 0) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; };
const lineEnds = it => { const L = it.x, R = it.x + it.w, T = it.y, B = it.y + it.h; return [{ x: it.flipH ? R : L, y: it.flipV ? B : T }, { x: it.flipH ? L : R, y: it.flipV ? T : B }]; };
const setLine = (it, a, b) => Object.assign(it, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y), flipH: a.x > b.x, flipV: a.y > b.y });

const seen = new WeakMap(); // small slide -> what it was drawn from
function drawMinis() {
  const ol = $("minis"), theme = JSON.stringify([doc.theme, doc.w, doc.h]);
  while (ol.children.length > doc.slides.length) ol.lastChild.remove();
  doc.slides.forEach((s, i) => {
    let li = ol.children[i]; if (!li) { li = el("li"); li.draggable = true; const b = el("button"); b.type = "button"; li.append(b); ol.append(li); }
    const b = li.firstChild, key = JSON.stringify(s) + theme;
    if (seen.get(b) !== key) { b.replaceChildren(miniature(s, doc, media, 148)); seen.set(b, key); b.className = s.hidden ? "hid" : ""; b.setAttribute("aria-label", `Slide ${i + 1}${s.hidden ? ", hidden" : ""}`); }
    b.setAttribute("aria-current", String(i === cur));
  });
}
function goTo(i, focus) {
  if (ed) closeText(); cur = clamp(i, 0, doc.slides.length - 1); sel = []; draw();
  const li = $("minis").children[cur]; li?.scrollIntoView({ block: "nearest", inline: "nearest" }); if (focus) li?.firstChild.focus();
}

/* ---------- Typing ---------- */
const ends = paras => { const p = paras.length - 1, at = { p, o: paraLength(paras[p]) }; return [at, at]; };
const textOf = (it, cell) => cell ? it.rows[cell[0]].cells[cell[1]].text : it.text;
const nowText = () => textOf(byId(ed.id), ed.cell);
function putText(paras) { const it = byId(ed.id); if (ed.cell) it.rows[ed.cell[0]].cells[ed.cell[1]].text = paras; else it.text = paras; }
const rootOf = () => { const b = ed && boxOf(ed.id); return b && (ed.cell ? b.querySelector(`[data-cell="${ed.cell}"] .tx`) : b.querySelector(".tx")); };
function startText(it, cell, all) {
  if (ed && (ed.id !== it.id || String(ed.cell) !== String(cell))) closeText();
  if (!byId(it.id)) return;
  if (it.type !== "table" && !it.text) return;
  const paras = textOf(it, cell), e = ends(paras); sel = [it.id]; ed = { id: it.id, cell, pending: null, sel: all ? [{ p: 0, o: 0 }, e[1]] : e };
  drawStage(); drawOver(); drawSide();
}
function openText() {
  const root = rootOf(); if (!root) { ed = null; return; }
  root.contentEditable = "true"; root.spellcheck = false; boxOf(ed.id).classList.add("editing"); root.focus({ preventScroll: true }); setCaret(root, ...ed.sel);
}
function closeText() {
  if (!ed) return; const it = byId(ed.id); ed = null;
  if (it?.type === "shape" && it.geom === "text" && !it.ph && !hasText(it.text)) { S().items = S().items.filter(x => x !== it); sel = []; }
  getSelection().removeAllRanges(); drawStage(); commit(); drawOver(); drawSide(); drawMinis();
}
function caretOf(root) {
  const s = getSelection(); if (!s.rangeCount || !root?.contains(s.anchorNode)) return null;
  const r = s.getRangeAt(0), at = (node, off) => {
    if (node === root) { const n = root.children.length; return off >= n ? { p: n - 1, o: root.children[n - 1]?.textContent.length || 0 } : { p: off, o: 0 }; }
    let p = node; while (p.parentNode !== root) p = p.parentNode;
    const m = document.createRange(); m.selectNodeContents(p); m.setEnd(node, off); return { p: [...root.children].indexOf(p), o: m.toString().length };
  };
  return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
}
function setCaret(root, a, b) {
  const spot = ({ p, o }) => {
    const line = root.children[Math.min(p, root.children.length - 1)], w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); let n, prev = null;
    while ((n = w.nextNode())) { if (o <= n.length) return [n, o]; o -= n.length; prev = n; }
    return prev ? [prev, prev.length] : [line.querySelector("[data-r]") || line, 0];
  };
  const r = document.createRange(); r.setStart(...spot(a)); r.setEnd(...spot(b)); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
const collapsed = () => ed.sel[0].p === ed.sel[1].p && ed.sel[0].o === ed.sel[1].o;
function typeOver(text, a = ed.sel[0], b = ed.sel[1]) { const paras = nowText(), at = replaceText(paras, a, b, text, ed.pending || {}); ed.pending = null; ed.sel = [at, at]; }

$("canvas").addEventListener("beforeinput", e => {
  if (!ed || e.isComposing) return;
  const root = rootOf(); ed.sel = caretOf(root) || ed.sel;
  const [a, b] = ed.sel, paras = nowText(), type = e.inputType, still = collapsed(), p = paras[a.p];
  const own = fn => { e.preventDefault(); change(fn, "type" + ed.id); };
  if (type === "insertParagraph") return own(() => { if (still && p.bu && !paraLength(p)) delete p.bu, delete p.lv; else typeOver("\n"); });
  if (type === "insertLineBreak") return own(() => typeOver("\v"));
  if (type.startsWith("format") || type.startsWith("history")) return e.preventDefault();
  if (type === "insertText" && (ed.pending || a.p !== b.p)) return own(() => typeOver(e.data || ""));
  if (type === "insertFromDrop" || type === "insertFromPaste") return e.preventDefault();
  if (type.startsWith("delete")) {
    if (a.p !== b.p) return own(() => typeOver(""));
    if (still && /Backward/.test(type) && a.o === 0) return own(() => { if (p.bu) { delete p.bu; delete p.lv; } else if (a.p) typeOver("", { p: a.p - 1, o: paraLength(paras[a.p - 1]) }, a); });
    if (still && /Forward/.test(type) && a.o === paraLength(p)) return own(() => { if (paras[a.p + 1]) typeOver("", a, { p: a.p + 1, o: 0 }); });
  }
});
$("canvas").addEventListener("input", () => {
  if (!ed) return; const root = rootOf(), before = nowText();
  if (![...root.children].some(n => n.localName === "p")) { // the browser removed the last line
    const typed = root.textContent; putText([tidyPara({ ...before[0], runs: [{ ...before[0].runs[0], t: typed }] })]); ed.sel = ends(nowText()); change(() => {}, "type" + ed.id); return;
  }
  putText(readText(root)); ed.sel = caretOf(root) || ed.sel;
  if (fit()) drawOver(); commit("type" + ed.id); later();
});
let lateTimer; const later = () => { clearTimeout(lateTimer); lateTimer = setTimeout(() => { drawMinis(); drawSide(); }, 250); };
document.addEventListener("selectionchange", () => {
  if (!ed) return; const c = caretOf(rootOf()); if (!c || JSON.stringify(c) === JSON.stringify(ed.sel)) return;
  ed.sel = c; ed.pending = null; later();
});
// Text boxes and tables grow with their text
function fit() {
  let moved = false;
  for (const it of picked()) {
    const box = boxOf(it.id); if (!box) continue;
    if (it.type === "table") {
      const grid = box.querySelector(".grid");
      it.rows.forEach((r, y) => { const i = r.cells.findIndex(c => !c.gone && !(c.rs > 1)), h = grid.querySelector(`[data-cell="${y},${i}"]`)?.offsetHeight; if (h && Math.abs(h - r.h) > 1) { r.h = h; moved = true; } });
      it.h = it.rows.reduce((a, r) => a + r.h, 0); box.style.height = it.h + "px";
    } else if (it.type === "shape" && it.geom === "text" && !it.ph && !it.vert) {
      const pad = it.pad || [9.6, 4.8, 9.6, 4.8], h = box.querySelector(".tx").offsetHeight + pad[1] + pad[3]; if (Math.abs(h - it.h) > 1) { it.h = h; box.style.height = h + "px"; moved = true; }
    }
  }
  return moved;
}

/* ---------- Text looks ---------- */
const textual = () => picked().filter(it => it.text || it.type === "table");
function eachText(fn) { // every text the current choice covers
  if (ed) { const p = nowText(); fn(p, ...ed.sel); putText(p); return; }
  for (const it of textual()) it.type === "table" ? it.rows.forEach(r => r.cells.forEach(c => fn(c.text))) : fn(it.text);
}
function setLook(look) {
  if (ed && collapsed() && paraLength(nowText()[ed.sel[0].p])) { ed.pending = { ...ed.pending, ...look }; rootOf()?.focus(); drawSide(); return; }
  change(() => eachText((p, a, b) => restyle(p, look, a, b)));
}
function setPara(look) { change(() => eachText((paras, a = { p: 0 }, b = { p: paras.length - 1 }) => { for (let i = a.p; i <= b.p; i++) { const p = paras[i] = { ...paras[i], ...look }; for (const k in look) if (look[k] === undefined) delete p[k]; } })); }
function levelBy(d) { change(() => eachText((paras, a = { p: 0 }, b = { p: paras.length - 1 }) => { for (let i = a.p; i <= b.p; i++) paras[i] = { ...paras[i], lv: clamp((paras[i].lv || 0) + d, 0, 4) }; })); }
function nowLook() {
  const it = ed ? byId(ed.id) : textual()[0]; if (!it) return null;
  const cell = it.type === "table" ? ed?.cell || [0, 0] : null, paras = textOf(it, cell), p = paras[ed ? Math.min(ed.sel[0].p, paras.length - 1) : 0], base = baseLook(it, S(), doc.theme, cell);
  let r = p.runs[0], at = 0; if (ed) for (const x of p.runs) { if (at < ed.sel[0].o || (at === ed.sel[0].o && !collapsed())) r = x; at += x.t.length; }
  return { ...base, ...lookOf(r), ...(ed?.pending || {}), para: p };
}

/* ---------- The mouse ---------- */
const spotOf = e => { const r = $("paper").getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
const withGroups = ids => { const g = new Set(S().items.filter(it => ids.includes(it.id) && it.g).map(it => it.g)); return S().items.filter(it => ids.includes(it.id) || g.has(it.g)).map(it => it.id); };
function drag(e, move, end) {
  const start = spotOf(e), desk = $("desk"); let moved = false; desk.setPointerCapture(e.pointerId);
  const go = x => { const p = spotOf(x); if (!moved && Math.hypot(p.x - start.x, p.y - start.y) * scale < 4) return; moved = true; move(p, start, x); };
  const stop = x => { desk.removeEventListener("pointermove", go); desk.removeEventListener("pointerup", stop); desk.removeEventListener("pointercancel", stop); guides = []; end(moved, x); };
  desk.addEventListener("pointermove", go); desk.addEventListener("pointerup", stop); desk.addEventListener("pointercancel", stop);
}
$("desk").addEventListener("pointerdown", e => {
  if (e.button > 0) return; closePop();
  const grip = e.target.dataset?.grip, box = e.target.closest("#canvas .it"), it = box && byId(box.dataset.id), extra = e.shiftKey || e.ctrlKey || e.metaKey;
  if (ed && e.target.closest("[contenteditable]")) return; // the browser places the caret
  document.activeElement?.blur?.(); e.preventDefault();
  if (grip) return resize(e, picked()[0], grip);
  const cellNode = e.target.closest(".cell"), cell = cellNode ? cellNode.dataset.cell.split(",").map(Number) : null, wasEditing = ed?.id === it?.id;
  if (ed) closeText();
  if (!it || !byId(it.id)) { if (!extra) sel = []; drawOver(); drawSide(); return marquee(e, [...sel]); }
  const mine = withGroups([it.id]), already = sel.includes(it.id);
  if (extra) { sel = already ? sel.filter(id => !mine.includes(id)) : [...sel, ...mine]; drawOver(); drawSide(); return; }
  if (!already) { sel = mine; drawOver(); drawSide(); }
  const list = picked(), from = list.map(x => ({ x: x.x, y: x.y })), lines = snapLines(sel);
  drag(e, (p, s, x) => {
    let dx = p.x - s.x, dy = p.y - s.y; if (x.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0;
    const L = Math.min(...from.map(f => f.x)), T = Math.min(...from.map(f => f.y)), R = Math.max(...list.map((q, i) => from[i].x + q.w)), B = Math.max(...list.map((q, i) => from[i].y + q.h));
    guides = []; if (!x.altKey) { dx += snap("x", [L + dx, (L + R) / 2 + dx, R + dx], lines.x); dy += snap("y", [T + dy, (T + B) / 2 + dy, B + dy], lines.y); }
    list.forEach((q, i) => { q.x = from[i].x + dx; q.y = from[i].y + dy; const b = boxOf(q.id); b.style.left = q.x + "px"; b.style.top = q.y + "px"; }); drawOver();
  }, moved => {
    if (moved) return change(() => {});
    if (list.length > 1 && !it.g) { sel = [it.id]; drawOver(); drawSide(); return; }
    if (!wasEditing && ((already && list.length === 1) || box.classList.contains("vacant")) && (it.text || it.type === "table")) { startText(it, it.type === "table" ? cell || [0, 0] : null); placeCaret(e); }
    else if (it.type === "table" && wasEditing) { startText(it, cell || [0, 0]); placeCaret(e); }
  });
});
function placeCaret(e) { const r = document.caretRangeFromPoint?.(e.clientX, e.clientY); if (ed && r && rootOf()?.contains(r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); ed.sel = caretOf(rootOf()) || ed.sel; } }
$("desk").addEventListener("dblclick", e => {
  const under = document.elementFromPoint(e.clientX, e.clientY) || e.target, box = under.closest( // dragging captures the mouse, so look again
    "#canvas .it"), it = box && byId(box.dataset.id); if (!it || ed) return;
  if (it.type === "chart") return chartData(it);
  const c = under.closest(".cell"); startText(it, it.type === "table" ? c ? c.dataset.cell.split(",").map(Number) : [0, 0] : null); placeCaret(e);
});
function snapLines(ids) {
  const x = [0, doc.w / 2, doc.w], y = [0, doc.h / 2, doc.h];
  for (const it of S().items) if (!ids.includes(it.id) && !it.rot) { x.push(it.x, it.x + it.w / 2, it.x + it.w); y.push(it.y, it.y + it.h / 2, it.y + it.h); }
  return { x, y };
}
function snap(axis, mine, lines) {
  let best = 6 / scale, by = 0, at = null;
  for (const m of mine) for (const l of lines) if (Math.abs(l - m) < Math.abs(best)) { best = by = l - m; at = l; if (!by) break; }
  if (at !== null) guides.push([axis, at]); return by;
}
function marquee(e, keep) {
  const band = el("div", "band");
  drag(e, (p, s) => {
    const x = Math.min(p.x, s.x), y = Math.min(p.y, s.y), w = Math.abs(p.x - s.x), h = Math.abs(p.y - s.y);
    sel = withGroups([...new Set([...keep, ...S().items.filter(it => it.x < x + w && it.x + it.w > x && it.y < y + h && it.y + it.h > y).map(it => it.id)])]);
    drawOver(); Object.assign(band.style, { left: x * scale + "px", top: y * scale + "px", width: w * scale + "px", height: h * scale + "px" }); $("over").append(band);
  }, () => { drawOver(); drawSide(); });
}
function resize(e, it, grip) {
  const o = structuredClone(it), lines = snapLines([it.id]);
  const show = () => { boxOf(it.id).replaceWith(drawItem(it, S(), doc, media, true)); drawOver(); };
  drag(e, (p, s, x) => {
    guides = [];
    if (grip === "from" || grip === "to") {
      const [a, b] = lineEnds(o), still = grip === "from" ? b : a; let q = { ...p };
      if (x.shiftKey) { const L = Math.hypot(q.x - still.x, q.y - still.y), t = Math.round(Math.atan2(q.y - still.y, q.x - still.x) / (Math.PI / 4)) * Math.PI / 4; q = { x: still.x + L * Math.cos(t), y: still.y + L * Math.sin(t) }; }
      else if (!x.altKey) { q.x += snap("x", [q.x], lines.x); q.y += snap("y", [q.y], lines.y); }
      grip === "from" ? setLine(it, q, b) : setLine(it, a, q); return show();
    }
    if (grip === "turn") { let t = Math.atan2(p.y - o.y - o.h / 2, p.x - o.x - o.w / 2) * 180 / Math.PI + 90; const step = x.shiftKey ? 15 : 1; t = Math.round(t / step) * step; for (const k of [0, 90, 180, 270]) if (Math.abs(((t - k) % 360 + 540) % 360 - 180) < 4) t = k; it.rot = (t % 360 + 360) % 360; return show(); }
    const sx = grip.includes("e") ? 1 : grip.includes("w") ? -1 : 0, sy = grip.includes("s") ? 1 : grip.includes("n") ? -1 : 0;
    if (!o.rot && !x.altKey) { if (sx) p = { ...p, x: p.x + snap("x", [p.x], lines.x) }; if (sy) p = { ...p, y: p.y + snap("y", [p.y], lines.y) }; }
    const d = spin(p.x - s.x, p.y - s.y, -(o.rot || 0)); let w = Math.max(8, o.w + d.x * sx), h = Math.max(8, o.h + d.y * sy);
    if (sx && sy && (it.type === "image") !== x.shiftKey) { const k = Math.max(w / o.w, h / o.h); w = o.w * k; h = o.h * k; }
    const c = spin((w - o.w) * sx / 2, (h - o.h) * sy / 2, o.rot);
    Object.assign(it, { w, h, x: o.x + o.w / 2 + c.x - w / 2, y: o.y + o.h / 2 + c.y - h / 2 });
    if (it.type === "table") it.rows.forEach((r, i) => r.h = o.rows[i].h * h / o.h);
    show();
  }, () => change(() => {}));
}

/* ---------- Adding things ---------- */
function add(...items) {
  if (ed) closeText();
  change(() => { S().items.push(...items); sel = items.map(i => i.id); });
}
const centre = (w, h) => { const n = S().items.length % 6 * 14; return { x: (doc.w - w) / 2 + n, y: (doc.h - h) / 2 + n, w, h }; };
const addText = (t = "") => { const it = { id: uid(), type: "shape", geom: "text", ...centre(420, 40), ts: 20, anchor: "t", text: t.split(/\r\n|\r|\n/).map(x => para(x)) }; add(it); if (!t) startText(it); };
const SHAPES = ["rect", "roundRect", "ellipse", "triangle", "rtTriangle", "diamond", "pentagon", "hexagon", "octagon", "parallelogram", "trapezoid", "plus", "rightArrow", "leftArrow", "upArrow", "downArrow", "leftRightArrow", "chevron", "homePlate", "star5", "wedgeRectCallout"];
const SHAPE_NAMES = ["Rectangle", "Rounded rectangle", "Ellipse", "Triangle", "Right triangle", "Diamond", "Pentagon", "Hexagon", "Octagon", "Parallelogram", "Trapezoid", "Plus", "Right arrow", "Left arrow", "Up arrow", "Down arrow", "Two-way arrow", "Chevron", "Pointer", "Star", "Speech box"];
const addShape = geom => { const wide = /Arrow|homePlate|rect|Rect|parallel|trapez/i.test(geom) && !/^(up|down)/.test(geom); add({ id: uid(), type: "shape", geom, ...centre(wide ? 280 : 200, wide ? 160 : 200), fill: "accent1", anchor: "m", text: [para("", {}, { al: "c" })] }); };
const addTable = (cols, rows) => add({ id: uid(), type: "table", ...centre(Math.min(1100, cols * 200), rows * 44), head: true, band: true, tone: "accent1", cols: Array(cols).fill(1), rows: Array.from({ length: rows }, () => ({ h: 44, cells: Array.from({ length: cols }, () => ({ text: [para()] })) })) });
const addChart = kind => add({ id: uid(), type: "chart", kind, ...centre(760, 440), ts: 14, legend: true, labels: kind === "pie" || kind === "doughnut", title: "", cats: ["Jan", "Feb", "Mar", "Apr"], series: kind === "pie" || kind === "doughnut" ? [{ name: "Share", vals: [40, 30, 20, 10] }] : [{ name: "Series 1", vals: [12, 19, 15, 24] }, { name: "Series 2", vals: [8, 11, 17, 20] }] });
async function addPictures(files) {
  const list = [];
  for (const f of files) {
    if (f.size > 40 * 1048576) { say(`${f.name} is over 40 MB, which is too large.`, true); continue; }
    try {
      const m = await toMedia(f), id = uid(); media.set(id, m); const k = Math.min(1, doc.w * 0.6 / m.w, doc.h * 0.7 / m.h), c = centre(m.w * k, m.h * k);
      list.push({ id: uid(), type: "image", src: id, ...c, x: c.x + list.length * 20, y: c.y + list.length * 20, alt: "" });
    } catch { say(`${f.name || "That file"} is not a picture this browser can read.`, true); }
  }
  if (list.length) add(...list);
}
function addSlideOf(lay) { if (ed) closeText(); doc.slides.splice(cur + 1, 0, newSlide(lay)); cur++; sel = []; commit(); draw(); $("minis").children[cur].scrollIntoView({ block: "nearest" }); }
const fresh = items => { const ids = new Map(), at = i => { if (!ids.has(i)) ids.set(i, uid()); return ids.get(i); }; return structuredClone(items).map(it => ({ ...it, id: at(it.id), ...(it.g ? { g: at(it.g) } : {}) })); };
function copySlide(s) { return { ...structuredClone(s), id: uid(), items: fresh(s.items) }; }
function duplicateSlide() { doc.slides.splice(cur + 1, 0, copySlide(S())); goTo(cur + 1, true); commit(); }
function removeSlide() { if (doc.slides.length === 1) { doc.slides = [newSlide("title")]; } else doc.slides.splice(cur, 1); goTo(cur, true); commit(); }
function moveSlide(from, to) { if (to < 0 || to >= doc.slides.length || from === to) return; const [s] = doc.slides.splice(from, 1); doc.slides.splice(to, 0, s); goTo(to, true); commit(); }
function setLayout(lay) { // keeps the words already typed
  change(() => {
    const s = S(), next = LAYOUTS[lay][1](), scaleX = doc.w / 1280, scaleY = doc.h / 720;
    for (const it of next) { Object.assign(it, { x: it.x * scaleX, y: it.y * scaleY, w: it.w * scaleX, h: it.h * scaleY }); const old = s.items.find(x => x.ph === it.ph); if (old && hasText(old.text)) { it.text = old.text; it.id = old.id; if (old.anim) it.anim = old.anim; } }
    s.items = [...next, ...s.items.filter(it => !next.some(n => n.id === it.id) && !(it.ph && !hasText(it.text))).map(it => next.some(n => n.ph === it.ph) || !it.ph ? it : { ...it, ph: undefined })]; s.lay = lay; sel = [];
  });
}

/* ---------- Arranging ---------- */
function removePicked() { if (sel.length) change(() => { S().items = S().items.filter(it => !sel.includes(it.id)); sel = []; }); }
function duplicatePicked() { const list = fresh(picked()); list.forEach(it => { it.x += 20; it.y += 20; delete it.ph; }); if (list.length) add(...list); }
function order(how) {
  change(() => {
    const s = S(), mine = picked(), rest = s.items.filter(it => !mine.includes(it));
    if (how === "front") s.items = [...rest, ...mine]; else if (how === "back") s.items = [...mine, ...rest];
    else { const at = s.items.indexOf(how === "up" ? mine.at(-1) : mine[0]), k = clamp(rest.filter(it => s.items.indexOf(it) < at).length + (how === "up" ? 1 : -1), 0, rest.length); rest.splice(k, 0, ...mine); s.items = rest; }
  });
}
function align(how) {
  change(() => {
    const list = picked(), one = list.length === 1 || list.every(it => it.g && it.g === list[0].g), L = Math.min(...list.map(i => i.x)), T = Math.min(...list.map(i => i.y)), R = Math.max(...list.map(i => i.x + i.w)), B = Math.max(...list.map(i => i.y + i.h));
    const [x0, y0, x1, y1] = one ? [0, 0, doc.w, doc.h] : [L, T, R, B];
    for (const it of list) {
      const [l, t, r, b] = one ? [L, T, R, B] : [it.x, it.y, it.x + it.w, it.y + it.h];
      const d = { left: [x0 - l, 0], centre: [(x0 + x1 - l - r) / 2, 0], right: [x1 - r, 0], top: [0, y0 - t], middle: [0, (y0 + y1 - t - b) / 2], bottom: [0, y1 - b] }[how]; it.x += d[0]; it.y += d[1];
    }
  });
}
function spread(axis) { change(() => { const size = axis === "x" ? "w" : "h", list = picked().sort((a, b) => a[axis] - b[axis]), end = list.at(-1), room = end[axis] - list[0][axis] - list.slice(0, -1).reduce((n, i) => n + i[size], 0), gap = room / (list.length - 1); let at = list[0][axis]; for (const it of list) { it[axis] = at; at += it[size] + gap; } }); }
function group() { change(() => { const s = S(), mine = picked(), g = uid(), top = s.items.indexOf(mine.at(-1)); mine.forEach(it => { it.g = g; delete it.anim; }); const rest = s.items.filter(it => !mine.includes(it)); rest.splice(top - mine.length + 1, 0, ...mine); s.items = rest; }); }
const ungroup = () => change(() => picked().forEach(it => delete it.g));

/* ---------- Menus ---------- */
function openPop(anchor, node) {
  if (!$("pop").hidden && $("pop").owner === anchor) return closePop();
  const pop = $("pop"); pop.replaceChildren(node); pop.hidden = false; pop.owner = anchor;
  const a = anchor.getBoundingClientRect(), p = pop.getBoundingClientRect();
  pop.style.left = clamp(a.left, 8, Math.max(8, innerWidth - p.width - 8)) + "px"; pop.style.top = (a.bottom + 6 + p.height > innerHeight ? Math.max(8, a.top - p.height - 6) : a.bottom + 6) + "px";
}
function closePop() { $("pop").hidden = true; $("pop").owner = null; }
addEventListener("pointerdown", e => { if (!$("pop").hidden && !$("pop").contains(e.target) && !$("pop").owner?.contains(e.target)) closePop(); }, true);
// Buttons in the panel must not take the caret away from the text
for (const id of ["side", "pop", "bar"]) $(id).addEventListener("pointerdown", e => { if (ed && e.target.closest("button")) e.preventDefault(); });
for (const id of ["side", "pop"]) $(id).addEventListener("mousedown", e => { if (ed && e.target.closest("button")) e.preventDefault(); });
const button = (label, fn, more = {}) => { const b = el("button", more.cls || "", label); b.type = "button"; if (more.title) { b.title = more.title; b.setAttribute("aria-label", more.title); } if (more.on !== undefined) b.setAttribute("aria-pressed", String(!!more.on)); if (more.off) b.disabled = true; b.addEventListener("click", () => fn(b)); return b; };
function menu(items) { const m = el("div", "menu"); for (const [label, fn] of items) m.append(button(label, () => { closePop(); fn(); })); return m; }
function tiles(n, items) { const t = el("div", "tiles"); t.style.setProperty("--n", n); for (const [pic, label, fn] of items) { const b = button("", () => { closePop(); fn(); }, { title: label }); b.append(pic); if (n < 6) b.append(el("span", "", label)); t.append(b); } return t; }
function colours(pick, more = {}) {
  const box = el("div", "menu"), grid = el("div", "colours"), slots = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"], use = v => { closePop(); pick(v); };
  for (const m of ["", "/75", "/45", "/-25", "/-50"]) for (const s of slots) { const b = button("", () => use(s + m), { title: hexOf(s + m, doc.theme) }); b.style.background = hexOf(s + m, doc.theme); grid.append(b); }
  box.append(grid); if (more.none) box.append(button(more.none, () => use(null)));
  const own = el("input"); own.type = "color"; own.value = more.now ? hexOf(more.now, doc.theme) : "#1f7a8c"; own.addEventListener("change", () => use(own.value)); const l = el("label", "row", "Other colour "); l.append(own); box.append(l); return box;
}
const swatch = (now, pick, title, none) => { const flat = now?.g ? now.g[0] : now, b = button("", x => openPop(x, colours(pick, { now: flat, none })), { title, cls: "swatch" + (now ? "" : " none") }), i = el("i"); i.style.background = now ? cssFill(now, doc.theme) : ""; b.append(i); return b; };
const choose = (options, now, fn, title) => { const s = el("select"); s.setAttribute("aria-label", title); for (const [v, t] of options) { const o = el("option", "", t); o.value = v; s.append(o); } s.value = now; s.addEventListener("change", () => fn(s.value)); return s; };
const number = (now, fn, title, min, max, step = 1) => { const i = el("input"); i.type = "number"; Object.assign(i, { min, max, step }); i.value = Math.round(now * 10) / 10; i.setAttribute("aria-label", title); i.addEventListener("change", () => { const v = Number(i.value); if (i.value !== "" && Number.isFinite(v)) fn(clamp(v, min, max)); else i.value = now; }); return i; };
const words = (now, fn, title, type = "text", hint = "") => { const i = el("input"); i.type = type; i.value = now || ""; i.placeholder = hint; i.setAttribute("aria-label", title); i.addEventListener("change", () => fn(i.value.trim())); return i; };
const row = (name, ...parts) => { const r = el("div", "row"); if (name) r.append(el("span", "name", name)); r.append(...parts.filter(Boolean)); return r; };

/* ---------- The settings panel ---------- */
function drawSide() {
  const side = $("side"), out = [], group2 = (title, ...rows) => { const s = el("section"); s.append(el("h2", "", title), ...rows.filter(Boolean)); out.push(s); };
  const top = side.scrollTop, list = picked(), it = list[0], one = list.length === 1, all = (key, v) => change(() => list.forEach(x => { if (v === undefined) delete x[key]; else x[key] = v; }));
  if (!list.length) {
    const s = S();
    group2("Slide", row("Layout", choose(Object.entries(LAYOUTS).map(([k, v]) => [k, v[0]]), s.lay, setLayout, "Layout")),
      row("Background", swatch(backOf(s, doc.theme), v => change(() => { s.back = v; delete s.backPic; }), "Background colour"), button("Picture", () => pickPicture(async f => { try { const id = uid(); media.set(id, await toMedia(f)); change(() => s.backPic = id); } catch (e) { say(e.message, true); } })), (s.back || s.backPic) && button("Reset", () => change(() => { delete s.back; delete s.backPic; }))),
      row("Theme art", button(s.plain ? "Hidden" : "Shown", () => change(() => s.plain = !s.plain), { on: !s.plain })),
      row("Transition", choose([["", "None"], ["fade", "Fade"], ["push", "Push"], ["wipe", "Wipe"]], s.trans, v => change(() => s.trans = v), "Transition")),
      row("", button("Use transition on every slide", () => { change(() => doc.slides.forEach(x => x.trans = s.trans)); say("All slides use this transition."); })),
      row("In slideshow", button(s.hidden ? "Skipped" : "Shown", () => change(() => s.hidden = !s.hidden), { on: !s.hidden })),
      row("", button("Duplicate slide", duplicateSlide), button("Delete slide", removeSlide)));
    group2("Tips", el("p", "tip", "Click a text box to type. Drag to move, and drag a square to resize."), el("p", "tip", `${KEY}+Z undoes. Hold Shift to select several things.`));
  } else {
    const look = nowLook();
    if (look) {
      const p = look.para, faces = [["+mj", `${doc.theme.major} (titles)`], ["+mn", `${doc.theme.minor} (text)`], ...[...new Set([...FONTS, ...(look.f[0] === "+" ? [] : [look.f])])].sort().map(f => [f, f])];
      const flip = (k, l, t) => { const b = button(l, () => setLook({ [k]: !look[k] }), { on: look[k], title: t }); Object.assign(b.style, { b: { fontWeight: 700 }, i: { fontStyle: "italic" }, u: { textDecoration: "underline" }, k: { textDecoration: "line-through" } }[k]); return b; };
      const al = (k, l) => button(l, () => setPara({ al: k }), { on: p.al === k });
      group2("Text", row("Font", choose(faces, look.f, f => setLook({ f }), "Font")),
        row("Size", number(look.s, s => setLook({ s }), "Text size", 1, 400), button("A-", () => setLook({ s: Math.max(6, look.s - 2) }), { title: "Smaller" }), button("A+", () => setLook({ s: Math.min(400, look.s + 2) }), { title: "Larger" })),
        row("Style", flip("b", "B", "Bold"), flip("i", "I", "Italic"), flip("u", "U", "Underline"), flip("k", "S", "Strike through")),
        row("Colour", swatch(look.c, c => setLook({ c }), "Text colour")),
        row("Align", al("l", "Left"), al("c", "Centre"), al("r", "Right")),
        row("List", button("Dots", () => setPara({ bu: p.bu && p.bu !== "1" ? undefined : "•", lv: p.lv || 0 }), { on: p.bu && p.bu !== "1" }), button("Numbers", () => setPara({ bu: p.bu === "1" ? undefined : "1", lv: p.lv || 0 }), { on: p.bu === "1" })),
        p.bu && row("Level", button("Less", () => levelBy(-1), { off: !p.lv }), button("More", () => levelBy(1), { off: p.lv >= 4 })),
        row("Lines", choose([["0.9", "Tight"], ["1", "Normal"], ["1.15", "1.15"], ["1.5", "1.5"], ["2", "Double"], ...([0.9, 1, 1.15, 1.5, 2].includes(p.sp || 1) ? [] : [[String(p.sp), String(p.sp)]])], String(p.sp || 1), v => setPara({ sp: v === "1" ? undefined : Number(v) }), "Line spacing")),
        list.every(x => x.type === "shape") && row("Position", ...[["t", "Top"], ["m", "Middle"], ["b", "Bottom"]].map(([k, l]) => button(l, () => all("anchor", k), { on: it.anchor === k }))),
        row("Link", words(look.h, h => { if (h && !/^[a-z]+:/i.test(h)) h = (h.includes("@") ? "mailto:" : "https://") + h; if (h && !okLink(h)) return say("Links must start with https:// or be an email address.", true); setLook({ h: h || undefined }); }, "Link", "text", "https://")));
    }
    if (it.type === "table" && one) {
      const at = ed?.cell || [it.rows.length - 1, it.cols.length - 1], blank = () => ({ text: [para()] }), leave = fn => { if (ed) closeText(); change(() => { split(it); fn(); }); };
      const here = it.rows[at[0]].cells[at[1]], join = (dy, dx) => () => { if (ed) closeText(); change(() => { const cs = here.cs || 1, rs = here.rs || 1, next = it.rows[at[0] + (dy ? rs : 0)].cells[at[1] + (dx ? cs : 0)]; if (hasText(next.text)) here.text = hasText(here.text) ? [...here.text, ...next.text] : next.text; if (dx) here.cs = cs + 1; else here.rs = rs + 1; for (let y = 0; y < (here.rs || 1); y++) for (let x = 0; x < (here.cs || 1); x++) if (x || y) { const c = it.rows[at[0] + y].cells[at[1] + x]; c.gone = (x ? "h" : "") + (y ? "v" : ""); c.text = [para()]; delete c.cs; delete c.rs; } }); };
      group2("Table", row("Colour", swatch(it.tone, v => all("tone", v), "Table colour"), ed?.cell && button("This cell", b => openPop(b, colours(v => change(() => it.rows[at[0]].cells[at[1]].fill = v), { none: "No fill" })))),
        row("Show", button("Header", () => all("head", !it.head), { on: it.head }), button("Stripes", () => all("band", !it.band), { on: it.band })),
        row("Rows", button("Add", () => leave(() => { it.rows.splice(at[0] + 1, 0, { h: 44, cells: it.cols.map(blank) }); })), button("Remove", () => leave(() => { it.rows.splice(at[0], 1); }), { off: it.rows.length < 2 })),
        row("Columns", button("Add", () => leave(() => { it.cols.splice(at[1] + 1, 0, it.cols.reduce((a, b) => a + b, 0) / it.cols.length); it.rows.forEach(r => r.cells.splice(at[1] + 1, 0, blank())); })), button("Remove", () => leave(() => { it.cols.splice(at[1], 1); it.rows.forEach(r => r.cells.splice(at[1], 1)); }), { off: it.cols.length < 2 })),
        ed?.cell && row("Merge", button("With right", join(0, 1), { off: at[1] + (here.cs || 1) >= it.cols.length }), button("With below", join(1, 0), { off: at[0] + (here.rs || 1) >= it.rows.length }), (here.cs || here.rs) && button("Split all", () => leave(() => {}))),
        row("This column", button("Narrower", () => change(() => it.cols[at[1]] *= 0.85)), button("Wider", () => change(() => it.cols[at[1]] *= 1.18))));
    }
    if (it.type === "chart" && one) group2("Chart", row("", button("Edit numbers", () => chartData(it), { cls: "strong" })),
      row("Type", choose(Object.entries(CHARTS), it.kind, v => all("kind", v), "Chart type")), row("Title", words(it.title, v => all("title", v), "Chart title")), row("Text size", number(it.ts, v => all("ts", v), "Chart text size", 6, 48)),
      row("Show", button("Legend", () => all("legend", !it.legend), { on: it.legend }), button("Values", () => all("labels", !it.labels), { on: it.labels }), !/pie|dough/.test(it.kind) && button("Stacked", () => all("stack", !it.stack), { on: it.stack })),
      !/pie|dough/.test(it.kind) && row("Colours", ...it.series.map((s, i) => swatch(s.c || `accent${i % 6 + 1}`, c => change(() => s.c = c), s.name))));
    const shapes = list.filter(x => x.type === "shape"), lined = list.filter(x => /shape|line|image/.test(x.type));
    if (lined.length) {
      const f = shapes[0]?.fill, l = lined[0].line, line = v => change(() => lined.forEach(x => { x.line = v && { c: "dk1", w: 1.5, ...x.line, ...v }; if (!v) delete x.line; }));
      group2(it.type === "line" ? "Line" : "Look",
        shapes.length && row("Fill", swatch(f, v => change(() => shapes.forEach(x => x.fill = v && x.fill?.g ? { ...x.fill, g: [v, x.fill.g[1]] } : v)), "Fill colour", "No fill"), f && button("Gradient", () => change(() => shapes.forEach(x => x.fill = x.fill?.g ? x.fill.g[0] : { g: [x.fill || "accent1", "accent2"], a: 90 })), { on: !!f.g })),
        f?.g && row("Second", swatch(f.g.at(-1), v => v && change(() => shapes.forEach(x => { if (x.fill?.g) x.fill = { ...x.fill, g: [x.fill.g[0], v] }; })), "Second colour"), number(f.a, a => change(() => shapes.forEach(x => { if (x.fill?.g) x.fill.a = a; })), "Gradient angle", 0, 360, 15)),
        row(it.type === "line" ? "Colour" : "Outline", swatch(l?.c, c => line(c && { c }), "Line colour", it.type === "line" ? null : "No outline"), l && number(l.w, w => line({ w }), "Line thickness", 0.25, 60, 0.5)),
        l && row("Dashes", choose([["", "Solid"], ["dash", "Dashes"], ["sysDot", "Dots"]], DASH[l.dash] ? l.dash : "", dash => line({ dash: dash || undefined }), "Dashes")),
        it.type === "line" && row("Arrows", button("Start", () => all("tail", !it.tail), { on: it.tail }), button("End", () => all("head", !it.head), { on: it.head })),
        it.type !== "line" && row("Shadow", button(it.shadow ? "On" : "Off", () => all("shadow", !it.shadow || undefined), { on: it.shadow })),
        (() => { const r = el("input"); r.type = "range"; r.min = 0; r.max = 90; r.value = Math.round((1 - (it.op ?? 1)) * 100); r.setAttribute("aria-label", "See-through"); r.addEventListener("change", () => change(() => lined.forEach(x => { x.op = 1 - r.value / 100; if (x.op === 1) delete x.op; }))); return row("See-through", r); })());
    }
    if (it.type === "image" && one) {
      const crop = i => number((it.crop?.[i] || 0) * 100, v => change(() => { const c = [...(it.crop || [0, 0, 0, 0])], old = [...c]; c[i] = Math.min(v / 100, 0.9 - c[(i + 2) % 4]); const wide = it.w / (1 - old[0] - old[2]), tall = it.h / (1 - old[1] - old[3]); it.x += (c[0] - old[0]) * wide; it.y += (c[1] - old[1]) * tall; it.w = wide * (1 - c[0] - c[2]); it.h = tall * (1 - c[1] - c[3]); it.crop = c.some(Boolean) ? c : undefined; }), ["Left", "Top", "Right", "Bottom"][i] + " crop percent", 0, 89);
      group2("Picture", row("Crop %", el("span", "", "Left"), crop(0), el("span", "", "Right"), crop(2)), row("", el("span", "", "Top"), crop(1), el("span", "", "Bottom"), crop(3)), row("Shape", choose([["rect", "Rectangle"], ["roundRect", "Rounded"], ["ellipse", "Ellipse"]], it.geom || "rect", v => all("geom", v === "rect" ? undefined : v), "Picture shape")), row("Describe", words(it.alt, v => all("alt", v || undefined), "Picture description", "text", "For screen readers")));
    }
    const kinds = [["", "None"], ["appear", "Appear"], ["fade", "Fade in"], ["fly", "Fly in"]], most = Math.max(0, ...S().items.map(x => x.anim?.n || 0));
    group2("Animation", row("On click", choose(kinds, it.anim?.k || "", k => change(() => list.forEach((x, i) => { if (k) x.anim = { k, n: x.anim?.n || most + 1 + (it.g ? 0 : i) }; else delete x.anim; })), "Animation")), it.anim && row("Order", number(stepsOf(S()).findIndex(s => s.ids.includes(it.id)) + 1, v => change(() => { const st = stepsOf(S()), i = st.findIndex(s => s.ids.includes(it.id)), [me] = st.splice(i, 1); st.splice(v - 1, 0, me); st.forEach((s, k) => s.ids.forEach(id => { const x = byId(id); if (x.anim) x.anim.n = k + 1; })); }), "Order", 1, stepsOf(S()).length)));
    group2("Arrange", row("Align", ...["left", "centre", "right"].map(k => button(k[0].toUpperCase() + k.slice(1), () => align(k)))), row("", ...["top", "middle", "bottom"].map(k => button(k[0].toUpperCase() + k.slice(1), () => align(k)))),
      list.length > 2 && row("Space out", button("Across", () => spread("x")), button("Down", () => spread("y"))),
      row("Order", button("Front", () => order("front")), button("Back", () => order("back")), button("Up", () => order("up")), button("Down", () => order("down"))),
      one && it.type !== "line" && row("Size", number(it.w, v => change(() => it.w = v), "Width", 1, 5000), "×", number(it.h, v => change(() => { if (it.type === "table") it.rows.forEach(r => r.h *= v / it.h); it.h = v; }), "Height", 1, 5000)),
      one && /shape|image/.test(it.type) && row("Turn", number(it.rot || 0, v => all("rot", v % 360 || undefined), "Angle", -360, 360, 15), button("Flip across", () => all("flipH", !it.flipH)), button("Flip down", () => all("flipV", !it.flipV))),
      row("", list.length > 1 && !(it.g && list.every(x => x.g === it.g)) && button("Group", group), list.some(x => x.g) && button("Ungroup", ungroup), button("Duplicate", duplicatePicked), button("Delete", () => { ed = null; removePicked(); })));
  }
  side.replaceChildren(...out); side.scrollTop = top;
}

const split = it => it.rows.forEach(r => r.cells.forEach(c => { delete c.gone; delete c.cs; delete c.rs; }));

/* ---------- Chart numbers ---------- */
function chartData(it) {
  const read = () => [...$("sheet").querySelectorAll("tr")].map(tr => [...tr.querySelectorAll("input")].map(i => i.value.trim())).filter(r => r.length);
  const value = v => { if (v === "") return null; const n = Number(v.replace(/[\s,%$€£₹]/g, "")); return Number.isFinite(n) ? n : null; };
  const show = rows => {
    const t = el("table"); rows.forEach((r, y) => { const tr = el("tr"); r.forEach((v, x) => { const td = el("td"), i = el("input"); i.value = v ?? ""; i.setAttribute("aria-label", !y && !x ? "Corner" : !y ? `Series ${x} name` : !x ? `Row ${y} name` : `Row ${y}, series ${x}`); if (!x && !y) i.disabled = true; i.dataset.at = y + "," + x; td.append(i); tr.append(td); });
      const td = el("td"); if (y && rows.length > 2) td.append(button("×", () => { const a = read(); a.splice(y, 1); show(a); }, { title: `Remove row ${y}` })); tr.append(td); t.append(tr); });
    if (rows[0].length > 2) { const tr = el("tr"); rows[0].forEach((_, x) => { const td = el("td"); if (x) td.append(button("×", () => { const a = read(); a.forEach(r => r.splice(x, 1)); show(a); }, { title: `Remove series ${x}` })); tr.append(td); }); t.append(tr); }
    $("sheet").replaceChildren(t);
  };
  show([["", ...it.series.map(s => s.name)], ...it.cats.map((c, i) => [c, ...it.series.map(s => s.vals[i])])]);
  $("sheet").onpaste = e => {
    const text = e.clipboardData.getData("text/plain"), from = e.target.dataset?.at?.split(",").map(Number); if (!from || !/[\t\n]/.test(text.trim())) return; e.preventDefault();
    const add = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map(l => l.split("\t")).slice(0, 500), rows = read(), wide = Math.min(40, Math.max(rows[0].length, ...add.map(r => r.length + from[1])));
    while (rows.length < add.length + from[0]) rows.push([]); add.forEach((r, y) => r.forEach((v, x) => { if (x + from[1] < wide) rows[y + from[0]][x + from[1]] = v.trim(); }));
    show(rows.map(r => Array.from({ length: wide }, (_, i) => r[i] ?? "")));
  };
  $("dataRow").onclick = () => { const a = read(); a.push(a[0].map((_, i) => i ? "" : `Item ${a.length}`)); show(a); };
  $("dataCol").onclick = () => { const a = read(); a.forEach((r, i) => r.push(i ? "" : `Series ${r.length}`)); show(a); };
  let done = false;
  const finish = () => { const a = read(), now = byId(it.id); if (done || !now) return; done = true; change(() => { now.cats = a.slice(1).map(r => r[0]); now.series = a[0].slice(1).map((name, i) => ({ ...(now.series[i]?.c ? { c: now.series[i].c } : {}), name: name || `Series ${i + 1}`, vals: a.slice(1).map(r => value(r[i + 1])) })); }); };
  $("dataDone").onclick = () => { finish(); $("data").close(); }; $("data").onclose = finish;
  $("data").showModal();
}

/* ---------- Files ---------- */
const fileName = () => ($("title").value.trim() || "My presentation").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim() || "My presentation";
const host = typeof window.claude?.use === "function";
let saver = null; if (host) window.claude.use("downloads").then(d => saver = d).catch(() => {});
let saving = false;
async function saveFile(again) {
  if (saving) return; if (ed) closeText(); saving = true;
  try {
    const at = last;
    if (host) { if (!saver) throw new Error("This page is not allowed to save files here."); await saver.save({ filename: fileName() + ".pptx", data: await writeDeck(doc, media, fileName()) }); }
    else if (window.showSaveFilePicker) {
      if (!handle || again) handle = await showSaveFilePicker({ suggestedName: fileName() + ".pptx", types: [{ description: "PowerPoint file", accept: { "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"] } }] });
      say("Saving…"); const blob = await writeDeck(doc, media, fileName()), out = await handle.createWritable(); await out.write(blob); await out.close();
    } else {
      const a = el("a"), url = URL.createObjectURL(await writeDeck(doc, media, fileName())); a.href = url; a.download = fileName() + ".pptx"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    if (at === last) unsaved = false; say(`Saved ${handle?.name || fileName() + ".pptx"}`);
  } catch (e) { if (e.name !== "AbortError" && e.code !== "declined") { console.error(e); handle = null; say("It could not be saved. " + (e.message || ""), true); } }
  saving = false;
}
async function openFile(file) {
  if (!file) return; if (ed) closeText();
  if (unsaved && !await ask("Your current presentation is not saved to a file. Open another one anyway?", "Open")) return;
  say("Opening…");
  try {
    const r = await importDeck(await file.arrayBuffer()); load(r.doc, r.media, file.name.replace(/\.[^.]+$/, ""));
    if (r.lost.length) say(`Opened. Left out: ${r.lost.join(", ")}. Your original file is not changed.`, true); else say("Opened " + file.name);
  } catch (e) { console.error(e); say(e.message || "This file could not be opened.", true); }
}
function load(next, pictures, name) {
  for (const m of media.values()) if (![...pictures.values()].includes(m)) URL.revokeObjectURL(m.url);
  doc = next; media = pictures; cur = 0; sel = []; ed = null; past = []; future = []; last = JSON.stringify(doc); handle = null; unsaved = false; $("title").value = name; draw(); buttons(); showState(); keepDraft();
}
async function startNew(theme) {
  if (unsaved && !await ask("Your current presentation is not saved to a file. Start a new one anyway?", "Start new")) return;
  load(newDoc(theme), new Map(), "My presentation");
}
let pickedFor = null; function pickPicture(fn) { pickedFor = fn; $("filePicture").click(); }
$("filePicture").addEventListener("change", e => { const files = [...e.target.files]; e.target.value = ""; const fn = pickedFor; pickedFor = null; if (files.length) fn ? fn(files[0]) : addPictures(files); });
$("fileDeck").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; openFile(f); });
function printDeck() {
  const page = el("style", "", `@page { size: ${doc.w}px ${doc.h}px; margin: 0; }`); $("print").replaceChildren(page, ...doc.slides.filter(s => !s.hidden).map(s => drawSlide(s, doc, media)));
  Promise.all([...$("print").querySelectorAll("img")].map(i => i.decode().catch(() => {}))).then(() => print());
}
addEventListener("afterprint", () => $("print").replaceChildren());

// A copy is kept in this browser, so closing the tab by mistake loses nothing
const store = new Promise(done => { try { const r = indexedDB.open("regex-ppt", 1); r.onupgradeneeded = () => r.result.createObjectStore("draft"); r.onsuccess = () => done(r.result); r.onerror = () => done(null); } catch { done(null); } });
let draftTimer; function keepDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(writeDraft, 700); }
async function writeDraft() {
  const db = await store; if (!db) return; const text = JSON.stringify(doc), used = [...media].filter(([id]) => text.includes(id)).map(([id, m]) => [id, m.blob, m.w, m.h]);
  try { db.transaction("draft", "readwrite").objectStore("draft").put({ json: text, title: $("title").value, cur, unsaved, used }, "now"); } catch (e) { console.warn("The draft was not kept", e); }
}
async function readDraft() {
  const db = await store; if (!db) return false;
  const d = await new Promise(done => { const r = db.transaction("draft").objectStore("draft").get("now"); r.onsuccess = () => done(r.result); r.onerror = () => done(null); }); if (!d) return false;
  const pictures = new Map(d.used.map(([id, blob, w, h]) => [id, { blob, w, h, url: URL.createObjectURL(blob) }])); load(JSON.parse(d.json), pictures, d.title); cur = clamp(d.cur, 0, doc.slides.length - 1); unsaved = d.unsaved; draw(); showState(); return true;
}
addEventListener("beforeunload", () => { if (draftTimer) writeDraft(); });

/* ---------- Slideshow ---------- */
let at = 0, step = 0, steps = [];
const beside = (from, d) => { for (let i = from + d; doc.slides[i]; i += d) if (!doc.slides[i].hidden) return i; return -1; };
function showSlide(i, done, way) {
  at = i; const s = doc.slides[i], page = drawSlide(s, doc, media), sheet = el("div", "sheet2"), k = Math.min(innerWidth / doc.w, innerHeight / doc.h); steps = stepsOf(s); step = done ? steps.length : 0;
  Object.assign(page.style, { transform: `scale(${k})`, left: (innerWidth - doc.w * k) / 2 + "px", top: (innerHeight - doc.h * k) / 2 + "px" });
  if (!done) for (const x of steps) for (const id of x.ids) page.querySelector(`[data-id="${id}"]`)?.classList.add("wait");
  sheet.append(page); if (way && s.trans) sheet.classList.add("t-" + s.trans);
  const stage = $("stage"), old = stage.lastElementChild; [...stage.children].forEach(n => n !== old && n.remove()); stage.append(sheet); if (way && s.trans) sheet.addEventListener("animationend", e => { if (e.target === sheet) old?.remove(); }); else old?.remove();
  $("count").textContent = `${i + 1} / ${doc.slides.length}`;
}
function forward() {
  if (step < steps.length) { const s = steps[step++]; for (const id of s.ids) { const n = $("stage").lastElementChild.querySelector(`[data-id="${id}"]`); n?.classList.remove("wait"); n?.classList.add("a-" + s.kind); } return; }
  const n = beside(at, 1); n < 0 ? stopShow() : showSlide(n, false, true);
}
function backward() { if (step > 0) { showSlide(at, false); return; } const n = beside(at, -1); if (n >= 0) showSlide(n, true); }
function startShow(i) { if (ed) closeText(); closePop(); $("stage").replaceChildren(); $("show").showModal(); $("show").requestFullscreen?.().catch(() => {}); showSlide(i, false); $("stage").focus?.(); }
function stopShow() { if (!$("show").open) return; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $("show").close(); goTo(at); }
let awake; $("show").addEventListener("pointermove", () => { $("show").classList.add("awake"); clearTimeout(awake); awake = setTimeout(() => $("show").classList.remove("awake"), 1800); });
$("stage").addEventListener("click", e => { const h = e.target.dataset?.r && JSON.parse(e.target.dataset.r).h; if (okLink(h)) return window.open(h, "_blank", "noopener"); forward(); });
$("next").addEventListener("click", forward); $("prev").addEventListener("click", backward); $("stop").addEventListener("click", stopShow);
$("show").addEventListener("cancel", e => { e.preventDefault(); stopShow(); });
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) stopShow(); });
$("show").addEventListener("keydown", e => {
  e.stopPropagation();
  if (e.target.closest(".controls") && /^( |Enter)$/.test(e.key)) return;
  if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); forward(); } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); backward(); }
  else if (e.key === "Home") showSlide(Math.max(0, beside(-1, 1))); else if (e.key === "End") showSlide(Math.max(0, beside(doc.slides.length, -1)));
});

/* ---------- Keyboard and clipboard ---------- */
document.addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]")) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), field = !ed && e.target.closest?.("input, textarea, select"), stop = fn => { e.preventDefault(); fn(); };
  if (mod && k === "s") return stop(() => saveFile(e.shiftKey)); if (mod && k === "o") return stop(() => $("fileDeck").click()); if (mod && k === "p" && !host) return stop(printDeck);
  if (e.key === "F5") return stop(() => startShow(e.shiftKey ? cur : Math.max(0, beside(-1, 1))));
  if (e.key === "Escape") { if (!$("pop").hidden) return closePop(); if (ed) return stop(closeText); if (field) return e.target.blur(); if (sel.length) { sel = []; drawOver(); drawSide(); } return; }
  if (field) return;
  if (mod && k === "z") return stop(e.shiftKey ? redo : undo); if (mod && k === "y") return stop(redo);
  if (mod && "biu".includes(k) && (ed || textual().length)) return stop(() => setLook({ [k]: !nowLook()[k] }));
  if (ed) {
    if (e.key === "Tab") return stop(() => { const it = byId(ed.id); if (!ed.cell) return levelBy(e.shiftKey ? -1 : 1); const n = it.cols.length, d = e.shiftKey ? -1 : 1; let i = ed.cell[0] * n + ed.cell[1] + d; while (it.rows[Math.floor(i / n)]?.cells[i % n]?.gone) i += d; if (i >= 0 && i < n * it.rows.length) startText(it, [Math.floor(i / n), i % n], true); });
    return;
  }
  const inList = e.target.closest?.("#minis");
  if (inList) {
    if (mod && /Arrow(Up|Down)/.test(e.key)) return stop(() => moveSlide(cur, cur + (e.key === "ArrowUp" ? -1 : 1)));
    if (/Arrow(Up|Left)/.test(e.key)) return stop(() => goTo(cur - 1, true)); if (/Arrow(Down|Right)/.test(e.key)) return stop(() => goTo(cur + 1, true));
    if (/Delete|Backspace/.test(e.key)) return stop(removeSlide); if (mod && k === "d") return stop(duplicateSlide); return;
  }
  if (e.target.closest?.("button") && /^( |Enter|Tab)$/.test(e.key)) return;
  if (mod && k === "a") return stop(() => { sel = S().items.map(i => i.id); drawOver(); drawSide(); });
  if (mod && k === "d") return stop(duplicatePicked); if (mod && k === "g") return stop(() => e.shiftKey ? ungroup() : sel.length > 1 && group());
  if (/Delete|Backspace/.test(e.key) && sel.length) return stop(removePicked);
  const step2 = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step2 && sel.length) return stop(() => change(() => picked().forEach(it => { const n = e.shiftKey ? 1 : 8; it.x += step2[0] * n; it.y += step2[1] * n; }), "nudge"));
  if (/PageDown|PageUp/.test(e.key) || (step2 && !mod)) return stop(() => goTo(cur + (/PageDown|Down|Right/.test(e.key) ? 1 : -1)));
  const it = picked()[0]; // typing on a selected shape replaces its text
  if (picked().length === 1 && (it.text || it.type === "table") && !mod && !e.altKey) { if (e.key === "Enter" || e.key === "F2") return stop(() => startText(it, it.type === "table" ? [0, 0] : null)); if (e.key.length === 1) startText(it, it.type === "table" ? [0, 0] : null, true); }
});
const inField = e => !ed && e.target.closest?.("input, textarea, select, dialog");
function copy(e, cut) {
  if (inField(e) || document.querySelector("dialog[open]")) return;
  if (ed) { const [a, b] = ed.sel; if (collapsed()) return; e.preventDefault(); const p = structuredClone(nowText()), out = p.slice(a.p, b.p + 1).map((x, i) => part(x, i ? 0 : a.o, a.p + i === b.p ? b.o : Infinity).map(r => r.t).join("").replaceAll("\v", "\n")).join("\n"); e.clipboardData.setData("text/plain", out); clip = null; if (cut) change(() => typeOver("")); return; }
  const slides = document.activeElement?.closest?.("#minis"); if (!slides && !sel.length) return; e.preventDefault();
  const text = (slides ? S().items : picked()).map(it => it.type === "table" ? it.rows.map(r => r.cells.map(c => plain(c.text)).join("\t")).join("\n") : it.text ? plain(it.text) : "").filter(Boolean).join("\n") || " ";
  clip = { text, slide: slides ? structuredClone(S()) : null, items: slides ? null : structuredClone(picked()), n: 0 }; e.clipboardData.setData("text/plain", text); if (cut) slides ? removeSlide() : removePicked();
}
document.addEventListener("copy", e => copy(e)); document.addEventListener("cut", e => copy(e, true));
document.addEventListener("paste", e => {
  if (inField(e) || document.querySelector("dialog[open]")) return; e.preventDefault();
  const text = e.clipboardData.getData("text/plain").replace(/\r\n/g, "\n"), files = [...e.clipboardData.files].filter(f => f.type.startsWith("image/"));
  if (ed) { ed.sel = caretOf(rootOf()) || ed.sel; if (text) change(() => typeOver(text)); return; }
  if (clip && text === clip.text) { if (clip.slide) { doc.slides.splice(cur + 1, 0, copySlide(clip.slide)); goTo(cur + 1, true); commit(); } else { clip.n++; const list = fresh(clip.items); list.forEach(it => { it.x += 20 * clip.n; it.y += 20 * clip.n; delete it.ph; }); add(...list); } }
  else if (files.length) addPictures(files); else if (text.trim()) addText(text.trimEnd());
});
addEventListener("dragover", e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
addEventListener("drop", e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); const files = [...e.dataTransfer.files], d = files.find(f => /\.(pptx|pptm|ppsx|potx|ppt)$/i.test(f.name)); d ? openFile(d) : addPictures(files); });

/* ---------- Slide list ---------- */
$("minis").addEventListener("click", e => { const li = e.target.closest("li"); if (li) goTo([...$("minis").children].indexOf(li), true); });
let dragged = -1; const clearMarks = () => { for (const li of $("minis").children) li.classList.remove("before", "after"); };
$("minis").addEventListener("dragstart", e => { dragged = [...$("minis").children].indexOf(e.target.closest("li")); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); });
$("minis").addEventListener("dragover", e => { const li = e.target.closest("li"); if (dragged < 0 || !li) return; e.preventDefault(); clearMarks(); const r = li.getBoundingClientRect(); li.classList.add(e.clientY > r.top + r.height / 2 ? "after" : "before"); });
$("minis").addEventListener("drop", e => { const li = e.target.closest("li"); if (dragged < 0 || !li) return; e.preventDefault(); let to = [...$("minis").children].indexOf(li) + (li.classList.contains("after") ? 1 : 0); if (to > dragged) to--; clearMarks(); if (ed) closeText(); moveSlide(dragged, to); dragged = -1; });
$("minis").addEventListener("dragend", () => { dragged = -1; clearMarks(); });

/* ---------- Top bar ---------- */
const themePick = fn => tiles(4, THEMES.map(t => [miniature({ lay: "title", items: [{ ...holder("title", 80, 190, 760, 190, 90, ""), text: [para("Aa")], anchor: "b" }] }, { w: 1280, h: 720, theme: t }, media, 128), t.name, () => fn(structuredClone(t))]));
const small = it => { const d = { ...doc, w: 60, h: 60 }, n = drawItem(it, { lay: "blank" }, d, media), b = el("div"); b.style.cssText = "position:relative;width:34px;height:34px"; n.style.left = "2px"; n.style.top = "2px"; b.append(n); return b; };
const on2 = (id, fn) => $(id).addEventListener("click", e => { if (ed && /^(add|theme|new|open)/.test(id)) closeText(); fn(e.currentTarget); });
on2("undo", undo); on2("redo", redo); on2("save", () => saveFile()); on2("play", () => startShow(S().hidden ? Math.max(0, beside(-1, 1)) : cur)); on2("open", () => $("fileDeck").click());
on2("new", b => openPop(b, themePick(startNew))); on2("theme", b => openPop(b, themePick(t => change(() => doc.theme = t))));
on2("more", b => openPop(b, menu([["Save a copy", () => saveFile(true)], ...(host ? [] : [["Print or save as PDF", printDeck]]), ["Play from the start", () => startShow(Math.max(0, beside(-1, 1)))], ["Look inside a PPT file", () => { location.href = "inspect.html"; }]])));
on2("addText", () => addText()); on2("addPicture", () => pickPicture(null));
on2("addShape", b => openPop(b, tiles(7, SHAPES.map((g, i) => [small({ id: "", type: "shape", geom: g, x: 0, y: 0, w: 30, h: /rect|Rect|Left|leftR|parallel|trapez|homeP/.test(g) ? 22 : 30, fill: "accent1" }), SHAPE_NAMES[i], () => addShape(g)]))));
on2("addLine", b => openPop(b, menu([["Line", {}], ["Arrow", { head: true }], ["Two-way arrow", { head: true, tail: true }]].map(([n, m]) => [n, () => add({ id: uid(), type: "line", ...centre(320, 0), line: { c: "dk1", w: 2.5 }, ...m })]))));
on2("addTable", b => { const box = el("div", "menu"), label = el("span", "", "Choose a size"), g = el("div", "squares"); for (let y = 1; y <= 8; y++) for (let x = 1; x <= 8; x++) { const q = button("", () => { closePop(); addTable(x, y); }, { title: `${x} columns, ${y} rows` }); const mark = () => { label.textContent = `${x} columns, ${y} rows`; [...g.children].forEach((n, i) => n.classList.toggle("on", i % 8 < x && Math.floor(i / 8) < y)); }; q.addEventListener("pointerenter", mark); q.addEventListener("focus", mark); g.append(q); } box.append(label, g); openPop(b, box); });
on2("addChart", b => openPop(b, menu(Object.entries(CHARTS).map(([k, n]) => [n, () => addChart(k)]))));
on2("addSlide", b => openPop(b, tiles(2, Object.entries(LAYOUTS).map(([k, [n, make]]) => { const s = { lay: k, items: make().map(it => ({ ...it, text: [{ ...it.text[0], runs: [run(it.ph === "title" ? "Title" : "Text")] }] })) }; return [miniature(s, { ...doc, w: 1280, h: 720 }, media, 120), n, () => addSlideOf(k)]; }))));
$("notes").addEventListener("input", () => { S().notes = $("notes").value; commit("notes" + cur); });
$("title").addEventListener("change", () => { handle = null; keepDraft(); });
new ResizeObserver(() => { if ($("canvas").firstChild) { drawStage(); drawOver(); } }).observe($("desk"));

draw(); buttons();
readDraft().catch(e => console.warn("No draft", e));
