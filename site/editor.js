import { createArchive } from "./archive.js";
import { createWatch } from "./watch.js";
import { createBar } from "./bar.js";
import { createTree } from "./tree.js";
import { createTerminal } from "./terminal.js";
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
const [content, snapshot, stack, months, wallData] = await Promise.all([
  load("content.json"),
  load("/github-snapshot.json"),
  load("stack.json").catch(() => null),
  load("months.json").catch(() => null),
  load("../wall.json"),
]);
await document.fonts.load('10px "Plex Mono"');
const palettes = new Map(content.palettes.map((theme) => [key(theme.name), theme]));
const days = snapshot.contributions.days;
const stackIcons = new Map();
for (const item of [...(stack?.languages || []), ...(stack?.frameworks || []), ...(stack?.tools || []), ...(stack?.ai || []), ...(stack?.site || [])]) {
  if (item.icon) stackIcons.set(item.name, item.icon);
}
const stackSegments = (names) => names.flatMap((name, index) => [
  ...(index ? ["  "] : [" "]),
  { icon: stackIcons.get(name), letter: name },
  " ",
  name,
]);

const fileLabel = (image, index) => {
  const base = image.source.split("/").pop().split("?")[0];
  if (!/^[0-9a-f-]{24,}(\.[a-z]+)?$/i.test(base)) return base;
  return image.alt && image.alt.length <= 40 ? image.alt : `image ${index + 1}`;
};
const hex = (value) => [1, 3, 5].map((k) => parseInt(value.slice(k, k + 2), 16));
const LINK_SLOTS = [3, 4, 5, 8];
const luminance = (value) => {
  const [r, g, b] = hex(value).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const lab = (value) => {
  const [r, g, b] = hex(value).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const distance = (a, b) => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
const chroma = (value) => Math.hypot(lab(value)[1], lab(value)[2]);
const mix = (a, b, t) => `#${hex(a).map((v, n) => Math.round(v * (1 - t) + hex(b)[n] * t).toString(16).padStart(2, "0")).join("")}`;

const DEFAULT_THEME = "slate";
const THEME_KEY = "paulfulop.scheme";
const WORM_KEY = "paulfulop.worm";
let currentTheme = DEFAULT_THEME;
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

function applyTheme(name, remember = false) {
  const theme = palettes.get(key(name));
  if (!theme) return false;
  const fg = theme.fg || theme.kinds.text;
  const vars = {
    "--bg": theme.bg,
    "--ink": fg,
    "--dim": theme.kinds.comment || mix(fg, theme.bg, 0.55),
    "--accent": theme.accent,
    "--line": theme.cursorline || mix(fg, theme.bg, 0.9),
    "--kw": theme.kinds.keyword,
    "--str": theme.kinds.string,
    "--fn": theme.kinds.function,
    "--ty": theme.kinds.type,
    "--num": theme.kinds.number,
    "--chrome": mix(fg, theme.bg, 0.3),
    "--color1": theme.color1,
  };
  (theme.ansi || []).forEach((value, n) => {
    vars[`--color${n}`] = value;
  });
  const links = LINK_SLOTS.map((n) => theme.ansi?.[n]).filter((value) => value && contrast(value, theme.bg) >= 3 && distance(value, fg) >= 15);
  vars["--link"] = links.sort((a, b) => chroma(b) - chroma(a))[0] || fg;
  for (const [name, value] of Object.entries(vars)) if (value) document.body.style.setProperty(name, value);
  document.documentElement.style.colorScheme = theme.light ? "light" : "dark";
  currentTheme = key(name);
  hero?.recolor?.();
  watch?.recolor();
  bar?.recolor();
  if (remember) {
    try {
      localStorage.setItem(THEME_KEY, currentTheme);
    } catch {}
  }
  return true;
}

const about = (() => {
  const lines = content.about.lines;
  const links = lines.map((line) => line.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)).filter(Boolean).map((m) => ({ name: m[1].toLowerCase(), url: m[2] }));
  const text = lines.filter((line) => line.trim() && !/^#|^\[/.test(line));
  return { name: content.about.repo, bio: text, links };
})();

const MORE = new Set(content.more || []);
const OMARCHY = new Set();
const FRAMEWORK_NAMES = new Set([".NET", "Express", "JavaFX", "Next.js", "Qt", "React", "React Native"]);
const STACK_CONCEPTS = [
  "Object-Oriented Programming",
  "Data Structures",
  "Algorithms",
  "Design Patterns",
  "Software Engineering Principles",
  "Operating Systems",
  "REST API",
  "Git",
  "Agile",
  "MVC",
];
function stackGroups() {
  const languageNames = new Set(stack.languages.map((language) => language.name));
  const frameworks = stack.frameworks || stack.tools.filter((item) => FRAMEWORK_NAMES.has(item.name));
  const tools = stack.frameworks
    ? stack.tools
    : stack.tools.filter((item) => !languageNames.has(item.name) && !FRAMEWORK_NAMES.has(item.name) && item.name !== "MVC");
  return { languages: stack.languages, frameworks, tools, concepts: stack.concepts || STACK_CONCEPTS };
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
  { id: "achievements", label: "achievements", kind: "achievements" },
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
  { label: "achievements.md", entry: entryOf("achievements") },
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

const GAUGE = 16;

const filledOf = (share, cells) => (share > 0 ? Math.max(1, Math.min(cells, Math.round(share * cells))) : 0);

function gauge(share, used) {
  const cells = room(used);
  const filled = filledOf(share, cells);
  const on = () => {
    const bar = make("span", "t-gauge", "█".repeat(filled));
    bar.dataset.share = share;
    bar.dataset.used = used;
    return bar;
  };
  return [{ node: on }, ["░".repeat(cells - filled), "t-gauge-off"]];
}

function refit() {
  for (const bar of buffer.querySelectorAll(".t-gauge[data-used]")) {
    const off = bar.nextElementSibling;
    const cells = room(Number(bar.dataset.used));
    if (!off || bar.textContent.length + off.textContent.length === cells) continue;
    const filled = filledOf(Number(bar.dataset.share), cells);
    bar.textContent = "█".repeat(filled);
    off.textContent = "░".repeat(cells - filled);
  }
}

const pad = (label) => label.padEnd(9);
const num = (value) => fmt(value ?? 0).padStart(6);
const fact = (label, value, extra = []) => ({ segments: [[pad(label), "t-key"], [num(value), "md-num"], ...extra] });
const month = (iso) => iso.slice(0, 7);

function room(used) {
  const style = getComputedStyle(buffer);
  const cell = parseFloat(style.getPropertyValue("--cell-w")) || 7.2;
  const chars = Math.floor((buffer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1) / cell) - 3;
  return Math.max(6, Math.min(GAUGE, chars - used));
}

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
  return { segments: [[pad(label), "t-key"], [href.replace(/^https:\/\//, ""), "", href]] };
}

function projectSpec(project, parent) {
  const known = (value) => value !== null && value !== undefined;
  const wallFiles = project.code || [];
  const hasWall = wallFiles.length > 0;
  const hasShots = Boolean(project.images?.length);
  const mountWall = hasWall
    ? () => {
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
          wallData: { files, themes: wallData.themes },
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
    ...(project.stack?.length ? [{ segments: [[pad("stack"), "t-key"], ...stackSegments(project.stack)] }] : []),
    linkLine("github", project.github),
    ...(project.url ? [linkLine("url", project.url)] : []),
    ...(known(project.forks) ? [fact("forks", project.forks)] : []),
    ...(known(project.watchers) ? [fact("watch", project.watchers)] : []),
    ...(known(project.commits) ? [fact("commits", project.commits)] : []),
    ...Object.entries(project.counts || {}).map(([name, value]) => fact(name, value)),
    ...(known(project.files) ? [fact("files", project.files)] : []),
    ...(project.created ? [{ segments: [[pad("since"), "t-key"], project.created, ["  pushed ", "t-dim"], project.pushed || "—"] }] : []),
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

function calendarBlock() {
  return { cmd: `node calendar.mjs ${snapshot.contributions.from.slice(0, 4)}`, calendar: { days, months: months && months.from === snapshot.contributions.from && months.to === snapshot.contributions.to ? months.months : [], done: `// done · ${new Set(days.map((day) => day.date.slice(0, 7))).size} months · ${fmt(snapshot.contributions.total)} contributions` } };
}

function aboutSpec() {
  return {
    cwd: "~/site",
    branch: null,
    hero: (host) =>
      createBlueprint(host, {
        points: snapshot.contributions.total,
        from: snapshot.contributions.from,
        to: snapshot.contributions.to,
        owner: about.name,
        family: false,
      }),
    blocks: [
      {
        cmd: "whoami",
        out: about.bio.flatMap((line) => paragraphs(line).map((part) => ({ segments: [part], className: "t-prose" }))),
        side(host) {
          const image = make("img", "t-ascii-art");
          image.src = "assets/profile.png";
          image.alt = "ASCII-style portrait";
          image.loading = "lazy";
          image.decoding = "async";
          host.append(image);
          return attachProfileHover(host);
        },
      },
      {
        cmd: `fetch ${about.name}`,
        out: [
          fact("followers", snapshot.followers),
          fact("repos", snapshot.repositoryCount),
          fact("contribs", snapshot.contributions.total, [[`  ${snapshot.contributions.from} → ${snapshot.contributions.to}`, "t-dim"]]),
        ],
      },
      { cmd: "ls links/", out: [{ segments: about.links.flatMap((link, k) => [...(k ? ["   "] : []), [link.name, "", link.url]]) }] },
      ...(stack ? [] : [calendarBlock()]),
    ],
  };
}

function stackSpec() {
  const cols = narrow.matches ? 2 : 3;
  const groups = stackGroups();
  const unit = (l) => ` repo${l.repos === 1 ? "" : "s"}`;
  const used = Math.max(0, ...groups.languages.map((l) => 3 + Math.max(11, l.name.length) + 4 + unit(l).length));
  const lang = groups.languages.map((l) => ({ segments: [{ icon: l.icon, letter: l.name }, " ", [l.name.padEnd(11), "md-code"], ...gauge(l.repos / stack.repos, used), [String(l.repos).padStart(4), "md-num"], [unit(l), "t-dim"]] }));
  const grid = (list, width) => {
    const rows = [];
    for (let k = 0; k < list.length; k += cols) {
      rows.push({
        segments: list.slice(k, k + cols).flatMap((tool, j) => [...(j ? ["  "] : []), { icon: tool.icon, letter: tool.name }, " ", [tool.name.padEnd(width)], [String(tool.repos ?? "").padStart(3), "md-num"]]),
      });
    }
    return rows;
  };
  return {
    cwd: "~/site/stack",
    branch: null,
    blocks: [
      { cmd: "stack --languages", out: lang },
      { cmd: "stack --frameworks", out: grid(groups.frameworks, 12) },
      { cmd: "stack --tools", out: grid(groups.tools, 12) },
      { cmd: "stack --concepts", out: groups.concepts.map((name) => ({ segments: [[name, "md-code"]] })) },
      ...(stack.ai?.length ? [{ cmd: "stack --ai-tools", out: [...grid(stack.ai, 12), { segments: ["listed by the owner"], className: "t-dim" }] }] : []),
      { cmd: "stack --site", out: stack.site.map((tool) => ({ segments: [{ icon: tool.icon, letter: tool.name }, " ", [tool.name.padEnd(20)], [tool.via, "t-dim"]] })) },
      calendarBlock(),
    ],
  };
}


function workSpec() {
  const jobs = (content.work || []).filter((item) => item.kind !== "talk");
  const orgs = new Set(jobs.map((item) => item.org).filter(Boolean));
  const workIcon = (item, className) => {
    const image = make("img", className);
    image.src = item.icon;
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
        cmd: "git log --format='%ad  %s' work/",
        rows: jobs.map((item) => ({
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
          layoutClass: item.icon ? "t-work-row has-work-icon" : "t-work-row",
          copyClass: "t-work-copy",
          ...(item.icon
            ? {
                sideClass: "t-work-icon",
                side(host) {
                  const body = make("div", "t-work-icon-body");
                  body.append(workIcon(item, "t-work-icon-image"));
                  host.append(body);
                },
              }
            : {}),
        })),
      },
    ],
  };
}

function achievementsSpec() {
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
          layoutClass: "t-work-row",
        })),
      },
    ],
  };
}

