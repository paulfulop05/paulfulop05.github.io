// Bakes static JSON and syncs identity across the portfolio from portfolio.config.json.
// Usage:
//   node scripts/build-data.mjs                 # offline mode: applies portfolio.config.json using sample/existing GitHub stats
//   node scripts/build-data.mjs --fetch-github  # online mode: also fetches GitHub stats, calendar, code wall & recent commits via `gh` CLI
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, "portfolio.config.json"), "utf8"));
const FETCH_GH = process.argv.includes("--fetch-github");
const DRY_RUN = process.argv.includes("--dry-run");

const ID = CONFIG.identity;
if (!ID?.name || !ID.domain || typeof ID.tagline !== "string" || typeof CONFIG.about?.bio !== "string") {
  throw new Error("Missing required portfolio identity or about.bio");
}
const OWNER = ID.github;
const now = new Date();
const iso = now.toISOString();
const YEAR = now.getUTCFullYear();
const TODAY = iso.slice(0, 10);

const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const readJson = (file) => JSON.parse(read(file));
const pendingWrites = new Map();
const checkGhAuth = () => {
  try {
    execFileSync("gh", ["auth", "status"], { encoding: "utf8", stdio: "pipe" });
  } catch {
    throw new Error("GitHub fetch requires the GitHub CLI (`gh`) to be installed and authenticated. Install it, run `gh auth login`, then try again.");
  }
};
const write = (file, value) => {
  const output = typeof value === "string" ? value : JSON.stringify(value, null, 1);
  pendingWrites.set(file, output);
};
const slug = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9.]+/g, "-").replace(/^-|-$/g, "");
const CODE_LANG = {
  py: "python",
  js: "js",
  mjs: "js",
  jsx: "js",
  ts: "typescript",
  tsx: "typescript",
  java: "java",
  cs: "csharp",
  c: "c",
  h: "c",
  cpp: "cpp",
  hpp: "cpp",
  sh: "shell",
  rb: "ruby",
  lua: "lua",
};
function assetPath(input, field) {
  if (typeof input !== "string" || !input || /[:%?#\x00-\x1f]/.test(input) ||
      path.win32.isAbsolute(input) || input.split(/[\\/]/).includes("..")) {
    throw new Error(field + ": expected a repository-relative file path");
  }
  const file = path.resolve(ROOT, input);
  let ancestor = file;
  while (!fs.existsSync(ancestor) && ancestor !== ROOT) ancestor = path.dirname(ancestor);
  const relative = path.relative(fs.realpathSync(ROOT), fs.realpathSync(ancestor));
  if (relative.split(path.sep)[0] === ".." || path.isAbsolute(relative)) throw new Error(field + ": outside repository");
  return file;
}

function checkLink(value, field) {
  if (value == null) return;
  if (typeof value !== "string" || !URL.canParse(value) || !["http:", "https:", "mailto:"].includes(new URL(value).protocol)) {
    throw new Error(field + ": expected an HTTP(S) or mailto URL");
  }
}

function projectCode(project) {
  const repo = project.githubRepo?.split("/").filter(Boolean).at(-1) || project.name;
  const files = [];
  for (const entry of project.code || []) {
    if (!entry.file) throw new Error(`${project.name}: code entry is missing its file`);
    const file = assetPath(entry.file, "code.file");
    let source;
    try {
      source = fs.readFileSync(file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      console.warn(`Warning: ${project.name}: code file not found: ${entry.file}`);
      continue;
    }
    const lines = source
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\t/g, "  ")
      .split("\n")
      .map((line) => line.replace(/\s+$/, ""));
    while (lines.at(-1) === "") lines.pop();
    if (!lines.length) {
      console.warn(`Warning: ${project.name}: code file is empty: ${entry.file}`);
      continue;
    }
    if (lines.length > 300) console.warn(`Warning: ${project.name}: code file has ${lines.length} lines (over 300): ${entry.file}`);
    const filePath = entry.path || path.basename(entry.file);
    const extension = path.extname(filePath).slice(1).toLowerCase();
    files.push({
      repo,
      path: filePath,
      lang: entry.lang || CODE_LANG[extension] || "text",
      firstLine: entry.firstLine ?? 1,
      lines,
    });
  }
  return files;
}
const wrap = (text, width = 76) => {
  const out = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if ((line + " " + word).trim().length > width) {
      out.push(line);
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
  }
  if (line) out.push(line);
  return out;
};

// ---------- 1. Sync HTML / JS / SVG identity ----------
function syncIdentity() {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const domain = esc(ID.domain);
  const tagline = esc(ID.tagline);
  const barTitle = esc(ID.barTitle || ID.name.toUpperCase());
  const linkNav = () => {
    const links = CONFIG.links || [];
    if (!Array.isArray(links)) throw new Error("portfolio.config.json links must be an array");
    const items = links.map((link) => {
      if (!link?.label || !link?.url) throw new Error("Each configured link must have a label and URL");
      checkLink(link.url, "links.url");
      const label = String(link.label);
      const icon = link.icon?.path
        ? `<svg${link.icon.slug === "mail" ? ' class="icon-mail"' : ""} viewBox="${esc(link.icon.viewBox || "0 0 24 24")}" aria-hidden="true" focusable="false"><path d="${esc(link.icon.path)}"/></svg>`
        : `<span class="switch-label">${esc(label)}</span>`;
      const className = link.icon?.path ? "" : ' class="has-label"';
      const rel = /^https?:\/\//i.test(link.url) ? ' rel="me"' : "";
      return `<a${className} href="${esc(link.url)}"${rel} aria-label="${esc(label)}" data-tip="${esc(label)}">${icon}</a>`;
    });
    return `<nav class="switch is-solo" aria-label="Elsewhere">${items.map((item) => `\n      ${item}`).join("")}\n    </nav>`;
  };
  const renderLinks = (html) => {
    const nav = /<nav class="switch is-solo" aria-label="Elsewhere">[\s\S]*?<\/nav>/;
    if (!nav.test(html)) throw new Error("Could not find the social-link navigation in page HTML");
    return html.replace(nav, () => linkNav());
  };

  // favicon.svg
  let fav = read("favicon.svg");
  fav = fav.replace(/<title>[^<]*<\/title>/, () => `<title>${domain}</title>`);
  write("favicon.svg", fav);

  // index.html
  let idx = read("index.html");
  idx = idx
    .replace(/<title>[^<]*<\/title>/, () => `<title>${domain}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${domain} — a quiet wall of code. ${tagline}">`)
    .replace(/(<a class="brand"[^>]*>.*?<span>)[^<]*(<\/span><\/a>)/s, (_, before, after) => before + domain + after)
    .replace(/<h1 class="sr-only">[^<]*<\/h1>/, () => `<h1 class="sr-only">${domain} — ${tagline}</h1>`)
    .replace(/<p class="note" aria-hidden="true">\/\/ [^<]*<\/p>/, () => `<p class="note" aria-hidden="true">// ${tagline}</p>`);
  idx = renderLinks(idx);
  write("index.html", idx);

  // site/index.html
  let sIdx = read("site/index.html");
  sIdx = sIdx
    .replace(/<title>[^<]*<\/title>/, () => `<title>${domain}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${domain} — work and projects, opened in an editor.">`)
    .replace(/(<a class="brand"[^>]*>.*?<span>)[^<]*(<\/span><\/a>)/s, (_, before, after) => before + domain + after)
    .replace(/<h1 class="sr-only">[^<]*<\/h1>/, () => `<h1 class="sr-only">${domain} — work and projects.</h1>`)
    .replace(/<span class="bar-title">[^<]*<\/span>/, () => `<span class="bar-title">${barTitle}</span>`);
  sIdx = renderLinks(sIdx);
  write("site/index.html", sIdx);

  // glimpse.js
  let glimpse = read("glimpse.js");
  glimpse = glimpse.replace(/^const NOTE_TEXT = .*;$/m, () => `const NOTE_TEXT = ${JSON.stringify("// " + ID.tagline)};`);
  write("glimpse.js", glimpse);

  // site/terminal.js
  let term = read("site/terminal.js");
  term = term.replace(/return \[\["(?:\\.|[^"\\])*", "t-user"\], \["@dev", "t-host"\]/, () =>
    `return [[${JSON.stringify(ID.terminalUser || "dev")}, "t-user"], ["@dev", "t-host"]`);
  write("site/terminal.js", term);

  // site/editor.js
  const prefix = ID.storagePrefix || "portfolio";
  let ed = read("site/editor.js");
  ed = ed
    .replace(/^const WORM_KEY = .*;$/m, () => `const WORM_KEY = ${JSON.stringify(prefix + ".worm")};`);
  write("site/editor.js", ed);
}

if (typeof OWNER !== "string" || !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(OWNER)) throw new Error("identity.github: invalid GitHub login");
if (!Array.isArray(CONFIG.projects)) throw new Error("projects: expected an array");
if (CONFIG.cv) {
  assetPath(CONFIG.cv.file, "cv.file");
  if (!/\.pdf$/i.test(CONFIG.cv.file)) throw new Error("cv.file: expected a PDF");
}
for (const item of CONFIG.work || []) {
  if (item.icon) assetPath(item.icon, "work.icon");
  checkLink(item.url, "work.url");
}
if (FETCH_GH) checkGhAuth();
syncIdentity();

// ---------- 2. GitHub helpers (only used with --fetch-github) ----------
const gh = (...args) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", maxBuffer: 1 << 28 }));
const ghTry = (...args) => { try { return gh(...args); } catch { return null; } };
const ghRaw = (url) => execFileSync("gh", ["api", url, "-H", "Accept: application/vnd.github.raw"], { encoding: "utf8", maxBuffer: 1 << 26 });
const gql = (query) => gh("graphql", "-f", `query=${query}`).data;

// ---------- 4. Projects ----------
const projectIds = new Set(["about", "projects", "featured", "more", "work", "stack", "cv", "help"]);
const projects = CONFIG.projects.map((p) => {
  if (!p?.name?.trim()) throw new Error("projects: missing project name");
  checkLink(p.url, p.name + ".url");
  for (const link of p.links || []) checkLink(link.url, p.name + ".links");
  const id = slug(p.name);
  if (!id || projectIds.has(id)) throw new Error("Duplicate, empty or reserved project id: " + id);
  projectIds.add(id);
  for (const shot of p.shots || []) assetPath(shot, p.name + ".shots");
  const folder = p.path ?? (p.more ? "more" : "featured");
  const parts = typeof folder === "string" ? folder.split("/") : [];
  if (!["featured", "more"].includes(parts[0]) ||
      parts.some(part => !part.trim() || part !== part.trim() || [".", ".."].includes(part) || part.includes("\\"))) {
    throw new Error(`${p.name}: invalid project path "${folder}"; use featured or more followed by /folder segments.`);
  }
  const code = projectCode(p);
  const full = p.githubRepo || null;
  const mediaUrl = (s) =>
    "/" + s.replace(/\\/g, "/").replace(/^(\.{1,2}\/)+/, "").replace(/^\/+/, "");

  const images = (p.shots || []).map((s, i) => ({
    file: mediaUrl(s),
    source: s,
    alt: `${p.name} ${/\.gif$/i.test(s) ? "preview" : "screenshot"} ${i + 1}`,
    xray: false,
  }));
  const lines = [
    `# ${p.name}`,
    "",
    ...images.slice(0, 1).map((_, i) => `\u0001IMG${i}\u0001`),
    "",
    `### ${p.desc}`,
    "",
    ...wrap(p.long || p.desc),
    "",
    ...(p.stack?.length ? ["Built with " + p.stack.join(" · "), ""] : []),
    ...images.slice(1).flatMap((_, i) => [`\u0001IMG${i + 1}\u0001`, ""]),
    ...(p.url ? [`[Visit](${p.url})`] : []),
    ...(p.links || []).map((l) => `[${l.label}](${l.url})`),
  ];
  return {
    repo: id,
    path: folder,
    url: p.url || null,
    description: p.desc,
    language: p.stack?.[0] ?? null,
    branch: "main",
    github: full ? `https://github.com/${full}` : null,
    stack: p.stack || [],
    ...(code.length ? { code } : {}),
    images,
    lines,
  };
});

// ---------- 5. GitHub Stats, Wall, and Recent Commits ----------
if (FETCH_GH) {
  const owned = gh("--paginate", "--slurp", `users/${OWNER}/repos?per_page=100&type=owner`).flat().filter((r) => r.private === false && !r.fork);
  const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  const cal = gql(`{user(login:"${OWNER}"){contributionsCollection(from:"${YEAR}-01-01T00:00:00Z",to:"${iso}"){contributionCalendar{totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}}}}`).user;
  const days = cal.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays).filter((d) => d.date <= TODAY).map((d) => ({ date: d.date, count: d.contributionCount, level: LEVEL[d.contributionLevel] ?? 0 }));
  const previousSnapshot = readJson("github-snapshot.json");
  const snapshot = {
    account: OWNER,
    profile: `https://github.com/${OWNER}`,
    repositoryCount: owned.length,
    contributions: { from: `${YEAR}-01-01`, to: TODAY, year: YEAR, total: cal.contributionsCollection.contributionCalendar.totalContributions, source: "GitHub GraphQL contributionCalendar", days },
    fetchedAt: iso,
  };
  write("github-snapshot.json", snapshot);
  const configuredWall = CONFIG.wall;
  if (configuredWall !== undefined) {
    const previousWall = readJson("wall.json");
    const files = [];
    for (const entry of configuredWall) {
      if (!/^[a-z0-9][a-z0-9-]*\/[\w.-]+$/i.test(entry.repo) || [".", ".."].includes(entry.repo.split("/")[1])) {
        throw new Error("wall.repo: expected OWNER/REPOSITORY");
      }
      const segments = typeof entry.path === "string" ? entry.path.split("/") : [];
      if (!segments.length || segments.some(part => !part || part === "." || part === ".." || /[\\\x00-\x1f]/.test(part))) {
        throw new Error("wall.path: expected a relative repository file path");
      }
      const encodedPath = segments.map(encodeURIComponent).join("/");
      const repoInfo = ghTry(`repos/${entry.repo}`);
      if (!repoInfo) {
        console.warn(`Warning: skipping ${entry.repo}; public visibility could not be verified.`);
        continue;
      }
      if (repoInfo.private !== false) {
        console.warn(`Warning: skipping private wall repository ${entry.repo}.`);
        continue;
      }
      try {
        const branch = repoInfo.default_branch;
        const source = ghRaw(`repos/${entry.repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`);
        const lines = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\t/g, "  ").split("\n").slice(0, entry.lines ?? 80).map((line) => line.replace(/\s+$/, ""));
        files.push({ repo: entry.repo, path: entry.path, lang: entry.lang || "text", firstLine: 1, url: `https://github.com/${entry.repo}/blob/${branch}/${entry.path}`, lines });
      } catch {
        console.warn(`Warning: could not fetch wall file ${entry.repo}:${entry.path}; keeping its previous entry.`);
        const old = previousWall.files?.find(file => file.path === entry.path &&
          (file.repo === entry.repo || file.url?.startsWith(`https://github.com/${entry.repo}/blob/`)));
        if (old) files.push(old);
      }
    }
    write("wall.json", { files });
    write("wall.txt", files.flatMap((f) => f.lines).filter(Boolean).join("\n"));
    pendingWrites.set("__wallSummary", files.map((file) => `${file.repo}:${file.path} (${file.lines.length} lines)`));
  }
  if (CONFIG.commits) {
    let previousCommits = { accounts: [] };
    try {
      previousCommits = readJson("site/commits.json");
    } catch {
      // Start without cached commits when the generated file does not exist yet.
    }
    const count = Math.max(0, Math.floor(CONFIG.commits.count ?? 8));
    const excludeRepos = new Set((CONFIG.commits.excludeRepos || []).map(String));
    const accounts = [];
    for (const account of CONFIG.commits.accounts || []) {
      const login = String(account.login || "").trim();
      if (!login || login.includes("<")) continue;
      const label = String(account.label || login);
      const previous = previousCommits?.accounts?.find((item) => item.login === login);
      let commits;
      try {
        const result = gh(
          "-X", "GET", "search/commits",
          "-f", `q=author:${login}`,
          "-f", "sort=author-date",
          "-f", "order=desc",
          "-f", "per_page=50",
        );
        commits = (result.items || [])
          .filter((item) => {
            const repository = item.repository;
            const message = String(item.commit?.message || "");
            return repository?.private === false
              && !excludeRepos.has(repository.name)
              && !excludeRepos.has(repository.full_name)
              && !/^merg(?:e|ing)\s/i.test(message.trimStart());
          })
          .slice(0, count)
          .map((item) => {
            const firstLine = String(item.commit?.message || "").split(/\r?\n/, 1)[0].trim();
            return {
              sha7: String(item.sha || "").slice(0, 7),
              date: String(item.commit?.author?.date || item.commit?.committer?.date || "").slice(0, 10),
              message: firstLine.slice(0, 72).trimEnd(),
              repo: item.repository.name,
              url: item.html_url,
            };
          });
      } catch {
        console.warn(`Warning: could not fetch recent commits for ${login}; keeping its previous entries.`);
        const visibility = new Map();
        commits = (previous?.commits || []).filter(commit => {
          if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/commit\/[a-f0-9]+$/i.test(commit.url)) return false;
          const repo = new URL(commit.url).pathname.split("/").slice(1, 3).join("/");
          if (excludeRepos.has(commit.repo) || excludeRepos.has(repo)) return false;
          if (!visibility.has(repo)) visibility.set(repo, ghTry("repos/" + repo)?.private === false);
          return visibility.get(repo);
        }).slice(0, count);
      }
      accounts.push({ login, label, commits });
    }
    write("site/commits.json", { fetchedAt: iso, accounts });
    pendingWrites.set("__commitsSummary", accounts.map((account) => ({
      login: account.login,
      label: account.label,
      count: account.commits.length,
      messages: account.commits.slice(0, 3).map((commit) => commit.message),
    })));
  }
  const previousDays = new Map((previousSnapshot.contributions?.days || []).map(day => [day.date, day]));
  pendingWrites.set("__fetchSummary", {
    oldRepos: previousSnapshot.repositoryCount,
    newRepos: snapshot.repositoryCount,
    oldTotal: previousSnapshot.contributions?.total ?? 0,
    newTotal: snapshot.contributions.total,
    daysChanged: snapshot.contributions.days.reduce((count, day) => {
      const old = previousDays.get(day.date);
      return count + (day.count !== old?.count || day.level !== old?.level ? 1 : 0);
    }, 0),
  });
} else {
  // Offline mode only syncs local stack data. A missing wall config leaves wall files untouched.
  if (!DRY_RUN) {
    const previousStack = readJson("site/stack.json");
    const previousIcons = new Map(
      [...(previousStack.languages || []), ...(previousStack.frameworks || []), ...(previousStack.libraries || []), ...(previousStack.tools || []), ...(previousStack.site || [])]
        .filter((item) => item.icon)
        .map((item) => [item.name, item.icon])
    );
    const stackItems = (items = []) => items.map((item) => {
      const value = typeof item === "string" ? { name: item } : { ...item };
      if (!value.icon && previousIcons.has(value.name)) value.icon = previousIcons.get(value.name);
      return value;
    });
    const stackConfig = CONFIG.stack || {};
    write("site/stack.json", {
      fetchedAt: iso,
      owner: OWNER,
      languages: stackItems(stackConfig.languages),
      frameworks: stackItems(stackConfig.frameworks),
      libraries: (stackConfig.libraries || []).map(item => ({ name: typeof item === "string" ? item : item.name })),
      tools: stackItems(stackConfig.tools),
      ai: stackItems(stackConfig.ai),
      concepts: stackConfig.concepts || [],
      site: stackItems(CONFIG.siteStack),
      source: "portfolio.config.json",
    });
  }
}

