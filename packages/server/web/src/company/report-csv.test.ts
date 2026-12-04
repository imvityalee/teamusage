import type { CompanyView } from "@teamusage/shared";
import { describe, expect, test } from "vitest";
import { GROUP_COUNTS, GROUP_ROWS, stagesOf, TO } from "./company.fixture.js";
import { CLIENTS, PEOPLE, ZHANNA, AIBEK } from "./people.fixture.js";
import { reportCsv } from "./report-csv.js";

/** A small answer for a name viewer: two people, one named like a formula and one with a quote, a comma and Cyrillic. */
const view = (): CompanyView => ({
  scoreVersion: 1,
  to: TO,
  scoreAccounts: "company",
  tiles: {
    connected: 2, coverage: null, activePeople: 2, medianScore: 60, tokens: 1000, tokensByAgent: [], modelMix: [], engagedShare: null, work: null,
  },
  stages: { daily: 1, regular: 1, occasional: 0, not_started: 0, not_connected: 0 },
  groups: GROUP_ROWS.slice(0, 1),
  people: [{ ...AIBEK, name: "=cmd|' /C calc'!A0" }, { ...ZHANNA, name: 'Ann "Bo", Иванова', groupId: null, isNew: true, engagedDays: null, fileEdits: null, sessions: null, lastActiveDay: null, completeness: { lastSyncAt: null, sentWorkCounts: false, unlabelledShare: null } }],
  clients: CLIENTS,
});

const RULES = [
  '"An active day is a day with at least 100,000 tokens: input, output and cache writes. Cache reads are not counted."',
  '"Regularity: 50 × (active days ÷ 16), at most 50 points."',
  "Consistency: 5 points for each of the 4 blocks of 7 days that holds an active day.",
  '"Depth: 10 points each time the median active day is ten times larger, starting from 100,000 tokens; at most 30 points."',
  "Not started: fewer than 2 active days.",
  '"Daily: at least 15 active days, with an active day in every block."',
  '"Regular: at least 8 active days, with an active day in at least 3 blocks."',
  "Occasional: everyone else.",
  "People who joined less than 28 days ago are marked “New”: their window holds days from before they joined.",
  "An engaged day is a day with at least one applied file edit.",
  "Lines in applied edits are the lines Claude Code wrote in edits that were applied; later deletions are not followed. The lines in existing files leave out new files.",
  '"A session is one conversation with Claude Code. Clearing the context starts a new one, so one person\'s long chat and another\'s eight short ones can be the same work. The number is here to compare with Claude\'s own dashboard; it is not part of the score and is never used to compare people."',
  '"Gaps make the figures too low, never too high."',
];

const HEAD = ["Company view report", "Team,Acme Engineering", "Last day of the window,2026-12-04", "Formula version,1", "Accounts counted,Counting company accounts only", "", "Rules"];
const SUMMARY = ["", "Summary", "Daily,1", "Regular,1", "Occasional,0", "Not started,0", "Not connected,0", "People connected,2", "People with an active day,2", "Median score,60", "Tokens in 28 days,1000"];
const GROUPS = ["", "Groups", "Group,People connected,Headcount,Daily,Regular,Occasional,Not started,Not connected,Median score", "Mobile,9,12,4,3,2,0,3,70"];
const PEOPLE_ROWS = [
  "",
  "People",
  "Name,Group,Plans,Stage,Score,New,Active days,Engaged days,File edits,Sessions,Last usage,Last sync,Work counts sent,Plugin version,Tokens without an account label (%)",
  "'=cmd|' /C calc'!A0,Mobile,Claude Team Premium,Daily,83,,20,15,300,40,2026-12-03,2026-12-03T10:00:00.000Z,Yes,0.5.0,0",
  '"Ann ""Bo"", Иванова",,Claude Max 5x,Regular,61,New,9,,,,,,No,,',
];
const RU_HEAD = ["Отчёт по компании", "Команда;Acme Engineering", "Последний день окна;2026-12-04", "Версия формулы;1", "Какие аккаунты учитываются;Учитываются только корпоративные аккаунты", "", "Правила"];
const RU_RULES = [
  "Активный день — день, в который использовано не меньше 100\u00a0000 токенов: входных, выходных и записи в кеш. Чтение из кеша не считается.",
  "Регулярность: 50 × (активные дни ÷ 16), не больше 50 баллов.",
  "Постоянство: 5 баллов за каждый из 4 блоков по 7 дней, в котором был активный день.",
  '"Глубина: 10 баллов за каждое увеличение медианы активного дня в десять раз, начиная с 100\u00a0000 токенов; не больше 30 баллов."',
  "Не начато: меньше 2 активных дней.",
  "Ежедневно: не меньше 15 активных дней, и активный день есть в каждом блоке.",
  "Регулярно: не меньше 8 активных дней, и активный день есть хотя бы в 3 блоках.",
  "Изредка: все остальные.",
  "Участники, подключившиеся меньше 28 дней назад, помечены словом «Недавно»: в их окне есть дни до подключения.",
  "День с правками — день, в который применена хотя бы одна правка файла.",
  '"Строки в применённых правках — строки, которые Claude Code записал в применённых правках; последующие удаления не учитываются. Строки в существующих файлах — те из них, что добавлены в файлы, которые уже были; новые файлы сюда не входят."',

  '"Сессия — один разговор с Claude Code. После очистки контекста начинается новая, поэтому один длинный разговор и восемь коротких могут быть одной и той же работой. Число показано, чтобы сверить его с дашбордом Claude; в балл оно не входит, и людей по нему не сравнивают."',

  "Из-за пробелов в данных цифры занижаются, но не завышаются.",
];
const RU_SUMMARY = ["", "Сводка", "Ежедневно;1", "Регулярно;1", "Изредка;0", "Не начато;0", "Нет подключения;0", "Подключено участников;2", "Участники с активным днём;2", "Медианный балл;60", "Токены за 28 дней;1000"];
const RU_GROUPS = ["", "Группы", "Группа;Подключено участников;Численность;Ежедневно;Регулярно;Изредка;Не начато;Нет подключения;Медианный балл", "Mobile;9;12;4;3;2;0;3;70"];
const RU_PEOPLE = [
  "",
  "Участники",
  "Имя;Группа;Тарифы;Стадия;Балл;Недавно;Активные дни;Дни с правками;Правки файлов;Сессии;Последнее использование;Последняя отправка;Показатели работы отправляются;Версия плагина;Токены без метки аккаунта (%)",
  "'=cmd|' /C calc'!A0;Mobile;Claude Team Premium;Ежедневно;83;;20;15;300;40;2026-12-03;2026-12-03T10:00:00.000Z;Да;0.5.0;0",
  '"Ann ""Bo"", Иванова";;Claude Max 5x;Регулярно;61;Недавно;9;;;;;;Нет;;',
];
const file = (...lines: string[][]): string => "\uFEFF" + lines.flat().join("\r\n") + "\r\n";

