// MR panel. With an agent focused (or props.session, from the statusline's MR N link): the MRs that agent
// opened, in any repo (~/.local/bin/herdr-agent-work); click one for its details. Otherwise the GitLab
// merge request of the focused folder's branch: pipeline, approvals, open threads, mergeability.
// Read-only: it never approves, comments or merges. Uses glab; refreshes every 2 minutes while shown.
// A panel of the right column, or a floating window where the layout has none.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, agents, focused, exec, home, theme, layout, props, closeOverlay, run } from "herdr";

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  const agent = props()?.session ? null : agents().find(a => a.address === f?.terminal && !a.address.includes("/"));
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on, session: props()?.session ?? null, agent: agent?.address ?? null };
}
const key = () => JSON.stringify(location());

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const PIPELINE = {
  success: ["✓ Passed", "ok"], failed: ["✗ Failed", "blocked"], running: ["⟳ Running", "working"],
  pending: ["… Pending", "working"], created: ["… Created", "working"], canceled: ["Canceled", "dim"],
  skipped: ["Skipped", "dim"], manual: ["Waiting for a manual job", "working"],
};
const MERGE = {
  mergeable: ["Ready to merge", "ok"], not_approved: ["Needs approval", "blocked"],
  discussions_not_resolved: ["Blocking threads open", "blocked"], ci_still_running: ["Waiting for the pipeline", "working"],
  ci_must_pass: ["Pipeline must pass", "blocked"], conflict: ["Has conflicts", "blocked"], broken_status: ["Has conflicts", "blocked"],
  need_rebase: ["Needs a rebase", "blocked"], draft_status: ["Draft", "dim"], blocked_status: ["Blocked by another MR", "blocked"],
  checking: ["Checking…", "dim"], unchecked: ["Checking…", "dim"], not_open: ["Not open", "dim"],
};

