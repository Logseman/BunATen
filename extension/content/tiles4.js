// Page-context script: the popup's tile options for the Desktop 4K client (/4/), as on /3/
// (content/tiles.js): "Faces: MJ" (tiles/mj/*.svg, drawn onto each tile's face in
// perspective), "Backs" (a picture, tiles/backs/*.png, on the face-down tiles' backs, and the
// tiles' back layer in the picture's colour), "Lighten tiles" (the faces and the tiles'
// upper side lighter) and "Numbers on tiles" (1-9, E S W N in a square in the face's top
// right corner, cleared of the drawing).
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
// right after them, before the game keeps it. For MJ faces it also empties the face's XOR
// layer as it is decompressed (its palette made all zeros: the blank tile stays blank), and
// draws the MJ face into the ImageData instead. For a picture back it composes the shading
// layer again in the picture's colour, and draws the picture onto the face-down tiles' backs.
// Nothing else changes; Off mode and the
// default options leave the tiles as Tenhou serves them.
(() => {
  if (!/^\/4\//.test(location.pathname)) return;
  const LIGHT = 0.5; // as /3/'s LIGHT_FACE: half the way from the face's colour to white
  const FACE_BOX = [0.06, 0.94, 0.03, 0.97]; // where an MJ face goes on the face's flat area: left, right, top, bottom (0-1)
  const SRC_W = 150, SRC_H = 190; // the MJ faces' size as rasterized (twice the set's own)
  const SS = 3; // samples per pixel, each way, as they are warped
  const BACK_W = 240, BACK_H = 272; // the back's picture as rasterized (the size it is made for)
  // The numbers' square, as on /3/: a side of 0.24 of the face's height, in its top right
  // corner; in the face's own square (u across, v down, 0-1). Faces are 0.85 as wide as high.
  const NUM_SIZE = 0.24, NUM_PAD = 0.015, FACE_ASPECT = 0.85;
  const NUM_BOX = [1 - NUM_PAD - NUM_SIZE / FACE_ASPECT, 1 - NUM_PAD, NUM_PAD, NUM_PAD + NUM_SIZE];
  const NUM_INK = '#1e1e1e', NUM_RED = '#9c0000', GLYPH = 96; // the numbers as rasterized: GLYPH x GLYPH
  // the index per tile: 1-9 (the red fives in red), E S W N on the winds; none on the dragons
  const INDEX = {};
  for (let k = 0; k < 3; k++) { INDEX[10 * k] = { text: '5', red: true }; for (let n = 1; n <= 9; n++) INDEX[10 * k + n] = { text: String(n), red: false }; }
  'ESWN'.split('').forEach((t, k) => { INDEX[30 + k] = { text: t, red: false }; });
  // Tenhou's tile numbers -> the MJ set's names (34, White: Tenhou's own blank tile)
  const FACE_NAME = { 0: '5Man-Aka', 10: '5Pin-Aka', 20: '5Sou-Aka', 30: 'Ton', 31: 'Nan', 32: 'Sha', 33: 'Pei', 35: 'Hatsu', 36: 'Chun' };
  ['Man', 'Pin', 'Sou'].forEach((suit, k) => { for (let n = 1; n <= 9; n++) FACE_NAME[10 * k + n] = n + suit; });

  // The options, from content/bridge.js (as content/tiles.js asks for them). No answer in
  // time: the game's own tiles.
  let opts = null;
  const got = e => {
    let d; try { d = JSON.parse(String(e.detail)); } catch (x) { return; }
    window.removeEventListener('tenhou-i18n-tiles', got); clearTimeout(timer); opts = d;
    if (d.tiles === 'mj') loadFaces(d.faces || {});
    if (d.back && d.back.image) loadBack(d.back.image);
    if (d.numbers) loadGlyphs(d.numberFont);
  };
  const timer = setTimeout(() => { window.removeEventListener('tenhou-i18n-tiles', got); opts = { tiles: 'stock', lighten: false }; }, 8000);
  window.addEventListener('tenhou-i18n-tiles', got);
  window.dispatchEvent(new CustomEvent('tenhou-i18n-tiles-request'));
  const mj = () => !!(opts && opts.tiles === 'mj');
  const numbers = () => !!(opts && opts.numbers);
  const active = () => !!(opts && (opts.lighten || opts.tiles === 'mj' || opts.back || opts.numbers));

  // The MJ faces, rasterized once (tile number -> RGBA pixels). A tile drawn before its face
  // is ready keeps Tenhou's.
  const faces = new Map();
  function loadFaces(svgs) {
    for (const [t, name] of Object.entries(FACE_NAME)) {
      let svg = svgs[name];
      if (!svg) continue;
      svg = svg.replace(/<svg\b([^>]*)>/, (m, a) => /\swidth=/.test(a) ? m : `<svg${a} width="75" height="95">`); // a viewBox alone: the set's size
      const img = new Image();
      img.onload = () => {
        try {
          const cv = document.createElement('canvas');
          cv.width = SRC_W; cv.height = SRC_H;
          const g = cv.getContext('2d');
          g.drawImage(img, 0, 0, SRC_W, SRC_H);
          faces.set(Number(t), g.getImageData(0, 0, SRC_W, SRC_H).data);
        } catch (e) { /* this face stays Tenhou's */ }
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
  }

  // An atlas's index: the offset of each sprite's compressed pixels -> its record: id, place
  // and size, where its data is (client4_1141.js: sc.kc). Only the sprite atlases (_obj0,
  // _obj1); the shadows (_sdw0) and the interface images (_res0) are other formats and are
  // left alone. The blank tiles (34) are in _obj1, the faces in _obj0.
  const ATLAS = new Set([812278383, 829055599, 845832815, 862610031]);
  const indexes = new WeakMap(); // ArrayBuffer -> { at: offset -> record, byId: id -> record }
  function indexOf(buf) {
    let m = indexes.get(buf);
    if (m) return m;
    m = { at: new Map(), byId: new Map() };
    indexes.set(buf, m);
    try {
      const v = new DataView(buf), magic = v.getUint32(0, true), end = v.getUint32(4, true);
      if (!ATLAS.has(magic)) return m;
      const from = magic === 829055599 || magic === 862610031 ? 24 : 12;
      for (let a = from; a < end; a += 4) {
        const p = v.getUint32(a, true);
        if (!p) continue;
        const r = { buf, id: v.getUint32(p + 8, true), x: v.getInt16(p, true), y: v.getInt16(p + 2, true), w: v.getInt16(p + 4, true), h: v.getInt16(p + 6, true), at: p + 20, size: v.getUint32(p + 16, true) };
        m.at.set(r.at, r);
        m.byId.set(r.id, r);
      }
    } catch (e) { /* not an atlas */ }
    return m;
  }

  // The numbers, rasterized once each (tile number -> RGBA pixels, GLYPH x GLYPH), in the
  // bundled Noto Sans (fonts/latin.woff2) as on /3/, once it has loaded.
  const glyphs = new Map();
  function loadGlyphs(font) {
    const ready = font
      ? new FontFace('TB Tile Index', `url("${font}")`, { weight: '400 700' }).load().then(f => { document.fonts.add(f); }).catch(() => {})
      : Promise.resolve();
    ready.then(() => {
      const made = new Map(); // text + colour -> pixels
      for (const [t, idx] of Object.entries(INDEX)) {
        const key = idx.text + idx.red;
        if (!made.has(key)) {
          const cv = document.createElement('canvas');
          cv.width = cv.height = GLYPH;
          const g = cv.getContext('2d');
          g.font = `700 ${Math.round(GLYPH * 0.92)}px "TB Tile Index", "Noto Sans", sans-serif`;
          g.textAlign = 'center'; g.textBaseline = 'alphabetic';
          const m = g.measureText(idx.text);
          const asc = m.actualBoundingBoxAscent || GLYPH * 0.66, desc = m.actualBoundingBoxDescent || 0;
          g.fillStyle = idx.red ? NUM_RED : NUM_INK;
          g.fillText(idx.text, GLYPH / 2, GLYPH / 2 + (asc - desc) / 2);
          made.set(key, g.getImageData(0, 0, GLYPH, GLYPH).data);
        }
        glyphs.set(Number(t), made.get(key));
      }
    }).catch(() => { /* no numbers */ });
  }

  // The back's picture (RGBA pixels) and its colour (the edges' average, as on /3/), once loaded.
  let back = null;
  function loadBack(src) {
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = BACK_W; cv.height = BACK_H;
        const g = cv.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, BACK_W, BACK_H);
        const d = g.getImageData(0, 0, BACK_W, BACK_H).data, sum = [0, 0, 0];
        let n = 0;
        for (let y = Math.floor(BACK_H * 0.3); y < BACK_H * 0.7; y++) for (const x of [Math.floor(BACK_W * 0.06), Math.floor(BACK_W * 0.94)]) {
          const i = (y * BACK_W + x) * 4;
          for (let k = 0; k < 3; k++) sum[k] += d[i + k];
          n++;
        }
        back = { data: d, colour: sum.map(v => v / n) };
      } catch (e) { /* Tenhou's backs */ }
    };
    img.src = src;
  }

  // The tile being drawn: set by the decompression of its blank tile (34), then by its face's
  // (0-36) or its back's (37), then its shading's (38, 39: the back layer the tile-back colour
  // tints); its ImageData is the next one made, of the blank tile's size. Returns true for a face to empty (MJ: its place's geometry is known and its face ready).
  let pending = null;
  function seen(u8) {
    if (!active() || !u8 || !u8.buffer) return false;
    const s = indexOf(u8.buffer).at.get(u8.byteOffset);
    if (!s) { if (!(u8.buffer instanceof ArrayBuffer) || !indexes.get(u8.buffer) || !indexes.get(u8.buffer).at.size) pending = null; return false; }
    const tile = (s.id >> 16) & 255;
    if (tile === 34) pending = { id: s.id, tile, w: s.w, h: s.h, body: s };
    else if (tile < 37 && pending) {
      pending = Object.assign({}, pending, { id: s.id, tile, geo: null, mj: false });
      const wantMj = mj() && faces.has(tile), wantNumber = numbers() && glyphs.has(tile);
      if ((wantMj || wantNumber) && pending.body) {
        pending.geo = geometry(pending.body, s);
        pending.mj = wantMj && !!pending.geo;
        return pending.mj;
      }
    } else if (tile === 37) pending = { id: s.id, tile, w: s.w, h: s.h, body: s };
    else if ((tile === 38 || tile === 39) && pending) pending.shading = s;
    return false;
  }
  let Native = null; // the game's own Inflate, for this script's decompressions
  const inflate = r => new Native(new Uint8Array(r.buf, r.at, r.size)).decompress();
  function wrapInflate(I) {
    if (typeof I !== 'function' || I.tbWrapped) return I;
    Native = I;
    const W = function (data, opt) {
      let empty = false;
      try { empty = seen(data); } catch (e) { /* the game's own work goes on */ }
      const inst = new I(data, opt);
      if (empty) {
        // the face's XOR layer: a palette of n colours (byte 0, then 4 bytes each), then a
        // palette index per pixel; all colours 0, it changes nothing
        const dec = inst.decompress;
        inst.decompress = function () {
          const d = dec.apply(this, arguments);
          try { d.fill(0, 1, 1 + 4 * d[0]); } catch (e) { /* drawn as it is */ }
          return d;
        };
      }
      return inst;
    };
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

  const GRAD = 3, SPAN = 30, OPEN = 2;
  // A flat area of a sprite (values V, where ok): grown from the most common value (hist: per
  // value, where ok), from its middle, across neighbours that change little, up to the bevels.
  // Then opened (shrunk by OPEN pixels and grown back): where a bevel changes gently, the area
  // can leak along it in a thin line, and one such pixel would set a corner. The corners: the
  // area's extremes along the diagonals (least x+y, most x-y, most x+y, least x-y: top left,
  // top right, bottom right, bottom left as drawn). Too small an area: null.
  function flatArea(V, ok, hist, w, h) {
    const n = w * h;
    let mode = 0;
    for (let v = 1; v < 256; v++) if (hist[v] > hist[mode]) mode = v;
    if (!hist[mode]) return null;
    let sx = 0, sy = 0, sn = 0;
    for (let p = 0; p < n; p++) if (ok[p] && Math.abs(V[p] - mode) <= 2) { sx += p % w; sy += (p / w) | 0; sn++; }
    sx /= sn; sy /= sn;
    let seed = -1, best = Infinity;
    for (let p = 0; p < n; p++) if (ok[p] && Math.abs(V[p] - mode) <= 2) { const e = (p % w - sx) ** 2 + ((p / w | 0) - sy) ** 2; if (e < best) { best = e; seed = p; } }
    const inside = new Uint8Array(n), stack = [seed];
    inside[seed] = 1;
    let count = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = p / w | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q < 0 || inside[q] || !ok[q] || Math.abs(V[q] - V[p]) > GRAD || Math.abs(V[q] - mode) > SPAN) continue;
        inside[q] = 1; count++; stack.push(q);
      }
    }
    if (count < n * 0.15) return null;
    const opened = open(inside, w, h);
    const ext = [[Infinity], [-Infinity], [-Infinity], [Infinity]];
    for (let p = 0; p < n; p++) if (opened[p]) {
      const x = p % w + 0.5, y = (p / w | 0) + 0.5;
      if (x + y < ext[0][0]) ext[0] = [x + y, x - 0.5, y - 0.5];
      if (x - y > ext[1][0]) ext[1] = [x - y, x + 0.5, y - 0.5];
      if (x + y > ext[2][0]) ext[2] = [x + y, x + 0.5, y + 0.5];
      if (x - y < ext[3][0]) ext[3] = [x - y, x - 0.5, y + 0.5];
    }
    if (!isFinite(ext[0][0])) return null;
    return { quad: ext.map(e => [e[1], e[2]]), mode, inside };
  }
  // A mask opened: shrunk by OPEN pixels (all neighbours within OPEN steps inside), grown back.
  function open(m, w, h) {
    const near = [];
    for (let dy = -OPEN; dy <= OPEN; dy++) for (let dx = -OPEN; dx <= OPEN; dx++) if (Math.abs(dx) + Math.abs(dy) <= OPEN) near.push([dx, dy]);
    const core = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      let all = 1;
      for (const [dx, dy] of near) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h || !m[Y * w + X]) { all = 0; break; } }
      core[y * w + x] = all;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!core[y * w + x]) continue;
      for (const [dx, dy] of near) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = 1; }
    }
    return out;
  }
  // MJ faces. Where a tile's face is, per place (the blank tile of a hand, discard, call or
  // wall position, of one seat): its flat area, grown from the blank tile's most common light
  // shade across neighbours whose brightness changes little (the face's own gradient), up to
  // the bevels; its corners, the area's extremes along the diagonals. Which way the tile is
  // turned: from Tenhou's 1 Man there, the black 一 above the red 萬. Kept per blank tile.
  const geometries = new WeakMap(); // blank tile's record -> { P, shade } | null
  function geometry(body, face) {
    if (geometries.has(body)) return geometries.get(body);
    let g = null;
    try { g = measure(body, face); } catch (e) { /* Tenhou's face */ }
    geometries.set(body, g);
    return g;
  }
  function measure(body, face) {
    const { w, h } = body, n = w * h;
    const raw = inflate(body);
    if (raw.length < n * 4) return null;
    const c = new Uint8ClampedArray(n * 4); // as the game composes it: RGBA
    for (let i = 0; i < n * 4; i += 4) { c[i] = raw[i + 2]; c[i + 1] = raw[i + 1]; c[i + 2] = raw[i]; c[i + 3] = raw[i + 3]; }
    const L = new Float32Array(n), ok = new Uint8Array(n), hist = new Uint32Array(256);
    for (let p = 0; p < n; p++) { L[p] = lum(c, p * 4); if (c[p * 4 + 3] > 200 && L[p] > 150) { ok[p] = 1; hist[Math.round(L[p])]++; } }
    const area = flatArea(L, ok, hist, w, h);
    if (!area) return null;
    const { quad, mode, inside } = area;
    // Tenhou's 1 Man at this place: the blank tile with its XOR layer
    const id1 = (face.id & 0xFF00FFFF | 1 << 16) >>> 0;
    const r1 = indexOf(face.buf).byId.get(id1) || indexOf(body.buf).byId.get(id1);
    if (!r1) return null;
    const d = inflate(r1), k = d[0], ox = r1.x - body.x, oy = r1.y - body.y;
    if (ox < 0 || oy < 0 || ox + r1.w > w || oy + r1.h > h || d.length < r1.w * r1.h + 4 * k + 1) return null;
    let rx = 0, ry = 0, rn = 0, kx = 0, ky = 0, kn = 0;
    for (let y = 0; y < r1.h; y++) for (let x = 0; x < r1.w; x++) {
      const q = d[y * r1.w + x + 4 * k + 1];
      if (!q) continue;
      const i = 4 * ((oy + y) * w + ox + x);
      const R = c[i] ^ d[4 * q + 3], G = c[i + 1] ^ d[4 * q + 2], B = c[i + 2] ^ d[4 * q + 1];
      if (R > G + 60 && R > B + 60) { rx += ox + x; ry += oy + y; rn++; }
      else if (0.299 * R + 0.587 * G + 0.114 * B < 90 && !(R > G + 30)) { kx += ox + x; ky += oy + y; kn++; }
    }
    if (!rn || !kn) return null;
    const ux = kx / kn - rx / rn, uy = ky / kn - ry / rn; // towards the tile's top
    const cx = quad.reduce((a, q) => a + q[0], 0) / 4, cy = quad.reduce((a, q) => a + q[1], 0) / 4;
    let top = 0, most = -Infinity;
    for (let r = 0; r < 4; r++) {
      const a = quad[r], b = quad[(r + 1) % 4], v = ((a[0] + b[0]) / 2 - cx) * ux + ((a[1] + b[1]) / 2 - cy) * uy;
      if (v > most) { most = v; top = r; }
    }
    const P = [0, 1, 2, 3].map(j => quad[(j + top) % 4]); // the tile's own top left, top right, bottom right, bottom left
    const shade = new Float32Array(n); // the face's own light, to darken the drawing with it
    for (let p = 0; p < n; p++) shade[p] = Math.max(0.55, Math.min(1.1, L[p] / mode));
    return { P, inv: invert3(squareToQuad(P)), shade, blank: c, inside };
  }
  // The projective map of the unit square onto a quad (u, v = 0, 0 at its first corner, 1, 0 the
  // second, 1, 1 the third), as a 3 x 3 matrix, and the inverse of a 3 x 3 matrix.
  function squareToQuad([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let g = 0, h = 0;
    if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
      const den = dx1 * dy2 - dx2 * dy1;
      g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den;
    }
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
  }
  function invert3([a, b, c, d, e, f, g, h, i]) {
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
    return [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
  }
  // A picture (src, sw x sh) into a quad: each pixel's samples mapped back to the quad's own
  // square (the inverse of its projective map), inside `box` of it, the picture darkened (or
  // lightened) with the surface's own light.
  function drawWarped(data, w, h, geo, src, SRC_W, SRC_H, box, skip) {
    const { P, inv, shade } = geo, [u0, u1, v0, v1] = box;
    const xs = P.map(q => q[0]), ys = P.map(q => q[1]);
    const X0 = Math.max(0, Math.floor(Math.min(...xs))), X1 = Math.min(w - 1, Math.ceil(Math.max(...xs)));
    const Y0 = Math.max(0, Math.floor(Math.min(...ys))), Y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let j = 0; j < SS; j++) for (let k = 0; k < SS; k++) {
        const px = x + (k + 0.5) / SS, py = y + (j + 0.5) / SS, W = inv[6] * px + inv[7] * py + inv[8];
        const u = (inv[0] * px + inv[1] * py + inv[2]) / W, v = (inv[3] * px + inv[4] * py + inv[5]) / W;
        if (skip && u >= skip[0] && u < skip[1] && v >= skip[2] && v < skip[3]) continue; // the numbers' square
        const su = (u - u0) / (u1 - u0), sv = (v - v0) / (v1 - v0);
        if (!(su >= 0 && su < 1 && sv >= 0 && sv < 1)) continue;
        const si = ((sv * SRC_H | 0) * SRC_W + (su * SRC_W | 0)) * 4, a = src[si + 3];
        if (a) { R += src[si] * a; G += src[si + 1] * a; B += src[si + 2] * a; A += a; }
      }
      if (!A) continue;
      const i = (y * w + x) * 4, al = A / (255 * SS * SS), s = shade[y * w + x];
      data[i] += ((R / A) * s - data[i]) * al;
      data[i + 1] += ((G / A) * s - data[i + 1]) * al;
      data[i + 2] += ((B / A) * s - data[i + 2]) * al;
    }
  }

  // The numbers' square cleared of the drawing: the blank tile there, in the colour of the
  // face's own ground (Tenhou's faces are printed on a lighter ground than the blank tile, and
  // a highlight tints it), each pixel by how much of it the square covers. The ground: per
  // colour, how the face compares with the blank tile across its flat area, where it is
  // lightest (the drawing, darker, covers less than half of it).
  function clearSquare(data, w, h, geo) {
    const { P, inv, blank, inside } = geo, ratios = [[], [], []];
    for (let p = 0; p < w * h; p++) if (inside[p]) for (let c = 0; c < 3; c++) ratios[c].push(data[p * 4 + c] / Math.max(1, blank[p * 4 + c]));
    if (!ratios[0].length) return;
    const k = ratios.map(r => { r.sort((a, b) => a - b); return r[Math.floor(r.length * 0.8)]; });
    const [u0, u1, v0, v1] = NUM_BOX, xs = P.map(q => q[0]), ys = P.map(q => q[1]);
    const X0 = Math.max(0, Math.floor(Math.min(...xs))), X1 = Math.min(w - 1, Math.ceil(Math.max(...xs)));
    const Y0 = Math.max(0, Math.floor(Math.min(...ys))), Y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      let in_ = 0;
      for (let j = 0; j < SS; j++) for (let q = 0; q < SS; q++) {
        const px = x + (q + 0.5) / SS, py = y + (j + 0.5) / SS, W = inv[6] * px + inv[7] * py + inv[8];
        const u = (inv[0] * px + inv[1] * py + inv[2]) / W, v = (inv[3] * px + inv[4] * py + inv[5]) / W;
        if (u >= u0 && u < u1 && v >= v0 && v < v1) in_++;
      }
      if (!in_) continue;
      const i = (y * w + x) * 4, f = in_ / (SS * SS);
      for (let c = 0; c < 3; c++) data[i + c] += (Math.min(255, blank[i + c] * k[c]) - data[i + c]) * f;
    }
  }

  // Backs. Where a face-down tile's back is, per place: the flat area of its back layer (the
  // shading the tile-back colour tints: brightness, then cover), as for the faces. The picture
  // is upright for the player and the one across, turned a quarter for the side players, as on
  // /3/. The side players' standing hands show only a strip of their backs: their colour alone.
  const backGeometries = new WeakMap(); // back tile's record -> { P, inv, shade } | null
  function backGeometry(body, shading) {
    if (backGeometries.has(body)) return backGeometries.get(body);
    let g = null;
    try { g = measureBack(body, shading); } catch (e) { /* Tenhou's back */ }
    backGeometries.set(body, g);
    return g;
  }
  function measureBack(body, shading) {
    const kind = body.id & 255, seat = body.id >>> 24 & 255;
    if (kind === 116 && seat % 2) return null;
    const { w, h } = body, n = w * h, d = inflate(shading);
    if (shading.w !== w || shading.h !== h || d.length < n * 4) return null;
    // lying tiles: the light top, not the sides (a wall's stack shows a lower tile's); a standing
    // hand's back faces the viewer, darker
    const standing = kind === 116, V = new Float32Array(n), ok = new Uint8Array(n), hist = new Uint32Array(256);
    for (let p = 0; p < n; p++) { V[p] = d[p * 4 + 2]; if (d[p * 4 + 3] > 200 && (standing || V[p] > 150)) { ok[p] = 1; hist[d[p * 4 + 2]]++; } }
    const area = flatArea(V, ok, hist, w, h);
    if (!area) return null;
    const P = seat % 2 ? [area.quad[3], area.quad[0], area.quad[1], area.quad[2]] : area.quad; // the picture's top: left on the sides
    const shade = new Float32Array(n);
    for (let p = 0; p < n; p++) shade[p] = Math.max(0.75, Math.min(1.15, V[p] / area.mode));
    return { P, inv: invert3(squareToQuad(P)), shade };
  }
  // The tile's back layer again (the game's own composition: brightness x (1 - cover + cover x
  // colour)), in the picture's colour.
  function recolour(data, w, h, shading, colour) {
    if (shading.w !== w || shading.h !== h) return;
    const d = inflate(shading);
    if (d.length < w * h * 4) return;
    for (let i = 0; i < w * h * 4; i += 4) {
      const a = d[i + 3] / 255;
      if (a) for (let k = 0; k < 3; k++) data[i + k] = d[i + 2] * (1 - a + a * colour[k] / 255);
    }
  }

  const count = name => {
    const html = document.documentElement; // for checks: tiles changed
    html.dataset[name] = String((Number(html.dataset[name]) || 0) + 1);
  };
  function change(data, w, h) {
    const p = pending;
    pending = null;
    if (!p || !active() || !data || w !== p.w || h !== p.h || data.length !== w * h * 4) return;
    if (opts.back && back && p.shading) recolour(data, w, h, p.shading, back.colour);
    if (p.tile === 37) {
      const geo = opts.back && back && p.shading && p.body && backGeometry(p.body, p.shading);
      if (geo) { drawWarped(data, w, h, geo, back.data, BACK_W, BACK_H, [0, 1, 0, 1]); count('tbBacks4'); }
      return;
    }
    if (p.tile > 37) return;
    const glyph = p.geo && numbers() && glyphs.get(p.tile);
    if (glyph) clearSquare(data, w, h, p.geo);
    if (opts.lighten && lighten(data)) count('tbTiles4');
    if (p.mj && faces.has(p.tile)) { drawWarped(data, w, h, p.geo, faces.get(p.tile), SRC_W, SRC_H, FACE_BOX, glyph ? NUM_BOX : null); count('tbTiles4Mj'); }
    if (glyph) { drawWarped(data, w, h, p.geo, glyph, GLYPH, GLYPH, NUM_BOX); count('tbNumbers4'); }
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
