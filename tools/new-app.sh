#!/usr/bin/env bash
# Scaffold a new app in the collection layout (see docs/DEVELOPMENT.md#adding-a-new-app).
#
#   tools/new-app.sh <folder> --id <app.id> --name "<Display Name>" --description "<one line>" [--author "<name>"]
#   tools/new-app.sh fireplace --id io.github.mertzjames.fireplace --name "Fireplace" --description "Crackling fire loop"
#
# Creates apps/<folder>/ with:
#   app/              official BUSY JS app scaffold (@busy-app/create-app), dependencies installed
#   README.md         app page stub
#   docs/DECISIONS.md decision log stub
#   AGENTS.md         app-specific notes for AI coding agents (CLAUDE.md imports it)
set -euo pipefail
. "$(dirname "$0")/lib.sh"

folder="${1:-}"; shift || true
id=""; name=""; desc=""; author="busybartools contributors"
while [ $# -gt 0 ]; do
  case "$1" in
    --id) id="$2"; shift 2 ;;
    --name) name="$2"; shift 2 ;;
    --description) desc="$2"; shift 2 ;;
    --author) author="$2"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
if [ -z "$folder" ] || [ -z "$id" ] || [ -z "$name" ] || [ -z "$desc" ]; then
  sed -n 2,10p "$0"; exit 2
fi
[[ "$folder" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "folder: lowercase letters, digits and dashes" >&2; exit 2; }
# The BUSY Apps Catalog's rule (lowercase, at least two dots) and busy-cli's 32-character cap (docs/DECISIONS.md R12).
[[ "$id" =~ ^[a-z0-9_-]+(\.[a-z0-9_-]+){2,}$ && ${#id} -le 32 ]] || {
  echo "id: lowercase a-z 0-9 _ - parts joined by at least two dots, up to 32 chars (io.github.<user>.<app>)" >&2; exit 2; }
dest="$REPO_ROOT/apps/$folder"
[ -e "$dest" ] && { echo "$dest already exists" >&2; exit 1; }
mkdir -p "$dest/docs"

echo "==> Scaffolding $id into apps/$folder/app (Node 24)"
# Run the scaffolder directly with real arguments (no shell string), so names like "New Year's Eve" work.
(cd "$dest" && npx -y -p node@24 -p @busy-app/create-app@0.5.0 busy-create-app app --id "$id" --name "$name" \
   --description "$desc" --author "$author" --api-version 27.12.0 --no-git --no-install </dev/null)
rm -f "$dest/app/.gitignore" "$dest/app/AGENTS.md"   # the repo-level .gitignore and AGENTS.md cover these
rm -rf "$dest/app/.github"                           # CI/release workflows live at the repo level, not per app
rm -f "$dest/app/README.md"                          # the app README lives at apps/<folder>/README.md
rm -f "$dest/app/shared/datetime.ts"                 # uses JS Date local time; use @shared/vendor/busybar/walltime.ts instead
# create-app 0.5.0 targets busy-lib 0.21. Move it to busy-lib 1.x and the kit's device client (docs/DECISIONS.md R14).
perl -pi -e 's{"\@busy-app/busy-lib": "[^"]*"}{"\@busy-app/busy-lib": "^1.0.1"}' "$dest/app/package.json"
perl -pi -e 's/\bdevice\.DisplayDraw\(/device.displayDraw(/g' "$dest/app/src/main.ts"
cat > "$dest/app/shared/device.ts" <<'DEVICE_EOF'
import { createDevice } from "./vendor/busybar/device.ts";

/** The bar this app runs on (busy-lib's BusyBarAppClient; see vendor/busybar/device.ts). */
export const device = createDevice(__BUSY_ADDR__);
DEVICE_EOF
(cd "$dest/app" && node24 "npm install --no-fund --no-audit")
"$REPO_ROOT/tools/vendor-kit.sh" "$folder"            # lib/ts/busybar -> app/shared/vendor/busybar

cat > "$dest/README.md" <<EOF
# $name

$desc

## Install

Download \`$id-<version>.tgz\` from this app's GitHub Release and upload it to your bar.
See [Installing apps](../../docs/INSTALLING.md).

## Develop

\`\`\`bash
tools/check.sh $folder     # build + typecheck (+ tests/check.sh if present)
tools/deploy.sh $folder    # install and launch on the bar in .env
tools/release.sh $folder   # (maintainers, on main) tag a release; CI publishes it
\`\`\`

Design notes and decisions: [docs/DECISIONS.md](docs/DECISIONS.md).
EOF
cat > "$dest/docs/DECISIONS.md" <<EOF
# Decision log — $name

What was decided, why, and what else was considered. Newest at the bottom.

---

## D1 — <first decision>
*$(date +%Y-%m-%d)*

**Decision:**

**Why:**
EOF
cat > "$dest/AGENTS.md" <<AGENTS_EOF
# AGENTS.md — $name

App-specific rules for AI coding agents. The repo-wide rules in [/AGENTS.md](../../AGENTS.md) still apply.

- **What it does:** $desc
- **Entry point:** \`app/src/main.ts\`. Put helpers and generated data in \`app/shared/\`, never in \`app/src/\`.
- **Build and test:** \`tools/check.sh $folder\` from the repo root.
- **Invariants:** <list what must stay true: frame rate, which files are generated, timings, ...>
- **Decisions:** read [docs/DECISIONS.md](docs/DECISIONS.md) before changing deliberate choices.
AGENTS_EOF
printf '# CLAUDE.md — %s\n\nApp-specific instructions for Claude Code (the repo-root CLAUDE.md and AGENTS.md also apply):\n\n@AGENTS.md\n' \
  "$name" > "$dest/CLAUDE.md"
echo "==> Created apps/$folder. Next: edit app/src/main.ts, then tools/deploy.sh $folder"
echo "    Add a row for it to the Apps table in README.md."
