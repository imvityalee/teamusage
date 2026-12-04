import type { CompanyView } from "@teamusage/shared";
import type { Lang } from "../lang.js";
import { attentionSection } from "./attention.js";
import { emptyState } from "./empty-state.js";
import { openEvidenceDialog } from "./evidence-dialog.js";
import { ownEvidence } from "./evidence.js";
import { groupsSection } from "./groups-table.js";
import { ownScore } from "./own-score.js";
import { DEFAULT_SORT } from "./people-sort.js";
import { peopleSection, type PeopleState } from "./people-table.js";
import { seatsSection } from "./seats.js";
import { stageSection } from "./stage-bar.js";
import { tiles } from "./tiles.js";
import { trendSection } from "./trend.js";

/** The blocks under the title row, each in a container of company.html, drawn only when the answer holds its part. */

export const SLOT_IDS = ["own-score", "own-evidence", "tiles", "stages", "trend", "groups", "people", "attention", "seats", "empty"] as const;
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
export const isEmptyTeam = (view: CompanyView): boolean => view.tiles?.connected === 0 && (view.groups ?? []).length === 0;

/** The people table's sort lives here, so that a repaint (the language) keeps it. */
const peopleState: PeopleState = { sort: DEFAULT_SORT };

/** `team` is the team's id; `managerOf` is the same id when the person may open its team page (owner, admin), null otherwise. */
export function drawBody(doc: Document, lang: Lang, view: CompanyView, slots: Slots, access: { team: string; managerOf: string | null }): void {
  const empty = isEmptyTeam(view);
  const { stages, trend, seats } = view;
  const evidence = { doc, lang, team: access.team, to: view.to, clients: view.clients ?? [] };
  const people = peopleSection(doc, lang, view, { open: (person, opener) => openEvidenceDialog(evidence, person, opener) }, peopleState);
  put(slots["own-score"], view.me === undefined ? null : ownScore(doc, lang, view.me, view.tiles === undefined));
  put(slots["own-evidence"], view.me === undefined ? null : ownEvidence(doc, lang, view.me.evidence));
  put(slots.tiles, empty ? null : tiles(doc, lang, view));
  put(slots.stages, empty || stages === undefined ? null : stageSection(doc, lang, stages));
  put(slots.trend, empty || trend === undefined || trend.length === 0 ? null : trendSection(doc, lang, trend));
  put(slots.groups, empty || view.groups === undefined ? null : groupsSection(doc, lang, view.groups));
  put(slots.people, empty ? null : people);
  put(slots.attention, empty ? null : attentionSection(doc, lang, view));
  put(slots.seats, empty || seats === undefined ? null : seatsSection(doc, lang, seats));
  put(slots.empty, empty ? emptyState(doc, lang, access.managerOf) : null);
}
