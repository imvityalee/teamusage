import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { tc } from "./strings.js";

/** "Hide names" / "Show names": reloads the page with `names=off` kept in the address, or without it, so that a link or a shared screen carries no name. */

/** The page's path and query with `names=off` set or taken out; the team and the date stay as they are. */
export function withNames(search: string, pathname: string, namesOff: boolean): string {
  const query = new URLSearchParams(search);
  if (namesOff) query.set("names", "off");
  else query.delete("names");
  const text = query.toString();
  return text === "" ? pathname : `${pathname}?${text}`;
}

export function namesSwitch(doc: Document, lang: Lang, hidden: boolean): HTMLButtonElement {
  const button = h(doc, "button", { type: "button", class: "btn quiet compact" }, tc(lang, hidden ? "namesShow" : "namesHide")) as HTMLButtonElement;
  button.addEventListener("click", () => location.assign(withNames(location.search, location.pathname, !hidden)));
  return button;
}
