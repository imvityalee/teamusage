import { afterEach, expect, test } from "vitest";
import { bootPage, json, user, type Page } from "../site/page.fixture.js";

const TOKEN = "fedcba9876543210".repeat(4);
const preview = json({ team: { name: "Acme" }, role: "admin", expiresAt: "2026-12-04T12:00:00.000Z" });

let page: Page;
afterEach(async () => page?.close());

const boot = () => bootPage({ url: `/invite#${TOKEN}`, html: "invite.html", load: () => import("./main.js") }, [preview, user([], "aigerim-t")]);
const legal = () => page.$("#legal");
const links = () => [...legal().querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.textContent]);

test("beside Accept the page says what accepting means, with two real links, in English", async () => {
  page = await boot();
  expect(page.shownViews()).toEqual(["accept"]);
  expect(legal().textContent).toBe("By accepting you agree to the Terms of service and confirm that you have read the Privacy policy.");
  expect(links()).toEqual([
    ["/terms", "Terms of service"],
    ["/privacy", "Privacy policy"],
  ]);
  expect(page.$('[data-view="accept"]').contains(legal())).toBe(true);
});

test("in Russian it is the same sentence with the labels in the accusative", async () => {
  page = await boot();
  page.press('#lang [data-lang="ru"]');
  expect(legal().textContent).toBe(
    "Присоединяясь к команде, вы принимаете Условия использования и подтверждаете, что прочитали Политику конфиденциальности.",
  );
  expect(links()).toEqual([
    ["/terms", "Условия использования"],
    ["/privacy", "Политику конфиденциальности"],
  ]);
});
