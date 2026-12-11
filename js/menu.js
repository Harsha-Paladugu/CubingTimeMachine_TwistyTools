// Cubing Time Machine – the menu of the statistics, the same on every page.
// This one list is all there is to it: a further statistic is one more line here. The script stands right behind
// <nav id="menu"> in every page and fills it while the page is read, so that nothing moves afterwards.
(function () {
  var pages = [
    ['index.html', 'Rankings', 'The top 100 of any day'],
    ['psych.html', 'Psych sheets', 'Any competition, the day before'],
    ['person.html', 'Competitors', 'Anybody’s bests on any day'],
    ['versus.html', 'Head-to-head', 'Two competitors through time'],
    ['whatif.html', 'Your times', 'Where they stood in history'],
    ['clubs.html', 'Sub-X clubs', 'Who broke a barrier, and when'],
    ['countries.html', 'Country race', 'Countries in the top 100'],
    ['sor.html', 'Sum of ranks', 'The all-rounders of any day'],
    ['records.html', 'Oldest records', 'Records that stood the longest'],
    ['today.html', 'On this day', 'Records set on a date, by year'],
    ['map.html', 'World map', 'The countries on any day'],
  ];
  var nav = document.getElementById('menu');
  if (!nav) return;
  var here = location.pathname.split('/').pop() || 'index.html';
  nav.innerHTML = pages.map(function (page) {
    return '<a class="menu-item" href="' + page[0] + '"' + (page[0] === here ? ' aria-current="page"' : '') + '>'
      + '<span class="menu-name">' + page[1] + '</span> <span class="menu-hint">' + page[2] + '</span></a>';
  }).join('');
  // On a phone the menu is one row that can be pushed sideways: the page one is on is brought into sight.
  var current = nav.querySelector('[aria-current]');
  if (current && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = current.offsetLeft - 16;
})();
