// Isolated-world helper: tells content/hardcoded.js (page context, which has
// no access to extension storage) which mode the popup is set to.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  let mode = null;
  const send = () => mode && window.dispatchEvent(new CustomEvent('tenhou-i18n-mode', { detail: mode }));
  window.addEventListener('tenhou-i18n-hello', send);
  api.storage.local.get({ mode: 'community' }).then(r => { mode = r.mode; send(); });
})();
