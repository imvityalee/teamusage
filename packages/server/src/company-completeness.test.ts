import { expect, test } from "vitest";
import { member, plan } from "./company-builders.fixture.js";
import { completenessOf } from "./company-completeness.js";

test("completeness carries the member's last sync and whether work counts were sent", () => {
  expect(completenessOf(member(7, { lastSyncAt: "2026-12-01T07:00:00.000Z" }), [])).toEqual({ lastSyncAt: "2026-12-01T07:00:00.000Z", sentWorkCounts: true, unlabelledShare: null });
  expect(completenessOf(member(7, { lastSyncAt: null, sentWorkCounts: false }), [])).toMatchObject({ lastSyncAt: null, sentWorkCounts: false });
});

test("the unlabelled share is the score tokens of the window's accounts without a kind over those of every account", () => {
  const accounts = [
    plan(7, { kind: null, org: null, plan: null, scoreTokens: 150, tokens: 9000 }),
    plan(7, { agent: "codex", kind: null, org: null, plan: null, scoreTokens: 100 }),
    plan(7, { plan: null, scoreTokens: 400 }),
    plan(7, { kind: "personal", org: null, plan: "max_5x", scoreTokens: 350 }),
  ];
  expect(completenessOf(member(7), accounts).unlabelledShare).toBe(250 / 1000);
  expect(completenessOf(member(7), accounts.slice(0, 2)).unlabelledShare).toBe(1);
  expect(completenessOf(member(7), accounts.slice(2)).unlabelledShare).toBe(0);
});

test("there is no share without tokens the score counts", () => {
  expect(completenessOf(member(7), [plan(7, { kind: null, tokens: 50, scoreTokens: 0 })]).unlabelledShare).toBeNull();
});
