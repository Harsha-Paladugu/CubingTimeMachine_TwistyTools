// Cubing Time Machine – the old addresses of the rankings. Until the site had a front page the rankings were
// its first page: bookmarks and links on other sites name them as "/?event=333&date=2015-03-14" or as
// "index.html?…". The front page sends such an address on to rankings.html before anything is drawn.
// A small classic script in <head>, and a file of its own because the pages allow no inline script.
// The names are those an address of the rankings can have (PARAMS in js/core/url.js; a test holds the two
// lists against each other).
(function () {
  var NAMES = ['event', 'type', 'region', 'date', 'view', 'compare', 'sort', 'only', 'q', 'top', 'result'];
  var params;
  try {
    params = new URLSearchParams(location.search);
  } catch (error) {
    return;
  }
  for (var i = 0; i < NAMES.length; i++) {
    if (params.has(NAMES[i])) {
      location.replace('rankings.html' + location.search + location.hash);
      return;
    }
  }
})();
