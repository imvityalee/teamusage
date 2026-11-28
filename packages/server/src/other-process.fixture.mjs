// Another process writing to the same database: `node other-process.fixture.mjs <database file> <hold ms>` takes the
// write lock, writes `locked <epoch ms>` to stdout, holds the lock for <hold ms>, commits and exits 0.
import { writeSync } from "node:fs";
import Database from "better-sqlite3";

const [file, holdMs] = process.argv.slice(2);
const db = new Database(file);
db.exec("begin immediate");
writeSync(1, `locked ${Date.now()}\n`);
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(holdMs));
db.exec("commit");
db.close();
