#!/usr/bin/env bash
# Enforces the "don't pipe e2e output through head/tail/grep" rule in react/test/AGENTS.md.
set -euo pipefail

cmd=$(jq -r '.tool_input.command // ""')

case "$cmd" in
  *test:e2e*|*run-e2e-tests*) ;;
  *) exit 0 ;;
esac

filters='\|[[:space:]&]*(sudo[[:space:]]+)?([^[:space:]|]*/)?(grep|egrep|fgrep|rg|ag|ack|head|tail|sed|awk)\b'

# Only a pipe in the e2e run's own pipeline counts, not one in a later `;`/`&&`/`||` command.
# Separators inside `(...)`/`{...}` don't split, so `(run; echo $?) | tail` stays one pipeline.
pipelines=$(printf '%s' "$cmd" | perl -0777 -ne '
  s/\\\n/ /g;
  s/(?<!\|)\|[ \t]*\n/| /g;
  my $depth = 0;
  while (/\G(&&|\|\||;|\n|.)/gs) {
    my $token = $1;
    if ($token eq "(" || $token eq "{") { $depth++ }
    elsif ($token eq ")" || $token eq "}") { $depth-- if $depth }
    elsif ($token =~ /^(&&|\|\||;|\n)$/) { $token = $depth ? " " : "\n" }
    print $token;
  }')
if grep -E 'test:e2e|run-e2e-tests' <<<"$pipelines" | grep -Eq "$filters"; then
  jq -nc '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "Blocked: this pipes e2e test output through a filter. Runs take minutes and a run you truncate is a run you have to do again. Redirect to a file and grep the file instead: `<cmd> > /tmp/e2e.log 2>&1`, then `grep -n failed /tmp/e2e.log`. The whole run stays on disk, so narrowing down costs nothing. See react/test/AGENTS.md."
    }
  }'
fi
