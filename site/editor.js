import { createWatch } from "./watch.js";
import { createBar } from "./bar.js";
import { createTree } from "./tree.js";
import { createTerminal, glyph } from "./terminal.js";
import { createBlueprint } from "./blueprint.js";
import { createTips } from "./tip.js";
import { createLightbox } from "./lightbox.js";
import { attachProfileHover } from "./profile-hover.js";
import { createCodeWall } from "../glimpse.js";

const $ = (selector) => document.querySelector(selector);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const key = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
const fmt = (value) => Math.round(value).toLocaleString("en-US").replace(/,/g, "'");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 700px)");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const editor = $(".editor");
const treeHost = $(".tree");
const pane = $(".pane");
const buffer = $(".buffer");
const winbar = $(".winbar");
const tabline = $(".tabline");
const breadcrumbPath = $(".breadcrumb-path");
const tabToggle = $(".tab-toggle");
const barHost = $(".bar");
const cmdNode = $(".bar .cmd");

const load = (url) =>
  fetch(url).then((response) => {
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.json();
  });
let commitsPromise;
const loadCommits = () => {
  if (!commitsPromise) {
    commitsPromise = fetch("commits.json", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .catch(() => null);
  }
  return commitsPromise;
};
const [content, snapshot, stack, wallData] = await Promise.all([
  load("content.json"),
  load("/github-snapshot.json"),
  load("stack.json").catch(() => null),
  load("../wall.json"),
]);
await document.fonts.load('10px "Plex Mono"');
const days = snapshot.contributions.days;
const stackIcons = new Map();
for (const item of [...(stack?.languages || []), ...(stack?.frameworks || []), ...(stack?.tools || []), ...(stack?.ai || []), ...(stack?.site || [])]) {
  if (item.icon) stackIcons.set(item.name, item.icon);
}
const stackGrid = (names = []) => {
  if (!names.length) return null;
  const rows = names.length <= 6 ? Math.min(names.length, 2) : 3;
  return {
    node() {
      const grid = make("span", "t-stack-grid");
      grid.style.setProperty("--stack-rows", String(rows));
      for (const name of names) {
        const item = make("span", "t-stack-item");
        item.append(glyph(stackIcons.get(name), name), make("span", "t-stack-name", name));
        grid.append(item);
      }
      return grid;
    },
  };
};

const fileLabel = (image, index) => {
  const base = image.source.split("/").pop().split("?")[0];
  if (!/^[0-9a-f-]{24,}(\.[a-z]+)?$/i.test(base)) return base;
  return image.alt && image.alt.length <= 40 ? image.alt : `image ${index + 1}`;
};
const WORM_KEY = "paulfulop.worm";
let openEntry = null;
let booted = false;
let cleanup = null;
let typingToken = 0;
let clearTimer = 0;
let command = null;
let watch = null;
let tree = null;
let hero = null;
let typingBar = false;
let typingTerm = false;

const about = (() => {
  const lines = content.about.lines;
  const links = lines.map((line) => line.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)).filter(Boolean).map((m) => ({ name: m[1].toLowerCase(), url: m[2] }));
  const text = lines.filter((line) => line.trim() && !/^#|^\[/.test(line));
  return { name: content.about.repo, bio: text, links };
})();

const MORE = new Set(content.more || []);
const OMARCHY = new Set();
function stackGroups() {
  return { languages: stack.languages || [], frameworks: stack.frameworks || [], tools: stack.tools || [], concepts: stack.concepts || [] };
}
const projectEntries = content.projects.map((project) => ({ id: project.repo, label: project.repo, kind: "project", data: project, parent: MORE.has(project.repo) ? "more" : OMARCHY.has(project.repo) ? "omarchy" : null }));
const children = projectEntries.filter((entry) => entry.parent);
const childrenOf = (id) => children.filter((entry) => entry.parent === id);
const entries = [
  { id: "about", label: "whoami", kind: "about", tile: "about" },
  { id: "projects", label: "projects", kind: "projects" },
  { id: "featured", label: "featured", kind: "featured" },
  { id: "help", label: "help", kind: "help" },
  ...projectEntries.filter((entry) => !entry.parent),
  { id: "work", label: "work/", kind: "work", tile: "work" },
  { id: "cv", label: "cv.pdf", kind: "cv" },
  ...(childrenOf("more").length ? [{ id: "more", label: "more/", kind: "more" }] : []),
  ...(stack ? [{ id: "stack", label: "stack/", kind: "stack", tile: "stack" }] : []),
  ...children,
];
const entryOf = (kind) => entries.find((entry) => entry.kind === kind);
const treeNodes = [
  { label: "whoami.md", entry: entryOf("about") },
  {
    label: "projects",
    expanded: true,
    children: [
      { label: "featured", expanded: true, children: projectEntries.filter((entry) => !entry.parent).map((entry) => ({ label: `${entry.label}.md`, entry })) },
      ...(childrenOf("more").length
        ? [{ label: "more", children: childrenOf("more").map((entry) => ({ label: `${entry.label}.md`, entry })) }]
        : []),
    ],
  },
  { label: "work.md", entry: entryOf("work") },
  { label: "cv.pdf", entry: entryOf("cv") },
  ...(stack ? [{ label: "stack.md", entry: entryOf("stack") }] : []),
];

const bar = createBar(barHost);
let seenAt = 0;
function loadSeen() {
  if (document.hidden || Date.now() - seenAt < 600e3) return;
  seenAt = Date.now();
  load("/api/seen")
    .then((data) => bar.setSeen(data))
    .catch(() => {});
}
function markSeen() {
  let timer = 0;
  const arm = () => {
    clearTimeout(timer);
    if (document.hidden) return;
    timer = setTimeout(() => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", arm);
      navigator.sendBeacon?.("/api/seen");
    }, 1000);
  };
  document.addEventListener("visibilitychange", arm);
  arm();
}
document.addEventListener("visibilitychange", loadSeen);
loadSeen();
markSeen();
const KEYS = { wide: "j/k files · ↵ open · :help", touch: "tap a file · :help", closed: "tap ~/site ↓ · :help" };
const paintKeys = () => bar.setKeys(narrow.matches ? (editor.classList.contains("is-tree-open") ? KEYS.touch : KEYS.closed) : KEYS.wide);
paintKeys();

