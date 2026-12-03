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

The `more: true` flag puts a project under the More branch. Keep repository names stable because navigation and generated IDs use them.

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

Run the offline build. It regenerates `site/stack.json` and keeps icons from the previous generated file for unchanged names. No repository language statistics, favorite counts, byte totals, or per-repository GitHub language requests are used.

## Code wall

The optional `wall` array belongs in `portfolio.config.json`:

```json
"wall": [
  { "repo": "paulfulop05/psh", "path": "main.c", "lang": "c", "lines": 80 }
]
```

Online builds fetch each configured file from the repository default branch, normalize BOM/line endings/tabs/trailing whitespace, and keep the requested number of lines. The published URL points to the branch and path. Private repositories are skipped. A failed file keeps its previous `wall.json` entry when one exists. If `wall` is absent, `wall.json` and `wall.txt` are not touched.

## Updating from GitHub

Install and authenticate GitHub CLI once:

```text
gh auth login
gh auth status
```

Then preview the online update:

```text
node scripts/build-data.mjs --fetch-github --dry-run
```

The preview fetches the public, non-fork repository count, this year's contribution calendar, and configured wall files. It writes nothing and reports repository count old → new, contribution total old → new, changed days, and each wall file's line count.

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

Replace the student placeholder with the actual GitHub login when ready; entries whose login contains `<` are skipped. The fetch makes one GitHub commit-search request per configured, non-placeholder account, keeps only explicitly public repositories, removes excluded repositories and merge commits, and stores the first line of each message (up to 72 characters) in `site/commits.json`. A failed account request keeps that account's previous cached entries. `--dry-run` prints each account's result count and up to its first three messages without writing files. Offline builds do not read or write `site/commits.json`.

The stack page loads this file only after its contribution calendar finishes. For each account with commits, the terminal shows the `git log --oneline` command, account label, and linked commit rows. Missing or empty commit data produces no commit section. Rows link the short SHA to GitHub and show date, message, and repository; narrow screens hide the repository column.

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
