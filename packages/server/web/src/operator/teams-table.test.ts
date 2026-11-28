import { describe, expect, test } from "vitest";
import { noon } from "../site/noon.fixture.js";
import { worstCase } from "../site/worst-case.fixture.js";
import { strings } from "./strings.js";
import { NBSP, mountTable } from "./teams-table.fixture.js";
import { TODAY, team, teamsOf, worstTeam } from "./teams.fixture.js";

describe("a long list", () => {
  test("200 teams draw one page of 25 rows, the newest first, and the range says how many there are", () => {
    const m = mountTable(teamsOf(200));
    expect(m.all("tbody tr")).toHaveLength(25);
    expect(m.names()[0]).toBe("Team 200");
    expect(m.names()[24]).toBe("Team 176");
    expect(m.$(".pager-range").textContent).toBe("1–25 of 200");
  });

  test.each([50, 100])("%i rows a page draws that many, and no more", (size) => {
    const m = mountTable(teamsOf(200));
    m.rowsPerPage(size);
    expect(m.all("tbody tr")).toHaveLength(size);
    expect(m.$(".pager-range").textContent).toBe(`1–${size} of 200`);
  });

  test("Next shows the following rows and Previous the first ones again; the last page holds the rest", () => {
    const m = mountTable(teamsOf(60));
    m.step("next");
    expect(m.names()[0]).toBe("Team 35");
    expect(m.names()).toHaveLength(25);
    m.step("next");
    expect(m.names()).toHaveLength(10);
    expect(m.$<HTMLButtonElement>('button[data-step="next"]').disabled).toBe(true);
    m.step("prev");
    m.step("prev");
    expect(m.names()[0]).toBe("Team 60");
  });
});

describe("the worst case", () => {
  const login = worstCase.login;
  const name = worstCase.teamName;

  test("the literals are as long as the server allows: 60 characters of Cyrillic and a 39-character login", () => {
    expect([...name]).toHaveLength(60);
    expect(login).toHaveLength(39);
  });

  test("a team with 1,000,000 rows, 20,000 machines and 2,000 members is drawn as text, with the separators of the language", () => {
    const m = mountTable([worstTeam(name, login)]);
    const cells = m.all("tbody td").map((td) => td.textContent);
    expect(m.names()).toEqual([name]);
    expect(m.$(".team-id").textContent).toBe(worstTeam(name, login).id);
    expect(cells).toContain(`@${login}`);
    expect(cells).toEqual(expect.arrayContaining(["2,000", "20,000", "1,000,000"]));
  });

  test("in Russian the thousands are separated the Russian way", () => {
    const cells = mountTable([worstTeam(name, login)], "ru")
      .all("tbody td.num")
      .map((td) => td.textContent);
    expect(cells).toEqual([`2${NBSP}000`, `20${NBSP}000`, `1${NBSP}000${NBSP}000`]);
  });

  test("the table sits inside its own scroll box, so a wide row never widens the page", () => {
    const m = mountTable([worstTeam(name, login)]);
    expect(m.$(".scroll").contains(m.$("table"))).toBe(true);
  });

  test("a name that holds markup is drawn as the characters it is", () => {
    const m = mountTable([team(1, { name: "<b>bold</b><img src=x onerror=alert(1)>", owner: "<i>me</i>" })]);
    expect(m.names()).toEqual(["<b>bold</b><img src=x onerror=alert(1)>"]);
    expect(m.all("tbody td")[1]?.textContent).toBe("@<i>me</i>");
    expect(m.all("tbody b, tbody i, tbody img")).toEqual([]);
  });

  test("a team with no owner shows a dash, not '@null'", () => {
    const m = mountTable([team(1, { owner: null })]);
    expect(m.all("tbody td")[1]?.textContent).toBe(strings.en.noOwner);
  });
});

describe("no team, and one", () => {
  test("no team shows the sentence and no search box, header, rows or pager", () => {
    const m = mountTable([]);
    expect(m.$("#teams-empty").textContent).toBe("No team has been created yet.");
    expect(m.$(".search").hidden).toBe(true);
    expect(m.all("tbody tr")).toEqual([]);
    expect(m.$(".pager")?.isConnected ?? false).toBe(false);
  });

  test("one team shows one row and the range 1–1 of 1, without the page-size select", () => {
    const m = mountTable([team(1)]);
    expect(m.all("tbody tr")).toHaveLength(1);
    expect(m.$("#teams-empty").textContent).toBe("");
    expect(m.$(".pager-range").textContent).toBe("1–1 of 1");
    expect(m.$(".pager-size").hidden).toBe(true);
    expect(m.$(".pager-steps").hidden).toBe(true);
  });
});

