#!/usr/bin/env node
// The Firefox counterpart of tools/test_extension.js. Playwright cannot load extensions
// into Firefox, so this drives Firefox through geckodriver (WebDriver, plus WebDriver BiDi
// for the network and a script that runs before the page's), with the built extension as a
// temporary add-on, in a throwaway profile, muted. Against the live game:
//   1. the add-on installs and has its host permissions;
//   2. the game starts in Japanese; with the language set, the login screen is translated
//      and the community string table comes from the extension (declarativeNetRequest);
//   3. /3/ replay of a public game: hardcoded text translated, player names untouched, the
//      win result's value as a header in Noto Serif, and the round name on the table centre
//      in Noto Serif, and the calls voiced on the table in Noto Serif;
//   4. /4/ replay: the player list as "Dan · R · name", the list of deals without ロン/放銃.
// The game language is set the way its language button does (localStorage.lang), not with
// the button: tools/test_extension.js covers the button.
//
// Needs Firefox 128+ and geckodriver: on PATH, in $GECKOWEBDRIVER (GitHub's runners), or
// --geckodriver=PATH. Firefox: --firefox=PATH or $FIREFOX_BIN, else the macOS app if there,
// else whatever geckodriver finds.
//
// With --debug-export=FILE, the popup's debug recorder (content/recorder.js) is on, and what
// it noted on /3/ and /4/ is saved to FILE, for tools/compare_debug.py against Chrome's.
//
// Usage: node tools/test_firefox.js [dist/extension-firefox] [--lang=es] [--log=GAME_LOG_ID]
//                                   [--shots=dir] [--debug-export=FILE] [--headed]
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const extDir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist/extension-firefox');
const lang = opt('lang', 'es');
const logId = opt('log', '2026112006gm-00a9-0000-692e9742');
const shots = opt('shots', '');
const debugOut = opt('debug-export', '');
const headed = args.includes('--headed');
const W = 1280, H = 800; // the viewport tools/test_extension.js uses (its click points)
const TABLE_RE = new RegExp(`/res/lang/string\\d+_${lang}\\.json`);

