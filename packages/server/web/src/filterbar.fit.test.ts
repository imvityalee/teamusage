import { Window } from "happy-dom";
import { afterEach, describe, expect, test } from "vitest";
import { fitPopover } from "./filterbar.js";

/** Where an open menu panel sits when it would pass the edge of the viewport. happy-dom has no layout, so the sizes are set by hand. */

const GUTTER = 8;
let win: Window | undefined;
afterEach(async () => {
  await win?.happyDOM.close();
  win = undefined;
});

/** A bar with one open panel `width` wide, whose button's wrapper starts `left` from the viewport's left, in a viewport `viewport` wide. */
function setup(left: number, width: number, viewport: number) {
  win = new Window({ settings: { disableJavaScriptEvaluation: true } });
  const doc = win.document as unknown as Document;
  doc.body.innerHTML = '<div id="bar"><div class="wrap"><button>Filter</button><div class="menu-panel"></div></div></div>';
  const bar = doc.getElementById("bar") as HTMLElement;
  const wrap = bar.querySelector(".wrap") as HTMLElement;
  const panel = bar.querySelector(".menu-panel") as HTMLElement;
  wrap.getBoundingClientRect = () => ({ left }) as DOMRect;
  Object.defineProperty(panel, "offsetWidth", { configurable: true, value: width });
  Object.defineProperty(doc.documentElement, "clientWidth", { configurable: true, value: viewport });
  return { bar, panel };
}

describe("fitPopover", () => {
  test("does nothing without an open panel", () => {
    const { bar, panel } = setup(900, 300, 1000);
    panel.hidden = true;
    panel.style.left = "5px";
    fitPopover(bar);
    expect(panel.style.left).toBe("5px");
    expect(panel.style.transformOrigin).toBe("");
  });

  test("a panel that fits gets neither left nor transform-origin", () => {
    const { bar, panel } = setup(100, 300, 1000);
    fitPopover(bar);
    expect(panel.style.left).toBe("");
    expect(panel.style.transformOrigin).toBe("");
  });

  test("a panel past the right edge moves left by the overflow and grows from its button's corner", () => {
    const { bar, panel } = setup(800, 300, 1000);
    fitPopover(bar);
    // 800 + 300 = 1100; the right limit is 1000 - 8 = 992.
    expect(panel.style.left).toBe("-108px");
    expect(panel.style.transformOrigin).toBe("108px top");
  });

  test("a panel that would then pass the left gutter is held at it", () => {
    const { bar, panel } = setup(20, 400, 300);
    fitPopover(bar);
    expect(panel.style.left).toBe(`${GUTTER - 20}px`);
    expect(panel.style.transformOrigin).toBe(`${20 - GUTTER}px top`);
  });

  test("a second call once the panel fits again removes both properties", () => {
    const { bar, panel } = setup(800, 300, 1000);
    fitPopover(bar);
    expect(panel.style.left).not.toBe("");
    Object.defineProperty(bar.ownerDocument.documentElement, "clientWidth", { configurable: true, value: 2000 });
    fitPopover(bar);
    expect(panel.style.left).toBe("");
    expect(panel.style.transformOrigin).toBe("");
  });
});
