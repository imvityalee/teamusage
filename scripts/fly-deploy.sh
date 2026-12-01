#!/bin/sh
# The one command that deploys the service. It stops unless the working tree is clean, runs the repository's own
# check and Fly's validation of fly.toml, then deploys the app fly.toml names. It takes no arguments, so nothing can
# change what is deployed. `--ha=false` keeps Fly from creating a second machine; `--local-only` builds with this
# machine's Docker, which keeps Fly from creating a builder app. Run it anywhere in a checkout of `main`.
set -eu

if [ "$#" -ne 0 ]; then
  echo "fly-deploy: takes no arguments" >&2
  exit 2
fi

cd "$(dirname "$0")/.."

if [ -n "$(git status --short)" ]; then
  echo "fly-deploy: the working tree is not clean; commit or stash the changes first" >&2
  exit 1
fi

node scripts/check-deploy.mjs
fly config validate -c fly.toml
fly deploy --ha=false --local-only
