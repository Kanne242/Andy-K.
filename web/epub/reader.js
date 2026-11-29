/* AKM Reader – EPUB lesen und vorlesen lassen.
 * - Bibliothek mit Cover und Lesefortschritt (IndexedDB, bleibt auf dem Gerät)
 * - Blättern per Tastatur, Fernbedienung (Steuerkreuz), Wischen oder Klick
 * - Vorlesen: EPUB-3-Hörfassung (Media Overlays), sonst Sprachausgabe des Geräts
 * Bibliotheken: epub.js 0.3.93 + JSZip 3.10.1 (lokal in lib/, Lizenzen dort). */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* =========================================================================
 * Einstellungen
 * ========================================================================= */
const SKEY = 'akm-reader-settings';
const settings = Object.assign({ font: 100, theme: 'dark', family: 'serif', flow: 'paginated', rate: 1, voice: '@m', skipFront: true },
  (() => { try { return JSON.parse(localStorage.getItem(SKEY)) || {}; } catch { return {}; } })());
const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch {} };

const THEMES = {
  dark: { bg: '#121216', fg: '#e4e4ea', link: '#ff6b7d' },
  sepia: { bg: '#f4ecd8', fg: '#3b2f22', link: '#9c2c2c' },
  light: { bg: '#ffffff', fg: '#1b1b1f', link: '#b3172e' },
};
const FAMILIES = { serif: 'Georgia, "Iowan Old Style", "Times New Roman", serif', sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', book: '' };

/* =========================================================================
 * Speicher (IndexedDB): books = Metadaten, files = EPUB-Datei
 * ========================================================================= */
const DB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('akm-reader', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('books', { keyPath: 'id' }); r.result.createObjectStore('files'); };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async run(store, mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode); const q = fn(t.objectStore(store));
      t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  allBooks() { return this.run('books', 'readonly', (s) => s.getAll()); },
  getBook(id) { return this.run('books', 'readonly', (s) => s.get(id)); },
  putBook(b) { return this.run('books', 'readwrite', (s) => s.put(b)); },
  getFile(id) { return this.run('files', 'readonly', (s) => s.get(id)); },
  putFile(id, blob) { return this.run('files', 'readwrite', (s) => s.put(blob, id)); },
  async del(id) { await this.run('books', 'readwrite', (s) => s.delete(id)); await this.run('files', 'readwrite', (s) => s.delete(id)); },
};

/* =========================================================================
 * Bibliothek
 * ========================================================================= */
const coverUrls = [];
async function renderLibrary() {
  coverUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const books = (await DB.allBooks().catch(() => [])).sort((a, b) => (b.opened || b.added) - (a.opened || a.added));
  const box = $('#books');
  if (!books.length) {
    box.innerHTML = '<div class="empty">Noch keine Bücher. Öffne eine EPUB-Datei, sie wird hier gespeichert.</div>';
    return;
  }
  box.innerHTML = books.map((b) => {
    let cover = '';
    if (b.cover) { const u = URL.createObjectURL(b.cover); coverUrls.push(u); cover = `style="background-image:url('${u}')"`; }
    const pct = Math.round((b.pct || 0) * 100);
    return `<div class="book">
      <button class="book-open focusable" data-open="${esc(b.id)}">
        <div class="cover" ${cover}>${b.cover ? '' : `<span>${esc(b.title)}</span>`}${b.hasOverlay ? '<i class="audio-badge" title="Mit Hörfassung">♪</i>' : ''}
          <div class="bar"><div style="width:${pct}%"></div></div></div>
        <div class="b-title">${esc(b.title)}</div>
        <div class="b-sub">${esc(b.author || '')}${pct ? ' · ' + pct + ' %' : ''}</div>
      </button>
      <button class="book-del focusable" data-del="${esc(b.id)}" title="Entfernen">✕</button>
    </div>`;
  }).join('');
}

async function addFiles(files) {
  let lastId = null;
  for (const f of files) {
    if (!/\.epub$/i.test(f.name) && f.type !== 'application/epub+zip') { toast(`${f.name}: keine EPUB-Datei`); continue; }
    const id = 'b' + f.size.toString(36) + '-' + (f.lastModified || 0).toString(36) + '-' + f.name.replace(/[^a-z0-9]/gi, '').slice(0, 24);
    try {
      const existing = await DB.getBook(id);
      if (!existing) {
        const meta = await readMeta(f);
        await DB.putFile(id, f);
        await DB.putBook({ id, added: Date.now(), opened: 0, cfi: null, pct: 0, locations: null, ...meta });
      }
      lastId = id;
    } catch (e) {
      console.error(e);
      toast(`${f.name} konnte nicht gelesen werden${e && e.name === 'QuotaExceededError' ? ' (Speicher voll)' : ''}`);
    }
  }
  await renderLibrary();
  if (lastId && files.length === 1) openBook(lastId);
}

/** Titel, Autor, Cover und Hörfassung aus der Datei lesen (ohne anzuzeigen). */
async function readMeta(file) {
  const book = ePub(await file.arrayBuffer());
  await Promise.all([book.ready, book.opened]);   // erst nach dem kompletten Aufbereiten schließen, sonst wirft epub.js
  const md = book.packaging.metadata || {};
  let cover = null;
  try {
    const url = await book.coverUrl();
    if (url) cover = await shrinkCover(await (await fetch(url)).blob());
  } catch {}
  const hasOverlay = Object.values(book.packaging.manifest || {}).some((m) => m.overlay);
  const title = (md.title || file.name.replace(/\.epub$/i, '')).trim();
  book.destroy();
  return { title, author: (md.creator || '').trim(), lang: md.language || '', cover, hasOverlay };
}

