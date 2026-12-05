// Isolated-world script: the BunATen button in the window's top right corner during a game,
// with a menu of in-game features, and what those features show. On a wide window that corner
// and the side under it are the black margin beside the table, which the game leaves empty.
// Only features that take effect at once belong here: nothing in it reloads the page (that
// would leave the game). Each is switched on or off in the menu and remembered.
//
// The features:
//   - Game history: the hands played so far in this game, down the right side under the
//     button, a line each ("East 1 Honba 0") that opens what happened ("Ron: A → B", each
//     player's change in points). The results come from content/history.js.
//   - Hide names: the other players shown as their seat (Shimocha, Toimen, Kamicha), on the
//     table and in the history (content/anon.js). Off at first.
//
// The button and menu take the game's own style:
//   - /3/: where the lobby shows its settings button (button[name=cfg]), the same kind of
//     button; options as in the game's settings (input.checkboxt + label).
//   - /4/: a dropdown in the markup and classes of the game's own (span.dropdown >
//     button.adr.btn + div), at the window's corner rather than beside the game's gear;
//     options as the gear menu's checkboxes (.checkbox). The menu is opened by this script
//     (the game closes its own dropdowns on any click).
// Shown in a game only (the game's own table, without the lobby's buttons); in a replay the
// viewer has its own list of hands. Not shown when the extension is off, nor when the popup's
// "In-game extras" is unticked. Clicks in it stay in it: the game takes clicks as moves.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const T4 = /^\/4\//.test(location.pathname);
  const REPLAY = /[?&]log=/.test(location.search);
  const DEFAULTS = { mode: 'community', gameMenu: true, gameHistory: true, hideNames: false };
  // The features: on/off, each with its storage key.
  const FEATURES = [
    { key: 'gameHistory', label: 'Game history' },
    { key: 'hideNames', label: 'Hide names' },
  ];
  // BunATen's own words in the game's language (localStorage.lang, its language button; else
  // the browser's), from content/words.js (generated: the dictionaries' keys "<English>@bunaten"),
  // English where a language has none. The language is kept in
  // storage.local for the popup, which can't read the game's.
  const LANG = (() => {
    let l = null;
    try { l = localStorage.getItem('lang'); } catch (e) { /* storage blocked */ }
    l = String(l || navigator.language || 'ja').split('-')[0];
    return l === 'JP' ? 'ja' : l === 'EN' ? 'en' : l;
  })();
  const OWN = globalThis.__BUNATEN_WORDS__ || {};
  const WORDS = Object.assign({}, LANG !== 'ja' ? OWN.en || {} : {}, LANG !== 'ja' && LANG !== 'en' ? OWN[LANG] || {} : {});
  const ui = w => { const v = WORDS[`${w}@bunaten`]; return v && v !== '<empty>' ? v : w; };
  api.storage.local.get({ gameLang: '' }).then(r => { if (r.gameLang !== LANG) api.storage.local.set({ gameLang: LANG }); }).catch(() => {});
  const ID = 'tb-game-menu';
  const GAP = 8; // px between the history and the table, and the window's edges
  let inGame = false;
  let now = null, wrap = null, menu = null, history = null, rows = [], shown = '', toBottom = false;

  const set = (key, v) => api.storage.local.set({ [key]: v });
  // Clicks, taps and wheel turns in the menu and the history are theirs: the game never sees them.
  const keep = el => {
    for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup',
      'touchstart', 'touchend', 'wheel', 'keydown']) el.addEventListener(t, e => e.stopPropagation());
  };
  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) if (k === 'style') e.setAttribute('style', v); else e[k] = v;
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };
  const span = (text, style) => el('span', style ? { style } : {}, text);

  // ---- the menu: one row per feature
  function fillMenu() {
    if (!menu) return;
    menu.textContent = '';
    for (const f of FEATURES) {
      const id = `${ID}-${f.key}`;
      const box = el('input', { type: 'checkbox', id, checked: !!now[f.key], className: T4 ? 'checkbox' : 'checkboxt' });
      box.addEventListener('change', () => set(f.key, box.checked));
      menu.append(el('div', { style: 'padding:0.2em 0.5em;white-space:nowrap;' }, box,
        el('label', { htmlFor: id, className: T4 ? 'checkbox' : 'bth' }, ui(f.label))));
    }
  }
  const isOpen = () => !!menu && menu.style.display !== 'none';
  const open = on => { if (menu) menu.style.display = on ? 'block' : 'none'; };

  // ---- the game history: a line per hand ("East 2 Honba 1"), the newest at the bottom; each
  // a button that opens what happened in it (the result, each player's change) and closes it
  // again. All closed at first, so the side stays clear; a hand stays open as others come in.
  const signed = n => (n > 0 ? `+${n}` : `−${-n}`);
  const opened = new Set(); // the hands open, by their place in the game
  const HEAD = 'display:block;width:100%;height:auto;margin:0;padding:0.25em 0.5em;font:inherit;font-size:100%;' +
    'line-height:inherit;color:inherit;background:none;border:0;border-radius:0;text-align:left;cursor:pointer;white-space:nowrap;';
  function fillHistory() {
    if (!history) return;
    const key = JSON.stringify(rows);
    if (key === shown) return;
    shown = key;
    for (const i of [...opened]) if (i >= rows.length) opened.delete(i); // a new game
    history.textContent = '';
    rows.forEach((r, i) => {
      const mark = span(opened.has(i) ? '▾' : '▸', 'display:inline-block;width:1em;color:#999;');
      const head = el('button', { type: 'button', style: HEAD },
        mark, span(`${r.wind}${r.round}`), r.honba ? span(` ${r.honba}`, 'color:#888;') : null); // only Tsumo and Ron in colour, as the replays' lists of deals
      head.setAttribute('aria-expanded', String(opened.has(i)));
      // one line: "Tsumo: A", "Ron: A → B" (B dealt in). Where both names do not fit (a narrow
      // margin), "→ B" goes to the next line; a name still too long is cut short.
      const cut = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      const what = el('div', { style: `padding-left:1em;${cut}` });
      if (r.kind === 'draw') what.append(span(r.label), r.detail ? span(`: ${r.detail}`) : '');
      else {
        what.style.display = 'flex';
        what.style.flexWrap = 'wrap';
        what.append(span(r.label, `background:${r.kind === 'tsumo' ? '#060' : '#600'};padding:0 0.15em;flex:none;`),
          span(': ', 'flex:none;'), span(r.winner, `${cut}min-width:0;flex:0 1 auto;`));
        if (r.loser) what.append(el('span', { style: `${cut}min-width:0;max-width:100%;flex:0 1 auto;` },
          span(' → ', 'color:#999;'), r.loser));
      }
      // each player's change on a line of its own: the name (cut short when too long), and the
      // change at the right, in the colours of the game's own result screen (#0FF up, #F00 down)
      const changes = r.changes.length ? el('div', { style: 'padding-left:1em;margin-top:0.25em;font-size:90%;' },
        ...r.changes.map(([n, d]) => el('div', { style: 'display:flex;gap:0.75em;padding:0.1em 0;' },
          span(n, `${cut}min-width:0;flex:1 1 auto;color:#ccc;`),
          span(signed(d), `flex:none;font-variant-numeric:tabular-nums;color:${d > 0 ? '#0FF' : '#F00'};`)))) : null;
      const body = el('div', { style: `padding:0.15em 0.75em 0.5em 0.5em;${opened.has(i) ? '' : 'display:none;'}` }, what, changes);
      head.addEventListener('click', () => {
        const on = !opened.has(i);
        if (on) opened.add(i); else opened.delete(i);
        body.style.display = on ? '' : 'none';
        mark.textContent = on ? '\u25be' : '\u25b8';
        head.setAttribute('aria-expanded', String(on));
      });
      // the game's own menus light the row under the pointer
      head.addEventListener('mouseenter', () => { head.style.background = '#040'; });
      head.addEventListener('mouseleave', () => { head.style.background = 'none'; });
      history.append(el('div', { style: 'border-top:1px solid #333;' }, head, body));
    });
    toBottom = true; // the newest hand in view, once the history is shown
  }

  function build() {
    let button;
    if (T4) {
      // span.dropdown > button.adr.btn + div: the gear's own markup and classes
      menu = el('div', { style: 'display:none;width:max-content;max-height:50em;right:0;z-index:3;text-align:left;' }); // as wide as its options
      button = el('button', { type: 'button', className: 'adr btn', title: 'BunATen' }, ui('Extras'));
      wrap = el('div', { id: ID, style: 'position:fixed;top:0;right:0;z-index:10;text-align:right;' }, el('span', { className: 'dropdown' }, button, menu));
    } else {
      // the lobby gear's place and style (button[name=cfg]); the menu under it
      // the size of /4/'s button (the game's own buttons here are twice as large): its text at
      // 0.86 of the root size, which follows the window as /4/'s does; /4/'s proportions
      button = el('button', { type: 'button', name: 'tbmenu', title: 'BunATen', style: 'font-size:0.86rem;height:2.5em;padding:0 0.8em;' }, ui('Extras'));
      // its options' text (the game's buttons: 175%) at the button's size, 0.86rem
      menu = el('div', { style: 'display:none;position:absolute;top:100%;right:0;z-index:3;font-size:0.49rem;text-align:left;' +
        'background:rgba(0,0,0,0.9);border:1px solid #444;padding:0.3em 0;' });
      wrap = el('div', { className: 'nosel', id: ID, style: 'position:absolute;top:0;right:1px;z-index:2;' }, button, menu);
    }
    button.addEventListener('click', () => open(!isOpen()));
    history = el('div', { id: `${ID}-history`, style: 'display:none;position:absolute;right:0;text-align:left;overflow-y:auto;' +
      'background:rgba(0,0,0,0.9);border:1px solid #333;color:#fff;line-height:1.3;font-weight:normal;' });
    wrap.append(history);
    keep(wrap);
    fillMenu();
    shown = '';
    fillHistory();
  }

  const visible = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  // Where the button goes now, and where the table ends; null when it should not be shown.
  function spot() {
    if (REPLAY) return null;
    if (T4) {
      // In a game: the game's gear is there, a dropdown whose button is the icon font's alone
      // (the lobby's language dropdown shows text instead), and the lobby's tabs (Games,
      // Monthly Stats, ...) are not: once logged in, the lobby has the gear too. The button
      // takes the gear's size.
      if ([...document.querySelectorAll('div.tabs')].some(visible)) return null;
      const gear = [...document.querySelectorAll('span.dropdown > button.adr')].find(b => !(wrap && wrap.contains(b)) &&
        /icons2/.test(b.getAttribute('style') || '') && visible(b));
      return gear ? { parent: document.body, right: gear.getBoundingClientRect().right, fontSize: getComputedStyle(gear.parentElement).fontSize } : null;
    }
    // In a game: the table is there, and none of the lobby's or the login screen's top buttons
    // (settings, language, log out, change ID).
    if ([...document.querySelectorAll('button[name=cfg], button[name=lang], button[name=logout], button[name=clearid]')].some(visible)) return null;
    const table = [...document.querySelectorAll('div.tbl')].filter(d => d.getBoundingClientRect().width > 200)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    return table && table.parentElement ? { parent: table.parentElement, right: table.getBoundingClientRect().right } : null;
  }
  function place() {
    if (!now || now.mode === 'off' || !now.gameMenu) { if (wrap) { wrap.remove(); wrap = menu = history = null; } return; }
    const s = spot();
    // Back in the lobby: the last game's players are forgotten, so their names show again
    // there (Hide names is for the game's table; the next game brings its own).
    // On the table again, they are asked for (content/history.js keeps them for the game).
    if (!s !== !inGame) window.dispatchEvent(new CustomEvent(s ? 'tenhou-i18n-players-request' : 'tenhou-i18n-players-forget'));
    inGame = !!s;
    if (!s) { if (wrap && wrap.isConnected) { open(false); wrap.remove(); } return; }
    if (!wrap) build();
    if (wrap.parentElement !== s.parent) s.parent.append(wrap);
    if (s.fontSize && wrap.style.fontSize !== s.fontSize) wrap.style.fontSize = s.fontSize;
    // The history: under the button, as wide as the margin beside the table (or 16em over the
    // table's edge when the window has next to none), down to the window's bottom.
    const on = now.gameHistory && rows.length > 0;
    history.style.display = on ? 'block' : 'none';
    if (on) {
      const b = wrap.firstElementChild.getBoundingClientRect();
      const px = Math.round(Math.max(12, Math.min(22, innerHeight / 48)));
      // the margin beside the table, with the text smaller when it is narrow (down to 11px)
      const margin = innerWidth - s.right - 2 * GAP;
      const fits = margin >= 8 * 11;
      const fs = fits ? Math.max(11, Math.min(px, Math.floor(margin / 11))) : px;
      const st = { top: `${Math.round(b.height + GAP)}px`, right: `${T4 ? GAP : GAP - 1}px`, width: `${Math.round(fits ? margin : 16 * px)}px`,
        maxHeight: `${Math.round(innerHeight - b.bottom - 2 * GAP)}px`, fontSize: `${fs}px` };
      for (const [k, v] of Object.entries(st)) if (history.style[k] !== v) history.style[k] = v;
      if (toBottom) { history.scrollTop = history.scrollHeight; toBottom = false; }
    }
  }

  // The results, from content/history.js (page context), now and whenever a hand ends.
  window.addEventListener('tenhou-i18n-history', e => {
    let d; try { d = JSON.parse(String(e.detail)); } catch (x) { return; }
    rows = Array.isArray(d.rows) ? d.rows : [];
    fillHistory();
    place();
  });

  // Hide names: content/anon.js and content/history.js (page context) do it, told here. Only
  // with the menu button there to switch it off again.
  const tellAnon = () => window.dispatchEvent(new CustomEvent('tenhou-i18n-anon',
    { detail: JSON.stringify({ on: now.mode !== 'off' && now.gameMenu && now.hideNames }) }));
  const bool = (k, v) => (typeof v === 'boolean' ? v : DEFAULTS[k]);

  api.storage.local.get(DEFAULTS).then(r => {
    now = { mode: r.mode, gameMenu: bool('gameMenu', r.gameMenu), gameHistory: bool('gameHistory', r.gameHistory), hideNames: bool('hideNames', r.hideNames) };
    tellAnon();
    setInterval(place, 700);
    window.dispatchEvent(new CustomEvent('tenhou-i18n-history-request'));
    // a click elsewhere closes the menu
    document.addEventListener('pointerdown', e => { if (isOpen() && !wrap.contains(e.target)) open(false); }, true);
  });
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !now) return;
    for (const [k, c] of Object.entries(changes)) {
      if (k === 'mode') now.mode = c.newValue;
      else if (k in DEFAULTS) now[k] = bool(k, c.newValue);
    }
    tellAnon();
    fillMenu();
    place();
  });
})();
