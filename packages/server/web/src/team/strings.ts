import { translator, type Table } from "../site/i18n.js";
import * as code from "./strings/code.js";
import * as companySettings from "./strings/company-settings.js";
import * as groups from "./strings/groups.js";
import * as invite from "./strings/invite.js";
import * as members from "./strings/members.js";
import * as page from "./strings/page.js";
import * as prices from "./strings/prices.js";
import * as removal from "./strings/removal.js";
import * as roles from "./strings/roles.js";
import * as rolesDialogs from "./strings/roles-dialogs.js";
import * as settings from "./strings/settings.js";

/**
 * Everything `/team` says, in English (the frame's also in team.html) and Russian: one table, assembled from the part of
 * each card (`strings/<part>.ts`). A card adds its part here.
 */
export const parts = { page, code, invite, settings, roles, rolesDialogs, members, removal, groups, prices, companySettings };

const en = { ...page.en, ...code.en, ...invite.en, ...settings.en, ...roles.en, ...rolesDialogs.en, ...members.en, ...removal.en, ...groups.en, ...prices.en, ...companySettings.en };

export type TeamKey = keyof typeof en;

const ru: Record<TeamKey, string> = { ...page.ru, ...code.ru, ...invite.ru, ...settings.ru, ...roles.ru, ...rolesDialogs.ru, ...members.ru, ...removal.ru, ...groups.ru, ...prices.ru, ...companySettings.ru };

export const strings: Table<TeamKey> = { en, ru };

export const tt = translator(strings);
