#!/usr/bin/env node
// The screens behind a login, at several window sizes: signed in with a test account kept
// in a browser profile, the debug recorder (content/recorder.js) on, each client's lobby is
// walked (every section, the game pickers, the rules shown while a Join button is hovered,
// settings and their tabs, rankings) with a screenshot of each. Nothing is played: Join
// buttons, log out and guest login are never pressed.
//
// Local only: it needs a Chromium profile where someone has signed in to Tenhou once
// (--sign-in opens it visibly for that, and waits until the lobby shows the account).
// The account must not be online elsewhere: Tenhou allows one session per account, so
// everything here runs one session after another.
//
// Writes OUT/<client>-<WxH>-<n>-<screen>.png, OUT/recorder-<WxH>.json (for
// tools/compare_debug.py) and OUT/report.md (Japanese left, text that doesn't fit, per size).
//
// Usage: node tools/test_lobby.js --profile=DIR [dist/extension] [--lang=es] [--out=dist/lobby]
//          [--sizes=1024x768,1280x800,1366x768,1512x897,1920x1080,2560x1440] [--clients=3,4]
//        node tools/test_lobby.js --profile=DIR --sign-in [dist/extension]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const extDir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist/extension');
const profile = opt('profile', '');
const lang = opt('lang', 'es');
const out = path.resolve(opt('out', 'dist/lobby'));
const sizes = opt('sizes', '1024x768,1280x800,1366x768,1512x897,1920x1080,2560x1440').split(',').map(s => s.split('x').map(Number));
const clients = opt('clients', '3,4').split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (!profile) { console.error('--profile=DIR is required (a Chromium profile signed in to Tenhou; see --sign-in)'); process.exit(2); }

// Never pressed: joining a game, logging out, guest login (by name, id or label).
const FORBIDDEN = 'button[name=join], button[name=logout], button[name=c23], button[name=clearid], button[name=changeid], #pane1 button';
const FORBIDDEN_TEXT = /^(Entrar|Join|対局|Cerrar sesión|Log ?out|ログアウト|Entrar como invitado|お試しゲストログイン)$/i;

function extensionId(dir) {
  const h = crypto.createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...h].map(c => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}
