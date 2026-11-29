#!/bin/sh
# The hosted image's command: the server runs under Litestream, which copies its database to the bucket.
set -eu

for name in TEAMUSAGE_BACKUP_BUCKET TEAMUSAGE_BACKUP_ENDPOINT TEAMUSAGE_BACKUP_ACCESS_KEY_ID TEAMUSAGE_BACKUP_SECRET_ACCESS_KEY; do
  if [ -z "$(printenv "$name" || true)" ]; then
    echo "start.sh: $name is not set; the database cannot be copied without it" >&2
    exit 1
  fi
done

# A fresh volume holds no database, so it is restored from the copy when the copy holds one; the server then starts
# on the copied data. A volume that has the file keeps it, and with no copy the server creates an empty database.
litestream restore -config "$TEAMUSAGE_LITESTREAM_CONFIG" -if-db-not-exists -if-replica-exists "$TEAMUSAGE_DATA_DIR/teamusage.sqlite"
exec litestream replicate -config "$TEAMUSAGE_LITESTREAM_CONFIG" -exec "node dist/main.js"
