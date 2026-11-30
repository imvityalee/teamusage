import type { Table } from "../site/i18n.js";

/** What the privacy and terms pages say besides their sections, in English (also written in the HTML) and Russian. */

const en = {
  privacyDocTitle: "Privacy · teamusage",
  termsDocTitle: "Terms · teamusage",
  language: "Language",
  navLegal: "Legal",
  notHostedNotice:
    "This server is not teamusage.dev. The text below is the policy of the service at teamusage.dev; whoever runs this server answers for it.",
  privacyHeading: "Privacy policy",
  termsHeading: "Terms of service",
  footerPrivacy: "Privacy",
  footerTerms: "Terms",
};

export type LegalKey = keyof typeof en;

const ru: Record<LegalKey, string> = {
  privacyDocTitle: "Конфиденциальность · teamusage",
  termsDocTitle: "Условия · teamusage",
  language: "Язык",
  navLegal: "Правовая информация",
  notHostedNotice:
    "Этот сервер — не teamusage.dev. Текст ниже относится к сервису teamusage.dev; за этот сервер отвечает тот, кто его запустил.",
  privacyHeading: "Политика конфиденциальности",
  termsHeading: "Условия использования",
  footerPrivacy: "Конфиденциальность",
  footerTerms: "Условия",
};

export const strings: Table<LegalKey> = { en, ru };
