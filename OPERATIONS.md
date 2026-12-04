# Running the hosted service

This is for whoever runs teamusage as a public service on Fly.io, possibly without the laptop it was set up from.
It reads top to bottom: what the service is made of, how to approve a person, how to deploy, how the copy outside the
machine works, how to restore, and the rules never to break. A self-hosted server does not need any of it: see
[SELF-HOSTING.md](SELF-HOSTING.md).

The figures here come from a rehearsal on a throwaway Fly app, now destroyed, with one seeded team of 500 members and
216,000 usage rows at the start (about 221,000 by the time of the measurements below). A command marked "not yet run"
was not run in the rehearsal and has not been run on the real app either. No secret value, account id, team code
or token belongs in this file or in the repository.

## What runs

One Fly app, `teamusage`, in Frankfurt (`fra`): one machine, one volume mounted at `/data`, and a bucket on
Cloudflare R2 (European Union jurisdiction) that holds the copy. The machine runs the `hosted` stage of
`packages/server/Dockerfile`. Its command, `packages/server/hosted/start.sh`, restores the database from the bucket
when the volume is empty, then starts the server under Litestream, which copies the database to the bucket
continuously. The public address is `https://teamusage.dev`; it is written once as `HOSTED_SERVER_URL` in
`packages/shared/src/hosted.ts`.

### Settings in `fly.toml`

`fly.toml` is committed and public. `node scripts/check-deploy.mjs` holds it to the code and to what the bill
allows: one machine of the size and memory below, one volume, one process and no table that would add a machine or
a dedicated address.

| Setting | Value | Why |
|---|---|---|
| `app` | `teamusage` | the app's name on Fly; only `teamusage.fly.dev` shows it |
| `primary_region` | `fra` | Frankfurt, as the landing page and the privacy page say |
| `[build] dockerfile`, `build-target` | `packages/server/Dockerfile`, `hosted` | the stage with Litestream |
| `[env] TEAMUSAGE_MODE` | `hosted` | |
| `[env] TEAMUSAGE_PUBLIC_URL` | `https://teamusage.dev` | must equal `HOSTED_SERVER_URL`; a test holds it |
| `[env] TEAMUSAGE_TRUSTED_PROXIES` | `2` | how many proxies are in front; the rehearsal confirmed it (see "Failed attempts" below) |
| `[processes] app` | `/app/packages/server/hosted/start.sh` | the hosted stage's command; the check holds the two equal |
| `kill_signal`, `kill_timeout` | `SIGTERM`, `45` | see "A stop" below |
| `[http_service]` | `processes = ["app"]`, `internal_port = 8787`, `force_https = true`, `auto_stop_machines = "off"`, `auto_start_machines = true`, `min_machines_running = 1` | always on |
| `[http_service.concurrency]` | `type = "requests"`, `soft_limit = 50`, `hard_limit = 100` | the only bound on the pages and the demo |
| `[[http_service.checks]]` | `GET /api/health` every 15 s, timeout 3 s, grace 30 s | routing only; it never restarts the machine |
| `[[mounts]]` | `source = "teamusage_data"`, `destination = "/data"`, `snapshot_retention = 30` | Fly's own daily volume snapshots, kept 30 days |
| `[[vm]]` | `size = "shared-cpu-1x"`, `memory = "512mb"` | see "Memory and timings" below; the check pins both |
| `[[restart]]` | `policy = "always"` | the default gives up after ten failed starts |

