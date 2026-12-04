/** Writing a CSV file: the byte-order mark Excel needs to read Russian, the separator of the page's language, escaping, and the cells that a spreadsheet would run as a formula. */

export type Cell = string | number | null;

/** What separates the cells: Excel with a decimal comma (Russian settings) lists with a semicolon, every other with a comma. */
export type Separator = "," | ";";

export const BOM = "\uFEFF";

/** A text that starts with one of these is a formula to a spreadsheet. */
const STARTS_A_FORMULA = /^[=+\-@\t\r]/;

/** One cell: a number as it is, nothing as nothing, a text made harmless with an apostrophe when it starts like a formula, then quoted when it holds a quote, a line break or the separator. */
export function csvCell(cell: Cell, separator: Separator = ","): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  const harmless = STARTS_A_FORMULA.test(cell) ? `'${cell}` : cell;
  const needsQuotes = /["\r\n]/.test(harmless) || harmless.includes(separator);
  return needsQuotes ? `"${harmless.replaceAll('"', '""')}"` : harmless;
}

/** The whole file: the mark, then each row ended by a carriage return and a line feed. */
export const csvText = (rows: readonly (readonly Cell[])[], separator: Separator = ","): string =>
  BOM + rows.map((row) => row.map((cell) => csvCell(cell, separator)).join(separator) + "\r\n").join("");
