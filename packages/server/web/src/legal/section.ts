/** One section of a legal page: its heading and paragraphs. */
export type LegalSection = { heading: string; paragraphs: string[] };

/** A section of the owner's text. */
export function facts(heading: string, ...paragraphs: string[]): LegalSection {
  return { heading, paragraphs };
}
