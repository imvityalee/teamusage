import { expect, test } from "vitest";
import { expectComplete } from "./i18n.fixture.js";
import { sessionRefusedText, sessionRefusedStrings } from "./session-refused.js";

test("the table has the same keys, no empty text and the same placeholders in both languages", () => {
  expectComplete(sessionRefusedStrings);
});

test("the sentence names the refusal and its status, in both languages", () => {
  expect(sessionRefusedText("en", 403)).toBe("The server refused the sign-in check (status 403).");
  expect(sessionRefusedText("ru", 429)).toBe("Сервер отклонил проверку входа (код 429).");
});