/** Cover auf ~360 px verkleinern, spart Speicher. */
async function shrinkCover(blob) {
  try {
    const img = await createImageBitmap(blob);
    const s = Math.min(1, 360 / img.width);
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || blob), 'image/jpeg', 0.82));
  } catch { return blob; }
}

/* =========================================================================
 * Leser
 * ========================================================================= */
let book = null, rendition = null, current = null;   // current = Metadaten-Datensatz
let tocFlat = [];

async function openBook(id) {
  const meta = await DB.getBook(id);
  const file = await DB.getFile(id);
  if (!meta || !file) { toast('Buch nicht gefunden'); return; }
  closeBook();
  current = meta;
  $('#library').hidden = true; $('#reader').hidden = false;
  $('#book-title').textContent = meta.title;
  $('#loading').hidden = false; $('#seek').disabled = true; $('#pct').textContent = '–'; $('#chapter').textContent = '';
  applyChromeTheme();
  try {
    book = ePub(await file.arrayBuffer());
    await book.ready;
  } catch (e) {
    console.error(e); toast('Die Datei ist beschädigt oder kein gültiges EPUB'); showLibrary(); return;
  }
  meta.opened = Date.now(); DB.putBook(meta).catch(() => {});
  const nav = await book.loaded.navigation.catch(() => ({ toc: [] }));
  if (meta.bodyStart == null) {
    meta.bodyStart = await findBodyStart(nav).catch(() => 0);
    DB.putBook(meta).catch(() => {});
  }
  buildToc(nav);
  const first = !meta.cfi && settings.skipFront && meta.bodyStart > 0 ? book.spine.get(meta.bodyStart) : null;
  await createRendition(meta.cfi || (first && first.href));
  $('#loading').hidden = true;
  setupLocations();
  setupMediaSession();
  focusReader();
}

async function createRendition(target) {
  if (rendition) { rendition.destroy(); rendition = null; }
  $('#viewer').innerHTML = '';
  const scrolled = settings.flow === 'scrolled';
  $('#reader').classList.toggle('scrolled', scrolled);
  rendition = book.renderTo('viewer', {
    width: '100%', height: '100%',
    flow: scrolled ? 'scrolled-doc' : 'paginated',
    spread: 'auto', minSpreadWidth: 900,
    allowScriptedContent: false,
  });
  Object.entries(THEMES).forEach(([name, t]) => rendition.themes.register(name, {
    'html, body': { background: t.bg + ' !important', color: t.fg + ' !important' },
    'body *': { color: 'inherit' },
    a: { color: t.link + ' !important' },
    '.akm-active': { background: 'rgba(255, 213, 74, .38) !important', 'border-radius': '3px' },
    '::selection': { background: 'rgba(224, 38, 63, .35)' },
  }));
  applyRenditionStyle();

  rendition.on('relocated', onRelocated);
  rendition.on('keydown', onKey);              // Tasten innerhalb des Buch-iframes
  rendition.hooks.content.register(attachTouch);

  try { await rendition.display(target || undefined); }
  catch { await rendition.display(); }
}

function applyRenditionStyle() {
  if (!rendition) return;
  rendition.themes.select(settings.theme);
  rendition.themes.fontSize(settings.font + '%');
  rendition.themes.override('font-family', FAMILIES[settings.family] || '', true);
  rendition.themes.override('line-height', settings.family === 'book' ? '' : '1.6', false);
}

function applyChromeTheme() {
  const t = THEMES[settings.theme];
  document.documentElement.style.setProperty('--page-bg', t.bg);
  document.documentElement.style.setProperty('--page-fg', t.fg);
  $('#reader').dataset.theme = settings.theme;
}

let saveTimer = null;
function onRelocated(loc) {
  if (!current || !loc || !loc.start) return;
  current.cfi = loc.start.cfi;
  if (book.locations.length()) {
    current.pct = book.locations.percentageFromCfi(loc.start.cfi) || 0;
    $('#pct').textContent = Math.round(current.pct * 100) + ' %';
    if (!seeking) $('#seek').value = Math.round(current.pct * 1000);
  }
  const sec = book.spine.get(loc.start.href);
  const ch = sec && findChapter(sec.href);
  $('#chapter').textContent = ch ? ch.label : '';
  $$('#toc a').forEach((a) => a.classList.toggle('active', ch && a.dataset.href === ch.href));
  $('#reader').classList.toggle('at-start', !!loc.atStart);
  $('#reader').classList.toggle('at-end', !!loc.atEnd);
  clearTimeout(saveTimer); saveTimer = setTimeout(() => DB.putBook(current).catch(() => {}), 600);
  Reader.onRelocated();
}

/** Positionen für Prozentangabe/Schieberegler: einmal berechnen, dann gespeichert. */
async function setupLocations() {
  const b = book, rec = current;
  try {
    if (rec.locations) b.locations.load(rec.locations);
    else {
      $('#pct').textContent = '…';
      await b.locations.generate(1200);
      if (b !== book) return;
      rec.locations = b.locations.save(); DB.putBook(rec).catch(() => {});
    }
    if (b !== book) return;
    $('#seek').disabled = false;
    const loc = rendition.location; if (loc) onRelocated(loc);
  } catch (e) { console.warn('locations', e); $('#pct').textContent = ''; }
}