describe("the report of a name viewer, byte for byte", () => {
  test("the rules, the summary, the groups and the people rows, with a formula-like name made harmless and a quoted one escaped", () => {
    expect(reportCsv("en", "Acme Engineering", view())).toBe(file(HEAD, RULES, SUMMARY, GROUPS, PEOPLE_ROWS));
  });

  test("the same file in Russian: the labels and the rules in Russian, cells joined with semicolons, the names as they are", () => {
    expect(reportCsv("ru", "Acme Engineering", view()).split("\r\n")).toEqual(file(RU_HEAD, RU_RULES, RU_SUMMARY, RU_GROUPS, RU_PEOPLE).split("\r\n"));
  });
});

describe("the report of someone who sees no names", () => {
  test("has no people rows and no name of a person, only the summary", () => {
    const { people: _p, clients: _c, ...rest } = view();
    const text = reportCsv("en", "Acme Engineering", rest);
    expect(text).toBe(file(HEAD, RULES, SUMMARY, GROUPS));
    expect(text).not.toMatch(/Ann|calc|People\r\n/);
  });

  test("a merged group has its own label and a group without a headcount leaves the cells empty", () => {
    const groups = [{ ...GROUP_COUNTS[1]!, groupId: null, name: null, merged: true }, { ...GROUP_COUNTS[1]!, groupId: null, name: null, stages: stagesOf(1, 0, 0, 0) }];
    const { people: _p, ...noPeople } = view();
    const lines = reportCsv("en", "T", { ...noPeople, groups }).split("\r\n");
    expect(lines).toContain("Small groups together,9,,4,3,2,0,,");
    expect(lines).toContain("No group,9,,1,0,0,0,,");
  });
});

test("the people the answer holds are the rows, in the answer's order, one each", () => {
  const lines = reportCsv("en", "T", { ...view(), people: PEOPLE }).split("\r\n");
  expect(lines.filter((line) => /^(Aibek|Ali|Zhanna)/.test(line)).map((line) => line.split(",")[0])).toEqual(["Zhanna Omar", "Ali", "Aibek Sadykov"]);
});

test("a tile the answer does not hold is not written, and the percentages are whole numbers", () => {
  const tiles = { ...view().tiles!, coverage: 0.746, engagedShare: 0.62, medianScore: null };
  const lines = reportCsv("en", "T", { ...view(), tiles }).split("\r\n");
  expect(lines).toContain("Coverage (%),75");
  expect(lines).toContain("Engaged-day share (%),62");
  expect(lines.some((line) => line.startsWith("Median score"))).toBe(false);
});

test("a median with a half is written with the language's decimal sign, a whole one as it is", () => {
  const tiles = { ...view().tiles!, medianScore: 9.5 };
  const groups = [{ ...GROUP_COUNTS[0]!, medianScore: 9.5 }, GROUP_COUNTS[0]!];
  const en = reportCsv("en", "T", { ...view(), tiles, groups }).split("\r\n");
  const ru = reportCsv("ru", "T", { ...view(), tiles, groups }).split("\r\n");
  expect([en.includes("Median score,9.5"), en.includes("Mobile,9,12,4,3,2,0,3,9.5"), en.includes("Mobile,9,12,4,3,2,0,3,70")]).toEqual([true, true, true]);
  expect([ru.includes("Медианный балл;9,5"), ru.includes("Mobile;9;12;4;3;2;0;3;9,5"), ru.includes("Mobile;9;12;4;3;2;0;3;70")]).toEqual([true, true, true]);
});

test("an answer with no tiles and no stages gives the rules without a summary", () => {
  const text = reportCsv("en", "T", { scoreVersion: 1, to: TO, scoreAccounts: "all" });
  expect(text).toContain("Counting every account");
  expect(text).not.toContain("Summary");
});
