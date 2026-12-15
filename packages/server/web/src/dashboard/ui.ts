/** The elements of dashboard.html the page's script draws into, looked up once. */

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

export const ui = {
  sub: byId("sub"),
  range: byId("range"),
  from: byId<HTMLInputElement>("from"),
  to: byId<HTMLInputElement>("to"),
  rangeMsg: byId("range-msg"),
  lang: byId("lang"),
  status: byId("status"),
  statusText: byId("status-text"),
  stats: byId("stats"),
  pageHead: byId("page-head"),
  filterbar: byId("filterbar"),
  filterControls: byId("filter-controls"),
  periodBtn: byId("period-btn"),
  periodText: byId("period-text"),
  periodMenu: byId("period-menu"),
  filterBtn: byId("filter-btn"),
  filterText: byId("filter-text"),
  filterMenu: byId("filter-menu"),
  chips: byId("chips"),
};
