import { copyFile, mkdir } from "node:fs/promises";

const source = new URL("../node_modules/lucide-static/", import.meta.url);
const target = new URL("../site/assets/icons/", import.meta.url);

await mkdir(target, { recursive: true });
for (const [from, to] of [
  ["icons/folder.svg", "folder.svg"],
  ["icons/file.svg", "file.svg"],
  ["LICENSE", "LICENSE.lucide"],
]) {
  await copyFile(new URL(from, source), new URL(to, target));
}
