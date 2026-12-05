#!/usr/bin/env node
// Loads the unpacked extension into Chromium and checks it against the live
// game the way a player uses it:
//   1. the game starts in Japanese; the player picks a language with the game's
//      own language button; the page reloads in that language
//   2. community mode: the language's string table comes from the extension (if
//      bundled) and hardcoded text (yaku, ranks, han/fu...) is translated, in a
//      replay of a public game, without touching player names; with the popup's tile
//      options on (MJ faces, EMA backs, lightened, numbers), the replay's tile sheets are rebuilt
//   3. layout (translated languages): the /3/ win result, menus and end of game, and the
//      /4/ plates, menus and win result, as the extension rearranges them
//   4. off mode: Tenhou's own text, nothing changed (the tile options set in 2 ignored)
// Fonts: no change while the game is in Japanese or the extension is off;
// otherwise page and canvas text use the bundled Noto fonts.
// Modes are switched through the extension's popup page.
//
// With --debug-export=FILE, the popup's debug recorder (content/recorder.js) is on during
// the community run, and what it noted on /3/ and /4/ is saved to FILE as one export, for
// tools/compare_debug.py (e.g. a Chrome reference for a given --log).
//
// Usage: node tools/test_extension.js [dist/extension] [--lang=es]
//                                     [--log=GAME_LOG_ID] [--shots=dir] [--debug-export=FILE] [--local-yaku]

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const extDir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist/extension');
const lang = opt('lang', 'es');
const logId = opt('log', '2026112006gm-00a9-0000-692e9742');
const shots = opt('shots', '');
const debugOut = opt('debug-export', '');
const localYakuOpt = args.includes('--local-yaku'); // the popup's "Translated yaku names" on for the community run
const GAME = 'https://tenhou.net/3/';
const TABLE_RE = new RegExp(`/res/lang/string\\d+_${lang}\\.json`);
const CJK = /[぀-ヿ㐀-鿿]/;

// Chrome derives an unpacked extension's ID from its absolute path.
function extensionId(dir) {
  const h = crypto.createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...h].map(c => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++; };
const text = page => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
// Which fonts the page and the table canvas end up with.
const GAME_CANVAS_FONT = 'normal 30px cwTeX-Q-Kai-T,icons2,serif';
const fontState = page => page.evaluate(async f => {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = f;
  const b = [...document.querySelectorAll('button')].find(x => x.getBoundingClientRect().width > 0 && x.name !== 'lang');
  await document.fonts.ready;
  return {
    style: !!document.getElementById('tenhou-i18n-fonts'),
    button: b ? getComputedStyle(b).fontFamily : '',
    canvas: ctx.font,
    loaded: document.fonts.check('16px "TB Noto Sans"'),
  };
}, GAME_CANVAS_FONT);
const shot = async (page, name) => {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `extension_${name}.png`) });
};

// The game's request for its string table: the URL it was answered from and the text.
// (In the Safari copy the page script answers it from a blob: URL; see PAGE_TABLES in
// content/hardcoded.js.)
function watchTable(page) {
  // blobs: every table the page script handed over (the Safari copy hands English too, as the
  // game's fallback); the check looks for the language's among them
  const seen = { url: null, body: null, blobs: [] };
  page.on('response', async r => {
    if (r.request().resourceType() !== 'xhr') return;
    if (r.url().startsWith('blob:https://tenhou.net/')) { const body = await r.text().catch(() => null); if (body && body.startsWith('{')) { seen.url = r.url(); seen.body = body; seen.blobs.push(body); } return; }
    const chain = [];
    for (let q = r.request(); q; q = q.redirectedFrom()) chain.push(q.url());
    if (chain.some(u => TABLE_RE.test(u))) { seen.url = r.url(); seen.body = await r.text().catch(() => null); }
  });
  return seen;
}

// Labels the splash notice's OK button can have (the extension may translate it).
// Matched by label: the login screen's Guest Login button also has name=ok and
// must never be pressed, since that would connect to the game server.
let okLabels = ['OK'];
const okButton = page => page.locator('button:visible', {
  hasText: new RegExp(`^(${okLabels.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`) }).first();
// The game reacts to real mouse events only. Longer translated labels can
// overlap the button, so try a few points on it.
async function clickOk(page) {
  const btn = okButton(page);
  const box = await btn.boundingBox().catch(() => null);
  if (!box) return;
  for (const [x, y] of [[0.5, 0.5], [0.5, 0.92], [0.5, 0.08], [0.95, 0.5], [0.05, 0.5]]) {
    try { await btn.click({ position: { x: box.width * x, y: box.height * y }, timeout: 1500 }); break; } catch (e) { /* covered */ }
  }
}
async function dismissSplash(page) {
  await page.waitForTimeout(1500);
  await clickOk(page);
  await page.waitForTimeout(1500);
}
// Presses the OK button until `done` (run in the page, with `arg`) holds. False if it never does.
async function pressOkUntil(page, done, arg) {
  for (let i = 0; i < 10; i++) {
    await clickOk(page);
    if (await page.waitForFunction(done, arg, { timeout: 3000 }).then(() => true, () => false)) return true;
  }
  return false;
}