describe("a row", () => {
  test("it holds the name with its public id under it, the owner, the day created, three counts and the last sync", () => {
    const m = mountTable([team(5, { name: "Acme", owner: "acme-admin", createdAt: noon("2026-03-02"), members: 3, machines: 4, usageRows: 5_120 })]);
    const [who, owner, created, members, machines, rows, sync] = m.all("tbody td");
    expect(who?.querySelector(".team-name")?.textContent).toBe("Acme");
    expect(who?.querySelector(".team-id")?.textContent).toBe(team(5).id);
    expect(owner?.textContent).toBe("@acme-admin");
    expect(created?.textContent).toBe("Mar 2, 2026");
    expect([members, machines, rows].map((td) => td?.textContent)).toEqual(["3", "4", "5,120"]);
    expect([members, machines, rows].map((td) => td?.className)).toEqual(["num", "num", "num"]);
    expect(sync?.textContent).toBe("Nov 28, 2026");
  });

  test("nothing in the table is a link or a button but the column heads: it opens nothing and changes nothing", () => {
    const m = mountTable(teamsOf(3));
    expect(m.all("tbody a, tbody button, tbody input")).toEqual([]);
  });

  test("the columns are the seven the page names, each head a sort button", () => {
    const m = mountTable(teamsOf(3));
    expect(m.all("thead th").map((th) => th.textContent?.replace(/[↑↓]/g, ""))).toEqual(["Team", "Owner", "Created", "Members", "Machines", "Usage rows", "Last sync"]);
    expect(m.all("thead button").map((b) => b.dataset.sort)).toEqual(["name", "owner", "created", "members", "machines", "rows", "lastSync"]);
  });
});

describe("Not syncing", () => {
  const pills = (m: ReturnType<typeof mountTable>) => m.all("tbody tr").map((tr) => tr.querySelector(".badge.warn")?.textContent ?? null);

  test("a team with machines and no sync for 7 days, or ever, has the pill beside its day, or 'Never'", () => {
    const m = mountTable([
      team(1, { machines: 2, lastSyncAt: noon("2026-11-21") }),
      team(2, { machines: 2, lastSyncAt: null }),
      team(3, { machines: 2, lastSyncAt: noon("2026-11-22") }),
    ]);
    const byName = (name: string) => m.all("tbody tr").find((tr) => tr.querySelector(".team-name")?.textContent === name) as HTMLElement;
    expect(byName("Team 1").querySelector(".badge.warn")?.textContent).toBe("Not syncing");
    expect(byName("Team 1").querySelector(".sync-cell")?.textContent).toContain("Nov 21, 2026");
    expect(byName("Team 2").querySelector(".badge.warn")?.textContent).toBe("Not syncing");
    expect(byName("Team 2").querySelector(".sync-cell")?.textContent).toContain("Never");
    expect(byName("Team 3").querySelector(".badge")).toBeNull();
  });

  test("a team with no machine has no last sync and no pill", () => {
    const m = mountTable([team(1, { machines: 0, lastSyncAt: null })]);
    expect(pills(m)).toEqual([null]);
    expect(m.all(".sync-cell").map((td) => td.textContent)).toEqual(["Never"]);
  });

  test("it counts from the day the table was given", () => {
    const m = mountTable([team(1, { machines: 1, lastSyncAt: noon("2026-11-21") })]);
    expect(TODAY).toBe("2026-11-28");
    expect(pills(m)).toEqual(["Not syncing"]);
  });
});

describe("sorting", () => {
  const teams = [
    team(1, { name: "Beta", owner: "carol", members: 5 }),
    team(2, { name: "alpha", owner: "Bob", members: 9 }),
    team(3, { name: "Gamma", owner: null, members: 1 }),
  ];

  test("a press on Team sorts from A, a second press turns it round; the table is read again after each", () => {
    const m = mountTable(teams);
    expect(m.names()).toEqual(["Gamma", "alpha", "Beta"]);
    m.sortBy("name");
    expect(m.names()).toEqual(["alpha", "Beta", "Gamma"]);
    m.sortBy("name");
    expect(m.names()).toEqual(["Gamma", "Beta", "alpha"]);
  });

  test("Members starts with the most, and only the sorted column is marked", () => {
    const m = mountTable(teams);
    m.sortBy("members");
    expect(m.names()).toEqual(["alpha", "Beta", "Gamma"]);
    expect(m.all("thead th[aria-sort]").map((th) => th.getAttribute("aria-sort"))).toEqual(["descending"]);
    expect(m.$('th[aria-sort] button[data-sort="members"]')).not.toBeNull();
    m.sortBy("members");
    expect(m.$("th[aria-sort]").getAttribute("aria-sort")).toBe("ascending");
  });

  test("the newest first is marked from the start", () => {
    const m = mountTable(teams);
    expect(m.$("th[aria-sort]").getAttribute("aria-sort")).toBe("descending");
    expect(m.$("th[aria-sort] button").dataset.sort).toBe("created");
  });

  test("the sort button that was pressed is still the same element afterwards, so focus stays on it", () => {
    const m = mountTable(teams);
    const button = m.$('button[data-sort="owner"]');
    m.sortBy("owner");
    expect(m.$('button[data-sort="owner"]')).toBe(button);
    expect(button.isConnected).toBe(true);
  });

  test("a new sort starts again from the first page", () => {
    const m = mountTable(teamsOf(60));
    m.step("next");
    m.sortBy("name");
    expect(m.$(".pager-range").textContent).toBe("1–25 of 60");
  });
});

