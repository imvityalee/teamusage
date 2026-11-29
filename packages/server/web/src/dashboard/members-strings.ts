/** The dashboard's members table in English and Russian: its hint, search, agent mix and the last-sync texts. `i18n.ts` composes them into its tables. */

export const membersEn = {
  membersHint: "Select a member to see their own usage",
  searchPlaceholder: "Search by name or email",
  colAgentMix: "Agent mix",
  mixNote: "The bar's length compares each member with the most active member; its colours show which agents they used.",
  mixLabel: "{share}% of the team's tokens: {parts}",
  shareLabel: "{share}% of the team's tokens",
  mixLabelFiltered: "{share}% of the filtered tokens: {parts}",
  shareLabelFiltered: "{share}% of the filtered tokens",
  lastSyncLine: "last sync {when}",
  neverSyncedLine: "never synced",
  syncedToday: "Synced today",
  syncedYesterday: "Synced yesterday",
  neverSynced: "Never synced",
  notSyncing: "Not syncing",
  notCounted: "Usage on this machine since then is not counted yet",
};

export const membersRu: Record<keyof typeof membersEn, string> = {
  membersHint: "Выберите участника, чтобы увидеть его статистику",
  searchPlaceholder: "Имя или почта",
  colAgentMix: "Состав по агентам",
  mixNote: "Длина полосы сравнивает участника с самым активным; цвета показывают, какими агентами он пользовался.",
  mixLabel: "{share}% токенов команды: {parts}",
  shareLabel: "{share}% токенов команды",
  mixLabelFiltered: "{share}% отфильтрованных токенов: {parts}",
  shareLabelFiltered: "{share}% отфильтрованных токенов",
  lastSyncLine: "последняя отправка {when}",
  neverSyncedLine: "данные ещё не отправлялись",
  syncedToday: "Отправлено сегодня",
  syncedYesterday: "Отправлено вчера",
  neverSynced: "Ещё не отправлялось",
  notSyncing: "Нет отправок",
  notCounted: "Использование на этом устройстве с тех пор ещё не учтено",
};