async function setMode(ctx, id, mode) {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/popup.html`);
  await p.check(`input[value="${mode}"]`);
  await p.waitForTimeout(800);
  const on = await p.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
  await p.close();
  return on;
}

// The rulesets enabled, read from the extension's popup page.
async function enabledRulesets(ctx, id) {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/popup.html`);
  await p.waitForTimeout(1000); // background.js runs as the extension starts
  const on = await p.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
  await p.close();
  return on;
}

// The popup's "Debug recorder" checkbox (content/recorder.js).
async function setDebug(ctx, id, on) {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/popup.html`);
  await p.setChecked('#debug', on);
  await p.waitForTimeout(500);
  const v = await p.evaluate(() => chrome.storage.local.get({ debug: false }).then(r => r.debug));
  await p.close();
  return v;
}
// The recorder's export from this tab: the event the popup's Export sends (through
// content/bridge.js), and the download it makes, as a player gets it.
const debugParts = [];
async function exportDebug(page, where) {
  if (!debugOut) return;
  await page.waitForTimeout(3500); // two scans: the last screen settles
  const ok = await page.locator('#tb-debug').waitFor({ timeout: 5000 }).then(() => true, () => false);
  check(ok, `${where}: debug recorder counter shown`);
  if (!ok) return;
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }),
    page.evaluate(() => window.dispatchEvent(new CustomEvent('tenhou-i18n-debug-export')))]);
  const d = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check(d.format === 1 && Object.keys(d.screens).length > 0, `${where}: debug export with ${Object.keys(d.screens).length} screens, ` +
    `${d.missed.filter(m => !m.name && !m.expected).length} missed, ${d.canvas.filter(c => !c.expected).length} canvas, ${d.overflow.length} overflow`);
  debugParts.push(d);
}
// One export from the tabs' exports (/3/ and /4/ ran in different tabs).
function saveDebug() {
  if (!debugOut || !debugParts.length) return;
  const out = Object.assign({}, debugParts[0]);
  for (const k of ['missed', 'canvas', 'alerts', 'overflow']) out[k] = debugParts.flatMap(d => d[k]);
  out.screens = Object.assign({}, ...debugParts.map(d => d.screens));
  out.clients = [...new Set(debugParts.flatMap(d => d.clients))].sort();
  out.started = debugParts.map(d => d.started).sort()[0];
  fs.writeFileSync(debugOut, JSON.stringify(out, null, 1));
  console.log(`debug export: ${debugOut}`);
}

// /3/ replay, opened afresh: past the start notice, up to the intro panel (players, rules).
// Waits for each screen rather than a set time: a click that reaches the game before it is
// ready is lost, and on a slow machine the panels come later. Returns what went wrong, or ''.
async function openReplay(page) {
  await page.goto(`${GAME}?log=${logId}&tw=0`, { waitUntil: 'networkidle', timeout: 60000 });
  // the start notice: its OK sits next to the language button, which goes with it
  if (!(await page.locator('button[name=lang]:visible').waitFor({ timeout: 30000 }).then(() => true, () => false))) return 'no start notice';
  if (!(await pressOkUntil(page, () => ![...document.querySelectorAll('button[name=lang]')].some(b => b.getBoundingClientRect().width > 0)))) return 'the start notice stayed';
  // the intro panel: the player names, and its OK
  if (!(await page.locator('[class^="popup_un"]:visible').first().waitFor({ timeout: 30000 }).then(() => true, () => false))) return 'no intro panel';
  if (!(await okButton(page).waitFor({ timeout: 10000 }).then(() => true, () => false))) return 'no OK on the intro panel';
  return '';
}
// Closes the intro panel with its OK: the replay table is next.
async function closeIntro(page) {
  return pressOkUntil(page, labels => ![...document.querySelectorAll('button')]
    .some(b => b.getBoundingClientRect().width > 0 && labels.includes(b.textContent.replace(/\s+/g, ' ').trim())), okLabels);
}

// Replay: intro panel, then step to the first round result.
async function replay(page, name) {
  const err = await openReplay(page);
  if (err) check(false, `/3/ replay: ${err}`);
  const intro = await text(page);
  const names = await page.evaluate(() => [...document.querySelectorAll('[class^="popup_un"]')].map(e => e.textContent));
  await shot(page, `${name}_replay_intro`);
  if (!err && !(await closeIntro(page))) check(false, '/3/ replay: the intro panel stayed');
  let result = '';
  for (let i = 0; i < 450; i++) {
    await page.mouse.click(1066, 408);
    await page.waitForTimeout(60);
    const t = await text(page);
    if (/\d+\s*(符|fu)/i.test(t) || /流局/.test(t)) { result = t; break; }
  }
  await page.waitForTimeout(400);
  result = await text(page);
  await shot(page, `${name}_replay_result`);
  return { intro, result, names };
}

// ---- layout checks (translated languages): what the extension rearranges on the table.
// They run on the same replay, reading the page, so a client update that moves things
// shows up here. Coordinates are for the 1280x800 viewport.
const visibleRows = (page, sel) => page.$$eval(sel, a => a.filter(e => e.getBoundingClientRect().width > 0).map(e => ({
  text: e.innerText.replace(/\s+/g, ' ').trim(), html: e.innerHTML, h: e.getBoundingClientRect().height,
  fs: parseFloat(getComputedStyle(e).fontSize), lh: parseFloat(getComputedStyle(e).lineHeight) || 0 })));
const fontOf = (page, sel) => page.$eval(sel, e => getComputedStyle(e).fontFamily).catch(() => '');
// Closes an open pop-up list by clicking its backdrop. Only when one is open: a click on the
// bare page while a result is shown trips an error in the game itself (extension on or off).
async function closeMenus(page) {
  if (await page.$('.fixed-select')) { await page.mouse.click(5, 5); await page.waitForTimeout(500); }
}

// /3/: opens the replay afresh and steps it to the end-of-game screen, waiting at each stage
// for the game to show the next one (see openReplay). Returns { end } (the extension's
// heading, measured) or { why } (where it stopped).
async function endOfGameT3(page, endText) {
  const err = await openReplay(page);
  if (err) return { why: err };
  if (!(await closeIntro(page))) return { why: 'the intro panel stayed' };
  // the list of deals, from the menu (its items end in the game's ▼), and the last deal in it
  const rows = page.locator('.fixed-select > .A[id^="#ts-"]');
  for (let i = 0; i < 5 && !(await rows.count()); i++) {
    await closeMenus(page);
    await page.mouse.click(1066, 606);
    if (!(await page.waitForFunction(() => { const e = document.elementFromPoint(640, 447); return e && /▼/.test(e.textContent); }, null, { timeout: 3000 }).then(() => true, () => false))) continue;
    await page.mouse.click(640, 447);
    await rows.first().waitFor({ timeout: 3000 }).catch(() => {});
  }
  if (!(await rows.count())) return { why: 'the list of deals did not open' };
  await rows.last().click();
  if (!(await page.waitForFunction(() => !document.querySelector('.fixed-select'), null, { timeout: 5000 }).then(() => true, () => false))) return { why: 'the list of deals stayed open' };
  // step until the game shows the end-of-game heading: the game's own (the extension marks it
  // .tb-heading a frame later), in the translation or, untranslated, 終局. Never click past it.
  const origin = await page.evaluate(() => performance.timeOrigin);
  // A dialog on screen (a hand's result): the text shown, else ''. After a click on one the
  // game takes a moment (~250 ms after the last hand) to show the next screen, and a click
  // in between can be taken for one on that screen, the end of game included: so wait for
  // the dialog to change before clicking again.
  const dialog = () => [...document.querySelectorAll('button')].some(b => b.getBoundingClientRect().width > 0)
    ? document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  let state = '';
  for (let i = 0; i < 3000 && !state; i++) {
    state = await page.evaluate(([want, origin]) => {
      if (performance.timeOrigin !== origin) return 'left';
      return [...document.querySelectorAll('div[style*="cwTeX-Q-Kai-T"][style*="400%"], div.tb-heading')]
        .some(e => e.getBoundingClientRect().height > 0 && [want, '終局'].includes(e.textContent.trim())) ? 'end' : '';
    }, [endText, origin]).catch(() => 'left');
    if (state) break;
    const shown = await page.evaluate(dialog).catch(() => '');
    await page.mouse.click(1066, 408);
    if (shown) await page.waitForFunction(`(${dialog})() !== ${JSON.stringify(shown)}`, null, { timeout: 5000 }).catch(() => {});
    else await page.waitForTimeout(40);
  }
  if (state === 'left') return { why: 'the game left the replay (back to its start notice) before the end screen' };
  if (!state) return { why: 'no end screen after 3000 steps' };
  // the extension's heading, once laid out and with its fonts in
  const tagged = await page.waitForFunction(want => [...document.querySelectorAll('div.tb-heading')]
    .some(e => e.getBoundingClientRect().height > 0 && e.textContent.trim() === want), endText, { timeout: 5000 }).then(() => true, () => false);
  if (!tagged) return { why: `the game shows the end screen, but no heading the extension marked reads ${JSON.stringify(endText)}` };
  // (the screen fades in: let it finish, for the screenshot)
  await page.waitForFunction(want => {
    let e = [...document.querySelectorAll('div.tb-heading')].find(x => x.textContent.trim() === want);
    for (; e; e = e.parentElement) if (getComputedStyle(e).opacity !== '1') return false;
    return true;
  }, endText, { timeout: 5000 }).catch(() => {});
  return { end: await page.evaluate(async want => {
    await document.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const e = [...document.querySelectorAll('div.tb-heading')].find(x => x.getBoundingClientRect().height > 0 && x.textContent.trim() === want);
    return { t: e.textContent.trim(), h: e.getBoundingClientRect().height, fs: parseFloat(getComputedStyle(e).fontSize), f: getComputedStyle(e).fontFamily };
  }, endText) };
}

async function layoutT3(page, name, endText) {
  // the win result (the replay stands at the first result): value as a header, points below
  const head = await page.$eval('.tbt-total .tbt-head', e => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
  const pts = await page.$eval('.tbt-total .tbt-pts', e => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
  // (the extension spaces these with margins, so innerText has no spaces: "4Han30fu")
  check(/\S/.test(head) && !/\d{3}/.test(head), `/3/ win: value as a header: ${JSON.stringify(head)}`);
  check(/^\d[\d-]*\D/.test(pts) && !/[符飜]/.test(head + pts), `/3/ win: points on their own line: ${JSON.stringify(pts)}`);
  check(/TB Noto Serif/.test(await fontOf(page, '.tbt-total .tbt-head')), '/3/ win: header in Noto Serif');
  // yaku: each row on one line (a name that wraps is twice as tall as the line)
  const rows = await page.$$eval('tr[id^=yaku]', a => a.map(r => ({ h: r.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(r.cells[0]).fontSize), t: r.innerText.replace(/\s+/g, ' ') })));
  check(rows.length > 0 && rows.every(r => r.h < r.lh * 1.9), `/3/ win: ${rows.length} yaku rows, each on one line`);
  await shot(page, `${name}_layout_win`);
  // menus: list of deals (Ron/Tsumo boxes, smaller), player list (Dan · R · name)
  await closeMenus(page);
  await page.mouse.click(1066, 606); await page.waitForTimeout(800);
  await page.mouse.click(640, 447); await page.waitForTimeout(900);
  const deals = await visibleRows(page, '.fixed-select > .A[id^="#ts-"]');
  check(deals.length > 0 && deals.some(d => /tbd-(ron|tsumo)/.test(d.html)), `/3/ deals: ${deals.length} rows, Ron/Tsumo boxed`);
  const dealFs = await page.$eval('.fixed-select', e => getComputedStyle(e).fontSize).catch(() => '');
  check(parseFloat(dealFs) < 25, `/3/ deals: list smaller than the game's (${dealFs})`);
  await shot(page, `${name}_layout_deals`);
  await closeMenus(page);
  await page.mouse.click(1066, 606); await page.waitForTimeout(800);
  await page.mouse.click(640, 606); await page.waitForTimeout(900);
  const players = await visibleRows(page, '.fixed-select > .A[id^="#tw-"][data-tbp]');
  check(players.length === 4 && players.every(p => /·\s*R\s*\d+\s*·/.test(p.text)), `/3/ players: "Dan · R · name": ${JSON.stringify(players.map(p => p.text))}`);
  await shot(page, `${name}_layout_players`);
  await closeMenus(page);
  // end of game: a fresh replay (stepping after the menus were used trips an error in the
  // game itself, extension on or off), jump to the last deal, step to the end; the heading
  // on one line, in Noto Serif. Each step waits for what the game shows, not for a set time:
  // a click that reaches the game before it is ready, or one past the end screen (which
  // sends the game back to its start notice), is lost and the rest of the step with it.
  const { end, why } = await endOfGameT3(page, endText);
  check(!!end, `/3/ end of game reached: ${end ? JSON.stringify(end.t) : why}`);
  if (end) {
    check(end.h < end.fs * 1.8, `/3/ end: heading on one line (${Math.round(end.h)}px for ${Math.round(end.fs)}px text)`);
    check(/TB Noto Serif/.test(end.f), '/3/ end: heading in Noto Serif');
  }
  await shot(page, `${name}_layout_end`);
}

