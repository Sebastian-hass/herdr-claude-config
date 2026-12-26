// Opens a Markdown or PDF file in a reader tab, or shows the tab that already has it. Used by the Files panel and the reader's links.
// Mods cannot import each other: files-mascots has identical copies of open.js and paths.js. Keep them the same.
import { panes, spaces, run, shared, setShared, window } from "herdr";
import { base, clean } from "./paths.js";

export const MOD = "md-reader";
// Which file each reader pane shows (pane id -> file id): panes() doesn't tell a mod pane's props.
const OPEN = "md-reader.panes";
const opening = new Map(); // file id -> when its tab was asked for, so a double click opens one tab

export const isWindows = () => window()?.platform === "windows";
export const fileId = (file, on) => `${on ?? ""}|${isWindows() && !on ? file.toLowerCase() : file}`;

// The reader panes showing this file, in any space.
export function readerPanes(id) {
  const open = shared(OPEN) ?? {};
  return panes().filter((p) => p.mod === MOD && open[p.pane] === id);
}

export function openReader(path, on, cx) {
  const file = clean(path, isWindows() && !on), id = fileId(file, on), name = base(file);
  const space = spaces().find((s) => s.active);
  const inSpace = (p) => spaces().find((s) => s.id === space?.id)?.tabs.find((tab) => tab.id === p.tab);
  const shown = readerPanes(id).find(inSpace);
  if (shown) {
    run("tab.select", { id: shown.tab });
    run("pane.focus", { pane: shown.pane });
    return;
  }
  if (Date.now() - (opening.get(id) ?? 0) < 3000) return;
  opening.set(id, Date.now());
  const before = new Set(panes().map((p) => p.pane));
  run("tab.new", { name, mod: MOD, props: { file, on: on ?? null } });
  cx.spawn(async (cx) => {
    try {
      for (let i = 0; i < 60; i++) {
        await cx.sleep(50);
        const open = shared(OPEN) ?? {};
        const pane = panes().find((p) => p.mod === MOD && !before.has(p.pane) && !open[p.pane] && inSpace(p)?.name === name);
        if (!pane) continue;
        const live = new Set(panes().map((p) => p.pane));
        setShared(OPEN, { ...Object.fromEntries(Object.entries(open).filter(([p]) => live.has(p))), [pane.pane]: id });
        run("pane.rename", { pane: pane.pane, name });
        return;
      }
    } finally { opening.delete(id); }
  });
}
