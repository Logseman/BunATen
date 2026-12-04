// Page-context script: the popup's tile options for the Desktop 4K client (/4/). For now
// "Lighten tiles": the faces and the tiles' upper side lighter, as on /3/ (content/tiles.js).
//
// How /4/ draws tiles: not from image sheets. For the window's size it downloads atlases
// (https://cdn.tenhou.net/4/res/9/_obj0_<w>x<h>*.dat, 2/_obj1_*.dat), binary files with an
// index of sprites: one per tile in every place it can be drawn, already in perspective.
// A sprite's id packs kind | slot << 8 | tile << 16 | seat << 24: kind 116 the hand, 107
// the discards, 121 the wall, 110 the calls; tile as on /3/'s sheets (0, 10, 20 the red
// fives, 1-9 man, 11-19 pin, 21-29 sou, 30-33 the winds, 34 White, 35 Green, 36 Red), 37 a
// tile's back, 38 and 39 the shading the tile-back colour tints. Each sprite's pixels are
// zlib-compressed. To draw one, the game (client4_1141.js: Ac.zb) decompresses the blank
// tile of that place (34), then the face drawn over it (an XOR layer, for the other tiles),
// then the shading, and makes the result an ImageData, which it keeps in a canvas.
// This script watches the decompressions (window.Zlib.Inflate: each one reads from a known
// offset of an atlas, which the atlas's own index names) and changes the ImageData made
// right after them, before the game keeps it. Nothing else changes; Off mode and the
// default options leave the tiles as Tenhou serves them.
(() => {
  if (!/^\/4\//.test(location.pathname)) return;
  const LIGHT = 0.5; // as /3/'s LIGHT_FACE: half the way from the face's colour to white

  // The options, from content/bridge.js (as content/tiles.js asks for them). No answer in
  // time: the game's own tiles.
  let opts = null;
  const got = e => {
    let d; try { d = JSON.parse(String(e.detail)); } catch (x) { return; }
    window.removeEventListener('tenhou-i18n-tiles', got); clearTimeout(timer); opts = d;
  };
  const timer = setTimeout(() => { window.removeEventListener('tenhou-i18n-tiles', got); opts = { lighten: false }; }, 8000);
  window.addEventListener('tenhou-i18n-tiles', got);
  window.dispatchEvent(new CustomEvent('tenhou-i18n-tiles-request'));
  const active = () => !!(opts && opts.lighten);

  // An atlas's index: the offset of each sprite's compressed pixels -> its id and size
  // (client4_1141.js: sc.kc). Only the sprite atlases (_obj0, _obj1); the shadows (_sdw0)
  // and the interface images (_res0) are other formats and are left alone.
  const ATLAS = new Set([812278383, 829055599, 845832815, 862610031]);
  const indexes = new WeakMap(); // ArrayBuffer -> Map
  function indexOf(buf) {
    let m = indexes.get(buf);
    if (m) return m;
    m = new Map();
    indexes.set(buf, m);
    try {
      const v = new DataView(buf), magic = v.getUint32(0, true), end = v.getUint32(4, true);
      if (!ATLAS.has(magic)) return m;
      const from = magic === 829055599 || magic === 862610031 ? 24 : 12;
      for (let a = from; a < end; a += 4) {
        const p = v.getUint32(a, true);
        if (p) m.set(p + 20, { id: v.getUint32(p + 8, true), w: v.getInt16(p + 4, true), h: v.getInt16(p + 6, true) });
      }
    } catch (e) { /* not an atlas */ }
    return m;
  }

  // The tile being drawn: set by the decompression of its blank tile (34), then by its face's
  // (0-36) or its back's (37); its ImageData is the next one made, of the blank tile's size.
  let pending = null;
  function seen(u8) {
    if (!active() || !u8 || !u8.buffer) return;
    const s = indexOf(u8.buffer).get(u8.byteOffset);
    if (!s) { if (!(u8.buffer instanceof ArrayBuffer) || !indexes.get(u8.buffer) || !indexes.get(u8.buffer).size) pending = null; return; }
    const tile = (s.id >> 16) & 255;
    if (tile === 34) pending = { id: s.id, tile, w: s.w, h: s.h };
    else if (tile < 37 && pending) pending = Object.assign({}, pending, { id: s.id, tile });
    else if (tile === 37) pending = { id: s.id, tile, w: s.w, h: s.h };
  }
  function wrapInflate(I) {
    if (typeof I !== 'function' || I.tbWrapped) return I;
    const W = function (data, opt) { try { seen(data); } catch (e) { /* the game's own work goes on */ } return new I(data, opt); };
    W.prototype = I.prototype;
    W.tbWrapped = true;
    return W;
  }
  function hookZlib(z) {
    if (!z || typeof z !== 'object' || z.tbHooked) return;
    let inf = wrapInflate(z.Inflate);
    Object.defineProperty(z, 'Inflate', { configurable: true, enumerable: true, get() { return inf; }, set(f) { inf = wrapInflate(f); } });
    Object.defineProperty(z, 'tbHooked', { value: true });
  }
  // The game's zlib library sets window.Zlib, then adds Inflate to it.
  if (window.Zlib) hookZlib(window.Zlib);
  else {
    let z;
    Object.defineProperty(window, 'Zlib', { configurable: true, enumerable: true, get() { return z; }, set(v) { z = v; hookZlib(v); } });
  }

  // Lightening, as on /3/: every light pixel moves up by the same amount (what takes the
  // face's own colour the given part of the way to white), so the dark edges keep their
  // contrast and the tiles stay apart; the drawing's ink and the dark back layer, darker,
  // stay as they are. The face's colour: the tile's lightest pixels, averaged. A tile the game
  // has tinted (a highlight: its face clearly coloured, not near white) is left as it is, so
  // the highlight keeps its strength.
  const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  function lighten(d) {
    let top = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) top = Math.max(top, lum(d, i));
    const base = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && lum(d, i) >= top - 25) { base[0] += d[i]; base[1] += d[i + 1]; base[2] += d[i + 2]; n++; }
    if (!n) return false;
    const face = base.map(v => v / n);
    if (Math.max(...face) - Math.min(...face) > 30) return false;
    const D = face.map(v => (255 - v) * LIGHT);
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const w = Math.max(0, Math.min(1, (lum(d, i) - 110) / 70));
      if (w) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, d[i + k] + D[k] * w);
    }
    return true;
  }
  function change(data, w, h) {
    const p = pending;
    pending = null;
    if (!p || !active() || !data || w !== p.w || h !== p.h || data.length !== w * h * 4) return;
    if (p.tile < 37 && opts.lighten && lighten(data)) {
      const html = document.documentElement;
      html.dataset.tbTiles4 = String((Number(html.dataset.tbTiles4) || 0) + 1); // for checks: tiles changed
    }
  }

  const NativeImageData = window.ImageData;
  if (typeof NativeImageData !== 'function') return;
  const TBImageData = function (a, b, c, d) {
    if (a && typeof a === 'object' && a.length !== undefined && pending) { try { change(a, b, c); } catch (e) { /* drawn as it is */ } }
    return arguments.length > 3 ? new NativeImageData(a, b, c, d) : c === undefined ? new NativeImageData(a, b) : new NativeImageData(a, b, c);
  };
  TBImageData.prototype = NativeImageData.prototype;
  Object.defineProperty(TBImageData, Symbol.hasInstance, { value: o => o instanceof NativeImageData });
  window.ImageData = TBImageData;
})();
