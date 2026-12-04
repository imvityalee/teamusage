/** The lines of one applied edit. `linesAddedExisting` is the part of `linesAdded` that went into a file that was there. */
export interface EditLines {
  linesAdded: number;
  linesAddedExisting: number;
  linesRemoved: number;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const NO_LINES: EditLines = { linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 };
const NOTEBOOK_CHANGES: readonly unknown[] = ["replace", "insert", "delete"];

/** The lines of a patch's hunks by their first character; undefined when the patch is not hunks of lines. */
function patchLines(patch: unknown[]): EditLines | undefined {
  let added = 0;
  let removed = 0;
  for (const hunk of patch) {
    if (!isObj(hunk) || !Array.isArray(hunk.lines)) return undefined;
    for (const line of hunk.lines) {
      if (typeof line !== "string") return undefined;
      if (line.startsWith("+")) added++;
      else if (line.startsWith("-")) removed++;
    }
  }
  return { linesAdded: added, linesAddedExisting: added, linesRemoved: removed };
}

/**
 * The lines of a new file as Claude Code's own totals count them: the content split on line ends, so one more than
 * the file's lines when it ends with a line end, and none for an empty file.
 */
const newFileLines = (content: string): number => (content === "" ? 0 : content.split(/\r?\n/).length);

/**
 * An applied notebook edit: its result names the kind of change and of cell, and no error. It has no patch and says
 * nothing of lines (only the cell's whole old and new text, which the reader does not read), so it is an edit of none.
 * A failed one has an error text for a result, as a failed file edit has.
 */
const isNotebookEdit = (result: Obj): boolean =>
  NOTEBOOK_CHANGES.includes(result.edit_mode) && typeof result.cell_type === "string" && (result.error === undefined || result.error === "");

/**
 * The lines of the edit a tool's result reports: "none" when the result is not an applied edit, undefined when it is
 * one of a shape the reader does not know. A file edit is told by its patch. A new file is `type: create` with an
 * empty patch and its content; an empty patch otherwise is a file written with nothing changed.
 */
export function appliedEdit(result: unknown): EditLines | "none" | undefined {
  if (!isObj(result)) return "none"; // a refused or failed edit has an error text for a result
  const patch = result.structuredPatch;
  if (!Array.isArray(patch)) return isNotebookEdit(result) ? NO_LINES : "none";
  if (result.type === "create") {
    return typeof result.content === "string" ? { ...NO_LINES, linesAdded: newFileLines(result.content) } : undefined;
  }
  return patch.length === 0 ? "none" : patchLines(patch);
}