async function layoutT4(ctx, name) {
  const page = await ctx.newPage();
  page.on('pageerror', e => check(false, `/4/ page error: ${e.message}`));
  await page.goto(`https://tenhou.net/4/?log=${logId}&tw=0`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);
  for (let i = 0; i < 3; i++) { await page.locator('button:visible', { hasText: new RegExp(`^(${okLabels.join('|')})$`) }).first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(1200); }
  for (let i = 0; i < 30; i++) { await page.keyboard.press('ArrowRight').catch(() => {}); await page.waitForTimeout(80); }
  await page.waitForTimeout(800);
  // plates: the rank in Noto Serif at 85%, fitted to the plate
  // (a plate the extension resized no longer says 65px: it keeps the size in data-tbfs)
  const plates = await page.$$eval('div[style*="65px"][style*="cwTeX-Q-Kai-T"], div.tb-plate', a => a.filter(e => e.textContent).map(e => { const r = document.createRange(); r.selectNodeContents(e); return { f: getComputedStyle(e).fontFamily, w: Math.round(r.getBoundingClientRect().width) }; }));
  check(plates.length >= 4 && plates.every(p => /TB Noto Serif Kai/.test(p.f) && p.w <= 155), `/4/ plates: rank in Noto Serif, within the plate (${plates.map(p => p.w).join(', ')}px)`);
  // player list and list of deals
  await page.locator('#c34').click(); await page.waitForTimeout(1200);
  const players = await page.$$eval('button[name^="c14-"][data-tbp]', a => a.map(b => b.innerText.replace(/\s+/g, ' ').trim()));
  check(players.length === 4 && players.every(p => /·\s*R\s*\d+\s*·/.test(p)), `/4/ players: "Dan · R · name": ${JSON.stringify(players.slice(0, 2))}…`);
  await page.mouse.click(5, 5); await page.waitForTimeout(500);
  await page.locator('#c35').click(); await page.waitForTimeout(1200);
  const deals = await page.$$eval('button[name^="c17-"]', a => a.map(b => b.innerText.replace(/\s+/g, ' ').trim()));
  check(deals.length > 0 && !deals.some(d => /ロン|放銃/.test(d)), `/4/ deals: no untranslated ロン/放銃 (${deals.length} rows)`);
  // only Tsumo and Ron in colour: the round wind (the row's first box) has none
  const boxes = await page.$$eval('button[name^="c17-"]', a => a.map(b => [...b.querySelectorAll(':scope > span')]
    .filter(s => getComputedStyle(s).backgroundColor !== 'rgba(0, 0, 0, 0)').map(s => s.textContent.trim())));
  check(boxes.some(x => x.length === 1) && boxes.every(x => x.length <= 1), `/4/ deals: only Tsumo or Ron in colour (${JSON.stringify(boxes.slice(0, 3))})`);
  await shot(page, `${name}_t4_deals`);
  await page.mouse.click(5, 5); await page.waitForTimeout(500);
  // the first win result: header and points as on /3/
  let tot = null;
  for (let i = 0; i < 400 && !tot; i++) {
    await page.keyboard.press('ArrowRight').catch(() => {}); await page.waitForTimeout(60);
    tot = await page.$eval('.tbt-total', e => ({ head: e.querySelector('.tbt-head').innerText.replace(/\s+/g, ' ').trim(), pts: e.querySelector('.tbt-pts').innerText.replace(/\s+/g, ' ').trim() })).catch(() => null);
  }
  check(!!tot && /\S/.test(tot.head) && /^\d[\d-]*\D/.test(tot.pts) && !/[符飜]/.test(tot.head + tot.pts), `/4/ win: header and points: ${tot && JSON.stringify(tot)}`);
  await page.waitForTimeout(2500);
  await shot(page, `${name}_t4_win`);
  // tiles (content/tiles4.js): the popup's Lighten, MJ faces, EMA backs and numbers are on for this run, so the tiles drawn were lightened
  const lit = Number(await page.evaluate(() => document.documentElement.dataset.tbTiles4 || 0));
  check(lit >= 10, `/4/ tiles: lightened as they are drawn (${lit})`);
  // and the faces are MJ's, drawn onto each tile's face
  const mjFaces = Number(await page.evaluate(() => document.documentElement.dataset.tbTiles4Mj || 0));
  check(mjFaces >= 10, `/4/ tiles: MJ faces drawn (${mjFaces})`);
  // and the face-down tiles (the walls, the hand across) have the EMA picture
  const backs4 = Number(await page.evaluate(() => document.documentElement.dataset.tbBacks4 || 0));
  check(backs4 >= 5, `/4/ tiles: EMA backs drawn (${backs4})`);
  // and the suits and winds have their numbers
  const numbers4 = Number(await page.evaluate(() => document.documentElement.dataset.tbNumbers4 || 0));
  check(numbers4 >= 10, `/4/ tiles: numbers drawn (${numbers4})`);
  await exportDebug(page, '/4/');
  await page.close();
}

