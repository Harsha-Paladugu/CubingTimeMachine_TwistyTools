// Cubing Time Machine – the menu, the same on every page: one line with the front page, the three pages most
// people come for, the catalogue of everything else and the page about the site.
//
// A new statistic needs no line here. The other tools and every statistic are listed on the front page and in
// the catalogue, from PAGES and STATISTICS in js/stats/index.js. Every page has <nav id="menu"> with this script
// right behind it, which writes the line while the page is read, so that nothing moves afterwards.
(function () {
  var LINE = [
    ['index.html', 'Home'],
    ['rankings.html', 'Rankings'],
    ['person.html', 'Competitors'],
    ['psych.html', 'Psych sheets'],
    ['stats.html', 'All statistics'],
    ['about.html', 'About'],
  ];

  var nav = document.getElementById('menu');
  if (!nav) return;
  // A server may show a page without the ending of its file, and the front page without a name at all.
  var name = function (page) { return page.replace(/\.html$/, ''); };
  var here = name(location.pathname.split('/').pop() || 'index.html');
  nav.innerHTML = '<ul class="menu-line">' + LINE.map(function (page) {
    return '<li><a class="menu-item" href="' + page[0] + '"' + (name(page[0]) === here ? ' aria-current="page"' : '') + '>' + page[1] + '</a></li>';
  }).join('') + '</ul>';
})();