function paintTyping() {
  bar.setTyping(typingBar || typingTerm);
}

const lightbox = createLightbox({ onOpen: () => tips.hide() });
const terminal = createTerminal(buffer, {
  lightbox,
  get watch() {
    return watch;
  },
  onTyping(on) {
    typingTerm = on;
    paintTyping();
  },
});

function clearSoon(ms = 2400) {
  clearTimeout(clearTimer);
  clearTimer = setTimeout(() => {
    if (command === null && !typingBar) cmdNode.textContent = "";
  }, ms);
}

async function typeCmd(text, pace = 11) {
  const token = ++typingToken;
  clearTimeout(clearTimer);
  typingBar = true;
  barHost.classList.add("is-typing");
  paintTyping();
  try {
    if (reduced.matches) cmdNode.textContent = text;
    else {
      cmdNode.textContent = "";
      for (let n = 1; n <= text.length; n++) {
        if (token !== typingToken) return;
        cmdNode.textContent = text.slice(0, n);
        watch?.pressChar(text[n - 1]);
        const rect = cmdNode.getBoundingClientRect();
        if (rect.width) watch?.focus(rect.right + 4, rect.top + rect.height / 2);
        await sleep(pace);
      }
    }
    await sleep(160);
    if (token !== typingToken) return;
    watch?.pressKey("Enter");
  } finally {
    if (token === typingToken) {
      typingBar = false;
      barHost.classList.remove("is-typing");
      paintTyping();
      clearSoon();
    }
  }
}

function say(text) {
  typingToken++;
  typingBar = false;
  barHost.classList.remove("is-typing");
  paintTyping();
  cmdNode.textContent = text;
  clearSoon(text ? 3200 : 0);
}

const pad = (label) => label.padEnd(9);
const num = (value) => fmt(value ?? 0).padStart(6);
const fact = (label, value, extra = []) => ({ segments: [[pad(label), "t-key"], [num(value), "md-num"], ...extra] });
const month = (iso) => iso.slice(0, 7);

