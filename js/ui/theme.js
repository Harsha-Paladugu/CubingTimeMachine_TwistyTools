// Runs before the page is painted: a small classic script in <head>. It is a file of its own (not an
// inline script) so that the page can carry a strict Content-Security-Policy.
(function () {
  var root = document.documentElement;
  root.classList.remove('no-js');

  // Apply a saved theme before the first paint.
  try {
    var saved = localStorage.getItem('ctm-theme');
    if (saved === 'light' || saved === 'dark') {
      root.dataset.theme = saved;
      // The colour of the browser's own bars follows the saved theme as well (the tags stand above this script).
      var tags = document.querySelectorAll('meta[name="theme-color"]');
      for (var i = 0; i < tags.length; i++) tags[i].setAttribute('content', saved === 'dark' ? '#191919' : '#ffffff');
    }
  } catch (error) { /* storage unavailable: follow the system setting */ }

  // The page itself is a module script (js/pages/rankings.js, or js/pages/psych.js for the psych sheets) that
  // marks <html data-app> once it runs.
  // If it never does - blocked, failed to load, opened from disk, a very old browser - say so
  // instead of leaving "Loading" on the screen for ever.
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () {
      if (root.dataset.app) return;
      root.classList.add('is-broken');
      var box = document.getElementById('alert');
      if (!box) return;
      box.textContent = location.protocol === 'file:'
        ? 'This page cannot run when it is opened straight from disk. Serve the folder with a local web server instead: '
          + 'run "python -m http.server" inside it and open http://localhost:8000.'
        : 'The scripts of this page could not be loaded. Check the connection and reload the page.';
      box.hidden = false;
    }, 0);
  });
}());
