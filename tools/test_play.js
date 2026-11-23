#!/usr/bin/env node
// A test game on T3 (/3/), from start to end, with the debug recorder (content/recorder.js)
// on: the screens that only show while playing (call and riichi prompts, the bar under the
// hand, results, the final ranking). Only a test game: started from the lobby's Prueba
// pane (left of Partidas), never with a Join button. Like tools/test_lobby.js it needs a
// Chromium profile signed in to Tenhou (--sign-in there), and the account must not be
// online elsewhere.
//
// The game is played by right-clicks on an empty part of the table, which T3 takes as
// "accept, pass or discard the last drawn tile": calls passed, the drawn tile discarded,
// wins and dialogs accepted. A screenshot is taken
// whenever the text on screen changes (numbers aside), and the run stops at the end of
// the game (or after --minutes).
//
// Writes OUT/<n>-<what>.png, OUT/recorder.json (for tools/compare_debug.py) and
// OUT/report.md (Japanese left, text that doesn't fit, the screens).
//
// Usage: node tools/test_play.js --profile=DIR [dist/extension] [--lang=es] [--out=dist/play]
//          [--game=4J Novato Este Kuitan Aka] [--size=1280x800] [--minutes=30]
// The COM players in test games never call or riichi, and the game is only passed, so no call
// is voiced on the table here: tools/test_extension.js and tools/test_webkit.js check those in
// a replay (the same element in both).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const extDir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist/extension');
const profile = opt('profile', '');
const lang = opt('lang', 'es');
const out = path.resolve(opt('out', 'dist/play'));
const game = opt('game', '4J Novato Este Kuitan Aka');
const [W, H] = opt('size', '1280x800').split('x').map(Number);
const minutes = Number(opt('minutes', '30'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (!profile) { console.error('--profile=DIR is required (a Chromium profile signed in to Tenhou; see tools/test_lobby.js --sign-in)'); process.exit(2); }

function extensionId(dir) {
  const h = crypto.createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...h].map(c => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}

(async () => {
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) throw new Error(`${extDir} has no manifest.json; run tools/build_extension.py`);
  const dictSrc = fs.readFileSync(path.join(extDir, 'content', 'dicts.js'), 'utf8');
  const dicts = JSON.parse(dictSrc.slice(dictSrc.indexOf('{'), dictSrc.lastIndexOf('}') + 1));
  const hard = Object.assign({}, dicts.langs.en || {}, lang !== 'en' ? dicts.langs[lang] || {} : {});
  const shown = v => (v === '<empty>' ? '' : String(v || '').trim());
  const endText = shown(hard['終局']) || '終局';
  const okLabels = ['OK', shown(hard.OK) || 'OK'];
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  const ctx = await chromium.launchPersistentContext(path.resolve(profile), {
    channel: 'chromium', headless: true, viewport: { width: W, height: H }, locale: 'ja-JP',
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--mute-audio'] });
  const shots = [];
  const buttons = [];
  let calls = [];
  let n = 0, ended = false, why = '';
  try {
    const pp = await ctx.newPage();
    await pp.goto(`chrome-extension://${extensionId(extDir)}/popup.html`);
    await pp.setChecked('#debug', true);
    await sleep(400);
    await pp.close();
    const page = ctx.pages()[0] || await ctx.newPage();
    // the calls voiced on the table (span.tsv: Pon, Chii, Riichi...) as they show, with their font
    await page.addInitScript(() => {
      const calls = window.__tbCalls = [];
      new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.tagName === 'SPAN' && n.classList.contains('tsv'))
        setTimeout(() => { if (calls.length < 200) calls.push([n.textContent.trim(), getComputedStyle(n).fontFamily]); }, 150); })
        .observe(document, { subtree: true, childList: true });
    });
    ctx.on('page', p => { if (p !== page) setTimeout(() => p.close().catch(() => {}), 1500); });
    const shot = async what => {
      const f = `${String(++n).padStart(3, '0')}-${what.replace(/[^\w-]+/g, '_').slice(0, 40)}.png`;
      await page.screenshot({ path: path.join(out, f) });
      shots.push({ file: f, what });
    };
    const okButton = () => page.locator('button:visible', { hasText: new RegExp(`^(${okLabels.join('|')})$`) }).first();

    // 1-2: the start notice's Aceptar, then Empezar (the saved ID); never guest login
    await page.goto('https://tenhou.net/3/', { waitUntil: 'networkidle', timeout: 60000 });
    await page.evaluate(l => localStorage.setItem('lang', l), lang);
    await page.goto(`https://tenhou.net/3/?${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 });
    for (let i = 0; i < 15; i++) {
      await sleep(1500);
      if (await page.locator('button[name=logout]:visible').count()) break;
      const b = page.locator('#pane0 button:visible, button:visible', { hasText: /^(OK|Aceptar|Empezar)$/ }).first();
      if (await b.count() && !(await b.evaluate(e => !!e.closest('#pane1')))) await b.click().catch(() => {});
    }
    if (!(await page.locator('button[name=logout]:visible').count())) throw new Error('never reached the lobby');
    await sleep(1500);
    // 3-5: the pane left of Partidas, its Prueba list, the game by name
    await page.locator('button[name=panePrev]').click();
    await sleep(1500);
    const tp = page.locator('button[name=testplay]:visible');
    if (!(await tp.count())) throw new Error('no Prueba button left of Partidas');
    await tp.click();
    await sleep(1200);
    const row = page.locator('.fixed-select > .A[id^="#testplay-"]').filter({ hasText: new RegExp(`^${game.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`) }).first();
    if (!(await row.count())) throw new Error(`no "${game}" in the Prueba list`);
    await shot('prueba-list');
    await row.click();
    console.log(`test game started: ${game}`);

    // The game, played by right-clicks on an empty part of the table: T3 takes one there as
    // "accept, pass or discard the last drawn tile" (the Prueba pane says so). So calls are
    // passed, the drawn tile is discarded, wins and dialogs accepted. The spot is the table's
    // top-left, inside the game area (placed as a share of it, so any window size works).
    const area = () => page.evaluate(() => {
      const d = [...document.querySelectorAll('div.tbl')].map(e => e.getBoundingClientRect()).filter(r => r.width > 200).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return d ? { x: d.x, y: d.y, w: d.width, h: d.height } : null;
    });
    let last = '', lastShot = 0, played = false;
    const t0 = Date.now();
    while (Date.now() - t0 < minutes * 60000) {
      await sleep(900);
      const sig = (await page.evaluate(() => document.body.innerText).catch(() => '')).replace(/TB debug[^\n]*/g, '').replace(/[\d+\-.:]+/g, '#').replace(/\s+/g, ' ').trim();
      if (sig !== last && Date.now() - lastShot > 1200) {
        last = sig; lastShot = Date.now();
        await shot(sig.replace(/#/g, '').trim().slice(0, 40) || 'table');
        // call buttons on screen (not the voiced calls): their font
        for (const b of await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && !e.closest('span.tsv') && e.getBoundingClientRect().width > 0 &&
          (s => s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity) > 0.05)(getComputedStyle(e)) && !e.closest('[style*="display: none"], [style*="opacity: 0"]') &&
          /^(Pon|Chii|Kan|Riichi|Ron|Tsumo|Kita|Llamar|.?Llamar)$/.test(e.textContent.trim())).map(e => [e.textContent.trim(), getComputedStyle(e).fontFamily])).catch(() => [])) buttons.push(b);
      }
      if (sig.includes(endText)) { await sleep(2500); await shot('end-of-game'); ended = true; }
      // back at the login screen or in the lobby: the game is over (or the server let us go)
      const where = await page.evaluate(() => [...document.querySelectorAll('button[name=logout], button[name=clearid], button[name=lang]')].filter(b => b.getBoundingClientRect().width > 0).map(b => b.name)[0] || '');
      if (played && where === 'lang') { why = 'the game reloaded to the start notice (disconnected)'; break; }
      if (played && where) { why = where === 'logout' ? 'back in the lobby' : 'back at the login screen'; if (!ended && where === 'clearid') break; ended = ended || where === 'logout'; break; }
      if (ended) { await sleep(2000); const ok = okButton(); if (await ok.count()) await ok.click().catch(() => {}); await sleep(3000); break; }
      const a = await area();
      if (a) { await page.mouse.click(a.x + a.w * 0.2, a.y + a.h * 0.19, { button: 'right' }); played = true; }
    }
    if (!ended && !why) why = `stopped after ${minutes} minutes`;
    await shot('after');
    // the recorder's notes, from the tab's storage
    const rec = await page.evaluate(([w, h, l]) => Object.assign(JSON.parse(sessionStorage.getItem('tb-debug') || 'null') || {}, {
      exported: new Date().toISOString(), browser: 'chrome', lang: l, mode: 'community', viewport: [w, h], clients: ['/3/'] }), [W, H, lang]);
    fs.writeFileSync(path.join(out, 'recorder.json'), JSON.stringify(rec, null, 1));
    calls = await page.evaluate(() => window.__tbCalls || []).catch(() => []);
    await page.goto('about:blank'); // leave the game server before anything else signs in
  } finally {
    await ctx.close();
  }

  const rec = fs.existsSync(path.join(out, 'recorder.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'recorder.json'), 'utf8')) : { missed: [], overflow: [], canvas: [] };
  const problems = [
    ...rec.missed.filter(m => !m.name && !m.expected && !/障害/.test(m.text)).map(m => `Japanese left: "${m.text}" at ${m.where}`),
    ...(rec.canvas || []).filter(c => !c.expected).map(c => `Japanese on the canvas (${c.where}): "${c.text}" (a player name is expected here)`),
    ...rec.overflow.map(o => `doesn't fit: "${o.text}" ${o.dw}×${o.dh}px at ${o.where}${o.clipped ? ' (cut off)' : ''}`),
    // the calls voiced on the table in serif, the call buttons in sans (translated languages)
    ...(lang === 'ja' ? [] : calls.filter(([, f]) => !/^"?TB Noto Serif/.test(f)).map(([t, f]) => `voiced call "${t}" not in serif: ${f}`)),
    ...(lang === 'ja' ? [] : buttons.filter(([, f]) => /^"?TB Noto Serif/.test(f)).map(([t, f]) => `call button "${t}" in serif: ${f}`)),
  ];
  const tally = list => [...list.reduce((m, [t, f]) => m.set(`${t} — ${f.split(',')[0]}`, (m.get(`${t} — ${f.split(',')[0]}`) || 0) + 1), new Map())].map(([k, v]) => `${k} (${v})`).join('; ') || 'none seen';
  const md = [`# T3 test game (${game}, ${W}x${H}, ${lang})\n`, `${ended ? 'Played to the end' : 'Not finished'}${why ? ` (${why})` : ''}. ${shots.length} screens.\n`,
    `Voiced calls: ${tally(calls)}.\n`, `Call buttons: ${tally(buttons)}.\n`,
    `## Problems (${problems.length})\n`, ...problems.map(p => `- ${p}`), '\n## Screens\n', ...shots.map(s => `- [${s.what}](${s.file})`)];
  fs.writeFileSync(path.join(out, 'report.md'), md.join('\n') + '\n');
  console.log(`${ended ? 'played to the end' : 'not finished'}${why ? ` (${why})` : ''}; ${shots.length} screens, ${problems.length} problems; ${path.join(out, 'report.md')}`);
  for (const p of problems) console.log(`FAIL  ${p}`);
  process.exit(problems.length || !ended ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
