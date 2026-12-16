"""Start a new statistic: its page and its script, from the templates in scripts/templates.

    python scripts/new_page.py streaks "Streaks" "Who improved at the most competitions in a row."

writes streaks.html and js/pages/streaks.js (a small working page: replace its run() with your own) and
says which line lists it among the tools of the front page and the catalogue. Nothing that exists is overwritten.
"""
from __future__ import annotations

import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main(argv: list) -> int:
    if len(argv) != 3 or not re.fullmatch(r"[a-z][a-z0-9-]*", argv[0]):
        print(__doc__)
        return 2
    name, heading, tagline = argv
    targets = {"page.html": os.path.join(ROOT, f"{name}.html"), "page.js": os.path.join(ROOT, "js", "pages", f"{name}.js")}
    for path in targets.values():
        if os.path.exists(path):
            print(f"{path} exists already: nothing was written.")
            return 1
    escaped = tagline.replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")
    for template, path in targets.items():
        with open(os.path.join(ROOT, "scripts", "templates", template), encoding="utf-8") as handle:
            text = handle.read()
        text = text.replace("{{name}}", name).replace("{{heading}}", heading).replace("{{title}}", heading.lower()).replace("{{tagline}}", escaped)
        with open(path, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
        print(f"wrote {os.path.relpath(path, ROOT)}")
    about = tagline.replace("\\", "\\\\").replace("'", "\\'")
    print(f"\nNow add this line to PAGES in js/stats/index.js (with the subject it belongs to as its group, if it has one):\n"
          f"  {{ page: '{name}.html', title: '{heading}', about: '{about}' }},\n"
          "and run: node scripts/front_index.mjs")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
