# Portfolio maintenance guide

This project is a static portfolio with a small editor-style application in `site/`. The source of truth is `portfolio.config.json`; generated JSON and HTML are written by `scripts/build-data.mjs`.

## Project map

- `portfolio.config.json` — identity, links, biography, projects, stack, work history, achievements, CV, and optional GitHub code-wall entries.
- `scripts/build-data.mjs` — validates configuration, generates project/content data, syncs identity text, optionally fetches GitHub data, and preserves configured code-wall entries.
- `github-snapshot.json` — generated GitHub repository count and contribution calendar consumed by the about page and PF graph.
- `site/commits.json` — generated public recent commits, loaded lazily at the end of the stack page's contribution calendar.
- `site/content.json` — generated portfolio content consumed by the editor UI.
- `site/stack.json` — generated from `portfolio.config.json`; language, framework, tool, concept, and site lists are hardcoded configuration data. Existing icons are preserved when an item keeps the same name.
- `wall.json` and `wall.txt` — generated code-wall data. These are untouched by offline builds unless a future build explicitly implements a local wall update.
- `site/editor.js` — page/navigation composition and editor commands.
- `site/blueprint.js` — contribution-tree canvas. It keeps growth, replay, rewind, reduced-motion, pointer section-line interaction, title block, and visibility pausing.
- `glimpse.js` — animated code-wall renderer.

## Adding a project

1. Create the repository and make sure its intended public visibility is correct.
2. Add one object to `projects` in `portfolio.config.json`. At minimum provide `name`, `desc`, `githubRepo` when applicable, and `stack`.
3. Add a `code` entry only when the displayed source is already present in this repository. The local `file` is read during every build; `path` is the path shown in the wall, and `lang` controls syntax coloring.
4. Put screenshots/GIFs under `assets/shots/...` and list their paths in `shots`.
5. Add a public link in `url` or additional `links` if the project has one.
6. Run `node scripts/build-data.mjs`. The project appears in `site/content.json`, and the editor shows it on the next page load.

### Grouping related repositories in the sidebar

Set a project's top-level `path` to its containing folder relative to `projects/`: `"featured"` (default), `"more"`, or a nested path such as `"featured/Momentifly/services"`. This is separate from the filename in a project's `code` entry.

For a frontend and backend, create two entries with distinct names and their respective `githubRepo` values. Give both the same `"path": "featured/Momentifly"` and run `node scripts/build-data.mjs`. Reload and expand the shared folder. Each slash adds a level; no directories on disk are needed. Moving a project by changing only its path preserves its hash link. Legacy `more: true` still maps to `more` when no path is specified.

Each project's `stack` array is shown beside the `stack` label as a compact icon-and-name grid. It fills down each column before starting another; on small screens it switches to at most two columns. An empty or missing `stack` array omits the row.

## Updating the stack

Edit `portfolio.config.json` directly:

```json
"stack": {
  "languages": ["C", "C++", "Python"],
  "frameworks": ["React", "Next.js"],
  "tools": ["Git", "PostgreSQL"],
  "concepts": ["Algorithms", "REST API"]
}
```

Use objects when adding an icon:

```json
{ "name": "Python", "icon": "assets/icons/python.svg" }
```

### Adding or changing a stack item

