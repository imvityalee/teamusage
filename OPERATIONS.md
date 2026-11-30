# Running the hosted service

This is for whoever runs teamusage as a public service on Fly.io, possibly without the laptop it was set up from.
It reads top to bottom: what the service is made of, how to deploy, how the copy outside the machine works, how
to restore, and the rules never to break. A self-hosted server does not need any of it: see
[SELF-HOSTING.md](SELF-HOSTING.md).

A command marked "not yet run" is not part of the rehearsal or the launch; the others are. A figure
shown as "measured: —" is filled in from the rehearsal on a throwaway Fly app. No secret value, account id, team
code or token belongs in this file or in the repository.

## What runs

One Fly app, `teamusage`, in Frankfurt (`fra`): one machine, one volume mounted at `/data`, and a bucket on
Cloudflare R2 (European Union jurisdiction) that holds the copy. The machine runs the `hosted` stage of
`packages/server/Dockerfile`. Its command, `packages/server/hosted/start.sh`, restores the database from the bucket
when the volume is empty, then starts the server under Litestream, which copies the database to the bucket
continuously. The public address is `https://teamusage.dev`; it is written once as `HOSTED_SERVER_URL` in
`packages/shared/src/hosted.ts`.

### Settings in `fly.toml`

`fly.toml` is committed and public. `node scripts/check-deploy.mjs` holds it to the code.

| Setting | Value | Why |
|---|---|---|
| `app` | `teamusage` | the app's name on Fly; only `teamusage.fly.dev` shows it |
| `primary_region` | `fra` | Frankfurt, as the landing page and the privacy page say |
| `[build] dockerfile`, `build-target` | `packages/server/Dockerfile`, `hosted` | the stage with Litestream |
| `[env] TEAMUSAGE_MODE` | `hosted` | |
| `[env] TEAMUSAGE_PUBLIC_URL` | `https://teamusage.dev` | must equal `HOSTED_SERVER_URL`; a test holds it |
| `[env] TEAMUSAGE_TRUSTED_PROXIES` | `2` | how many proxies are in front; measured: — |
| `[processes] app` | `/app/packages/server/hosted/start.sh` | the hosted stage's command; the check holds the two equal |
| `kill_signal`, `kill_timeout` | `SIGTERM`, `45` | see "A stop" below |
| `[http_service]` | `internal_port = 8787`, `force_https = true`, `auto_stop_machines = "off"`, `auto_start_machines = true`, `min_machines_running = 1` | always on |
| `[http_service.concurrency]` | `type = "requests"`, `soft_limit = 50`, `hard_limit = 100` | the only bound on the pages and the demo |
| `[[http_service.checks]]` | `GET /api/health` every 15 s, timeout 3 s, grace 30 s | routing only; it never restarts the machine |
| `[[mounts]]` | `source = "teamusage_data"`, `destination = "/data"`, `snapshot_retention = 30` | Fly's own daily volume snapshots, kept 30 days |
| `[[vm]]` | `size = "shared-cpu-1x"`, `memory = "1gb"` | 512 MB only if the rehearsal allows: measured: — |
| `[[restart]]` | `policy = "always"` | the default gives up after ten failed starts |

