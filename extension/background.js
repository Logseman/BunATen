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

// Toolbar icon to match the toolbar: the -dark icons (red arrows, yellow tile) on a light
// toolbar, the usual ones on a dark toolbar. Firefox switches by itself (theme_icons in the
// manifest; its "dark" icon is the one for light toolbars). Chrome has no theme_icons, and
// its service worker no matchMedia: theme.html, an offscreen page, reports the colour
// scheme instead. No offscreen API (Firefox, Safari): nothing to do.
api.runtime.onMessage.addListener((m, sender) => {
  if (!m?.toolbar || sender.id !== api.runtime.id || sender.url !== api.runtime.getURL('theme.html')) return;
  const tag = m.toolbar === 'light' ? '-dark' : '';
  api.action.setIcon({ path: { 16: `icons/icon16${tag}.png`, 32: `icons/icon32${tag}.png` } });
});

async function watchTheme() {
  if (!api.offscreen) return;
  // The page lives until the browser closes, through the worker's restarts; the icon set
  // from it lasts the browser session. Only one may exist: a second create fails.
  if (await api.offscreen.hasDocument()) return;
  await api.offscreen.createDocument({
    url: 'theme.html',
    reasons: ['MATCH_MEDIA'],
    justification: 'Match the toolbar icon to the light or dark browser theme',
  }).catch(() => {});
}

watchTheme(); // every time the worker starts, browser start included (the onStartup above)