(async () => {
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) throw new Error(`${extDir} has no manifest.json; run tools/build_extension.py`);
  const id = extensionId(extDir);
  const info = JSON.parse(fs.readFileSync(path.join(extDir, 'build-info.json'), 'utf8'));
  // the Safari copy (tools/safari_variant.py): the page script serves the string tables
  const pageTables = fs.existsSync(path.join(extDir, 'content', 'page.js'));
  const dictSrc = fs.readFileSync(path.join(extDir, 'content', 'dicts.js'), 'utf8');
  const dicts = JSON.parse(dictSrc.slice(dictSrc.indexOf('{'), dictSrc.lastIndexOf('}') + 1));
  const hard = Object.assign({}, dicts.langs.en || {}, lang !== 'en' ? dicts.langs[lang] || {} : {});
  // the yaku as the page shows them: WRC romaji, or the game's own names in Chinese and Korean (the
  // language's own names with --local-yaku, where it has them)
  if (lang !== 'ja' && dicts.romaji && !(localYakuOpt && dicts.langs[lang])) for (const [k, v] of Object.entries(dicts.romaji)) hard[k] = ['zh', 'ko'].includes(lang) ? k : v;
  const shown = v => (v === '<empty>' ? '' : v.trim());
  if (hard.OK) okLabels = ['OK', shown(hard.OK)];

  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenhou-ext-'));
  const launch = () => chromium.launchPersistentContext(userDir, {
    channel: 'chromium', // full Chromium in new headless mode: needed for extensions
    headless: true,
    viewport: { width: 1280, height: 800 },
    locale: 'ja-JP', // so the game starts in Japanese, as for a new player
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--mute-audio'], // no game sounds
  });
  let ctx = await launch();

  // ---------------------------------------------------------------- community
  let on = await setMode(ctx, id, 'community');
  check(on.includes('community'), `popup: community mode (${on})`);
  if (debugOut) check(await setDebug(ctx, id, true), 'popup: debug recorder on');
  if (localYakuOpt) {
    const pp = await ctx.newPage();
    await pp.goto(`chrome-extension://${id}/popup.html`);
    await pp.setChecked('#local-yaku', true);
    await pp.waitForTimeout(500);
    check(await pp.evaluate(() => chrome.storage.local.get({ localYaku: false }).then(r => r.localYaku)), 'popup: translated yaku names on');
    await pp.close();
  }
  // the tile options (content/tiles.js): MJ faces, EMA backs, lightened, with numbers; checked in the replay
  {
    const pp = await ctx.newPage();
    await pp.goto(`chrome-extension://${id}/popup.html`);
    await pp.selectOption('#tiles', 'mj');
    await pp.selectOption('#back', 'ema');
    await pp.setChecked('#lighten', true);
    await pp.setChecked('#numbers', true);
    await pp.waitForTimeout(500);
    const t = await pp.evaluate(() => chrome.storage.local.get({ tiles: 'stock', back: 'stock', lighten: false, numbers: false }));
    check(t.tiles === 'mj' && t.back === 'ema' && t.lighten === true && t.numbers === true, `popup: tiles MJ, EMA backs, lightened, with numbers (${JSON.stringify(t)})`);
    await pp.close();
  }
  const page = await ctx.newPage();
  // What the /3/ table centre is drawn with, as it reaches the canvas (this runs before the
  // extension's wrappers, so it sees their result): [text, font] per draw, the first 600.
  await page.addInitScript(() => {
    const log = window.__tbCentre = [];
    const C = CanvasRenderingContext2D.prototype, fill = C.fillText;
    C.fillText = function (t, ...rest) {
      const c = this.canvas;
      if (c && c.style && c.style.marginTop && log.length < 600) log.push([String(t), String(this.font)]);
      return fill.call(this, t, ...rest);
    };
    // the calls voiced on the table (/3/ span.tsv): their text and font, a moment after they show
    const calls = window.__tbCalls = [];
    new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.tagName === 'SPAN' && n.classList.contains('tsv'))
      setTimeout(() => { if (calls.length < 50) calls.push([n.textContent.trim(), getComputedStyle(n).fontFamily]); }, 200); })
      .observe(document, { subtree: true, childList: true });
    // a game history as content/history.js keeps it in a game: one hand, East 1 Honba 1, a ron
    // by the player (seat 0) on seat 1
    try {
      sessionStorage.setItem('tb-history', JSON.stringify({ names: ['', 'B', 'C', 'D'],
        hands: [{ seed: [0, 1], tag: 'AGARI', who: 0, from: 1, sc: [250, 29, 250, -29, 250, 0, 250, 0] }] }));
    } catch (e) { /* storage blocked */ }
  });
  page.on('pageerror', e => check(false, `page error: ${e.message} @ ${(e.stack || '').split('\n').slice(1, 3).map(l => l.trim().replace(/\(.*\//, '(')).join(' < ')}`));
  const table = watchTable(page);
  await page.goto(GAME, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissSplash(page);
  check(/お試しゲストログイン/.test(await text(page)), 'game starts in Japanese');
  let fst = await fontState(page);
  check(!fst.style && !/TB Noto/.test(fst.button + fst.canvas), `Japanese: no font change (canvas: ${fst.canvas})`);

  // The player picks the language with the game's own button; the game reloads.
  await page.locator('button[name=lang]:visible').click();
  await page.waitForTimeout(800);
  await Promise.all([
    page.waitForEvent('load', { timeout: 60000 }),
    page.locator(`[id="#lang-${lang}"]`).click(),
  ]);
  await page.waitForLoadState('networkidle');
  await dismissSplash(page);
  const login = await text(page);
  await shot(page, `community_${lang}_login`);
  check(!/お試しゲストログイン/.test(login), `after picking "${lang}" in the game, the login screen is no longer Japanese: ${JSON.stringify(login.slice(0, 50))}`);
  if (Object.keys(info.fonts || {}).length && lang !== 'ja') {
    fst = await fontState(page);
    check(fst.style && /^"TB Noto Sans"/.test(fst.button), `page text in Noto: ${fst.button}`);
    // the Kai font's size is scaled (KAI_SCALE 0.85 in content/hardcoded.js): 30px -> 25.5px
    check(/^25\.5px "TB Noto Sans".*cwTeX-Q-Kai-T, icons2, serif$/.test(fst.canvas), `canvas text in Noto at 85% for the Kai font, game's fonts kept after it: ${fst.canvas}`);
    check(fst.loaded, 'Noto Sans loaded');
  }
  check(!!table.url, `game requested the ${lang} table`);
  if (info.community.includes(lang)) {
    const want = fs.readFileSync(path.join(extDir, 'tables', 'community', `${lang}.json`), 'utf8');
    if (pageTables) {
      const handed = await page.evaluate(() => document.documentElement.dataset.tbTable);
      check(table.url && table.url.startsWith('blob:') && table.blobs.includes(want) && String(handed).split(' ').includes(lang),
        `${lang} table handed to the game by the page script, as in Safari (${table.url})`);
    } else {
      check(table.url && table.url.startsWith('chrome-extension://') && table.body === want,
        `${lang} table served from the extension (${table.url})`);
    }
  } else {
    check(table.url && table.url.includes('cdn.tenhou.net'), `no community ${lang} table bundled; Tenhou's is used (${table.url})`);
  }

  const r = await replay(page, `community_${lang}`);
  // BunATen's own words follow the game's language: content/menu.js keeps it in storage.local,
  // the popup reads it; the build's words (content/words.js) for that language, else English
  {
    let words = {};
    try { const s = fs.readFileSync(path.join(extDir, 'content', 'words.js'), 'utf8'); words = JSON.parse(s.slice(s.indexOf('=') + 1).trim().replace(/;$/, '')); } catch (e) { /* none */ }
    const want = ((words[lang] || {})['Enable@bunaten']) || ((words.en || {})['Enable@bunaten']) || 'Enable';
    const pp = await ctx.newPage();
    await pp.goto(`chrome-extension://${id}/popup.html`);
    await pp.waitForTimeout(600);
    const got = (await pp.locator('[data-ui="Enable"]').innerText()).trim();
    await pp.close();
    check(got === want, `popup in the game's language (${lang}): "${got}"`);
  }
  // The game history's words (content/history.js), from the dictionaries: none left in Japanese
  // for the page's translation to guess at ("1本場" read "1 honba" there, from the lobby's rules)
  const hist = await page.evaluate(() => new Promise(done => {
    window.addEventListener('tenhou-i18n-history', e => done(JSON.parse(e.detail).rows), { once: true });
    window.dispatchEvent(new CustomEvent('tenhou-i18n-history-request'));
    setTimeout(() => done(null), 3000);
  }));
  const h0 = hist && hist[0], words = h0 ? [h0.wind, h0.round, h0.honba, h0.label, h0.winner].join('|') : '';
  check(!!h0 && (lang === 'ja' || !/[\u3040-\u9fff]/.test(words)) && /1/.test(h0.honba),
    `game history in ${lang} from the dictionaries (${words || JSON.stringify(hist)})`);
  // the tile sheets the game loaded, rebuilt by content/tiles.js (faces and their tint sheets)
  const rebuilt = Number(await page.evaluate(() => document.documentElement.dataset.tbTiles || 0));
  check(rebuilt >= 5, `/3/ tiles: sheets rebuilt for MJ faces, lightening and numbers (${rebuilt})`);
  // the face-down tiles with the EMA picture: flat (bottom and top, sides), standing (across, sides)
  const backs = Number(await page.evaluate(() => document.documentElement.dataset.tbBacks || 0));
  check(backs >= 5, `/3/ tiles: EMA backs drawn for the flat and standing face-down tiles (${backs})`);
  // Yaku in WRC romaji; the game's own names in Chinese and Korean; the language's own names
  // with "Translated yaku names", where it has them
  if (lang !== 'ja' && dicts.romaji && dicts.romaji['門前清自摸和']) {
    const want = shown(hard['門前清自摸和']), ro = dicts.romaji['門前清自摸和'];
    const how = ['zh', 'ko'].includes(lang) ? "the game's own yaku names" : want === ro ? 'WRC romaji' : 'translated yaku names';
    check(r.result.includes(want) && (want === ro || !r.result.includes(ro)), `${how}: 門前清自摸和 shown as ${JSON.stringify(want)}`);
  }
  // /3/ table centre: the round name ("Este" "1") in Noto Serif, at any window size
  if (hard['東'] && lang !== 'ja' && Object.keys(info.fonts || {}).length) {
    const wind = shown(hard['東']);
    const drawn = (await page.evaluate(() => window.__tbCentre || [])).filter(([t]) => t.trim() === wind);
    const fonts = [...new Set(drawn.map(d => d[1]))];
    check(drawn.length > 0 && fonts.every(f => /^[\d.]+px "TB Noto Serif"/.test(f)), `/3/ centre: round name in Noto Serif (${JSON.stringify(wind)}: ${fonts.join(' / ') || 'not drawn'})`);
    // the calls voiced on the table (Riichi, Tsumo in this replay's first hand) in serif
    const calls = await page.evaluate(() => window.__tbCalls || []);
    check(calls.length > 0 && calls.every(([, f]) => /^"?TB Noto Serif/.test(f)), `/3/ calls voiced on the table in Noto Serif: ${JSON.stringify(calls.map(c => c[0]))}${calls.some(([, f]) => !/^"?TB Noto Serif/.test(f)) ? ` (${calls.map(c => c[1]).join(' / ')})` : ''}`);
  }
  if (Object.keys(hard).length) {
    for (const k of ['對局', '立直', '符', '飜']) {
      if (!hard[k]) continue;
      const src = k === '對局' ? r.intro : r.result;
      check(src.includes(shown(hard[k])), `hardcoded ${k} shown as ${JSON.stringify(shown(hard[k]))}`);
    }
    const leftover = ['對局', '立直', '符', '飜'].filter(k => hard[k] && hard[k] !== k && (k === '對局' ? r.intro : r.result).includes(k));
    check(!leftover.length, `no untranslated ${leftover.join(' ') || 'yaku/han/fu'} left where a translation exists`);
  } else {
    check(r.intro.includes('對局'), `no hardcoded-text translations for ${lang}: game text unchanged`);
  }
  check(r.names.length === 4 && r.names.every(n => /さん$|^私$/.test(n)), `player names untouched: ${JSON.stringify(r.names)}`);
  if (Object.keys(hard).length && lang !== 'ja') {
    await layoutT3(page, `community_${lang}`, shown(hard['終局'] || '終局'));
    await layoutT4(ctx, `community_${lang}`);
  }
  await exportDebug(page, '/3/');
  await page.close();
  saveDebug();
  if (debugOut) check(!(await setDebug(ctx, id, false)), 'popup: debug recorder off');

  // ---------------------------------------------------------------- off
  on = await setMode(ctx, id, 'off');
  check(on.length === 0, `popup: off (${on})`);
  // Off survives the extension being loaded again (a restart here; an update or a reload
  // for players): the browser turns the manifest's rulesets back on, and background.js
  // turns them off again to match the saved mode.
  await ctx.close();
  ctx = await launch();
  on = await enabledRulesets(ctx, id);
  check(on.length === 0, `off after the extension is loaded again (${on})`);
  const p3 = await ctx.newPage();
  const t3 = watchTable(p3);
  await p3.goto(GAME, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissSplash(p3);
  check(t3.url && t3.url.includes('cdn.tenhou.net'), `table comes from Tenhou (${t3.url})`);
  fst = await fontState(p3);
  check(!fst.style && !/TB Noto/.test(fst.button + fst.canvas), 'off: no font change');
  const err = await openReplay(p3);
  check((await text(p3)).includes('對局'), `hardcoded text left as the game has it${err ? ` (replay: ${err})` : ''}`);
  if (!err) await closeIntro(p3);
  await p3.waitForTimeout(1500);
  check(!(await p3.evaluate(() => document.documentElement.dataset.tbTiles || document.documentElement.dataset.tbBacks)), 'off: tile sheets as Tenhou serves them (tile options ignored)');

  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
  console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
