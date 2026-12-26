/* Appearance is System by default. The html tag ships with data-theme="system", and the stylesheets
   carry a prefers-color-scheme block for that value, so the very first paint already follows the
   device with nothing stored and nothing to flash. A stored Light or Dark override is applied here,
   before the stylesheets paint, so a returning visitor never sees the wrong theme first. */
(function () {
  try {
    var t = localStorage.getItem('ingato-studio-theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    document.documentElement.style.colorScheme = t === 'light' || t === 'dark' ? t : 'light dark';
  } catch (e) {}
})();
