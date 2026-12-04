/** The longest version kept. */
const MAX_VERSION_CHARS = 32;
/** Digits and dots, then an optional pre-release tag: 0.5.0, 0.5.0-beta.1. */
const VERSION = /^\d+(\.\d+)*(-[0-9A-Za-z]+([.-][0-9A-Za-z]+)*)?$/;
/** How the client names itself in `User-Agent`: its name, a slash and its version first. */
const CLIENT = /^teamusage\/(\S*)/;

/**
 * The version of the client that sent a request, from its `User-Agent` header: null when the header is missing, is
 * another program's, or names no short version. A sync is never refused over it.
 */
export function clientVersionOf(userAgent: string | undefined): string | null {
  const version = CLIENT.exec(userAgent ?? "")?.[1];
  return version !== undefined && version.length <= MAX_VERSION_CHARS && VERSION.test(version) ? version : null;
}