function cvSpec() {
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

function talksSpec() {
  const list = content.talks || [];
  const out = list.flatMap((talk) => [
    { segments: [[talk.when.padEnd(10), "t-dim"], talk.url ? [talk.name, "", talk.url] : [talk.name, "t-key"], ["  · " + talk.place, "t-dim"]] },
    { segments: [[" ".repeat(10)], [talk.desc || ""]], className: "t-hang" },
  ]);
  return {
    cwd: "~/site/talks",
    branch: null,
    blocks: [
      { cmd: "fetch talks/", out: [fact("talks", list.length), { segments: [[pad("places"), "t-key"], [[...new Set(list.map((talk) => talk.place.split(", ").pop()))].join(", ")]] }] },
      { cmd: "git log --format='%ad  %s' talks/", out },
      {
        cmd: "ls photos/",
        mount(host) {
          const cards = list.map((talk) => ({ repo: talk.name, slug: talk.name, name: talk.name, description: talk.place, included: false, palette: [], note: talk.when }));
          const archive = createArchive(host, cards, {
            stats: {},
            thumbs: Object.fromEntries(list.map((talk) => [talk.name, talk.photo])),
            current: "",
            viewport: buffer,
            lightbox,
            onPick(card) {
              const talk = list.find((item) => item.name === card.slug);
              if (talk?.url) window.open(talk.url, "_blank", "noopener");
            },
          });
          return archive.destroy;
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
  if (entry.kind === "achievements") return (content.achievements || []).map((item) => `${item.date} ${item.title} ${item.description}`).join(" ");
  if (entry.kind === "cv") return "curriculum vitae CV resume PDF download";
  if (entry.kind === "talks") return (content.talks || []).map((item) => `${item.name} ${item.place} ${item.desc || ""}`).join(" ");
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
    return [["FORKS", shown(p.forks)], ["WATCH", shown(p.watchers)]];
  }
  if (entry.kind === "work") {
    const roles = (content.work || []).filter((item) => item.kind !== "talk");
    const years = roles.flatMap((item) => (item.when || "").match(/\d{4}/g) || []).map(Number);
    return [["ROLES", String(roles.length)], ["SINCE", years.length ? String(Math.min(...years)) : "—"], ["NOW", roles[0]?.org || "—"]];
  }
  if (entry.kind === "achievements") return [["ACHIEVEMENTS", String((content.achievements || []).length)]];
  if (entry.kind === "cv") return [["DOCUMENT", "PDF"], ["DOWNLOAD", "AVAILABLE"]];
  if (entry.kind === "talks") return [["TALKS", String((content.talks || []).length)], ["COUNTRIES", "4"], ["SINCE", "2022"]];
  if (entry.kind === "help") return [["COMMAND", ":help"], ["NAV", "j/k · arrows"]];
  if (entry.kind === "stack") {
    const groups = stackGroups();
    return [["LANGS", String(groups.languages.length)], ["FRAMEWORKS", String(groups.frameworks.length)], ["TOOLS", String(groups.tools.length)], ["CONCEPTS", String(groups.concepts.length)]];
  }
  return [["REPOS", fmt(snapshot.repositoryCount)], ["FOLLOWERS", fmt(snapshot.followers)]];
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
    const orgs = (content.work || []).map((w) => w.org).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
    winbar.textContent = orgs.length ? `fish — ~/site/work · ${orgs.join(" · ")}` : "fish — ~/site/work";
    terminal.show(workSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "achievements") {
    winbar.textContent = "fish — ~/site/achievements";
    terminal.show(achievementsSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "cv") {
    winbar.textContent = "fish — ~/site/cv.pdf";
    terminal.show(cvSpec());
    cleanup = () => terminal.destroy();
  } else if (entry.kind === "talks") {
    winbar.textContent = `fish — ~/site/talks · ${(content.talks || []).length} talks`;
    terminal.show(talksSpec());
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

let fitFrame = 0;
const queueFit = () => {
  if (fitFrame) return;
  fitFrame = requestAnimationFrame(() => {
    fitFrame = 0;
    refit();
  });
};
window.addEventListener("resize", queueFit);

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

function schemes(name) {
  const wanted = key(name);
  if (!wanted) return [];
  if (palettes.has(wanted)) return [wanted];
  return [...palettes.keys()].filter((candidate) => candidate.startsWith(wanted));
}

function scheme(name) {
  const found = schemes(name);
  if (found.length === 1 && applyTheme(found[0], true)) return say(`:colorscheme ${found[0]}`);
  if (found.length > 1) return say(`E185: ${found.slice(0, 4).join(" · ")}${found.length > 4 ? " …" : ""}`);
  return say(`E185: Cannot find color scheme '${name}'`);
}

function run(text) {
  const [name, ...rest] = text.trim().split(/\s+/);
  const arg = rest.join(" ");
  if (!name) return say("");
  if (/^q(a|all)?!?$/.test(name) || name === "wq" || name === "x") {
    location.href = "/";
    return;
  }
  if (name === "colorscheme" || name === "colo") {
    if (!arg) {
      return say(currentTheme);
    }
    return scheme(arg);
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
  if (!arg && schemes(name).length) return scheme(name);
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
    if (openEntry?.kind === "more" || openEntry?.kind === "talks") (buffer.querySelector(".arc-card") || buffer).focus({ preventScroll: true });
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
const family = { box: () => (openEntry?.kind === "about" && hero?.family?.()) || null, fire: (ms) => hero?.fire?.(ms) };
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
watch = createWatch({ layer: $(".overlay"), deskHost: $(".desk"), eyeHost: $(".eye-host"), buffer, status: barHost, onState: (state) => bar.setState(state), family, den, wormOn });
let saved = null;
try {
  saved = localStorage.getItem(THEME_KEY);
} catch {}
applyTheme(saved && palettes.has(saved) ? saved : DEFAULT_THEME);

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
