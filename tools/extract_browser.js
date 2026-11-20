#!/usr/bin/env node
// Loads https://tenhou.net/3/ in headless Chromium once per UI language and
// records exactly what the game serves to the browser:
//   - the string table JSON for that language (bytes as received)
//   - the game script version the page loaded (latest.js -> NNNN.js)
//   - screenshots of the screens reachable without logging in
// With --annotate it also serves the page a modified table where every string
// is prefixed with its ID ("⟦310⟧ Guest Login"), so the screenshots show which
// ID appears where.
//
// Nothing is submitted to the game server: no login, no registration.
//
// With --log=<game log id> it also opens that log in the replay viewer
// (tenhou.net/3/?log=...) and screenshots the in-game screens. Any public log
// works, e.g. one from https://tenhou.net/sc/raw/ ; the viewer anonymises
// player names.
//
// With --preview=<file.json> (and one --langs=xx) the page gets that file instead
// of the live table for that language, so an edited translation can be checked
// in the real game before it is sent to Tenhou. Nothing is written to raw/.
//
// Usage: node tools/extract_browser.js [outDir] [--annotate] [--langs=es,en] [--log=ID]
//        node tools/extract_browser.js preview --langs=es --preview=translations/es.json [--log=ID]

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const ALL_LANGS = ['ja', 'en', 'zh', 'ko', 'ru', 'fr', 'it', 'es', 'vi', 'pt', 'de'];
const GAME_URL = 'https://tenhou.net/3/';
const TABLE_RE = /\/res\/lang\/string\d+_([a-z]+)\.json(\?|$)/;

const args = process.argv.slice(2);
const outDir = path.resolve(args.find(a => !a.startsWith('--')) || 'data');
const annotate = args.includes('--annotate');
const langArg = args.find(a => a.startsWith('--langs='));
const langs = langArg ? langArg.slice(8).split(',') : ALL_LANGS;
const logArg = args.find(a => a.startsWith('--log='));
const logId = logArg ? logArg.slice(6) : '';
const previewArg = args.find(a => a.startsWith('--preview='));
const previewFile = previewArg ? path.resolve(previewArg.slice(10)) : '';
if (previewFile && langs.length !== 1) throw new Error('--preview needs exactly one --langs=xx');
if (previewFile && annotate) throw new Error('--preview and --annotate cannot be combined');
if (logId && !/^[0-9a-z-]+$/i.test(logId)) throw new Error('--log must be a game log id like 2026112006gm-00a9-0000-692e9742');

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

function annotateTable(table) {
  const out = {};
  for (const [id, v] of Object.entries(table)) {
    out[id] = Array.isArray(v)
      ? v.map((s, i) => `⟦${id}.${i}⟧${s}`)
      : `⟦${id}⟧${v}`;
  }
  return out;
}

async function shot(page, file) {
  await page.waitForTimeout(800);
  await page.screenshot({ path: file });
}

// Click a visible <button name=...>. Returns false if none is visible.
async function clickButton(page, name) {
  const btn = page.locator(`button[name="${name}"]:visible`).first();
  if (!(await btn.count())) return false;
  await btn.click();
  return true;
}

async function closeDialog(page) {
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(300);
}