/* ---------- Vorspann erkennen (Cover, Titel, Impressum, Inhalt, Widmung …) ---------- */
const FRONT = /(cover|umschlag|titel|title|halftitle|schmutztitel|copyright|impressum|imprint|rights|\btoc\b|contents|inhalt|\bnav\b|dedication|widmung|frontmatter|front-?matter|praise|lob für|about|über (das|den|die)|ueber|buchinfo|zum buch|epigraph|motto|landmarks|colophon|kolophon|series|reihe|vorwort|preface|foreword|geleitwort|danksagung|acknowledg)/i;
const CHAPTER = /^\s*(kapitel|chapter|teil|part|prolog|prologue|buch\s+\d|book\s+\d|\d+[\s.:)]|[IVXLC]+[\s.:)]|eins\b|erstes)/i;

function tocLabelFor(href, nav) {
  const path = href.split('#')[0];
  let hit = null;
  const walk = (items) => { for (const it of items || []) { if (hit) return; const p = (it.href || '').split('#')[0]; if (p && (path.endsWith(p) || p.endsWith(path))) { hit = (it.label || '').trim(); return; } walk(it.subitems); } };
  walk(nav.toc);
  return hit;
}

/** Index im Inhalt (spine), an dem die eigentlichen Kapitel beginnen. */
async function findBodyStart(nav) {
  // 1. EPUB 3: Landmarks „bodymatter“
  const lm = (nav.landmarks || []).find((l) => /bodymatter|chapter/i.test(l.type || ''));
  if (lm) { const sec = book.spine.get(lm.href); if (sec) return sec.index; }
  // 2. EPUB 2: <guide><reference type="text">
  try {
    const opf = await book.archive.getText('/' + book.container.packagePath);
    const m = opf && opf.match(/<reference[^>]*type=["'](?:text|start|bodymatter)["'][^>]*>/i);
    const href = m && (m[0].match(/href=["']([^"']+)["']/) || [])[1];
    const sec = href && book.spine.get(decodeURIComponent(href.split('#')[0]));
    if (sec) return sec.index;
  } catch {}
  // 3. Heuristik: erste Seite, die nach Kapitel aussieht oder genug Text hat
  for (let i = 0; i < Math.min(book.spine.length, 25); i++) {
    const sec = book.spine.get(i); if (!sec || !sec.linear) continue;
    const label = tocLabelFor(sec.href, nav) || '';
    if (label && CHAPTER.test(label)) return i;
    if (FRONT.test(label) || FRONT.test(sec.href + ' ' + sec.idref) || (sec.properties || []).includes('nav')) continue;
    try {
      const doc = await sec.load(book.load.bind(book));
      const text = (doc.body || doc.documentElement).textContent.replace(/\s+/g, ' ').trim();
      const head = text.slice(0, 160);
      sec.unload();
      if (CHAPTER.test(head)) return i;
      if (/impressum|copyright|©|isbn|alle rechte|all rights|inhaltsverzeichnis|inhalt\b|widmung/i.test(text.slice(0, 600)) && text.length < 4000) continue;
      if (text.length >= 600) return i;
    } catch {}
  }
  return 0;
}
const isFront = (index) => settings.skipFront && current && current.bodyStart > 0 && index < current.bodyStart;

function buildToc(nav) {
  tocFlat = [];
  const walk = (items, depth) => items.map((it) => {
    tocFlat.push({ href: it.href, label: (it.label || '').trim(), path: it.href.split('#')[0] });
    const sec = book.spine.get(it.href);
    return `<a href="#" class="focusable d${Math.min(depth, 3)}${sec && isFront(sec.index) ? ' front' : ''}" data-href="${esc(it.href)}">${esc((it.label || '').trim())}</a>`
      + (it.subitems && it.subitems.length ? walk(it.subitems, depth + 1) : '');
  }).join('');
  $('#toc').innerHTML = (nav.toc && nav.toc.length) ? walk(nav.toc, 0) : '<p class="hint">Dieses Buch hat kein Inhaltsverzeichnis.</p>';
}
function findChapter(href) {
  const p = href.split('#')[0];
  let hit = null;
  for (const t of tocFlat) if (p.endsWith(t.path) || t.path.endsWith(p)) { hit = t; break; }
  if (hit) return hit;
  // Abschnitt ohne eigenen Eintrag: letzten vorherigen Eintrag nehmen
  const idx = book.spine.get(href)?.index ?? -1;
  for (let i = idx; i >= 0; i--) {
    const s = book.spine.get(i); if (!s) continue;
    const t = tocFlat.find((x) => s.href.endsWith(x.path) || x.path.endsWith(s.href)); if (t) return t;
  }
  return null;
}

function closeBook() {
  Reader.stop(true);
  if (rendition) { rendition.destroy(); rendition = null; }
  if (book) { book.destroy(); book = null; }
  if (current) { DB.putBook(current).catch(() => {}); current = null; }
  closePanels();
}
function showLibrary() {
  closeBook();
  $('#reader').hidden = true; $('#library').hidden = false;
  renderLibrary().then(() => { const b = $('#books .focusable') || $('#addbtn'); if (document.body.classList.contains('kbd')) b.focus(); });
}

/* ---------- Blättern ---------- */
function go(dir) {
  if (!rendition) return;
  Reader.userMoved();
  dir > 0 ? rendition.next() : rendition.prev();
}
let seeking = false;
$('#seek').addEventListener('input', () => { seeking = true; $('#pct').textContent = Math.round($('#seek').value / 10) + ' %'; });
$('#seek').addEventListener('change', () => {
  seeking = false;
  if (!book || !book.locations.length()) return;
  Reader.userMoved();
  rendition.display(book.locations.cfiFromPercentage($('#seek').value / 1000));
});

function attachTouch(contents) {
  const doc = contents.document;
  let x0 = 0, y0 = 0, t0 = 0;
  doc.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); }, { passive: true });
  doc.addEventListener('touchend', (e) => {
    if (settings.flow === 'scrolled') return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (Date.now() - t0 < 600 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, { passive: true });
  // Tippen in die Mitte blendet die Leisten ein/aus
  doc.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('a')) return;
    const sel = doc.getSelection && doc.getSelection(); if (sel && String(sel)) return;
    $('#reader').classList.toggle('immersive');
  });
}

