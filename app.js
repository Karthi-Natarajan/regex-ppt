"use strict";
// The "look inside a file" page.
/* ---------- Compare ---------- */
const titleOf = s => s.shapes.find(x => x.title && x.text.length)?.text.join(" ") || "No title";
function describe(d) {
  return d.slides.map((s, i) => {
    const lines = s.shapes.flatMap(x => x.text), notes = s.notes ? s.notes.split("\n") : [];
    const pics = s.shapes.filter(x => x.image && !x.image.external).map(x => d.zip.entries.get(x.image.target.toLowerCase())?.crc).sort().join();
    return { n: i + 1, title: titleOf(s), lines, notes, pics, hidden: s.hidden, words: lines.join(" ").toLowerCase().split(/\s+/).filter(Boolean),
      key: JSON.stringify([lines, notes, pics, s.hidden]) };
  });
}
// 0 to 1: how many words two slides share
function similarity(a, b) {
  const total = a.words.length + b.words.length;
  if (!total) return a.pics && a.pics === b.pics ? 1 : 0;
  const count = new Map(); let same = 0;
  for (const w of a.words) count.set(w, (count.get(w) || 0) + 1);
  for (const w of b.words) if (count.get(w)) { same++; count.set(w, count.get(w) - 1); }
  return Math.max(2 * same / total, a.title === b.title && a.title !== "No title" ? 0.6 : 0);
}
const minus = (a, b) => { const rest = [...b]; return a.filter(x => { const i = rest.indexOf(x); if (i < 0) return true; rest.splice(i, 1); return false; }); };
function compareDecks(one, two) {
  const A = describe(one), B = describe(two), pairs = [];
  const freeA = new Set(A), freeB = new Set(B);
  const pair = (a, b) => { pairs.push({ a, b }); freeA.delete(a); freeB.delete(b); };
  for (const b of B) { const a = [...freeA].find(x => x.key === b.key); if (a) pair(a, b); }
  const scores = [];
  for (const a of freeA) for (const b of freeB) { const s = similarity(a, b); if (s >= 0.5) scores.push([s, a, b]); }
  scores.sort((x, y) => y[0] - x[0] || Math.abs(x[1].n - x[2].n) - Math.abs(y[1].n - y[2].n));
  for (const [, a, b] of scores) if (freeA.has(a) && freeB.has(b)) pair(a, b);
  // Slides outside the longest run that kept its order are the ones that moved.
  pairs.sort((x, y) => x.b.n - y.b.n);
  const best = pairs.map(() => 1), prev = pairs.map(() => -1);
  pairs.forEach((p, i) => { for (let j = 0; j < i; j++) if (pairs[j].a.n < p.a.n && best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; } });
  const kept = new Set();
  for (let i = best.indexOf(Math.max(...best)); i >= 0; i = prev[i]) kept.add(pairs[i]);
  const changes = pairs.map(p => ({ ...p, moved: !kept.has(p), edited: p.a.key !== p.b.key }));
  return { same: changes.filter(c => !c.moved && !c.edited).length,
    changes: [...changes.filter(c => c.moved || c.edited), ...[...freeB].map(b => ({ b })), ...[...freeA].map(a => ({ a }))]
      .sort((x, y) => (x.b || x.a).n - (y.b || y.a).n) };
}

/* ---------- Page ---------- */
let tab = "slides", loadId = 0;