describe("search", () => {
  const teams = [team(1, { name: "Acme", owner: "zed" }), team(2, { name: "Beta", owner: "acme-ops" }), team(3, { name: "Gamma", owner: "ann" })];

  test("a part of a name or of a login keeps the rows that hold it; the table and range are read again", () => {
    const m = mountTable(teams);
    m.type("ACME");
    expect(m.names().sort()).toEqual(["Acme", "Beta"]);
    expect(m.$(".pager-range").textContent).toBe("1–2 of 2");
    m.type("gam");
    expect(m.names()).toEqual(["Gamma"]);
    m.type("");
    expect(m.names()).toHaveLength(3);
  });

  test("a query nothing matches says so with the query in the sentence, and hides the table", () => {
    const m = mountTable(teams);
    m.type("  nobody ");
    expect(m.names()).toEqual([]);
    expect(m.$("#teams-empty").textContent).toBe("No team matches “nobody”.");
    expect(m.$(".scroll").hidden).toBe(true);
    m.type("acme");
    expect(m.$("#teams-empty").textContent).toBe("");
    expect(m.$(".scroll").hidden).toBe(false);
  });

  test("the sentence is said by a live region that is never taken out of the document: the same node before and after, only its text changes", () => {
    const m = mountTable(teams);
    const region = m.$("#teams-empty");
    expect(region.getAttribute("role")).toBe("status");
    expect(region.hidden).toBe(false);
    m.type("nobody");
    expect(m.$("#teams-empty")).toBe(region);
    expect(region.isConnected).toBe(true);
    expect(region.hidden).toBe(false);
    expect(region.textContent).toBe("No team matches “nobody”.");
    m.type("");
    expect(m.$("#teams-empty")).toBe(region);
    expect(region.textContent).toBe("");
  });

  test("the table is named by the heading the page gives", () => {
    expect(mountTable(teams).$("table").getAttribute("aria-labelledby")).toBe("teams-title");
  });

  test("a query that is markup is shown as text in the sentence", () => {
    const m = mountTable(teams);
    m.type("<b>x</b>");
    expect(m.$("#teams-empty").textContent).toBe("No team matches “<b>x</b>”.");
    expect(m.all("#teams-empty b")).toEqual([]);
  });

  test("a search starts again from the first page and keeps the sort", () => {
    const m = mountTable(teamsOf(120));
    m.step("next");
    m.type("Team 1");
    expect(m.$(".pager-range").textContent).toBe("1–25 of 32");
    expect(m.names()[0]).toBe("Team 120");
  });
});

describe("Russian", () => {
  test("the heads, the search box and the sentences are Russian, and switching language keeps the sort and the rows", () => {
    const m = mountTable(teamsOf(3));
    m.sortBy("members");
    m.setLang("ru");
    const { colTeam, colOwner, colCreated, colMembers, colMachines, colRows, colLastSync } = strings.ru;
    expect(m.all("thead th").map((th) => th.textContent?.replace(/[↑↓]/g, ""))).toEqual([colTeam, colOwner, colCreated, colMembers, colMachines, colRows, colLastSync]);
    expect(m.$("th[aria-sort] button").dataset.sort).toBe("members");
    expect(m.$<HTMLInputElement>("input[type=search]").placeholder).toBe(strings.ru.searchPlaceholder);
    expect(m.names()).toEqual(["Team 3", "Team 2", "Team 1"]);
  });

  test("the empty sentence is Russian too", () => {
    const m = mountTable([], "ru");
    expect(m.$("#teams-empty").textContent).toBe(strings.ru.empty);
  });
});

describe("leaving", () => {
  test("forget takes every team off the table and the query out of the search box", () => {
    const m = mountTable(teamsOf(5));
    m.type("Team 2");
    m.table.forget();
    expect(m.all("tbody tr")).toEqual([]);
    expect(m.$<HTMLInputElement>("input[type=search]").value).toBe("");
    expect(m.win.document.body.textContent).not.toContain("Team 2");
    expect(m.win.document.body.textContent).not.toContain(team(2).id);
  });
});