/* ---------- Panels ---------- */
function openPanel(id) {
  const p = $('#' + id), open = !p.hidden;
  closePanels();
  if (open) return;
  p.hidden = false;
  if (id === 'settings-panel') syncSettingsUi();
  const f = $('a.active', p) || $('.focusable:not([data-act="close"])', p);
  if (f) { f.focus(); f.scrollIntoView({ block: 'center' }); }
}
function closePanels() { $$('.panel').forEach((p) => { p.hidden = true; }); }
const anyPanel = () => $$('.panel').some((p) => !p.hidden);
function focusReader() { if (document.body.classList.contains('kbd')) $('.edge.right').focus(); }

function syncSettingsUi() {
  $('#fontval').textContent = settings.font + ' %';
  $('#rateval').textContent = settings.rate.toFixed(1).replace('.', ',') + '×';
  $$('[data-theme]').forEach((b) => b.classList.toggle('on', b.dataset.theme === settings.theme));
  $$('[data-family]').forEach((b) => b.classList.toggle('on', b.dataset.family === settings.family));
  $$('[data-flow]').forEach((b) => b.classList.toggle('on', b.dataset.flow === settings.flow));
  $$('[data-skip]').forEach((b) => b.classList.toggle('on', (b.dataset.skip === 'on') === settings.skipFront));
  fillVoices();
}

/* =========================================================================
 * Vorlesen
 * ========================================================================= */
const synth = window.speechSynthesis;
const audio = $('#overlay-audio');

const MALE = /\b(markus|martin|yannick|viktor|conrad|killian|florian|stefan|ralf|jonas|kasper|bernd|christoph|klaus|lukas|daniel|thomas|reed|eddy|rocko|grandpa|hans|felix|max|tobias|jan)\b|-(deb|deg)-|\bmale\b|männlich/i;
const FEMALE = /\b(anna|helena|petra|katja|hedda|amala|louisa|marlene|vicki|ingrid|elke|sandy|shelley|flo|grandma|tanja|gisela|seraphina|maja|lena|google deutsch)\b|-(dea|def|nfh)-|female|weiblich/i;
const genderOf = (v) => (MALE.test(v.name) && !/female/i.test(v.name) ? 'm' : FEMALE.test(v.name) ? 'f' : '');
function voiceScore(v, want) {
  let sc = 0;
  const g = genderOf(v);
  if (g === want) sc += 20; else if (g) sc -= 20;
  if (/premium|enhanced|erweitert|natural|neural|online|hd\b/i.test(v.name)) sc += 6;   // klarere Stimmen
  if (/grandpa|grandma|rocko|bahh|bells|boing|bubbles|cellos|wobble|zarvox|whisper|jester|organ|superstar|trinoids|albert|bad news|good news/i.test(v.name)) sc -= 15; // Spaßstimmen
  if (v.localService) sc += 1;
  return sc;
}
function bookVoices() {
  const lang = (current && current.lang || 'de').slice(0, 2).toLowerCase();
  return synth.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(lang));
}

function fillVoices() {
  const sel = $('#voice'); if (!synth) { sel.innerHTML = '<option>Nicht verfügbar</option>'; sel.disabled = true; return; }
  const want = settings.voice === '@f' ? 'f' : 'm';
  const own = bookVoices().sort((a, b) => voiceScore(b, want) - voiceScore(a, want) || a.name.localeCompare(b.name));
  const rest = synth.getVoices().filter((v) => !own.includes(v)).sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  const opt = (v) => `<option value="${esc(v.voiceURI)}">${{ m: '♂ ', f: '♀ ' }[genderOf(v)] || ''}${esc(v.name)} (${esc(v.lang)})</option>`;
  sel.innerHTML = '<option value="@m">Automatisch – männliche Stimme</option><option value="@f">Automatisch – weibliche Stimme</option>'
    + (own.length ? `<optgroup label="Sprache des Buchs">${own.map(opt).join('')}</optgroup>` : '')
    + (rest.length ? `<optgroup label="Andere Sprachen">${rest.map(opt).join('')}</optgroup>` : '');
  sel.value = settings.voice || '@m';
  const v = pickVoice();
  $('#voiceinfo').textContent = v ? `Aktiv: ${v.name}${genderOf(v) === 'm' ? ' (männlich)' : genderOf(v) === 'f' ? ' (weiblich)' : ''}` : 'Keine passende Stimme gefunden – Gerät nutzt die Standardstimme.';
}
if (synth) synth.addEventListener?.('voiceschanged', () => { if (!$('#settings-panel').hidden) fillVoices(); });

