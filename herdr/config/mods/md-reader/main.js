// A read-only reader of Markdown and PDF (pdf.js) files, opened as a tab by the Files panel (files-mascots).
// Props: { file, on }: an absolute path, and the machine it's on (null: this one).
// Follows changes on disk. "md-reader.toggle" (keys.json) switches between the readable and the raw view.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { props, theme, settings, home, exec, notify, readTextFile, spaces, window, nextCommand } from "herdr";
import { frontMatter, isPdf, isReadable, linkTarget } from "./paths.js";
import { PdfView } from "./pdf.js";
import { fileId, isWindows, openReader, readerPanes } from "./open.js";

const POLL = 1500, POLL_REMOTE = 5000;
const psq = (s) => `'${String(s).replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;
const warn = (title, body) => notify({ title, body, level: "warning" });

function openWeb(url) {
  const opened = isWindows() ? exec("rundll32", ["url.dll,FileProtocolHandler", url])
    : exec("sh", ["-c", 'command -v xdg-open >/dev/null && exec xdg-open "$1" || exec open "$1"', "sh", url]);
  opened.catch((e) => warn("Cannot open the link", String(e)));
}

export default class MdReader extends View {
  init(_props, cx) {
    this.file = props()?.file ?? null;
    this.on = props()?.on ?? null;
    this.text = null; // as last read; kept when the file goes away
    this.readable = "";
    this.raw = false;
    this.code = null; // the raw view's EditorState, made when first shown
    this.gone = false;
    this.error = null;
    this.pdf = null;
    if (!this.file) return;
    if (isPdf(this.file)) {
      if (this.on) { this.error = "PDF files on another machine cannot be shown"; return; }
      this.pdf = new PdfView(this.file, (url, cx) => this.follow(url, cx), () => this.visible());
      this.pdf.start(cx);
      return;
    }
    cx.spawn(async (cx) => this.load(cx));
    // The file itself is polled: watching its folder would watch everything below it (a home folder, node_modules).
    cx.timer.every(this.on ? POLL_REMOTE : POLL, (cx) => { if (this.visible()) cx.spawn(async (cx) => this.load(cx)); });
    cx.spawn(async (cx) => { for (;;) if (await nextCommand() === "toggle") this.toggle(cx); });
  }

  close() { this.code?.release(); this.pdf?.close(); }

  visible() {
    if (window()?.visible === false) return false;
    const mine = readerPanes(fileId(this.file, this.on));
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active);
    return !mine.length || mine.some((p) => p.tab === tab?.id);
  }

  async load(cx) {
    if (this.loading) return;
    this.loading = true;
    let text = null, error = null;
    try { text = await readTextFile(this.file, { on: this.on }); }
    catch { error = "Cannot read this file (larger than 1 MB, not text, or unavailable)"; }
    this.loading = false;
    const gone = text === null && !error;
    if (gone === this.gone && error === this.error && (text === null || text === this.text)) return;
    this.gone = gone;
    this.error = error;
    if (text !== null && text !== this.text) {
      this.text = text;
      this.readable = frontMatter(text);
      this.code?.set_value(text);
    }
    cx.notify();
  }

  toggle(cx) {
    if (this.text === null) return;
    this.raw = !this.raw;
    if (this.raw && !this.code) this.code = this.editor();
    cx.notify();
  }

  editor() {
    const t = theme();
    return EditorState.new({
      language: "markdown", value: this.text, readonly: true, soft_wrap: true, folding: false,
      font_family: settings().font_family, font_size: 13,
      syntax: { heading: t.ansi4, strong: t.foreground, code: t.ansi2, quote: t.dim, list: t.ansi5, link: t.ansi6,
        keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6, punctuation: t.muted },
    });
  }

  follow(url, cx) {
    const target = linkTarget(url, this.file, isWindows() && !this.on);
    if (!target) return;
    if (target.web) return openWeb(target.web);
    if (target.unsupported) return warn("Link not opened", target.unsupported);
    if (!isReadable(target.file)) return warn("Not a Markdown or PDF file", target.file);
    cx.spawn(async (cx) => {
      const found = await readTextFile(target.file, { on: this.on }).catch(() => ""); // unreadable: the reader says why
      if (found === null) warn("File not found", target.file);
      else openReader(target.file, this.on, cx);
    });
  }

  async vscode() {
    // Start-Process: a VS Code started directly would keep exec waiting until it's closed.
    try {
      const r = isWindows()
        ? await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; Start-Process code -ArgumentList " + psq(`"${this.file.replace(/\//g, "\\")}"`)])
        : await exec("code", [this.file]);
      if (r.code !== 0) warn("Cannot open VS Code", r.stderr);
    } catch (e) { warn("Cannot open VS Code", String(e)); }
  }

  body(t) {
    const from = this.pdf ?? this;
    if (this.pdf?.sizes) return this.pdf.body(t);
    if (this.text === null) return div().flex_1().p(18).text_color(t.dim)
      .child(!this.file ? "Click a .md or .pdf file in the Files panel to read it here." : from.error ?? (from.gone ? "This file is no longer available" : "Loading…"));
    if (this.raw && this.code) return div().flex_1().min_h(0).child(Editor.new(this.code).size_full());
    if (!this.text.trim()) return div().flex_1().p(18).text_color(t.dim).child("This file is empty");
    return h_flex().flex_1().min_h(0).justify_center().child(div().h_full().w_full().max_w(900).px(28).py(18).child(
      TextView.markdown(`md-${this.file}`, this.readable).size_full().scrollable(true).selectable(true).text_size(14.5)
        .on_link_click((url, cx) => this.follow(url, cx))));
  }

  render() {
    const t = theme(), h = home().replace(/\\/g, "/");
    const path = this.file?.startsWith(h + "/") ? "~" + this.file.slice(h.length) : this.file ?? "";
    const button = (id, label, tip, action) => div().id(id).h(26).px(10).flex_none().flex().items_center().rounded(6).text_size(12)
      .bg(t.raised).border(1).border_color(t.border).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(tip).on_click(action).child(label);
    const from = this.pdf ?? this, loaded = this.pdf ? this.pdf.sizes !== null : this.text !== null;
    const notice = loaded && (from.gone ? "This file was deleted. Showing its last contents." : from.error);
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(40).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(this.on ? `${this.on}: ${path}` : path))
        .when(this.text !== null, (el) => el.child(button("md-mode", this.raw ? "Readable" : "Raw",
          this.raw ? "Show the formatted document" : "Show the Markdown source", (_e, cx) => this.toggle(cx))))
        .when(Boolean(this.file && !this.on), (el) => el.child(button("md-vscode", "VS Code", "Open this file in VS Code", () => { this.vscode(); }))))
      .when(Boolean(notice), (el) => el.child(div().flex_none().px(14).py(6).bg(t.blocked + "22").text_size(12).text_color(t.blocked).child(notice || "")))
      .child(this.body(t));
  }
}
