// Cubing Time Machine – the menu of the statistics, the same on every page.
//
// This list is all there is to it. To add a statistic, add one line to the group it belongs to
// ([page, name, what it shows]); to add a group, add one more entry to GROUPS. Nothing else has to change:
// every page has <nav id="menu"> with this script right behind it, which fills the menu in while the page is
// read, so that nothing moves afterwards.
(function () {
  var GROUPS = [
    ['Lists', [
      ['stats.html', 'All statistics', 'Every statistic there is, each for any day'],
      ['index.html', 'Rankings', 'The top 100 of any day, with records and more'],
      ['sor.html', 'Sum of ranks', 'The all-round ranking of any day'],
      ['clubs.html', 'Sub-X clubs', 'Who had broken a barrier, and when'],
    ]],
    ['People', [
      ['person.html', 'Competitors', 'Anybody’s profile on any day'],
      ['versus.html', 'Head-to-head', 'Two competitors through time'],
      ['whatif.html', 'Your times', 'Where your results stood in history'],
    ]],
    ['Competitions', [
      ['psych.html', 'Psych sheets', 'Any competition, the day before it began'],
    ]],
    ['Records', [
      ['records.html', 'Oldest records', 'The records that stood the longest'],
      ['today.html', 'On this day', 'Records set on a day of the year'],
    ]],
    ['Countries', [
      ['countries.html', 'Country race', 'Countries in the world’s top 100'],
      ['map.html', 'World map', 'The countries on any day'],
    ]],
  ];

  var nav = document.getElementById('menu');
  if (!nav) return;
  var here = location.pathname.split('/').pop() || 'index.html';
  var current = '';
  var html = GROUPS.map(function (group) {
    return '<div class="menu-group"><h2 class="menu-label">' + group[0] + '</h2><ul>' + group[1].map(function (page) {
      if (page[0] === here) current = page[1];
      return '<li><a class="menu-item" href="' + page[0] + '" title="' + page[2] + '"' + (page[0] === here ? ' aria-current="page"' : '') + '>'
        + page[1] + '</a></li>';
    }).join('') + '</ul></div>';
  }).join('');
  // On a narrow screen the groups are folded away behind one button that names the page one is on.
  nav.innerHTML = '<button type="button" class="menu-toggle" aria-expanded="false" aria-controls="menu-groups">'
    + '<span class="menu-toggle-label">Statistics</span> ' + (current || 'All') + '</button>'
    + '<div class="menu-groups" id="menu-groups">' + html + '</div>';
  var toggle = nav.querySelector('.menu-toggle');
  toggle.addEventListener('click', function () {
    var open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
})();