function ago(ms) {
  const m = Math.floor(ms / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}

// The app started from the desktop menu doesn't see shell-only PATH entries (Homebrew): look there too.
const WHERE = 'for p in glab /home/linuxbrew/.linuxbrew/bin/glab "$HOME/.linuxbrew/bin/glab" /opt/homebrew/bin/glab /usr/local/bin/glab "$HOME/.local/bin/glab"; do command -v "$p" && exit 0; done; exit 1';
let glabPath = null;
async function glab() {
  if (!glabPath) {
    const r = await exec("sh", ["-c", WHERE]).catch(() => null);
    if (r?.code !== 0) throw new Error("glab not found");
    glabPath = r.stdout.trim().split("\n")[0];
  }
  return glabPath;
}

async function json(cmd, args, cwd) {
  const r = await exec(cmd, args, { cwd, timeout: 30000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").filter(Boolean).pop() || "failed");
  return JSON.parse(r.stdout);
}

// GitLab API for the folder's repo (:id), or for any project by its MR URL.
function api(cwd, url) {
  if (!url) return async (path) => json(await glab(), ["api", `projects/:id/${path}`], cwd);
  const m = /^https?:\/\/([^/]+)\/(.+?)\/-\/merge_requests\//.exec(url);
  return async (path) => json(await glab(), ["api", "--hostname", m[1], `projects/${encodeURIComponent(m[2])}/${path}`]);
}

// The detail rows of one MR, from GitLab's MR object.
async function details(mr, call) {
  const pipe = mr.head_pipeline;
  const [approvals, discussions, failed] = await Promise.all([
    call(`merge_requests/${mr.iid}/approvals`).catch(() => null),
    call(`merge_requests/${mr.iid}/discussions?per_page=100`).catch(() => null),
    pipe?.status === "failed" ? call(`pipelines/${pipe.id}/jobs?scope[]=failed&per_page=20`).catch(() => []) : [],
  ]);
  const open = discussions?.filter(d => {
    const notes = d.notes.filter(n => n.resolvable);
    return notes.length && !notes.every(n => n.resolved);
  }).length;
  return {
    branch: mr.source_branch, iid: mr.iid, title: mr.title, url: mr.web_url, state: mr.state, draft: mr.draft, target: mr.target_branch,
    pipeline: pipe?.status ?? null, failed: failed.map(j => j.name),
    approvedBy: approvals?.approved_by?.map(a => a.user.name) ?? null, left: approvals?.approvals_left ?? null,
    open: open ?? null, merge: mr.detailed_merge_status,
  };
}

export default class MR extends View {
  init(_props, cx) {
    this.floating = Boolean(props()?.overlay);
    this.data = null;
    this.refresh(cx);
    cx.timer.every(120000, (cx) => { if (this.visible()) this.refresh(cx); });
    cx.timer.every(60000, (cx) => { if (this.visible()) cx.notify(); });
  }

  visible() {
    if (this.floating) return true;
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    return Boolean(panel && !panel.hidden && body?.active === "mr");
  }

  // The focused agent's MRs (any repo), each with its GitLab state; this.pick shows one in detail.
  refreshAgent(cx, who, context) {
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let list, note = null;
      try {
        const r = await exec(`${home()}/.local/bin/herdr-agent-work`, ["summary", ...who], { timeout: 20000 });
        const work = JSON.parse(r.stdout);
        if (work.error) throw new Error(work.error);
        list = await Promise.all(work.mrs.map(async (m) => {
          const call = api(null, m.url);
          const mr = await call(`merge_requests/${m.iid}`).catch(() => null);
          return { ...m, title: mr?.title ?? m.url, mr, call };
        }));
        if (!list.length) note = `${work.title ?? "This agent"} hasn't opened any MR`;
      } catch (e) {
        note = /glab not found/.test(String(e)) ? "glab not found (install it, or log in with glab auth login)" : `Could not read the agent's MRs: ${e.message ?? e}`;
      }
      if (this.context !== context) return;
      this.list = list ?? [];
      this.data = note ? { note } : this.pick != null && this.list[this.pick]?.mr ? await details(this.list[this.pick].mr, this.list[this.pick].call).catch(() => null) : null;
      if (this.context !== context) return;
      this.at = Date.now();
      this.loading = false;
      cx.notify();
    });
  }

  choose(cx, i) {
    this.pick = i;
    this.data = null;
    const item = this.list[i], context = this.context;
    if (!item?.mr) { this.data = { note: "Could not read this MR from GitLab" }; cx.notify(); return; }
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const data = await details(item.mr, item.call).catch((e) => ({ note: `Could not read the MR: ${e.message ?? e}` }));
      if (this.context !== context || this.pick !== i) return;
      this.data = data;
      this.loading = false;
      cx.notify();
    });
  }

  refresh(cx) {
    const { cwd, on, session, agent } = location(), context = key();
    if (this.context !== context) { this.pick = null; this.list = null; }
    this.context = context;
    if (session || agent) { this.refreshAgent(cx, session ? ["--session", session] : ["--terminal", agent], context); return; }
    this.list = null;
    if (!cwd) { this.data = { note: "No folder" }; cx.notify(); return; }
    if (on) { this.data = { note: "MRs of spaces on other machines aren't shown" }; cx.notify(); return; }
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let data;
      try {
        const branch = (await exec("git", ["-C", cwd, "branch", "--show-current"])).stdout.trim();
        if (!branch) data = { note: "Not on a git branch" };
        else {
          let mr = null;
          try { mr = await json(await glab(), ["mr", "view", branch, "-F", "json"], cwd); }
          catch (e) { if (!/no open merge request/i.test(e.message)) throw e; }
          if (!mr) data = { note: `No open MR for ${branch}`, branch };
          else data = await details(mr, api(cwd));
        }
      } catch (e) {
        data = { note: /glab not found/.test(String(e)) ? "glab not found (install it, or log in with glab auth login)" : `Could not read the MR: ${e.message ?? e}` };
      }
      if (this.context !== context) return;
      this.data = data;
      this.at = Date.now();
      this.loading = false;
      cx.notify();
    });
  }

  close() {
    if (this.floating) closeOverlay(props().overlay);
    else run("layout.hide", { id: "panel" });
  }

  render(cx) {
    const shown = this.visible();
    if (shown && (key() !== this.context || (!this.wasShown && Date.now() - (this.at ?? 0) > 30000))) this.refresh(cx);
    this.wasShown = shown;
    const t = { ...theme(), ok: theme().ansi2 }, d = this.data;
    const button = (id, label, action) => div().id(id).h(24).min_w(24).px(6).flex().flex_none().items_center().justify_center().rounded(6)
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
    const row = (label, value, color) => h_flex().py(7).gap(12).items_start().border_b(1).border_color(t.border)
      .child(div().w(84).flex_none().text_color(t.dim).child(label))
      .child(div().flex_1().min_w(0).text_color(color ?? t.foreground).child(value));
    const pipe = d?.pipeline ? PIPELINE[d.pipeline] ?? [d.pipeline, "dim"] : ["No pipeline", "dim"];
    const merge = d?.state && d.state !== "opened" ? [d.state === "merged" ? "Merged" : "Closed", "dim"] : MERGE[d?.merge] ?? [d?.merge ?? "", "dim"];
    const approvals = d?.approvedBy == null ? ["Unknown", "dim"]
      : d.approvedBy.length ? [`Approved by ${d.approvedBy.join(", ")}`, "ok"]
      : [d.left ? `None yet · ${d.left} needed` : "None yet", "dim"];
    const threads = d?.open == null ? ["Unknown", "dim"] : d.open ? [`${d.open} open`, "blocked"] : ["All resolved", "ok"];

    return v_flex()
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .rounded(this.floating ? 0 : 10)
      .when(!this.floating, (el) => el.border_1().border_color(t.border))
      .child(h_flex().h(42).px(14).gap(6).flex_none().items_center().border_b(1).border_color(t.border)
        .when(this.list && this.pick != null, (el) => el.child(button("mr-back", "←", (_e, cx) => { this.pick = null; this.data = null; cx.notify(); })))
        .child(div().font_semibold().child(this.list ? "Agent MRs" : "MR"))
        .child(div().flex_1().text_right().text_size(11.5).text_color(t.dim).child(this.loading ? "Updating…" : this.at ? ago(Date.now() - this.at) : ""))
        .child(button("mr-refresh", "↻", (_e, cx) => this.refresh(cx)))
        .child(button("mr-close", "×", () => this.close())))
      .child(this.list && this.list.length && this.pick == null
        ? v_flex().id("mr-list").flex_1().min_h(0).overflow_y_scrollbar().px(14).py(12).gap(8).children(this.list.map((m, i) => {
          const state = !m.mr ? ["?", "dim"] : m.mr.state !== "opened" ? [m.mr.state === "merged" ? "Merged" : "Closed", "dim"]
            : m.mr.draft ? ["Draft", "dim"] : PIPELINE[m.mr.head_pipeline?.status] ?? ["Open", "ok"];
          return v_flex().id(`mr-item-${i}`).gap(4).p(10).rounded(8).bg(t.surface).border(1).border_color(t.border).cursor_pointer()
            .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => this.choose(cx, i))
            .child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim)
              .child(`${m.repo} !${m.iid}`).child(div().flex_1()).child(div().text_color(t[state[1]]).child(state[0])))
            .child(div().text_size(13.5).font_semibold().child(m.title))
            .when(Boolean(m.mr), (el) => el.child(div().text_size(11.5).text_color(t.muted).truncate().child(`${m.mr.source_branch} → ${m.mr.target_branch}`)));
        }))
        : !d || d.note
        ? div().p(16).text_color(t.dim).child(d?.note ?? "Loading…")
        : v_flex().id("mr-body").flex_1().min_h(0).overflow_y_scrollbar().px(14).py(12).gap(10)
          .child(v_flex().id("mr-card").gap(4).p(10).rounded(8).bg(t.surface).border(1).border_color(t.border).cursor_pointer()
            .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() => exec("xdg-open", [d.url]))
            .child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim)
              .child(`!${d.iid}`).when(d.draft, (el) => el.child(div().px(5).rounded(4).bg(t.raised).child("Draft")))
              .child(div().flex_1()).child("open in browser ↗"))
            .child(div().text_size(14).font_semibold().child(d.title)))
          .child(v_flex()
            .child(row("Pipeline", pipe[0] + (d.failed.length ? ` · ${d.failed.join(", ")}` : ""), t[pipe[1]]))
            .child(row("Approvals", approvals[0], t[approvals[1]]))
            .child(row("Threads", threads[0], t[threads[1]]))
            .child(row("Merge", merge[0], t[merge[1]]))
            .child(row("Branch", `${d.branch} → ${d.target}`, t.muted))));
  }
}
