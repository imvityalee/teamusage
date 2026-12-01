import { section, type LegalSection } from "./section.js";

/** The terms of service in English, section by section as the owner wrote it. */
export const TERMS_EN: LegalSection[] = [
  section(
    "Agreeing to these terms",
    "These terms are an agreement between you and Viktor Li, an individual, Bishkek, Kyrgyz Republic (\"we\"), who runs teamusage at teamusage.dev. You accept them when you create a team, accept an invitation as an admin or viewer, or join a team from your coding agent. If you do not agree, do not use the service.",
    "You must be 18 or older. If you use the service for an organisation, you confirm that you may accept these terms for it.",
    "How we handle personal data is described in the Privacy policy, which is part of these terms.",
  ),
  section(
    "The service",
    "teamusage shows a team how much its members' coding agents are used and what that use is estimated to cost. A small program on each member's machine sends daily totals; the site shows them to the people the team's owner allowed.",
    "The cost figures are estimates worked out from published prices. They are not an invoice and may differ from what a provider charges you. Do not use them as the only ground for billing, payroll or accounting.",
    "These terms cover the hosted service only. The program on your machine is open source under the MIT licence. The server's source code is published under its own licence, which sets the rules for running a copy yourself; a copy you run is yours to answer for.",
  ),
  section(
    "Free while in beta",
    "The service is in beta and free. It may change, be interrupted or lose a feature, and we do not promise that it is available at any given time.",
    "The service has limits on teams per account, members per team, stored records, history kept (24 months) and requests per minute. We may change them.",
    "If we ever start charging, we will say so on the site at least 30 days before, and nothing will be charged without your express agreement.",
  ),
  section(
    "Your responsibilities",
    "Keep the team code and every invitation or sign-in link private. Anyone who holds the code can join the team, so replace it when it leaks or when someone leaves.",
    "Give your real name and your own email, and do not register as another person.",
    "If you own a team, you decide who joins and who sees its numbers. You are responsible for having the right to collect your members' numbers, for telling them what is collected and why (as the law that applies to you requires, for example of an employer), and for removing people who should no longer be in the team.",
    "If you are a member, the numbers your machine sends are seen by the people named in the Privacy policy under \"Who can see a team's numbers\".",
  ),
  section(
    "Acceptable use",
    "Do not send invented or altered data. Do not try to reach another team's data, test the service for weaknesses without our written consent, overload it, or get around its limits. Do not create teams or accounts in bulk by automated means. Do not use the service to watch people who have not been told about it. Do not resell the hosted service.",
    "We may suspend or remove a machine, a member or a team that does any of this. Where we can, we tell the team's owner first.",
  ),
  section(
    "Ending a team",
    "An owner may delete the team at any time. Its data is erased at once, and copies in backups age out as the Privacy policy says. A member may leave by asking an admin of the team to remove them, or by writing to us.",
    "We may close a team that breaks these terms, and a team that has sent nothing for 24 months.",
    "If we close the service, we will say so on the site at least 30 days before, and then delete all data.",
  ),
  section(
    "Liability",
    "The service is provided as it is. We do not guarantee that it is free of errors, that its figures are exact, or that data will never be lost; keep your own records of anything you cannot afford to lose.",
    "As far as the law allows, we are not liable for indirect loss, lost profit, lost data, or decisions made on the service's estimates, and our liability is limited to direct, proven damage caused by our intent or gross negligence.",
    "Nothing in these terms limits liability that the law does not allow to be limited, or the rights the law gives a consumer.",
    "You answer for harm caused by your breach of these terms.",
  ),
  section(
    "Governing law",
    "These terms are governed by the law of the Kyrgyz Republic. If something goes wrong, write to us first; we answer within 30 days. A dispute that is not settled this way goes to the courts of the Kyrgyz Republic at our location. This does not take away a right to go to the court of your own country where the law gives a consumer that right.",
    "These terms are published in English and Russian. If the two differ, the Russian text applies.",
  ),
  section(
    "Changes to these terms",
    "This version is dated 1 December 2026. When the terms change, the new text and its date appear on this page; a change that reduces your rights or adds a duty is announced here at least 14 days before it takes effect. If you go on using the service after that, you accept the new terms. If you do not agree, stop using the service; an owner may delete the team.",
  ),
  section(
    "Contact",
    "Write to lee.vitya28@gmail.com, in English or Russian.",
  ),
];