const launch = (viewport, headless) => chromium.launchPersistentContext(path.resolve(profile), {
  channel: 'chromium', headless, viewport, locale: 'ja-JP', acceptDownloads: true,
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--mute-audio', ...(viewport ? [] : ['--window-size=1280,860'])] });

// A safe click: never on a forbidden button. `target` is a locator.
async function safeClick(page, target) {
  const bad = await target.evaluate((e, [sel, re]) => !!e.closest(sel) || new RegExp(re, 'i').test((e.textContent || e.value || '').replace(/\s+/g, ' ').trim()),
    [FORBIDDEN, FORBIDDEN_TEXT.source]).catch(() => true);
  if (bad) throw new Error('refused to press a forbidden button');
  await target.click({ timeout: 3000 });
}
const visibleButtons = page => page.evaluate(() => [...document.querySelectorAll('button, input[type=button], input[type=submit]')]
  .filter(b => b.getBoundingClientRect().width > 0).map(b => b.outerHTML.slice(0, 200)));
// Closes whatever opened since `before` (the visible buttons then): Escape, a close/OK
// button that appeared with it, or a click on the bare corner (closes pop-up lists).
async function closeOpened(page, before) {
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(500);
  if (await page.$('.fixed-select')) { await page.mouse.click(3, 3); await sleep(600); }
  const now = await visibleButtons(page);
  const fresh = now.filter(b => !before.includes(b));
  if (!fresh.length) return;
  for (const label of ['Cerrar', 'OK', 'Aceptar', 'Cancelar', 'Close', 'CANCEL', '×']) {
    const b = page.locator('button:visible, input[type=button]:visible, input[type=submit]:visible')
      .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).first();
    if (await b.count() && fresh.includes(await b.evaluate(e => e.outerHTML.slice(0, 200)))) { await safeClick(page, b).catch(() => {}); await sleep(700); return; }
  }
}

async function signIn() {
  const ctx = await launch(null, false);
  const p = ctx.pages()[0] || await ctx.newPage();
  await p.goto('https://tenhou.net/3/');
  console.log('Sign in to Tenhou in the window that opened; it closes once the lobby shows the account.');
  for (const t0 = Date.now(); Date.now() - t0 < 30 * 60000;) {
    const name = await p.evaluate(() => { const e = document.getElementById('iddisp'); return e && e.getBoundingClientRect().width > 0 ? e.textContent.trim() : ''; }).catch(() => '');
    if (name && name !== 'NoName') { console.log(`signed in as ${name}`); await sleep(1500); break; }
    await sleep(2000);
  }
  await ctx.close();
}

const shots = [];
async function walk([w, h]) {
  const size = `${w}x${h}`;
  const ctx = await launch({ width: w, height: h }, true);
  let n = 0;
  try {
    const pp = await ctx.newPage();
    await pp.goto(`chrome-extension://${extensionId(extDir)}/popup.html`);
    await pp.setChecked('#debug', true);
    await sleep(400);
    await pp.close();
    const page = ctx.pages()[0] || await ctx.newPage();
    // pages the game opens in a new tab (rankings, manual) aren't part of this walk
    ctx.on('page', p => { if (p !== page) { setTimeout(() => p.close().catch(() => {}), 1500); } });
    const shot = async (client, name) => {
      const f = `${client}-${size}-${String(++n).padStart(2, '0')}-${name}.png`;
      await page.screenshot({ path: path.join(out, f) });
      shots.push({ size, client, name, file: f });
    };
    for (const client of clients) {
      await page.goto(`https://tenhou.net/${client}/`, { waitUntil: 'networkidle', timeout: 60000 });
      await page.evaluate(l => localStorage.setItem('lang', l), lang);
      await page.goto(`https://tenhou.net/${client}/?${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 });
      // the start notice's OK, then the saved ID's start button ("Empezar"): never guest login
      let inLobby = false;
      for (let i = 0; i < 20 && !inLobby; i++) {
        await sleep(1500);
        inLobby = await page.evaluate(() => [...document.querySelectorAll('#iddisp, [name=c23], button[name=logout]')].some(e => e.getBoundingClientRect().width > 0));
        if (inLobby) break;
        const ok = page.locator('button:visible', { hasText: /^(OK|Aceptar|Empezar|Start|開始)$/ }).first();
        if (await ok.count()) await safeClick(page, ok).catch(() => {});
      }
      if (!inLobby) { shots.push({ size, client, name: 'NOT IN LOBBY', file: '' }); continue; }
      await sleep(2500);
      try {
      if (client === '3') {
        // the test-play pane, left of Partidas: its list of test games, opened and closed
        // (a game is never picked here)
        const prev = page.locator('button[name=panePrev]');
        if (await prev.count()) {
          await safeClick(page, prev); await sleep(1500);
          await shot(client, 'Prueba');
          const tp = page.locator('button[name=testplay]:visible');
          if (await tp.count()) {
            const before = await visibleButtons(page);
            await safeClick(page, tp); await sleep(1200);
            await shot(client, 'Prueba-list');
            await closeOpened(page, before);
          }
          await safeClick(page, page.locator('button[name=paneNext]')); await sleep(1500);
        }
        // sections: the arrows step through them (Partidas first)
        for (let s = 0; s < 6; s++) {
          const title = (await page.locator('#a30').innerText().catch(() => `pane${s}`)).replace(/[«»\s]+/g, '');
          await shot(client, title || `pane${s}`);
          if (s === 0) {
            // rules over the header while a Join button is hovered (hover only)
            const j = page.locator('#join0');
            if (await j.count()) { await j.hover(); await sleep(900); await shot(client, 'join-hover'); await page.mouse.move(2, 2); await sleep(400); }
            const pick = page.locator('#rule2');
            if (await pick.count()) {
              const before = await visibleButtons(page);
              await safeClick(page, pick); await sleep(1200);
              await shot(client, 'game-picker');
              await closeOpened(page, before);
            }
          }
          if (/Herramientas|Tools/i.test(title)) {
            for (const label of ['Rankings']) {
              const b = page.locator('button:visible', { hasText: new RegExp(`^${label}$`) }).first();
              if (!(await b.count())) continue;
              const before = await visibleButtons(page);
              await safeClick(page, b); await sleep(1800);
              await shot(client, label.toLowerCase());
              await closeOpened(page, before);
            }
          }
          const next = page.locator('button[name=paneNext]');
          if (!(await next.count())) break;
          await safeClick(page, next); await sleep(1500);
        }
        const cfg = page.locator('button[name=cfg]');
        if (await cfg.count()) {
          const before = await visibleButtons(page);
          await safeClick(page, cfg); await sleep(1200);
          // its pages, one after another with », until the first one comes round again
          const pageText = () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 0 && b.textContent.trim() === '»')
            .map(b => (b.closest('form, div[class*="tbc"]') || b.parentElement).innerText.replace(/\s+/g, ' ').trim())[0] || '');
          const seen = new Set();
          for (let i = 0; i < 15; i++) {
            const t = await pageText();
            if (!t || seen.has(t)) break;
            seen.add(t);
            const title = (/^(.*?)\s*\/\s*\S+/.exec(t) || [0, `page${i + 1}`])[1];
            await shot(client, `settings-${String(i + 1).padStart(2, '0')}-${title.replace(/\W+/g, '').slice(0, 20)}`);
            const next = page.locator('button:visible', { hasText: /^»$/ }).first();
            if (!(await next.count())) break;
            await safeClick(page, next); await sleep(900);
          }
          if (!seen.size) await shot(client, 'settings');
          await closeOpened(page, before);
        }
      } else {
        // sections: tab labels (radio group tg0)
        const tabs = await page.evaluate(() => [...document.querySelectorAll('label[for]')].filter(l => { const i = document.getElementById(l.htmlFor); return i && /^tg\d/.test(i.name) && l.getBoundingClientRect().width > 0; }).map(l => l.htmlFor));
        for (const id of tabs) {
          // the second group (tg1) belongs to a section: only there when that section shows
          if (!(await page.locator(`label[for="${id}"]`).isVisible())) continue;
          await safeClick(page, page.locator(`label[for="${id}"]`)); await sleep(1500);
          const title = (await page.locator(`label[for="${id}"]`).innerText().catch(() => id)).trim();
          await shot(client, title.replace(/\W+/g, '') || id);
          // a section's own tabs (Partidas: Novato, Avanzado, Experto, Fénix; the tiers the
          // account can't enter show their requirements)
          const sub = await page.evaluate(() => [...document.querySelectorAll('label[for]')].filter(l => { const i = document.getElementById(l.htmlFor); return i && /^tg[1-9]/.test(i.name) && l.getBoundingClientRect().width > 0; }).map(l => l.htmlFor));
          for (const sid of sub.slice(1)) {
            await safeClick(page, page.locator(`label[for="${sid}"]`)); await sleep(1200);
            await shot(client, `${title.replace(/\W+/g, '')}-${(await page.locator(`label[for="${sid}"]`).innerText().catch(() => sid)).replace(/\W+/g, '')}`);
          }
          if (sub.length > 1) { await safeClick(page, page.locator(`label[for="${sub[0]}"]`)); await sleep(800); }
          if (tabs.indexOf(id) === 0) {
            const j = page.locator('button:visible', { hasText: /^Entrar$/ }).first();
            if (await j.count()) { await j.hover(); await sleep(900); await shot(client, 'join-hover'); await page.mouse.move(2, 2); await sleep(400); }
          }
          for (const sel of ['button.adl[id^=rule]:visible']) {
            const b = page.locator(sel).first();
            if (!(await b.count())) continue;
            const before = await visibleButtons(page);
            await safeClick(page, b); await sleep(1200);
            await shot(client, `${title.replace(/\W+/g, '')}-picker`);
            await closeOpened(page, before);
          }
          if (/Herramientas|Tools/i.test(title)) {
            const b = page.locator('button:visible', { hasText: /^Rankings$/ }).first();
            if (await b.count()) { const before = await visibleButtons(page); await safeClick(page, b); await sleep(1800); await shot(client, 'rankings'); await closeOpened(page, before); }
          }
        }
        // the room selector (only opened and closed), settings and their tabs
        const room = page.locator('#c18:visible').first();
        if (await room.count()) { const before = await visibleButtons(page); await safeClick(page, room); await sleep(1000); await shot(client, 'room-list'); await closeOpened(page, before); }
        const cfg = page.locator('#c66:visible').first();
        if (await cfg.count()) {
          const before = await visibleButtons(page);
          await safeClick(page, cfg); await sleep(1200);
          const utabs = await page.evaluate(() => [...document.querySelectorAll('label[for]')].filter(l => { const i = document.getElementById(l.htmlFor); return i && /^ug\d/.test(i.name) && l.getBoundingClientRect().width > 0; }).map(l => l.htmlFor));
          if (!utabs.length) await shot(client, 'settings');
          for (const id of utabs) { if (!(await page.locator(`label[for="${id}"]`).isVisible())) continue; await safeClick(page, page.locator(`label[for="${id}"]`)); await sleep(800); await shot(client, `settings-${(await page.locator(`label[for="${id}"]`).innerText()).replace(/\W+/g, '')}`); }
          await closeOpened(page, before);
        }
      }
      } catch (e) {
        const m = String(e.message), why = (m.match(/^.*(intercepts pointer events|not visible|not stable|outside of the viewport).*$/m) || [''])[0].trim();
        shots.push({ size, client, name: `STOPPED: ${m.split('\n')[0]}${why ? ` (${why})` : ''}`, file: '' });
        await page.screenshot({ path: path.join(out, `${client}-${size}-stopped.png`) }).catch(() => {});
      }
    }
    // the recorder's notes (both clients share the tab)
    await sleep(3200);
    // read from the tab's storage, with what the export adds (the download itself is covered by
    // tools/test_extension.js; here it was flaky with the pages the game opens)
    const rec = await page.evaluate(([w, h, l]) => Object.assign(JSON.parse(sessionStorage.getItem('tb-debug') || 'null') || {}, {
      exported: new Date().toISOString(), browser: 'chrome', lang: l, mode: 'community', viewport: [w, h],
      clients: ['/3/', '/4/'] }), [w, h, lang]);
    fs.writeFileSync(path.join(out, `recorder-${size}.json`), JSON.stringify(rec, null, 1));
    await page.goto('about:blank'); // leave the lobby before the next session signs in
  } finally {
    await ctx.close();
    await sleep(3000);
  }
  console.log(`${size}: ${n} screens`);
}

(async () => {
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) throw new Error(`${extDir} has no manifest.json; run tools/build_extension.py`);
  if (args.includes('--sign-in')) { await signIn(); return; }
  fs.mkdirSync(out, { recursive: true });
  for (const s of sizes) { // one session at a time
    await walk(s).catch(e => shots.push({ size: s.join('x'), client: '?', name: `STOPPED: ${String(e.message).split('\n')[0]}`, file: '' }));
  }
  const md = [`# Lobby screens at each window size (${lang})\n`];
  const problems = [];
  for (const [w, h] of sizes) {
    const f = path.join(out, `recorder-${w}x${h}.json`);
    if (!fs.existsSync(f)) { problems.push(`${w}x${h}: no recorder export`); continue; }
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const m of d.missed.filter(m => !m.name && !m.expected && !/障害/.test(m.text))) problems.push(`${w}x${h} ${m.client} Japanese left: "${m.text}" at ${m.where}`);
    for (const o of d.overflow) problems.push(`${w}x${h} ${o.client} doesn't fit: "${o.text}" ${o.dw}×${o.dh}px at ${o.where}${o.clipped ? ' (cut off)' : ''}`);
  }
  for (const s of shots.filter(s => !s.file)) problems.push(`${s.size} /${s.client}/: ${s.name === 'NOT IN LOBBY' ? 'never reached the lobby' : s.name}`);
  md.push(`## Problems (${problems.length})\n`, ...problems.map(p => `- ${p}`), '\n## Screens\n');
  for (const s of shots.filter(s => s.file)) md.push(`- ${s.size} /${s.client}/ [${s.name}](${s.file})`);
  fs.writeFileSync(path.join(out, 'report.md'), md.join('\n') + '\n');
  console.log(`${shots.length} screens, ${problems.length} problems; ${path.join(out, 'report.md')}`);
  for (const p of problems) console.log(`FAIL  ${p}`);
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