function paragraphs(text) {
  return String(text || "")
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function bodyParagraphs(project) {
  const chunks = [];
  let buf = [];
  const flush = () => {
    if (buf.length) chunks.push(buf.join(" "));
    buf = [];
  };
  for (const line of project.lines || []) {
    if (!line.trim() || line.startsWith("#") || line.includes("\u0001") || line.startsWith("Built with ") || /^\[/.test(line)) {
      flush();
      continue;
    }
    buf.push(line.trim());
  }
  flush();
  const lead = (project.description || "").trim();
  return chunks.filter((part) => part !== lead);
}

function linkLine(label, href) {
  if (!href) return null;
  return { className: "project-link-row", segments: [[pad(label), "t-key"], [href.replace(/^https:\/\//, ""), "", href]] };
}

function projectSpec(project, parent) {
  const known = (value) => value !== null && value !== undefined;
  const wallFiles = project.code || [];
  const hasWall = wallFiles.length > 0;
  const hasShots = Boolean(project.images?.length);
  const mountWall = hasWall
    ? () => {
        if (narrow.matches) return () => {};
        const wallHost = make("div", "project-code-wall");
        wallHost.tabIndex = 0;
        wallHost.setAttribute("aria-label", `${project.repo} source code viewer`);
        buffer.classList.add("has-project-wall");
        const accessible = make("pre", "sr-only project-wall-accessible");
        accessible.textContent = wallFiles.map((file) => `// -- ${file.path} --\n${file.lines.join("\n")}`).join("\n\n");
        wallHost.append(accessible);
        const placeWall = () => {
          const target = narrow.matches ? buffer : pane;
          if (wallHost.parentElement !== target) target.append(wallHost);
        };
        placeWall();
        narrow.addEventListener("change", placeWall);
        const files = wallFiles.map((file) => ({ ...file, url: "" }));
        const codeWall = createCodeWall(wallHost, {
          compact: true,
          edgeToEdge: true,
          loop: false,
          fontPx: 12,
          cellW: 7.2,
          cellH: 13,
          path: files[0].path,
          bootCommand: `nvim ${files[0].path}`,
          wallData: { files },
          features: { scroll: true, ...(reduced.matches ? { boot: false, ghostRewrite: false } : {}) },
        });
        const observer = new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) codeWall.resume();
          else codeWall.pause();
        });
        codeWall.pause();
        observer.observe(wallHost);
        return () => {
          observer.disconnect();
          narrow.removeEventListener("change", placeWall);
          codeWall.destroy();
          wallHost.remove();
          buffer.classList.remove("has-project-wall");
        };
      }
    : undefined;
  const prose = paragraphs(project.description).map((part, index) => ({ segments: [part], className: index ? "t-prose" : "t-prose t-lead" }));
  const more = bodyParagraphs(project).map((part) => ({ segments: [part], className: "t-prose" }));
  const out = [
    { segments: [[project.repo, "md-h md-h1"]] },
    ...prose,
    ...more,
    { segments: [" "] },
    ...(project.stack?.length ? [{ className: "t-stack-row", segments: [[pad("stack"), "t-key t-stack-label"], stackGrid(project.stack)] }] : []),
    linkLine("github", project.github),
    ...(project.url ? [linkLine("url", project.url)] : []),
  ].filter(Boolean);
  return {
    cwd: `~/site/projects/${parent === "more" ? "more" : "featured"}/${project.repo}`,
    branch: project.branch || "main",
    shots: project.images || [],
    blocks: [
      {
        cmd: `fetch ${project.repo}`,
        out,
        ...(mountWall ? { mountPane: mountWall } : {}),
        viewer: hasShots,
        viewerInCopy: true,
      },
    ],
  };
}

const commitCells = (commit) => ({
  node() {
    const cells = make("span", "commit-cells");
    const sha = make("a", "md-link commit-sha", commit.sha7);
    sha.href = commit.url;
    sha.target = "_blank";
    sha.rel = "noopener";
    sha.setAttribute("aria-label", `Commit ${commit.sha7} in ${commit.repo}`);
    cells.append(
      sha,
      make("span", "commit-date", commit.date),
      make("span", "commit-message", commit.message),
      make("span", "commit-repo", commit.repo),
    );
    return cells;
  },
});

function recentCommitBlocks(data) {
  return (data?.accounts || [])
    .filter((account) => account.commits?.length)
    .map((account) => ({
      cmd: `git log --oneline -n ${account.commits.length} --author=${account.login}`,
      rowsTag: "section",
      rowsClass: "commit-list",
      rowsLabel: `Recent commits: ${account.label}`,
      rows: [
        { out: [{ segments: [[`(${account.label})`, "commit-account-label"]] }] },
        ...account.commits.map((commit) => ({
          rowTag: "div",
          layoutClass: "commit-row",
          copyClass: "commit-copy",
          out: [{ segments: [commitCells(commit)], className: "commit-details" }],
        })),
      ],
    }));
}

function calendarBlock() {
  return { cmd: `node calendar.mjs ${snapshot.contributions.from.slice(0, 4)}`, calendar: { days, months: [], done: `// done · ${new Set(days.map((day) => day.date.slice(0, 7))).size} months · ${fmt(snapshot.contributions.total)} contributions` } };
}

function aboutSpec() {
  return {
    cwd: "~/site",
    branch: null,
    pageClass: "about-page",
    heroLayoutClass: "about-top",
    heroSideClass: "about-profile",
    heroSide(host) {
      const image = make("img", "t-ascii-art");
      image.src = "../assets/profile.png";
      image.alt = "ASCII-style portrait";
      image.loading = "lazy";
      image.decoding = "async";
      host.append(image);
      return attachProfileHover(host);
    },
    hero: (host) =>
      createBlueprint(host, {
        points: snapshot.contributions.total,
        from: snapshot.contributions.from,
        owner: about.name,
      }),
    blocks: [
      {
        cmd: "whoami",
        group: "about-lower",
        groupClass: "about-lower",
        paneKey: "bio",
        paneClass: "about-bio-pane",
        out: about.bio.flatMap((line) => paragraphs(line).map((part) => ({ segments: [part], className: "t-prose" }))),
      },
      {
        cmd: "cat achievements.md",
        group: "about-lower",
        groupClass: "about-lower",
        paneKey: "achievements",
        paneClass: "about-achievements-pane",
        rowsTag: "ol",
        rowsClass: "achievements-list",
        rowsLabel: "Achievements",
        rows: (content.achievements || []).map((item) => ({
          gutter: item.date || "",
          rowTag: "li",
          layoutClass: "achievement-row",
          copyClass: "achievement-content",
          out: [
            { segments: [[item.title || "", "achievement-title"]] },
            { segments: [item.description || ""], className: "achievement-description" },
          ],
        })),
      },
      {
        cmd: `fetch ${about.name}`,
        group: "about-lower",
        paneKey: "bio",
        paneClass: "about-bio-pane",
        out: [
          fact("repos", snapshot.repositoryCount),
          fact("contribs", snapshot.contributions.total, [[`  ${snapshot.contributions.from} → ${snapshot.contributions.to}`, "t-dim"]]),
        ],
      },
      { cmd: "ls links/", group: "about-lower", paneKey: "achievements", paneClass: "about-achievements-pane", out: [{ segments: about.links.flatMap((link, k) => [...(k ? ["   "] : []), [link.name, "", link.url]]) }] },
      ...(stack ? [] : [calendarBlock()]),
    ],
  };
}

function stackSpec() {
  const cols = narrow.matches ? 2 : 3;
  const groups = stackGroups();
  const grid = (list, width) => {
    const rows = [];
    for (let k = 0; k < list.length; k += cols) {
      rows.push({
        segments: list.slice(k, k + cols).flatMap((tool, j) => [...(j ? ["  "] : []), { icon: tool.icon, letter: tool.name }, " ", [tool.name.padEnd(width)]]),
      });
    }
    return rows;
  };
  return {
    cwd: "~/site/stack",
    branch: null,
    blocks: [
      { cmd: "stack --description", out: [{ segments: ["languages, frameworks, tools, and core concepts I’ve used along the way"], className: "t-prose" }] },
      { cmd: "stack --languages", out: grid(groups.languages, 12) },
      { cmd: "stack --frameworks", out: grid(groups.frameworks, 12) },
      { cmd: "stack --tools", out: grid(groups.tools, 12) },
      { cmd: "stack --concepts", out: groups.concepts.map((name) => ({ segments: [[name, "md-code"]] })) },
      ...(stack.ai?.length ? [{ cmd: "stack --ai-tools", out: [...grid(stack.ai, 12), { segments: ["listed by the owner"], className: "t-dim" }] }] : []),
      { cmd: "stack --site", out: stack.site.map((tool) => ({ segments: [{ icon: tool.icon, letter: tool.name }, " ", [tool.name.padEnd(20)], [tool.via, "t-dim"]] })) },
      calendarBlock(),
      { loadBlocks: async () => recentCommitBlocks(await loadCommits()) },
    ],
  };
}


function workSpec() {
  const jobs = (content.work || []).filter((item) => item.kind !== "talk");
  const orgs = new Set(jobs.map((item) => item.org).filter(Boolean));
  const workHeader = (item) => ({
    node() {
      const header = make("span", "work-header");
      header.append(make("span", "work-title", item.title || ""));
      const meta = make("span", "work-meta");
      const org = make("a", "t-org", `@${item.org || "—"}`);
      org.href = item.url || "#";
      org.setAttribute("aria-label", `Open ${item.org || "organization"} website`);
      if (item.url) {
        org.target = "_blank";
        org.rel = "noopener";
      }
      meta.append(org);
      if (item.where) meta.append(" ", String.fromCharCode(183), " ", make("span", "work-where", item.where));
      header.append(meta);
      return header;
    },
  });
  const workIcon = (item, className) => {
    const image = make("img", className);
    const source = String(item.icon || "");
    image.src = /^(?:[a-z]+:|\/)/i.test(source) ? source : `../${source.replace(/^\.\//, "")}`;
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.loading = "lazy";
    image.decoding = "async";
    return image;
  };
  return {
    cwd: "~/site/work",
    branch: null,
    blocks: [
      { cmd: "fetch work/", out: [fact("entries", jobs.length), fact("orgs", orgs.size)] },
      {
        cmd: "git log --graph --format='%ad  %s' work/",
        rowsTag: "ol",
        rowsClass: "work-list",
        rowsLabel: "Work history",
        stagger: true,
        rows: jobs.map((item) => ({
          graph: "*",
          rowTag: "li",
          gutter: item.when || "",
          gutterClass: "work-date",
          out: [
            { segments: [[item.title || "", "t-role"]], className: item.icon ? "" : "t-job" },
            {
              segments: [
                ["@", "t-org"],
                " ",
                item.url ? [item.org || "—", "t-org", item.url] : [item.org || "—", "t-org"],
                ["  ·  " + (item.when || ""), "t-when"],
                ...(item.where ? [["  ·  " + item.where, "t-dim"]] : []),
              ],
            },
            ...paragraphs(item.desc).map((part) => ({ segments: [part], className: "t-prose" })),
          ],
          out: [
            {
              segments: [
                [item.when || "", "work-date"],
                " Â· ",
                [item.title || "", "work-title"],
                " Â· ",
                item.url ? [`@${item.org || "â€”"}`, "t-org", item.url, `Open ${item.org || "organization"} website`] : [`@${item.org || "â€”"}`, "t-org"],
                ...(item.where ? [" Â· ", [item.where, "work-where"]] : []),
              ],
            },
            ...paragraphs(item.desc).map((part) => ({ segments: [part], className: "t-prose work-description" })),
          ],
          out: [{
            segments: [
              [item.when || "", "work-date"],
              " ",
              [item.title || "", "work-title"],
              " ",
              item.url ? [`@${item.org || "—"}`, "t-org", item.url, `Open ${item.org || "organization"} website`] : [`@${item.org || "—"}`, "t-org"],
              ...(item.where ? [" " + String.fromCharCode(183) + " ", [item.where, "work-where"]] : []),
            ],
          }, ...paragraphs(item.desc).map((part) => ({ segments: [part], className: "t-prose work-description" }))],
          out: [{
            segments: [
              [item.title || "", "work-title"],
              " ",
              item.url ? [`@${item.org || "—"}`, "t-org", item.url, `Open ${item.org || "organization"} website`] : [`@${item.org || "—"}`, "t-org"],
              ...(item.where ? [" " + String.fromCharCode(183) + " ", [item.where, "work-where"]] : []),
            ],
          }, ...paragraphs(item.desc).map((part) => ({ segments: [part], className: "t-prose work-description" }))],
          out: [
            { segments: [workHeader(item)], className: "work-text" },
            ...paragraphs(item.desc).map((part) => ({ segments: [part], className: "work-description" })),
          ],
          layoutClass: `work-entry${item.icon ? " has-work-icon" : ""}`,
          copyClass: "work-copy",
          ...(item.icon
            ? {
                sideClass: "work-icon",
                side(host) {
                  host.append(workIcon(item, "work-icon-image"));
                },
              }
            : {}),
        })),
      },
    ],
  };
}

/*
  const achievements = content.achievements || [];
  return {
    cwd: "~/site/achievements",
    branch: null,
    blocks: [
      { cmd: "cat achievements.json", out: [fact("entries", achievements.length)] },
      {
        cmd: "git log --format='%ad  %s' achievements/",
        rows: achievements.map((item) => ({
          out: [
            { segments: [[item.date || "", "t-when"]] },
            { segments: [[item.title || "", "t-role"]] },
            ...paragraphs(item.description).map((part) => ({ segments: [part], className: "t-prose" })),
          ],
        })),
      },
    ],
  };
}

*/ function cvSpec() {
  const file = new URL(`../${content.cv.file}`, import.meta.url).href;
  return {
    cwd: "~/site/cv.pdf",
    branch: null,
    blocks: [
      {
        cmd: "open cv.pdf",
        mount(host) {
          host.classList.add("cv-preview");
          const frame = make("iframe", "cv-preview-frame");
          frame.src = file;
          frame.title = content.cv.title || "Curriculum Vitae";
          frame.loading = "lazy";
          const download = make("a", "cv-preview-download", "Download CV (PDF)");
          download.href = file;
          download.download = "Paul-Fulop-CV.pdf";
          host.append(frame, download);
        },
      },
    ],
  };
}

function moreSpec() {
  return directorySpec(
    "~/site/projects/more",
    "ls",
    childrenOf("more").map((entry) => ({ entry, label: `${entry.label}.md` })),
  );
}

function directorySpec(cwd, command, items) {
  const out = items
    .filter(({ entry }) => entry)
    .map(({ entry, label }) => ({ segments: [[label, "t-key", `#${entry.id}`]] }));
  return { cwd, branch: null, blocks: [{ cmd: command, out }] };
}

function projectsSpec() {
  return directorySpec("~/site/projects", "ls", [
    { entry: entryOf("featured"), label: "featured/" },
    { entry: entryOf("more"), label: "more/" },
  ]);
}

function featuredSpec() {
  return directorySpec(
    "~/site/projects/featured",
    "ls",
    projectEntries.filter((entry) => !entry.parent).map((entry) => ({ entry, label: `${entry.label}.md` })),
  );
}

function helpSpec() {
  const line = (label, text) => ({ segments: [[label, "t-key"], ` ${text}`] });
  return {
    cwd: "~/site/help",
    branch: null,
    blocks: [
      {
        cmd: ":help",
        out: [
          { segments: [["Open a page", "md-h"]] },
          line(":<project_name>", "opens that project directly. Use its name as shown in the tree, without .md (for example, :elderycare)."),
          line(":<file_name>", "opens a section file without its extension, such as :whoami, :work, or :stack."),
          line(":e <name>", "or :edit <name> does the same. :q returns to the intro."),
          { segments: [" "] },
          { segments: [["Navigate", "md-h"]] },
          line("j / k", "or ↑ / ↓ moves through sidebar entries; press Enter to open the selected page."),
          line("h / l", "or ← / → collapses or expands a folder in the sidebar."),
          line("Tab", "switches focus between the sidebar and page content."),
          line("In page content", "j / k scrolls, d / u moves by half a page, and g / G jumps to the top or bottom."),
          line("Media", "← / → steps through items; Space toggles playback and Enter opens a larger view when available."),
        ],
      },
    ],
  };
}

function textOf(entry) {
  if (entry.kind === "projects") return projectEntries.map((project) => project.label).join(" ");
  if (entry.kind === "featured") return projectEntries.filter((project) => !project.parent).map((project) => `${project.label} ${project.data.description || ""}`).join(" ");
  if (entry.kind === "work") return (content.work || []).map((item) => `${item.title} ${item.org || ""} ${item.desc || ""}`).join(" ");
  if (entry.kind === "cv") return "curriculum vitae CV resume PDF download";
  if (entry.kind === "more") return childrenOf("more").map((child) => `${child.data.repo} ${child.data.description || ""}`).join(" ");
  if (entry.kind === "help") return "Open pages with :<project_name> or :<file_name> without the extension. Navigate with j/k, arrows, h/l, Enter, and Tab.";
  if (entry.kind === "project") return [entry.data.repo, entry.data.description, entry.data.language, entry.data.lines.join(" ")].join(" ");
  if (entry.kind === "about") return content.about.lines.join(" ");
  const groups = stackGroups();
  return [...groups.languages, ...groups.frameworks, ...groups.tools, ...(stack.ai || []), ...stack.site, ...groups.concepts.map((name) => ({ name }))].map((item) => item.name).join(" ");
}

function barView(entry) {
  if (entry.kind === "projects") return [["GROUPS", String(1 + Number(Boolean(entryOf("more"))))], ["PROJECTS", String(projectEntries.length)]];
  if (entry.kind === "featured") return [["FEATURED", String(projectEntries.filter((project) => !project.parent).length)]];
  if (entry.kind === "more") return [["MORE", String(childrenOf("more").length)]];
  if (entry.kind === "project") {
    const p = entry.data;
    const shown = (value) => (value === null || value === undefined ? "—" : fmt(value));
    return [["PROJECT", p.repo]];
  }
  if (entry.kind === "work") {
    const roles = (content.work || []).filter((item) => item.kind !== "talk");
    const years = roles.flatMap((item) => (item.when || "").match(/\d{4}/g) || []).map(Number);
    return [["ROLES", String(roles.length)], ["SINCE", years.length ? String(Math.min(...years)) : "—"], ["NOW", roles[0]?.org || "—"]];
  }
  if (entry.kind === "cv") return [["DOCUMENT", "PDF"], ["DOWNLOAD", "AVAILABLE"]];
  if (entry.kind === "help") return [["COMMAND", ":help"], ["NAV", "j/k · arrows"]];
  if (entry.kind === "stack") {
    const groups = stackGroups();
    return [["LANGS", String(groups.languages.length)], ["FRAMEWORKS", String(groups.frameworks.length)], ["TOOLS", String(groups.tools.length)], ["CONCEPTS", String(groups.concepts.length)]];
  }
  return [["REPOS", fmt(snapshot.repositoryCount)]];
}

function breadcrumbSegments(entry) {
  const home = { label: "~", entry: entryOf("about"), href: "/" };
  const site = { label: "site", entry: entryOf("about") };
  const projects = { label: "projects", entry: entryOf("projects") };
  const featured = { label: "featured", entry: entryOf("featured") };
  const more = { label: "more", entry: entryOf("more") };
  const root = [home, site];

  if (entry.kind === "about") return root;
  if (entry.kind === "projects") return [...root, projects];
  if (entry.kind === "featured") return [...root, projects, featured];
  if (entry.kind === "more") return [...root, projects, more];
  if (entry.kind === "project") {
    return [...root, projects, entry.parent === "more" ? more : featured, { label: entry.label, entry }];
  }
  return [...root, { label: entry.label.replace(/\/$/, ""), entry }];
}

function paintBreadcrumb(entry) {
  const segments = breadcrumbSegments(entry);
  const lastSegment = segments[segments.length - 1];
  const appendSegment = (part, className = "") => {
    const link = make("a", `breadcrumb-segment ${className}`, part.label);
    link.href = part.href || `#${part.entry.id}`;
    if (part === lastSegment) link.setAttribute("aria-current", "page");
    breadcrumbPath.append(link);
  };
  const appendSeparator = (className = "") => {
    const separator = make("span", `breadcrumb-separator ${className}`, "/");
    separator.setAttribute("aria-hidden", "true");
    breadcrumbPath.append(separator);
  };

  breadcrumbPath.replaceChildren();
  breadcrumbPath.classList.toggle("has-middle", segments.length > 2);
  if (segments.length > 2) {
    appendSegment(segments[0], "is-home");
    appendSeparator("breadcrumb-before-ellipsis");
    const ellipsis = make("span", "breadcrumb-ellipsis", "…");
    ellipsis.setAttribute("aria-hidden", "true");
    breadcrumbPath.append(ellipsis);
    for (const part of segments.slice(1, -1)) {
      appendSeparator("breadcrumb-middle-separator");
      appendSegment(part, "breadcrumb-middle");
    }
    appendSeparator("breadcrumb-last-separator");
    appendSegment(lastSegment, "is-current");
    return;
  }

  segments.forEach((part, index) => {
    if (index) appendSeparator();
    appendSegment(part, index === 0 ? "is-home" : "is-current");
  });
}

function open(entry) {
  if (entry === openEntry) return;
  if (cleanup) cleanup();
  cleanup = null;
  hero = null;
  openEntry = entry;
  paintBreadcrumb(entry);
  history.replaceState(null, "", `#${entry.id}`);
  buffer.scrollTop = 0;
  buffer.dataset.kind = entry.kind;
  watch?.setText(textOf(entry));
  bar.setView(barView(entry));
  if (entry.kind === "project") {
    const project = entry.data;
    const route = `~/site/projects/${entry.parent === "more" ? "more" : "featured"}/${project.repo}`;
    winbar.textContent = `fish — ${route}`;
    terminal.show(projectSpec(project, entry.parent));
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "projects") {
    winbar.textContent = "fish — ~/site/projects";
    terminal.show(projectsSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "featured") {
    winbar.textContent = "fish — ~/site/projects/featured";
    terminal.show(featuredSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "about") {
    winbar.textContent = "fish — ~/site";
    hero = terminal.show(aboutSpec());
    cleanup = () => {
      terminal.destroy();
      hero = null;
    };
  } else if (entry.kind === "stack") {
    winbar.textContent = "fish — ~/site/stack";
    terminal.show(stackSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "work") {
    winbar.textContent = "fish — ~/site/work";
    terminal.show(workSpec());
    cleanup = () => terminal.destroy();
  /* } else if (entry.kind === "achievements") {
    winbar.textContent = "fish — ~/site/achievements";
    terminal.show(null);
    cleanup = () => terminal.destroy();
  */ } else if (entry.kind === "cv") {
    winbar.textContent = "fish — ~/site/cv.pdf";
    terminal.show(cvSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "more") {
    winbar.textContent = `fish — ~/site/projects/more · ${childrenOf("more").length} projects`;
    terminal.show(moreSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "help") {
    winbar.textContent = "fish — ~/site/help";
    terminal.show(helpSpec());
    cleanup = () => terminal.destroy();
  }
}

function openDrawer() {
  editor.classList.add("is-tree-open");
  tabline.setAttribute("aria-expanded", "true");
  tabToggle.textContent = "↑";
  paintKeys();
}

function closeDrawer() {
  editor.classList.remove("is-tree-open");
  tabline.setAttribute("aria-expanded", "false");
  tabToggle.textContent = "↓";
  paintKeys();
}

function paintFade() {
  const rest = narrow.matches ? buffer.scrollHeight - buffer.clientHeight - buffer.scrollTop - parseFloat(getComputedStyle(buffer).paddingBottom) : 0;
  buffer.classList.toggle("is-cut", rest > 1);
  buffer.style.setProperty("--fade", `${Math.round(Math.min(40, Math.max(0, rest)))}px`);
}

let fadeFrame = 0;
const queueFade = () => {
  if (fadeFrame) return;
  fadeFrame = requestAnimationFrame(() => {
    fadeFrame = 0;
    paintFade();
  });
};
new MutationObserver(queueFade).observe(buffer, { childList: true });
buffer.addEventListener("scroll", queueFade, { passive: true });
window.addEventListener("resize", queueFade);

tabline.addEventListener("click", () => (editor.classList.contains("is-tree-open") ? closeDrawer() : openDrawer()));

function findEntry(name) {
  const wanted = key(name.replace(/\/README\.md$/i, "").replace(/^~\/Projects\/?/, ""));
  if (!wanted || ["readmemd", "about", "whoami", "home"].includes(wanted)) return entries.find((entry) => entry.kind === "about");
  if (["git", "gitlog", "log"].includes(wanted)) return entries.find((entry) => entry.kind === "stack") || entries.find((entry) => entry.kind === "about");
  return entries.find((entry) => key(entry.id) === wanted || key(entry.label) === wanted);
}

function goTo(entry) {
  if (!entry) return;
  tree.selectEntry(entry);
  open(entry);
  if (narrow.matches) closeDrawer();
}

/*
  if (found.length > 1) return say(`E185: ${found.slice(0, 4).join(" · ")}${found.length > 4 ? " …" : ""}`);
}

} */

function run(text) {
  const [name, ...rest] = text.trim().split(/\s+/);
  const arg = rest.join(" ");
  if (!name) return say("");
  if (/^q(a|all)?!?$/.test(name) || name === "wq" || name === "x") {
    location.href = "/";
    return;
  }
  if (name === "e" || name === "edit" || name === "cd") {
    if (arg === ".." && openEntry?.parent) return goTo(entries.find((entry) => entry.id === openEntry.parent));
    const entry = findEntry(arg);
    if (entry) {
      say("");
      return goTo(entry);
    }
    return say(`E484: Can't open file ${arg}`);
  }
  if (name === "Git" || name === "git") return goTo(entries.find((entry) => entry.kind === "stack") || entries.find((entry) => entry.kind === "about"));
  if (name === "help") {
    say("");
    return goTo(entries.find((entry) => entry.kind === "help"));
  }
  const entry = !arg && key(name) && findEntry(name);
  if (entry) {
    say("");
    return goTo(entry);
  }
  return say(`E492: Not an editor command: ${text.trim()}`);
}

function startCommand() {
  typingToken++;
  clearTimeout(clearTimer);
  command = "";
  typingBar = false;
  barHost.classList.add("is-typing");
  cmdNode.textContent = ":";
}

function commandKey(event) {
  event.preventDefault();
  if (event.key === "Escape") {
    command = null;
    barHost.classList.remove("is-typing");
    say("");
  } else if (event.key === "Enter") {
    const text = command;
    command = null;
    barHost.classList.remove("is-typing");
    run(text);
  } else if (event.key === "Backspace") {
    if (!command) {
      command = null;
      barHost.classList.remove("is-typing");
      say("");
      return;
    }
    command = command.slice(0, -1);
    cmdNode.textContent = `:${command}`;
  } else if (event.key.length === 1) {
    command += event.key;
    cmdNode.textContent = `:${command}`;
  }
}

document.addEventListener("keydown", (event) => {
  if (!event.repeat) watch?.pressKey(event.code, event.shiftKey);
  if (event.ctrlKey || event.metaKey || event.altKey || !booted) return;
  if (command !== null) {
    commandKey(event);
    return;
  }
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(".rack") || (target?.closest(".frame.is-xray") && ["Escape", "Enter", " "].includes(event.key))) return;
  if (event.key === ":") {
    event.preventDefault();
    startCommand();
    return;
  }
  const inBuffer = target && (target === buffer || buffer.contains(target));
  if (event.key === "Tab" && !event.shiftKey) {
    event.preventDefault();
    if (inBuffer) tree.focus();
    else buffer.focus({ preventScroll: true });
    return;
  }
  if (inBuffer) {
    const scroller = buffer.querySelector(".arc") || buffer;
    const lines = { j: 13, ArrowDown: 13, k: -13, ArrowUp: -13, d: scroller.clientHeight / 2, u: -scroller.clientHeight / 2 };
    if (event.key in lines) {
      event.preventDefault();
      scroller.scrollBy({ top: lines[event.key] });
    } else if (event.key === "g") scroller.scrollTo({ top: 0 });
    else if (event.key === "G") scroller.scrollTo({ top: scroller.scrollHeight });
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      terminal.step(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.key === " " && !target.closest("button, a") && terminal.toggle()) event.preventDefault();
    else if (event.key === "Enter" && !target.closest("button, a") && terminal.zoom()) event.preventDefault();
    else if (event.key === "h" || event.key === "Escape") tree.focus();
    return;
  }
  if (target?.closest("a, button:not(.tree-row)") && event.key === "Enter") return;
  if (event.key === "j" || event.key === "ArrowDown") {
    event.preventDefault();
    tree.step(1);
  } else if (event.key === "k" || event.key === "ArrowUp") {
    event.preventDefault();
    tree.step(-1);
  } else if (event.key === "l" || event.key === "ArrowRight") {
    event.preventDefault();
    terminal.step(1);
  } else if (event.key === "h" || event.key === "ArrowLeft") {
    event.preventDefault();
    terminal.step(-1);
  } else if (event.key === "Enter") {
    event.preventDefault();
    if (!tree.activate()) return;
    if (openEntry?.kind === "more") (buffer.querySelector(".arc-card") || buffer).focus({ preventScroll: true });
    else buffer.focus({ preventScroll: true });
    closeDrawer();
  } else if (event.key === "Escape") closeDrawer();
});

window.addEventListener("hashchange", () => {
  const entry = entries.find((item) => item.id === decodeURIComponent(location.hash.slice(1)));
  if (entry && entry !== openEntry) goTo(entry);
});

narrow.addEventListener("change", () => {
  closeDrawer();
  paintKeys();
});

const tips = createTips();
const den = $(".den");
let wormOn = false;
try {
  wormOn = localStorage.getItem(WORM_KEY) === "on";
} catch {}
const paintDen = () => {
  den.setAttribute("aria-pressed", String(wormOn));
  den.dataset.tip = wormOn ? "switch the worm off" : "wake the worm";
};
paintDen();
den.addEventListener("click", () => {
  wormOn = !wormOn;
  paintDen();
  watch?.setWorm(wormOn);
  try {
    if (wormOn) localStorage.setItem(WORM_KEY, "on");
    else localStorage.removeItem(WORM_KEY);
  } catch {}
});
watch = createWatch({ layer: $(".overlay"), deskHost: $(".desk"), eyeHost: $(".eye-host"), buffer, status: barHost, onState: (state) => bar.setState(state), den, wormOn });
const initialEntry = entries.find((entry) => entry.id === decodeURIComponent(location.hash.slice(1))) || entries[0];
tree = createTree(treeHost, {
  nodes: treeNodes,
  initial: initialEntry,
  onSelect(entry) {
    if (!booted) return;
    open(entry);
    if (narrow.matches) closeDrawer();
  },
});
if (!reduced.matches) await typeCmd(":e ~/site", 18);
treeHost.classList.add("is-in");
booted = true;
tree.selectEntry(initialEntry);
open(initialEntry);
