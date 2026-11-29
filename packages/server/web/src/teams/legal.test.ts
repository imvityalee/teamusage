import { afterEach, expect, test } from "vitest";
import { json, user, type Page } from "../site/page.fixture.js";
import { boot } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const legal = () => page.$("#legal");
const links = () => [...legal().querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.textContent]);

test("the create form says what pressing Create team means, with two real links, in English", async () => {
  page = await boot("#new", user([]));
  expect(legal().textContent).toBe(
    "By creating a team you agree to the Terms of service and confirm that you have read the Privacy policy.",
  );
  expect(links()).toEqual([
    ["/terms", "Terms of service"],
    ["/privacy", "Privacy policy"],
  ]);
});

test("in Russian it is the same sentence with the labels in the accusative, and no marker is left", async () => {
  page = await boot("#new", user([]));
  page.press('#lang [data-lang="ru"]');
  expect(legal().textContent).toBe(
    "Создавая команду, вы принимаете Условия использования и подтверждаете, что прочитали Политику конфиденциальности.",
  );
  expect(links()).toEqual([
    ["/terms", "Условия использования"],
    ["/privacy", "Политику конфиденциальности"],
  ]);
  expect(legal().textContent).not.toMatch(/[{}]/);
});

test("the line sits in the form, after the button, and stays after a failed request", async () => {
  page = await boot("#new", user([]), json({ error: "internal error" }, 500));
  page.$<HTMLInputElement>("#team-name").value = "Acme";
  page.$<HTMLInputElement>('input[name="dashboard-access"][value="members"]').checked = true;
  page.press("#create");
  await page.flush();
  expect(page.$("#form-notice").hidden).toBe(false);
  expect(page.$("#create-form").contains(legal())).toBe(true);
  expect(page.$("#create").compareDocumentPosition(legal()) & 4).toBe(4);
  expect(links()).toHaveLength(2);
});

test("a link that has focus while the form repaints (a request is out) keeps it, and is the same element", async () => {
  page = await boot("#new", user([]), "pending");
  const terms = page.$<HTMLAnchorElement>("#legal a");
  page.$<HTMLInputElement>("#team-name").value = "Acme";
  page.$<HTMLInputElement>('input[name="dashboard-access"][value="members"]').checked = true;
  page.press("#create");
  terms.focus();
  page.$<HTMLInputElement>('input[name="dashboard-access"][value="admins"]').click();
  expect(page.$("#create").getAttribute("aria-busy")).toBe("true");
  expect(page.$("#legal a")).toBe(terms);
  expect(page.doc.activeElement).toBe(terms);
});
