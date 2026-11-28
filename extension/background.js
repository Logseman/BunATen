// Keeps the network rules in step with the mode chosen in the popup.
//
// The mode is kept in two places (see popup.js): storage.local, which the content
// scripts read, and the enabled rulesets, which redirect the game's string tables.
// Browsers turn a manifest's rulesets back to their manifest setting ("community"
// enabled) when the extension is updated or loaded again, while storage.local keeps
// the mode. Without this, a player who chose Off would get the community tables back
// after an update, with the popup still showing Off.
const api = globalThis.browser ?? globalThis.chrome;

async function sync() {
  const { mode } = await api.storage.local.get({ mode: null });
  const want = mode === 'off' ? [] : ['community'];
  const on = await api.declarativeNetRequest.getEnabledRulesets();
  const enable = want.filter(r => !on.includes(r));
  const disable = on.filter(r => r === 'community' && !want.includes(r));
  if (enable.length || disable.length) {
    await api.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: enable, disableRulesetIds: disable });
  }
}

api.runtime.onInstalled.addListener(() => { sync(); });
api.runtime.onStartup.addListener(() => { sync(); });
sync();
