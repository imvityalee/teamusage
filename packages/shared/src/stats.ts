export interface Stats {
  from: string;
  to: string;
  totals: { tokens: number; costUsd: number; activeMembers: number; memberCount: number };
  /** Every day in the range, days without usage included. Tokens and estimated cost (USD) by agent id, with the same filters as `totals`. */
  daily: { date: string; byAgent: Record<string, number>; costByAgent: Record<string, number> }[];
  members: {
    id: number;
    name: string;
    email: string;
    tokens: number;
    costUsd: number;
    machines: number;
    lastSyncAt: string | null;
    /** Tokens by agent id for this member, with the same range and filters as `tokens`; empty when none. */
    byAgent: Record<string, number>;
    /** Tokens by account key (`accountKey`) for this member, with the same range and filters as `tokens`; empty when none. */
    byAccount: Record<string, number>;
    /** Tokens by account key and plan key (`planKey`), tokens desc then account then plan; empty when none. */
    byAccountPlan: { account: string; plan: string; tokens: number }[];
  }[]; // sorted by tokens desc
  /** Present only when a single member was requested: that member's machines, most recently synced first. */
  machines?: { label: string; lastSyncAt: string | null }[];
  /**
   * Everything present in the date range (and for the member, when one is requested), IGNORING the agent,
   * model and account filters, sorted by total tokens descending. It feeds the filter controls. `tokens` is that
   * model's (or account's) total in the range; an agent's total, and the unfiltered total, are sums of these.
   * Account keys are `accountKey` values; `unknown` covers unlabelled Claude and Codex rows, `other` every row of
   * the other agents, which report no login. Plan keys are `planKey` values.
   */
  available: {
    agents: string[];
    models: { agent: string; model: string; tokens: number }[];
    accounts: { key: string; tokens: number }[];
    plans: { key: string; tokens: number }[];
  };
  models: {
    agent: string;
    model: string;
    input: number;
    output: number;
    cacheCreate: number;
    cacheRead: number;
    total: number;
    costUsd: number;
    unpriced: boolean;
  }[];
}
