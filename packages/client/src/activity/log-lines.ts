/**
 * The longest line the reader holds, in characters. The longest line of a real log seen so far is about 2 million; a
 * text in JavaScript cannot be longer than about 500 million, and building one that long ends the process.
 */
export const MAX_LINE_CHARS = 64 * 1024 * 1024;

/**
 * The lines of a text that arrives in chunks, without their line ends. A line longer than `maxChars` is left out and
 * told to `leftOut`, and no more than `maxChars` of it and one chunk are ever held. A last line without a line end is
 * given too.
 */
export async function* splitLines(chunks: AsyncIterable<string>, maxChars: number, leftOut: () => void = () => {}): AsyncGenerator<string> {
  let held = "";
  let tooLong = false;
  for await (const chunk of chunks) {
    let start = 0;
    for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", start)) {
      if (!tooLong && held.length + (end - start) <= maxChars) yield held + chunk.slice(start, end);
      else leftOut();
      held = "";
      tooLong = false;
      start = end + 1;
    }
    tooLong ||= held.length + (chunk.length - start) > maxChars;
    held = tooLong ? "" : held + chunk.slice(start);
  }
  if (tooLong) leftOut();
  else if (held !== "") yield held;
}

/** The line as JSON; undefined for a broken line (a half-written last line, for one). */
export function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}
