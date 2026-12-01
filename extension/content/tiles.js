// Page-context script: the popup's tile options for the /3/ client.
//   - "Tiles: MJ": the tile faces drawn with the MJ set (tiles/mj/*.svg, public domain)
//   - "Lighten tiles": the faces and the tiles' upper side lighter
//   - "Numbers on tiles": 1-9 in the top right corner of the suit tiles, E S W N on the winds,
//     each in a square cleared of the drawing
// Both only change the images the game loads for its tiles; Off mode and the default
// options leave them as Tenhou serves them.
//
// How the game draws tiles: it loads PNG sheets from https://cdn.tenhou.net/5/img/
// vieww<view><set><size>.png. Set 00 holds the faces, 10 x 4 cells (rows man, pin, sou,
// honours; column 0 the red five, 1-9 the numbers; honours East South West North White
// Green Red in columns 1-7, the other cells are the game's helpers). One sheet per view:
// 4 the hand, 0 own discards, 2 the player across (turned 180°), 1 and 3 the side players
// (turned 90°). <size> is the tile width, picked for the window.
// Each cell is a whole tile: a face of J rows and a thickness of Y rows (Q in the game
// script; in the hand the thickness is on top, elsewhere at the bottom). The game repaints
// the thickness of every tile from the blank White tile (row 3, column 5), tinted in the
// tile-back colour against the set 95 sheet of the same view and size; so the White tile's
// thickness and the set 95 sheet must change together, and nothing may be drawn in it.
(() => {
  if (!/^\/3\//.test(location.pathname)) return;
  const SHEET = /^https:\/\/cdn\.tenhou\.net\/5\/img\/vieww([0-4])(00|95)(\d{3})\.png(?:[?#].*)?$/;
  const LIGHT_FACE = 0.5, LIGHT_TOP = 0.5, MARGIN = 0.03;
  const NUM_SIZE = 0.24, NUM_PAD = 0.01; // the index's square: its side and its distance from the face's corner, of the face's own height
  const NUM_INK = '#1e1e1e', NUM_RED = '#9c0000';
  const ROT = { 0: 0, 1: -90, 2: 180, 3: 90, 4: 0 }; // degrees clockwise per view
  const HONOURS = { 1: 'Ton', 2: 'Nan', 3: 'Sha', 4: 'Pei', 5: 'Haku', 6: 'Hatsu', 7: 'Chun' };
  const SUIT = ['Man', 'Pin', 'Sou'];
  const faceName = (row, col) => row < 3 ? (col === 0 ? `5${SUIT[row]}-Aka` : `${col}${SUIT[row]}`) : HONOURS[col] || null;

  // The options, from content/bridge.js: { tiles: 'stock' | 'mj', lighten, faces: { name: svg } }.
  // No answer in time: the game's own tiles.
  const settings = new Promise(resolve => {
    const got = e => {
      let d; try { d = JSON.parse(String(e.detail)); } catch (x) { return; }
      window.removeEventListener('tenhou-i18n-tiles', got); clearTimeout(timer); resolve(d);
    };
    const timer = setTimeout(() => { window.removeEventListener('tenhou-i18n-tiles', got); resolve({ tiles: 'stock', lighten: false }); }, 8000);
    window.addEventListener('tenhou-i18n-tiles', got);
    window.dispatchEvent(new CustomEvent('tenhou-i18n-tiles-request'));
  });
  const active = s => s.tiles === 'mj' || s.lighten || s.numbers;
  // The index's text: 1-9 on the suits (the red five in red), E S W N on the winds.
  const indexOf = (row, col) => row < 3 ? { text: String(col || 5), red: col === 0 } : col >= 1 && col <= 4 ? { text: 'ESWN'[col - 1], red: false } : null;
  // The index font: the bundled Noto Sans (fonts/latin.woff2), loaded once.
  let indexFont = null;
  const indexFontReady = s => {
    if (!indexFont) indexFont = s.numberFont
      ? new FontFace('TB Tile Index', `url("${s.numberFont}")`, { weight: '400 700' }).load().then(f => { document.fonts.add(f); }).catch(() => {})
      : Promise.resolve();
    return indexFont;
  };

  const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const faceImages = new Map(); // name -> Promise<Image>
  const faceImage = (s, name) => {
    if (!faceImages.has(name)) {
      let svg = s.faces && s.faces[name];
      if (!svg) faceImages.set(name, Promise.resolve(null));
      else {
        // a viewBox alone: give it the set's size, so the shape is kept
        svg = svg.replace(/<svg\b([^>]*)>/, (m, a) => /\swidth=/.test(a) ? m : `<svg${a} width="75" height="95">`);
        faceImages.set(name, loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)).catch(() => null));
      }
    }
    return faceImages.get(name);
  };

  // Lightening moves every pixel up by the same amount (what takes the face colour the given
  // fraction of the way to white), so the dark edges keep their contrast and the tiles stay
  // apart. `weighted`: light pixels only (the upper side, where the tile back's own colour
  // must stay).
  function shift(d, base, L, weighted) {
    const D = base.map(v => (255 - v) * L);
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const w = weighted ? Math.max(0, Math.min(1, ((d[i] + d[i + 1] + d[i + 2]) / 3 - 110) / 70)) : 1;
      if (w) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, d[i + k] + D[k] * w);
    }
  }

  // The thickness rows of a tile, from the game's layout (Q in the game script).
  function thickness(view, cw) {
    const fl = Math.floor;
    if (view === 4) return fl(12 * cw / 31);
    let b0, b1;
    if (view === 0 || view === 2) { b0 = cw; b1 = fl(2360 * b0 / 31 / 56); }
    else { b1 = cw; b0 = Math.ceil(b1 * 31 * 56 / 2360); while (fl(2360 * b0 / 31 / 56) < b1) b0++; }
    return Math.min(fl(12 * b0 / 31), fl(12 * b1 / 40));
  }

  async function faceSheet(sheet, view, s) {
    const cv = document.createElement('canvas');
    cv.width = sheet.width; cv.height = sheet.height;
    const g = cv.getContext('2d');
    g.drawImage(sheet, 0, 0);
    const cw = cv.width / 10, ch = cv.height / 4;
    const orig = g.getImageData(0, 0, cv.width, cv.height).data, at = (x, y) => (y * cv.width + x) * 4;
    const Y = thickness(view, cw);
    const fy0 = view === 4 ? Y : 0, fy1 = view === 4 ? ch - 1 : ch - Y - 1; // the face rows
    const ty0 = view === 4 ? 0 : fy1 + 1, ty1 = view === 4 ? fy0 - 1 : ch - 1; // the thickness rows
    // across the face: the bright columns of the blank White tile
    let x0 = cw, x1 = 0;
    for (let y = fy0; y <= fy1; y++) for (let x = 0; x < cw; x++) {
      const b = at(5 * cw + x, 3 * ch + y);
      if (orig[b + 3] > 200 && orig[b] + orig[b + 1] + orig[b + 2] > 560) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    }
    if (x1 < x0) return null; // not the sheet this expects
    const ci = at(5 * cw + Math.floor(cw / 2), 3 * ch + Math.floor((fy0 + fy1) / 2));
    const base = [orig[ci], orig[ci + 1], orig[ci + 2]];
    const box = { x: x0, y: fy0, w: x1 - x0 + 1, h: fy1 - fy0 + 1 };
    // The whole face, for the numbers' squares: up to the tile's dark rim (the bright area
    // above stops where the face starts to curve, and Tenhou's drawings reach into the curve).
    let ex0 = cw, ex1 = 0;
    for (let y = fy0; y <= fy1; y++) for (let x = 0; x < cw; x++) {
      const b = at(5 * cw + x, 3 * ch + y);
      if (orig[b + 3] > 200 && orig[b] + orig[b + 1] + orig[b + 2] > 450) { ex0 = Math.min(ex0, x); ex1 = Math.max(ex1, x); }
    }
    const full = ex1 >= ex0 ? { x: ex0, y: fy0, w: ex1 - ex0 + 1, h: fy1 - fy0 + 1 } : box;
    const rot = ROT[view], turned = rot === 90 || rot === -90;
    if (s.numbers) await indexFontReady(s);
    // A blank tile as the cells get it (the White tile, lightened like them): the squares
    // behind the numbers are cut from it, so they keep the face's own shading.
    let blank = null;
    if (s.numbers) {
      blank = document.createElement('canvas'); blank.width = cw; blank.height = ch;
      const bg = blank.getContext('2d');
      bg.drawImage(sheet, 5 * cw, 3 * ch, cw, ch, 0, 0, cw, ch);
      if (s.lighten) { const im = bg.getImageData(0, 0, cw, ch); shift(im.data, base, LIGHT_FACE, false); bg.putImageData(im, 0, 0); }
    }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) {
      const name = faceName(r, c);
      if (!name) continue; // the game's helper cells stay as they are
      const cx = c * cw, cy = r * ch;
      if (s.tiles === 'mj') { // the blank White tile as the body
        g.clearRect(cx, cy, cw, ch);
        g.drawImage(sheet, 5 * cw, 3 * ch, cw, ch, cx, cy, cw, ch);
      }
      if (s.lighten) {
        if (ty1 >= ty0) { const im = g.getImageData(cx, cy + ty0, cw, ty1 - ty0 + 1); shift(im.data, base, LIGHT_TOP, true); g.putImageData(im, cx, cy + ty0); }
        if (s.tiles === 'mj') { const im = g.getImageData(cx, cy + fy0, cw, fy1 - fy0 + 1); shift(im.data, base, LIGHT_FACE, false); g.putImageData(im, cx, cy + fy0); }
        else {
          // Tenhou's own faces: the face lighter, its printed design left as it is (only the
          // face colour and its shading move; darker pixels, the design, are kept)
          const im = g.getImageData(cx, cy + fy0, cw, fy1 - fy0 + 1), d = im.data, D = base.map(v => (255 - v) * LIGHT_FACE);
          for (let i = 0; i < d.length; i += 4) {
            if (!d[i + 3]) continue;
            const near = Math.abs(d[i] - base[0]) + Math.abs(d[i + 1] - base[1]) + Math.abs(d[i + 2] - base[2]);
            const w = Math.max(0, Math.min(1, 1 - (near - 60) / 60)); // the face's own colours, not the design's
            if (w) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, d[i + k] + D[k] * w);
          }
          g.putImageData(im, cx, cy + fy0);
        }
      }
      const fw = turned ? box.h : box.w, fh = turned ? box.w : box.h; // the face's own width and height
      const idx = s.numbers && indexOf(r, c);
      // the number's square, in the frame of the whole face (origin at its centre), in its corner
      const FW = turned ? full.h : full.w, FH = turned ? full.w : full.h;
      const S = Math.max(8, Math.round(fh * (s.numSize || NUM_SIZE))), pad = FH * NUM_PAD;
      const sq = { x: FW / 2 - pad - S, y: -FH / 2 + pad, w: S, h: S };
      if (s.tiles === 'mj') {
        const img = await faceImage(s, name);
        if (img) {
          const iw = img.naturalWidth || 75, ih = img.naturalHeight || 95;
          const k = Math.min(fw / iw, fh / ih) * (1 - MARGIN);
          const place = { x: -iw * k / 2, y: -ih * k / 2, k };
          g.save();
          g.translate(cx + box.x + box.w / 2, cy + box.y + box.h / 2);
          g.rotate(rot * Math.PI / 180);
          g.drawImage(img, place.x, place.y, iw * place.k, ih * place.k);
          g.restore();
        }
      }
      if (idx) {
        // A square in the face's top right corner (in the face's own frame, turned with it),
        // cleared of the drawing, with the number in it.
        const fx = sq.x + S / 2, fy = sq.y + S / 2; // the square's centre, face frame
        const ox = cx + full.x + full.w / 2, oy = cy + full.y + full.h / 2, a = rot * Math.PI / 180;
        const qx = ox + fx * Math.cos(a) - fy * Math.sin(a), qy = oy + fx * Math.sin(a) + fy * Math.cos(a); // its centre, sheet
        const rx = Math.round(qx - S / 2), ry = Math.round(qy - S / 2);
        g.drawImage(blank, rx - cx, ry - cy, S, S, rx, ry, S, S);
        g.save();
        g.translate(qx, qy);
        g.rotate(a);
        g.font = `700 ${Math.round(S * 0.92)}px "TB Tile Index", "Noto Sans", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        const m = g.measureText(idx.text);
        const asc = m.actualBoundingBoxAscent || S * 0.66, desc = m.actualBoundingBoxDescent || 0;
        g.fillStyle = idx.red ? NUM_RED : NUM_INK;
        g.fillText(idx.text, 0, (asc - desc) / 2);
        g.restore();
      }
    }
    return cv;
  }

  // The tint sheet (set 95): lightened like the White tile's thickness, so the game's tint
  // in the tile-back colour still works on the lighter upper side.
  function tintSheet(sheet) {
    const cv = document.createElement('canvas');
    cv.width = sheet.width; cv.height = sheet.height;
    const g = cv.getContext('2d');
    g.drawImage(sheet, 0, 0);
    const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
    const ci = (Math.floor(cv.height / 2) * cv.width + Math.floor(cv.width / 2)) * 4;
    shift(d, [d[ci], d[ci + 1], d[ci + 2]], LIGHT_TOP, true);
    g.putImageData(im, 0, 0);
    return cv;
  }

  // A sheet as these options want it: a blob: URL, or null for the game's own.
  async function rebuilt(url, view, set, s) {
    if (set === '95' && !s.lighten) return null;
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return null;
    const blobUrl = URL.createObjectURL(await res.blob());
    let sheet;
    try { sheet = await loadImage(blobUrl); } finally { URL.revokeObjectURL(blobUrl); }
    const cv = set === '00' ? await faceSheet(sheet, view, s) : tintSheet(sheet);
    if (!cv) return null;
    const out = await new Promise(ok => cv.toBlob(ok, 'image/png'));
    if (!out) return null;
    const html = document.documentElement;
    html.dataset.tbTiles = String((Number(html.dataset.tbTiles) || 0) + 1); // for checks: sheets rebuilt
    return URL.createObjectURL(out);
  }

  // The game sets img.src to a sheet's URL (and compares it with that URL later, so the
  // getter keeps answering with it); the image gets the rebuilt sheet once it is ready. Until
  // then the image says it is not complete: the game waits for its sheets to be complete
  // (an image with no source yet would count as complete, with no size).
  const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  const done = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
  if (!desc || !desc.set || !desc.get || !done || !done.get) return;
  let known = null; // the options, once content/bridge.js has answered
  settings.then(s => { known = s; });
  const asked = new WeakMap(); // image -> the sheet URL the game set
  const pending = new WeakSet(); // images waiting for their rebuilt sheet
  const cache = new Map(); // sheet URL -> Promise of the URL to load
  Object.defineProperty(HTMLImageElement.prototype, 'complete', {
    configurable: true, enumerable: done.enumerable,
    get() { return pending.has(this) ? false : done.get.call(this); },
  });
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true, enumerable: desc.enumerable,
    get() { return asked.has(this) ? asked.get(this) : desc.get.call(this); },
    set(v) {
      const url = String(v), m = SHEET.exec(url);
      if (!m || (known && !active(known))) { asked.delete(this); pending.delete(this); desc.set.call(this, v); return; }
      asked.set(this, url);
      pending.add(this);
      if (!cache.has(url)) {
        cache.set(url, settings.then(s => active(s) ? rebuilt(url, Number(m[1]), m[2], s) : null)
          .catch(() => null).then(u => u || url));
      }
      cache.get(url).then(u => {
        if (asked.get(this) !== url) return;
        pending.delete(this);
        desc.set.call(this, u);
      });
    },
  });
})();
