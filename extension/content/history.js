// Page-context script: the results of the hands played so far in the game in progress, for the
// game history at the right of the window (content/menu.js draws it).
//
// The game's connection to its server (a WebSocket to *.mjv.jp) carries the game as JSON
// messages, the same fields as a game log: UN (the players' names, URL-encoded), TAIKYOKU (a
// new game), INIT and REINIT (a hand starts: seed = round, honba, riichi sticks, ...), AGARI (a
// win: who, fromWho, ten = fu,points,limit, sc = score,change for each seat, in hundreds) and
// RYUUKYOKU (a draw: type for the abortive ones, sc). Seats count from the player's own (0).
// Only results are kept: what every player has already been shown on the table.
//
// Each result is translated as the game's replay viewer writes its list of hands
// ("East 1 Honba 0 Tsumo: name 7900"), with the dictionaries of content/hardcoded.js
// (content/dicts.js), and handed over as JSON in a 'tenhou-i18n-history' event: when it
// changes, and when content/menu.js asks ('tenhou-i18n-history-request'). Kept in
// sessionStorage, so a reload in the middle of a game (which goes back to the game) keeps it.
// Nothing is kept or read when the extension is off.
(() => {
  'use strict';
  if (!/^\/[34]\//.test(location.pathname)) return;
  const DICTS = globalThis.__TENHOU_I18N_DICTS__ || { langs: {} };
  const STORE = 'tb-history';
  const SERVER = /^wss?:\/\/[^/]*\.mjv\.jp(?::\d+)?(?:\/|$)/;
  // Abortive draws, as the game names them (RYUUKYOKU type)
  const DRAWS = { yao9: '九種九牌', reach4: '四家立直', ron3: '三家和了', kan4: '四槓散了', kaze4: '四風連打', nm: '流し満貫' };

  let mode = null; // 'community' | 'off', from content/bridge.js
  window.addEventListener('tenhou-i18n-mode', e => {
    try { mode = JSON.parse(String(e.detail)).mode; } catch (x) { /* not ours */ }
  });

  // Same rule as the game: localStorage.lang, else the browser language.
  function gameLang() {
    let l = null;
    try { l = localStorage.getItem('lang'); } catch (e) { /* storage blocked */ }
    l = String(l || navigator.language || 'ja').split('-')[0];
    return l === 'JP' ? 'ja' : l === 'EN' ? 'en' : l;
  }
  const lang = gameLang();
  const dict = Object.assign({}, lang !== 'ja' ? DICTS.langs.en || {} : {}, lang !== 'ja' && lang !== 'en' ? DICTS.langs[lang] || {} : {});
  const t = k => { const v = dict[k]; return v === undefined ? k : v === '<empty>' ? '' : v; };
  const withN = (k, n) => { const v = t(k); return v.includes('{n}') ? v.replace('{n}', n) : `${n}${v}`; };

  // ---- the game so far: names, and each result with the hand it ended
  let game = { names: [], hands: [] };
  try { game = JSON.parse(sessionStorage.getItem(STORE)) || game; } catch (e) { /* none, or blocked */ }
  let seed = null; // the hand in progress: [round, honba]
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(game)); } catch (e) { /* full, or blocked */ } };
  const nums = s => String(s || '').split(',').map(Number);

  function take(m) {
    switch (m.tag) {
      case 'TAIKYOKU': game = { names: game.names, hands: [] }; seed = null; break;
      case 'UN':
        if (m.n0 === undefined) return; // a player coming back: no names
        game.names = [0, 1, 2, 3].map(i => { try { return decodeURIComponent(m[`n${i}`] || ''); } catch (e) { return m[`n${i}`] || ''; } });
        break;
      case 'INIT': case 'REINIT': { const s = nums(m.seed); seed = [s[0], s[1]]; return; }
      case 'AGARI':
        if (!seed) return;
        game.hands.push({ seed, tag: 'AGARI', who: +m.who, from: +m.fromWho, points: nums(m.ten)[1], sc: nums(m.sc) });
        break;
      case 'RYUUKYOKU':
        if (!seed) return;
        game.hands.push({ seed, tag: 'RYUUKYOKU', type: m.type || '', sc: nums(m.sc) });
        break;
      default: return;
    }
    save();
    send();
  }

  // ---- the rows, translated
  const name = seat => (seat === 0 ? t('私') : game.names[seat] || '?');
  function rows() {
    return game.hands.map(h => {
      const [r, honba] = h.seed;
      const row = {
        wind: t('東南西北'[Math.floor(r / 4) % 4]), south: !!(r & 4), // the viewer's colours: East and West blue, South and North red
        round: `${r % 4 + 1}${t('局')}`, honba: withN('本場', honba),
        changes: [],
      };
      for (let i = 0; i * 2 + 1 < h.sc.length; i++) if (h.sc[i * 2 + 1]) row.changes.push([name(i), h.sc[i * 2 + 1] * 100]);
      if (h.tag === 'AGARI') {
        row.kind = h.who === h.from ? 'tsumo' : 'ron';
        row.label = t(h.who === h.from ? 'ツモ' : 'ロン');
        row.winner = name(h.who);
        row.points = h.points;
        if (h.who !== h.from) { row.against = t('放銃:').trim(); row.loser = name(h.from); }
      } else {
        row.kind = 'draw';
        row.label = t('流局');
        if (DRAWS[h.type]) row.detail = t(DRAWS[h.type]);
      }
      return row;
    });
  }
  const send = () => {
    if (mode === 'off') return;
    window.dispatchEvent(new CustomEvent('tenhou-i18n-history', { detail: JSON.stringify({ rows: rows() }) }));
  };
  window.addEventListener('tenhou-i18n-history-request', send);

  // ---- the game's connection: its messages read as they come (the game is left as it is)
  const Native = window.WebSocket;
  if (typeof Native !== 'function') return;
  class Watched extends Native {
    constructor(...args) {
      super(...args);
      if (!SERVER.test(String(args[0])) || mode === 'off') return;
      this.addEventListener('message', e => {
        if (typeof e.data !== 'string' || e.data.charAt(0) !== '{' || mode === 'off') return;
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m && typeof m.tag === 'string') take(m);
      });
    }
  }
  window.WebSocket = Watched;
})();
