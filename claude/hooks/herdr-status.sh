#!/bin/sh
# Reports Claude Code's state to the Herdr app (OSC 7501) so it shows up as an agent.
# Does nothing outside a Herdr terminal.
[ -n "$HC_TERMINAL_ID" ] || exit 0
# On Linux the herdr-claude-status service reports from Claude's own state: stay quiet while it runs.
pidfile="$HOME/.local/state/herdr-claude-status.pid"
[ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null && exit 0
input=$(cat)
event=$(printf '%s' "$input" | jq -r '.hook_event_name // empty')
case "$event" in
  SessionStart) report="state=idle" ;;
  UserPromptSubmit|PreToolUse|PostToolUse) report="state=working" ;;
  Stop) report="state=done" ;;
  Notification)
    case "$(printf '%s' "$input" | jq -r '.notification_type // empty')" in
      permission_prompt) report="state=blocked:kind=permission" ;;
      elicitation_dialog) report="state=blocked:kind=question" ;;
      idle_prompt) report="state=idle" ;;
      *) exit 0 ;;
    esac ;;
  *) exit 0 ;;
esac
pid=$PPID
while [ "${pid:-0}" -gt 1 ]; do
  tty=$(ps -o tty= -p "$pid" | tr -d ' ')
  case "$tty" in pts/*|ttys*) printf '\033]7501;%s:app=claude\007' "$report" > "/dev/$tty"; exit 0 ;; esac
  pid=$(ps -o ppid= -p "$pid" | tr -d ' ')
done
exit 0
