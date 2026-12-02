// Isolated-world helper (the page cannot see this script).
//  - Tells content/hardcoded.js (page context, no access to extension storage)
//    the popup's mode and which fonts to put first on the table canvas.
//  - Applies the bundled Noto fonts to page text.
//  - In the Safari copy, hands the page script the community string tables.
//  - Tells content/recorder.js whether the popup's "Debug recorder" is on, and
//    content/hardcoded.js whether yaku and abortive draws keep their WRC romaji or take the translation.
//  - Tells content/tiles.js the popup's tile options, with the MJ faces when they are chosen.
// Fonts are only applied to languages this build brings translations for, never
// to Japanese, and not when the extension is off: everyone else sees the game
// exactly as it is.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const FONTS = globalThis.__TB_FONTS__;
  let msg = null;
  const send = () => msg && window.dispatchEvent(new CustomEvent('tenhou-i18n-mode', { detail: msg }));
  window.addEventListener('tenhou-i18n-hello', send);

  // Same rule as the game: localStorage.lang, else the browser language.
  function gameLang() {
    let l = null;
    try { l = localStorage.getItem('lang'); } catch (e) { /* storage blocked */ }
    l = String(l || navigator.language || 'ja').split('-')[0];
    return l === 'JP' ? 'ja' : l === 'EN' ? 'en' : l;
  }

  function applyFonts(families) {
    // the serif font (a few headers, see content/hardcoded.js) comes with any stack
    const loaded = families.concat(FONTS.serif || []); // FONTS.serif: the serif and its Latin fallback
    const faces = Object.values(FONTS.faces).filter(f => loaded.includes(f.family)).map(f =>
      `@font-face{font-family:"${f.family}";src:url("${api.runtime.getURL(f.file)}") format("woff2");` +
      'font-weight:400 700;font-style:normal;font-display:block;}').join('');
    // The same fonts at 85% ("<family> Kai"), for page text the game sets in its
    // calligraphy font (cwTeX-Q-Kai-T: the /4/ table centre and plates), whose Latin
    // letters and digits run smaller than Noto's. The canvas does the same in
    // content/hardcoded.js (KAI_SCALE).
    const kaiFaces = Object.values(FONTS.faces).filter(f => loaded.includes(f.family)).map(f =>
      `@font-face{font-family:"${f.family} Kai";src:url("${api.runtime.getURL(f.file)}") format("woff2");` +
      'font-weight:400 700;font-style:normal;font-display:block;size-adjust:85%;}').join('');
    const stack = families.map(f => `"${f}"`).join(',');
    const kaiStack = families.map(f => `"${f} Kai"`).join(',');
    // Only the font family changes; sizes, weights and layout stay the game's.
    // Elements whose font is the game's icon font alone are left as they are;
    // elsewhere icons2 stays in the list so icons inside text still appear.
    const rule = 'body,body *:not([style*="font-family:icons2"]):not([style*="font-family: icons2"])' +
      `{font-family:${stack},icons2,sans-serif !important;}` +
      'body [style*="cwTeX-Q-Kai-T"]:not(#tb-x), body [style*="cwTeX-Q-Kai-T"]:not(#tb-x) *' +
      `{font-family:${kaiStack},icons2,sans-serif !important;}`;
    const style = document.createElement('style');
    style.id = 'tenhou-i18n-fonts';
    style.textContent = faces + kaiFaces + rule;
    (document.head || document.documentElement).appendChild(style);
    // Load both weights now: the canvas only uses fonts that are already loaded.
    if (document.fonts) for (const f of loaded) for (const w of [400, 700]) document.fonts.load(`${w} 16px "${f}"`).catch(() => {});
  }

  const stored = api.storage.local.get({ mode: 'community', debug: false, localYaku: false, tiles: 'stock', back: 'stock', lighten: false, numbers: false });
  const modeRead = stored.then(r => r.mode === 'off' ? 'off' : 'community'); // "ids" was removed after 0.1.0

  // The Safari copy's page script asks for a community string table (communityTable in
  // content/hardcoded.js): its text, or null when none is bundled or the extension is off.
  const COMMUNITY = new Set(globalThis.__TB_COMMUNITY__ || []); // from content/fonts.js
  window.addEventListener('tenhou-i18n-table-request', e => {
    const l = String(e.detail);
    modeRead.then(mode => mode === 'community' && COMMUNITY.has(l)
      ? fetch(api.runtime.getURL(`tables/community/${l}.json`)).then(r => (r.ok ? r.text() : null)).catch(() => null)
      : null)
      .then(text => window.dispatchEvent(new CustomEvent('tenhou-i18n-table', { detail: JSON.stringify({ lang: l, text }) })));
  });

  modeRead.then(mode => {
    const lang = gameLang();
    let families = null;
    if (mode !== 'off' && lang !== 'ja' && FONTS) {
      families = FONTS.stacks[lang] || null;
      if (families) applyFonts(families);
    }
    stored.then(r => {
      // debug: the popup's "Debug recorder" (content/recorder.js); version: for its export
      msg = JSON.stringify({ mode, fonts: families, serif: families && FONTS.serif || null,
        debug: !!r.debug, localYaku: !!r.localYaku, version: api.runtime.getManifest().version });
      send();
    });
  });
  // The popup's tile options for content/tiles.js (none when the extension is off), with the
  // MJ faces (tiles/mj/*.svg) and the backs' picture (tiles/backs/*.png, as a data: URL, so the
  // page's canvas can still be read back) when they are chosen. Answered when asked, and sent once ready.
  const TILE_FACES = ['Man', 'Pin', 'Sou'].flatMap(s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `${n}${s}`).concat(`5${s}-Aka`))
    .concat(['Ton', 'Nan', 'Sha', 'Pei', 'Hatsu', 'Chun']); // White: Tenhou's own blank tile
  let tilesMsg = null;
  const sendTiles = () => tilesMsg && window.dispatchEvent(new CustomEvent('tenhou-i18n-tiles', { detail: tilesMsg }));
  window.addEventListener('tenhou-i18n-tiles-request', sendTiles);
  modeRead.then(mode => stored.then(async r => {
    const t = { tiles: mode !== 'off' && r.tiles === 'mj' ? 'mj' : 'stock', lighten: mode !== 'off' && !!r.lighten };
    if (mode !== 'off' && r.numbers) {
      t.numbers = true;
      // the numbers' font: the bundled Noto Sans (Latin range), loaded by the page
      const f = FONTS && FONTS.faces && FONTS.faces.latin;
      t.numberFont = f ? api.runtime.getURL(f.file) : null;
    }
    if (t.tiles === 'mj') {
      const svgs = await Promise.all(TILE_FACES.map(n => fetch(api.runtime.getURL(`tiles/mj/${n}.svg`)).then(x => (x.ok ? x.text() : null)).catch(() => null)));
      t.faces = Object.fromEntries(TILE_FACES.map((n, i) => [n, svgs[i]]).filter(([, v]) => v));
    }
    const BACKS = ['ema'];
    if (mode !== 'off' && BACKS.includes(r.back)) {
      const blob = await fetch(api.runtime.getURL(`tiles/backs/${r.back}.png`)).then(x => (x.ok ? x.blob() : null)).catch(() => null);
      const image = blob && await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(null); f.readAsDataURL(blob); });
      if (image) t.back = { name: r.back, image };
    }
    tilesMsg = JSON.stringify(t);
    sendTiles();
  }));
  // The popup's Export and Clear for the recorder.
  api.runtime.onMessage.addListener(m => {
    if (m && (m.debug === 'export' || m.debug === 'clear')) window.dispatchEvent(new CustomEvent(`tenhou-i18n-debug-${m.debug}`));
  });
  // The recorder is switched on and off without a reload (a game in progress goes on).
  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.debug) {
      window.dispatchEvent(new CustomEvent('tenhou-i18n-debug', { detail: JSON.stringify({ debug: !!changes.debug.newValue }) }));
    }
  });
})();
