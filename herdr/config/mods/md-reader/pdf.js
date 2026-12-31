// The PDF view of the reader: a scrolling column of page images, made by pdf.py as they come into view.
// Only pages near the view hold an image. (Not a virtual list: its rows cannot have clickable links.)
import { div, image } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, settings, window } from "herdr";

const GAP = 14, MARGIN = 24, MAX_WIDTH = 900;
const IMAGE_WIDTH = 1400; // pixels: sharp at 900 px on a 150% screen, about 11 MB of memory per page
const AHEAD = 2, BATCH = 4;
// pdf.py info prunes copies untouched for 7 days (left by crashed readers): an open reader says it's alive.
const TOUCH_EVERY = 60 * 60 * 1000;

function python(args) {
  const script = [`${appHome()}/mods/md-reader/pdf.py`, ...args.map(String)], timeout = 60000;
  return window()?.platform === "windows" ? exec("py", ["-3", "-X", "utf8", ...script], { timeout }) : exec("python3", script, { timeout });
}

async function helper(args) {
  const r = await python(args);
  if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || "The PDF helper failed");
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

export class PdfView {
  // follow(url, cx) opens a link; visible() says whether the tab is on screen.
  constructor(file, follow, visible) {
    this.file = file;
    this.follow = follow;
    this.visible = visible;
    this.copy = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.scroll = ScrollHandle.new();
    this.sizes = null; // [width, height] of each page, in points
    this.images = new Map(); // page -> { image, links }
    this.previous = new Map(); // the same before the file changed, shown until the new ones are ready
    this.failed = new Set();
    this.range = { start: 0, end: 1 };
    this.width = 0;
    this.stamp = null;
    this.gone = false;
    this.error = null;
  }

  start(cx) {
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.load(cx);
      let touched = Date.now();
      for (;;) {
        // Also while hidden: a tab can stay open in the background for weeks.
        if (Date.now() - touched > TOUCH_EVERY) { touched = Date.now(); python(["touch", this.copy]).catch(() => {}); }
        if (!this.visible()) { await cx.sleep(1000); continue; }
        // A helper that ends by itself within a minute, so none is left behind when the tab closes.
        const r = await helper(["wait", this.file, this.stamp ?? "none", 50]).catch(() => null);
        if (!r || r.error) await cx.sleep(5000);
        else if (r.changed) await this.load(cx);
      }
    });
    cx.timer.every(150, (cx) => { if (this.sizes && this.visible()) { this.look(cx); this.fill(cx); } });
  }

  close() {
    this.scroll.release();
    if (!checking()) python(["clean", this.copy]).catch(() => {});
  }

  async load(cx) {
    let r;
    try { r = await helper(["info", this.file]); }
    catch (e) { r = { stamp: this.stamp, error: `Cannot read this PDF (${e.message ?? e})` }; }
    this.stamp = r.stamp ?? null;
    this.gone = !r.stamp && !r.error;
    this.error = r.error ?? null;
    if (r.pages) {
      this.sizes = r.pages;
      this.previous = new Map([...this.previous, ...this.images]);
      this.images = new Map();
      this.failed = new Set();
    }
    cx.notify();
  }

  pageWidth() { return Math.min(MAX_WIDTH, Math.max(120, this.width - 2 * MARGIN)); }
  pageHeight(i) { return Math.round(this.pageWidth() * this.sizes[i][1] / this.sizes[i][0]); }

  // Which pages are on screen now; scrolling to others redraws.
  look(cx) {
    const top = this.scroll.offset().y, bottom = top + this.scroll.viewport_size().height;
    if (!this.width || bottom === top) return;
    let y = GAP, start = -1, end = 0;
    for (let i = 0; i < this.sizes.length && y < bottom; i++) {
      const next = y + this.pageHeight(i) + GAP;
      if (next > top && start < 0) start = i;
      end = i + 1;
      y = next;
    }
    start = Math.max(0, start);
    if (start === this.range.start && end === this.range.end) return;
    this.range = { start, end };
    cx.notify();
  }

  // Scrolling shows a page with the least movement: from the end, that puts its top at the top.
  goTo(page, cx) {
    if (page >= this.sizes.length) return;
    this.scroll.scroll_to_item(this.sizes.length - 1);
    cx.notify();
    cx.spawn(async (cx) => { await cx.sleep(60); this.scroll.scroll_to_item(page); cx.notify(); });
  }

  // Makes the images of the pages on screen, then of a few around them.
  fill(cx) {
    if (this.filling || this.gone || this.error) return;
    const { start, end } = this.range, wanted = [];
    for (let i = start; i < end; i++) wanted.push(i);
    for (let i = 0; i < AHEAD; i++) wanted.push(end + i, start - 1 - i);
    const pages = wanted.filter((i) => i >= 0 && i < this.sizes.length && !this.images.has(i) && !this.failed.has(i)).slice(0, BATCH);
    if (!pages.length) return;
    this.filling = true;
    const stamp = this.stamp;
    cx.spawn(async (cx) => {
      try {
        const r = await helper(["render", this.file, this.copy, stamp, IMAGE_WIDTH, pages.join(",")]);
        if (stamp !== this.stamp || r.changed) return; // the wait in start() loads the new version
        if (r.error) throw new Error(r.error);
        for (const [i, page] of Object.entries(r.pages)) { this.images.set(Number(i), page); this.previous.delete(Number(i)); }
      } catch { if (stamp === this.stamp) for (const i of pages) this.failed.add(i); }
      finally { this.filling = false; }
      cx.notify();
    });
  }

  page(i, width, t) {
    const height = this.pageHeight(i), near = i >= this.range.start - AHEAD && i < this.range.end + AHEAD;
    if (!near) return div().flex_none().h(height + GAP);
    const shown = this.images.get(i) ?? this.previous.get(i);
    const link = (l, n) => div().id(`pdf-link-${i}-${n}`).absolute().left(l.box[0] * width).top(l.box[1] * height)
      .w(l.box[2] * width).h(l.box[3] * height).cursor_pointer().hover((s) => s.bg(t.accent + "22"))
      .on_click((_e, cx) => (l.url ? this.follow(l.url, cx) : this.goTo(l.page, cx)));
    return h_flex().w_full().flex_none().h(height + GAP).justify_center().items_start().child(
      div().relative().w(width).h(height).flex_none().bg("#ffffff").border(1).border_color(t.border)
        .when(Boolean(shown), (el) => el.child(image(shown.image).w(width - 2).h(height - 2)).children(shown.links.map(link)))
        .when(!shown, (el) => el.child(div().p(16).text_color("#888888").child(this.failed.has(i) ? `Page ${i + 1} cannot be shown` : `Page ${i + 1}…`))));
  }

  body(t) {
    const width = this.pageWidth();
    return div().id("pdf-body").flex_1().min_h(0).w_full().bg(t.canvas)
      .on_size_change((size, cx) => { this.width = Math.round(size.width / settings().zoom); cx.notify(); })
      .when(this.width > 0, (el) => el.child(v_flex().id("pdf-pages").size_full().pt(GAP).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(this.sizes.map((_size, i) => this.page(i, width, t)))));
  }
}