// ---------- 5. content.json ----------
const aboutLines = [
  `# ${ID.name}`,
  "",
  CONFIG.about.bio,
  ...(CONFIG.about.extra ? ["", CONFIG.about.extra] : []),
  "",
  ...CONFIG.links.map((l) => `[${l.label}](${l.url})`),
];
const about = { repo: OWNER, lines: aboutLines };
write("site/content.json", {
  owner: OWNER,
  fetchedAt: iso,
  about,
  projects,
  work: (CONFIG.work || []).map((item) => ({ ...item, icon: item.icon || null })),
  achievements: CONFIG.achievements || [],
  cv: CONFIG.cv || null,
  links: CONFIG.links || [],
});
if (FETCH_GH && DRY_RUN) {
  const summary = pendingWrites.get("__fetchSummary");
  console.log(`repo count: ${summary.oldRepos} -> ${summary.newRepos}`);
  console.log(`contributions total: ${summary.oldTotal} -> ${summary.newTotal}`);
  console.log(`days changed: ${summary.daysChanged}`);
  for (const line of pendingWrites.get("__wallSummary") || []) console.log(line);
  for (const account of pendingWrites.get("__commitsSummary") || []) {
    console.log(`commits ${account.login} (${account.label}): ${account.count}`);
    for (const message of account.messages) console.log(`  ${message}`);
  }
} else if (!DRY_RUN) {
  for (const [file, output] of pendingWrites) {
    if (file.startsWith("__")) continue;
    fs.mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, file), output);
    console.log("wrote", file);
  }
}
console.log(`done (${FETCH_GH ? "online" : "offline"}): ${projects.length} projects`);
