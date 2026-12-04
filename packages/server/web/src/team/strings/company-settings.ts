/** The dashboard access card's two company settings: who sees stages by name, and which accounts count for the usage score. */

export const en = {
  namesTitle: "Who sees stages by name",
  namesAdmins: "Admins only",
  namesMembers: "Members too",
  namesAdminsText: "Members see only their own stage and usage score. The owner, admins and viewers see everyone's, by name. Members still see everyone's token usage by name on the dashboard, unless the dashboard is limited to admins.",
  namesMembersText: "Members see everyone's stage and usage score by name, as the owner, admins and viewers do.",
  scoreTitle: "Which accounts count",
  scoreAll: "All accounts",
  scoreCompany: "Company accounts only",
  scoreAllText: "Usage on every account counts toward the usage score, personal accounts too.",
  scoreCompanyText: "Only usage on company accounts counts. Usage that has no account label is left out of the score.",
};

export const ru: Record<keyof typeof en, string> = {
  namesTitle: "Кто видит стадии по именам",
  namesAdmins: "Только администраторы",
  namesMembers: "И участники",
  namesAdminsText: "Участники видят только свою стадию и свой балл использования. Владелец, администраторы и наблюдатели видят стадии всех по именам. Расход токенов по именам участники по-прежнему видят на дашборде, если он не ограничен администраторами.",
  namesMembersText: "Участники видят стадию и балл использования каждого по именам — так же, как владелец, администраторы и наблюдатели.",
  scoreTitle: "Какие аккаунты учитываются",
  scoreAll: "Все аккаунты",
  scoreCompany: "Только корпоративные аккаунты",
  scoreAllText: "В балл использования входит расход со всех аккаунтов, в том числе личных.",
  scoreCompanyText: "В балл использования входит расход только с корпоративных аккаунтов. Расход без метки аккаунта в балл не входит.",
};
