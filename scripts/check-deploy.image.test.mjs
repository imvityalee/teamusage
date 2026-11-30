// Tests for the rules of check-deploy.mjs that read the Dockerfile and the hosted start script: the default image is
// the runtime stage without Litestream, and the start script restores, then runs that stage's command under
// Litestream. Run with: node --test scripts/check-deploy.image.test.mjs
import { test } from "node:test";
import { checkCopy, checkWith, expectFailure, replaced } from "./check-deploy.fixture.mjs";

const DOCKERFILE = "packages/server/Dockerfile";
const START = "packages/server/hosted/start.sh";
const RESTORE_LINE = /^litestream restore .*\n/m;
const RESTORE_MISSING = /packages\/server\/hosted\/start\.sh: must run litestream restore -if-db-not-exists -if-replica-exists before litestream replicate/;

test("a default image built from the hosted stage", () =>
  expectFailure(
    checkWith(DOCKERFILE, /^FROM runtime\n$/m, "FROM hosted\n"),
    /packages\/server\/Dockerfile: the last stage is FROM hosted; it must be FROM runtime, the self-hosted image/,
  ));

test("a runtime stage that names Litestream", () =>
  expectFailure(
    checkWith(DOCKERFILE, "TEAMUSAGE_DATA_DIR=/data", "TEAMUSAGE_DATA_DIR=/data \\\n    TEAMUSAGE_LITESTREAM_CONFIG=/etc/litestream.yml"),
    /packages\/server\/Dockerfile: the runtime stage must not name Litestream/,
  ));

test("a default command that the start script does not run", () =>
  expectFailure(
    checkWith(DOCKERFILE, 'CMD ["node", "dist/main.js"]', 'CMD ["node", "dist/admin.js"]'),
    /packages\/server\/hosted\/start\.sh: -exec "node dist\/main\.js" must be the runtime stage's command, "node dist\/admin\.js"/,
  ));

test("a start script that runs another command than the default image", () =>
  expectFailure(
    checkWith(START, '-exec "node dist/main.js"', '-exec "node dist/admin.js"'),
    /packages\/server\/hosted\/start\.sh: -exec "node dist\/admin\.js" must be the runtime stage's command, "node dist\/main\.js"/,
  ));

test("a start script that does not restore", () => expectFailure(checkWith(START, RESTORE_LINE, ""), RESTORE_MISSING));

test("a restore without -if-replica-exists", () => expectFailure(checkWith(START, " -if-replica-exists", ""), RESTORE_MISSING));

test("a restore without -if-db-not-exists", () => expectFailure(checkWith(START, " -if-db-not-exists", ""), RESTORE_MISSING));

test("a restore after the replication starts", () =>
  expectFailure(
    checkCopy(START, (s) => `${replaced(s, RESTORE_LINE, "")}${RESTORE_LINE.exec(s)[0]}`),
    RESTORE_MISSING,
  ));

test("a restore of another file than the server opens", () =>
  expectFailure(
    checkWith(START, '"$TEAMUSAGE_DATA_DIR/teamusage.sqlite"', '"$TEAMUSAGE_DATA_DIR/usage.sqlite"'),
    /packages\/server\/hosted\/start\.sh: litestream restore restores usage\.sqlite; it must be teamusage\.sqlite, the file the server opens/,
  ));
