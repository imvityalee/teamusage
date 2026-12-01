#!/bin/sh
# The one command that deploys the service. It stops unless the working tree is clean, runs the repository's own
# check and Fly's validation of fly.toml, then deploys the app fly.toml names. It takes no arguments and names the
# config and the app itself, and drops FLY_APP, which flyctl would read ahead of fly.toml, so nothing in the
# environment or on the command line can change what is deployed. `--ha=false` keeps Fly from creating a second
# machine; `--local-only` builds with this machine's Docker, which keeps Fly from creating a builder app.
set -eu

if [ "$#" -ne 0 ]; then
  echo "fly-deploy: takes no arguments" >&2
  exit 2
fi

cd "$(dirname "$0")/.."

unset FLY_APP

changes=$(git status --porcelain) || {
  echo "fly-deploy: git could not read the working tree" >&2
  exit 1
}
if [ -n "$changes" ]; then
  echo "fly-deploy: the working tree is not clean; commit or stash the changes first" >&2
  exit 1
fi

app=$(sed -n 's/^app = "\([^"]*\)"$/\1/p' fly.toml | head -n 1)
if [ -z "$app" ]; then
  echo "fly-deploy: fly.toml names no app" >&2
  exit 1
fi

node scripts/check-deploy.mjs
fly config validate -c fly.toml
fly deploy -c fly.toml -a "$app" --ha=false --local-only
