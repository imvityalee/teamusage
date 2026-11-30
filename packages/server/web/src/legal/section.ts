/** One section of a legal page: its heading and paragraphs. */
export type LegalSection = { heading: string; paragraphs: string[] };

/** A section of a legal page, from its heading and paragraphs. */
export function section(heading: string, ...paragraphs: string[]): LegalSection {
  return { heading, paragraphs };
}
