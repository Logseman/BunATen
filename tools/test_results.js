#!/usr/bin/env node
// Every kind of hand result, at several window sizes, without playing: the replay's game
// log (https://tenhou.net/0/log/?<id>, mjlog XML) is answered in the test browser with an
// edited copy, its first hand ending the way each case says (a mangan, a yakuman, All
// Green, a double yakuman, each kind of draw...). The game replays it like any log; nothing
// is sent to Tenhou but the usual page and log requests.
//
// For each window size and client (/3/, /4/): the debug recorder (content/recorder.js) is
// on, each case is stepped to its result, checked, and screenshotted. Checks per result:
//   - the result is shown (a win's value line, or a draw's heading);
//   - no Japanese left in the dialog but player names and seat winds;
//   - wins: the value as a header; yakuman in amber, All Green in green (the easter egg);
//   - nothing overflows (the recorder's overflow list for the run).
// Writes OUT/<client>-<case>-<WxH>.png, OUT/recorder-<WxH>.json (for tools/compare_debug.py)
// and OUT/report.md (all cases side by side: a table per size, the problems listed).
//
// Usage: node tools/test_results.js [dist/extension] [--lang=es] [--out=dist/results]
//          [--sizes=1024x768,1280x800,1366x768,1512x897,1920x1080,2560x1440]
//          [--cases=all|mangan,allgreen,...] [--clients=3,4] [--log=GAME_LOG_ID] [--jobs=3] [--local-yaku]
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const extDir = path.resolve(args.find(a => !a.startsWith('--')) || 'dist/extension');
const lang = opt('lang', 'es');
const out = path.resolve(opt('out', 'dist/results'));
const logId = opt('log', '2026112006gm-00a9-0000-692e9742');
const sizes = opt('sizes', '1024x768,1280x800,1366x768,1512x897,1920x1080,2560x1440').split(',').map(s => s.split('x').map(Number));
const clients = opt('clients', '3,4').split(',');
const jobs = Number(opt('jobs', '3'));
const localYakuOpt = args.includes('--local-yaku'); // the popup's "Translated yaku names" on (yaku otherwise in WRC romaji)
const CJK = /[぀-ヿ㐀-鿿]/;

// ---- the cases: how the first hand ends. `win` edits its AGARI tag's attributes; `draw`
// replaces it with a RYUUKYOKU tag. Yaku are Tenhou's ids (1 riichi, 0 tsumo, 39 big three
// dragons, 43 all green, ...), as "id,han" pairs; yakuman as a list of ids.
const SC0 = '250,0,250,0,250,0,250,0';
const CASES = {
  plain: { win: {} }, // the log as it is: a 30 fu, 7900 tsumo
  mangan: { win: { ten: '30,8000,1', yaku: '1,1,0,1,7,1,8,1,54,1' } },
  haneman: { win: { ten: '30,12000,2', yaku: '1,1,0,1,7,1,8,1,9,1,54,2' } },
  baiman: { win: { ten: '30,16000,3', yaku: '1,1,2,1,0,1,35,6,52,1,53,1' } },
  sanbaiman: { win: { ten: '30,24000,4', yaku: '1,1,2,1,0,1,35,6,32,3,52,1' } },
  kazoe: { win: { ten: '30,32000,5', yaku: '21,2,2,1,0,1,35,6,24,2,52,2,53,1' } }, // counted yakuman: 15 han
  yakuman: { win: { ten: '0,32000,5', yakuman: '39', yaku: null } }, // big three dragons
  allgreen: { win: { ten: '0,32000,5', yakuman: '43', yaku: null } }, // the green easter egg
  double: { win: { ten: '0,64000,5', yakuman: '40,42', yaku: null } }, // four concealed triplets + all honours
  longnames: { win: { ten: '0,64000,5', yakuman: '46,48', yaku: null } }, // pure nine gates + 13-wait thirteen orphans
  exhaustive: { draw: { ba: '0,0', sc: '250,15,250,-15,250,15,250,-15', hai0: '0,1,2,4,5,6,8,9,10,12,13,14,16', hai2: '36,37,38,40,41,42,44,45,46,48,49,50,52' } },
  nine: { draw: { type: 'yao9', ba: '0,0', sc: SC0, hai1: '0,32,36,68,72,104,108,112,116,120,124,128,132' } },
  riichi4: { draw: { type: 'reach4', ba: '0,4', sc: SC0 } },
  ron3: { draw: { type: 'ron3', ba: '0,0', sc: SC0 } },
  winds4: { draw: { type: 'kaze4', ba: '0,0', sc: SC0 } },
  kans4: { draw: { type: 'kan4', ba: '0,0', sc: SC0 } },
  nagashi: { draw: { type: 'nm', ba: '0,0', sc: '250,40,250,-20,250,-20,250,0' } },
};
const want = opt('cases', 'all');
const cases = want === 'all' ? Object.keys(CASES) : want.split(',');
for (const c of cases) if (!CASES[c]) throw new Error(`unknown case ${c}; cases: ${Object.keys(CASES).join(', ')}`);

