# Portfolio maintenance guide

## 1. How it works

Edit [portfolio.config.json](portfolio.config.json) for portfolio content. Put media and code samples in [assets/](assets/).
Run [scripts/build-data.mjs](scripts/build-data.mjs) from the repository root.
The intro reads the wall files. The editor under `site/` reads the generated JSON.
Visitors do not need Node, GitHub CLI or a GitHub login.

| File | Written by | Used for |
|---|---|---|
| `portfolio.config.json` | You | Text, projects, stack lists and fetch settings |
| `assets/` | You | Project shots and code samples, logos, portrait, fonts and CV |
| `site/content.json` | Offline or online build | Project pages, work, achievements, bio and links |
| `site/stack.json` | Offline build | Stack lists and reusable icons |
| `github-snapshot.json` | Online build | Public repo count, contribution total and daily calendar |
| `site/commits.json` | Online build with `commits` | Recent commits on the stack page |
| `wall.json`, `wall.txt` | Online build with `wall` | Intro code and its plain-text fallback |

## 2. Everyday workflow

1. Edit the config. Save any new assets at the paths you used.
2. Run `node scripts/build-data.mjs`.
3. Reload the page you changed. If you still see old JSON, hard-refresh with **Ctrl+F5**.

## 3. Add or edit content

### Achievement → whoami.md

1. Add an object to `achievements` or edit an existing one. Keep entries in display order.
2. Build and check the output of `cat achievements.md` on whoami.

```json
{ "date": "2025", "title": "Hackathon Finalist", "description": "Fourth place at Hermes Hackathon." }
```

### Work experience → work.md

Add an object to `work` in display order. Use `when` for the date range, `url` for the organisation link and `icon` for the local image. The icon is optional. Entries with `kind: "talk"` are not shown here.

```json
{
  "when": "09/2026 – 11/2026", "title": "Practice Program",
  "org": "Cloudflight", "where": "Cluj-Napoca", "url": "https://www.cloudflight.io/en/",
  "desc": "Worked on a Java backend and an Angular frontend.",
  "icon": "assets/icons/cloudflight.svg"
}
```

