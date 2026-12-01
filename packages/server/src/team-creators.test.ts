import { expect, test } from "vitest";
import { creatorsLine, mayCreateTeam } from "./team-creators.js";

const LISTED = 111;
const OPERATOR = 222;
const OTHER = 333;
const creators = new Set([LISTED]);
const operators = new Set([OPERATOR]);

test("a listed account may create a team", () => {
  expect(mayCreateTeam(creators, operators, LISTED)).toBe(true);
});

test("an operator who is not listed may create a team", () => {
  expect(mayCreateTeam(creators, operators, OPERATOR)).toBe(true);
  expect(mayCreateTeam(new Set(), operators, OPERATOR)).toBe(true);
});

test("an account that is neither listed nor an operator may not", () => {
  expect(mayCreateTeam(creators, operators, OTHER)).toBe(false);
  expect(mayCreateTeam(new Set(), new Set(), OTHER)).toBe(false);
});

test("with every account allowed, any account may", () => {
  expect(mayCreateTeam("anyone", operators, OTHER)).toBe(true);
  expect(mayCreateTeam("anyone", new Set(), OTHER)).toBe(true);
});

test("the start line has three forms and never holds an id", () => {
  expect(creatorsLine(new Set())).toBe("team creation: operators only");
  expect(creatorsLine(new Set([LISTED]))).toBe("team creation: 1 listed GitHub id and the operators");
  expect(creatorsLine(new Set([LISTED, OTHER]))).toBe("team creation: 2 listed GitHub ids and the operators");
  expect(creatorsLine("anyone")).toBe("team creation: every GitHub account");
  expect(creatorsLine(new Set([LISTED]))).not.toContain(String(LISTED));
});
