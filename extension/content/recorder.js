// Debug recorder: notes what the translation misses, so it can be fixed, and what
// each screen looks like, so one browser can be compared with another (Chrome is
// the reference; see tools/compare_debug.py).
//
// Off unless "Debug recorder" is ticked in the popup (content/bridge.js passes it
// on, and passes changes on without a reload). While off it does nothing but pass
// canvas and alert() calls straight through.
//
// Runs in the page's context (world: MAIN) before content/hardcoded.js, so its
// canvas and alert() wrappers sit innermost and see the text the player is shown,
// after translation.
//
// What it keeps (in sessionStorage, so a reload in the same tab keeps it):
//   missed    page text still in Japanese, with where it was;
//   canvas    canvas text drawn in Japanese (player names on the plates are expected here);
//   alerts    alert() messages still in Japanese;
//   overflow  text wider or taller than its box;
//   screens   for each screen (named by the ids of what is visible on it), every visible
//             piece of text: where it is, its size relative to the window, how many lines.
// The export adds a font check: which bundled fonts the browser loaded and can use on the
// page and on a canvas, and the fonts the plates and round name were really drawn with.
// A small counter at the bottom left shows the counts (clicks go through it); the popup's
// Export saves it all as JSON (from this page, as a download) and Clear starts afresh.
//
// Players' names and chat belong to them, not to the game, and a report may be posted in
// public: chat is never read, and every name the recorder learns is "[player]" in the export.
// Names are learned as they show: the game's player list (content/history.js, all four seats,
// the player's own too) and any text in an element that holds a name (NAMES: the header's
// username, the player popups, the watch list).
(() => {
  'use strict';
  const CJK = /[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ]/; // kana, kanji, half-width kana (not the icon font's U+E8xx)
  const STORE = 'tb-debug';
  const PANEL = 'tb-debug';
  const SCAN_MS = 1500;
  const LIMITS = { missed: 500, canvas: 300, alerts: 100, overflow: 300, screens: 80, els: 400 };
  // Never read: what players type, the page's own code, BunATen's own game menu and history
  // (content/menu.js), which are in the player's language already, and the chat of private and
  // tournament lobbies (the box with the chat button; content/hardcoded.js moves that button out
  // of it on /3/'s tournament pane).
  const CHAT = 'div:has(> button[name=chatInput]), div:has(> button[name=c60]), #a29 > div:has(> button.tbc-chat) > div';
  const SKIP = `input,textarea,script,style,noscript,[contenteditable],#tb-game-menu,${CHAT}`;
  // Text that belongs to players, not to the game: kept, but marked, so the report
  // can put it apart (content/hardcoded.js leaves these alone on purpose).
  const NAMES = '[class^="popup_un"],[class*=" popup_un"],#iddisp,.tbw-name,.s12';
  const client = (/^\/([34])\//.exec(location.pathname) || [0, '?'])[1];
  // Seat winds next to a player are left in Japanese on purpose (content/hardcoded.js):
  // noted, but as expected.
  const SEAT_WIND = /^[東南西北]$/;
  const SEAT_WIND_CANVAS = /^[東南西北]\s+$/;
  // Same rule as the game: localStorage.lang, else the browser language. Nothing is
  // recorded while the game is in Japanese: there is nothing to translate then.
  function gameLang() {
    let l = null;
    try { l = localStorage.getItem('lang'); } catch (e) { /* storage blocked */ }
    l = String(l || navigator.language || 'ja').split('-')[0];
    return l === 'JP' ? 'ja' : l === 'EN' ? 'en' : l;
  }
  const japanese = gameLang() === 'ja';

  let on = false;
  let rec = null;
  let dirty = false;
  let currentScreen = null;

  const now = () => new Date().toISOString();
  const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
  const norm = s => s.replace(/\s+/g, ' ').trim();

  // ---- players' names: learned as they show, "[player]" in the export
  const names = new Set();
  const learn = n => { n = norm(String(n || '')); if (n.length >= 2 && n !== 'NoName' && names.size < 1000) names.add(n); };
  window.addEventListener('tenhou-i18n-players', e => {
    try { const d = JSON.parse(String(e.detail)); for (const n of d.names || []) learn(n); for (const [n] of d.map || []) learn(n); } catch (x) { /* not ours */ }
  });
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // every string in the report, values and keys, with each name (the longest first) replaced
  function redact(v) {
    if (!names.size) return v;
    const re = new RegExp([...names].sort((a, b) => b.length - a.length).map(escape).join('|'), 'g');
    const r = x => (typeof x === 'string' ? x.replace(re, '[player]')
      : Array.isArray(x) ? x.map(r)
        : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k.replace(re, '[player]'), r(y)])) : x);
    return r(v);
  }

  function blank() {
    return { format: 1, started: now(), missed: [], canvas: [], alerts: [], overflow: [], screens: {} };
  }
  function load() {
    try { rec = JSON.parse(sessionStorage.getItem(STORE)) || null; } catch (e) { rec = null; }
    if (!rec || rec.format !== 1) rec = blank();
  }
  function save() {
    if (!dirty) return;
    dirty = false;
    try { sessionStorage.setItem(STORE, JSON.stringify(rec)); } catch (e) { /* full: the export still has it */ }
  }
  // One entry per (key), counted; capped so a long session stays small.
  function note(list, key, make) {
    key = client + '|' + key; // /3/ and /4/ share the tab's storage
    const arr = rec[list];
    let e = arr.find(x => x.key === key);
    if (!e) {
      if (arr.length >= LIMITS[list]) return;
      e = Object.assign({ key, n: 0, first: now(), client: '/' + client + '/', screen: currentScreen && currentScreen.key }, make());
      arr.push(e);
    }
    e.n++;
    dirty = true;
  }

  // ---- canvas and alert(): innermost wrappers (content/hardcoded.js wraps these after us)
  const C2D = globalThis.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  // the browser's own font setter and measureText, kept before content/hardcoded.js wraps them
  // (its setter puts the bundled fonts in front of any font): for the font check in the export
  const nativeFont = C2D && Object.getOwnPropertyDescriptor(C2D, 'font');
  const nativeMeasure = C2D && C2D.measureText;
  // The fonts some table text is really drawn with (plates, round name), whatever was asked
  // for: a font missing in one browser shows up here. Kept per text, the latest font.
  const DRAWN = /^(Dan \d+|Sin R\.?|Este|Sur|Oeste|Norte)\s*$/;
  const drawnFonts = new Map();
  if (C2D) {
    for (const fn of ['fillText', 'strokeText']) {
      const orig = C2D[fn];
      C2D[fn] = function (text, ...rest) {
        if (on && typeof text === 'string' && drawnFonts.size < 40 && DRAWN.test(text)) {
          const c = this.canvas;
          drawnFonts.set(`${c && c.style && c.style.marginTop ? 'centre' : 'table'}|${text.trim()}`, String(this.font));
        }
        if (on && typeof text === 'string' && CJK.test(text)) {
          const c = this.canvas;
          // the table centre is its own small canvas, placed with margins (see content/hardcoded.js)
          const where = c && c.style && c.style.marginTop ? 'centre' : 'table';
          note('canvas', `${where}|${text}`, () => ({ text, where, font: String(this.font), expected: SEAT_WIND_CANVAS.test(text) ? 'seat wind' : undefined }));
        }
        return orig.call(this, text, ...rest);
      };
    }
  }
  const origAlert = globalThis.alert;
  globalThis.alert = function (msg) {
    if (on && typeof msg === 'string' && CJK.test(msg)) note('alerts', msg, () => ({ text: clip(msg, 300) }));
    return origAlert.call(this, msg);
  };

  // ---- where an element is: from the nearest ancestor with an id, by child position
  const GOOD_ID = /^[A-Za-z][\w-]{0,23}$/;
  const goodId = id => GOOD_ID.test(id) && !/\d{4}/.test(id) && id !== PANEL;
  function path(el) {
    const parts = [];
    for (let e = el, depth = 0; e && e.nodeType === 1 && depth < 10; e = e.parentElement, depth++) {
      if (e.id && goodId(e.id)) { parts.unshift('#' + e.id); return parts.join('>'); }
      const p = e.parentElement;
      if (!p) { parts.unshift(e.tagName.toLowerCase()); break; }
      parts.unshift(`${e.tagName.toLowerCase()}:${[...p.children].indexOf(e) + 1}`);
    }
    return parts.join('>');
  }

  // ---- visibility, cached for one scan
  let styles = new Map();
  const style = el => { let s = styles.get(el); if (!s) { s = getComputedStyle(el); styles.set(el, s); } return s; };
  function visible(el) {
    if (!el.getClientRects().length) return false;
    const s = style(el);
    return s.visibility !== 'hidden' && s.opacity !== '0';
  }
  // the box the text is laid out in: the nearest ancestor that isn't inline
  function box(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const d = style(e).display;
      if (d !== 'inline' && d !== 'contents') return e;
    }
    return null;
  }

  // ---- screens: named by the ids of what is visible (the same in every browser)
  function screenOf() {
    const ids = new Set();
    for (const el of document.querySelectorAll('[id]')) {
      if (!goodId(el.id) || el.closest('#' + PANEL) || el.closest('#tb-game-menu')) continue; // not the game's
      // checked tabs are hidden radios: name them by what is checked
      if (el.matches('input[type=radio]')) { if (el.checked && /^(tg|ug)\d/.test(el.name)) ids.add('tab=' + el.id); continue; }
      if (visible(el)) ids.add(el.id);
    }
    if ([...document.querySelectorAll('canvas')].some(visible)) ids.add('canvas');
    const list = [...ids].sort();
    let h = 5381;
    for (const ch of list.join(',')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
    const heading = document.querySelector('.tb-heading');
    const label = `/${client}/ ` + list.filter(i => !/^lnn\d$/.test(i)).slice(0, 8).join(' ') +
      (heading && visible(heading) ? ` "${clip(norm(heading.textContent), 40)}"` : '');
    return { key: `${client}-${h.toString(36)}`, ids: list, label };
  }

  function scan() {
    if (!on || !document.body) return;
    styles = new Map();
    const scr = screenOf();
    // a screen is recorded once it has stayed the same for two scans (not mid-change)
    const settled = currentScreen && currentScreen.key === scr.key;
    currentScreen = scr;
    const vw = window.innerWidth || 1;
    const boxes = new Map(); // box -> its text nodes
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const v = n.nodeValue;
      if (!v || !v.trim()) continue;
      const p = n.parentElement;
      if (!p || p.closest(SKIP) || p.closest('#' + PANEL) || !visible(p)) continue;
      const name = !!p.closest(NAMES);
      if (name) learn(v);
      if (CJK.test(v)) {
        const where = path(p), text = clip(norm(v), 160);
        note('missed', `${where}|${text}`, () => ({ text, where, name, expected: SEAT_WIND.test(text) ? 'seat wind' : undefined }));
      }
      const b = box(p);
      if (b) { if (!boxes.has(b)) boxes.set(b, []); boxes.get(b).push(n); }
    }
    const scrRec = settled && (rec.screens[scr.key] || (Object.keys(rec.screens).length < LIMITS.screens &&
      (rec.screens[scr.key] = { label: scr.label, ids: scr.ids, client: '/' + client + '/', first: now(), els: {} })));
    const range = document.createRange();
    for (const [b, texts] of boxes) {
      const s = style(b), r = b.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const where = path(b), text = clip(norm(b.innerText || b.textContent || ''), 200);
      // overflow: where the text itself is drawn, past the inside of its box (scrollers and
      // cut-with-ellipsis aside). Not scrollWidth/Height: they also count the padding of a
      // link inside the box and positioned children, which the player doesn't see as overflow.
      let u = null;
      for (const t of texts) {
        range.selectNodeContents(t);
        const q = range.getBoundingClientRect();
        if (!q.width && !q.height) continue;
        u = u ? { l: Math.min(u.l, q.left), t: Math.min(u.t, q.top), r: Math.max(u.r, q.right), b: Math.max(u.b, q.bottom) }
          : { l: q.left, t: q.top, r: q.right, b: q.bottom };
      }
      // Both as drawn on screen (the /4/ table rotates and scales its plates and scores), the
      // box with its border: text in a box's padding is still inside it for the player.
      const dw = u ? Math.round(Math.max(0, r.left - u.l) + Math.max(0, u.r - r.right)) : 0;
      const dh = u ? Math.round(Math.max(0, r.top - u.t) + Math.max(0, u.b - r.bottom)) : 0;
      const scrolls = /auto|scroll/.test(s.overflowX + s.overflowY);
      // taller: by half a line or more. A glyph box is taller than a tight line height
      // (Noto's ascent and descent), which is not overflow; a wrapped line is a whole line.
      // Turned or scaled, either way can be the line's height.
      const lh0 = (parseFloat(s.lineHeight) || (parseFloat(s.fontSize) || 16) * 1.2) * (r.height / (b.offsetHeight || r.height));
      const turned = Math.abs(r.width - b.offsetWidth) > 1 || Math.abs(r.height - b.offsetHeight) > 1;
      // at least 6px: the Noto CJK letters stand up to 5px past a small, tight line box (T4's
      // smallest plate names) without looking wrong; a wrapped line is far taller
      const slack = Math.max(6, lh0 * 0.5);
      const over = b.clientWidth > 0 && !scrolls && s.textOverflow !== 'ellipsis' &&
        (turned ? dw > slack || dh > slack : dw > 2 || dh > slack);
      if (over) {
        const clipped = /hidden|clip/.test(s.overflowX + s.overflowY);
        note('overflow', `${where}|${text}`, () => ({ text: clip(text, 120), where, dw, dh, clipped }));
      }
      if (scrRec && Object.keys(scrRec.els).length < LIMITS.els) {
        const fs = parseFloat(s.fontSize) || 16;
        const lh = parseFloat(s.lineHeight) || fs * 1.2;
        const round = x => Math.round(x * 1000) / 1000;
        scrRec.els[where] = {
          text, x: round(r.left / vw), y: round(r.top / vw), w: round(r.width / vw), h: round(r.height / vw),
          fs: round(fs / vw), lines: Math.max(1, Math.round(b.clientHeight / lh) || 1), over,
        };
        dirty = true;
      }
    }
    save();
    paint();
  }

  // ---- the panel
  let panel = null;
  function paint() {
    if (!on) { if (panel) panel.remove(); panel = null; return; }
    if (!document.body) return;
    if (!panel || !panel.isConnected) {
      panel = document.createElement('div');
      panel.id = PANEL;
      // Only a counter, and clicks go through it to the game: Export and Clear are in the popup.
      panel.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:2147483647;padding:1px 6px;' +
        'background:rgba(20,20,24,.7);color:#eee;font:10px/1.4 system-ui,sans-serif;border-radius:4px;' +
        'white-space:nowrap;pointer-events:none;user-select:none';
      panel.innerHTML = '<b>TB debug</b> <span data-c></span>';
      document.body.appendChild(panel);
    }
    const missed = rec.missed.filter(m => !m.name && !m.expected).length;
    panel.querySelector('[data-c]').textContent =
      `· ${missed} missed · ${rec.canvas.length} canvas · ${rec.overflow.length} overflow · ${Object.keys(rec.screens).length} screens`;
  }

  function browserName() {
    const ua = navigator.userAgent;
    if (/Firefox\//.test(ua)) return 'firefox';
    if (/Edg\//.test(ua)) return 'edge';
    if (/Chrome\//.test(ua)) return 'chrome';
    if (/Safari\//.test(ua)) return 'safari';
    return 'other';
  }
  let info = {};
  // Which of the bundled fonts the browser can actually use, on the page and on a canvas: a
  // font is usable when text set in it measures differently from the fallback alone.
  const FAMILIES = ['TB Noto Sans', 'TB Noto Sans JP', 'TB Noto Serif', 'TB Noto Sans Kai', 'TB Noto Serif Kai'];
  function fontCheck() {
    const sample = 'Dan 2 · Sin R. · Este 1 · 0123456789';
    const out = { faces: [], canvas: {}, page: {}, checked: {}, drawn: Object.fromEntries(drawnFonts) };
    try {
      out.faces = [...document.fonts].filter(f => /TB /.test(f.family)).map(f => `${f.family.replace(/"/g, '')} ${f.weight} ${f.status}`);
      for (const f of FAMILIES) out.checked[f] = document.fonts.check(`16px "${f}"`);
    } catch (e) { out.faces = [String(e)]; }
    try {
      const ctx = document.createElement('canvas').getContext('2d');
      const width = font => { nativeFont.set.call(ctx, font); return nativeMeasure.call(ctx, sample).width; };
      for (const fb of ['monospace']) { const base = width(`32px ${fb}`); for (const f of FAMILIES) out.canvas[f] = Math.abs(width(`32px "${f}", ${fb}`) - base) > 0.5; }
    } catch (e) { out.canvas.error = String(e); }
    try {
      const span = document.createElement('span');
      span.style.cssText = 'position:absolute;left:-9999px;top:0;font-size:32px;white-space:nowrap;visibility:hidden';
      span.textContent = sample;
      document.body.appendChild(span);
      span.style.setProperty('font-family', 'monospace', 'important');
      const base = span.getBoundingClientRect().width;
      for (const f of FAMILIES) { span.style.setProperty('font-family', `"${f}", monospace`, 'important'); out.page[f] = Math.abs(span.getBoundingClientRect().width - base) > 0.5; }
      span.remove();
    } catch (e) { out.page.error = String(e); }
    return out;
  }

  function exportJson() {
    let lang = null;
    try { lang = localStorage.getItem('lang'); } catch (e) { /* storage blocked */ }
    const out = Object.assign({}, redact(rec), {
      exported: now(), browser: browserName(), userAgent: navigator.userAgent,
      clients: [...new Set(Object.values(rec.screens).map(x => x.client).concat(['/' + client + '/']))].sort(),
      lang: lang || navigator.language, mode: info.mode, version: info.version, fonts: fontCheck(),
      viewport: [window.innerWidth, window.innerHeight],
    });
    const stamp = out.exported.slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
    a.download = `tenhou-debug-${out.browser}-t${client}-${String(out.lang).split('-')[0]}-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // ---- on / off, from the popup through content/bridge.js
  let timer = null;
  function setOn(v) {
    if (japanese) v = false;
    if (v === on) return;
    on = v;
    if (on) {
      load();
      window.dispatchEvent(new CustomEvent('tenhou-i18n-players-request')); // the names of the game in progress
      if (!timer) timer = setInterval(scan, SCAN_MS);
      scan();
    } else {
      clearInterval(timer);
      timer = null;
      save();
      paint();
    }
  }
  function read(detail) {
    let d;
    try { d = JSON.parse(String(detail)); } catch (e) { return; }
    if (!d) return;
    if (d.mode) info.mode = String(d.mode);
    if (d.version) info.version = String(d.version);
    if ('debug' in d) setOn(!!d.debug);
  }
  // Export and Clear, from the popup through content/bridge.js
  window.addEventListener('tenhou-i18n-debug-export', () => { if (rec) exportJson(); });
  window.addEventListener('tenhou-i18n-debug-clear', () => { rec = blank(); dirty = true; save(); paint(); });
  window.addEventListener('tenhou-i18n-mode', e => read(e.detail));
  window.addEventListener('tenhou-i18n-debug', e => read(e.detail));
  window.addEventListener('pagehide', save);
})();