let xray = false;
// Slides are drawn when they come near the screen, so long presentations open fast.
const near = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); fillFilm(e.target, e.target.slide, xray); } }, { rootMargin: "900px" });
function drawFilm(slide) {
  const film = el("div", "film"); film.slide = slide;
  film.style.aspectRatio = `${deck.width} / ${deck.height}`;
  film.setAttribute("aria-hidden", "true"); // the same text is listed next to it
  near.observe(film);
  return film;
}
function fillFilm(film, slide, plain) {
  film.replaceChildren(); film.style.background = "";
  film.classList.toggle("real", !plain);
  if (!plain) {
    try { if (slide.doc) paintSlide(film, slide, deck); return; }
    catch (e) { console.error(slide.path, e); film.replaceChildren(); film.style.background = ""; film.classList.remove("real"); } // fall back to the X-ray
  }
  const points = deck.width / 12700;
  for (const s of slide.shapes) {
    if (!s.box) continue;
    const box = el("div", "box" + (s.kind === "cxnSp" ? " link" : s.kind === "graphicFrame" ? " other" : ""));
    box.style.left = s.box.x / deck.width * 100 + "%";
    box.style.top = s.box.y / deck.height * 100 + "%";
    box.style.width = s.box.w / deck.width * 100 + "%";
    box.style.height = s.box.h / deck.height * 100 + "%";
    box.style.fontSize = s.size / points * 100 + "cqw";
    if (s.vert && s.vert !== "horz") box.classList.add(s.vert === "vert270" ? "up" : "down");
    for (const t of s.text) box.append(el("p", "", t));
    if (s.image && !s.image.external) imageUrl(deck.zip, s.image.target).then(u => {
      if (u) { const i = el("img"); i.src = u; i.alt = ""; box.append(i); }
    });
    film.append(box);
  }
}
function drawSlides() {
  $("slides").replaceChildren(...deck.slides.map((s, i) => {
    const row = el("article", "slide"), info = el("div", "info"), title = s.shapes.find(x => x.title && x.text.length);
    info.append(el("h3", "", `${i + 1}. ${title ? title.text.join(" ") : "No title"}`));
    const path = el("p", "path", s.path);
    if (s.hidden) path.append(" ", el("span", "flag", "Hidden slide"));
    info.append(path);
    if (s.error) info.append(el("p", "flag", "Could not read this slide. " + s.error));
    const text = el("div", "text");
    for (const x of s.shapes) if (x !== title) for (const t of x.text) text.append(el("p", "", t));
    info.append(text);
    if (s.notes) { const n = el("div", "notes"); n.append(el("strong", "", "Speaker notes"), el("p", "", s.notes)); info.append(n); }
    s.search = [...s.shapes.flatMap(x => x.text), s.notes, s.path].join("\n").toLowerCase();
    const open = el("button", "open"); open.type = "button"; open.setAttribute("aria-label", `Show slide ${i + 1} full screen`);
    open.append(drawFilm(s)); open.addEventListener("click", () => present(i));
    row.append(open, info);
    return s.row = row;
  }));
}
function drawPictures() {
  $("pictures").replaceChildren(...deck.files.filter(f => PICTURE.test(f.path)).map(f => {
    const fig = el("figure", "pic"), view = el("div", "view"), cap = el("figcaption"), name = f.path.split("/").pop();
    cap.append(el("div", "", name), el("div", "", bytes(f.size)));
    imageUrl(deck.zip, f.path).then(u => {
      if (!u) return view.append(`No preview for .${ext(f.path)}`);
      const img = el("img"), get = el("button", "", "Download"); get.type = "button";
      img.src = u; img.alt = name;
      get.addEventListener("click", async () => save(new Blob([await deck.zip.read(f.path)], { type: MIME[ext(f.path)] }), name));
      view.append(img); if (canSave) cap.append(get);
    });
    fig.append(view, cap); fig.dataset.search = f.path.toLowerCase();
    return fig;
  }));
}
function drawFiles() {
  const groups = new Map(KINDS.map(([k]) => [k, []]));
  for (const f of deck.files) groups.get(kindOf(f.path)).push(f);
  const natural = new Intl.Collator("en", { numeric: true });
  $("files").replaceChildren(...[...groups].filter(([, fs]) => fs.length).map(([kind, fs]) => {
    const sec = el("section"), ul = el("ul");
    for (const f of fs.sort((a, b) => natural.compare(a.path, b.path))) {
      const li = el("li"), name = el("button", "", f.path); name.type = "button";
      name.addEventListener("click", () => view(f));
      li.append(name, el("span", "", bytes(f.size)));
      li.dataset.search = f.path.toLowerCase(); ul.append(li);
    }
    sec.append(el("h3", "", kind), ul);
    return sec;
  }));
}
// Line breaks between tags make the XML readable; nothing is executed.
function tidy(xml) {
  let depth = 0;
  return xml.replace(/>\s*</g, ">\n<").split("\n").map(line => {
    if (/^<\//.test(line)) depth = Math.max(0, depth - 1);
    const out = "  ".repeat(depth) + line;
    if (/^<[^!?/]/.test(line) && !/\/>$/.test(line) && !/<\/[^>]+>$/.test(line)) depth++;
    return out;
  }).join("\n");
}
const VIEW_LIMIT = 300000;
async function view(f) {
  const body = $("vbody"), zip = deck.zip;
  $("vname").textContent = f.path; body.replaceChildren(el("p", "", "Opening")); $("viewer").showModal();
  let node;
  try {
    if (/\.(xml|rels|vml|txt|json)$/i.test(f.path)) {
      const text = tidy(new TextDecoder().decode(await zip.read(f.path)));
      node = el("pre", "", text.length > VIEW_LIMIT ? text.slice(0, VIEW_LIMIT) + "\n\nThe rest is not shown because this file is very long." : text);
    } else {
      const url = await imageUrl(zip, f.path);
      if (url) { node = el("img"); node.src = url; node.alt = f.path; }
      else node = el("p", "", "This type of file can't be shown here.");
    }
  } catch (e) { node = el("p", "", "Could not read this file. " + e.message); }
  if ($("vname").textContent === f.path) { body.replaceChildren(node); body.scrollTop = 0; }
}
// On claude.ai a page may only save through its host; everywhere else a normal download works.
const host = typeof window.claude?.use === "function";
let saver = null, canSave = !host;
if (host) window.claude.use("downloads").then(d => { saver = d; canSave = !!d; if (deck) { drawPictures(); show(tab); } }).catch(() => {});
async function save(blob, name) {
  if (!host) {
    const a = el("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    return;
  }
  try { await saver.save({ filename: name, data: blob }); status(""); }
  catch (e) { if (e.code !== "declined") status(e.code === "rejected_extension" ? "This type of file can't be saved here." : "The file could not be saved. Please try again.", true); }
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* blocked: use the older way */ }
  const box = el("textarea"); box.value = text; box.style.position = "fixed"; box.style.opacity = "0";
  document.body.append(box); box.select();
  const ok = document.execCommand("copy");
  box.remove(); $("copy").focus();
  return ok;
}
const allText = () => deck.slides.map((s, i) => [`Slide ${i + 1}`, ...s.shapes.flatMap(x => x.text), s.notes && "Notes: " + s.notes].filter(Boolean).join("\n")).join("\n\n");

/* Slideshow */
let at = 0;
// Next slide in a direction, skipping hidden ones; stays put at either end
const beside = (from, step) => { for (let i = from + step; deck.slides[i]; i += step) if (!deck.slides[i].hidden) return i; return from; };
function present(i) {
  at = clamp(i, 0, deck.slides.length - 1);
  const film = el("div", "film"), ratio = deck.width / deck.height;
  film.style.aspectRatio = `${deck.width} / ${deck.height}`; film.style.width = `min(100vw, ${100 * ratio}vh)`;
  fillFilm(film, deck.slides[at], xray);
  $("stage").replaceChildren(film);
  $("count").textContent = `${at + 1} / ${deck.slides.length}`;
  $("prev").disabled = beside(at, -1) === at; $("next").disabled = beside(at, 1) === at;
  if (!$("show").open) { $("show").showModal(); $("show").requestFullscreen?.().catch(() => {}); }
}
function stopShow() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $("show").close(); deck.slides[at].row.scrollIntoView({ block: "center" }); }

