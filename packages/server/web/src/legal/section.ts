/** One part of a legal page: a heading and its paragraphs. */
export type LegalSection = { heading: string; paragraphs: string[] };

/** A section of the owner's text. */
export function facts(heading: string, ...paragraphs: string[]): LegalSection {
  return { heading, paragraphs };
}
