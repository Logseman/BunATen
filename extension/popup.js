// Modes:
//   community -> rules/community.json (community string tables) + hardcoded-text translation
//   ids       -> rules/ids.json (⟦ID⟧ before every table string) + ⟪text⟫ before hardcoded text
//   off       -> nothing; the game shows Tenhou's own text
// The mode is kept in two places: the enabled rulesets (for the network rules)
// and storage.local (read by content/bridge.js for the hardcoded-text script).
const api = globalThis.browser ?? globalThis.chrome;
const RULESETS = { community: ['community'], ids: ['ids'], off: [] };
const TENHOU_TABS = ['https://tenhou.net/3/*', 'https://tenhou.net/4/*'];

async function currentMode() {
  const { mode } = await api.storage.local.get({ mode: null });
  if (mode) return mode;
  const on = await api.declarativeNetRequest.getEnabledRulesets();
  return on.includes('ids') ? 'ids' : on.includes('community') ? 'community' : 'off';
}

async function setMode(mode) {
  const enable = RULESETS[mode];
  const disable = Object.keys(RULESETS).filter(r => r !== 'off' && !enable.includes(r));
  await api.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: enable, disableRulesetIds: disable });
  await api.storage.local.set({ mode });
  // Text is chosen when the game loads, so reload any open Tenhou tab.
  for (const tab of await api.tabs.query({ url: TENHOU_TABS })) api.tabs.reload(tab.id);
}

(async () => {
  const form = document.getElementById('mode');
  form.elements.mode.value = await currentMode();
  form.addEventListener('change', e => setMode(e.target.value));
  try {
    const info = await (await fetch(api.runtime.getURL('build-info.json'))).json();
    const langs = [...new Set([...info.community, ...info.hardcoded])].sort();
    document.getElementById('langs').textContent = langs.length
      ? `Community translations included: ${langs.join(', ')}`
      : 'No community translations bundled yet.';
  } catch (e) { /* build-info.json is optional */ }
})();
