#!/usr/bin/env sh
# Points the agent to cxm-commitments once per session, when a tool call carries reservation code or data.
export LC_ALL=C
payload="$(grep -Ei 'reserved[-_ ]?[a-z_-]{0,20}(instance|node)|normali[sz]ed[-_ ]?units?|normali[sz]ation[-_ ]?(size[-_ ]?)?factor' 2>/dev/null)" || exit 0
# The common fields come before the tool's own data, which can carry the same names.
common="${payload%%\"tool_input\":*}"
field() { case "$common" in *"\"$1\":\""*) rest="${common#*"\"$1\":\""}"; printf '%s' "${rest%%\"*}" ;; esac; }
session="$(field session_id)"
# The session id goes into a path: exit unless it has only letters, digits, _ and -.
case "$session" in '' | *[!A-Za-z0-9_-]*) exit 0 ;; esac
# Skip subagents: only the main agent acts on the nudge.
[ -z "$(field agent_id)" ] || exit 0
# mkdir is atomic: only the first call in a session prints.
mkdir "${TMPDIR:-/tmp}/cxm-commitments-$session" 2>/dev/null || exit 0
printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"CloudExMachina: this code or data handles reserved capacity. Before you change how offers are compared, sized or ordered, open the cxm-commitments skill and follow \"Check the offers and the quantity\". It needs no login. Before you choose the fix, name the offer each line is priced and sized on and the offer the code orders; where they differ, that is the defect to fix, in whichever layer it sits, and the reported error is one symptom of it."}}'