async function runLang(browser, lang, opts) {
  const { shotsDir, rawDir } = opts;
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: lang === 'ja' ? 'ja-JP' : `${lang}`,
  });
  // The game stores the chosen UI language in localStorage["lang"].
  await ctx.addInitScript(l => { try { localStorage.setItem('lang', l); } catch (e) {} }, lang);

  const result = { lang, tables: {}, scripts: [], screenshots: [] };

  if (annotate) {
    // Serve ID-prefixed tables for every language the page asks for, so
    // fallbacks (lang -> en -> ja) are annotated too. The tables come from
    // raw/ (written by a normal run), so nothing is refetched here.
    await ctx.route(TABLE_RE, async route => {
      const code = route.request().url().match(TABLE_RE)[1];
      const file = path.join(rawDir, `${code}.json`);
      if (!fs.existsSync(file)) throw new Error(`${file} missing: run without --annotate first`);
      const table = JSON.parse(fs.readFileSync(file, 'utf8'));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(annotateTable(table)),
      });
    });
  }

  if (previewFile) {
    const body = fs.readFileSync(previewFile, 'utf8');
    JSON.parse(body); // fail early on invalid JSON
    await ctx.route(TABLE_RE, async route => {
      const code = route.request().url().match(TABLE_RE)[1];
      if (code !== lang) return route.continue();
      await route.fulfill({
        status: 200, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' }, body,
      });
    });
  }

  const page = await ctx.newPage();
  page.on('response', async r => {
    const url = r.url();
    try {
      const m = url.match(TABLE_RE);
      if (m && !annotate && !previewFile && r.status() === 200) {
        const buf = await r.body();
        result.tables[m[1]] = { url, sha256: sha256(buf), bytes: buf.length };
        // en and ja are fetched on every run as fallbacks; all copies are identical.
        fs.writeFileSync(path.join(rawDir, `${m[1]}.json`), buf);
      } else if (/tenhou\.net\/3\/[^/]+\.js$/.test(url) && r.status() === 200) {
        const buf = await r.body();
        if (!result.scripts.some(x => x.url === url)) {
          result.scripts.push({ url, sha256: sha256(buf), bytes: buf.length });
        }
        if (opts.saveScript && /\/\d+\.js$/.test(url)) {
          fs.writeFileSync(path.join(rawDir, `client3_${path.basename(url)}`), buf);
        }
      }
    } catch (e) { /* body unavailable for redirects */ }
  });

  const prefix = annotate ? `annotated_${lang}` : previewFile ? `preview_${lang}` : lang;
  const take = async (screen) => {
    const file = path.join(shotsDir, `${prefix}_${screen}.png`);
    await shot(page, file);
    result.screenshots.push(path.relative(opts.outDir, file));
  };

  await page.goto(GAME_URL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);
  await take('01_splash');

  // Dismiss the event splash to reach the login screen.
  await page.locator('button:visible', { hasText: /^OK$/ }).first().click().catch(() => {});
  await page.waitForTimeout(1500);
  await take('02_login');

  if (await clickButton(page, 'lang')) { await take('03_language_menu'); await closeDialog(page); }
  // Reload to get a clean login screen before each dialog.
  const reset = async () => {
    await page.goto(GAME_URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1000);
    await page.locator('button:visible', { hasText: /^OK$/ }).first().click().catch(() => {});
    await page.waitForTimeout(1200);
  };
  await reset();
  if (await clickButton(page, 'regid')) await take('04_new_id_dialog');
  await reset();
  if (await clickButton(page, 'idcont')) await take('05_existing_id_dialog');

  // Text shown on the login screen, for a quick check of what is rendered.
  await reset();
  result.loginScreenText = (await page.evaluate(() => document.body.innerText)).trim();

  if (logId) {
    // Replay viewer. Positions are for the fixed 1280x800 viewport.
    await page.goto(`${GAME_URL}?log=${logId}&tw=0`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.locator('button:visible', { hasText: /^OK$/ }).first().click().catch(() => {});
    await page.waitForTimeout(5000);
    await take('06_replay_intro');
    await page.mouse.click(593, 522);            // OK on the intro panel
    await page.waitForTimeout(800);
    await page.mouse.click(1066, 606);           // viewer menu
    await take('07_replay_menu');
    await page.mouse.click(451, 446);            // "?" help
    await take('08_replay_help');
    await page.mouse.click(640, 480);            // OK on the help dialog
    await page.waitForTimeout(500);
    await page.mouse.click(1018, 605);           // close menu
    await page.waitForTimeout(500);
    for (let i = 0; i < 40; i++) { await page.mouse.click(1066, 408); await page.waitForTimeout(60); }
    await take('09_replay_table');
    // Step until the round-result dialog (han/fu or draw) appears.
    let found = false;
    for (let i = 0; i < 400 && !found; i++) {
      await page.mouse.click(1066, 408);
      await page.waitForTimeout(60);
      found = await page.evaluate(() => /符|流局|飜/.test(document.body.innerText));
    }
    await take(found ? '10_replay_round_result' : '10_replay_later');
  }

  await ctx.close();
  return result;
}

// The Desktop 4K client (tenhou.net/4/) loads the same string tables. Open it
// once to record which script version it runs, for the code-reference analysis.
async function captureClient4(browser, rawDir) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const scripts = [];
  page.on('response', async r => {
    const url = r.url();
    if (/tenhou\.net\/4\/\d+\.js$/.test(url) && r.status() === 200) {
      const buf = await r.body();
      if (!scripts.some(x => x.url === url)) {
        scripts.push({ url, sha256: sha256(buf), bytes: buf.length });
        fs.writeFileSync(path.join(rawDir, `client4_${path.basename(url)}`), buf);
      }
    }
  });
  await page.goto('https://tenhou.net/4/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);
  await ctx.close();
  return scripts;
}

(async () => {
  const rawDir = path.join(outDir, 'raw');
  const shotsDir = path.join(outDir, 'screenshots');
  if (!previewFile) fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });

  const browser = await chromium.launch();
  const manifest = {
    source: GAME_URL,
    extractedAt: new Date().toISOString(),
    browser: `chromium ${browser.version()}`,
    annotate,
    languages: [],
  };
  let first = true;
  for (const lang of langs) {
    process.stderr.write(`[${lang}] loading...\n`);
    const r = await runLang(browser, lang, { outDir, rawDir, shotsDir, saveScript: first && !annotate && !previewFile });
    first = false;
    if (!annotate && !previewFile && !r.tables[lang]) {
      throw new Error(`[${lang}] the page did not request a string table for this language`);
    }
    process.stderr.write(`[${lang}] ${r.screenshots.length} screenshots\n`);
    manifest.languages.push(r);
  }
  if (previewFile) manifest.preview = previewFile;
  if (!annotate && !previewFile) manifest.client4Scripts = await captureClient4(browser, rawDir);
  await browser.close();
  const mf = path.join(outDir, annotate ? 'manifest_annotated.json' : previewFile ? 'manifest_preview.json' : 'manifest.json');
  fs.writeFileSync(mf, JSON.stringify(manifest, null, 2) + '\n');
  process.stderr.write(`wrote ${mf}\n`);
})().catch(e => { console.error(e); process.exit(1); });
