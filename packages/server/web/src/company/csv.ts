/** Writing a CSV file: the byte-order mark Excel needs to read Russian, escaping, and the cells that a spreadsheet would run as a formula. */

export type Cell = string | number | null;

export const BOM = "﻿";

/** A text that starts with one of these is a formula to a spreadsheet. */
const STARTS_A_FORMULA = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

/** One cell: a number as it is, nothing as nothing, a text made harmless with an apostrophe when it starts like a formula, then quoted when it has to be. */
export function csvCell(cell: Cell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  const harmless = STARTS_A_FORMULA.test(cell) ? `'${cell}` : cell;
  return NEEDS_QUOTES.test(harmless) ? `"${harmless.replaceAll('"', '""')}"` : harmless;
}

/** The whole file: the mark, then each row ended by a carriage return and a line feed. */
export const csvText = (rows: readonly (readonly Cell[])[]): string => BOM + rows.map((row) => row.map(csvCell).join(",") + "\r\n").join("");
