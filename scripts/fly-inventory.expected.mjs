// What fly-inventory.mjs expects of the Fly account: the app, the machine's size and memory read from fly.toml, and the
// volume's size from fly-expected.mjs, the one place it is written. A value fly.toml does not give is undefined.
import { tomlEntries, tomlValue } from "./check-deploy.context.mjs";
import { VOLUME_GB } from "./fly-expected.mjs";

/** The CPU kind and count of a size such as "shared-cpu-1x"; both undefined for a size in another form. */
function parseSize(size) {
  const match = /^([a-z]+)-cpu-(\d+)x$/.exec(size ?? "");
  return { cpuKind: match?.[1], cpus: match ? Number(match[2]) : undefined };
}

/** Megabytes of a memory such as "512mb" or "1gb"; undefined for a memory in another form. */
function parseMemory(memory) {
  const match = /^(\d+)(mb|gb)$/.exec(memory ?? "");
  return match ? Number(match[1]) * (match[2] === "gb" ? 1024 : 1) : undefined;
}

/** The expected `{ app, cpuKind, cpus, memoryMb, volumeGb }` of the fly.toml text. */
export function expectedFromToml(text) {
  const entries = tomlEntries(text);
  return {
    app: tomlValue(entries, "", "app"),
    ...parseSize(tomlValue(entries, "vm", "size")),
    memoryMb: parseMemory(tomlValue(entries, "vm", "memory")),
    volumeGb: VOLUME_GB,
  };
}
