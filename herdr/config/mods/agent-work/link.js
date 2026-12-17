// Ctrl-click on the Claude statusline's ⑂N / PR N (OSC 8 links herdr-agent://<kind>/<session>):
// worktrees open this mod's window, PRs open the PR window (mod "mr"), both for that agent's session.
import { openOverlay } from "herdr";

export function handleLink({ link }) {
  const m = /^herdr-agent:\/\/(worktrees|mrs)\/([\w-]+)/.exec(link.url ?? link.raw ?? "");
  if (!m) return "pass";
  const [, kind, session] = m;
  if (kind === "mrs") openOverlay({ mod: "mr", kind: "window", key: "mr", width: 440, height: 520, props: { session } });
  else openOverlay({ mod: "agent-work", kind: "window", key: "agent-work", width: 480, height: 420, props: { session } });
  return "handled";
}
