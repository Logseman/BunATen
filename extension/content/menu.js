// Isolated-world script: the BunATen button in the window's top right corner, during a game or
// a replay, with a menu of BunATen options. On a wide window that corner is in the black margin
// beside the table, which the game leaves empty during a game; the button takes the game's own
// button style:
//   - /3/: where the lobby shows its settings button (button[name=cfg]), the same kind of button;
//     options as in the game's settings (input.checkboxt + label, .select-wrapper > button).
//   - /4/: a dropdown in the markup and classes of the game's own (span.dropdown >
//     button.adr.btn + div), at the window's corner rather than beside the game's gear; options
//     as the gear menu's checkboxes and buttons (.checkbox, .s7; the chosen one .s8.s4). The menu
//     is opened by this script (the game closes its own dropdowns on any click).
// For now it holds the popup's tile options (the same storage keys, so both stay in step). The
// tiles are made when the page loads, so a change here is saved and shows from the next page
// load: this menu never reloads the page (that would leave the game).
// Not shown when the extension is off, nor when the popup's "Game menu button" is unticked.
// Clicks in it stay in it: the game takes clicks on the table as moves.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const T4 = /^\/4\//.test(location.pathname);
  const DEFAULTS = { mode: 'community', gameMenu: true, tiles: 'stock', back: 'stock', lighten: false, numbers: false };
  // The options: a choice of values, or on/off.
  const ITEMS = [
    { key: 'tiles', label: 'Faces', values: [['stock', 'Stock'], ['mj', 'MJ']] },
    { key: 'back', label: 'Backs', values: [['stock', 'Stock'], ['ema', 'EMA']] },
    { key: 'lighten', label: 'Lighten tiles' },
    { key: 'numbers', label: 'Numbers on tiles' },
  ];
  const LATER = 'Shown from the next page load.';
  const ID = 'tb-game-menu';
  let now = null, atLoad = null, wrap = null, panel = null, drop = null;

  const norm = (key, v) => {
    const item = ITEMS.find(i => i.key === key);
    if (!item.values) return !!v;
    return item.values.some(([x]) => x === v) ? v : item.values[0][0];
  };
  const set = (key, v) => api.storage.local.set({ [key]: v });

  // Clicks, taps and wheel turns in the menu are the menu's: the game never sees them.
  const keep = el => {
    for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup',
      'touchstart', 'touchend', 'wheel', 'keydown']) el.addEventListener(t, e => e.stopPropagation());
  };
  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'style') e.setAttribute('style', v); else if (k === 'class') e.className = v; else e[k] = v;
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };

  // The menu's rows, drawn again whenever an option changes (here, in the popup, or elsewhere).
  function fill() {
    if (!panel) return;
    panel.textContent = '';
    panel.append(el('div', { style: `font-weight:bold;padding:0.3em 0.5em;white-space:nowrap;${T4 ? '' : 'font-size:175%;'}` }, 'BunATen'));
    for (const item of ITEMS) {
      const v = now[item.key];
      const id = `${ID}-${item.key}`;
      let row;
      if (!item.values) {
        const box = el('input', { type: 'checkbox', id, checked: !!v, className: T4 ? 'checkbox' : 'checkboxt' });
        box.addEventListener('change', () => set(item.key, box.checked));
        row = el('div', { style: 'padding:0.2em 0.5em;white-space:nowrap;' }, box,
          el('label', { htmlFor: id, className: T4 ? 'checkbox' : 'bth', style: T4 ? 'width:100%;' : '' }, item.label));
      } else if (T4) {
        // the gear menu's own buttons (.dropdown > div > button.s7, so straight in the menu),
        // side by side; the chosen one ticked
        row = [el('div', { style: 'padding:0.2em 0.5em 0;' }, `${item.label}:`)].concat(item.values.map(([val, name]) => {
          const b = el('button', { type: 'button', className: `s7 nobr${val === v ? ' s8 s4' : ''}`, style: `width:${100 / item.values.length}%;` }, name);
          b.addEventListener('click', () => set(item.key, val));
          return b;
        }));
      } else {
        // the game's settings: "Name: [value ▾]", a click takes the next value
        const b = el('button', { type: 'button', name: id }, item.values.find(([x]) => x === v)[1]);
        b.addEventListener('click', () => {
          const i = item.values.findIndex(([x]) => x === v);
          set(item.key, item.values[(i + 1) % item.values.length][0]);
        });
        row = el('div', { style: 'padding:0.2em 0.5em;white-space:nowrap;' }, el('span', { className: 'bth' }, `${item.label}: `),
          el('div', { className: 'select-wrapper' }, b));
      }
      panel.append(...[].concat(row));
    }
    const changed = ITEMS.some(i => now[i.key] !== atLoad[i.key]);
    panel.append(el('div', { className: 'gray', style: `padding:0.3em 0.5em;white-space:nowrap;font-size:${T4 ? 80 : 125}%;${changed ? '' : 'display:none;'}` }, LATER));
  }

  const isOpen = () => !!panel && panel.style.display !== 'none';
  const open = on => { if (panel) panel.style.display = on ? 'block' : 'none'; };

  function build() {
    if (T4) {
      // span.dropdown > button.adr.btn + div: the gear's own markup and classes
      panel = el('div', { style: 'display:none;width:18em;max-height:50em;right:0;' });
      const button = el('button', { type: 'button', className: 'adr btn', title: 'BunATen' }, '文');
      drop = el('span', { className: 'dropdown' }, button, panel);
      wrap = el('div', { id: ID, style: 'position:fixed;top:0;right:0;z-index:10;' }, drop);
      button.addEventListener('click', () => open(!isOpen()));
    } else {
      // the lobby gear's place and style (button[name=cfg]); the menu under it
      const button = el('button', { type: 'button', name: 'tbmenu', title: 'BunATen' }, '文');
      panel = el('div', { style: 'display:none;position:absolute;top:100%;right:0;font-size:55%;text-align:left;' +
        'background:rgba(0,0,0,0.85);border:1px solid #444;padding:0.3em 0;' });
      wrap = el('div', { className: 'nosel', id: ID, style: 'position:absolute;top:0;right:1px;z-index:2;' }, button, panel);
      button.addEventListener('click', () => open(!isOpen()));
    }
    keep(wrap);
    fill();
  }

  const visible = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  // Where the button goes now, or null when it should not be shown.
  function spot() {
    if (T4) {
      // In a game or a replay: the game's gear is there, a dropdown whose button is the icon
      // font's alone (the lobby's language dropdown shows text instead). The button takes the
      // gear's size.
      const gear = [...document.querySelectorAll('span.dropdown > button.adr')].find(b => !(wrap && wrap.contains(b)) &&
        /icons2/.test(b.getAttribute('style') || '') && visible(b));
      return gear ? { parent: document.body, before: null, fontSize: getComputedStyle(gear.parentElement).fontSize } : null;
    }
    // In a game or a replay: the table is there, and none of the lobby's or the login screen's
    // top buttons (settings, language, log out, change ID).
    if ([...document.querySelectorAll('button[name=cfg], button[name=lang], button[name=logout], button[name=clearid]')].some(visible)) return null;
    const table = [...document.querySelectorAll('div.tbl')].filter(d => d.getBoundingClientRect().width > 200)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    return table && table.parentElement ? { parent: table.parentElement, before: null } : null;
  }
  function place() {
    if (!now || now.mode === 'off' || !now.gameMenu) { if (wrap) { wrap.remove(); wrap = panel = null; } return; }
    const s = spot();
    if (!s) { if (wrap && wrap.isConnected) { open(false); wrap.remove(); } return; }
    if (!wrap) build();
    if (wrap.parentElement !== s.parent) s.parent.insertBefore(wrap, s.before);
    if (s.fontSize && wrap.style.fontSize !== s.fontSize) wrap.style.fontSize = s.fontSize;
  }

  api.storage.local.get(DEFAULTS).then(r => {
    now = Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, k === 'mode' || k === 'gameMenu' ? r[k] : norm(k, r[k])]));
    now.gameMenu = r.gameMenu !== false;
    atLoad = { ...now };
    setInterval(place, 700);
    // a click elsewhere closes the menu
    document.addEventListener('pointerdown', e => { if (isOpen() && !wrap.contains(e.target)) open(false); }, true);
  });
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !now) return;
    for (const [k, c] of Object.entries(changes)) {
      if (!(k in DEFAULTS)) continue;
      now[k] = k === 'gameMenu' ? c.newValue !== false : k === 'mode' ? c.newValue : norm(k, c.newValue);
    }
    fill();
    place();
  });
})();
