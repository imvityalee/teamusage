import type { Step } from "../migrate.js";

// A group is a part of a team's company, such as a department; `headcount` is the number of people in it, when the team
// says. A member in a deleted group is left without one. At most 50 groups a team, held by the trigger.
// A seat price is what the team pays a month for one plan (`planKey`). The work counts of `activity` are one row per
// machine, day, agent and account; a missing part of the account is the empty string, because a null would never
// collide with another and a later sync could not replace the row.
const COMPANY_VIEW = `
create table groups (
  id integer primary key autoincrement,
  team_id integer not null references teams(id) on delete cascade,
  name text not null,
  headcount integer check (headcount between 1 and 100000),
  created_at text not null,
  unique (team_id, name)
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
  usd_month real not null,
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
  lines_removed integer not null check (lines_removed >= 0),
  primary key (team_id, machine_id, date, agent, account_kind, account_org, account_plan),
  foreign key (team_id, machine_id) references machines(team_id, id) on delete cascade,
  foreign key (member_id, team_id) references members(id, team_id) on delete cascade
);
`;

/** Adds the groups, the seat prices, the table of work counts and the team's two settings for the company view. */
export const companyView: Step = (db) => {
  db.exec(COMPANY_VIEW);
};