Set by the image and not in `fly.toml`: `TEAMUSAGE_DATA_DIR` (`/data`) and `TEAMUSAGE_LITESTREAM_CONFIG`
(`/etc/litestream.yml`; the start script and the server's backup check both read this one path). Left at the
server's defaults and set nowhere: `PORT` (8787), `TEAMUSAGE_HOST` (`0.0.0.0`), `TEAMUSAGE_MAX_TEAMS` (200).

### The secrets

Ten Fly secrets, set by name and never written anywhere else. `fly secrets list -a teamusage` (not yet run) shows
names and digests only; it may be run anywhere.

| Name | What it is |
|---|---|
| `TEAMUSAGE_GITHUB_CLIENT_ID` | client id of the production GitHub OAuth app "teamusage" |
| `TEAMUSAGE_GITHUB_CLIENT_SECRET` | that app's client secret |
| `TEAMUSAGE_CODE_KEY` | the key that seals team codes: 32 random bytes in base64, new for production |
| `TEAMUSAGE_OPERATOR_GITHUB_IDS` | the numeric GitHub id of the owner; it opens `/operator` (it is public) |
| `TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS` | who may create a team besides the operators: numeric GitHub ids separated by commas (at most 500), or `*` for everyone; unset or empty means the operators only (nobody, if no operator is set either); anything else stops the server (see "Approve a person") |
| `TEAMUSAGE_BETA_CONTACT` | the owner's e-mail address, behind the button that asks for approval; unset or empty means no button; a value that is not one plain e-mail address stops the server |
| `TEAMUSAGE_BACKUP_BUCKET` | the name of the R2 bucket |
| `TEAMUSAGE_BACKUP_ENDPOINT` | the bucket's S3 address, `https://<account id>.eu.r2.cloudflarestorage.com`, without the bucket name |
| `TEAMUSAGE_BACKUP_ACCESS_KEY_ID` | the access key id of the R2 token (read and write, limited to the bucket) |
| `TEAMUSAGE_BACKUP_SECRET_ACCESS_KEY` | that token's secret access key |

Set each in your own terminal with the value on the clipboard, and clear the clipboard after:

```sh
fly secrets set --stage -a teamusage NAME="$(pbpaste)"; pbcopy < /dev/null
```

`--stage` means nothing restarts until the next deploy; without it the machine restarts at once. Keep the values in
the password manager: the R2 token's two values and the OAuth client secret are shown once. The sealing key is the
one to guard: if it is lost, codes can no longer be shown and each team replaces its code on its team page.

### Failed attempts

The server counts failed attempts per address, and `TEAMUSAGE_TRUSTED_PROXIES = "2"` tells it how many proxies of
Fly stand in front. In the rehearsal ten wrong team codes in a row got 403 and the eleventh got 429. A forged
`X-Forwarded-For` header or a forged `Fly-Client-IP` header did not help: the next attempt still got 429. So one
visitor cannot pass the limit by inventing an address. If Fly ever changes how many proxies it puts in front, repeat
that test before trusting the limit.

## Approve a person

Unless the list is `*`, a new team is created only by an operator (the accounts in `TEAMUSAGE_OPERATOR_GITHUB_IDS`) or
by a person on the list in `TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS`. Anyone else who signs in is told that teams are added
by approval and, if `TEAMUSAGE_BETA_CONTACT` is set, gets a button that opens an e-mail to that address; the address is
also shown as text under the button. To approve someone:

1. Read the numeric GitHub id in their e-mail, for example `7654321`; it is not the login. If the e-mail lacks it, the
   public `https://api.github.com/users/<login>` answer has it as `id`.
2. Add it to the list in the password manager. The list is one value: set the whole of it again, in your own terminal
   with the new value on the clipboard (as in "The secrets", without `--stage`):

   ```sh
   fly secrets set -a teamusage TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS="$(pbpaste)"; pbcopy < /dev/null
   ```

   The value looks like `1234567,7654321`; a space at either end stops the server. The machine restarts at once, as
   the rehearsal saw for a secret set, and is silent for a few seconds (expected 10, as in a deploy; not measured).
3. `fly logs -a teamusage`: the start line `team creation: 2 listed GitHub ids and the operators` counts one more
   than before (the first approval turns `operators only` into `1 listed GitHub id and the operators`); no id is shown.
4. Tell the person; they reload teamusage.dev and can create a team.

To remove a person, set the list again without their id; their team stays. To empty it, run
`fly secrets unset -a teamusage TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS` (not yet run; it restarts the machine too).

To open creation to everyone, set `*`; the start line then says `team creation: every GitHub account`. Strangers'
teams are the one way the service grows without your word and nothing caps the spending (see "What it costs"), so
open it briefly.

## Deploy

Deploy only with the script, from a clean checkout of `main`, with Docker running:

```sh
scripts/fly-deploy.sh
```

The script stops unless the working tree is clean, runs `node scripts/check-deploy.mjs` and
`fly config validate -c fly.toml`, then deploys the app `fly.toml` names: it passes `-c fly.toml` and `-a` with that app
itself and drops `FLY_APP`, so the environment cannot point it at another app. It takes no arguments. It builds with
your own Docker (`--local-only`): Fly's own builder failed in the rehearsal (a 403 from its registry, then a push that
never finished), and building here also keeps Fly from creating a builder app. It passes `--ha=false` so Fly does not
create a second machine. `check-deploy` fails if a line of `OPERATIONS.md` is a `fly deploy`, `flyctl deploy` or
`fly scale count` command (alone on the line, after a `$ ` prompt, or after `;`, `&&`, `||` or `|`), or if a deploy
line of the script lacks either flag.

