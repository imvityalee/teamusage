import { Window } from "happy-dom";
import { afterAll, expect, test } from "vitest";
import { ME } from "./company.fixture.js";
import { ownScore } from "./own-score.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

test("shows the member's own stage and score: 'Daily · 83', with what the score measures", () => {
  const block = ownScore(doc, "en", ME, false);
  expect(block.querySelector(".own-value")?.textContent).toBe("Daily · 83");
  expect(block.querySelector("h2")?.textContent).toBe("Your usage score");
  expect(block.querySelector(".own-note")?.textContent).toBe("Out of 100. It shows how often and how much you use the agent, not how well.");
  expect(block.querySelector(".own-new")).toBeNull();
});

test("in Russian: «Ежедневно · 83» under «Ваш балл использования»", () => {
  const block = ownScore(doc, "ru", ME, false);
  expect(block.querySelector(".own-value")?.textContent).toBe("Ежедневно · 83");
  expect(block.querySelector("h2")?.textContent).toBe("Ваш балл использования");
});

test("a member who joined in the window is told the score is still building", () => {
  expect(ownScore(doc, "en", { ...ME, isNew: true }, false).querySelector(".own-new")?.textContent).toBe("You joined recently, so the score is still building.");
});

test("an answer that holds only this block says so in one sentence that fits both causes: admins only, or fewer than three connected", () => {
  expect(ownScore(doc, "en", ME, true).querySelector(".own-only")?.textContent).toBe("No figures of the team are shown to you. They appear once at least three people are connected, if your team shows them to members.");
  expect(ownScore(doc, "ru", ME, true).querySelector(".own-only")?.textContent).toBe("Цифры команды вам не показываются. Они появятся, когда подключатся хотя бы три человека, если команда показывает их участникам.");
  expect(ownScore(doc, "en", ME, false).querySelector(".own-only")).toBeNull();
});

test("a score of 0 and the stage Not started are drawn", () => {
  expect(ownScore(doc, "en", { ...ME, score: 0, stage: "not_started" }, false).querySelector(".own-value")?.textContent).toBe("Not started · 0");
});
