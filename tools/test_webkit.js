#!/usr/bin/env node
// The Safari copy of the extension (tools/safari_variant.py) in WebKit, Safari's engine, against
// the live game. Playwright's WebKit cannot load extensions, so the copy is put together the
// way Safari runs it: content/page.js added to the page by a loader, as content/main-world.js
// does; content/fonts.js and content/bridge.js run with a stand-in for the extension API
// (storage, getURL); the extension's files served from the copy at a page-reachable address.
// What it covers is WebKit's handling of the page script, the string tables it hands to the
// game, fonts on the page and on the canvas, and the layout. What it cannot cover is Safari's
// own extension setup (safari-web-extension:// files, the extension's isolated world): that
// still needs a check in Safari itself (the debug recorder's export has a font check for it).
//
// Checks, in the language given: the game gets the community string table from the page
// script; the login screen is translated; in a /3/ replay, hardcoded text is translated, player
// names untouched, the round name on the table centre and the plates' rank reach the canvas in
// Noto Serif, and the calls voiced on the table are in Noto Serif.
// Muted: WebKit has no mute switch, so the game's sound files are never fetched.
//
// Usage: node tools/test_webkit.js [dist/extension-safari] [--lang=es] [--log=GAME_LOG_ID] [--shots=dir]
const fs = require('fs');
const path = require('path');
const { webkit } = require('playwright');

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const ext = path.resolve(args.find(a => !a.startsWith('--')) || 'dist/extension-safari');
const lang = opt('lang', 'es');
const logId = opt('log', '2026112006gm-00a9-0000-692e9742');
const shots = opt('shots', '');
const BASE = 'https://tenhou.net/__tb-test/'; // where the copy's files are served to the page
const TYPES = { '.js': 'application/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const CJK = /[぀-ヿ㐀-鿿]/;
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  if (!fs.existsSync(path.join(ext, 'content', 'page.js'))) throw new Error(`${ext} is not the Safari copy (no content/page.js); run tools/safari_variant.py`);
  const read = f => fs.readFileSync(path.join(ext, f), 'utf8');
  const version = JSON.parse(read('manifest.json')).version;
  const info = JSON.parse(read('build-info.json'));
  const dictSrc = read('content/dicts.js');
  const dicts = JSON.parse(dictSrc.slice(dictSrc.indexOf('{'), dictSrc.lastIndexOf('}') + 1));
  const hard = Object.assign({}, dicts.langs.en || {}, lang !== 'en' ? dicts.langs[lang] || {} : {});
  // the yaku as the page shows them: WRC romaji, or the game's own names in Chinese and Korean
  if (lang !== 'ja' && dicts.romaji) for (const [k, v] of Object.entries(dicts.romaji)) hard[k] = ['zh', 'ko'].includes(lang) ? k : v;
  const shown = v => (v === '<empty>' ? '' : String(v || '').trim());
  const okLabels = ['OK', shown(hard.OK) || 'OK'];

  const browser = await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ja-JP' });
  await ctx.route(/\/res\/snd\//, r => r.abort()); // muted
  await ctx.route(BASE + '**', r => {
    const f = path.join(ext, decodeURIComponent(new URL(r.request().url()).pathname.slice(new URL(BASE).pathname.length)));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await ctx.addInitScript(({ fontsJs, bridgeJs, BASE, version }) => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { this.muted = true; return play.apply(this, a); };
    // what reaches the canvas, and the calls voiced on the table (installed first: innermost)
    const drawn = window.__tbDrawn = [];
    const C = CanvasRenderingContext2D.prototype, fill = C.fillText;
    C.fillText = function (t, ...rest) {
      if (drawn.length < 3000 && typeof t === 'string' && t.trim()) drawn.push([t, String(this.font), !!(this.canvas.style && this.canvas.style.marginTop)]);
      return fill.call(this, t, ...rest);
    };
    const calls = window.__tbCalls = [];
    new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.tagName === 'SPAN' && n.classList.contains('tsv'))
      setTimeout(() => { if (calls.length < 50) calls.push([n.textContent.trim(), getComputedStyle(n).fontFamily]); }, 200); }).observe(document, { subtree: true, childList: true });
    // Safari's document_start has the root element; here it comes a moment later
    const root = new Promise(res => { if (document.documentElement) res(); else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); res(); } }).observe(document, { childList: true }); });
    // content/main-world.js, as Safari runs it
    root.then(() => {
      const s = document.createElement('script');
      s.src = BASE + 'content/page.js'; s.async = false; s.dataset.tbTables = '1';
      s.onload = s.onerror = () => s.remove();
      (document.head || document.documentElement).appendChild(s);
    });
    // content/fonts.js + content/bridge.js with a stand-in extension API (community mode)
    window.browser = {
      runtime: { getURL: p => BASE + p, getManifest: () => ({ version }), onMessage: { addListener() {} } },
      storage: { local: { get: d => root.then(() => Object.assign({}, d, { mode: 'community', debug: false })) }, onChanged: { addListener() {} } },
    };
    (0, eval)(fontsJs);
    (0, eval)(bridgeJs);
  }, { fontsJs: read('content/fonts.js'), bridgeJs: read('content/bridge.js'), BASE, version });

  const page = await ctx.newPage();
  page.on('pageerror', e => check(false, `page error: ${e.message}`));
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
  const shot = async name => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `webkit_${name}.png`) }); };
  const pressOk = () => page.locator('button:visible', { hasText: new RegExp(`^(${okLabels.join('|')})$`) }).first().click({ timeout: 1200 }).then(() => true, () => false);

  // ---- the login screen, in the chosen language
  await page.goto('https://tenhou.net/3/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.evaluate(l => localStorage.setItem('lang', l), lang);
  await page.goto(`https://tenhou.net/3/?${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 });
  for (let i = 0; i < 6; i++) { await sleep(1200); if (!(await page.locator('button[name=lang]:visible').count())) break; await pressOk(); }
  await sleep(1500);
  await shot('login');
  const login = await text();
  check(!/お試しゲストログイン/.test(login), `login screen translated: ${JSON.stringify(login.slice(0, 50))}`);
  if (info.community.includes(lang)) {
    const handed = await page.evaluate(() => document.documentElement.dataset.tbTable);
    check(String(handed).split(' ').includes(lang), `${lang} community table handed to the game by the page script (${handed})`);
  }
  check(await page.evaluate(() => !!document.getElementById('tenhou-i18n-fonts')), 'bundled fonts applied to the page');

  // ---- /3/ replay: intro, then step to the first result
  await page.goto(`https://tenhou.net/3/?log=${logId}&tw=0`, { waitUntil: 'networkidle', timeout: 60000 });
  // the start notice's OK (next to the language button), then wait for the intro panel
  // (one OK, then wait for the notice to go: a second OK while it fades would close the intro)
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await page.locator('[class^="popup_un"]:visible').count()) break;
    if (await page.locator('button[name=lang]:visible').count() && await pressOk()) {
      for (let j = 0; j < 12 && await page.locator('button[name=lang]:visible').count(); j++) await sleep(500);
    }
  }
  await sleep(1000);
  const intro = await text();
  const names = await page.evaluate(() => [...document.querySelectorAll('[class^="popup_un"]')].map(e => e.textContent));
  await shot('replay_intro');
  for (let i = 0; i < 6 && await pressOk(); i++) await sleep(900);
  const area = await page.evaluate(() => { const d = [...document.querySelectorAll('div.tbl')].map(e => e.getBoundingClientRect()).filter(r => r.width > 200).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return d && { x: d.x, y: d.y, w: d.width, h: d.height }; });
  let result = '';
  for (let i = 0; i < 450 && !result && area; i++) {
    await page.mouse.click(area.x + area.w * 0.9065, area.y + area.h * 0.51);
    await sleep(60);
    const t = await text();
    if (/\d+\s*(符|fu)/i.test(t) || /流局/.test(t)) result = t;
  }
  await sleep(1200);
  result = await text();
  await shot('replay_result');
  for (const k of ['對局', '立直', '符', '飜']) {
    if (!hard[k]) continue;
    const src = k === '對局' ? intro : result;
    check(src.includes(shown(hard[k])) && (hard[k] === k || !src.includes(k)), `hardcoded ${k} shown as ${JSON.stringify(shown(hard[k]))}`);
  }
  check(names.length === 4 && names.every(n => /さん$|^私$/.test(n)), `player names untouched: ${JSON.stringify(names)}`);
  if (lang !== 'ja' && Object.keys(info.fonts || {}).length) {
    const drawn = await page.evaluate(() => window.__tbDrawn);
    const serif = f => /^[\d.]+px "?TB Noto Serif"?,/.test(f);
    const wind = shown(hard['東']);
    const round = drawn.filter(([t, , centre]) => centre && t.trim() === wind);
    check(round.length > 0 && round.every(([, f]) => serif(f)), `/3/ centre: round name in Noto Serif (${[...new Set(round.map(d => d[1]))].join(' / ') || 'not drawn'})`);
    const dans = new Set(['新人', '初段', '二段', '三段', '四段', '五段', '六段', '七段', '八段', '九段', '十段', '天鳳'].map(k => shown(hard[k])).concat([shown(hard['新人@plate'])]).filter(Boolean));
    const plates = drawn.filter(([t, , centre]) => !centre && dans.has(t.trim()));
    check(plates.length > 0 && plates.every(([, f]) => serif(f)), `/3/ plates: rank in Noto Serif (${[...new Set(plates.map(d => `${d[0]}: ${d[1]}`))].slice(0, 2).join(' / ') || 'not drawn'})`);
    check(!drawn.some(([t]) => CJK.test(t) && !/^[東南西北]\s*$/.test(t.trim()) && !/さん|私/.test(t)), 'no Japanese drawn on the table canvas (seat winds and player names aside)');
    const calls = await page.evaluate(() => window.__tbCalls);
    check(calls.length > 0 && calls.every(([, f]) => /^"?TB Noto Serif/.test(f)), `/3/ calls voiced on the table in Noto Serif: ${JSON.stringify(calls.map(c => c[0]))}`);
  }
  await browser.close();
  console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