const attrs = s => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const tag = (name, a) => `<${name} ${Object.entries(a).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}="${v}"`).join(' ')} />`;
function doctor(xml, c) {
  const m = /<AGARI [^>]*\/>/.exec(xml);
  if (!m) throw new Error('the log has no AGARI to edit');
  let rep = m[0];
  if (c.win && Object.keys(c.win).length) rep = tag('AGARI', Object.assign(attrs(m[0]), c.win));
  if (c.draw) rep = tag('RYUUKYOKU', c.draw);
  return xml.slice(0, m.index) + rep + xml.slice(m.index + m[0].length);
}

function extensionId(dir) {
  const h = crypto.createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...h].map(c => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; // { size, client, case, ok, problems[], shot, head }
const shown = v => (v === '<empty>' ? '' : String(v).trim());

// The game area (the div the game draws into): clicks are placed in it as fractions, so
// the replay steps the same way at any window size.
const areaOf = page => page.evaluate(() => {
  const d = [...document.querySelectorAll('div.tbl')].map(e => e.getBoundingClientRect()).filter(r => r.width > 200).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return d ? { x: d.x, y: d.y, w: d.width, h: d.height } : null;
});
async function clickIn(page, fx, fy) {
  const a = await areaOf(page);
  if (a) await page.mouse.click(a.x + a.w * fx, a.y + a.h * fy);
}
let okLabels = ['OK'];
async function pressOk(page) {
  const b = page.locator('button:visible', { hasText: new RegExp(`^(${okLabels.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`) }).first();
  return b.click({ timeout: 1200 }).then(() => true, () => false);
}
// what is on screen as a result: a win's value line, or a draw's heading
const RESULT_JS = () => {
  const vis = e => e && e.getBoundingClientRect().width > 0;
  const total = [...document.querySelectorAll('#total, .tbt-total')].find(vis);
  // the extension's fitted heading, or the game's own (in Japanese the extension leaves it alone)
  const heading = [...document.querySelectorAll('.tb-heading, div[style*="cwTeX-Q-Kai-T"][style*="400%"]')].find(vis);
  if (!total && !heading) return null;
  const dlg = (total || heading).closest('form, div[class*="tbc"]') || (total || heading).parentElement;
  const head = total ? total.querySelector('.tbt-head') || total.firstElementChild : heading;
  return {
    kind: total ? 'win' : 'draw',
    head: head ? head.innerText.replace(/\s+/g, ' ').trim() : '',
    text: (dlg ? dlg.innerText : document.body.innerText).replace(/\s+/g, ' ').trim(),
    yakuman: !!document.querySelector('.tbt-yakuman'), green: !!document.querySelector('.tbt-green'),
    ykname: [...document.querySelectorAll('.tbt-ykname')].map(e => [e.textContent.trim(), getComputedStyle(e).color]),
  };
};

async function runSize([w, h]) {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenhou-res-'));
  const ctx = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium', headless: true, viewport: { width: w, height: h }, locale: 'ja-JP', acceptDownloads: true,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--mute-audio'],
  });
  const tag_ = `${w}x${h}`;
  try {
    const id = extensionId(extDir);
    const pp = await ctx.newPage();
    await pp.goto(`chrome-extension://${id}/popup.html`);
    await pp.setChecked('#debug', true);
    if (localYakuOpt) await pp.setChecked('#local-yaku', true);
    await pp.waitForTimeout(400);
    await pp.close();
    const page = await ctx.newPage();
    page.on('pageerror', e => results.push({ size: tag_, client: '?', case: 'page error', ok: false, problems: [e.message] }));
    // the log: fetched from Tenhou once, then answered with the case's copy
    let original = null, current = null;
    await page.route(/https:\/\/tenhou\.net\/0\/log\/\?/, async route => {
      if (original === null) original = await (await fetch(route.request().url())).text();
      await route.fulfill({ status: 200, contentType: 'text/plain; charset=UTF-8', body: doctor(original, CASES[current]) });
    });
    await page.goto('https://tenhou.net/3/', { waitUntil: 'networkidle' });
    await page.evaluate(l => localStorage.setItem('lang', l), lang);

    for (const client of clients) {
      for (const c of cases) {
        current = c;
        const r = { size: tag_, client: `/${client}/`, case: c, ok: true, problems: [] };
        const bad = msg => { r.ok = false; r.problems.push(msg); };
        await page.goto(`https://tenhou.net/${client}/?log=${logId}&tw=0&${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 });
        // start notice, intro panel
        for (let i = 0; i < 8; i++) { await sleep(800); if (!(await pressOk(page))) { if (i > 2) break; } }
        // step until the first result shows
        let res = null;
        for (let i = 0; i < 500 && !res; i++) {
          if (client === '4') await page.keyboard.press('ArrowRight'); else await clickIn(page, 0.9065, 0.51);
          await sleep(50);
          res = await page.evaluate(RESULT_JS);
        }
        await sleep(1500); // the dialog settles (headings are fitted a frame later)
        res = await page.evaluate(RESULT_JS) || res;
        const shot = `${client}-${c}-${tag_}.png`;
        await page.screenshot({ path: path.join(out, shot) });
        r.shot = shot;
        if (!res) { bad('no result shown'); results.push(r); continue; }
        r.head = res.head;
        const expectDraw = !!CASES[c].draw;
        if ((res.kind === 'draw') !== expectDraw) bad(`expected a ${expectDraw ? 'draw' : 'win'}, got a ${res.kind}`);
        // Japanese left: player names (Aさん, 私) and seat winds aside
        const left = res.text.replace(/[A-D]さん|私|[東南西北](?=\s)/g, '');
        const jp = [...new Set(left.match(new RegExp(`${CJK.source}+`, 'g')) || [])];
        if (jp.length) bad(`Japanese left: ${jp.join(' ')}`);
        if (!res.head) bad('no heading');
        if (CASES[c].win && CASES[c].win.yakuman) {
          if (!res.yakuman) bad('yakuman not marked (amber)');
          if (c === 'allgreen' && !res.green) bad('All Green not in green');
          if (c !== 'allgreen' && res.green) bad('green on a yakuman that is not All Green');
        }
        r.ykname = res.ykname;
        results.push(r);
      }
    }
    // the recorder's notes for this size
    await sleep(3200);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }),
      page.evaluate(() => window.dispatchEvent(new CustomEvent('tenhou-i18n-debug-export')))]);
    const rec = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    fs.writeFileSync(path.join(out, `recorder-${tag_}.json`), JSON.stringify(rec, null, 1));
    for (const o of rec.overflow) results.push({ size: tag_, client: o.client, case: 'overflow', ok: false, problems: [`"${o.text}" ${o.dw}×${o.dh}px at ${o.where}`] });
    for (const m of rec.missed.filter(m => !m.name && !m.expected && !/障害/.test(m.text))) results.push({ size: tag_, client: m.client, case: 'missed', ok: false, problems: [`"${m.text}" at ${m.where}`] });
  } finally {
    await ctx.close();
  }
  console.log(`${tag_}: done`);
}

(async () => {
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) throw new Error(`${extDir} has no manifest.json; run tools/build_extension.py`);
  const dictSrc = fs.readFileSync(path.join(extDir, 'content', 'dicts.js'), 'utf8');
  const dicts = JSON.parse(dictSrc.slice(dictSrc.indexOf('{'), dictSrc.lastIndexOf('}') + 1));
  const hard = Object.assign({}, dicts.langs.en || {}, lang !== 'en' ? dicts.langs[lang] || {} : {});
  if (hard.OK) okLabels = ['OK', shown(hard.OK)];
  fs.mkdirSync(out, { recursive: true });
  const queue = [...sizes];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) await runSize(queue.shift()).catch(e => results.push({ size: '?', case: 'crash', ok: false, problems: [String(e.stack || e)] })); }));

  // report
  const md = [`# Results at each window size (${lang})\n`, `Cases: ${cases.join(', ')}. Clients: ${clients.map(c => `/${c}/`).join(' ')}.\n`];
  for (const client of clients) {
    md.push(`\n## /${client}/\n`, `| case | ${sizes.map(s => s.join('×')).join(' | ')} |`, `|---|${sizes.map(() => '---|').join('')}`);
    for (const c of cases) {
      md.push(`| ${c} | ${sizes.map(s => { const r = results.find(x => x.size === s.join('x') && x.client === `/${client}/` && x.case === c); return r ? `${r.ok ? '✓' : '✗'} [${(r.head || '').slice(0, 30) || 'shot'}](${r.shot})` : '–'; }).join(' | ')} |`);
    }
  }
  const problems = results.filter(r => !r.ok);
  md.push(`\n## Problems (${problems.length})\n`);
  for (const r of problems) md.push(`- **${r.client} ${r.case}** at ${r.size}: ${r.problems.join('; ')}${r.shot ? ` ([shot](${r.shot}))` : ''}`);
  fs.writeFileSync(path.join(out, 'report.md'), md.join('\n') + '\n');
  console.log(`${results.filter(r => r.ok).length} ok, ${problems.length} problems; ${path.join(out, 'report.md')}`);
  for (const r of problems) console.log(`FAIL  ${r.client} ${r.case} ${r.size}: ${r.problems.join('; ')}`);
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
