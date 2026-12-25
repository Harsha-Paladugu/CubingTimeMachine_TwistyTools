# Cubing Time Machine

The top 100 of every WCA speedcubing event – single and average – as it stood
on **any day in history**, for the **world**, every **continent** and every
**country**, with record histories and a few more statistics. And the psych
sheet of any past competition, as it would have looked the day before it
began, and the profile of any competitor as it stood on any day.

Pick an event, a region and a date, and the page rebuilds the ranking of that
day in your browser. It is a plain static site (HTML, CSS, JavaScript and JSON
files, no build step), so it can be hosted anywhere, including GitHub Pages.

**Live site:** <https://statistics.twistytools.com/>

## What you can do with it

- Choose any of the 17 current WCA events or the 4 retired ones (Feet, Magic,
  Master Magic, old-style Multi-Blind), **single** or **average**.
- Choose the **world**, one of the 6 **continents** or one of 168
  **countries**: every region has its own top 100.
- Choose **any date** from 1982 until the newest export: type it, use the
  calendar, step by day / week / month / year, drag across the chart, or press
  **Play** and watch history run.
- Five views of the same day:
  - **Top 100** – who was ranked where, with the result, the country
    represented at the time, the competition, the solves behind an average
    and the record it was at the time (world, continental or national).
    "Movement since" shows who climbed, dropped or was new compared with an
    earlier date.
  - **Record history** – every world, continental or national record of the
    region up to that day, by how much it improved and how long it stood.
  - **Days at No. 1** – who held the record for how long, in how many
    stretches.
  - **Days in the top 100** – who has spent the most days in the list, in
    how many stretches, and the best place they reached.
  - **Countries** – the continental and national records of every country on
    that day and how many people each one has in the list.
- Key figures of the day (No. 1, the mark for 100th place, how long the record
  has stood, countries in the list, the oldest result still in it) and a chart
  of No. 1 and 100th place over time that doubles as the date slider.
- **Top**: the lists have 100 places unless you ask for another number, up to
  the top 1,000. Type it into the field or pick one of the sizes on offer.
- **Rank a result**: type a time (or a number of moves, or a Multi-Blind
  result) and see where it would have stood on the chosen day in the chosen
  region – its place, how that compares with the record of the day, and until
  when it would have been No. 1, in the top 10, the top 100 and the top 1,000.
  A line in the list marks the spot.
- **Psych sheets** (`psych.html`): look up any of the more than 18,000 past
  competitions by name, city, country or year and see who competed in each
  event, with the best single and average they had the day before it began,
  their world ranks at the time, and the place they then finished in.
- **Competitors** (`person.html`): look somebody up by name or WCA ID and see
  their profile as it stood on any day – the best single and average they had
  in every event, the day each of them counts from, and its place in the
  country, the continent and the world at the time. Every place links to the
  ranking of that day. Below that: the records they had set and held, the
  best rank they ever had in each event with its result and when they first
  had it, their world rank through time with the barriers they broke, their
  best and latest averages of 12, 50 and 100 attempts in a row, their sum of
  ranks, their latest personal bests, their numbers by event and by year,
  and every competition they had been to, round by round - place, single,
  average and solves, with personal bests and records marked.
- **Yearly recap** (`recap.html`): one competitor's year in numbers, beside
  the year before - competitions, podiums, records, personal bests and their
  ranks, every event and competition, and the people they met. Any year, up
  to any date.
