import { parseArgs } from "node:util";
import { APP_NAME } from "@teamusage/shared";
import {
  COST_NOTE,
  loadReport,
  RANGES,
  reportDefaults,
  TeamNumbersLimited,
  type Range,
  type ReportDeps,
  type UsageReport,
} from "./report.js";
import type { Deps } from "./sync.js";

// `teamusage stats`: the member's own usage per model and the team's total.

export const TEAM_TOTAL_NOT_SHOWN = "Team total: not shown. This team's dashboard is limited to its admins.";

const out = (s: string) => process.stdout.write(s);
const err = (s: string) => process.stderr.write(s);

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const usd = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const memberTable = (mine: UsageReport): string => {
  const rows = [["Agent", "Model", "Tokens", "Cost (USD)"], ...mine.models.map((m) => [m.agent, m.model, n(m.total), usd(m.costUsd)])];
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((r) => r[i]!.length)));
  const line = (r: string[]) =>
    r.map((c, i) => (i < 2 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join("  ").trimEnd();
  return `Your usage, ${mine.from} to ${mine.to}\n${rows.map(line).join("\n")}\n`;
};

/** The team's total line, or the line that says it is not shown when the team's dashboard is limited to its admins. */
async function teamLine(range: Range, deps: ReportDeps): Promise<string> {
  try {
    const team = await loadReport(undefined, range, deps);
    return `Team total: ${n(team.totals.tokens)} tokens, ${usd(team.totals.costUsd)} USD\n`;
  } catch (error) {
    if (error instanceof TeamNumbersLimited) return `${TEAM_TOTAL_NOT_SHOWN}\n`;
    throw error;
  }
}

export async function runStats(args: string[], deps: Partial<Deps>): Promise<number> {
  const { values } = parseArgs({ args, options: { range: { type: "string" } }, strict: true, allowPositionals: false });
  const range = values.range ?? "1m";
  if (!(RANGES as readonly string[]).includes(range)) {
    err(`${APP_NAME}: --range must be one of ${RANGES.join(", ")}\n`);
    return 2;
  }
  const d = { ...reportDefaults(), ...deps };
  out(memberTable(await loadReport("me", range as Range, d)));
  out(`${await teamLine(range as Range, d)}${COST_NOTE}\n`);
  return 0;
}