function pickVoice() {
  const all = synth.getVoices();
  if (settings.voice && settings.voice[0] !== '@') { const v = all.find((x) => x.voiceURI === settings.voice); if (v) return v; }
  const want = settings.voice === '@f' ? 'f' : 'm';
  const list = bookVoices();
  if (!list.length) return null;
  return list.slice().sort((a, b) => voiceScore(b, want) - voiceScore(a, want))[0];
}

const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,dd,dt,figcaption,pre,td,th,div,section,aside';
const cfiCmp = (a, b) => new ePub.CFI().compare(a, b);

/** Satzweise Liste mit CFI-Bereichen für den angezeigten Abschnitt. */
function sentencesOf(contents) {
  const doc = contents.document, out = [];
  const blocks = $$(BLOCKS, doc.body).filter((el) => !el.querySelector(BLOCKS) && el.textContent.trim());
  if (!blocks.length && doc.body.textContent.trim()) blocks.push(doc.body);
  for (const el of blocks) {
    const nodes = []; let text = '';
    const w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement; if (p && /^(script|style|rt|rp)$/i.test(p.tagName)) continue;
      nodes.push({ n, start: text.length }); text += n.data;
    }
    const re = /[^.!?…:;]+(?:[.!?…:;]+["'»«“”’)\]]*|$)/g; let m;
    while ((m = re.exec(text))) {
      if (!m[0]) { re.lastIndex++; continue; }
      let s = m.index, e = m.index + m[0].length;
      while (s < e && /\s/.test(text[s])) s++;
      while (e > s && /\s/.test(text[e - 1])) e--;
      if (e - s < 1 || !/[\p{L}\p{N}]/u.test(text.slice(s, e))) continue;
      // Sehr lange Sätze teilen (manche Stimmen brechen sonst ab)
      for (let a = s; a < e;) {
        let b = Math.min(e, a + 220);
        if (b < e) { const sp = text.lastIndexOf(' ', b); if (sp > a + 80) b = sp; }
        const r = mkRange(doc, nodes, a, b);
        if (r) out.push({ text: text.slice(a, b).trim(), cfi: contents.cfiFromRange(r), el });
        a = b; while (a < e && /\s/.test(text[a])) a++;
      }
    }
  }
  return out;
}
function mkRange(doc, nodes, a, b) {
  const at = (pos, end) => {
    for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].start < pos || (!end && nodes[i].start <= pos)) {
      return [nodes[i].n, Math.min(pos - nodes[i].start, nodes[i].n.data.length)];
    }
    return nodes.length ? [nodes[0].n, 0] : null;
  };
  const s = at(a, false), e = at(b, true); if (!s || !e) return null;
  const r = doc.createRange(); try { r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]); } catch { return null; }
  return r;
}

/** EPUB-3-Hörfassung (SMIL) des Abschnitts laden. */
const smilCache = new Map();
async function overlayOf(section) {
  const item = book.packaging.manifest[section.idref];
  const ov = item && item.overlay && book.packaging.manifest[item.overlay];
  if (!ov) return null;
  const smilPath = book.resolve(ov.href, false);
  if (smilCache.has(smilPath)) return smilCache.get(smilPath);
  const xml = await book.archive.getText(smilPath);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const base = 'http://x' + (smilPath.startsWith('/') ? '' : '/') + smilPath;
  const list = [];
  for (const par of doc.getElementsByTagNameNS('*', 'par')) {
    const t = par.getElementsByTagNameNS('*', 'text')[0], a = par.getElementsByTagNameNS('*', 'audio')[0];
    if (!t || !a) continue;
    const id = (t.getAttribute('src') || '').split('#')[1]; if (!id) continue;
    list.push({
      id: decodeURIComponent(id),
      audio: decodeURIComponent(new URL(a.getAttribute('src'), base).pathname),
      begin: clock(a.getAttribute('clipBegin') || a.getAttribute('clip-begin')) || 0,
      end: clock(a.getAttribute('clipEnd') || a.getAttribute('clip-end')),
    });
  }
  smilCache.set(smilPath, list);
  return list;
}
function clock(v) {
  if (!v) return null; v = v.trim().replace(/^npt=/, '');
  let m;
  if ((m = v.match(/^([\d.]+)(h|min|s|ms)?$/))) return parseFloat(m[1]) * ({ h: 3600, min: 60, s: 1, ms: 0.001 }[m[2] || 's']);
  const p = v.split(':').map(parseFloat); return p.reduce((acc, x) => acc * 60 + x, 0);
}

