import { randomBytes } from "node:crypto";
import { machineId, readOsId } from "./machine.js";

/**
 * The machine id, derived from the email and a seed: the OS identifier, else the stored random seed, else a new
 * random seed (`generated` → the caller persists `seed`). Either way one seed gives one id per email.
 */
export function currentMachineId(
  email: string,
  storedSeed: string | undefined,
): { id: string; fromOs: boolean; generated: boolean; seed?: string } {
  const osId = readOsId();
  if (osId) return { id: machineId(email, osId), fromOs: true, generated: false };
  if (storedSeed) return { id: machineId(email, storedSeed), fromOs: false, generated: false, seed: storedSeed };
  const seed = randomBytes(16).toString("hex");
  return { id: machineId(email, seed), fromOs: false, generated: true, seed };
}
