import { tokenOf } from "./fragment-token.js";

/**
 * Loads the page again when a link with a token is given to a tab that already shows it (`/open`, `/invite`): only the
 * fragment changes, which loads nothing, so the page's start, which takes the token out of the address before any
 * request, would not run. A fragment that holds no token is left alone. The start takes the token out with
 * `history.replaceState`, which in a browser fires no `hashchange`, and before the page adds this listener.
 */
export function reloadOnTokenLink(win: Window): void {
  win.addEventListener("hashchange", () => {
    if (tokenOf(win.location.hash) !== null) win.location.reload();
  });
}
