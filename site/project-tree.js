// Folder IDs use their full relative path; project IDs remain stable when moved.
export function projectTree(projects, legacyMore = []) {
  const root = { id: "projects", label: "projects", kind: "projects", children: [] };
  const folders = new Map();
  const files = [];

  function ensureFolder(path) {
    if (folders.has(path)) return folders.get(path);
    const split = path.lastIndexOf("/");
    const parent = split < 0 ? root : ensureFolder(path.slice(0, split));
    const folder = { id: path, label: path.slice(split + 1), kind: "folder", parent: parent.id, children: [] };
    folders.set(path, folder);
    parent.children.push(folder);
    return folder;
  }

  ensureFolder("featured");
  for (const project of projects) {
    const parent = ensureFolder(project.path ?? (legacyMore.includes(project.repo) ? "more" : "featured"));
    const file = { id: project.repo, label: project.repo, kind: "project", data: project, parent: parent.id };
    parent.children.push(file);
    files.push(file);
  }
  return { root, folders, files };
}

export function sidebarNode(entry) {
  if (!entry.children) return { label: entry.label + ".md", entry };
  return {
    label: entry.label, entry,
    expanded: entry.id === "projects" || entry.id === "featured",
    children: entry.children.map(sidebarNode),
  };
}
