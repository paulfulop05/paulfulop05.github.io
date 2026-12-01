import { createCodeWall } from "./glimpse.js";

const WALL_ASSET_V = "20261123-wall";
const stage = document.querySelector(".stage");
const brand = document.querySelector(".brand");
const switchNav = document.querySelector(".switch");
const enter = document.querySelector(".enter");
const note = document.querySelector(".note");
const sources = document.querySelector(".sources");
const layoutMap = navigator.keyboard?.getLayoutMap?.().catch(() => null) || Promise.resolve(null);
const markSeen = () => {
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
};

const [wallData, wallText, keyboardLayout] = await Promise.all([
  fetch(`wall.json?v=${WALL_ASSET_V}`).then((response) => (response.ok ? response.json() : null)).catch(() => null),
  fetch(`wall.txt?v=${WALL_ASSET_V}`).then((response) => (response.ok ? response.text() : "")).catch(() => ""),
  Promise.all([document.fonts.load('15px "Plex Mono"'), layoutMap]).then(([, map]) => map),
]);

createCodeWall(stage, {
  wallData,
  wallText,
  layoutMap: keyboardLayout,
  bootCommand: "nvim ~/Projects",
  comment: "i build the things i want to use.",
  features: {
    boot: true,
    hover: true,
    scroll: true,
    ghostRewrite: true,
    ghostComment: true,
    eye: true,
    keyboard: true,
    terminal: true,
    objects: true,
    dive: true,
    visitorTyping: true,
    enterToLeave: true,
  },
  avoid: [brand, switchNav, enter, note],
  enter,
  note,
  sources,
  footer: [note, enter],
  layout({ width, rows, span, cellW, cellH, cellX }) {
    if (brand) brand.style.left = `${cellX(span[0] + 5)}px`;
    if (switchNav) switchNav.style.right = `${Math.round(width - cellX(span[1] - 5))}px`;
    const enterSize = enter ? Math.round(enter.getBoundingClientRect().width / cellW) : 0;
    if (enter) {
      enter.style.left = `${(span[1] - 5 - enterSize) * cellW}px`;
      enter.style.top = `${(rows - 3) * cellH}px`;
    }
    let noteRoom = span[1] - span[0] - 10;
    if (note) {
      const noteEnd = span[0] + 5 + note.textContent.length + 1;
      const enterStart = enter ? span[1] - 5 - enterSize : span[1];
      noteRoom = enterStart - span[0] - 7;
      note.style.left = `${cellX(span[0] + 5)}px`;
      note.style.top = `${(rows - 3) * cellH}px`;
      note.style.bottom = "auto";
      note.style.visibility = noteEnd + 2 > enterStart ? "hidden" : "";
    }
    return { noteRoom };
  },
});
markSeen();
