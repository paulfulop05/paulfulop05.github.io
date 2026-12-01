export function attachProfileHover(frame) {
  const image = frame.querySelector(".t-ascii-art");
  if (!image) return () => {};

  const title = document.createElement("span");
  title.className = "profile-title";
  title.textContent = "profile.png";

  const viewport = document.createElement("div");
  viewport.className = "profile-viewport";

  const light = image.cloneNode();
  light.className = "t-ascii-art profile-light";
  light.alt = "";
  light.setAttribute("aria-hidden", "true");
  light.removeAttribute("loading");

  const cursor = document.createElement("span");
  cursor.className = "profile-cursor";
  cursor.setAttribute("aria-hidden", "true");
  cursor.hidden = true;

  const status = document.createElement("div");
  status.className = "profile-status";
  status.setAttribute("aria-hidden", "true");
  const mode = document.createElement("span");
  mode.className = "profile-mode";
  mode.textContent = "NORMAL";
  const position = document.createElement("span");
  position.className = "profile-position";
  position.textContent = "1:1";
  status.append(mode, position);

  frame.replaceChildren(title, viewport, status);
  viewport.append(image, light, cursor);

  let animation = 0;
  let pending = null;
  let lastPointerType = "";

  function setActive(active) {
    frame.classList.toggle("is-profile-active", active);
    title.textContent = active ? "profile.png [+]" : "profile.png";
  }

  function update() {
    animation = 0;
    if (!pending) return;

    const rect = viewport.getBoundingClientRect();
    const style = getComputedStyle(frame);
    const cellW = parseFloat(style.getPropertyValue("--cell-w")) || 8;
    const cellH = parseFloat(style.getPropertyValue("--cell-h")) || 8;
    const x = Math.max(0, Math.min(Math.max(0, rect.width - 0.01), pending.x - rect.left));
    const y = Math.max(0, Math.min(Math.max(0, rect.height - 0.01), pending.y - rect.top));
    const col = Math.floor(x / cellW);
    const row = Math.floor(y / cellH);

    viewport.style.setProperty("--x", `${x}px`);
    viewport.style.setProperty("--y", `${y}px`);
    cursor.style.left = `${col * cellW}px`;
    cursor.style.top = `${row * cellH}px`;
    cursor.hidden = false;
    frame.classList.add("has-profile-pointer");
    position.textContent = `${row + 1}:${col + 1}`;
    pending = null;
  }

  function queue(event) {
    lastPointerType = event.pointerType || lastPointerType;
    pending = { x: event.clientX, y: event.clientY };
    if (!animation) animation = requestAnimationFrame(update);
  }

  function enter(event) {
    lastPointerType = event.pointerType || lastPointerType;
    setActive(true);
  }

  function leave(event) {
    lastPointerType = event.pointerType || lastPointerType;
    if (lastPointerType === "touch") return;
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    pending = null;
    cursor.hidden = true;
    frame.classList.remove("has-profile-pointer");
    viewport.style.setProperty("--x", "-1000px");
    viewport.style.setProperty("--y", "-1000px");
    position.textContent = "1:1";
    setActive(false);
  }

  frame.addEventListener("pointerenter", enter);
  frame.addEventListener("pointerleave", leave);
  viewport.addEventListener("pointermove", queue);
  viewport.addEventListener("pointerdown", queue);

  return () => {
    if (animation) cancelAnimationFrame(animation);
    frame.removeEventListener("pointerenter", enter);
    frame.removeEventListener("pointerleave", leave);
    viewport.removeEventListener("pointermove", queue);
    viewport.removeEventListener("pointerdown", queue);
    frame.classList.remove("is-profile-active", "has-profile-pointer");
    frame.replaceChildren(image);
  };
}
