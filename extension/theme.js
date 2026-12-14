// Chrome's offscreen page (made by background.js): a service worker has no matchMedia,
// so this page watches the browser's colour scheme and tells background.js, which sets
// the toolbar icon to match. Firefox does the same from the manifest's theme_icons.
const dark = matchMedia('(prefers-color-scheme: dark)');
const tell = () => chrome.runtime.sendMessage({ toolbar: dark.matches ? 'dark' : 'light' }).catch(() => {});
dark.addEventListener('change', tell);
tell();
