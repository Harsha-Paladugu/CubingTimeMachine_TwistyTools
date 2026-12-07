# Cubing Time Machine

The top 100 of every WCA speedcubing event – single and average – as it stood
on **any day in history**, for the **world**, every **continent** and every
**country**, with record histories and a few more statistics.

Pick an event, a region and a date, and the page rebuilds the ranking of that
day in your browser. It is a plain static site (HTML, CSS, JavaScript and JSON
files, no build step), so it can be hosted anywhere, including GitHub Pages.

**Live site:** <https://harsha-paladugu.github.io/CubingTimeMachine_TwistyTools/>

## What you can do with it

- Choose any of the 17 current WCA events or the 4 retired ones (Feet, Magic,
  Master Magic, old-style Multi-Blind), **single** or **average**.
- Choose the **world**, one of the 6 **continents** or one of 167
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

A few minutes later the site is live at
`https://<your-user-name>.github.io/<repository-name>/`.

The workflow (`.github/workflows/deploy.yml`) downloads the newest WCA export,
rebuilds the data, checks it and publishes the site. It runs on every push,
once a day, and whenever you press **Run workflow**.

Good to know:

- The `data/` folder is **not** stored in the repository (it is listed in
  `.gitignore`): it is about 2,600 files that change every day, and the
  workflow generates them afresh for each deployment. You only need a copy of
  your own to run the site on your computer (see below).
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
  60 days. It tells you by e-mail; one click on the Actions tab re-enables it.
- To refresh less often, change the `cron` line in the workflow file.

### Without the automation

If you would rather publish a fixed snapshot and update it by hand:

1. Remove the line `data/` from `.gitignore` and delete
   `.github/workflows/deploy.yml`.
2. Commit and push everything, including `data/` (about 90 MB).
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

Opening `index.html` with a double-click does **not** work: browsers do not
let a page that was opened straight from disk load its scripts and data. The
page says so itself when that happens.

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
of it and rewrites `data/`. It takes about two minutes. `data/` and `.cache/`
are managed by the script: use folders that are reserved for it.

| Option | Meaning |
| --- | --- |
| `--zip FILE` | Use an export you already downloaded (the **TSV** zip from <https://www.worldcubeassociation.org/export/results>). |
| `--top N` | Build top-N rankings instead of top 100. The site adapts by itself. |
| `--regions all\|continents\|world` | Which rankings to build: world, continents and countries (default), without the countries, or the world only. |
| `--selftest N` | Also compare N random event / region / date combinations with a slow brute-force calculation. |
| `--seed NUMBER` | Which random combinations `--selftest` picks. By default the seed is today's date, so a daily build tests other days every time; it is printed, so a failure can be repeated. |
| `--fixtures FILE` | Save the reference rankings of `--selftest` for `tests/check_engine.mjs`. |
| `--previous-meta FILE` | The `meta.json` of the previous build, to notice a build that lost results (default: the one already in the output folder). |
| `--allow-shrink` | Write the data even if it is over 10 % smaller than the previous build. |
| `--skip-verify` | Do not compare the outcome with the WCA's own ranking tables. |
| `--allow-mismatch` | Write the data even though a check failed (the script still reports failure). |
| `--out DIR`, `--cache DIR` | Where to write the data / keep downloads. |

Every run compares its final rankings – world, continental and national – with
the WCA's own ranking tables from the same export and writes nothing if they
differ.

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
result that ever set or equalled a national record (`records.json`). In total
that is about 2,600 files and 90 MB, but a visitor only downloads what the
list on screen needs: one or two files of at most 150 KB each once compressed,
usually far less.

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

## Tests

```
node --test tests/unit.test.mjs
python tests/test_build.py
python scripts/build_data.py --selftest 60 --fixtures .cache/fixtures.json
node tests/check_engine.mjs .cache/fixtures.json data
```

The first two test the building blocks on small hand-made data: formatting,
dates, the ranking engine and the statistics in the browser code, and the
reading and checking of an export in the build script. They need no download.

The last two are the end-to-end check, and they are not small: the build
downloads the export (about 400 MB) if `.cache/` does not hold today's yet
and **rewrites `data/`**. It rebuilds rankings and records for 60 random
days and regions by brute force from the complete export, and
`check_engine.mjs` then checks that the code the browser runs reproduces every
one of them from the data files. The workflow does all of this before each
deployment.

## Links you can share

The address bar always reflects what is on screen, and **Copy link** pins the
date as well:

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

Example: `?event=333&type=average&region=europe&date=2015-03-14&compare=1y`

## What is in this folder

| Path | What it is |
| --- | --- |
| `index.html`, `css/`, `js/` | The site. No build step, no dependencies. |
| `js/engine.js` | Rebuilds a ranking for a date from a data file. |
| `js/stats.js` | Record histories, days at No. 1 and in the top 100, countries. |
| `js/chart.js` | The timeline chart, which doubles as the date slider. |
| `js/app.js` | The page itself: controls, views, loading. |
| `data/` | Generated: one JSON file per event and region, plus `meta.json`. |
| `scripts/build_data.py` | Turns the WCA export into `data/`. |
| `tests/` | Unit tests and the end-to-end check. |
| `.github/workflows/deploy.yml` | Daily rebuild and deployment to GitHub Pages. |
| `.nojekyll` | Tells GitHub Pages to publish the files as they are. |
| `.gitattributes` | Keeps line endings the same on every computer. |

The page loads nothing from other sites except the event icons
([cubing/icons](https://github.com/cubing/icons), from cdn.cubing.net). They
are decorative and fetched after the page is on screen; without them the
event buttons simply show their names. A Content-Security-Policy in
`index.html` allows exactly that and nothing else.

There is no licence file: if you publish the code and want others to be
allowed to reuse it, add a `LICENSE` of your choice.

## Data source

This information is based on competition results owned and maintained by the
World Cube Association, published at <https://worldcubeassociation.org/results>
as of the export date shown at the bottom of the site.

Cubing Time Machine is an unofficial fan project. It is not affiliated with or
endorsed by the World Cube Association.
