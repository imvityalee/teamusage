const SVG_NS = "http://www.w3.org/2000/svg";

/** An SVG element with its attributes; numbers and text only ever go in as attribute values. */
export function svgEl(doc: Document, tag: "svg" | "rect", attrs: Record<string, string | number>): SVGElement {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}
