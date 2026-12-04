import type { Step } from "../migrate.js";

// A group is a part of a team's company, such as a department; `headcount` is the number of people in it, when the team
// says, and `headcount_at` when it was last set or changed (both null, or neither). A member in a deleted group is left
// without one. At most 50 groups a team, held by the trigger.
// A seat price is what the team pays a month for one plan (`planKey`).
// The work counts of `activity` are one row per machine, day, agent and account. The key includes the plan, so a later
// sync does not replace a row by upserting on the key (a day first synced without a plan and later with one would leave
// two rows): it deletes the machine's rows of the day (team, machine, date) and inserts the new ones. A missing part of
// the account is the empty string; one function, written with the work counts' store, turns the label's missing part
// into '' and back. `lines_added` is the total as Claude Code's own analytics count it; `lines_added_existing` is its
// part that went into files that already existed.
// `machines.client_version` is the version of the client that sent the machine's last sync; null until a sync names one.
// `activity_by_day` holds everything the company view reads of a team's days, in the order it groups them (day, then
// member), so a read is one range of the index and never opens the table.
const COMPANY_VIEW = `
create table groups (
  id integer primary key autoincrement,
  team_id integer not null references teams(id) on delete cascade,
  name text not null,
  headcount integer check (headcount between 1 and 100000),
  headcount_at text,
  created_at text not null,
  unique (team_id, name),
  check ((headcount is null) = (headcount_at is null))
);
create trigger groups_at_most_50 before insert on groups
when (select count(*) from groups where team_id = new.team_id) >= 50
begin
  select raise(abort, 'a team holds at most 50 groups');
end;
alter table members add column group_id integer references groups(id) on delete set null;
create table seat_prices (
  team_id integer not null references teams(id) on delete cascade,
  plan_key text not null,
  usd_month real not null check (usd_month between 0 and 100000),
  primary key (team_id, plan_key)
);
alter table teams add column stage_names text not null default 'admins' check (stage_names in ('admins', 'members'));
alter table teams add column score_accounts text not null default 'all' check (score_accounts in ('all', 'company'));
create table activity (
  team_id integer not null,
  member_id integer not null,
  machine_id text not null,
  date text not null,
  agent text not null,
  account_kind text not null,
  account_org text not null,
  account_plan text not null,
  sessions integer not null check (sessions >= 0),
  edits integer not null check (edits >= 0),
  lines_added integer not null check (lines_added >= 0),
  lines_added_existing integer not null check (lines_added_existing between 0 and lines_added),
  lines_removed integer not null check (lines_removed >= 0),
  primary key (team_id, machine_id, date, agent, account_kind, account_org, account_plan),
  foreign key (team_id, machine_id) references machines(team_id, id) on delete cascade,
  foreign key (member_id, team_id) references members(id, team_id) on delete cascade
);
create index activity_by_day on activity (team_id, date, member_id, sessions, edits, lines_added, lines_added_existing, lines_removed);
alter table machines add column client_version text;
`;

/**
 * Adds the groups, the seat prices, the table of work counts, the team's two settings for the company view and the
 * version of a machine's client.
 */
export const companyView: Step = (db) => {
  db.exec(COMPANY_VIEW);
};