1. Get the logo as a square PNG. Crop to the emblem with a small, even margin.
2. Convert it to ASCII at [ConvertICO](https://convertico.com/image-to-ascii/) and download the result **as an image**.
3. Remove the background with [PhotoRoom](https://www.photoroom.com/tools/background-remover).
4. Convert the PNG to SVG with [CloudConvert](https://cloudconvert.com/png-to-svg) or another converter that gives a clean result.
5. Save it as `assets/icons/<name>.svg` and set `icon` to that path.
6. Build and check the timeline. Match the other icons’ apparent size and ASCII style.

### Language, framework, tool or concept → stack.md

1. Edit `stack.languages`, `stack.frameworks` or `stack.tools`. Use a name string or a named icon object. Use plain strings for `stack.concepts`; concepts display as text. Optional AI tools go in `stack.ai`; the site's own tools go in top-level `siteStack` with `name` and `via`.
2. For a brand, search [Simple Icons](https://simpleicons.org/). Copy the slug and the SVG path’s **d value** into `icon.path`, not a filename or the whole SVG. Example array entry:

```json
{ "name": "Angular", "icon": { "slug": "angular", "path": "M16.712 17.711H7.288l-1.204 2.916L12 24l5.916-3.373-1.204-2.916ZM14.692 0l7.832 16.855.814-12.856L14.692 0ZM9.308 0 .662 3.999l.814 12.856L9.308 0Zm-.405 13.93h6.198L12 6.396 8.903 13.93Z" } }
```

3. For an outline symbol, use [Lucide](https://lucide.dev/icons/) with path data and `"outline": true`. For a square viewBox other than 24×24, set `box` to its size.
4. Build offline. An explicit icon wins. Otherwise the build looks up the exact name in the previous generated languages, frameworks, tools and site lists. No match means a first-letter box. A project can list a name without adding it to the global stack page.

### Project → sidebar and project page

1. Add an object to `projects`. This example uses existing local assets; edit the existing Chess Game entry rather than adding its name twice.

```json
{
  "name": "Chess Game", "desc": "A chess game with a graphical board.",
  "long": "Supports legal move validation and check detection.",
  "githubRepo": "paulfulop05/Chess-Game", "stack": ["C#", ".NET"], "url": null,
  "path": "featured", "shots": ["assets/shots/chess/chess.png", "assets/shots/chess/chess.gif"],
  "code": [{ "file": "assets/code_blocks/chess-game.txt", "path": "src/Pieces/Pawn.cs", "lang": "csharp", "firstLine": 1 }]
}
```

2. Give it a unique `name` (used for the hash and sidebar filename) and a short `desc`. `long` defaults to `desc`. `githubRepo` is one `OWNER/REPO`; `url` is the optional live link. Project `links` accepts objects with `label` and `url` but only adds Markdown to generated lines, not extra clickable project rows. `tag` is not used.
3. Set the containing folder with `path`: `featured` by default, `more`, or a nested path such as `featured/momentifly/services`. Use separate named entries with the same path for frontend and backend repos. Legacy `more: true` still works when `path` is absent.
4. Put images or animated GIFs in `assets/shots/<project>/`. List their repository-relative paths in `shots`, in viewer order. This config produces image slides, not video slides. Use `stack` for the project's technology grid; icon lookup is by exact name.
5. Put public source text in `assets/code_blocks/<name>.txt` and add a `code` entry (see §5). Build, open the sidebar folder, and check the description, links, media and code.

### Other edits

1. **Whoami:** edit `about.bio` and `about.extra`. Edit top-level `links` for the headers and whoami link list, e.g. `{ "label": "Email", "url": "mailto:me@example.com" }`.
2. **CV:** replace `assets/cv.pdf`, or change `cv.file` to another local PDF. Example: `{ "file": "assets/cv.pdf", "title": "Curriculum Vitae" }`.
3. **Identity:** edit `identity.name`, `domain`, `tagline`, `barTitle` or `terminalUser` for display text. `github` is the owner login; `storagePrefix` names the saved worm setting. Build after config edits.

## 4. Build and refresh GitHub data

**Offline:** `node scripts/build-data.mjs` reads the config, local code samples, previous stack icons and existing identity files. It writes `site/content.json`, `site/stack.json` and syncs identity in `index.html`, `site/index.html`, `favicon.svg`, `glimpse.js`, `site/terminal.js` and `site/editor.js`. No network or `gh` calls.

**Online:** `--fetch-github` still builds content and syncs identity, but does **not** rebuild the stack. It checks GitHub CLI authentication before fetching:

- **Snapshot:** count the owner's public non-fork repos. Fetch this UTC year's contribution total and daily counts/levels through today.
- **Intro wall:** fetch the configured public files from their default branches (§5).
- **Commits:** one search of up to 50 results per configured author, newest author date first. Keep public repos, omit excluded repos and titles starting with “merge ” or “merging ” (case-insensitive). Keep up to `commits.count` per account (default 8), with only the first message line, up to 72 characters. Commits appear **before** the stack calendar.

Edit `commits.accounts` using `login` and `label`. Empty logins and placeholders containing `<` are skipped. In `commits.excludeRepos`, use exact names: `"sample-api"` excludes that name across owners; `"my-org/sample-api"` targets one repo. A failed search can reuse cached entries only from repos still verifiably public and not excluded.

Install GitHub CLI, then:
```sh
gh auth login
gh auth status
node scripts/build-data.mjs --fetch-github --dry-run
node scripts/build-data.mjs --fetch-github
git diff
```

The online dry-run fetches but writes nothing. It reports old/new repo and contribution totals, changed days, wall line counts and commit counts with up to three subjects per account. `--dry-run` alone stays offline. Outputs are staged until fetches and fallbacks finish; a fatal fetch error stops the write phase.

**Windows:** If a new terminal finds `gh` but VS Code does not, fully exit VS Code and reopen it. Reloading the project can keep the old PATH.

## 5. Change a code wall

- **Intro** ([glimpse.js](glimpse.js)): add a top-level `wall` array, e.g. `[{ "repo": "paulfulop05/psh", "path": "main.c", "lang": "c", "lines": 80 }]`. Run the online fetch. It reads the first `lines` lines (default 80; `lang` defaults to `text`). A failed file read can reuse the matching cached entry **only after** public visibility is confirmed. Private or unverifiable repos are skipped. Omit the key to leave both wall files alone; an empty array clears the wall entries. The intro uses the text fallback when the JSON has no files.
- **Project:** edit the local `code[].file` and rebuild offline. `path` is the displayed filename (default: basename of `file`); `lang` defaults from its extension, otherwise `text`; `firstLine` defaults to 1. Missing or empty files are skipped with a warning. Over 300 lines warns but does **not** truncate.

## 6. Read the PF graph

On whoami, [blueprint.js](site/blueprint.js) grows a tree toward points arranged in the PF shape. Each contribution supplies one target point. The year label comes from the snapshot's start date. **Dates do not position the branches**: the stack calendar uses the daily data; the PF graph uses the total.

| Numeric twin | Meaning in the drawing |
|---|---|
| members | Visible segments, not counting the root |
| tips | Ends with no children |
| junctions | Points with more than one child |
| length | Sum of segment lengths at the drawing scale, in mm |
| grown | Elapsed growth time in seconds |
| reached | Targets reached out of the contribution total |

Move the pointer up or down to move the A–A line. Its chart shows the ridge profile at that height and counts the segments it cuts. Refresh the GitHub snapshot and reload to use a new total.

## 7. Check a change

- [ ] The offline build finishes. Review the diff.
- [ ] Reload each changed page. Check its content, links and browser console.
- [ ] Check a narrow viewport (e.g. 390px). Open the sidebar drawer.
- [ ] If JavaScript changed, check its syntax. From the repo root in PowerShell:

```powershell
git ls-files '*.js' '*.mjs' | ForEach-Object { node --check $_ }
```

## 8. Common problems

| Symptom | Likely cause → fix |
|---|---|
| Media 404 | Wrong path or case → match the filename under `assets/shots/` and rebuild. |
| Icon missing | Different spelling or a filename in `icon.path` → match the name or paste SVG path data and rebuild offline. |
| Project in wrong folder | Missing or misplaced `path` → set it on the project, not its code sample. |
| Old content | Stale generated JSON or browser cache → rebuild in the right mode and hard-refresh. |
| `gh` not found | CLI missing from the process PATH → install it or reopen VS Code. |
| No commits | No qualifying results, excluded repos, skipped login or missing cache → check account settings and preview an online fetch. |

## 9. Rules

- Edit the config and source assets, not generated files.
- Never add private code to either wall.
- Preview online updates with `--dry-run` first.
- Check `git diff` before publishing.
