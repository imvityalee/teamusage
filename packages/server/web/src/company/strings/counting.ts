/** What "How this is counted" says, the formula's lines, the sessions note, and the rules the report carries. */

export const en = {
  howTo: "How this is counted",
  cSourceTitle: "Where the numbers come from",
  cSourceText: "The teamusage plugin reads the logs that the coding agent keeps on each person's own machine and adds them up by day.",
  cSentTitle: "What is sent, and what never is",
  cSentText:
    "For each day and each company account: the tokens, and five work counts: sessions, applied file edits, lines added, how many of those lines went into files that already existed, and lines removed.",
  cNeverText: "Never sent: what anyone asked or wrote, code, file names, folders, repositories, branches, session or account identifiers, or how many messages someone sent.",
  cAccountsTitle: "Which accounts count",
  cAccountsText:
    "Work counts come only from company accounts: a Claude login that belongs to a Team or Enterprise organisation. Work under a personal login is not sent as work counts.",
  cScoreTitle: "How the score is counted",
  cScoreIntro:
    "The usage score runs from 0 to 100 and is the sum of three parts over the {days} days up to the date. It shows how often and how much someone uses the agent, not how well.",
  cActiveDay: "An active day is a day with at least {tokens} tokens: input, output and cache writes. Cache reads are not counted.",
  cRegularity: "Regularity: {points} × (active days ÷ {days}), at most {points} points.",
  cConsistency: "Consistency: {points} points for each of the {blocks} blocks of {blockDays} days that holds an active day.",
  cDepth: "Depth: {points} points for each tenfold that the median active day is above {tokens} tokens, at most {limit} points.",
  cStageNotStarted: "{stage}: fewer than {days} active days.",
  cStageDaily: "{stage}: at least {days} active days, with an active day in every block.",
  cStageRegular: "{stage}: at least {days} active days, with an active day in at least {blocks} blocks.",
  cStageOccasional: "{stage}: everyone else.",
  cVersion: "Formula version {version}. A change to any of these numbers makes a new version.",
  cNew: "People who joined less than {days} days ago are marked “New”: their window holds days from before they joined.",
  cPurposeTitle: "What the figures are for",
  cBlindTitle: "What this page cannot see",
  cBlindApps: "Work in the Claude apps: the plugin reads only the logs of the coding agent.",
  cBlindPlugin: "People who have not installed the plugin: they are in no count, except in the headcounts the owner typed in.",
  sessionsAbout: "What is a session?",
  sessionsTitle: "Sessions",
  sessionsNote:
    "A session is one conversation with Claude Code. Clearing the context starts a new one, so one person's long chat and another's eight short ones can be the same work. The number is here to compare with Claude's own dashboard; it is not part of the score and is never used to compare people.",
  ruleEngaged: "An engaged day is a day with at least one applied file edit.",
  ruleLines:
    "Lines in applied edits are the lines Claude Code wrote in edits that were applied; later deletions are not followed. The lines in existing files leave out new files.",
};

export const ru: Record<keyof typeof en, string> = {
  howTo: "Как это считается",
  cSourceTitle: "Откуда берутся цифры",
  cSourceText: "Плагин teamusage читает журналы, которые агент ведёт на компьютере самого человека, и складывает их по дням.",
  cSentTitle: "Что отправляется, а что нет никогда",
  cSentText:
    "За каждый день и каждый корпоративный аккаунт отправляются токены и пять показателей работы: сессии, применённые правки файлов, добавленные строки (в том числе в уже существовавших файлах) и удалённые строки.",
  cNeverText: "Никогда не отправляются: тексты запросов, код, имена файлов, папки, репозитории, ветки, идентификаторы сессий и аккаунтов, число сообщений.",
  cAccountsTitle: "Какие аккаунты учитываются",
  cAccountsText:
    "Показатели работы берутся только из корпоративных аккаунтов, то есть входов в Claude, которые принадлежат организации Team или Enterprise. Работа под личным аккаунтом в показатели работы не попадает.",
  cScoreTitle: "Как считается балл",
  cScoreIntro:
    "Балл использования — число от 0 до 100, сумма трёх частей за {days} дней по выбранную дату. Он показывает, как часто и как много человек пользуется агентом, а не насколько хорошо.",
  cActiveDay: "Активный день — день, в который использовано не меньше {tokens} токенов: входных, выходных и записи в кеш. Чтение из кеша не считается.",
  cRegularity: "Регулярность: {points} × (активные дни ÷ {days}), не больше {points} баллов.",
  cConsistency: "Постоянство: {points} баллов за каждый из {blocks} блоков по {blockDays} дней, в котором был активный день.",
  cDepth: "Глубина: {points} баллов за каждое десятикратное превышение {tokens} токенов медианным активным днём, не больше {limit} баллов.",
  cStageNotStarted: "{stage}: меньше {days} активных дней.",
  cStageDaily: "{stage}: не меньше {days} активных дней, и активный день есть в каждом блоке.",
  cStageRegular: "{stage}: не меньше {days} активных дней, и активный день есть хотя бы в {blocks} блоках.",
  cStageOccasional: "{stage}: все остальные.",
  cVersion: "Версия формулы — {version}. Если меняется любое из этих чисел, появляется новая версия.",
  cNew: "Участники, подключившиеся меньше {days} дней назад, помечены словом «Новый»: в их окне есть дни до подключения.",
  cPurposeTitle: "Для чего эти цифры",
  cBlindTitle: "Чего эта страница не видит",
  cBlindApps: "Работу в приложениях Claude: плагин читает только журналы агента, который пишет код.",
  cBlindPlugin: "Тех, у кого не установлен плагин: они не входят ни в один подсчёт, кроме численности групп, которую ввёл владелец.",
  sessionsAbout: "Что такое сессия?",
  sessionsTitle: "Сессии",
  sessionsNote:
    "Сессия — один разговор с Claude Code. После очистки контекста начинается новая, поэтому один длинный разговор и восемь коротких могут быть одной и той же работой. Число показано, чтобы сверить его с дашбордом Claude; в балл оно не входит, и людей по нему не сравнивают.",
  ruleEngaged: "День с правками — день, в который применена хотя бы одна правка файла.",
  ruleLines:
    "Строки в применённых правках — строки, которые Claude Code записал в применённых правках; последующие удаления не учитываются. Строки в существующих файлах — это правки файлов, которые уже были; новые файлы не учитываются.",
};
