// Path and link rules of the reader, without any Herdr calls.

export const isMarkdown = (path) => /\.(md|markdown)$/i.test(path);
export const isPdf = (path) => /\.pdf$/i.test(path);
export const isReadable = (path) => isMarkdown(path) || isPdf(path);
export const base = (path) => path.split("/").pop();
export const dir = (path) => path.slice(0, path.lastIndexOf("/"));

// "/" separators, and no "." or ".." parts. Backslashes are only separators on Windows.
export function clean(path, windows) {
  const p = windows ? path.replace(/\\/g, "/") : path;
  const root = p.match(/^([a-z]:\/|\/\/|\/)/i)?.[0] ?? "";
  const out = [];
  for (const part of p.slice(root.length).split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return root + out.join("/");
}

// What a link in `file` points to: { web }, { file }, { unsupported } or null (a heading in the same document).
// Only web and mail links go to the system: other schemes could start programs.
export function linkTarget(url, file, windows) {
  if (/^(https?|mailto):/i.test(url)) return { web: url };
  if (/^file:\/\//i.test(url)) url = url.replace(/^file:\/\/(localhost)?/i, "").replace(/^\/([a-z]:)/i, "$1");
  else if (/^[a-z][a-z0-9+.-]+:/i.test(url)) return { unsupported: url };
  let path = url.replace(/[?#].*$/, "");
  if (!path) return null;
  try { path = decodeURIComponent(path); } catch {}
  const absolute = path.startsWith("/") || (windows && /^([a-z]:[\\/]|\\)/i.test(path));
  const target = clean(absolute ? path : `${dir(file)}/${path}`, windows);
  // Opening a network share can send the person's Windows credentials to that server.
  if (windows && target.startsWith("//") && !file.startsWith("//")) return { unsupported: target };
  return { file: target };
}

// YAML front matter would render as a rule and a heading: show it as a code block.
export const frontMatter = (text) =>
  text.replace(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?=\r?\n|$)/, (_m, yaml) => `\`\`\`yaml\n${yaml}\n\`\`\`\n`);
