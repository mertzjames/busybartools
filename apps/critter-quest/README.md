# Critter Quest

Catch rainforest creatures that wander onto your bar, and fill your field journal

## Install

Download `io.github.mertzjames.critters-<version>.tgz` from this app's GitHub Release and upload it to your bar.
See [Installing apps](../../docs/INSTALLING.md).

## Develop

```bash
tools/check.sh critter-quest     # build + typecheck (+ tests/check.sh if present)
tools/deploy.sh critter-quest    # install and launch on the bar in .env
tools/release.sh critter-quest   # (maintainers, on main) tag a release; CI publishes it
```

Design notes and decisions: [docs/DECISIONS.md](docs/DECISIONS.md).