function findGecko() {
  const o = opt('geckodriver', '');
  if (o) return o;
  if (process.env.GECKOWEBDRIVER) return path.join(process.env.GECKOWEBDRIVER, 'geckodriver');
  return 'geckodriver';
}
function findFirefox() {
  const o = opt('firefox', '') || process.env.FIREFOX_BIN;
  if (o) return o;
  const mac = '/Applications/Firefox.app/Contents/MacOS/firefox';
  return fs.existsSync(mac) ? mac : null;
}

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- WebDriver (HTTP) and WebDriver BiDi (WebSocket)
const PORT = 4444 + Math.floor(Math.random() * 2000);
let sid = null;
async function wd(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${PORT}${sid ? `/session/${sid}` : ''}${p}`, {
    method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(`${p}: ${j.value.error}: ${j.value.message}`);
  return j.value;
}
const js = (script, ...a) => wd('POST', '/execute/sync', { script, args: a });
const jsAsync = (script, ...a) => wd('POST', '/execute/async', { script, args: a });
const go = url => wd('POST', '/url', { url });
const click = (x, y) => wd('POST', '/actions', { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
  actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
const key = k => wd('POST', '/actions', { actions: [{ type: 'key', id: 'kbd', actions: [{ type: 'keyDown', value: k }, { type: 'keyUp', value: k }] }] });
const text = () => js('return document.body.innerText.replace(/\\s+/g, " ").trim()');
const shot = async name => {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(shots, `firefox_${name}.png`), Buffer.from(await wd('GET', '/screenshot'), 'base64'));
};
// the centre of an element (a CSS selector), or null when it isn't shown
const centreOf = sel => js(`const e = [...document.querySelectorAll(arguments[0])].find(e => e.getBoundingClientRect().width > 0);
  if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];`, sel);

let bidiSocket = null, bidiId = 0;
const bidiWait = new Map(), events = [];
function bidi(method, params) {
  const id = ++bidiId;
  bidiSocket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => bidiWait.set(id, { resolve, reject }));
}
async function openBidi(url) {
  bidiSocket = new WebSocket(url);
  await new Promise((resolve, reject) => { bidiSocket.onopen = resolve; bidiSocket.onerror = reject; });
  bidiSocket.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && bidiWait.has(d.id)) { const w = bidiWait.get(d.id); bidiWait.delete(d.id); d.error ? w.reject(new Error(`${d.error}: ${d.message}`)) : w.resolve(d.result); }
    else if (d.type === 'event') events.push(d);
  };
}

// The extension's own pages can't be opened by WebDriver: open them from the browser's context.
async function openExtensionPage(url) {
  await wd('POST', '/moz/context', { context: 'chrome' });
  try {
    await js(`const w = Services.wm.getMostRecentWindow('navigator:browser');
      w.gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`, url);
  } finally { await wd('POST', '/moz/context', { context: 'content' }); }
  await sleep(800);
}

// ---- the game. OK buttons are pressed by label: the login screen's Guest Login button also
// has name=ok and must never be pressed (it would connect to the game server).
let okLabels = ['OK'];
async function pressOk() {
  const p = await js(`const l = arguments[0]; const b = [...document.querySelectorAll('button')].find(b => b.getBoundingClientRect().width > 0 && l.includes(b.textContent.replace(/\\s+/g, ' ').trim()));
    if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];`, okLabels);
  if (p) await click(...p);
  return !!p;
}
// Presses OK until `cond` (a script returning true/false) holds; false if it never does.
async function pressOkUntil(cond) {
  for (let i = 0; i < 10; i++) {
    for (let t = 0; t < 15; t++) { if (await js(cond)) return true; await sleep(200); }
    await pressOk();
  }
  return !!(await js(cond));
}
const NO_LANG_BUTTON = `return ![...document.querySelectorAll('button[name=lang]')].some(b => b.getBoundingClientRect().width > 0)`;
const SHOWN = sel => `return [...document.querySelectorAll(${JSON.stringify(sel)})].some(e => e.getBoundingClientRect().width > 0)`;

(async () => {
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) throw new Error(`${extDir} has no manifest.json; run tools/build_extension.py`);
  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  const addonId = manifest.browser_specific_settings.gecko.id;
  const info = JSON.parse(fs.readFileSync(path.join(extDir, 'build-info.json'), 'utf8'));
  const dictSrc = fs.readFileSync(path.join(extDir, 'content', 'dicts.js'), 'utf8');
  const dicts = JSON.parse(dictSrc.slice(dictSrc.indexOf('{'), dictSrc.lastIndexOf('}') + 1));
  const hard = Object.assign({}, dicts.langs.en || {}, lang !== 'en' ? dicts.langs[lang] || {} : {});
  // the yaku as the page shows them: WRC romaji, or the game's own names in Chinese and Korean
  if (lang !== 'ja' && dicts.romaji) for (const [k, v] of Object.entries(dicts.romaji)) hard[k] = ['zh', 'ko'].includes(lang) ? k : v;
  const shown = v => (v === '<empty>' ? '' : v.trim());
  if (hard.OK) okLabels = ['OK', shown(hard.OK)];
  const uuid = '5b2c4c1e-7a3e-4f7a-9d55-3c0b6a1f2e10'; // fixed, so the popup's address is known
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'tenhou-ff-dl-'));

  // --allow-system-access (geckodriver 0.36+, needed by Firefox 138+) lets the script open
  // the popup from the browser's own context; older geckodrivers don't have the switch
  const help = spawnSync(findGecko(), ['--help'], { encoding: 'utf8' });
  const sys = /allow-system-access/.test(help.stdout || '') ? ['--allow-system-access'] : [];
  // the BiDi WebSocket on a port of its own: Firefox's default (9222) is often taken by other
  // debugging tools, and Firefox then can't open it
  const gd = spawn(findGecko(), ['--port', String(PORT), '--websocket-port', String(PORT + 1), ...sys], { stdio: 'ignore' });
  gd.on('error', e => { console.error(`geckodriver: ${e.message}`); process.exit(2); });
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${PORT}/status`); break; } catch (e) { await sleep(100); } }
    const firefox = findFirefox();
    const s = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', webSocketUrl: true, 'moz:firefoxOptions': {
      ...(firefox ? { binary: firefox } : {}),
      args: headed ? [] : ['-headless'],
      prefs: {
        'extensions.webextensions.uuids': JSON.stringify({ [addonId]: uuid }),
        'intl.accept_languages': 'ja-JP', // so the game starts in Japanese, as for a new player
        'media.volume_scale': '0.0', // no game sounds
        'browser.download.folderList': 2, 'browser.download.dir': downloads, 'browser.download.useDownloadDir': true,
        'browser.download.always_ask_before_handling_new_types': false, 'browser.download.start_downloads_in_tmp_dir': false,
      } } } } });
    sid = s.sessionId;
    console.log(`Firefox ${s.capabilities.browserVersion}, ${extDir}, ${lang}`);
    await openBidi(s.capabilities.webSocketUrl);
    // what the /3/ table centre is drawn with, as it reaches the canvas: runs before the
    // extension's wrappers, so it sees their result (as tools/test_extension.js does)
    await bidi('script.addPreloadScript', { functionDeclaration: `() => {
      const log = window.__tbCentre = [];
      const C = CanvasRenderingContext2D.prototype, fill = C.fillText;
      C.fillText = function (t, ...rest) {
        const c = this.canvas;
        if (c && c.style && c.style.marginTop && log.length < 600) log.push([String(t), String(this.font)]);
        return fill.call(this, t, ...rest);
      };
      // the calls voiced on the table (/3/ span.tsv, /4/ span.s10) and their font
      const calls = window.__tbCalls = [];
      new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.tagName === 'SPAN' && (n.classList.contains('tsv') || n.classList.contains('s10')))
        setTimeout(() => { if (calls.length < 50) calls.push([n.textContent.trim(), getComputedStyle(n).fontFamily]); }, 200); }).observe(document, { subtree: true, childList: true });
    }` });
    await bidi('session.subscribe', { events: ['network.beforeRequestSent'] });

    // viewport W x H, as in tools/test_extension.js
    await go('about:blank');
    const [iw, ih] = await js('return [innerWidth, innerHeight]');
    const rect = await wd('GET', '/window/rect');
    await wd('POST', '/window/rect', { width: rect.width + W - iw, height: rect.height + H - ih });

    // ------------------------------------------------------------ add-on
    await wd('POST', '/moz/addon/install', { path: extDir, temporary: true });
    await openExtensionPage(`moz-extension://${uuid}/popup.html`);
    const perm = await jsAsync(`const done = arguments[arguments.length - 1];
      browser.permissions.contains({ origins: ['https://tenhou.net/*', 'https://cdn.tenhou.net/*'] }).then(done, e => done(String(e)));`);
    check(perm === true, `add-on installed, host permissions for tenhou.net and cdn.tenhou.net (${perm})`);
    const mode = await js(`return document.querySelector('input[name=mode]:checked')?.value`);
    check(mode === 'community', `popup: community mode (${mode})`);
    if (debugOut) {
      await click(...(await centreOf('#debug')));
      await sleep(500);
      check(await jsAsync(`const done = arguments[arguments.length - 1]; browser.storage.local.get({ debug: false }).then(r => done(r.debug));`), 'popup: debug recorder on');
    }

    // ------------------------------------------------------------ language
    await go('https://tenhou.net/3/');
    await sleep(1500);
    await pressOkUntil(NO_LANG_BUTTON);
    await sleep(1500);
    check(/お試しゲストログイン/.test(await text()), 'game starts in Japanese');
    await js(`localStorage.setItem('lang', arguments[0])`, lang);
    events.length = 0; // from here: the requests of the page in the chosen language
    await go('https://tenhou.net/3/?' + Date.now());
    await sleep(1500);
    await pressOkUntil(NO_LANG_BUTTON);
    await sleep(1500);
    await shot('login');
    const login = await text();
    check(!/お試しゲストログイン/.test(login), `with "${lang}" chosen, the login screen is no longer Japanese: ${JSON.stringify(login.replace(/^TB debug[^A-Z]*/, '').slice(0, 50))}`);
    // The string table: the game must have got the community one. Firefox's WebDriver doesn't
    // report the redirect to the extension, so tell by what the login screen shows: its
    // buttons in the community table's words, not in Tenhou's own table's (fetched here).
    const tableUrl = events.filter(e => e.method === 'network.beforeRequestSent').map(e => e.params.request.url).find(u => TABLE_RE.test(u));
    check(!!tableUrl, `game requested the ${lang} table (${tableUrl})`);
    if (info.community.includes(lang) && tableUrl) {
      const community = JSON.parse(fs.readFileSync(path.join(extDir, 'tables', 'community', `${lang}.json`), 'utf8'));
      const tenhou = await (await fetch(tableUrl)).json().catch(() => ({}));
      const ids = ['310', '311', '312'].filter(k => typeof community[k] === 'string' && typeof tenhou[k] === 'string' && community[k] !== tenhou[k]);
      if (ids.length) {
        check(ids.every(k => login.includes(community[k]) && !login.includes(tenhou[k])),
          `${lang} table served from the extension: login shows ${ids.map(k => JSON.stringify(community[k])).join(', ')}, not Tenhou's ${ids.map(k => JSON.stringify(tenhou[k])).join(', ')}`);
      } else console.log(`note: the login buttons read the same in both ${lang} tables; which table was served is not checked`);
    }
    const fonts = await js(`return [!!document.getElementById('tenhou-i18n-fonts'), getComputedStyle([...document.querySelectorAll('button')].find(b => b.getBoundingClientRect().width > 0 && b.name !== 'lang') || document.body).fontFamily]`);
    if (Object.keys(info.fonts || {}).length && lang !== 'ja') check(fonts[0] && /^"?TB Noto Sans"?,/.test(fonts[1]), `page text in Noto: ${fonts[1]}`);

    // ------------------------------------------------------------ /3/ replay
    await go(`https://tenhou.net/3/?log=${logId}&tw=0`);
    await sleep(1500);
    if (!(await pressOkUntil(NO_LANG_BUTTON))) check(false, '/3/ replay: the start notice stayed');
    let introOk = false;
    for (let i = 0; i < 60 && !introOk; i++) { introOk = await js(SHOWN('[class^="popup_un"]')); if (!introOk) await sleep(500); }
    check(introOk, '/3/ replay: intro panel (players, rules)');
    await sleep(1000);
    const intro = await text();
    const names = await js(`return [...document.querySelectorAll('[class^="popup_un"]')].map(e => e.textContent)`);
    await shot('replay_intro');
    // close the intro: OK until no OK button is left
    for (let i = 0; i < 10 && await pressOk(); i++) await sleep(1000);
    let result = '';
    for (let i = 0; i < 450 && !result; i++) {
      await click(1066, 408);
      await sleep(60);
      const t = await text();
      if (/\d+\s*(符|fu)/i.test(t) || /流局/.test(t)) result = t;
    }
    await sleep(800);
    result = await text();
    await shot('replay_result');
    if (Object.keys(hard).length) {
      for (const k of ['對局', '立直', '符', '飜']) {
        if (!hard[k]) continue;
        const src = k === '對局' ? intro : result;
        check(src.includes(shown(hard[k])), `hardcoded ${k} shown as ${JSON.stringify(shown(hard[k]))}`);
      }
      const leftover = ['對局', '立直', '符', '飜'].filter(k => hard[k] && hard[k] !== k && (k === '對局' ? intro : result).includes(k));
      check(!leftover.length, `no untranslated ${leftover.join(' ') || 'yaku/han/fu'} left where a translation exists`);
    }
    check(names.length === 4 && names.every(n => /さん$|^私$/.test(n)), `player names untouched: ${JSON.stringify(names)}`);
    if (Object.keys(hard).length && lang !== 'ja' && Object.keys(info.fonts || {}).length) {
      const head = await js(`const e = document.querySelector('.tbt-total .tbt-head'); return e ? [e.innerText.replace(/\\s+/g, ' ').trim(), getComputedStyle(e).fontFamily] : null`);
      check(!!head && /\S/.test(head[0]) && /TB Noto Serif/.test(head[1]), `/3/ win: value as a header, in Noto Serif (${head && JSON.stringify(head[0])})`);
      if (hard['東']) {
        const wind = shown(hard['東']);
        const drawn = (await js('return window.__tbCentre || []')).filter(([t]) => t.trim() === wind);
        const used = [...new Set(drawn.map(d => d[1]))];
        check(drawn.length > 0 && used.every(f => /^[\d.]+px "?TB Noto Serif"?,/.test(f)), `/3/ centre: round name in Noto Serif (${JSON.stringify(wind)}: ${used.join(' / ') || 'not drawn'})`);
      }
      const calls = await js('return window.__tbCalls || []');
      check(calls.length > 0 && calls.every(([, f]) => /^"?TB Noto Serif/.test(f)), `/3/ calls voiced on the table in Noto Serif: ${JSON.stringify(calls.map(c => c[0] + ': ' + c[1].split(',')[0]).slice(0, 3))}`);
    }

    // ------------------------------------------------------------ /4/ replay
    if (Object.keys(hard).length && lang !== 'ja') {
      await go(`https://tenhou.net/4/?log=${logId}&tw=0`);
      await sleep(3000);
      for (let i = 0; i < 3; i++) { await pressOk(); await sleep(1200); }
      for (let i = 0; i < 30; i++) { await key(''); await sleep(80); } // ArrowRight
      await sleep(800);
      const c34 = await centreOf('#c34');
      if (c34) { await click(...c34); await sleep(1200); }
      const players = await js(`return [...document.querySelectorAll('button[name^="c14-"][data-tbp]')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())`);
      check(players.length === 4 && players.every(p => /·\s*R\s*\d+\s*·/.test(p)), `/4/ players: "Dan · R · name": ${JSON.stringify(players.slice(0, 2))}…`);
      await click(5, 5); await sleep(500);
      const c35 = await centreOf('#c35');
      if (c35) { await click(...c35); await sleep(1200); }
      const deals = await js(`return [...document.querySelectorAll('button[name^="c17-"]')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())`);
      check(deals.length > 0 && !deals.some(d => /ロン|放銃/.test(d)), `/4/ deals: no untranslated ロン/放銃 (${deals.length} rows)`);
      await shot('t4_deals');
      await click(5, 5); await sleep(500);
      const calls4 = await js('return window.__tbCalls || []');
      if (calls4.length) check(calls4.every(([, f]) => /^"?TB Noto Serif/.test(f)), `/4/ calls voiced on the table in Noto Serif: ${JSON.stringify(calls4.map(c => c[0] + ': ' + c[1].split(',')[0]).slice(0, 3))}`);
      else console.log('note: no call voiced in the /4/ replay steps; /4/ calls not checked');
    }

    // ------------------------------------------------------------ debug export (/3/ and /4/ share the tab)
    if (debugOut) {
      await sleep(3500); // two scans: the last screen settles
      await js(`window.dispatchEvent(new CustomEvent('tenhou-i18n-debug-export'))`);
      let file = null;
      for (let i = 0; i < 50 && !file; i++) { await sleep(200); file = fs.readdirSync(downloads).find(f => f.endsWith('.json')); }
      const d = file && JSON.parse(fs.readFileSync(path.join(downloads, file), 'utf8'));
      check(!!d && d.format === 1 && d.browser === 'firefox' && Object.keys(d.screens).length > 0,
        `debug export: ${d ? `${Object.keys(d.screens).length} screens, ${d.missed.filter(m => !m.name && !m.expected).length} missed, ${d.overflow.length} overflow` : 'no file'}`);
      if (d) { fs.writeFileSync(debugOut, JSON.stringify(d, null, 1)); console.log(`debug export: ${debugOut}`); }
    }
  } finally {
    if (sid) await wd('DELETE', '').catch(() => {});
    if (bidiSocket) bidiSocket.close();
    gd.kill();
    fs.rmSync(downloads, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
