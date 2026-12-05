// Page-context script: "Hide names" (the game menu, content/menu.js). The other players' names
// are shown as their seat as seen from the player's own: Shimocha (right), Toimen (across),
// Kamicha (left); 下家, 対面, 上家 in Japanese. For streaming, or screenshots to share.
//
// The names and their seats come from content/history.js ('tenhou-i18n-players', from the
// game's UN message, which comes before the game draws the names). Wherever the game shows one
// of those names as a word of its own (the whole text, or next to a space or a punctuation mark:
// ": name 7900", "Against:name"), the seat takes its place:
//   - page text (the /4/ plates, the results, the end of the game, the replays' lists): the
//     name comes back when the option is switched off (unless the game has changed that text
//     since);
//   - canvas text (the /3/ plates): fillText, strokeText and measureText, so the game lays out
//     the seat as it would the name. This script comes after content/hardcoded.js, so its
//     wrappers run first. On a switch the game is asked to draw again (a resize event).
// A name inside a longer word is left alone; a name that is also one of the game's words
// ("Ron") would be replaced there too. Switched on and off with 'tenhou-i18n-anon' ({ on }),
// without a reload. Back in the lobby ('tenhou-i18n-players-forget', from content/menu.js) the
// names come back and are forgotten: the next game sends its own.
(() => {
  'use strict';
  if (!/^\/[34]\//.test(location.pathname)) return;
  let on = false;
  let seats = new Map(); // name -> seat
  let names = null; // the names as a regular expression: each a whole word, the longest first

  // A name as a word of its own: at the start or end of the text, or next to a space or a
  // punctuation mark the game puts around names (": name 7900", "Against:name", "(name)").
  const EDGE = '\\s:：,，、。()（）\\[\\]「」·';
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const swap = s => {
    if (!on || !names || typeof s !== 'string' || !s) return s;
    return s.replace(names, n => seats.get(n) || n);
  };

  // ---- canvas text
  const P = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  if (P) {
    for (const f of ['fillText', 'strokeText', 'measureText']) {
      const orig = P[f];
      if (typeof orig !== 'function') continue;
      P[f] = function (text, ...rest) { return orig.call(this, swap(text), ...rest); };
    }
  }

  // ---- page text
  const changed = new Map(); // text node -> [the game's text, the text shown]
  const SKIP = 'script,style,textarea,input,#tb-game-menu';
  function visit(n) {
    if (n.nodeType !== Node.TEXT_NODE || !n.parentElement || n.parentElement.closest(SKIP)) return;
    const v = n.nodeValue, s = swap(v);
    if (s !== v) { changed.set(n, [v, s]); n.nodeValue = s; }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { visit(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) visit(n);
  }
  function apply() {
    if (on) walk(document.body);
    else {
      for (const [n, [game, shown]] of changed) if (n.nodeValue === shown) n.nodeValue = game;
      changed.clear();
    }
    // the canvas: the game draws its plates again when the window changes size
    window.dispatchEvent(new Event('resize'));
  }
  new MutationObserver(records => {
    if (!on || !seats.size) return;
    for (const r of records) {
      if (r.type === 'characterData') visit(r.target);
      else for (const n of r.addedNodes) walk(n);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });

  window.addEventListener('tenhou-i18n-players', e => {
    let d; try { d = JSON.parse(String(e.detail)); } catch (x) { return; }
    if (!Array.isArray(d.map)) return;
    seats = new Map(d.map.filter(([n, s]) => typeof n === 'string' && n && typeof s === 'string'));
    const list = [...seats.keys()].sort((a, b) => b.length - a.length).map(escape);
    names = list.length ? new RegExp(`(?<=^|[${EDGE}])(?:${list.join('|')})(?=$|[${EDGE}])`, 'g') : null;
    if (on) apply();
  });
  // the game left for the lobby (content/menu.js): its names are shown again, and forgotten
  window.addEventListener('tenhou-i18n-players-forget', () => {
    if (!seats.size) return;
    const was = on;
    on = false; apply(); on = was;
    seats = new Map(); names = null;
  });
  window.addEventListener('tenhou-i18n-anon', e => {
    let v; try { v = !!JSON.parse(String(e.detail)).on; } catch (x) { return; }
    if (v === on) return;
    on = v;
    if (seats.size) apply();
  });
  window.dispatchEvent(new CustomEvent('tenhou-i18n-players-request'));
})();
