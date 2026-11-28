import { runAdmin } from "./admin.js";
import type { Db } from "./db.js";

/** Runs `teamusage-admin argv` on `db`, hosted or self-hosted; `pause` is the wait between slices, a no-op unless a test counts it. */
export function run(db: Db, argv: string[], env: Record<string, string | undefined> = {}, pause: () => void = () => {}) {
  const lines: string[] = [];
  const code = runAdmin(db, argv, (l) => lines.push(l), env, pause);
  return { code, lines };
}
