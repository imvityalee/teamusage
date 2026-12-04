import type { CompanyView } from "@teamusage/shared";
import type { Lang } from "../lang.js";
import { emptyState } from "./empty-state.js";
import { groupsSection } from "./groups-table.js";
import { ownScore } from "./own-score.js";
import { stageSection } from "./stage-bar.js";
import { tiles } from "./tiles.js";
import { trendSection } from "./trend.js";

/** The blocks under the title row, each in a container of company.html, drawn only when the answer holds its part. */

export const SLOT_IDS = ["own-score", "tiles", "stages", "trend", "groups", "empty"] as const;
type SlotId = (typeof SLOT_IDS)[number];
export type Slots = Record<SlotId, HTMLElement>;

export function slotsOf(doc: Document): Slots {
  return Object.fromEntries(SLOT_IDS.map((id) => [id, doc.getElementById(id) as HTMLElement])) as Slots;
}

/** The container holds `block`, or nothing and is hidden. */
function put(slot: HTMLElement, block: HTMLElement | null): void {
  slot.replaceChildren(...(block === null ? [] : [block]));
  slot.hidden = block === null;
}

/** A team without a member and without a group: the answer holds only zeros. */
const isEmptyTeam = (view: CompanyView): boolean => view.tiles?.connected === 0 && (view.groups ?? []).length === 0;

/** `managerOf`: the id of the team when the person may open its team page (owner, admin); null otherwise. */
export function drawBody(doc: Document, lang: Lang, view: CompanyView, slots: Slots, managerOf: string | null): void {
  const empty = isEmptyTeam(view);
  const { stages, trend } = view;
  put(slots["own-score"], view.me === undefined ? null : ownScore(doc, lang, view.me, view.tiles === undefined));
  put(slots.tiles, empty ? null : tiles(doc, lang, view));
  put(slots.stages, empty || stages === undefined ? null : stageSection(doc, lang, stages));
  put(slots.trend, empty || trend === undefined ? null : trendSection(doc, lang, trend));
  put(slots.groups, empty || view.groups === undefined ? null : groupsSection(doc, lang, view.groups));
  put(slots.empty, empty ? emptyState(doc, lang, managerOf) : null);
}
