import type { AttentionEntry, CompanyView } from "@teamusage/shared";
import { h } from "../dom.js";
import { count, longDate } from "../format.js";
import { locale, type Lang } from "../lang.js";
import { pluralKey } from "../site/plural-key.js";
import { dayOfTime } from "./people-data.js";
import { tc } from "./strings.js";

/**
 * Needs attention: the two lists of people not seen for 7 days and for 30 (name viewers), or only the two counts (a name
 * viewer who asked for a view without names); nothing when the answer holds neither.
 */

function detail(lang: Lang, entry: AttentionEntry): string {
  const active = entry.lastActiveDay === null ? tc(lang, "noUsageSixMonths") : tc(lang, "lastActiveOn", { date: longDate(entry.lastActiveDay, locale(lang)) });
  const synced = entry.lastSyncAt === null ? tc(lang, "neverSynced") : tc(lang, "syncedOn", { date: longDate(dayOfTime(entry.lastSyncAt), locale(lang)) });
  return `${active} · ${synced}`;
}

function listOf(doc: Document, lang: Lang, title: string, entries: readonly AttentionEntry[], names: ReadonlyMap<number, string>): HTMLElement {
  const items =
    entries.length === 0
      ? [h(doc, "li", {}, tc(lang, "attentionNone"))]
      : entries.map((e) => h(doc, "li", {}, h(doc, "span", { class: "attention-name", dir: "auto" }, names.get(e.memberId) ?? tc(lang, "memberFallback", { id: e.memberId })), h(doc, "span", { class: "attention-detail" }, detail(lang, e))));
  return h(doc, "div", { class: "attention-group" }, h(doc, "h3", {}, title), h(doc, "ul", { class: "attention-list" }, ...items));
}

export function attentionSection(doc: Document, lang: Lang, view: CompanyView): HTMLElement | null {
  const title = h(doc, "h2", {}, tc(lang, "attentionTitle"));
  if (view.attention !== undefined) {
    const names = new Map((view.people ?? []).map((p) => [p.memberId, p.name]));
    const { notSeen7, notSeen30 } = view.attention;
    return h(doc, "section", { class: "block attention" }, title, h(doc, "p", { class: "block-note" }, tc(lang, "attentionNote")), listOf(doc, lang, tc(lang, "attention7Title"), notSeen7, names), listOf(doc, lang, tc(lang, "attention30Title"), notSeen30, names));
  }
  if (view.attentionCounts === undefined) return null;
  const { notSeen7, notSeen30 } = view.attentionCounts;
  const items = [
    h(doc, "li", {}, tc(lang, pluralKey(lang, "count7", notSeen7), { n: count(lang, notSeen7) })),
    h(doc, "li", {}, tc(lang, pluralKey(lang, "count30", notSeen30), { n: count(lang, notSeen30) })),
  ];
  return h(doc, "section", { class: "block attention" }, title, h(doc, "ul", { class: "attention-list counts" }, ...items));
}
