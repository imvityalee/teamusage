import { section, type LegalSection } from "./section.js";

/** The privacy policy in English: the product's facts, then the owner's sections. */
export const PRIVACY_EN: LegalSection[] = [
  section(
    "What is sent",
    "For each day, agent and model, one record is sent: the date, the agent, the model, the input, output, cache-create and cache-read token counts and their total, the estimated cost in US dollars, and whether the model had no known price.",
    "For Claude and Codex, the records of your local today and yesterday also carry an account label (personal, team, enterprise or api; for Claude team and enterprise accounts, also the organisation's name) and the plan, when it is recognised.",
    "When a machine joins a team, it sends once your name, your email, a machine id (a hash: the machine's own identifier never leaves it) and the hostname, as a label. The team sees the hostname and the time of that machine's last sync.",
    "The command teamusage sync --dry-run prints the exact payload and sends nothing.",
    "A registration that carries a team code the service does not know is refused, and nothing from it is kept.",
  ),
  section(
    "What is never sent",
    "Prompts or replies, code, file paths, project or repository names, session contents, your account's email, account IDs, workspace IDs or sign-in tokens.",
  ),
  section(
    "Who can see a team's numbers",
    "A team's numbers are open to its owner, its admins and its viewers. When the owner chose \"Every member\", every member of the team can also open the dashboard from their coding agent. Nobody outside the team can open it.",
    "The person who runs the service can read the database, which holds every team's data.",
  ),
  section(
    "Accounts",
    "Team members have no account: a machine joins with the team code, a name and an email, which the team keeps as its record of that member.",
    "Owners, admins and viewers sign in with GitHub, and so does anyone who asks us to add a team. Of your GitHub account the service keeps the numeric id and the login. It asks GitHub for no extra permissions, keeps no email and no access token, and has no access to your repositories.",
  ),
  section(
    "What a browser keeps",
    "After you sign in, one sign-in cookie that lasts 30 days. While you sign in with GitHub, one more cookie that lasts 10 minutes and serves only that sign-in.",
    "Your choice of language, in the browser's local storage. The number of rows a table shows per page is kept there too. An invitation's token waits in the tab's session storage while you sign in with GitHub. It is removed once the invitation is used or no longer valid, and in any case when you close the tab.",
    "Like any website, the server receives your IP address with each request. It holds it in memory for a short time to limit failed sign-in attempts, and writes it neither to the database nor to a log of its own. The hosting provider handles it to deliver the request.",
    "Nothing else: no analytics, no advertising, and nothing is loaded from other sites.",
  ),
  section(
    "Known limits",
    "A member's email is not verified, so someone who has the team code can register under a colleague's email. They then count as that colleague: they can see that colleague's own numbers and send usage in that colleague's name.",
    "A leaked team code lets a stranger join and send data until an admin removes them and replaces the code. While the team is set to \"Every member\", that stranger can also open the dashboard and see every member's numbers.",
  ),
  section(
    "Keeping and deleting",
    "Usage dated more than 24 months (730 days) before today is deleted over the team's next syncs. A team that sends nothing keeps it.",
    "Removing a member or deleting a team erases their data at once. Copies in backups age out within the backup's retention.",
    "A sign-in with GitHub is kept as a sign-in record that holds your GitHub id and login. Signing out deletes it; otherwise it stops working after 30 days and is deleted the next time anyone signs in. If you have a role in a team, your GitHub id and login are also kept with that role, and are deleted when you no longer have a role in any team. Copies in backups age out the same way.",
  ),
  section(
    "Who is responsible for your data",
    "teamusage at teamusage.dev is run by Viktor Li, an individual, Bishkek, Kyrgyz Republic (\"we\"). Under the Digital Code of the Kyrgyz Republic we are the owner of the personal records the service holds: we decide what the service collects and how it is kept.",
    "A team's owner decides who is invited to the team and who may see its numbers. If your employer or another organisation asked you to join a team, they are responsible for telling you why they collect these numbers and for having a lawful reason of their own to do so.",
    "This policy covers the service at teamusage.dev only. A server that someone else runs from the published source code is theirs to answer for, and this policy does not apply to it.",
  ),
  section(
    "Why the data is processed, and the legal basis",
    "We process the data for one purpose: to show a team, and each of its members, how much their coding agents were used and what that use is estimated to cost. That includes registering a machine in a team, storing the daily records it sends, drawing the dashboard, letting owners and admins manage the team, and keeping the service secure and within its limits.",
    "The legal basis is the agreement between you and us, the Terms of service, which you accept when you create a team, accept an invitation, or join a team from your coding agent. The processing is needed to perform that agreement (Article 79, part 1, of the Digital Code). The limits on failed sign-ins and on uploads rest on our legitimate interest in keeping the service working for everyone.",
    "We do not use the data for advertising, do not sell it, and do not give it to anyone for purposes of their own. The service makes no automated decisions about you and builds no profile of you beyond the numbers this page lists.",
    "If you do not want to provide the data, do not join a team: without a name, an email and the daily records the service cannot do what it is for. Refusing has no other consequences on our part.",
  ),
  section(
    "Service providers and other recipients",
    "Besides the people of your team named above, the data reaches these providers. Fly.io, Inc. (United States) runs the server and its disk on our instructions and for no purpose of its own. Cloudflare, Inc. (United States) stores the backups on the same terms.",
    "GitHub, Inc. (United States) confirms who you are when you sign in. GitHub acts under its own privacy statement and learns that you signed in to teamusage. Team members who only join from their coding agent do not pass through GitHub.",
    "We give data to a state body only when the law of the Kyrgyz Republic obliges us to, and only as much as it requires.",
  ),
  section(
    "Where the data is hosted and how long backups are kept",
    "The database is kept on a server of Fly.io in Frankfurt, Germany. Backups are made continuously, as the data changes, and once a day as a snapshot of the whole disk; both kinds are kept for 30 days. The continuous copy is stored by Cloudflare in the European Union; the daily snapshots stay with Fly.io. A deleted record leaves the backups when they age out.",
    "We run the service from the Kyrgyz Republic, so the data of people in Kyrgyzstan is kept abroad, and the data of people elsewhere can be read from Kyrgyzstan. For this cross-border transfer we rely on Article 89, part 4, of the Digital Code: the transfer is needed to perform the agreement with you, and our agreements with the providers oblige them to protect the data. When this page was written, the regulator had not yet published its list of countries with adequate protection. Data kept abroad is also subject to the law of the country where it is kept.",
  ),
  section(
    "Your rights and how to use them",
    "You may ask us whether we process data about you, on what basis and for what purpose; ask for access to it or for a copy; ask us to correct or complete it; ask us to delete it; and object to processing or ask us to restrict it. We answer within seven business days and charge nothing.",
    "The fastest ways are inside the service. An admin of your team can remove you or one of your machines, which erases that data at once. An owner can delete the team. For anything else, write to lee.vitya28@gmail.com.",
    "A member's email is not verified, so before we show or delete data on request we may ask you to confirm the request is yours, for example by writing from the email the team has on record or through an admin of your team.",
    "If you think we handle your data wrongly, please write to us first. You may also complain to the State Agency for the Protection of Personal Data under the Cabinet of Ministers of the Kyrgyz Republic (dpa.gov.kg) or go to court. If you live in another country, its law may give you further rights; we treat a request under them the same way.",
  ),
  section(
    "Children",
    "The service is meant for people who use coding agents at work or in their own projects. It is not meant for anyone under 18, and we do not knowingly keep a child's data. If you learn that a child has joined a team, tell us and we will delete the data.",
  ),
  section(
    "Security",
    "Connections to the service are encrypted. Team codes are stored encrypted, with a key that is kept outside the database. Of a GitHub account the service keeps no access token. Only the person who runs the service has access to the server and its backups.",
    "If an incident affects your data, we tell the owners of the affected teams without delay, and the regulator as the law requires.",
  ),
  section(
    "Contact",
    "Write to lee.vitya28@gmail.com, in English or Russian. The service is run by Viktor Li, Bishkek, Kyrgyz Republic.",
  ),
  section(
    "Changes to this policy",
    "This version is dated 1 December 2026. When the policy changes, the new text and its date appear on this page. A change that adds a kind of data, a purpose or a recipient is announced on this page at least 14 days before it takes effect.",
  ),
];