1. Edit the appropriate list in `portfolio.config.json`: `languages`, `frameworks`, `tools`, or `concepts`.
2. For a new name, start with a string, for example `"Docker"`. Use the exact same spelling and capitalization wherever that item is referenced.
3. If an icon is available, set the item to an object with its name and icon data:

   ```json
   { "name": "Docker", "icon": { "slug": "docker", "path": "..." } }
   ```

   The stack UI renders this path as a monochrome icon using the current theme. Simple Icons is the main source for brand marks: search [simpleicons.org](https://simpleicons.org/), open the icon, and use its slug and SVG path. If a brand is missing there, a monochrome Devicon path is another option; C# currently uses Devicon's `csharp-plain` path. Set `box` to the icon's source viewBox size when it is not 24 (C# uses 128). The path data is stored locally in the config; the page does not download icons at runtime. For a general-purpose symbol rather than a brand logo, another SVG source such as Lucide can be used; its outline icons need the `"outline": true` flag so they render as strokes.
4. If there is no suitable icon, leave the item as a string. The UI displays a small box with the item's first letter instead.
5. Run the offline build. It regenerates `site/stack.json`; reload the portfolio and open `stack.md` to check the result.

The build also preserves icons from the previous `site/stack.json` for names that remain unchanged. That is why `Qt`, `React`, and `React Native` can still have icons even though their entries in `portfolio.config.json` are plain strings: their icon objects were already in the generated stack file and are copied forward by exact name. If you rename an item, its previous icon will not be matched automatically; add the icon explicitly under the new name before rebuilding. No repository language statistics, favorite counts, byte totals, or per-repository GitHub language requests are used.

## Code wall

The optional `wall` array belongs in `portfolio.config.json`:

```json
"wall": [
  { "repo": "paulfulop05/psh", "path": "main.c", "lang": "c", "lines": 80 }
]
```

Online builds fetch each configured file from the repository default branch, normalize BOM/line endings/tabs/trailing whitespace, and keep the requested number of lines. The published URL points to the branch and path. Private repositories are skipped. A failed file fetch can keep its cached entry only after the repository is confirmed public. If visibility cannot be checked, it is skipped. If `wall` is absent, `wall.json` and `wall.txt` are not touched.

## Updating from GitHub

Online updates require GitHub CLI (`gh`) installed and authenticated as the portfolio owner. Install it for your operating system from [cli.github.com](https://cli.github.com/), then sign in and verify the account:

```text
gh auth login
gh auth status
```

On Windows, VS Code and its agent processes inherit `PATH` when VS Code starts. If you install `gh` or add it to `PATH` while VS Code is already open, reloading the project or window may not refresh the agent's environment. Fully quit all VS Code windows and start VS Code again. The standard installer location is `C:\Program Files\GitHub CLI`; that directory must be in the `PATH` inherited by VS Code. If a normal terminal recognizes `gh` but the portfolio build does not, compare the terminal and VS Code environments or launch VS Code from a newly opened terminal after updating `PATH`.

If the executable is installed but not found by name, the full path can distinguish a `PATH` problem from an authentication problem:

```powershell
& 'C:\Program Files\GitHub CLI\gh.exe' auth status
```

An invalid or expired token is separate from `gh` not being found. Re-authenticate only if `gh auth status` reports an invalid token:

```text
gh auth login
```

Then preview the online update:

```text
node scripts/build-data.mjs --fetch-github --dry-run
```

The preview fetches the public, non-fork repository count, this year's contribution calendar, and configured wall files. It writes nothing and reports repository count old → new, contribution total old → new, changed days, and each wall file's line count.

The preview also reports the commit count for each configured account and up to its first three messages.

Recent commit summaries are configured separately in `portfolio.config.json`:

```json
"commits": {
  "count": 8,
  "accounts": [
    { "login": "paulfulop05", "label": "main" },
    { "login": "<STUDENT-LOGIN>", "label": "student" }
  ],
  "excludeRepos": []
}
```

Set `count` to the maximum number of commits to show per account (default: 8). Put one GitHub login and display label in `accounts` for each person. A login containing `<` is treated as an unfilled placeholder and skipped; the current student account in this repository is `PaulFulop`. The fetch makes exactly one commit-search API request per non-placeholder account, asking for up to 50 search results and then filtering them before taking the first `count`.

Repositories are filtered in two stages:

- Private repositories are excluded automatically. Only search results with `repository.private === false` are retained; you do not need to list private repositories in `excludeRepos`.
- `excludeRepos` is a manually maintained denylist for public repositories that should not appear. You can hardcode either the repository name or its full `OWNER/REPOSITORY` name. For example:

```json
"excludeRepos": [
  "Momentifly-backend",
  "INTEGRA-Momentifly/Momentifly-frontend"
]
```

Use the repository's exact casing. Exclusions apply across all configured accounts. After the private/exclusion filters, merge titles beginning with “merge” or “merging” (case-insensitive) are removed. Each saved item contains a seven-character SHA, date, first message line (trimmed to 72 characters), repository name, and GitHub commit URL. A failed account request warns and rechecks cached repositories; only entries still verifiably public and not excluded are retained; a successful request replaces that account's list. The online build stages all outputs and writes only after the fetch work completes. Offline builds do not read or write `site/commits.json`.

The stack page loads this file just before its final contribution-calendar command. For each account with commits, the terminal shows `git log --oneline -n <count> --author=<login>`, the account label, and linked commit rows. Missing or empty commit data produces no commit section. Rows link the short SHA to GitHub and show date, message, and repository; narrow screens hide the repository column. The repository includes a `site/commits.json` cache so the offline stack page has no missing-file request before the first online fetch.

When the preview is correct, run:

```text
node scripts/build-data.mjs --fetch-github
```

Authentication is checked before any write. Fetching completes before staged files are committed to disk, so a failed fetch cannot leave a partial online update. The snapshot shape is intentionally limited to account/profile/repositoryCount/contributions/fetchedAt.

## The PF graph and numeric twin

The about page's PF graph is rendered by `site/blueprint.js` from the contribution total and daily calendar in `github-snapshot.json`. It is a visual contribution tree, not a calendar timeline: a fixed root starts near the lower graph area, then contribution points grow into branching ridge lines. The root therefore does not need to sit at the first calendar date; its position is the origin of the drawing.

The graph header shows the owner and `scale 1:1`. The dimension line reports the rendered width in millimetres. Section A–A is a small cross-section view of the current drawing, while the numeric twin reports members, tips, junctions, rendered length in millimetres, elapsed growth time, and reached contribution points out of the total point count.

The cycle is grow → hold → rewind → replay. Reduced-motion users receive a completed static drawing. The canvas requests animation only while growth or the section pointer line is moving, and its intersection observer pauses it when the graph is offscreen. The graph updates after `github-snapshot.json` is regenerated and the editor page is reloaded.

## Offline builds and generated changes

```text
node scripts/build-data.mjs
```

Offline mode makes no `gh` calls. It syncs local configuration into generated content, stack data, HTML identity text, and terminal text. It does not replace GitHub snapshot data, contribution data, or the code wall. Inspect changes in:

- `site/content.json` for projects and portfolio text;
- `site/stack.json` for stack lists and preserved icons;
- `index.html`, `site/index.html`, `favicon.svg`, `glimpse.js`, and `site/terminal.js` for identity text;
- `github-snapshot.json` after an online fetch;
- `site/commits.json` after an online fetch with a `commits` config;
- `wall.json` and `wall.txt` after an online fetch with a `wall` config.

## Testing checklist

Run syntax and data checks:

```text
node --check scripts/build-data.mjs
node --check site/blueprint.js
node --check site/editor.js
node --check site/watch.js
node --check site/worm.js
node --check glimpse.js
node scripts/build-data.mjs
```

For GitHub changes, also run the dry-run command before the real fetch. Serve the repository with any static HTTP server, open `index.html`, then open `site/index.html`. The browser console should be empty; the PF graph should grow/replay, pause offscreen, and switch to its static reduced-motion behavior. The narrow layout uses the same editor page with the sidebar drawer and responsive canvas sizing.

## Safe maintenance rules

- Keep `portfolio.config.json` as the editable source; do not hand-edit generated files unless repairing a cached fallback.
- Do not add private repositories to the wall.
- Keep project code blocks local and small; the build warns when a block exceeds 300 lines.
- Use `--dry-run` before every online fetch when reviewing changes matters.
- If a generated file changes unexpectedly, inspect the config and run `git diff` before publishing.