Set by the image and not in `fly.toml`: `TEAMUSAGE_DATA_DIR` (`/data`) and `TEAMUSAGE_LITESTREAM_CONFIG`
(`/etc/litestream.yml`; the start script and the server's backup check both read this one path). Left at the
server's defaults and set nowhere: `PORT` (8787), `TEAMUSAGE_HOST` (`0.0.0.0`), `TEAMUSAGE_MAX_TEAMS` (200).

### The secrets

Eight Fly secrets, set by name and never written anywhere else. `fly secrets list -a teamusage` shows names and
digests only; it may be run anywhere.

| Name | What it is |
|---|---|
| `TEAMUSAGE_GITHUB_CLIENT_ID` | client id of the production GitHub OAuth app "teamusage" |
| `TEAMUSAGE_GITHUB_CLIENT_SECRET` | that app's client secret |
| `TEAMUSAGE_CODE_KEY` | the key that seals team codes: 32 random bytes in base64, new for production |
| `TEAMUSAGE_OPERATOR_GITHUB_IDS` | the numeric GitHub id of the owner; it opens `/operator` (it is public) |
| `TEAMUSAGE_BACKUP_BUCKET` | the name of the R2 bucket |
| `TEAMUSAGE_BACKUP_ENDPOINT` | the bucket's S3 address, `https://<account id>.eu.r2.cloudflarestorage.com`, without the bucket name |
| `TEAMUSAGE_BACKUP_ACCESS_KEY_ID` | the access key id of the R2 token (read and write, limited to the bucket) |
| `TEAMUSAGE_BACKUP_SECRET_ACCESS_KEY` | that token's secret access key |

Set each in your own terminal with the value on the clipboard, and clear the clipboard after:

```sh
fly secrets set --stage -a teamusage NAME="$(pbpaste)"; pbcopy < /dev/null
```

`--stage` means nothing restarts until the next deploy. Keep the values in the password manager: the R2 token's
two values and the OAuth client secret are shown once. The sealing key is the one to guard: if it is lost, codes
can no longer be shown and each team replaces its code on its team page.

## Deploy

From a clean checkout of `main`:

```sh
cd /path/to/teamusage && test -z "$(git status --short)" && fly deploy -a teamusage --ha=false
```

The command stops before the deploy when anything is uncommitted. There is one machine and one volume, so for the
length of a deploy nothing answers: measured: — seconds. Clients and agents that cannot reach the server try again
later; nothing is lost. After a deploy:

1. `fly status -a teamusage`: one machine, started.
2. `fly logs -a teamusage`: the start lines say hosted mode, `operator page: ... (1 set)` and `backup check: on`,
   then Litestream's first snapshot, and no error.
3. `https://teamusage.fly.dev/api/health` answers 200.
4. After fifteen minutes `https://teamusage.fly.dev/api/status` answers 200.

**The first second after any start.** A write made in about the first second after the server starts is on the
volume at once, but it reaches the copy only once a start lasts longer than that second, this one or a later
one on the same volume. Litestream stopped that early ends without its last copy (measured in Docker). If the
volume is lost before then, the copy does not hold that write. So after the first deploy on an empty bucket, wait for
Litestream's first snapshot line in `fly logs` before giving anyone the address. A server that restarts more
often than every 15 minutes while it cannot list the copy never reports `backup`: each start gives the check 15
minutes. `fly status -a teamusage` shows the restarts. Whether Fly
sends a request to a machine before its first passing health check: measured: —.

**A fresh volume.** Whether a new Fly volume belongs to the image's user `teamusage`, so that the restore and the
server can write to it, is read from the boot log in the rehearsal: measured: —.

**A stop.** Fly sends `SIGTERM`; Litestream passes it to the server, the server exits, and Litestream makes its
last copy. Litestream gives the server's exit and that copy 30 seconds together (its default
`shutdown-timeout`), then stops the server and exits; `kill_timeout = 45` leaves 15 seconds to spare. If that bound
is ever reached, only the copy misses the last writes; the volume keeps them. Litestream exits 0 even when its last
copy failed, so a clean stop does not prove the copy is whole. A copy that is behind shows only as Litestream's error
lines in `fly logs` and, after 30 minutes, as `backup` on `/api/status`.

The hosted image is `docker build -f packages/server/Dockerfile --target hosted .`.

## The copy outside the machine

Litestream copies every change of `/data/teamusage.sqlite` to the bucket, takes a snapshot every 24 hours
(`snapshot.interval: 24h`) and keeps snapshots for 30 days (`retention: 720h`). The bucket also has a lifecycle
rule that deletes objects older than 90 days. Fly's volume snapshots are a second, separate copy.

A point in time can be restored only as finely as Litestream still holds its small files (`l0-retention`, 5
minutes by default). Beyond that, a restore lands on what the compacted levels and the daily snapshots hold, for
30 days.

The server watches the copy itself, and an outside monitor reads the answer. Every 10 minutes it writes the
time into the database; a minute later it lists the files in the copy (`litestream ltx`). The copy is
fresh when the newest file is at most 30 minutes old. Objects written to the bucket a day: measured: —.

### `/api/status`

`GET /api/status` is for a monitor outside Fly. It tells a stranger nothing but "ok" or the names of what fails.

| Answer | Meaning |
|---|---|
| `200 {"ok":true}` | the volume has room, and the copy is fresh or the server started less than 15 minutes ago |
| `503`, `failing` holds `storage` | 70% or more of the volume is used, counting free pages inside the database as free, or the volume cannot be measured |
| `503`, `failing` holds `backup` | the newest file the last good listing of the copy found is older than 30 minutes, or no file has been found once 15 minutes have passed since the start |

Point two monitors at it: `https://teamusage.dev/api/health` (is it up) and `https://teamusage.dev/api/status`
(is it healthy), every 5 minutes, with email. When `backup` fails, read `fly logs -a teamusage` for Litestream's
errors (an expired or revoked R2 token is the likely cause), fix the cause, and the status returns by itself. When
`storage` fails, grow the volume (below). Below 15% free space the server also refuses requests that add rows.

## Restore

Everything here is for the owner, in their own terminal.

**A fresh volume restores by itself.** If the volume is lost or empty, the start script restores the database from
the bucket before it starts the server. To rebuild on purpose: destroy the machine and the volume, create a
volume as in "Create the app" below, and deploy again.