There is one machine and one volume, so for the length of a deploy nothing answers: in the rehearsal about 10
seconds: three probes in a row, a few seconds apart, got no answer. Clients and agents that cannot reach the
server try again later; nothing is lost. Every restart, a deploy or a scale or a secret set without `--stage`, empties
`/tmp` on the machine; the volume stays. After a deploy:

1. `fly status -a teamusage`: one machine, started.
2. `fly logs -a teamusage`: the start lines say hosted mode, `operator page: ... (1 set)`, `team creation: ...` and
   `backup check: on`, then Litestream's first snapshot, and no error.
3. `https://teamusage.fly.dev/api/health` answers 200.
4. After fifteen minutes `https://teamusage.fly.dev/api/status` answers 200.
5. `node scripts/fly-inventory.mjs`: one app, one machine, one volume of 1 GB and no dedicated IPv4 (see "What it
   costs").

**The first second after any start.** A write made in about the first second after the server starts is on the
volume at once, but it reaches the copy only once a start lasts longer than that second, this one or a later
one on the same volume. Litestream stopped that early ends without its last copy (measured in Docker). If the
volume is lost before then, the copy does not hold that write. So after the first deploy on an empty bucket, wait for
Litestream's first snapshot line in `fly logs` before giving anyone the address. A server that restarts more
often than every 15 minutes while it cannot list the copy never reports `backup`: each start gives the check 15
minutes. `fly status -a teamusage` shows the restarts.

**Before the first passing check.** In the rehearsal's deploy the machine got its stop signal at 08:08:52 UTC, the
server listened at 08:09:00 and the check passed one second later. Fly's proxy tried the machine before that first
passing check and the connection was refused (the log says so at 08:08:53, three times, then at 08:08:55, 08:08:56
twice, 08:08:57 and 08:09:00); it was the same machine, updated in place.

**A fresh volume.** A new Fly volume is mounted for the image's user: the boot log says `Mounting /dev/vdc at /data w/
uid: 10001, gid: 999 and chmod 0755`, and `/data` showed owner 10001 and mode 755, which is the user `teamusage` of
the image. The restore and the server can write to it with no extra step.

**A new Fly account is a trial.** Until a card is on file, Fly stops a machine five minutes after it starts. The
rehearsal's machine was stopped exactly five minutes after a start, and a later start stayed up past five minutes.
Put a card on file before the launch.

**The app has no address until one is allocated.** An app made by `fly apps create` whose first deploy had no
service gets no public address. In the rehearsal `fly ips allocate-v4 --shared` and `fly ips allocate-v6` fixed it
(see "Create the app").

**A stop.** Fly sends `SIGTERM`; Litestream passes it to the server, the server exits, and Litestream makes its
last copy. Litestream gives the server's exit and that copy 30 seconds together (its default
`shutdown-timeout`), then stops the server and exits; `kill_timeout = 45` leaves 15 seconds to spare. If that bound
is ever reached, only the copy misses the last writes; the volume keeps them. Litestream exits 0 even when its last
copy failed, so a clean stop does not prove the copy is whole. A copy that is behind shows only as Litestream's error
lines in `fly logs` and, after 30 minutes, as `backup` on `/api/status`.

The hosted image is `docker build -f packages/server/Dockerfile --target hosted .`.

## The copy outside the machine

Litestream copies every change of `/data/teamusage.sqlite` to the bucket, takes a snapshot every 24 hours
(`snapshot.interval: 24h`) and keeps snapshots for 30 days (`retention: 720h`). Litestream itself deletes what is
older: in the rehearsal, with a snapshot every 2 minutes and a retention of 6, the last listing held no snapshot older
than 8 minutes, though some small files from before its oldest snapshot were still there, so the copy settles at a size
instead of growing. At 30 days of an idle service the number of small objects was not measured; from the idle rate
below it is of the order of ten thousand. The bucket also has a lifecycle rule that deletes objects older than 45
days: the net under Litestream's own
deletion, which must never be what keeps the copy at 30 days. Fly's volume snapshots are a second, separate copy.

A point in time can be restored only as finely as Litestream still holds its small files (`l0-retention`, 5
minutes by default). Beyond that, a restore lands on what the compacted levels and the daily snapshots hold, for
30 days.

The server watches the copy itself, and an outside monitor reads the answer. Every 10 minutes it writes the
time into the database; a minute later it lists the files in the copy (`litestream ltx`). The copy is
fresh when the newest file is at most 30 minutes old.

**What the copy costs in writes.** An idle service wrote 15 new files in the 30 minutes between two listings (six
of level 0, counted by transaction number, four of level 1, four of level 2 and one of level 3), about 21,600 a
month, against R2's free allowance of 1,000,000 writes (as Cloudflare states it; see their pricing page). The listings
of the ten-minute backup check are billed with the writes and add to that count.
Uploads of 50 and of 1,000 records made no second full snapshot.

### `/api/status`

`GET /api/status` is for a monitor outside Fly. It tells a stranger nothing but "ok" or the names of what fails.

| Answer | Meaning |
|---|---|
| `200 {"ok":true}` | the volume has room, and the copy is fresh or the server started less than 15 minutes ago |
| `503`, `failing` holds `storage` | 70% or more of the volume is used, counting free pages inside the database as free, or the volume cannot be measured |
| `503`, `failing` holds `backup` | the newest file the last good listing of the copy found is older than 30 minutes, or no file has been found once 15 minutes have passed since the start |
| `503`, `failing` holds `backup-size` | the files the last good listing found add up to more than 8 GiB (a copy can be fresh and too large) |

Point two monitors at it: `https://teamusage.dev/api/health` (is it up) and `https://teamusage.dev/api/status`
(is it healthy), every 5 minutes, with email. When `backup` fails, read `fly logs -a teamusage` for Litestream's
errors (an expired or revoked R2 token is the likely cause), fix the cause, and the status returns by itself (the
return to 200 with a new token was not measured). A listing the server cannot read, for example after a Litestream
upgrade that changes its output, also shows as `backup`, with "the backup copy could not be listed" in the log. When
`storage` fails, grow the volume (below). Below 15% free space the server also refuses requests that add rows.

When `backup-size` fails, look at the bucket's size in Cloudflare's dashboard. R2's free allowance is 10 GB and the
ceiling of 8 GiB leaves room to act. Usually the copy holds the daily snapshots of the last 30 days and little more;
the lifecycle rule that deletes anything older than 45 days is the net. A copy that grows past the ceiling means
retention is not deleting: read `fly logs -a teamusage` for Litestream's errors.

**A dead key.** In the rehearsal the R2 token was deleted and `/api/status` answered 503 with `backup` 28 minutes
later, inside the 45 it is allowed. The server wrote its own line once ("the backup copy could not be listed");
Litestream wrote an error line every 15 seconds. `fly logs --no-tail` shows only about the last 100 lines, so the
status endpoint is the signal, not the log. Some of Litestream's error lines name the bucket's address, which holds
the account id, and `fly logs` also holds the Fly account's e-mail on every `fly ssh` session: read the log yourself
and never paste it anywhere.

## Restore

Everything here is for the owner, in their own terminal.

**A fresh volume restores by itself.** If the volume is lost or empty, the start script restores the database from
the bucket before it starts the server. To rebuild on purpose: destroy the machine and the volume, create a
volume as in "Create the app" below, and deploy again.

If the bucket cannot be read at such a start (a revoked token, no network), the start fails and the machine
restarts until it can; it does not start empty. This was measured in Docker against a stand-in bucket. On R2 only the
restore command was tried: with the token deleted it failed at once (401, exit 1, no file left). A start in that
state was not run.
If the bucket can be read and holds nothing (a wrong bucket name), the server starts with an empty database and
says nothing, which is why the check of the teams follows.

Before you destroy a volume on purpose, see `/api/status` answer 200, stop the machine, and read `fly logs` for a
Litestream error after the stop.

```sh
fly machine destroy --force -a teamusage <machine id>
fly volumes destroy -a teamusage <volume id>
fly volumes create teamusage_data -a teamusage -r fra -s 1 --snapshot-retention 30 -y
scripts/fly-deploy.sh
```

In the rehearsal the new volume came back from the copy in 35 seconds from the start of the deploy to its exit; the
restore itself took about 10 seconds for a database of 72 MB. All three markers written before, 222,250 usage rows and
a clean integrity check were there. The server writes its own heartbeat at every start, so `/api/status` cannot prove
a restore: check that the teams and their rows are all there (`teamusage-admin teams`, below) and that `/api/status`
answers 200. After a restore the `-shm` and `-wal` files are mode 644 and the database is 600.

**A point in time, into a second file.** Inside the machine (`fly ssh console -a teamusage`):

```sh
litestream restore -config /etc/litestream.yml -timestamp <time, e.g. 2026-12-01T10:00:00Z> -o /tmp/pitr.sqlite /data/teamusage.sqlite
```

This writes a second file and touches nothing else. Take it off the machine with
`fly ssh sftp get /tmp/pitr.sqlite -a teamusage` (not yet run), read the rows you need on your own machine and
copy them back by hand. Do not overwrite the live file while the server runs. In the rehearsal it took 7.1 seconds, ran
as the user `teamusage`, and a time between two markers gave a file that held the first marker only.

## The operator command beside the server

`teamusage-admin` works on the same database as the server, so it runs while the server is up. `teams` and
`remove-team` without `--yes` were run in the rehearsal; the others are not yet run on Fly. Over
`fly ssh console -a teamusage` you are root: run it as the user `teamusage`, because a file created as root in `/data`
would not be writable by the server. The form used in the rehearsal:

```sh
su -s /bin/sh teamusage -c "teamusage-admin teams"
```

There `teams` exited 0, `remove-team <id>` without `--yes` exited 1 with "nothing was deleted", and the files in
`/data` stayed owned by 10001:999. The commands, without the `su` around them:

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

## The company view

Live since 2026-12-04: the hosted service was deployed from `main` at `c7c1115` that day (the schema upgrade, the
routes and the page), and the client that sends work counts, 0.5.0, is on npm and named by the plugin files on `main`.
A machine starts sending work counts with its first sync after its plugin is updated; until then its person's work
figures on the page are empty. Telling a team what the new client sends is its owner's duty (the notice to the team).

**Schema 9.** The server upgrades its database by itself at start, in one transaction, from `user_version` 8 to 9
(the step `company-view`). It adds: `groups` (a team's departments or squads, at most 50 a team, held by a trigger),
`members.group_id`, `seat_prices` (what the team pays a month for one plan), `teams.stage_names` (`admins` or
`members`, default `admins`) and `teams.score_accounts` (`all` or `company`, default `all`), `machines.client_version`
(the version of the client that sent the machine's last sync), and `activity`, the work counts: one row per machine,
day, agent and account, with `sessions`, `edits`, `lines_added`, `lines_added_existing` and `lines_removed`, and the
index `activity_by_day`. No existing row changes. Work counts are kept for the 730 days of the usage and are deleted
with a removed machine, member or team.

**The page.** `/company` is served in hosted mode only; a self-hosted server has no such page and no such route. It
shows what the asker may see (the table below), so the page hides nothing by itself.

**Routes**, all hosted only:

| Method and path | Who may |
|---|---|
| `GET /api/company?team=&to=` (optional `names=off`) | owner, admin, viewer; a member when the owner opened the dashboard to members. What the answer holds depends on the asker |
| `GET /api/company/evidence?team=&member=<id or me>&to=` | the same askers; anyone's own evidence, another person's only a name viewer (owner, admin, viewer, or a member when the owner switched the names setting on) |
| `GET`, `POST /api/teams/:team/groups`; `PATCH`, `DELETE /api/teams/:team/groups/:id` | owner, admin |
| `PATCH /api/teams/:team/members/:id` (`groupId`) | owner, admin |
| `GET`, `PUT /api/teams/:team/seat-prices` | owner |
| `PATCH /api/teams/:team` with `stageNames` or `scoreAccounts` | owner (the name alone: owner, admin) |
| `POST /api/usage` with an optional `activity` list | a machine with its token, as before |

Every answer of the two `GET /api/company` routes is `Cache-Control: no-store`, and a read of them writes no row. The
writes refuse a cross-site request. A team with more than 120,000 member-days in the six months read (about 650
members with usage every day) gets 409 "this team is too large for the company view".

**After a deploy:**

1. The upgrade ran: `fly logs -a teamusage` shows no migration error, and `/api/health` answers 200. The database's
   `user_version` is 9 (the operator command or a copy of the volume can read it; never read the database for member
   data to check).
2. `/company` opens for the owner (signed in with GitHub, on the team's page link) and shows the stages, the trend
   and the seats.
3. A member without names sees no name: with the names setting off, ask for `/api/company` as a member and read the
   answer for any name, e-mail or person row; `names=off` as the owner must show none either.
4. A sync from client 0.5.0 under a company login stores work counts: the member's evidence shows sessions, edits and
   lines for the days of the sync, and the member's row shows the client version.
5. An old client still syncs: a sync from 0.4.1 answers 200, stores its tokens, and the page shows "not sent yet" for
   that person. A sync whose `activity` list fails validation is refused as a whole, tokens included, so a 400 from a
   0.5.0 client names the work counts.
6. `fly status -a teamusage` still shows one machine, and `/api/status` answers 200 after fifteen minutes.

## The volume

The volume is 1 GB, and `check-deploy` holds every `fly volumes create` of the app in this file to `-s 1`.
`fly volumes list -a teamusage` shows it. The volume holds the database, its write-ahead file and Litestream's working
files, so it must stay well under 70% used (700 MB). To grow it (not yet run; a volume can only grow):

```sh
fly volumes extend <volume id> -s <new size in GB> -a teamusage
```

Then change `-s 1` in this file, and `VOLUME_GB` in `scripts/fly-expected.mjs`, to the new size.

The rehearsal measured the volume on 3 GB, not on 1 GB: 3,078 MB in total and 2,804 MB free, with the database at
72 MB (about 221,000 usage rows), its write-ahead file between 2.6 and 6.2 MB and Litestream's directory at 22.8 MB.
Together that is about 100 MB. The volume at 1 GB itself was not measured.

### Memory and timings

The machine has 512 MB: `[[vm]] memory` in `fly.toml`. Change it there and deploy; a `fly scale memory` by itself is
undone by the next deploy, and `check-deploy` fails until `scripts/fly-expected.mjs` agrees. Times are milliseconds,
the team view and the member view are a request for 180 days, and each run added records to the database.

| Run | Team view, median / slowest | Member view | Upload of 50 | Upload of 1,000 | Peak, server / Litestream | Available |
|---|---|---|---|---|---|---|
| 1 GB, first run | 153 / 246 | 4.7 | 4.0 | 31.6 | 104 / 84 MB | 680 of 988 MB |
| 512 MB, third run | 178 / 241 | 24.8 | 4.4 | 49 | 115 / 83 MB | 305 of 472 MB (370 idle) |
| 1 GB, the same run's pair | 181 / 1,618 | 34.5 | 9.3 | 104 | 123 / 49 MB | 680 of 988 MB |

The 512 MB run never ran out of memory. The 1 GB machine gave no gain in these timings over 512 MB (compare the last
two rows only; the slowest 1,618 was the first request after a start). 256 MB is not usable: 60 MB were left, and the
slowest team view took 2.5 to 2.7 seconds.

## Create the app (first time only)

First, in Cloudflare's dashboard: an R2 bucket with jurisdiction European Union, an API token "Object Read &
Write" limited to that bucket (its two values into the password manager), and a lifecycle rule on the bucket that
deletes objects older than 45 days (Litestream deletes at 30; the rule is the net under it). In Cloudflare's dashboard
a token's menu has Edit, Roll and Delete, with no "revoke": Delete is how a token is revoked. A bucket's Delete stays
inactive until Empty has run. Then:

```sh
fly apps create teamusage
fly volumes create teamusage_data -a teamusage -r fra -s 1 --snapshot-retention 30 -y
```

Then the ten secrets above, then `scripts/fly-deploy.sh`, then `fly ips list -a teamusage`. An app whose first deploy
had no service has no public address, which is what happened in the rehearsal: allocate a shared IPv4 and an IPv6 with
`fly ips allocate-v4 --shared -a teamusage` and `fly ips allocate-v6 -a teamusage`. No dedicated IPv4: it costs money.
Then
`fly certs add teamusage.dev -a teamusage` (not yet run), which prints the records: at Cloudflare add only the
`_acme-challenge` CNAME it names, "DNS only", and run `fly certs check teamusage.dev -a teamusage` (not yet run) until the
certificate is issued. DNS for the apex goes last, as "DNS only" records (an orange cloud would add a proxy the
server does not count). If something is wrong after that, delete the two apex records: clients say "could not
reach the server" and send again later, and nothing is lost.

## What it costs

Fly: one `shared-cpu-1x` machine with 512 MB, a 1 GB volume and a shared IPv4. Cloudflare R2: the bucket keeps the daily
snapshots of 30 days plus the small files; the rehearsal's snapshot was about 23 MB. The writes were about 21,600 a month
when idle, and the ten-minute listing of the backup check is billed with them. The free allowance is 10 GB and 1,000,000
writes. For Fly's own price see Fly's billing page; no price is written here, so none can go stale.

Neither provider has a hard spending cap. Fly has no billing alert, and Cloudflare's budget alert is an e-mail only.
So the spending is held by four guards instead:

- **A, the check.** `node scripts/check-deploy.mjs` fails unless `fly.toml` has one machine of the size and memory
  above, one mount, one process, no setting at the top of the file, in the machine or in the mount beyond the ones in
  the table above, no table that adds a machine or an address, and no line it cannot read (a quoted key, say), and
  unless each volume command here says `-s 1`. It runs in `pnpm test`.
- **B, one deploy command.** `scripts/fly-deploy.sh`, with `--ha=false` and `--local-only`; the check fails if this
  file holds another deploy command (or `fly scale count`) or a deploy line of the script loses either flag.
- **C, the inventory.** `node scripts/fly-inventory.mjs` reads the account and prints one line for every app, machine,
  volume or address that is not expected, and anything it cannot read. Run it after every deploy and once a month.
  It has not been run yet: it was written after the rehearsal app was destroyed, and the field names it reads are
  those flyctl is expected to print. Its first run is the owner's, at the launch. A line "fly failed with exit
  status ..." means the `fly` call itself failed (not logged in, no network, a wrong token): look at that call by
  hand. A line "could not read ..." means a field name must be corrected, not that the account is wrong.
- **D, the lifecycle rule.** 45 days on the bucket, as above.

The check cannot see a machine or an address someone adds by hand (`fly machine run`, `fly ips allocate-v4`): the
inventory is for that.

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
  machine's memory, so a second machine would count apart. Deploy only with `scripts/fly-deploy.sh`.
