// The rules of check-deploy.mjs on the image: the default image is the runtime stage without Litestream; Fly runs the
// hosted stage's command, which restores the database the server opens and then runs the runtime stage's command
// under Litestream; the mount and Litestream's database are the image's data directory and the server's file.
import path from "node:path";
import { DOCKERFILE, LITESTREAM, literal, MAIN, START } from "./check-deploy.context.mjs";

const RESTORE_FLAGS = ["-if-db-not-exists", "-if-replica-exists"];

/** The Dockerfile's stage `name` without its comments: from its FROM line up to the next stage, or "" when there is none. */
function stage(dockerfile, name) {
  const text = new RegExp(`^FROM \\S+ AS ${name}$[\\s\\S]*?(?=^FROM |$(?![\\s\\S]))`, "m").exec(dockerfile)?.[0] ?? "";
  return text.replace(/^#.*\n/gm, "");
}

/** Fails unless the stage built without a target, the last one, is `FROM runtime` and that stage does not name Litestream. */
function checkDefaultImage({ fail }, dockerfile, runtime) {
  const last = dockerfile.match(/^FROM .*$/gm)?.at(-1);
  if (last !== "FROM runtime") fail(`${DOCKERFILE}: the last stage is ${last}; it must be FROM runtime, the self-hosted image`);
  if (/litestream/i.test(runtime)) fail(`${DOCKERFILE}: the runtime stage must not name Litestream`);
}

/** Fails unless Litestream's `database` is the file the server opens (`serverFile`) in the mount (`dataDir`); an undefined value was reported. */
function checkDatabase({ fail }, database, dataDir, serverFile) {
  if (dataDir !== undefined && path.posix.dirname(database) !== dataDir) {
    fail(`${LITESTREAM}: the database ${database} is not in the mount ${JSON.stringify(dataDir)}`);
  }
  if (serverFile !== undefined && path.posix.basename(database) !== serverFile) {
    fail(`${LITESTREAM}: the database file ${path.posix.basename(database)} is not the server's ${serverFile}`);
  }
}

/** Fails unless start.sh's `-exec` command is the runtime stage's CMD, its words joined by spaces. */
function checkServerCommand({ source, fail }, script, runtime) {
  const cmd = source(DOCKERFILE, runtime, /^CMD (\[.*\])$/m, "the runtime stage's CMD");
  const exec = source(START, script, /-exec "([^"]+)"/, "the -exec command");
  if (cmd === undefined || exec === undefined) return;
  const command = JSON.parse(cmd).join(" ");
  if (exec !== command) fail(`${START}: -exec "${exec}" must be the runtime stage's command, "${command}"`);
}

/** Fails unless start.sh restores, with both -if- flags, the file the server opens before Litestream replicates. */
function checkRestore({ fail }, script, serverFile) {
  const restore = /^litestream restore .*$/m.exec(script);
  const replicate = /^exec litestream replicate /m.exec(script);
  if (!restore || !replicate || restore.index > replicate.index || !RESTORE_FLAGS.every((flag) => restore[0].includes(` ${flag} `))) {
    return fail(`${START}: must run litestream restore ${RESTORE_FLAGS.join(" ")} before litestream replicate`);
  }
  const file = path.posix.basename(restore[0].split(" ").at(-1).replaceAll('"', ""));
  if (serverFile !== undefined && file !== serverFile) {
    fail(`${START}: litestream restore restores ${file}; it must be ${serverFile}, the file the server opens`);
  }
}

export function checkImage(c) {
  const dockerfile = c.text(DOCKERFILE);
  const script = c.text(START);
  const runtime = stage(dockerfile, "runtime");
  c.expect("processes", "app", literal(c.source(DOCKERFILE, stage(dockerfile, "hosted"), /^CMD \["([^"]+)"\]$/m, "the hosted stage's CMD")));
  const dataDir = c.source(DOCKERFILE, dockerfile, /TEAMUSAGE_DATA_DIR=(\S+)/, "TEAMUSAGE_DATA_DIR");
  c.expect("mounts", "destination", literal(dataDir));
  const database = c.source(LITESTREAM, c.text(LITESTREAM), /^\s*- path: (\S+)$/m, "the database's path");
  const serverFile = c.source(MAIN, c.text(MAIN), /join\(config\.dataDir, "([^"]+)"\)/, "the database file the server opens");
  if (database !== undefined) checkDatabase(c, database, dataDir, serverFile);
  checkDefaultImage(c, dockerfile, runtime);
  checkServerCommand(c, script, runtime);
  checkRestore(c, script, serverFile);
}
