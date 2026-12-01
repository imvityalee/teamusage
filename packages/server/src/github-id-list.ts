const GITHUB_ID = /^[1-9]\d{0,15}$/;

/** GitHub user ids separated by commas, spaces around a comma allowed, at most `max`; throws `message` for anything else. */
export function parseGithubIds(value: string, max: number, message: string): number[] {
  const ids = value.split(/ *, */);
  // A sixteen-digit id above Number.MAX_SAFE_INTEGER would be read as another id.
  if (ids.length > max || !ids.every((id) => GITHUB_ID.test(id) && Number.isSafeInteger(Number(id)))) {
    throw new Error(message);
  }
  return ids.map(Number);
}