/** Steuert Vorlesen/Abspielen für Sprachausgabe und Hörfassung gleichermaßen. */
const Reader = {
  playing: false, mode: null, queue: [], idx: 0, sectionIndex: -1, token: 0,
  hl: null, hlEl: null, pendingRestart: false, moving: false, audioUrls: new Map(),

  toggle() {
    if (this.playing) return this.stop();
    this.unlock();
    this.start();
  },

  /** iPhone/iPad (Safari): Ton und Sprachausgabe nur direkt nach einem Tipp erlaubt –
   *  deshalb hier synchron „freischalten“, bevor start() asynchron weitermacht. */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    try { if (synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } } catch {}
    try {
      if (!audio.src) audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
      const p = audio.play(); if (p) p.then(() => { if (!this.playing || this.mode !== 'overlay') audio.pause(); }).catch(() => {});
    } catch {}
  },

  async start() {
    if (!rendition) return;
    const token = ++this.token;
    this.cancelOutput();
    const contents = rendition.getContents()[0];
    const loc = rendition.location;
    if (!contents || !loc) return;
    const section = book.spine.get(contents.sectionIndex) || book.spine.get(loc.start.href);
    if (isFront(section.index)) {
      const body = book.spine.get(current.bodyStart);
      this.moving = true;
      try { await rendition.display(body.href); } finally { this.moving = false; }
      if (token !== this.token) return;
      this.sectionIndex = -1; this.queue = [];
      return this.start();
    }
    let queue = null, mode = 'tts';
    try { const ov = await overlayOf(section); if (ov && ov.length) { queue = ov; mode = 'overlay'; } } catch (e) { console.warn('overlay', e); }
    if (token !== this.token) return;
    if (!queue) {
      if (!synth) { toast('Dieses Gerät hat keine Sprachausgabe'); return; }
      queue = sentencesOf(contents);
    }
    // Fortsetzen, wo pausiert wurde (falls noch auf derselben Seite), sonst ab Seitenanfang
    let idx = 0;
    if (this.sectionIndex === section.index && this.mode === mode && this.queue.length === queue.length && this.visible(this.cfiAt(contents, queue, this.idx))) idx = this.idx;
    else {
      idx = queue.findIndex((q, i) => { const c = this.cfiAt(contents, queue, i); return c && cfiCmp(c, loc.start.cfi) >= 0; });
      if (idx < 0) idx = queue.length;
    }
    Object.assign(this, { playing: true, mode, queue, idx, sectionIndex: section.index });
    this.ui();
    this.step(token);
  },

  stop(silent) {
    this.token++;
    this.playing = false;
    this.cancelOutput();
    this.clearHighlight();
    this.ui();
    if (silent) { this.queue = []; this.sectionIndex = -1; this.audioUrls.forEach((u) => URL.revokeObjectURL(u)); this.audioUrls.clear(); smilCache.clear(); }
  },

  cancelOutput() { if (synth) synth.cancel(); audio.pause(); audio.ontimeupdate = audio.onended = null; },

  cfiAt(contents, queue, i) {
    const q = queue[i]; if (!q) return null;
    if (q.cfi) return q.cfi;
    const el = contents.document.getElementById(q.id);
    return el ? (q.cfi = contents.cfiFromNode(el)) : null;
  },

  visible(cfi) {
    const loc = rendition && rendition.location;
    if (!cfi || !loc) return false;
    try { return cfiCmp(cfi, loc.start.cfi) >= 0 && cfiCmp(cfi, loc.end.cfi) <= 0; } catch { return false; }
  },

  async step(token) {
    if (token !== this.token || !this.playing) return;
    if (this.idx >= this.queue.length) return this.nextSection(token);
    const contents = rendition.getContents()[0];
    const cfi = this.cfiAt(contents, this.queue, this.idx);
    if (!cfi) { this.idx++; return this.step(token); }
    if (!this.visible(cfi)) {
      this.moving = true;
      try { await rendition.display(cfi); } finally { this.moving = false; }
      if (token !== this.token) return;
    }
    this.highlight(contents, this.queue[this.idx], cfi);
    this.mode === 'overlay' ? this.playClip(token) : this.speak(token);
  },

  speak(token) {
    const q = this.queue[this.idx];
    const u = new SpeechSynthesisUtterance(q.text);
    const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; } else if (current && current.lang) u.lang = current.lang;
    u.rate = settings.rate;
    u.onend = () => { if (token !== this.token) return; this.idx++; this.step(token); };
    u.onerror = (e) => {
      if (token !== this.token || e.error === 'interrupted' || e.error === 'canceled') return;
      console.warn('tts', e.error); this.idx++; setTimeout(() => this.step(token), 50);
    };
    synth.speak(u);
    if (synth.paused) synth.resume();
  },

  async playClip(token) {
    const q = this.queue[this.idx];
    let url = this.audioUrls.get(q.audio);
    if (!url) {
      const blob = await book.archive.getBlob(q.audio);
      if (token !== this.token) return;
      if (!blob) { this.idx++; return this.step(token); }
      url = URL.createObjectURL(blob); this.audioUrls.set(q.audio, url);
    }
    if (audio.dataset.src !== q.audio) {
      audio.src = url; audio.dataset.src = q.audio;
      await new Promise((r) => { audio.onloadedmetadata = r; audio.onerror = r; });
      if (token !== this.token) return;
    }
    audio.playbackRate = settings.rate;
    if (Math.abs(audio.currentTime - q.begin) > 0.25) audio.currentTime = q.begin;
    this.watch(token);
    try { await audio.play(); } catch (e) { console.warn(e); this.stop(); toast('Wiedergabe blockiert – bitte erneut ▶ drücken'); }
  },

  /** Ende des aktuellen Clips abwarten. */
  watch(token) {
    const q = this.queue[this.idx];
    audio.ontimeupdate = () => { if (q.end != null && audio.currentTime >= q.end - 0.04) this.advanceClip(token, q, false); };
    audio.onended = () => this.advanceClip(token, q, true);
  },

  advanceClip(token, q, ended) {
    if (token !== this.token) return;
    audio.ontimeupdate = audio.onended = null;
    this.idx++;
    const n = this.queue[this.idx];
    // Fortlaufende Clips derselben Datei ohne Unterbrechung weiterlaufen lassen
    if (!ended && n && n.audio === q.audio && Math.abs(n.begin - q.end) < 0.3) this.continueClip(token);
    else { audio.pause(); this.step(token); }
  },

  async continueClip(token) {
    const cfi = this.cfiAt(rendition.getContents()[0], this.queue, this.idx);
    this.watch(token);
    if (cfi && !this.visible(cfi)) { this.moving = true; try { await rendition.display(cfi); } finally { this.moving = false; } }
    if (token !== this.token) return;
    if (cfi) this.highlight(rendition.getContents()[0], this.queue[this.idx], cfi);
  },

  async nextSection(token) {
    let i = this.sectionIndex + 1, next = book.spine.get(i);
    while (next && !next.linear) next = book.spine.get(++i);
    if (!next) { this.stop(); toast('Ende des Buchs'); return; }
    this.clearHighlight();
    this.moving = true;
    try { await rendition.display(next.href); } finally { this.moving = false; }
    if (token !== this.token) return;
    this.sectionIndex = -1; this.queue = [];
    this.start();
  },

  highlight(contents, q, cfi) {
    this.clearHighlight();
    if (this.mode === 'overlay') {
      const el = contents.document.getElementById(q.id);
      if (el) { el.classList.add('akm-active'); this.hlEl = el; }
    } else {
      try { rendition.annotations.highlight(cfi, {}, null, 'akm-tts', { fill: '#ffd54a', 'fill-opacity': '0.4', 'mix-blend-mode': 'multiply' }); this.hl = cfi; } catch {}
    }
  },
  clearHighlight() {
    if (this.hl && rendition) { try { rendition.annotations.remove(this.hl, 'highlight'); } catch {} }
    if (this.hlEl) this.hlEl.classList.remove('akm-active');
    this.hl = null; this.hlEl = null;
  },

  /** Nutzer hat selbst geblättert: beim Vorlesen an der neuen Stelle weitermachen. */
  userMoved() {
    if (!this.playing) return;
    this.token++; this.cancelOutput(); this.clearHighlight();
    this.queue = []; this.sectionIndex = -1;
    this.pendingRestart = true;
  },
  onRelocated() {
    if (this.pendingRestart && !this.moving) { this.pendingRestart = false; setTimeout(() => this.start(), 80); }
  },

  ui() {
    const b = $('#ttsbtn');
    b.textContent = this.playing ? '❚❚' : '▶';
    b.title = this.playing ? 'Pause' : (current && current.hasOverlay ? 'Hörfassung abspielen' : 'Vorlesen');
    b.classList.toggle('on', this.playing);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused';
  },
};

