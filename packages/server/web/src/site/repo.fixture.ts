// Test helper only: files of the repository the pages' tests hold the pages to.
import { readFileSync } from "node:fs";

/** A file of the repository, by its path from the repository's root. */
export const repoFile = (path: string): string => readFileSync(new URL(`../../../../../${path}`, import.meta.url), "utf8");

/** The version of the client this release publishes, which every `npx -y teamusage@…` a page shows must name. */
export const CLIENT_VERSION = (JSON.parse(repoFile("packages/client/package.json")) as { version: string }).version;
