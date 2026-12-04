import type { CompanyView } from "@teamusage/shared";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { reportCsv } from "./report-csv.js";
import { tc } from "./strings.js";

/** "Download the report": the file is written here from the answer the page holds, in a Blob and a link; no request goes out and the server stores nothing. */

/** The browser gets a moment to start the download before the address of the Blob is given up. */
const REVOKE_AFTER_MS = 1000;

function download(doc: Document, csv: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = h(doc, "a", { href: url, download: fileName, hidden: "" });
  doc.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

export function reportButton(doc: Document, lang: Lang, teamName: string, view: CompanyView): HTMLButtonElement {
  const button = h(doc, "button", { type: "button", class: "btn quiet compact" }, tc(lang, "reportButton")) as HTMLButtonElement;
  button.addEventListener("click", () => download(doc, reportCsv(lang, teamName, view), `teamusage-company-${view.to}.csv`));
  return button;
}
