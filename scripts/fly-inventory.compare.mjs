// The comparison of fly-inventory.mjs, a pure function of what is expected and of the JSON `fly <command> --json`
// printed. A field it needs and does not find is a line of its own ("could not read ..."), and so is a `fly` call that
// failed (`{ flyFailed: <exit status> }` in place of its list), never a pass.
// The field names are the ones flyctl is expected to print and have not been checked against a live account:
//   apps      [{ Name }]
//   machines  [{ id, config: { guest: { cpu_kind, cpus, memory_mb } } }]
//   volumes   [{ id, size_gb }]
//   ips       [{ Address, Type }] where Type is "shared_v4", "v6", "private_v6" or (dedicated) "v4"

/** Types of address a service of shared IPv4 and IPv6 may hold. */
const EXPECTED_ADDRESS_TYPES = ["shared_v4", "v6", "private_v6"];

const sizeLabel = ({ cpuKind, cpus, memoryMb }) => `${cpuKind}-cpu-${cpus}x with ${memoryMb} MB`;
/** How an item of a list is named in a line: by its id, or by its place in the list. */
const named = (noun, id, index) => `${noun} ${id ?? `#${index + 1}`}`;

/** The line for a `fly` call that failed: its exit status, or none when it was killed or could not start. */
const flyFailedLine = (status, many) =>
  `fly failed ${status === null ? "without an exit status" : `with exit status ${status}`} when it listed the ${many}`;

/**
 * The lines for a list: when `count` is given, one if the list does not hold exactly that many; then those of `each`
 * for every item. The first two items name what the list holds, in the singular and in the plural.
 */
function listProblems(list, [one, many], count, each) {
  if (list !== null && typeof list === "object" && "flyFailed" in list) return [flyFailedLine(list.flyFailed, many)];
  if (!Array.isArray(list)) return [`could not read the list of ${many}`];
  const lines = count !== undefined && list.length !== count ? [`expected ${count} ${count === 1 ? one : many}, found ${list.length}`] : [];
  return [...lines, ...list.flatMap(each)];
}

function appProblems(expected, apps) {
  const lines = listProblems(apps, ["app", "apps"], undefined, (app) => {
    if (typeof app?.Name !== "string") return ["could not read the name of an app"];
    return app.Name === expected.app ? [] : [`unexpected app "${app.Name}"`];
  });
  const missing = Array.isArray(apps) && !apps.some((app) => app?.Name === expected.app);
  return missing ? [...lines, `the app "${expected.app}" is not in the account`] : lines;
}

function machineProblems(expected, machines) {
  return listProblems(machines, ["machine", "machines"], 1, (machine, index) => {
    const name = named("machine", machine?.id, index);
    const guest = machine?.config?.guest;
    const found = { cpuKind: guest?.cpu_kind, cpus: guest?.cpus, memoryMb: guest?.memory_mb };
    if (Object.values(found).includes(undefined)) return [`could not read the size of ${name}`];
    const same = Object.keys(found).every((key) => found[key] === expected[key]);
    return same ? [] : [`${name} is ${sizeLabel(found)}; fly.toml names ${sizeLabel(expected)}`];
  });
}

function volumeProblems(expected, volumes) {
  return listProblems(volumes, ["volume", "volumes"], 1, (volume, index) => {
    const name = named("volume", volume?.id, index);
    if (typeof volume?.size_gb !== "number") return [`could not read the size of ${name}`];
    return volume.size_gb === expected.volumeGb ? [] : [`${name} is ${volume.size_gb} GB; it must be ${expected.volumeGb} GB`];
  });
}

function addressProblems(ips) {
  return listProblems(ips, ["address", "addresses"], undefined, (ip, index) => {
    const where = ip?.Address ?? `#${index + 1}`;
    if (ip?.Type === "v4") return [`dedicated IPv4 address ${where}; only a shared one is expected`];
    return EXPECTED_ADDRESS_TYPES.includes(ip?.Type) ? [] : [`could not read the type of address ${where}`];
  });
}

/** One line for each thing in the account that is not expected; `found` holds the parsed JSON of each listing. */
export function inventoryProblems(expected, found) {
  return [
    ...appProblems(expected, found.apps),
    ...machineProblems(expected, found.machines),
    ...volumeProblems(expected, found.volumes),
    ...addressProblems(found.ips),
  ];
}