- **All statistics** (`stats.html`): the statistics of the
  [WCA's statistics site](https://statistics.worldcubeassociation.org/), of
  [Jonatan Kłosko's WCA statistics](https://jonatanklosko.github.io/wca_statistics/)
  and of [cubing.com](https://cubing.com/results/statistics) in one place, and
  some that are only here – about 90 of them, from the most competitions and
  the best medal collection to the longest streak of solves under a barrier.
  Each of them for any day, most of them for the world, a continent or a
  country, and those of the other sites with a link to where they are
  published for today.
- **Head-to-head** (`versus.html`): two competitors and one event – their
  personal bests on one chart, who was ahead on how many days, and every day
  the lead changed.
- **Your times** (`whatif.html`): type in results (or load somebody's bests)
  and pick a number: until when would each of them have been in the top N of
  the world or of a country?
- **Sub-X clubs** (`clubs.html`): pick a barrier and see how many people had
  broken it on any day, who the first ones were, and how the club grew. Ask
  for "at least 3 times" and the club is everybody with three or more such
  results, with how many each of them has.
- **Country race** (`countries.html`): how many people each country had in
  the world's top 100 or top 1,000, through time.
- **Sum of ranks** (`sor.html`): the all-round ranking of the world, a
  continent or a country on any day.
- **Oldest records** (`records.html`): the national, continental or world
  records that had stood the longest on any day, and when each finally fell.
- **Record evolution** (`evolution.html`): the results in places 1, 10 and
  100 of an event through time, singles and averages on one chart, for the
  world, a continent or a country.
- **On this day** (`today.html`): the world and continental records set on a
  day of the year, year by year.
- **World map** (`map.html`): the countries shaded by their national record,
  or by how many people they have in the world's list, with a slider that
  moves the map through time.
- Profiles also list the records somebody set and holds, chart the world
  rank of an event through a whole career with the barriers they broke, and
  work out their sum of ranks on request. And
  a psych sheet says what then happened: the podium and its seeds, the
  biggest climbs, and the records set at the competition.
- The front page says what day it is in the data, how much there is, which
  records were set on this day of the year and which are the newest - and
  lists every tool and every statistic by subject. "All statistics" has a line
  about each of them and a field that finds one by a word.
- "About" (`about.html`) is the guide to the site: every tool and what it can
  do, what is easy to miss, how results are counted, where the data comes from
  and whose work the site builds on.
- A menu at the top of every page leads to the front page, the rankings, the
  competitors, the psych sheets, the list of all statistics and the page about
  the site (it is in `js/ui/menu.js`), and a link above it back to
  <https://twistytools.com/>.
- Filter a list by name or country (the Top 100 and the Record history also by
  competition), and copy a link that opens exactly the view you are looking
  at.
- Light and dark, works on phones, usable with the keyboard and with screen
  readers, prints as a plain table.

## Put it on GitHub Pages

You need a GitHub account and [Git](https://git-scm.com/downloads). GitHub
Pages is free for **public** repositories (private ones need a paid plan).

1. Create a new, empty repository on GitHub (no README, no licence file).
2. In a terminal in this folder:

   ```
   git init -b main
   git add .
   git commit -m "Cubing Time Machine"
   git remote add origin https://github.com/<your-user-name>/<repository-name>.git
   git push -u origin main
   ```

   Use Git rather than dragging the files into the GitHub website: the folder
   contains hidden entries (`.github/`, `.gitignore`, `.nojekyll`) that a
   drag-and-drop upload tends to leave behind, and the site needs them.
3. On GitHub open **Settings → Pages** and under **Build and deployment →
   Source** choose **GitHub Actions**.
4. Open the **Actions** tab, choose **Build and deploy** and press
   **Run workflow**. (The run that started with your push began before Pages
   was switched on, so it will have failed at its last step. That is expected.)

Five to ten minutes later the site is live at
`https://<your-user-name>.github.io/<repository-name>/` – or at your own
domain, if the repository has one (a `CNAME` file in this folder and the
**Custom domain** field on the same settings page).

The workflow (`.github/workflows/deploy.yml`) downloads the newest WCA export,
rebuilds the data, checks it and publishes the site. It publishes the
stylesheets and scripts under a folder named after the commit
(`assets/<commit>/css`, `assets/<commit>/js`) and points the pages at it, so
that a browser, or a cache in front of the site such as Cloudflare, can
never put an old stylesheet or script under a new page. It runs on every push,
once a day, and whenever you press **Run workflow**.

Good to know:

- The `data/` folder is **not** stored in the repository (it is listed in
  `.gitignore`): it is about 43,000 files (some 880 MB) that change every
  day, and the workflow generates them afresh for each deployment. You only
  need a copy of your own to run the site on your computer (see below).
- If a check fails – for example because the WCA changed the format of its
  export, or because a build suddenly contains far fewer results than the one
  that is online – nothing is published and the site keeps showing the
  previous data. GitHub sends you an e-mail about the failed run; the log says
  which check it was. Should the smaller data turn out to be right, press
  **Run workflow** again with the box *Publish even if the new data is much
  smaller …* ticked.
- Only the default branch is published. A run on another branch builds and
  tests everything and then stops with a message saying so.
- GitHub pauses scheduled workflows in repositories without any activity for
  60 days – the daily runs of the workflow itself do not count as activity,
  only commits do. It tells you by e-mail; one click on the Actions tab
  re-enables it, and so does any push.
- A full run takes five to ten minutes, most of it for downloading the export
  and building the data.
- To refresh less often, change the `cron` line in the workflow file.

### Without the automation

If you would rather publish a fixed snapshot and update it by hand:

1. Remove the line `data/` from `.gitignore` and delete
   `.github/workflows/deploy.yml`.
2. Commit and push everything, including `data/` (about 880 MB; the options
   `--deep`, `--no-everyone`, `--no-competitions`, `--no-persons` and `--no-stats` under
   [Rebuild the data](#rebuild-the-data) make it smaller).
3. **Settings → Pages → Source: Deploy from a branch**, branch `main`, folder
   `/ (root)`.

To update the rankings later, rebuild the data on your computer (see below)
and commit the changed `data/` folder.

## Run it on your computer

Start a small web server in this folder:

```
python -m http.server 8000 --bind 127.0.0.1
```

and open <http://localhost:8000>.

The page needs the `data/` folder. A fresh clone from GitHub does not have
one: build it first (see [Rebuild the data](#rebuild-the-data)).

Opening a page with a double-click does **not** work: browsers do not let a
page that was opened straight from disk load its scripts and data. The page
says so itself when that happens.

If the page says that its scripts could not be loaded although the server is
running: on some Windows computers `.js` files are registered with a wrong
content type, Python's server passes that on, and browsers then refuse the
scripts. Any other static server works, for example `npx serve`.

## Rebuild the data

Requires Python 3.9 or newer and nothing else.

```
python scripts/build_data.py
```

This downloads the newest export (about 400 MB, kept in `.cache/`), reads all
of it and rewrites `data/`. It takes about ten minutes and 4.5 GB of
memory; the competition files account for one to two minutes and 0.5 GB of
that. `data/` and `.cache/` are managed by the script: use folders that are
reserved for it.

| Option | Meaning |
| --- | --- |
| `--zip FILE` | Use an export you already downloaded (the **TSV** zip from <https://www.worldcubeassociation.org/export/results>). |
| `--top N` | Size of the standard rankings (default 100). The site adapts by itself. |
| `--deep M` | The longest list the data supports (default 1000): every region whose top M has results that its top N does not have gets a second, deeper file. `--deep 0` builds without these files; any other number has to be larger than `--top`. |
| `--no-everyone` | Build without the everyone files, which hold everybody's personal bests through time and are what the place of any result is worked out from. |
| `--no-persons` | Build without the files of the competitor profiles: everybody's personal bests through time, the lists a name is looked up in and what everybody did at their competitions round by round with every solve. The page `person.html` then says that this copy of the data has none. |
| `--no-competitions` | Build without the competition files, which hold the psych sheets of every competition: who took part, with the bests and world ranks they had before it began. A profile then has no list of competitions either, which names them by their place in the list of competitions, and the files of `stats.html` are left out too. Everything else comes out exactly as it does with them. |
| `--regions all\|continents\|world` | Which rankings to build: world, continents and countries (default), without the countries, or the world only. |
| `--selftest N` | Also compare N random event / region / date combinations with a slow brute-force calculation. With the deeper files that adds N/5 rankings of a larger size; with the everyone files the places of 7 results on each of N/2 days and the days on which 6 results were beaten in each of N/6 regions; with the competition files N/3 psych sheets. |
| `--seed NUMBER` | Which random combinations `--selftest` picks. By default the seed is today's date, so a daily build tests other days every time; it is printed, so a failure can be repeated. |
| `--fixtures FILE` | Save what `--selftest` found by brute force for `tests/check_engine.mjs`. |
| `--previous-meta FILE` | The `meta.json` of the previous build, to notice a build that lost results (default: the one already in the output folder). |
| `--allow-shrink` | Write the data even if it is over 10 % smaller than the previous build. |
| `--skip-verify` | Do not compare the outcome with the WCA's own ranking tables. |
| `--allow-mismatch` | Write the data even though a check failed (the script still reports failure). |
| `--out DIR`, `--cache DIR` | Where to write the data / keep downloads. |

Every run checks the export and its own outcome and writes nothing if a check
fails:

- The rankings of the export day – world, continental and national – have to
  equal the WCA's own ranking tables from the same export: the top 100 as the
  standard files give it, the top 1,000 as the deeper files give it and, from
  the everyone files, the best result and the ranks of every single person in
  those tables. One difference is allowed for. The WCA works those tables out
  some time after results are posted, so an export that is made in between has
  the results of the newest competitions without their ranks. The build then
  finds the competitions at which somebody did better than the tables say and
  holds the tables against itself without them: everybody's best and ranks
  have to be equal, and then the data is written with all the results and a
  note in the log. Anything that no missing competition explains is a failed
  check as before.
- Every row of every ranking file has to be an entry of the everyone files:
  the same person, country, day and result.
- Every average in a ranking file has to come with its complete list of
  solves.
- The export must not have a hole that only a guess could fill: a result
  whose competition, event, round type or country has no (usable) row in the
  export's own tables, or somebody in a ranking file who is missing from its
  persons table.
- Every competition file and the list of them are read back from their text,
  the way the page reads them: they have to be well-formed, agree with each
  other and say about each competition what the export's competitions table
  says.
- The competition files must not have such a hole either: a result row whose
  competition has no usable row in the competitions table, somebody who is
  missing from the persons table, a country without a row or a name, or a
  round type without a rank where it decides which round was somebody's
  last. A competition whose id cannot be the name of a file on every system
  fails the build as well, see [The competition files](#the-competition-files).

Two more things stop a build, and `--allow-mismatch` does not change them. A
build without any event or ranking row is never written. And a build that is
over 10 % smaller than the previous one – fewer events, ranking rows, files,
entries in the everyone files, competition files or entries on their sheets
than the previous `meta.json` reports – is only written with `--allow-shrink`.
Only numbers that mean the same are compared, so a build with another `--top`,
`--deep` or `--regions`, or one without the deeper, the everyone or the
competition files, is not taken for one that shrank, and neither is the first
build with these files after one that had none.

The log ends with how much each kind of file takes: about 880 MB in all. A
GitHub Pages site may be 1 GB at most; from 900 MB on the build warns that the
data is getting close. `--no-stats` leaves out the files of `stats.html`
(74 MB), and `--deep 0 --no-everyone --no-competitions --no-persons` builds the
standard files and the records alone, a tenth of the size.

## How it works

The export contains every official result ever – more than 7 million rows. The
site needs only a fraction of that:

> A person's position with a given personal best can only get *worse* over
> time, because everybody else only ever improves. So whoever is in the top 100
> on some day was already in the top 100 on the day they set that personal
> best.

`scripts/build_data.py` therefore walks through history once per event and
region and keeps only the results that (a) improved their owner's personal
best and (b) ranked inside the region's top 100 on the day they were set. For
any date the browser takes each person's latest kept result up to that date
and ranks them. That reproduces the real top 100 of that day exactly,
including ties.

Every region of every event gets a file of its own
(`data/<event>/<region>.json`, for example `data/333/world.json`,
`data/333/europe.json`, `data/333/PL.json`), plus one file per event with every
result that ever set or equalled a national record (`records.json`). A visitor
only downloads what the list on screen needs: for a top 100 that is one or two
files of at most 150 KB each once compressed, usually far less.

The reasoning holds for a list of any size, so longer lists get files of their
own, built in exactly the same way for the top 1,000:
`data/<event>/<region>.deep.json`. Such a file repeats the rows of the
standard file, so that one file is enough for a list of any size up to 1,000,
and it only exists where it has something to add. That is the case for 959 of
the 2,600 standard files; for all the others the standard file already holds
every result a longer list needs.

What no list of the best can tell is where a result would have stood that is
not on it – a 9.87 in Europe on 14 March 2015, say. That takes everybody's
personal best of that day, and the everyone files hold exactly that:
`data/<event>/everyone.single.json` and `everyone.average.json` list every
improvement of everybody's personal best as bare numbers, without names or
competitions. The place of a result on a day is one more than the number of
people whose best was better by then. The same numbers give the days on
which one more person beat it, and so until when it would have been the
record, in the top 10 or in the top 100.

| Files | What they hold | Number | Size | The largest one |
| --- | --- | ---: | ---: | --- |
| `<region>.json` | the top 100 of a region through time | 2,600 | 83 MB | 0.4 MB, 150 KB compressed |
| `<region>.deep.json` | the top 1,000, where that is more | 959 | 211 MB | 2.4 MB, 0.8 MB compressed |
| `records.json` | the national, continental and world records of an event | 21 | 3 MB | 0.3 MB, 105 KB compressed |
| `everyone.single.json`, `everyone.average.json` | everybody's personal bests of an event through time | 40 | 39 MB | 5.4 MB, 2 MB compressed |
| `competitions/<id>.json` | the psych sheets of one competition | 18,482 | 173 MB | 0.4 MB, 190 KB compressed |
| `competitions/index.json` | the list of these competitions | 1 | 1.7 MB | 0.5 MB compressed |
| `persons/<year and two letters>.json` | the profiles of everybody whose WCA ID begins that way | 6,714 | 86 MB | 0.3 MB, 125 KB compressed |
| `persons/find-<two characters>.json` | the people with a name that has a word beginning that way | 574 | 36 MB | 1.3 MB, 0.45 MB compressed |
| `persons/<year and two letters>.history.json` | what the same people did at their competitions, round by round | 6,714 | 68 MB | 0.24 MB, 0.15 MB compressed |
| `persons/<year and two letters>.solves.bin` | the solves of those rounds, five to a round | 6,714 | 48 MB | 0.15 MB (stored compressed) |
| `persons/ids.json` | the WCA IDs of everybody, for the sum of ranks | 1 | 3 MB | 0.8 MB compressed |
| `owners.single.json`, `owners.average.json` | whose every part of an everyone file is | 40 | 13 MB | 1.9 MB, 0.8 MB compressed |
| `fast.single.json`, `fast.average.json` | the 100,000 fastest results of an event, one by one | 40 | 40 MB | 1.7 MB, 0.6 MB compressed |
| `stats/<event>.<part>.bin`, and five lists | the rows of the results table as columns, for the statistics of `stats.html` | 111 | 74 MB | 11.9 MB (the attempts of 3x3x3; these files are stored compressed) |

Together with `meta.json` and `manifest.json` that is about 43,000 files and
880 MB (as of December 2026).

### Psych sheets of the past

Before a competition the WCA site shows a *psych sheet* for every event: the
people who have registered, in the order of their personal bests, so that
everybody can see who the favourites are. The competition files hold the same
for every competition there has been, the way it would have looked on the
morning of its first day. For every event of the competition they say:

- **Who was there.** Everybody who has a result in that event at that
  competition, in any round – also somebody whose attempts all failed.
- **Their best single and best average before it.** The best they had at
  competitions that were over before this one began. A result counts from the
  last day of its competition, so "before" means: that last day lies before
  the first day of this one. What happened at the competition itself never
  counts, and neither does a competition that was still running when this one
  began.
- **The world rank of those two at that moment.** One more than the number of
  people who had a better one by then, counted the same way – everybody,
  whether they came to this competition or not. Equal bests share a rank.
- **Where they finished.** The place they took in the last round they reached:
  the one thing a psych sheet cannot know, added for comparison. Where two
  rounds were [dual rounds](#dual-rounds), it is the place of the two
  together.

Somebody without a successful result in the event before the competition has
no best and no rank on its sheet. That is nearly a quarter of the five million
entries: for many people a competition is their first one in an event.

What such a sheet is **not**:

- It is not the registration list. The export has no registrations, only
  results, so a sheet lists who *took part*. Somebody who registered and
  stayed at home is missing from it.
- It is not a copy of what the WCA site showed that morning. Results reach the
  WCA's database some days after a competition; here they count from the last
  day of their competition, whenever they were entered. Names are the current
  ones, as everywhere on this site, and the country is the one the person
  represented at that competition.

`scripts/psych_sheets.py` makes these files and has the exact definitions;
[The competition files](#the-competition-files) describes their layout.

Things worth knowing about the numbers:

- **A result counts from the last day of its competition.** The export does not
  record on which day of a competition a round was held.
- **Regions** follow the WCA's rule: a result belongs to the country its owner
  represented at the time, and to that country's continent. Somebody who
  changed country can appear in two national lists.
- **Ties** share a place, as on the WCA site. If several people tie for 100th
  place, all of them are listed.
- **Names** are the current ones; **countries** are the ones represented when
  the result was set.
- **Record tags** (WR, continental, NR) are the ones the WCA stores with the
  result: it was that record at the time.
- **The last few days are provisional.** Results appear in the export when the
  WCA publishes them, usually some days after a competition; the page says
  when competitions of the chosen day were still missing.

### The data files

```
data/meta.json                      the index: events, regions, countries, dates
data/manifest.json                  the names of all files of the build
data/<event>/<region>.json          a standard file: world.json, europe.json, PL.json, ...
data/<event>/<region>.deep.json     the deeper file of a region that has one
data/<event>/records.json           the records of the event
data/<event>/everyone.single.json   everybody's personal bests: singles
data/<event>/everyone.average.json  the same for averages (events that have them)
data/competitions/index.json        the competitions that have a file
data/competitions/<id>.json         one competition: its psych sheets
data/persons/2009ZE.json            the profiles of everybody whose WCA ID begins with 2009ZE
data/persons/find-ze.json           everybody with a name that has a word beginning with "ze"
data/persons/2009ZE.history.json    what the same people did at their competitions, round by round
data/persons/2009ZE.solves.bin      the solves of those rounds, five to a round
data/persons/ids.json               the WCA IDs of everybody, in order
data/<event>/owners.<kind>.json     whose every part of the everyone file is
data/<event>/fast.<kind>.json       the 100,000 fastest results of the event, one by one
```

`meta.json` says which of these files exist, so nothing has to be guessed:

- `topN` is the size of the standard lists and `maxTopN` the longest list the
  data supports (the same number in a build without deeper files).
- For each event, `regions` names the regions that have a standard file, with
  the number of single and average rows in it. `deep` does the same for the
  deeper files, and `everyone` says for `single` and `average` how many
  `people` and `rows` the everyone file has and how many `bytes` it takes.
  An event without deeper files has no `deep`, one without everyone files no
  `everyone`.
- `countries` maps the id of every country that occurs in a ranking or an
  everyone file to its name, the key of its own ranking and the key of its
  continent: that is how a country is matched to the regions it counts for.
  A competition file can name a country that this list does not have, see
  [The competition files](#the-competition-files).
- `competitions`, the last key, is there in a build with competition files:
  their `count`, the number of `entries` on all their sheets, the number of
  `people` in all the files (somebody counts once per competition) and the
  `bytes` the files take together with their list.

A deeper file has exactly the layout of a standard file. The everyone files
and the competition files have layouts of their own.

### The everyone files

An everyone file is a list of numbers about people it does not name. Its
unit is the *segment*: what one person did for one country – the results that
improved the best this person had for that country, oldest first, at most one
per day (the best of that day; like everything else it counts from the last
day of the competition), each one strictly better than the one before. Only
successful results count. Somebody who changed country has one segment per
country, because a national ranking only counts what was done for that
country.

```json
{
  "schema": 2, "event": "333", "kind": "single",
  "countries": ["Germany", "Poland", "USA"],
  "counts": [3, 2, 2],
  "n": [2, 2, 2, 1, 1, 1, 1],
  "d": [14675, 301, 116, 317, 0, 331, 14675, 116, 14675, 0],
  "v": [1300, 305, 1050, 70, 1200, 220, 1000, 990, 1000, 1100],
  "same": [[1, 6]]
}
```

| Key | Meaning |
| --- | --- |
| `countries` | The WCA ids of the countries that have at least one segment, in ascending order (compared character by character). A country that the export's own list of countries lacks is still there, under its id; a build with such a country fails a check, so this only shows in data written with `--allow-mismatch`. |
| `counts` | How many segments each of these countries has. The segments follow each other country by country; within a country they are ordered by the day of their first entry, then by its value, then by the WCA id of the person. |
| `n` | How many entries each segment has (at least one). |
| `d` | The day of every entry, segment after segment, as a difference. The first entry of the first segment of a country is the day itself (days since 1970-01-01). The first entry of any other segment is the number of days since the first entry of the segment before it (0 or more). Every other entry is the number of days since the entry before it (1 or more). |
| `v` | The value of every entry. The first entry of a segment is the result as the WCA stores it (hundredths of a second for most events; smaller is better); every other entry is by how much it improved (1 or more). |
| `same` | Which segments belong to the same person, for everybody who has more than one: their positions, counted from 0 through the whole file, in ascending order. The lists are ordered by their first position; `[]` if there is nobody. |

The example reads: Germany has three segments, Poland two, the USA two. The
first German segment has two entries: day 14675 (2010-03-07) with a 13.00, and
301 days later a result that is 3.05 better, a 9.95. The second one starts 116
days after the first one started, with a 10.50, and gets 0.70 better 317 days
on. The third starts on the same day as the second (0 days later), with a
12.00. Poland starts with a day number again. Segments 1 and 6 – the second
German one and the last American one – are the same person.

On any day a person stands, in a region, with the best entry up to that day
among their segments for the countries of that region. The order of the file
depends on nothing but its content, so the same export always gives the same
file, byte for byte.

### The competition files

`competitions/<id>.json` holds one competition, and the id the WCA gave it is
the name of the file, exactly as it is written: `WC2015.json`. A competition
has a file when it has at least one result row in an event of the site.

```json
{
  "schema": 2, "id": "AlphaOpen2010", "name": "Alpha Open 2010", "city": "Sometown",
  "country": "Poland", "countryName": "Poland", "start": 14674, "end": 14675,
  "countries": ["Germany", "Poland", "USA"],
  "persons": [["2008ALFA01", "Ann Alfa", 1], ["2009BETA01", "Bob Beta", 2], ["2010DELT01", "Dee Delta", 0]],
  "events": [
    {"id": "333", "p": [0, 1, 2], "s": [1300, 1150, 0], "sr": [412, 187, 0],
     "a": [1450, 0, 0], "ar": [380, 0, 0], "f": [2, 3, 1]},
    {"id": "222", "p": [1], "s": [0], "sr": [0], "a": [0], "ar": [0], "f": [1]}
  ]
}
```

| Key | Meaning |
| --- | --- |
| `id`, `name`, `city` | What the export's table of competitions says. |
| `country`, `countryName` | The WCA id of the country the competition took place in, and the name of that country. |
| `start`, `end` | Its first and its last day (days since 1970-01-01). The sheets look back from the day before `start`. |
| `countries` | The WCA ids of the countries that the people of this file represented at this competition, in ascending order (compared character by character). |
| `persons` | Everybody who took part, in ascending order of the WCA ids: the WCA id, the name and the country, as a position in `countries`. |
| `events` | One block per event that was held, in the order in which `meta.json` lists the events: the `id` of the event and six lists that have one number for every person on its sheet. |
| `p` | Who is on the sheet: positions in `persons`, in ascending order. |
| `s`, `sr` | The best single each of them had before the competition, as the WCA stores it (hundredths of a second for most events), and its world rank at that moment. Both are 0 for somebody who had none. |
| `a`, `ar` | The same for the best average. |
| `f` | The place the person finished in at this competition; 0 where the export does not say. |

The example reads: Alpha Open 2010 was held in Poland on 6 and 7 March 2010,
and three people took part. All three are on the sheet of 3x3x3. Ann came
with a best single of 13.00, which was 412th in the world that morning, and a
best average of 14.50, the 380th. Bob had a single of 11.50, the 187th, and
no average yet. Dee had never had a successful result in the event – and won
it, ahead of Ann and Bob. Bob was the only one in 2x2x2, an event he had no
successful result in before.

`competitions/index.json` lists the competitions that have a file, so that the
page can offer and search them without opening any:

```json
{
  "schema": 2,
  "events": ["333", "222", "333bf"],
  "countries": ["Poland", "XE"],
  "countryNames": ["Poland", "Multiple Countries (Europe)"],
  "ids": ["AlphaOpen2010", "BorderCup2010"],
  "names": ["Alpha Open 2010", "Border Cup 2010"],
  "cities": ["Sometown", "Multiple cities"],
  "country": [0, 1],
  "start": [14674, 14702],
  "end": [14675, 14702],
  "ev": [3, 5],
  "people": [3, 12]
}
```

| Key | Meaning |
| --- | --- |
| `events` | The id of every event of the site, in the order of `meta.json`. |
| `countries`, `countryNames` | The WCA ids of the countries that at least one of these competitions took place in, in ascending order, and the name of each. |
| `ids` | The id of every competition. The seven lists that follow have one entry per competition, in the same order. |
| `names`, `cities` | Its name and its city. |
| `country` | Where it took place: a position in `countries`. |
| `start`, `end` | Its first and its last day. |
| `ev` | The events that have a sheet, as one number: the sum of 2^i for every event `events[i]` that was held. In the example 3 = 1 + 2 stands for `333` and `222`, and 5 = 1 + 4 for `333` and `333bf`. |
| `people` | The number of people in the file of the competition. |

The competitions are ordered by their first day, then by their last day,
then by their id (compared character by character).

A few things worth knowing about these files:

- **Countries that `meta.json` does not list.** The WCA has ids for a
  competition that takes place in several countries at once, such as `XE` in
  the example. Nobody represents such a "country", so it is in no ranking and
  not among the `countries` of `meta.json`; that is why the list and every
  competition file bring the name of the country along. The same can happen
  with a country somebody represents: as long as nobody has a successful
  result for it, a competition file is the only place that names it, and
  its id is all there is to show. (The export of December 2026 has no such
  country.)
- **Ids that cannot be file names.** An id is used as the name of a file as
  it is, so one that cannot be a file name on every system gets no file and
  fails the build: an id with anything but the letters A to Z, a to z and
  digits in it, a name that Windows reserves for a device (`CON`, `NUL`,
  `COM1` and so on), the id `index`, and two ids that differ only in upper
  and lower case – neither of those two gets a file. The export of December
  2026 has no such id. With `--allow-mismatch` the data is written without
  these competitions; their results still count for the sheets of the
  competitions after them.
- **The same export always gives the same files**, byte for byte, in whatever
  order its rows come.

`js/core/psych.js` reads both kinds of file the way the page needs them and puts
the sheet of an event together, ordered by single or by average.

### The competitor files

A profile needs somebody's personal bests on any day. `scripts/person_profiles.py`
writes them down person by person: for every event the improvements of the
best single and of the best average, each with the day it counts from, plus
the days of the person's competitions and the countries they represented.
Everybody whose WCA ID begins with the same six characters shares a file
(`data/persons/2009ZE.json`), so a profile is one small download.

A name is looked up in the list of one of its words: `find-ze.json` holds
everybody with a name that has a word beginning with "ze", those with the most
competitions first. Accents do not count, and only the Latin spelling of a
name is searched. A WCA ID that is typed in is looked up in the file of its
first six characters.

The places in the country, the continent and the world are not in these
files: the page works them out from the everyone files, exactly as "Rank a
result" does, which takes one download per event the person has a result in.
"Competitions" counts every competition the person has a result at,
successful or not.

The sum of ranks needs to tell people apart across the events, which the
everyone files alone cannot: they name nobody. So `persons/ids.json` lists
everybody's WCA ID in order, and `<event>/owners.<kind>.json` says for every
part of an everyone file whose it is, as a position in that list. The page
`sor.html` reads these for every event of the chosen day and adds the ranks
up in the browser.

How often somebody was under a barrier cannot be told from personal bests
either. `<event>/fast.<kind>.json` lists the 100,000 fastest results of an
event one by one - for singles every solve, not only the best of a round -
with who set each and when. Its `limit` says how far it reaches: a barrier
beyond it cannot be counted, and the page says so.

The list of somebody's competitions needs every round they ever took part
in: seven million rows of the results table. `scripts/person_history.py`
writes them next to the profiles, one file for the same people
(`data/persons/2009ZE.history.json`), and keeps them small: a person's
rounds are one text of numbers at five bits to a character, so a place or a
result under ten seconds takes two characters and a whole round about nine. A round is its event, its round type, the place, the best single and
the average, plus the record it was where it was one (in
[dual rounds](#dual-rounds) the place of the two together); a competition is its
position in `competitions/index.json`, which is why a build without the
competition files has no such lists. What the numbers stand for - the
events, the round types in the order they are held, the markers of the
records - is in `meta.json` under `history`. Listed are all rounds of every
competition the person has a result at, successful or not. The profile
counts the same competitions. Personal bests are not stored; the page marks
them as it reads a career from its first round on.

The solves of those rounds are in a second file for the same people
(`data/persons/2009ZE.solves.bin`). It has one row per round, in the order
of the round list, with the first five attempts. It is written like the
statistics files. A head-to-head final can have more than five attempts. Its
row is marked, and for one with more than five the file says how many of its
attempts were solved and how many were DNFs. `meta.json` says under
`history.solves` that these files are there.

### The statistics files

The statistics of `stats.html` are worked out in the browser, for whichever
day is chosen, from the results table itself. `scripts/stat_columns.py`
writes that table to `data/stats/` column by column: per event one file with
the competitions, rounds and places of its rows (`333.rounds.bin`), one with
whose row each is, one with the singles, one with the averages and one with
the single attempts; next to them who was at which competition and for which
country (`visits.bin`), the names (`people.bin`), the delegates, the organizers
and where the competitions were. A statistic asks for the parts it reads and
nothing else.
A row has room for five attempts. The head-to-head finals that began in 2026
have more: all of them are counted as solves and DNFs, and the first five
are kept.

Two things keep this small and quick. The rows come in one order everywhere -
by the last day of the competition, then round, then place - so "everything
up to a day" is the beginning of every column, and a statistic for an earlier
day simply stops sooner. And a column is whole numbers that are stored by
their bytes, as differences where that helps, and then compressed: all seven
million rows with their attempts take 74 MB. Of those a statistic reads the
names and who was where (5 MB, the same files for every statistic) and a
megabyte or two per event - about 15 MB for one that goes over all events,
and 12 MB more where it needs every single attempt of 3x3x3. The browser
keeps what it has read. A file is one line of JSON that names its
columns, followed by the columns; `js/core/columns.js` reads it, and
`js/stats/data.js` turns the columns into the view of a day that a statistic
is given.

The export says of a delegate or an organizer the name and nothing else. A
name is linked to a profile where exactly one competitor has it. Organizers
can be organizations: one with the name of a competitor or of a delegate is
a person, and the others are told apart by the words of their names
(`organization()` of `scripts/stat_columns.py`), which is right for most and
not for all. The build log says how many it took for organizations.

### Dual rounds

Since April 2026 the first two rounds of an event can be *dual rounds*
(Regulation 9v of the WCA): nobody is eliminated after the first, and
everybody is ranked once, by the better of their two results. The export does
not say which rounds were held that way, and its places are those of each
round on its own - so a final that is the second of two dual rounds would
hand its medals to the wrong people.

`scripts/dual_rounds.py` therefore recognises them by who took part. The
first two rounds of an event at a competition that began on or after 1 April
2026 are taken as dual rounds when they were held in the same format and
either the second round has more people than could have advanced to it (over
three quarters of the first), or somebody is in it who had no successful
result in the first. Neither can happen in usual rounds. Checked against the
WCA's own data of a sample of 49 competitions, every pair of rounds
recognised this way was a dual one and the places of all 717 people in them
came out as the WCA has them; about one dual pair in fifty goes
unrecognised - one where a quarter of the people stayed away from the second
round by themselves - and keeps the places of the export.

The two rounds are ranked together as the WCA does it: by the average and
then by the best single where the format has an average, else by the best
single, and equal results share a place. Everything that shows a place uses
that ranking:

- the "finished" of a psych sheet is the place of the two rounds together;
- in the rounds of a profile both rounds show that place, and a medal counts
  with the round the better result was achieved in. The build writes this as
  a round type of its own (`history.rounds` of `meta.json` then ends with a
  first round that medals are won in and a final that they are not);
- in the statistics files the row with somebody's better result has the
  place and their other row has none (0), and `roundDual` says which rounds
  are the first and the second of a pair, so that a statistic about finals
  reads the two as one.

## Tests

```
npm test
python tests/test_build.py
python tests/test_psych.py
python scripts/build_data.py --selftest 60 --fixtures .cache/fixtures.json
node tests/check_engine.mjs .cache/fixtures.json data
```

The first three test the building blocks on small hand-made data. The first
is for the browser code: formatting, dates, the ranking engine and the
statistics, what may be typed into the fields, the place of any result, and
the psych sheets (`npm test` runs `node --test` on the `*.test.mjs` files in
`tests/`). The other two are for the build script: the reading
and checking of an export, and in `test_psych.py` everything about the
competition files. They need no download and take a few seconds. (The two
Python files spread their tests over several processes; with `-v` or the
name of a test they are the usual `unittest` command line.)

The last two are the end-to-end check, and they are not small: the build
downloads the export (about 400 MB) if `.cache/` does not hold today's yet
and **rewrites `data/`**. It rebuilds rankings and records for 60 random
days and regions by brute force from the complete export, and
`check_engine.mjs` then checks that the code the browser runs reproduces every
one of them from the data files. The workflow does all of this before each
deployment.

For the longer lists and the everyone files the same build works out more by
brute force: 12 rankings of a larger size (the world's top 1,000 of the
export day always among them), the place of 7 results on each of 30 days and
regions, and the days on which 6 results were beaten in each of 10 regions.
The world, the continents and the countries take turns in all three. The
build compares them with what the deeper files give and with what a reader
written the way the page reads them gets out of the everyone files, and
saves them in the same reference file under `deepRankings`, `places` and
`crossings`.

For the competition files it puts 20 psych sheets together a second time,
straight from the lines of the results table and without anything the files
were made of. The sheets are not picked blindly: the largest ones, the first
competitions there were, competitions of several days, ones that began while
another with the same event was still running, retired events, events
without averages, the newest competitions, sheets of one or two people and
any sheet at all take turns. The build compares them with the text of the
competition files,
makes sure that the list of competitions names exactly the competitions and
events that the results table has rows for, and saves the sheets in the
reference file under `sheets`. `check_engine.mjs` then reads the list and
every competition file the way the page does (`js/core/psych.js`), holds them
against each other, against `meta.json` and against `manifest.json`, and has
to get every reference sheet out of them row by row. For data that was built
with `--no-competitions` it says that it left this part out.

The statistics of `stats.html` have tests of two kinds. `tests/stats.test.mjs`
is for what they stand on (the files, the view of a day, the shared helpers),
and every file of `js/stats/` has a `tests/stats-<name>.test.mjs` that runs
its statistics on a hand-made world of a few competitions
(`tests/stats-fixture.mjs`). On the real data
`node scripts/stat.mjs most-competitions region=US date=2015-06-30` prints
any of them as the page would show it, and `node scripts/stat.mjs --all` runs
them all once.

The competitor files are checked in the same way. The build works out the
profiles of 24 people a second time on three or four days each, and the
rounds of 16 people with their attempts straight from the tables of the
export (`profiles` and `histories` in the reference file). `check_engine.mjs`
reads every file the way the page does, has to get these out of them, and
holds the two kinds of file against each other: for every single competitor
the competitions of their rounds have to be the competitions their profile
counts, day for day. It also holds the solves files against the attempts of
the statistics files, for those 16 people and the 50 who were at the most
competitions.

## Links you can share

The address bar always reflects what is on screen, and **Copy link** pins the
date as well. The rankings (`rankings.html`):

| Parameter | Values | Default |
| --- | --- | --- |
| `event` | a WCA event id: `333`, `222`, `333bf`, `333fm`, `minx`, `sq1`, … | `333` |
| `type` | `single` or `average` | `single` |
| `region` | `world`, a continent (`africa`, `asia`, `europe`, `north-america`, `oceania`, `south-america`) or a two-letter country code such as `PL` | `world` |
| `date` | `YYYY-MM-DD` | the newest date |
| `view` | `ranking`, `records`, `leaders` (days at No. 1), `tenure` (days in the top 100) or `countries` | `ranking` |
| `compare` | `1w`, `1m`, `3m`, `1y`, `5y`, `10y` (top 100 only) | off |
| `sort` | `record`, `name` or `count` (countries only) | `record` |
| `q` | text for the filter box | empty |
| `top` | how many places the lists have: `1` to `1000` | `100` |
| `result` | a result to rank on that day: `7.50`, `1:23.45`, `24` (moves), `12/13 58:21` (Multi-Blind) | none |

Example: `rankings.html?event=333&type=average&region=europe&date=2015-03-14&compare=1y`

A link from the time before the site had a front page, with the same parameters
right behind the address of the site, still opens the same view.

The psych sheets (`psych.html`) have their own:

| Parameter | Values | Default |
| --- | --- | --- |
| `comp` | the id of a competition as the WCA website has it in its addresses: `WC2019` | none: the search |
| `event` | a WCA event id the competition held | 3x3x3 Cube, else its first event |
| `sort` | `single` or `average` | what the WCA ranks the event by |
| `q` | text for the filter box | empty |

Example: `psych.html?comp=WC2019&event=333bf`

And the competitor profiles (`person.html`):

| Parameter | Values | Default |
| --- | --- | --- |
| `id` | a WCA ID: `2009ZEMD01` | none: the search |
| `date` | `YYYY-MM-DD` | the newest date |
| `ranks` | `share`: ranks as shares of everybody ranked | places |

Example: `person.html?id=2009ZEMD01&date=2015-03-14`

The yearly recap (`recap.html`):

| Parameter | Values | Default |
| --- | --- | --- |
| `id` | a WCA ID: `2012PARK03` | none: the search |
| `year` | a year: `2025` | the latest year with a competition |
| `date` | `YYYY-MM-DD`: the year ends on that day | the whole year |
| `ranks` | `share`: ranks as shares of everybody ranked | places |

Example: `recap.html?id=2012PARK03&year=2025`

## What is in this folder

A page `<name>.html` is the frame, and `js/pages/<name>.js` is the script that
fills it (`index.html`, the front page, is filled by `js/pages/front.js`). The
rankings were the first page of the site until it had a front page: an address
of theirs that still names the old place (`/?event=333&date=2015-03-14`) is
sent on to `rankings.html` by `js/ui/moved.js`. The scripts lie in three
folders, and each folder only uses the ones above it in this list:

| Folder | What is in it | Rule |
| --- | --- | --- |
| `js/core/` | The arithmetic and the reading of the data files. | No document, no network: plain functions, so the tests in `tests/` can run them. |
| `js/ui/` | What the pages share on screen: the menu, how a page starts and loads its files, the charts. | Knows the document, but no single page. |
| `js/pages/` | One script per page. | Reads its controls, asks `js/core/` for the answer and writes it into the page. |

| Path | What it is |
| --- | --- |
| `*.html` | The pages. `index.html` the front page · `about.html` about the site · `rankings.html` rankings · `stats.html` all statistics, and any one of them · `psych.html` psych sheets · `person.html` competitors · `recap.html` yearly recap · `versus.html` head-to-head · `whatif.html` your times · `clubs.html` sub-X clubs · `countries.html` country race · `sor.html` sum of ranks · `records.html` oldest records · `evolution.html` record evolution · `today.html` on this day · `map.html` world map. |
| `js/core/engine.js` | Rebuilds a ranking for a date from a data file. |
| `js/core/stats.js` | Record histories, days at No. 1 and in the top 100, countries. |
| `js/core/lookup.js` | Reads an everyone file: the place of any result on any day. |
| `js/core/psych.js`, `js/core/psych-view.js` | Read the competition files (the psych sheet of any event at any competition), and the rules and sentences of the psych sheet page. |
| `js/core/person.js` | Reads the files of the competitor profiles and the lists a name is looked up in. |
| `js/core/history.js` | Reads what somebody did at their competitions round by round, with the solves of every round: their career, its personal bests and podiums. |
| `js/core/rolling.js` | Averages of many consecutive attempts: the line of one person's attempts, its best and latest runs, and the arithmetic the list of `stats.html` shares. |
| `js/core/recap.js` | The arithmetic of the yearly recap and of the profile's tables by event and by year. |
| `js/core/statlib.js` | The arithmetic of the further statistics: head-to-head, clubs, sum of ranks, records, the recap of a competition, best ranks, record evolution. |
| `js/core/columns.js` | Reads a file of columns: those of `data/stats/` and the solves files of `data/persons/`. |
| `js/stats/` | The statistics of `stats.html`. `index.js` lists them, `data.js` is the results table up to a day as a statistic sees it, `lib.js` what statistics share, `run.js` runs one; every other file holds the statistics of one subject, each a small object with a `run` function. `averages.js` and `participation.js` also answer for one person. |
| `js/core/lists.js`, `js/core/input.js`, `js/core/format.js`, `js/core/dates.js`, `js/core/text.js`, `js/core/url.js`, `js/core/axis.js` | Small helpers: the sizes a list can have, what may be typed into a field, how results, dates and numbers are written, the address of the rankings page, the ticks of an axis. |
| `js/ui/menu.js` | The menu: one line, the same on every page. |
| `js/ui/moved.js` | Sends an old address of the rankings on from the front page to `rankings.html`. |
| `scripts/front_index.mjs` | Writes the index of the front page (every tool and every statistic) into `index.html`, and the subjects and the numbers of `about.html`, from `js/stats/index.js`. |
| `js/ui/site.js` | What every page needs: links, the event strip, loading, the theme switch. |
| `js/ui/kit.js` | What the pages of the further statistics share: how a page starts, its cached files, its controls, its address, the field somebody is looked up in, a person's rounds, copying. |
| `js/ui/plot.js`, `js/ui/chart.js` | A small line chart for the further statistics, and the timeline chart of the rankings (which doubles as the date slider). |
| `js/ui/worldmap.js` | The outlines of the countries for the map: made by `scripts/make_map.py` from Natural Earth's 1:110m map (public domain). |
| `js/ui/theme.js` | Light and dark, and the message when the scripts of a page cannot be loaded. |
| `css/styles.css` | The look of everything, and the rankings page. |
| `css/psych.css`, `css/person.css`, `css/stats.css` | What the psych sheets, the profiles and the further statistics add to it (each page loads the ones it needs, in this order). |
| `css/recap.css` | What the yearly recap adds to those: the distances between its sentences and tables. |
| `scripts/build_data.py` | Turns the WCA export into `data/`. |
| `scripts/psych_sheets.py`, `scripts/person_profiles.py`, `scripts/person_history.py` | The parts of it that make the competition files, the files of the competitor profiles and those of everybody's rounds and solves. |
| `scripts/stat_columns.py` | The part of it that writes the results table as columns for `stats.html` (`data/stats/`). |
| `scripts/dual_rounds.py` | The part of it that finds the dual rounds (since April 2026) and ranks the two together. |
| `scripts/stat.mjs` | Runs a statistic of `stats.html` on the command line, from the data on disk. |
| `scripts/new_page.py`, `scripts/templates/` | Start a new page from a template (see below). |
| `scripts/make_map.py` | Makes `js/ui/worldmap.js`. |
| `tests/` | Unit tests (`*.test.mjs` for `js/core/`, `test_*.py` for the build) and the end-to-end check (`check_engine.mjs`). |
| `data/` | Generated, not in the repository: see [The data files](#the-data-files). |
| `.github/workflows/deploy.yml` | Daily rebuild and deployment to GitHub Pages. |
| `CNAME` | The custom domain of the live site (delete it in a copy of your own). |
| `.nojekyll`, `.gitattributes` | Publish the files as they are; keep line endings the same on every computer. |

### Adding a statistic

A statistic that is a list worked out from the results - most are - needs no
page of its own. It is one object in the file of its subject in `js/stats/`:

```js
{
  id: 'most-competitions',                       // stats.html?id=most-competitions
  title: 'Most competitions',
  group: 'Participation',                        // where the catalogue lists it
  about: 'Who has been to the most competitions.',
  needs: ['visits'],                             // the parts of the data it reads
  options: ['region'],                           // what can be chosen besides the day
  columns: [{ key: 'person', label: 'Person', type: 'person' }, { key: 'count', label: 'Competitions', type: 'number' }],
  run(d, o) {                                    // d: the data up to the chosen day, o: the options
    const counts = new Int32Array(d.people);
    for (let i = 0; i < d.visits.rows; i++) counts[d.visits.person[i]]++;
    return topPeople(d, counts, o);
  },
}
```

`js/stats/index.js` says what each field is for, the top of `js/stats/data.js`
what `d` holds, and `js/stats/lib.js` has what statistics do over and over
(lists with shared places, personal bests, ranks, records, finals). The page,
its controls, the address and the catalogue follow from the object. Test it
on a small world (`tests/stats-fixture.mjs`) and try it on the real data with
`node scripts/stat.mjs <id>`. Then run `node scripts/front_index.mjs`, which
writes the new title into the index of the front page (a test fails until it
has been run).

A statistic that needs a page of its own - a chart, a map, a search - is
started from the template:

1. `python scripts/new_page.py streaks "Streaks" "Who improved at the most competitions in a row."`
   writes `streaks.html` and `js/pages/streaks.js`: a small page that works, with
   an event, a kind and a date to choose and a table.
2. Add the line it prints to `PAGES` in `js/stats/index.js` and run
   `node scripts/front_index.mjs`. That lists the page among the tools of the
   front page and of "All statistics". Then give it a row in the guide of
   `about.html` (a test fails until it has one).
3. Replace `run()` in `js/pages/streaks.js` with your own. `js/ui/kit.js` has the
   loaders (`loadRanking`, `loadEveryone`, `loadPerson`, every file is asked
   for once and kept), the controls (`fillSelect`, `regionOptions`,
   `dayField`), the address (`params`, `writeParams`) and `showTable`;
   `js/ui/plot.js` draws a line chart into `<div id="chart">`.
4. Put the arithmetic into `js/core/statlib.js` as plain functions and test
   them in `tests/statlib.test.mjs`.
5. If the statistic needs data the files do not have yet, add it to the build
   (`scripts/build_data.py`; `scripts/person_profiles.py` shows how a part of
   its own is hooked in) and to `tests/check_engine.mjs`.

The pages load nothing from other sites except the event icons
([cubing/icons](https://github.com/cubing/icons), from cdn.cubing.net). They
are decorative and fetched after the page is on screen; without them the
event buttons simply show their names. A Content-Security-Policy in every
page allows exactly that, and one thing more: the live site is served
through Cloudflare, which adds the script of its Web Analytics to every page
on the way to the visitor (it counts visits without cookies; nothing in this
repository names it). The policy lets that script load
(static.cloudflareinsights.com) and report (cloudflareinsights.com), as
[Cloudflare's documentation](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/content-security-policies/)
asks. A copy of the site that is not served through Cloudflare loads nothing
from there, and the two addresses can be taken out of the policy of the pages
and of `scripts/templates/page.html`.

There is no licence file: if you publish the code and want others to be
allowed to reuse it, add a `LICENSE` of your choice.

## Data source

This information is based on competition results owned and maintained by the
World Cube Association, published at <https://worldcubeassociation.org/results>
as of the export date shown at the bottom of the site.

Cubing Time Machine is an unofficial fan project. It is not affiliated with or
endorsed by the World Cube Association.