If the bucket cannot be read at such a start (a revoked token, no network), the start fails and the machine
restarts until it can; it does not start empty (measured in Docker against a stand-in bucket; on R2: measured: —).
If the bucket can be read and holds nothing (a wrong bucket name), the server starts with an empty database and
says nothing, which is why the check of the teams follows.

Before you destroy a volume on purpose, see `/api/status` answer 200, stop the machine, and read `fly logs` for a
Litestream error after the stop.

```sh
fly machine destroy --force -a teamusage <machine id>
fly volumes destroy -a teamusage <volume id>
fly volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y
fly deploy -a teamusage --ha=false
```

The minutes from "volume gone" to "answering": measured: —. Afterwards check that the teams are all there
(`teamusage-admin teams`, below) and that `/api/status` answers 200.

**A point in time, into a second file.** Not yet run on Fly. Inside the machine (`fly ssh console -a teamusage`):

```sh
litestream restore -config /etc/litestream.yml -timestamp <time, e.g. 2026-12-01T10:00:00Z> -o /tmp/pitr.sqlite /data/teamusage.sqlite
```

This writes a second file and touches nothing else. Take it off the machine with
`fly ssh sftp get /tmp/pitr.sqlite -a teamusage` (not yet run), read the rows you need on your own machine and
copy them back by hand. Do not overwrite the live file while the server runs. The seconds it took: measured: —.

## The operator command beside the server

`teamusage-admin` works on the same database as the server, so it runs while the server is up. `teams` and
`remove-team` without `--yes` are run in the rehearsal; the others are not yet run on Fly. Over
`fly ssh console -a teamusage`, run it as the user `teamusage`: a file created as root in `/data` would not be
writable by the server. How to run a command as that user on Fly: measured: —.

```sh
teamusage-admin teams                      # every team
teamusage-admin members <team-id>
teamusage-admin remove-member <team-id> <email>
teamusage-admin remove-machine <team-id> <machine-id>
teamusage-admin remove-team <team-id>      # only shows what the team holds
teamusage-admin remove-team <team-id> --yes
```

A hosted team's code is shown and replaced on its team page, not here. The owner's own page, `/operator`,
opens for the GitHub ids of `TEAMUSAGE_OPERATOR_GITHUB_IDS`.

## The volume

`fly volumes list -a teamusage` (not yet run) shows the volume. The volume holds the database, its write-ahead file and
Litestream's working files, so it must stay well under 70% used. To grow it (not yet run; a volume can only grow):

```sh
fly volumes extend <volume id> -s <new size in GB> -a teamusage
```

Timings and memory at 1 GB and at 512 MB, from the rehearsal: measured: —. The machine's memory is
`[[vm]] memory` in `fly.toml`: change it there, only if those figures allow it, and deploy. A `fly scale memory`
by itself is undone by the next deploy.

## Create the app (first time only)

First, in Cloudflare's dashboard: an R2 bucket with jurisdiction European Union, an API token "Object Read &
Write" limited to that bucket (its two values into the password manager), and a lifecycle rule on the bucket that
deletes objects older than 90 days. Then:

```sh
fly apps create teamusage
fly volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y
```

Then the eight secrets above, then a deploy, then `fly ips list -a teamusage` (a shared IPv4 and an IPv6; if one
is missing, `fly ips allocate-v4 --shared -a teamusage` and `fly ips allocate-v6 -a teamusage`), then
`fly certs add teamusage.dev -a teamusage`, which prints the records: at Cloudflare add only the
`_acme-challenge` CNAME it names, "DNS only", and run `fly certs check teamusage.dev -a teamusage` until the
certificate is issued. DNS for the apex goes last, as "DNS only" records (an orange cloud would add a proxy the
server does not count). If something is wrong after that, delete the two apex records: clients say "could not
reach the server" and send again later, and nothing is lost.

## Rules

- **Never run `VACUUM` on the live file.**
- **Never give a subdomain of the service's domain to someone else.** A page there counts as the same site and
  can set a `tu_session` cookie for the whole domain, which the server reads as a session (the cookie has no
  `__Host-` prefix).
- **Never change the public address.** Every install without a server address points at `https://teamusage.dev`,
  and the sign-in callback, the invite messages and the legal pages name it.
- **Replace a team's code; never change the sealing key.** A new `TEAMUSAGE_CODE_KEY` makes every stored code
  unreadable.
- Keep every secret out of `fly.toml`, the repository, logs and chat. The R2 address and the bucket name are
  secrets too, so the public repository holds no account id.
- Keep one machine. One volume belongs to one machine, and the limit on failed attempts is counted in that
  machine's memory, so a second machine would count apart.
