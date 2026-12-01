// Modes:
//   community -> rules/community.json (community string tables), hardcoded-text
//                translation and fonts
//   off       -> nothing; the game shows Tenhou's own text
// The mode is kept in two places: the enabled rulesets (for the network rules)
// and storage.local (read by content/bridge.js for the hardcoded-text script).
const api = globalThis.browser ?? globalThis.chrome;
const RULESETS = { community: ['community'], off: [] };
const TENHOU_TABS = ['https://tenhou.net/3/*', 'https://tenhou.net/4/*'];

async function currentMode() {
  const { mode } = await api.storage.local.get({ mode: null });
  if (mode === 'off') return 'off';
  if (mode) return 'community'; // also covers the removed "ids" mode of 0.1.0
  const on = await api.declarativeNetRequest.getEnabledRulesets();
  return on.includes('community') ? 'community' : 'off';
}

async function setMode(mode) {
  const enable = RULESETS[mode];
  const disable = ['community'].filter(r => !enable.includes(r));
  await api.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: enable, disableRulesetIds: disable });
  await api.storage.local.set({ mode });
  // Text is chosen when the game loads, so reload any open Tenhou tab.
  for (const tab of await api.tabs.query({ url: TENHOU_TABS })) api.tabs.reload(tab.id);
}

(async () => {
  const form = document.getElementById('mode');
  form.elements.mode.value = await currentMode();
  // WRC romaji for the yaku and abortive draws: an option of community mode; the names are
  // chosen when the game loads, so open Tenhou tabs reload.
  const romaji = document.getElementById('romaji');
  romaji.checked = !!(await api.storage.local.get({ romaji: false })).romaji;
  const romajiRow = document.getElementById('romaji-row');
  const showRomaji = () => { const on = form.elements.mode.value === 'community'; romaji.disabled = !on; romajiRow.classList.toggle('off', !on); };
  showRomaji();
  romaji.addEventListener('change', async e => {
    e.stopPropagation(); // not a mode change
    await api.storage.local.set({ romaji: romaji.checked });
    for (const tab of await api.tabs.query({ url: TENHOU_TABS })) api.tabs.reload(tab.id);
  });
  // Tiles (content/tiles.js, the /3/ client): the faces (Tenhou's, or the MJ set), the backs
  // (Tenhou's, or a picture from tiles/backs/), whether they are lightened, and whether they show numbers; options of community mode, read when the game loads, so open Tenhou
  // tabs reload.
  const tiles = document.getElementById('tiles'), back = document.getElementById('back'), lighten = document.getElementById('lighten'), numbers = document.getElementById('numbers');
  const tileOpts = document.getElementById('tile-opts');
  const t = await api.storage.local.get({ tiles: 'stock', back: 'stock', lighten: false, numbers: false });
  tiles.value = t.tiles === 'mj' ? 'mj' : 'stock';
  back.value = ['ema', 'europe'].includes(t.back) ? t.back : 'stock';
  lighten.checked = !!t.lighten;
  numbers.checked = !!t.numbers;
  const showTiles = () => { const on = form.elements.mode.value === 'community'; tiles.disabled = back.disabled = lighten.disabled = numbers.disabled = !on; tileOpts.classList.toggle('off', !on); };
  showTiles();
  const saveTiles = async () => {
    await api.storage.local.set({ tiles: tiles.value, back: back.value, lighten: lighten.checked, numbers: numbers.checked });
    for (const tab of await api.tabs.query({ url: TENHOU_TABS })) api.tabs.reload(tab.id);
  };
  tiles.addEventListener('change', saveTiles);
  back.addEventListener('change', saveTiles);
  lighten.addEventListener('change', saveTiles);
  numbers.addEventListener('change', saveTiles);
  form.addEventListener('change', e => { if (e.target.name !== 'mode') return; setMode(e.target.value); showRomaji(); showTiles(); });
  // Debug recorder (content/recorder.js): content/bridge.js passes changes on, no reload.
  const debug = document.getElementById('debug');
  debug.checked = !!(await api.storage.local.get({ debug: false })).debug;
  const actions = document.getElementById('debug-actions');
  actions.hidden = !debug.checked;
  debug.addEventListener('change', () => { actions.hidden = !debug.checked; api.storage.local.set({ debug: debug.checked }); });
  // Export / Clear in the Tenhou tab in front, else in every open Tenhou tab.
  const tenhouTabs = async () => {
    const [front] = await api.tabs.query({ active: true, currentWindow: true });
    const all = await api.tabs.query({ url: TENHOU_TABS });
    return all.filter(t => front && t.id === front.id).length ? [front] : all;
  };
  const send = async what => { for (const t of await tenhouTabs()) api.tabs.sendMessage(t.id, { debug: what }).catch(() => {}); };
  document.getElementById('debug-export').addEventListener('click', () => send('export'));
  const clear = document.getElementById('debug-clear');
  clear.addEventListener('click', () => {
    // twice, to be sure (a popup can't always show confirm())
    if (clear.dataset.armed) { send('clear'); clear.textContent = 'Cleared'; delete clear.dataset.armed; return; }
    clear.dataset.armed = '1'; clear.textContent = 'Click again to clear';
  });
})();
