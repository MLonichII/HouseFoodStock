// StockMate light/dark mode.
// Loaded in <head> so the saved mode applies before the page draws (no flash).
// Always starts in light mode; the choice is remembered on this device for every page.
(function () {
  var KEY = 'stockmate-theme';
  var root = document.documentElement;

  function saved() {
    try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }
  function apply(mode) {
    if (mode === 'dark') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    var switches = document.querySelectorAll('.theme-switch');
    for (var i = 0; i < switches.length; i++) {
      switches[i].setAttribute('aria-checked', mode === 'dark' ? 'true' : 'false');
    }
  }

  apply(saved());

  document.addEventListener('DOMContentLoaded', function () {
    apply(saved());
    var switches = document.querySelectorAll('.theme-switch');
    for (var i = 0; i < switches.length; i++) {
      switches[i].addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(KEY, next); } catch (e) {}
        apply(next);
      });
    }
  });

  // Keep other open StockMate tabs in sync
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(saved()); });
})();
