const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const icon = (className) => {
  const node = make("span", `tree-icon tree-${className}-icon`);
  node.setAttribute("aria-hidden", "true");
  return node;
};

export function createTree(host, { nodes, initial, onSelect }) {
  const list = make("ul", "tree-list");
  list.setAttribute("role", "tree");
  list.setAttribute("aria-label", "Project files");
  host.replaceChildren(list);

  let active = initial;
  let focused = initial;

  function find(entry, branch = nodes, parents = []) {
    for (const node of branch) {
      if (node.entry === entry) return { node, parents };
      if (node.children) {
        const found = find(entry, node.children, [...parents, node]);
        if (found) return found;
      }
    }
    return null;
  }

  function visibleEntries(branch = nodes) {
    return branch.flatMap((node) => node.entry ? [node.entry] : node.expanded ? visibleEntries(node.children) : []);
  }

  function paint() {
    list.replaceChildren();
    const render = (branch, parent, ancestors = []) => {
      branch.forEach((node, index) => {
        const item = make("li", "tree-item");
        item.setAttribute("role", "treeitem");
        const last = index === branch.length - 1;
        const appendGuides = (button) => {
          for (const isLast of ancestors.slice(0, -1)) {
            const guide = make("span", `tree-guide-cell${isLast ? "" : " is-continuing"}`);
            guide.setAttribute("aria-hidden", "true");
            button.append(guide);
          }
          if (ancestors.length) {
            const connector = make("span", `tree-connector-cell${last ? " is-last" : ""}`);
            connector.setAttribute("aria-hidden", "true");
            button.append(connector);
          }
        };
        if (node.children) {
          const button = make("button", "tree-row tree-folder");
          button.type = "button";
          button.dataset.folder = node.label;
          button.title = node.label;
          button.setAttribute("aria-expanded", String(Boolean(node.expanded)));
          appendGuides(button);
          button.append(icon("folder"), make("span", "tree-name", node.label));
          button.addEventListener("click", () => {
            node.expanded = !node.expanded;
            paint();
            [...list.querySelectorAll(".tree-folder")].find((candidate) => candidate.dataset.folder === node.label)?.focus({ preventScroll: true });
          });
          item.append(button);
          if (node.expanded) {
            const nested = make("ul", "tree-children");
            nested.setAttribute("role", "group");
            render(node.children, nested, [...ancestors, last]);
            item.append(nested);
          }
        } else {
          const button = make("button", "tree-row tree-file");
          button.type = "button";
          button.tabIndex = node.entry === focused ? 0 : -1;
          button.dataset.entry = node.entry.id;
          button.title = node.label;
          button.setAttribute("aria-current", node.entry === active ? "page" : "false");
          appendGuides(button);
          button.append(icon("file"), make("span", "tree-name", node.label));
          button.addEventListener("focus", () => {
            focused = node.entry;
            updateActive();
          });
          button.addEventListener("click", () => {
            focused = node.entry;
            active = node.entry;
            updateActive();
            onSelect?.(node.entry);
          });
          item.append(button);
        }
        parent.append(item);
      });
    };
    render(nodes, list);
  }

  function buttonFor(entry) {
    return [...list.querySelectorAll(".tree-file")].find((button) => button.dataset.entry === entry?.id);
  }

  function updateActive() {
    for (const button of list.querySelectorAll(".tree-file")) {
      const selected = button.dataset.entry === active?.id;
      button.setAttribute("aria-current", selected ? "page" : "false");
      button.tabIndex = button.dataset.entry === focused?.id ? 0 : -1;
    }
  }

  function selectEntry(entry) {
    const found = find(entry);
    if (!found) return false;
    for (const parent of found.parents) parent.expanded = true;
    focused = active = entry;
    paint();
    buttonFor(entry)?.focus({ preventScroll: true });
    return true;
  }

  function step(delta) {
    const visible = visibleEntries();
    if (!visible.length) return;
    const current = visible.indexOf(focused);
    const next = current < 0 ? (delta > 0 ? 0 : visible.length - 1) : (current + delta + visible.length) % visible.length;
    selectEntry(visible[next]);
    active = visible[next];
    updateActive();
    onSelect?.(active);
  }

  function activate() {
    const target = document.activeElement?.closest?.(".tree-item");
    const folder = target?.querySelector(":scope > .tree-row.tree-folder");
    if (folder) {
      folder.click();
      return false;
    }
    const entry = find(focused)?.node.entry;
    if (!entry) return false;
    active = entry;
    updateActive();
    onSelect?.(entry);
    return true;
  }

  paint();
  selectEntry(initial);

  return {
    focus() {
      (buttonFor(focused) || list.querySelector(".tree-folder"))?.focus({ preventScroll: true });
    },
    selectEntry,
    step,
    activate,
  };
}
