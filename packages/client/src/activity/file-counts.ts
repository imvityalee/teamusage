/** How many log files were counted, passed over (not a known company's, or unreadable), or of an unknown shape. */
export interface FileCounts {
  read: number;
  skipped: number;
  unrecognised: number;
}

export const noFiles = (): FileCounts => ({ read: 0, skipped: 0, unrecognised: 0 });

/** Tallies a log that gave nothing: of an unknown shape, or one that could not be read. */
export function countFailed(files: FileCounts, status: "unrecognised" | "unreadable"): void {
  files[status === "unrecognised" ? "unrecognised" : "skipped"]++;
}