function setupMediaSession() {
  if (!('mediaSession' in navigator) || !current) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: current.title, artist: current.author || 'AKM Reader', album: 'AKM Reader' });
    navigator.mediaSession.setActionHandler('play', () => { if (!Reader.playing) Reader.toggle(); });
    navigator.mediaSession.setActionHandler('pause', () => Reader.stop());
    navigator.mediaSession.setActionHandler('nexttrack', () => go(1));
    navigator.mediaSession.setActionHandler('previoustrack', () => go(-1));
  } catch {}
}

/* =========================================================================
 * Bedienung
 * ========================================================================= */
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, [data-open]'); if (!t) return;
  if (t.dataset.open) return openBook(t.dataset.open);
  if (t.dataset.del) {
    // Zweimal tippen zum Entfernen (ohne Systemdialog, der in manchen Ansichten blockiert ist)
    if (!t.classList.contains('armed')) {
      $$('.book-del.armed').forEach((x) => { x.classList.remove('armed'); x.textContent = '✕'; });
      t.classList.add('armed'); t.textContent = 'Entfernen?';
      clearTimeout(t._disarm); t._disarm = setTimeout(() => { t.classList.remove('armed'); t.textContent = '✕'; }, 3500);
      return;
    }
    await DB.del(t.dataset.del); renderLibrary(); toast('Buch entfernt');
    return;
  }
  if (t.dataset.href) { e.preventDefault(); closePanels(); Reader.userMoved(); rendition.display(t.dataset.href); focusReader(); return; }
  const act = t.dataset.act;
  if (act === 'library') return showLibrary();
  if (act === 'prev') return go(-1);
  if (act === 'next') return go(1);
  if (act === 'toc') return openPanel('toc-panel');
  if (act === 'settings') return openPanel('settings-panel');
  if (act === 'close') { closePanels(); focusReader(); return; }
  if (act === 'tts') return Reader.toggle();

  let restyle = false;
  if (t.dataset.font) { settings.font = Math.max(70, Math.min(220, settings.font + (t.dataset.font === '+' ? 10 : -10))); restyle = true; }
  if (t.dataset.theme) { settings.theme = t.dataset.theme; applyChromeTheme(); restyle = true; }
  if (t.dataset.family) { settings.family = t.dataset.family; restyle = true; }
  if (t.dataset.skip) { settings.skipFront = t.dataset.skip === 'on'; saveSettings(); syncSettingsUi(); if (book) buildToc(await book.loaded.navigation.catch(() => ({ toc: [] }))); return; }
  if (t.dataset.rate) { settings.rate = Math.round(Math.max(0.5, Math.min(2.5, settings.rate + (t.dataset.rate === '+' ? 0.1 : -0.1))) * 10) / 10; audio.playbackRate = settings.rate; }
  if (t.dataset.flow && t.dataset.flow !== settings.flow) {
    settings.flow = t.dataset.flow; saveSettings(); syncSettingsUi();
    const cfi = rendition && rendition.location && rendition.location.start.cfi;
    Reader.stop(); await createRendition(cfi);
    return;
  }
  if (restyle) applyRenditionStyle();
  if (t.dataset.font || t.dataset.theme || t.dataset.family || t.dataset.rate) { saveSettings(); syncSettingsUi(); }
});
$('#voice').addEventListener('change', (e) => { settings.voice = e.target.value; saveSettings(); if (Reader.playing && Reader.mode === 'tts') { Reader.stop(); Reader.start(); } });

