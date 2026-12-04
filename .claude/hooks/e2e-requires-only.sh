#!/usr/bin/env bash
# Rejects e2e runs over files that don't narrow themselves with `.only`, unless ALLOW_WHOLE_E2E_FILE=1 is in the command.
set -euo pipefail

input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
cwd=$(jq -r '.cwd // ""' <<<"$input")

# Follow `cd`s before the e2e run, since agents in worktrees cd there in the same command as the run.
while read -r dir; do
  dir=${dir/#\~/$HOME}
  [[ $dir == /* ]] || dir="$cwd/$dir"
  cwd=$dir
done < <(perl -0777 -pe 's/(test:e2e|run-e2e-tests).*//s' <<<"$cmd" | perl -nle 'print $2 while /(^|[;&|(])\s*cd\s+["\x27]?([^;&|)"\x27\s]+)/g')

case "$cmd" in
  *ALLOW_WHOLE_E2E_FILE=1*) exit 0 ;;
  *test:e2e*|*run-e2e-tests*) ;;
  *) exit 0 ;;
esac

whole_files=()
while read -r pattern; do
  for base in "$cwd" "$cwd/react" "${CLAUDE_PROJECT_DIR:-}/react"; do
    found=0
    for file in "$base"/$pattern; do
      [[ -f "$file" ]] || continue
      found=1
      # Wrappers like mapper-edit-text-boxes-mobile.test.ts keep their tests in a module they import.
      sources=("$file")
      while read -r module; do
        [[ -f "$(dirname "$file")/$module.ts" ]] && sources+=("$(dirname "$file")/$module.ts")
      done < <(grep -oE "from '\./[^']+'" "$file" | sed -E "s/^from '(.*)'$/\1/")
      grep -Eq '\.only\b' "${sources[@]}" || whole_files+=("${file#"$base"/}")
    done
    if (( found )); then break; fi
  done
done < <(tr -d "'\"" <<<"$cmd" | grep -oE -- '--test=[^[:space:];&|)<>]+' | sed 's/^--test=//')

if (( ${#whole_files[@]} )); then
  jq -nc --arg files "${whole_files[*]}" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: ("Blocked: this runs every test in files with no `test.only`: " + $files + ". E2e runs take minutes; add `test.only` to the tests you care about (e.g. the ones that failed last time) and rerun. This hook reads the files before your command runs, so add `test.only` in a separate command from the e2e run. If you genuinely need the whole file, such as a first run of a new file or because the user asked, prefix the command with `ALLOW_WHOLE_E2E_FILE=1`.")
    }
  }'
fi
