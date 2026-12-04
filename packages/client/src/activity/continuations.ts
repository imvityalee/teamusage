import path from "node:path";
import type { Session } from "./read-sessions.js";

/** For each log another one was continued in (the log of that id beside it): the log it continues. */
function sources(sessions: ReadonlyMap<string, Session>): Map<string, string> {
  const sourceOf = new Map<string, string>();
  for (const [source, { reading }] of sessions) {
    for (const id of reading.continuedIn) {
      const target = path.join(path.dirname(source), `${id}.jsonl`);
      if (target !== source && sessions.has(target) && !sourceOf.has(target)) sourceOf.set(target, source);
    }
  }
  return sourceOf;
}

/** The first log of the chain of continuations `log` is in; the walk stops where the links would come round. */
function firstLog(log: string, sourceOf: ReadonlyMap<string, string>): string {
  const walked = new Set([log]);
  let first = log;
  for (let source = sourceOf.get(log); source !== undefined && !walked.has(source); source = sourceOf.get(source)) {
    walked.add(source);
    first = source;
  }
  return first;
}

/**
 * Which session each log belongs to, named by the path of the session's first log: a log and the logs it was
 * continued in are one session. A continuation whose source is not among the logs is a session of its own.
 */
export function sessionOfEachLog(sessions: ReadonlyMap<string, Session>): Map<string, string> {
  const sourceOf = sources(sessions);
  return new Map([...sessions.keys()].map((log) => [log, firstLog(log, sourceOf)]));
}
