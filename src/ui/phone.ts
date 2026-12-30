/** What differs on a phone: the layout, and the room an on-screen keyboard leaves. */

import { useEffect, useSyncExternalStore } from "react";

/** The phone layout. src/styles.css has the same condition: a narrow window, or a phone on its side, which can be wider. */
export const PHONE = "(max-width: 860px), (max-height: 500px) and (pointer: coarse)";
export const isPhoneLayout = () => matchMedia(PHONE).matches;

const subscribeLayout = (run: () => void) => {
  const query = matchMedia(PHONE);
  query.addEventListener("change", run);
  return () => query.removeEventListener("change", run);
};
/** For what is not only laid out in another way on a phone, but made of other parts. */
export const usePhoneLayout = () => useSyncExternalStore(subscribeLayout, isPhoneLayout);

/** Less than this is a browser's toolbar, not a keyboard. */
const KEYBOARD_MIN = 120;
/** On its side, Safari's bars and the keyboard can leave nothing at all. The field then stays this high, below them. */
const ROOM_MIN = 64;
/** Space kept around a field that is brought into view. */
const MARGIN = 12;

/** Scrolls the panel a field is in, and nothing else, until the field is in view. */
function reveal(field: Element | null) {
  if (!(field instanceof HTMLElement) || !field.matches("input, textarea, select") || field.closest(".menu-pop")) return;
  const panel = field.closest("aside, .page");
  if (!panel) return;
  const room = panel.getBoundingClientRect();
  const box = field.getBoundingClientRect();
  // The name and the Done button of a layer stay at the top of its panel.
  const top = room.top + (panel.querySelector(".panel-head")?.getBoundingClientRect().height ?? 0);
  const below = box.bottom + MARGIN - room.bottom;
  const above = box.top - MARGIN - top;
  if (below > 0) panel.scrollTop += Math.min(below, Math.max(0, above));
  else if (above < 0) panel.scrollTop += above;
}

/**
 * An on-screen keyboard covers the lower half of a phone. Browsers leave the page as it is and push
 * the plate off the screen, so the app shrinks to the part that can be seen. Where a browser makes
 * the page itself smaller, nothing is covered and nothing is left to do.
 *
 * Safari also scrolls the window to the place the field had before the app shrank, although the page
 * is no longer than the window. From then on its innerHeight is that of the visible part, so only
 * clientHeight tells how much is covered. The window is scrolled back: the panel does the scrolling.
 */
export function useKeyboardRoom() {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const root = document.documentElement;
    const isOpen = () => root.dataset.keyboard !== undefined;
    const fit = () => {
      // Zooming in with two fingers makes the visible part smaller too, and scrolls it.
      const zoomed = seen.scale >= 1.05;
      if (!zoomed && scrollY !== 0) scrollTo(0, 0);
      if (!zoomed && root.clientHeight - seen.height > KEYBOARD_MIN) {
        root.style.setProperty("--app-height", `${Math.max(ROOM_MIN, seen.height)}px`);
        root.style.setProperty("--app-top", `${seen.offsetTop}px`);
        if (isOpen()) return;
        root.dataset.keyboard = "";
        reveal(document.activeElement);
      } else {
        root.style.removeProperty("--app-height");
        root.style.removeProperty("--app-top");
        delete root.dataset.keyboard;
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (isOpen()) reveal(e.target as Element);
    };
    // A button that takes the focus closes the keyboard, and then moves away with the rest of the panel. In Safari it never does.
    const keepOpen = (e: MouseEvent) => {
      if (isOpen() && (e.target as Element).closest("aside button")) e.preventDefault();
    };
    seen.addEventListener("resize", fit);
    seen.addEventListener("scroll", fit);
    addEventListener("scroll", fit);
    addEventListener("mousedown", keepOpen);
    addEventListener("focusin", onFocus);
    return () => {
      seen.removeEventListener("resize", fit);
      seen.removeEventListener("scroll", fit);
      removeEventListener("scroll", fit);
      removeEventListener("mousedown", keepOpen);
      removeEventListener("focusin", onFocus);
    };
  }, []);
}
