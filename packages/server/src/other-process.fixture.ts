import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./other-process.fixture.mjs", import.meta.url));

/** The other process holding the write lock: when it took it (epoch ms), and its exit code once it has committed. */
export type OtherProcess = { lockedAt: number; exited: Promise<number | null> };

/**
 * Starts another process that takes the write lock of the database `file` and holds it for `holdMs`; resolves as soon
 * as it says it holds it, and rejects when it ends without saying so.
 */
export function otherProcessLocks(file: string, holdMs: number): Promise<OtherProcess> {
  const child = spawn(process.execPath, [SCRIPT, file, String(holdMs)], { stdio: ["ignore", "pipe", "inherit"] });
  const exited = new Promise<number | null>((resolve) => child.once("exit", resolve));
  return new Promise((resolve, reject) => {
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
      const locked = /^locked (\d+)\n/.exec(out);
      if (locked) resolve({ lockedAt: Number(locked[1]), exited });
    });
    child.once("error", reject);
    void exited.then((code) => reject(new Error(`the other process exited with ${code} before it held the lock`)));
  });
}
