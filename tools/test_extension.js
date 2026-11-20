#!/usr/bin/env node
// Loads the unpacked extension into Chromium and checks it against the live
// game the way a player uses it:
//   1. the game starts in Japanese; the player picks a language with the game's
//      own language button; the page reloads in that language
//   2. community mode: the language's string table comes from the extension (if
//      bundled) and hardcoded text (yaku, ranks, han/fu...) is translated, in a
//      replay of a public game, without touching player names
//   3. ids mode: table strings show ⟦ID⟧ and hardcoded text shows ⟪text⟫
//   4. off mode: Tenhou's own text, nothing changed
// Fonts: no change while the game is in Japanese or the extension is off;
// otherwise page and canvas text use the bundled Noto fonts.
// Modes are switched through the extension's popup page.
//
// Usage: node tools/test_extension.js [dist/extension] [--lang=es]
//                                     [--log=GAME_LOG_ID] [--shots=dir]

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

function watchTable(page) {
  const seen = { url: null, body: null };
  page.on('response', async r => {
    if (r.request().resourceType() !== 'xhr') return;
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
async function dismissSplash(page) {
  await page.waitForTimeout(1500);
  const re = new RegExp(`^(⟪OK⟫|⟪⟫)?(${okLabels.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`);
  const btn = page.locator('button:visible', { hasText: re }).first();
  // The game reacts to real mouse events only. In ids mode longer labels can
  // overlap the button, so try a few points on it.
  const box = await btn.boundingBox().catch(() => null);
  if (!box) return;
  for (const [x, y] of [[0.5, 0.5], [0.5, 0.92], [0.5, 0.08], [0.95, 0.5], [0.05, 0.5]]) {
    try { await btn.click({ position: { x: box.width * x, y: box.height * y }, timeout: 1500 }); break; } catch (e) { /* covered */ }
  }
  await page.waitForTimeout(1500);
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

// Replay: intro panel, then step to the first round result.
async function replay(page, name) {
  await page.goto(`${GAME}?log=${logId}&tw=0`, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissSplash(page);
  await page.waitForTimeout(3500);
  const intro = await text(page);
  const names = await page.evaluate(() => [...document.querySelectorAll('[class^="popup_un"]')].map(e => e.textContent));
  await shot(page, `${name}_replay_intro`);
  await page.mouse.click(593, 522);
  await page.waitForTimeout(800);
  let result = '';
  for (let i = 0; i < 450; i++) {
    await page.mouse.click(1066, 408);
    await page.waitForTimeout(60);
    const t = await text(page);
    if (/\d+\s*(符|fu|⟪符⟫)/i.test(t) || /流局/.test(t)) { result = t; break; }
  }
  await page.waitForTimeout(400);
  result = await text(page);
  await shot(page, `${name}_replay_result`);
  return { intro, result, names };
}

(async () => {
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) throw new Error(`${extDir} has no manifest.json; run tools/build_extension.py`);
  const id = extensionId(extDir);
  const info = JSON.parse(fs.readFileSync(path.join(extDir, 'build-info.json'), 'utf8'));
  const dictSrc = fs.readFileSync(path.join(extDir, 'content', 'dicts.js'), 'utf8');
  const dicts = JSON.parse(dictSrc.slice(dictSrc.indexOf('{'), dictSrc.lastIndexOf('}') + 1));
  const hard = Object.assign({}, dicts.langs.en || {}, lang !== 'en' ? dicts.langs[lang] || {} : {});
  const shown = v => (v === '<empty>' ? '' : v.trim());
  if (hard.OK) okLabels = ['OK', shown(hard.OK)];

  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenhou-ext-'));
  const ctx = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium', // full Chromium in new headless mode: needed for extensions
    headless: true,
    viewport: { width: 1280, height: 800 },
    locale: 'ja-JP', // so the game starts in Japanese, as for a new player
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });

  // ---------------------------------------------------------------- community
  let on = await setMode(ctx, id, 'community');
  check(on.includes('community') && !on.includes('ids'), `popup: community mode (${on})`);
  const page = await ctx.newPage();
  page.on('pageerror', e => check(false, `page error: ${e.message}`));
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
    check(/^30px "TB Noto Sans".*cwTeX-Q-Kai-T, icons2, serif$/.test(fst.canvas), `canvas text in Noto, game's fonts kept after it: ${fst.canvas}`);
    check(fst.loaded, 'Noto Sans loaded');
  }
  check(!!table.url, `game requested the ${lang} table`);
  if (info.community.includes(lang)) {
    const want = fs.readFileSync(path.join(extDir, 'tables', 'community', `${lang}.json`), 'utf8');
    check(table.url && table.url.startsWith('chrome-extension://') && table.body === want,
      `${lang} table served from the extension (${table.url})`);
  } else {
    check(table.url && table.url.includes('cdn.tenhou.net'), `no community ${lang} table bundled; Tenhou's is used (${table.url})`);
  }

  const r = await replay(page, `community_${lang}`);
  if (Object.keys(hard).length) {
    for (const k of ['對局', '立直', '符', '飜']) {
      if (!hard[k]) continue;
      const src = k === '對局' ? r.intro : r.result;
      check(src.includes(shown(hard[k])), `hardcoded ${k} shown as ${JSON.stringify(shown(hard[k]))}`);
    }
    const leftover = ['對局', '立直', '符', '飜'].filter(k => hard[k] && (k === '對局' ? r.intro : r.result).includes(k));
    check(!leftover.length, `no untranslated ${leftover.join(' ') || 'yaku/han/fu'} left where a translation exists`);
  } else {
    check(r.intro.includes('對局'), `no hardcoded-text translations for ${lang}: game text unchanged`);
  }
  check(r.names.length === 4 && r.names.every(n => /さん$|^私$/.test(n)), `player names untouched: ${JSON.stringify(r.names)}`);
  await page.close();

  // ---------------------------------------------------------------- ids
  on = await setMode(ctx, id, 'ids');
  check(on.includes('ids') && !on.includes('community'), `popup: ids mode (${on})`);
  const p2 = await ctx.newPage();
  await p2.goto(GAME, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissSplash(p2);
  check(/⟦31[012]⟧/.test(await text(p2)), 'table strings show ⟦ID⟧');
  const r2 = await replay(p2, `ids_${lang}`);
  check(/⟪(對局)?⟫/.test(r2.intro) && r2.intro.includes(hard['對局'] ? '⟪對局⟫' : '⟪⟫對局'),
    'hardcoded text is marked with ⟪…⟫ (對局 on the replay intro)');
  await p2.close();

  // ---------------------------------------------------------------- off
  on = await setMode(ctx, id, 'off');
  check(on.length === 0, `popup: off (${on})`);
  const p3 = await ctx.newPage();
  const t3 = watchTable(p3);
  await p3.goto(GAME, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissSplash(p3);
  check(t3.url && t3.url.includes('cdn.tenhou.net'), `table comes from Tenhou (${t3.url})`);
  check(!/[⟦⟪]/.test(await text(p3)), 'no markers');
  fst = await fontState(p3);
  check(!fst.style && !/TB Noto/.test(fst.button + fst.canvas), 'off: no font change');
  await p3.goto(`${GAME}?log=${logId}&tw=0`, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissSplash(p3);
  await p3.waitForTimeout(3500);
  check((await text(p3)).includes('對局'), 'hardcoded text left as the game has it');

  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
  console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