/* Datei öffnen: Auswahl, Drag & Drop */
$('#fileinput').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
$('#addbtn').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 23) { e.preventDefault(); $('#fileinput').click(); } });
['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => { if ($('#library').hidden) return; e.preventDefault(); $('#drop').classList.add('show'); }));
['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'dragleave' && e.relatedTarget) return; $('#drop').classList.remove('show'); }));
document.addEventListener('drop', (e) => { if (!$('#library').hidden && e.dataTransfer && e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });

/* Tastatur / Fernbedienung */
const KEY = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 21: 'left', 19: 'up', 22: 'right', 20: 'down' };

/** Zurück-Taste (Esc/Backspace, Android-Hardware-Back über akmBack()). */
window.akmBack = function () {
  if (anyPanel()) { closePanels(); focusReader(); return true; }
  if (!$('#reader').hidden) { showLibrary(); return true; }
  location.href = '../index.html'; return true;
};

function onKey(e) {
  document.body.classList.add('kbd');
  const ae = document.activeElement, tag = ae && ae.tagName;
  const inReader = !$('#reader').hidden, inPanel = anyPanel();
  const media = { MediaPlayPause: () => Reader.toggle(), MediaPlay: () => Reader.playing || Reader.toggle(), MediaPause: () => Reader.stop(),
    MediaTrackNext: () => go(1), MediaTrackPrevious: () => go(-1), MediaFastForward: () => go(1), MediaRewind: () => go(-1) }[e.key];
  if (inReader && media) { e.preventDefault(); media(); return; }
  if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || (e.key === 'Backspace' && tag !== 'INPUT' && tag !== 'SELECT')) {
    e.preventDefault(); window.akmBack(); return;
  }
  if (tag === 'SELECT' || (tag === 'INPUT' && ae.type === 'range' && (e.keyCode === 37 || e.keyCode === 39))) return;
  const dir = KEY[e.keyCode];
  // Im Buch: links/rechts = blättern (außer der Fokus liegt in der oberen Leiste)
  if (inReader && !inPanel && dir && (dir === 'left' || dir === 'right') && !(ae && ae.closest && ae.closest('#topbar'))) {
    e.preventDefault(); go(dir === 'right' ? 1 : -1); return;
  }
  if (inReader && !inPanel && (e.key === 'PageDown' || (e.key === ' ' && tag !== 'BUTTON'))) { e.preventDefault(); go(1); return; }
  if (inReader && !inPanel && e.key === 'PageUp') { e.preventDefault(); go(-1); return; }
  if (dir) { e.preventDefault(); moveFocus(dir); return; }
  if (e.keyCode === 23 && ae && ae.click) { e.preventDefault(); ae.click(); }
}
document.addEventListener('keydown', onKey);
document.addEventListener('mousedown', () => document.body.classList.remove('kbd'));

/** Räumliche Fokus-Navigation für die Fernbedienung. */
function moveFocus(dir) {
  const scope = $$('.panel').find((p) => !p.hidden) || (!$('#reader').hidden ? $('#reader') : $('#library'));
  const els = $$('.focusable', scope).filter((el) => el.offsetParent !== null && !el.disabled);
  const ae = document.activeElement;
  if (!els.includes(ae)) { (els[0] || {}).focus?.(); return; }
  const a = ae.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of els) {
    if (el === ae) continue;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const dx = x - ax, dy = y - ay;
    const ok = { left: dx < -4, right: dx > 4, up: dy < -4, down: dy > 4 }[dir]; if (!ok) continue;
    const main = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy);
    const cross = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = main + cross * 2.5;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}

/* Start */
if (/AKMTube-TV|Android TV|AFT[A-Z]|BRAVIA|SmartTV|GoogleTV/i.test(navigator.userAgent)) document.body.classList.add('tv', 'kbd');
window.addEventListener('beforeunload', () => { if (current) DB.putBook(current); });
window.addEventListener('pagehide', () => { if (synth) synth.cancel(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && current) DB.putBook(current).catch(() => {});
  // iOS hält die Sprachausgabe im Hintergrund an – beim Zurückkehren an derselben Stelle weiter
  if (!document.hidden && Reader.playing && Reader.mode === 'tts' && synth && !synth.speaking) { const t = ++Reader.token; Reader.cancelOutput(); Reader.step(t); }
});
renderLibrary().then(() => { if (document.body.classList.contains('tv')) ($('#books .focusable') || $('#addbtn')).focus(); });