/* Check */
const FACTS = [["title", "Title"], ["creator", "Author"], ["lastModifiedBy", "Last saved by"], ["created", "Created"], ["modified", "Last saved"], ["revision", "Times saved"]];
function findProblems() {
  const where = test => deck.slides.map((s, i) => test(s) ? i + 1 : 0).filter(Boolean), list = [];
  const add = (slides, title, help) => slides.length && list.push({ slides, title, help });
  add(where(s => s.error), "Slides that could not be read", "These may be damaged.");
  add(where(s => s.doc && !s.shapes.some(x => x.title && x.text.length)), "Slides without a title", "Titles help people and screen readers find their way.");
  add(where(s => s.shapes.some(x => x.kind === "pic" && !x.named)), "Pictures without a description", "In PowerPoint, right-click the picture and choose the alt text option.");
  add(where(s => s.shapes.some(x => x.sizes.some(z => z < 12))), "Text smaller than 12 pt", "This is hard to read on a projector.");
  add(where(s => s.shapes.reduce((n, x) => n + x.text.join(" ").split(/\s+/).filter(Boolean).length, 0) > 120), "Slides with more than 120 words", "Try moving some of it to the notes.");
  add(where(s => s.hidden), "Hidden slides", "They are skipped in a slideshow, but anyone with the file can read them.");
  add(where(s => s.notes), "Slides with speaker notes", "Check these before you share the file.");
  return list;
}
function drawCheck() {
  const box = $("check"), list = findProblems(), out = [];
  if (!list.length) out.push(el("p", "", "Nothing to fix was found."));
  for (const p of list) {
    const sec = el("section", "change"), where = el("p", "jump");
    for (const n of p.slides) { const b = el("button", "", String(n)); b.type = "button"; b.setAttribute("aria-label", `Go to slide ${n}`); b.addEventListener("click", () => { $("search").value = ""; show("slides"); deck.slides[n - 1].row.scrollIntoView({ block: "center" }); }); where.append(b); }
    sec.append(el("h3", "", p.title), el("p", "where", p.help), where); out.push(sec);
  }
  const facts = (title, rows) => { if (!rows.length) return; const sec = el("section", "change"), dl = el("dl"); for (const [k, v] of rows) dl.append(el("dt", "", k), el("dd", "", v)); sec.append(el("h3", "", title), dl); out.push(sec); };
  const date = v => /^\d{4}-\d\d-\d\dT/.test(v) && !isNaN(Date.parse(v)) ? new Date(v).toLocaleString() : v;
  facts("Details saved in the file", FACTS.filter(([k]) => deck.details[k]).map(([k, n]) => [n, date(deck.details[k])]));
  facts("Largest files inside", [...deck.files].sort((a, b) => b.packed - a.packed).slice(0, 5).map(f => [f.path, bytes(f.packed)]));
  const fonts = new Set();
  for (const s of deck.slides) for (const d of [s.doc, s.theme?.doc]) for (const n of [...all(d, "latin")]) { const f = n.getAttribute("typeface"); if (f && !f.startsWith("+")) fonts.add(f); }
  facts("Fonts", fonts.size ? [["Used", [...fonts].sort().join(", ")]] : []);
  box.replaceChildren(...out);
}
const pictureZip = async () => makeZip(await Promise.all(deck.files.filter(f => PICTURE.test(f.path))
  .map(async f => ({ name: f.path.replace(/^ppt\/media\//i, ""), data: await deck.zip.read(f.path) }))));

function drawChanges(result, name) {
  const { changes, same } = result;
  $("cstatus").textContent = changes.length
    ? `${name}: ${plural(changes.length, "slide")} different, ${same} the same.` : `${name}: no differences found.`;
  $("changes").replaceChildren(...changes.map(({ a, b, moved, edited }) => {
    const row = el("article", "change"), kind = !a ? "Added" : !b ? "Removed" : edited && moved ? "Changed and moved" : edited ? "Changed" : "Moved";
    row.append(el("h3", "", `${kind}: ${(b || a).title}`));
    row.append(el("p", "where", !a ? `Slide ${b.n} in the second file` : !b ? `Slide ${a.n} in the first file` : a.n === b.n ? `Slide ${a.n}` : `Slide ${a.n} is now slide ${b.n}`));
    if (a && b) {
      for (const [x, y, label] of [[a.lines, b.lines, ""], [a.notes, b.notes, "Notes: "]]) {
        const gone = minus(x, y), added = minus(y, x);
        for (const t of gone) row.append(el("p", "minus", `\u2212 ${label}${t}`));
        for (const t of added) row.append(el("p", "plus", `+ ${label}${t}`));
        if (!gone.length && !added.length && x.join("\n") !== y.join("\n")) row.append(el("p", "", label + "Lines are in a different order"));
      }
      if (a.pics !== b.pics) row.append(el("p", "", "Pictures are different"));
      if (a.hidden !== b.hidden) row.append(el("p", "", b.hidden ? "Now hidden" : "No longer hidden"));
    }
    return row;
  }));
}
async function compareWith(file) {
  if (!file) return;
  const base = deck;
  $("changes").replaceChildren(); $("cstatus").className = ""; $("cstatus").textContent = "Comparing";
  try {
    const other = await readDeck(await file.arrayBuffer());
    if (base === deck) drawChanges(compareDecks(base, other), file.name);
  } catch (e) {
    if (base !== deck) return;
    $("cstatus").className = "flag";
    $("cstatus").textContent = e instanceof RangeError ? "This file is damaged and could not be read." : e.message;
  }
}
function filter() {
  if (tab === "compare" || tab === "check") { $("empty").hidden = true; return; }
  const q = $("search").value.trim().toLowerCase();
  let shown = 0;
  const test = (node, text) => { node.hidden = !text.includes(q); if (!node.hidden) shown++; };
  if (tab === "slides") deck.slides.forEach(s => test(s.row, s.search));
  if (tab === "pictures") [...$("pictures").children].forEach(n => test(n, n.dataset.search));
  if (tab === "files") for (const sec of $("files").children) {
    const items = [...sec.querySelectorAll("li")];
    items.forEach(n => test(n, n.dataset.search));
    sec.hidden = items.every(n => n.hidden);
  }
  $("empty").hidden = shown > 0;
  $("empty").textContent = q ? `Nothing matches "${$("search").value.trim()}".` : `This file has no ${tab}.`;
}
function show(name) {
  tab = name;
  for (const b of document.querySelectorAll("[data-tab]")) {
    b.setAttribute("aria-pressed", String(b.dataset.tab === name));
    $(b.dataset.tab).hidden = b.dataset.tab !== name;
  }
  $("search").placeholder = name === "slides" ? "Search slide text" : "Search file names";
  $("search").hidden = name === "compare" || name === "check";
  for (const id of ["copy", "text", "look", "play"]) $(id).hidden = name !== "slides" || !deck.slides.length;
  if (!canSave) $("text").hidden = true;
  $("zip").hidden = !canSave || name !== "pictures" || !deck.files.some(f => PICTURE.test(f.path));
  filter();
}
function status(text, error) { $("status").textContent = text; $("status").className = error ? "error" : ""; }

async function openDeck(name, buffer) {
  const id = ++loadId;
  status("Opening " + name);
  try {
    const next = await readDeck(await buffer);
    if (id !== loadId) return; // a newer file was chosen meanwhile
    for (const u of urls.values()) u.then(x => x && URL.revokeObjectURL(x));
    urls = new Map(); deck = next;
    $("name").textContent = name;
    const pics = deck.files.filter(f => PICTURE.test(f.path)).length;
    $("facts").textContent = [plural(deck.slides.length, "slide"), plural(pics, "picture"), plural(deck.files.length, "file") + " inside"].join(", ");
    drawSlides(); drawPictures(); drawFiles(); drawCheck();
    $("changes").replaceChildren(); $("cstatus").textContent = "";
    $("search").value = ""; $("start").hidden = true; $("result").hidden = false; $("another").hidden = false;
    status(""); show("slides"); scrollTo(0, 0);
  } catch (e) {
    if (id === loadId) status(e instanceof RangeError ? "This file is damaged and could not be read." : e.message, true);
  }
}
function pick(file) { if (file) openDeck(file.name, file.arrayBuffer()); }

$("file").addEventListener("change", e => { pick(e.target.files[0]); e.target.value = ""; });
$("sample").addEventListener("click", () => openDeck("Sample.pptx", sampleDeck().arrayBuffer()));
$("another").addEventListener("click", () => $("file").click());
addEventListener("dragover", e => { e.preventDefault(); $("drop").classList.add("over"); });
addEventListener("dragleave", e => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
addEventListener("drop", e => { e.preventDefault(); $("drop").classList.remove("over"); (deck && tab === "compare" ? compareWith : pick)(e.dataTransfer.files[0]); });
document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => show(b.dataset.tab)));
$("search").addEventListener("input", filter);
$("second").addEventListener("click", () => $("file2").click());
$("file2").addEventListener("change", e => { compareWith(e.target.files[0]); e.target.value = ""; });
$("text").addEventListener("click", () => save(new Blob([allText()], { type: "text/plain;charset=utf-8" }), $("name").textContent.replace(/\.[^.]+$/, "") + ".txt"));
$("look").addEventListener("click", () => {
  xray = !xray; $("look").setAttribute("aria-pressed", String(xray));
  for (const s of deck.slides) near.observe(s.row.querySelector(".film"));
});
$("play").addEventListener("click", () => present(Math.max(0, beside(-1, 1))));
$("prev").addEventListener("click", () => present(beside(at, -1)));
$("next").addEventListener("click", () => present(beside(at, 1)));
$("stop").addEventListener("click", stopShow);
$("show").addEventListener("cancel", e => { e.preventDefault(); stopShow(); });
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && $("show").open) stopShow(); });
$("show").addEventListener("keydown", e => {
  const step = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (step) { e.preventDefault(); present(beside(at, step)); }
  if (e.key === "Home") present(Math.max(0, beside(-1, 1)));
  if (e.key === "End") present(Math.min(deck.slides.length - 1, beside(deck.slides.length, -1)));
});
$("vclose").addEventListener("click", () => $("viewer").close());
$("viewer").addEventListener("click", e => { if (e.target === $("viewer")) $("viewer").close(); });
$("zip").addEventListener("click", async () => {
  try { save(await pictureZip(), $("name").textContent.replace(/\.[^.]+$/, "") + " pictures.zip"); }
  catch (e) { status("Could not collect the pictures. " + e.message, true); }
});
$("copy").addEventListener("click", async () => {
  const text = allText();
  $("copy").textContent = await copyText(text) ? "Copied" : "Copy failed";
  setTimeout(() => $("copy").textContent = "Copy text", 1500);
});
