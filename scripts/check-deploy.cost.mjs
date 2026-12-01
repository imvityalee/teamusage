// The rules of check-deploy.mjs that keep fly.toml from costing more than it should. What the file can show: one
// machine of the size and memory fly-expected.mjs names, one volume, one process, and no table beyond the ones the
// service needs, which rules out [[services]] (a dedicated address) and [deploy] (a machine for each release command).
// What it cannot show: a machine or an address someone adds by hand with `fly machine run` or `fly ips allocate-v4`;
// fly-inventory.mjs looks for those in the account.
import { FLY, literal } from "./check-deploy.context.mjs";
import { VM_MEMORY, VM_SIZE } from "./fly-expected.mjs";

/** The tables fly.toml may hold; any other may add a machine or an address. */
const ALLOWED_TABLES = ["build", "env", "processes", "http_service", "http_service.concurrency", "http_service.checks", "mounts", "vm", "restart"];

/** The keys each of these tables, and the top of the file (""), may hold; any other can raise the bill or add a machine or an address. */
const ALLOWED_KEYS = {
  "": ["app", "primary_region", "kill_signal", "kill_timeout"],
  vm: ["size", "memory"],
  mounts: ["source", "destination", "snapshot_retention"],
};

/** Fails unless fly.toml holds exactly one table (or array element) named `name`. */
function checkOne({ tables, fail }, name) {
  const count = tables.filter((t) => t.name === name).length;
  if (count !== 1) fail(`${FLY}: must hold exactly one [[${name}]], found ${count}`);
}

/** Fails for each table that is not one of ALLOWED_TABLES, once per name. */
function checkNoOtherTable({ tables, fail }) {
  const unknown = new Set(tables.map((t) => t.name).filter((name) => !ALLOWED_TABLES.includes(name)));
  for (const name of unknown) {
    const header = tables.find((t) => t.name === name).array ? `[[${name}]]` : `[${name}]`;
    fail(`${FLY}: ${header} is not a table this check allows; it may add a machine or an address`);
  }
}

/** Fails unless [processes] names one process: each process runs on a machine of its own. */
function checkOneProcess({ entries, fail }) {
  const count = entries.filter((e) => e.table === "processes").length;
  if (count !== 1) fail(`${FLY}: [processes] must hold exactly one process, found ${count}`);
}

/** Fails for each key at the top of the file, in [[vm]] and in [[mounts]] that is not one of ALLOWED_KEYS. */
function checkKeys({ entries, fail }) {
  for (const { table, line, key } of entries) {
    if (table in ALLOWED_KEYS && !ALLOWED_KEYS[table].includes(key)) {
      const where = table === "" ? "at the top of the file" : `in [[${table}]]`;
      fail(`${FLY}: ${line} is not a setting this check allows ${where}; it may raise the bill or add a machine`);
    }
  }
}

export function checkCost(c) {
  checkOne(c, "vm");
  checkOne(c, "mounts");
  checkNoOtherTable(c);
  checkOneProcess(c);
  checkKeys(c);
  c.expect("vm", "size", literal(VM_SIZE));
  c.expect("vm", "memory", literal(VM_MEMORY));
}
