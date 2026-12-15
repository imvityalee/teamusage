import { describe, expect, test } from "vitest";
import { renderStats } from "../render.js";
import { newDocument, render, TODAY } from "../render.fixture.js";
import { statsFixture } from "../test-fixtures.js";

/** The headline card: the Tokens / Cost switch and picking a bar with the keyboard. */

const label = (root: Element) => root.querySelector("#headline-label")?.textContent;
const figure = (root: Element) => root.querySelector("#headline-figure")?.textContent;
const sub = (root: Element) => root.querySelector(".headline .hl-s")?.textContent;
const legend = (root: Element) =>
  [...root.querySelectorAll(".legend > span")].map((s) => [s.querySelector(".legend-name")?.textContent, s.querySelector(".legend-n")?.textContent]);

function metricButton(root: Element, metric: "tokens" | "cost"): HTMLButtonElement {
  return root.querySelector(`.seg.metric button[data-metric=${metric}]`) as HTMLButtonElement;
}

/** Presses `key` on the chart; true when the card took the key (it called preventDefault). */
function press(root: Element, key: string): boolean {
  const chart = root.querySelector(".chart") as HTMLElement;
  const KeyEvent = (chart.ownerDocument.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;
  const e = new KeyEvent("keydown", { key, bubbles: true, cancelable: true });
  chart.dispatchEvent(e);
  return e.defaultPrevented;
}

describe("the Tokens / Cost switch", () => {
  test("starts on tokens, with the pressed state on its button", () => {
    const root = render();
    expect(metricButton(root, "tokens").getAttribute("aria-pressed")).toBe("true");
    expect(metricButton(root, "cost").getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector(".seg.metric")?.getAttribute("role")).toBe("group");
  });

  test("Cost switches the card in place: label, figure, sub-line and the legend in dollars", () => {
    const root = render();
    metricButton(root, "cost").click();
    expect(label(root)).toBe("Estimated cost · Nov 9 – Nov 18, 2026");
    expect(figure(root)).toBe("$12.50");
    expect(sub(root)).toBe("$1.25 per day on average · at public API prices");
    expect(legend(root)).toEqual([["Claude Code", "$0.55"], ["Codex", "$0.05"]]);
    expect(metricButton(root, "cost").getAttribute("aria-pressed")).toBe("true");
    expect(metricButton(root, "tokens").getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelectorAll("svg g.bar")).toHaveLength(10);
    expect(root.querySelector("svg")?.getAttribute("aria-label")).toMatch(/Estimated cost by agent.*\$12\.50/);
  });

  test("Tokens switches back", () => {
    const root = render();
    metricButton(root, "cost").click();
    metricButton(root, "tokens").click();
    expect(label(root)).toBe("Total tokens · Nov 9 – Nov 18, 2026");
    expect(figure(root)).toBe("60,500");
    expect(sub(root)).toBe("6,050 per day on average · Active members: 2 of 3");
  });

  test("the choice is reported, and a card drawn with it starts there", () => {
    const seen: string[] = [];
    const doc = newDocument();
    const host = doc.createElement("div");
    host.append(renderStats(doc, statsFixture(), "en", TODAY, { metric: "cost", onMetric: (m) => seen.push(m) }));
    expect(label(host)).toBe("Estimated cost · Nov 9 – Nov 18, 2026");
    expect(metricButton(host, "cost").getAttribute("aria-pressed")).toBe("true");
    metricButton(host, "tokens").click();
    expect(seen).toEqual(["tokens"]);
  });

  test("with a filter on, the cost label says filtered too", () => {
    const root = render(statsFixture(), "en", { agents: ["claude"], models: [], accounts: [], plans: [] });
    metricButton(root, "cost").click();
    expect(label(root)).toBe("Estimated cost · filtered · Nov 9 – Nov 18, 2026");
  });
});

describe("picking a bar with the keyboard", () => {
  test("the chart can take focus, and says how to use it", () => {
    const chart = render().querySelector(".chart") as HTMLElement;
    expect(chart.getAttribute("tabindex")).toBe("0");
    expect(chart.getAttribute("aria-label")).toBe("Chart bars. The left and right arrow keys pick a bar.");
  });

  test("ArrowRight picks the first bar, then the next: figure, legend and label show that day", () => {
    const root = render();
    press(root, "ArrowRight");
    expect(label(root)).toBe("Total tokens · Nov 9, 2026");
    expect(figure(root)).toBe("1,600");
    expect(legend(root)[0]).toEqual(["Claude Code", "1,000"]);
    expect(root.querySelectorAll("g.bar[data-on]")).toHaveLength(1);
    expect(root.querySelector("g.bar[data-on]")).toBe(root.querySelectorAll("g.bar")[0]);
    press(root, "ArrowRight");
    expect(label(root)).toBe("Total tokens · Nov 10, 2026");
    expect(root.querySelector("g.bar[data-on]")).toBe(root.querySelectorAll("g.bar")[1]);
  });

  test("the bar is announced, and ArrowLeft goes back one, stopping at the first", () => {
    const root = render();
    press(root, "ArrowRight");
    press(root, "ArrowRight");
    expect(root.querySelector("p.sr[aria-live]")?.textContent).toMatch(/^Nov 10, 2026: /);
    press(root, "ArrowLeft");
    press(root, "ArrowLeft");
    expect(label(root)).toBe("Total tokens · Nov 9, 2026");
  });

  test("ArrowLeft from nothing picks the last bar; Home and End pick the ends", () => {
    const root = render();
    press(root, "ArrowLeft");
    expect(label(root)).toBe("Total tokens · Nov 18, 2026");
    press(root, "Home");
    expect(label(root)).toBe("Total tokens · Nov 9, 2026");
    press(root, "End");
    expect(label(root)).toBe("Total tokens · Nov 18, 2026");
  });

  test("on the cost view the picked bar shows its cost", () => {
    const root = render();
    metricButton(root, "cost").click();
    press(root, "Home");
    expect(label(root)).toBe("Estimated cost · Nov 9, 2026");
    expect(figure(root)).toBe("$0.02");
  });

  test("Escape and blur go back to the whole period; Escape with nothing picked is left to the page", () => {
    const root = render();
    expect(press(root, "Escape")).toBe(false);
    press(root, "ArrowRight");
    expect(press(root, "Escape")).toBe(true);
    expect(label(root)).toBe("Total tokens · Nov 9 – Nov 18, 2026");
    expect(figure(root)).toBe("60,500");
    press(root, "End");
    const chart = root.querySelector(".chart") as HTMLElement;
    const Ev = (chart.ownerDocument.defaultView as unknown as { Event: typeof Event }).Event;
    chart.dispatchEvent(new Ev("blur"));
    expect(figure(root)).toBe("60,500");
    expect(root.querySelector("g.bar[data-on]")).toBeNull();
  });

  test("a weekly bar's label is its first and last day", () => {
    const stats = statsFixture();
    const start = Date.UTC(2026, 10, 1);
    stats.daily = Array.from({ length: 60 }, (_, i) => ({
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      byAgent: { claude: 10 },
      costByAgent: {},
    }));
    const root = render(stats);
    press(root, "Home");
    expect(label(root)).toBe("Total tokens · Nov 1 – Nov 7");
    expect(figure(root)).toBe("70");
  });
});

describe("the figure's hint", () => {
  const withTokens = (tokens: number) => {
    const stats = statsFixture();
    stats.totals.tokens = tokens;
    return render(stats);
  };
  const title = (root: Element) => root.querySelector("#headline-figure")?.getAttribute("title") ?? null;

  test("a compact figure carries the exact count; an exact one carries none", () => {
    const big = withTokens(44_200_000);
    expect(figure(big)).toBe("44.2M");
    expect(title(big)).toBe("44,200,000");
    expect(title(withTokens(999_999))).toBeNull();
  });

  test("no hint while a bar is chosen, and it comes back with the whole period", () => {
    const root = withTokens(44_200_000);
    press(root, "ArrowRight");
    expect(title(root)).toBeNull();
    press(root, "Escape");
    expect(title(root)).toBe("44,200,000");
  });
});

describe("picking a bar with the pointer", () => {
  /** The chart is drawn 900 wide when unmeasured: ten columns of 85.2, the first 48 from the host's left, which is 100. */
  const LEFT = 100;
  const COLUMN = 85.2;
  const at = (i: number) => LEFT + 48 + COLUMN * i + COLUMN / 2;

  function chart() {
    const root = render();
    const host = root.querySelector(".chart") as HTMLElement;
    host.getBoundingClientRect = () => ({ left: LEFT }) as DOMRect;
    const win = host.ownerDocument.defaultView as unknown as Window & typeof globalThis;
    const send = (type: string, init: { clientX?: number; pointerType?: string } = {}) =>
      host.dispatchEvent(new win.PointerEvent(type, { bubbles: true, ...init }) as unknown as Event);
    const chosen = () => [...root.querySelectorAll("g.bar")].flatMap((g, i) => (g.hasAttribute("data-on") ? [i] : []));
    return { root, send, chosen, picking: () => root.querySelector("svg")?.classList.contains("picking") };
  }

  test("moving over a bar's column picks that bar and marks the chart", () => {
    const { root, send, chosen, picking } = chart();
    send("pointermove", { clientX: at(3) });
    expect(chosen()).toEqual([3]);
    expect(picking()).toBe(true);
    expect(label(root)).toBe("Total tokens · Nov 12, 2026");
    send("pointermove", { clientX: at(7) });
    expect(chosen()).toEqual([7]);
  });

  test("a move left of the first column picks none", () => {
    const { send, chosen, picking } = chart();
    send("pointermove", { clientX: at(2) });
    send("pointermove", { clientX: LEFT + 47 });
    expect(chosen()).toEqual([]);
    expect(picking()).toBe(false);
  });

  test("a mouse that leaves clears the choice; a finger that lifts keeps it", () => {
    const touch = chart();
    touch.send("pointermove", { clientX: at(2) });
    touch.send("pointerleave", { pointerType: "touch" });
    expect(touch.chosen()).toEqual([2]);
    const mouse = chart();
    mouse.send("pointermove", { clientX: at(2) });
    mouse.send("pointerleave", { pointerType: "mouse" });
    expect(mouse.chosen()).toEqual([]);
    expect(mouse.picking()).toBe(false);
  });

  test("losing focus clears the choice", () => {
    const { root, send, chosen } = chart();
    const win = (root.querySelector(".chart") as HTMLElement).ownerDocument.defaultView as unknown as Window & typeof globalThis;
    send("pointermove", { clientX: at(4) });
    (root.querySelector(".chart") as HTMLElement).dispatchEvent(new win.Event("blur") as unknown as Event);
    expect(chosen()).toEqual([]);
  });
});
