/**
 * Where a finger or the pointer has pressed, nothing moves. What a press changes can make a panel
 * longer or shorter above the pressed control, or so short that it cannot stay scrolled as far as
 * it was. The panel is then scrolled by the difference before the browser paints.
 *
 * Browsers have something like it ("scroll anchoring"), but Safari does not, and the others keep
 * whatever is at the top of the panel in place, not what was pressed.
 */

import { useEffect } from "react";

/** Everything that scrolls and holds controls. Lists in menus are not here: a choice closes them. */
const PANELS = "aside, .page, .tree-scroll";
const CONTROLS = "button, input, select, textarea, summary, label, a, [role=treeitem]";
/** A shelf of templates: its head sticks to the top of the panel, so the shelf stands for the controls in it. */
const SHELF = ".shelf";
/** Set on a panel: blank room at its end, so that it can stay scrolled when its content becomes shorter. See src/styles.css. */
const ROOM = "--room";
/** Set on a panel: blank room below the properties of a layer, when they are too short to reach down to the pressed row of the layer list. */
const GAP = "--gap";

interface Held {
  control: Element;
  panel: HTMLElement;
  /** Where the control is within the content of the panel, whatever part of it is in view. */
  place: number;
  scroll: number;
}
let held: Held | null = null;

const placeOf = (control: Element, panel: HTMLElement) => (control.closest(SHELF) ?? control).getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
const blank = (panel: HTMLElement, name: string) => parseFloat(panel.style.getPropertyValue(name)) || 0;

function setBlank(panel: HTMLElement, name: string, size: number) {
  if (size > 0) panel.style.setProperty(name, `${size}px`);
  else panel.style.removeProperty(name);
}

/** Scrolls a panel to a place, with just as much room at its end as that takes. */
function scrollPanel(panel: HTMLElement, to: number) {
  const top = Math.max(0, to);
  const end = top + panel.clientHeight;
  // A panel never reports less than its own height, so its content is measured with more than enough room.
  const plenty = Math.ceil(end);
  setBlank(panel, ROOM, plenty);
  const content = panel.scrollHeight - plenty;
  setBlank(panel, ROOM, top > 0 ? Math.ceil(end - content) : 0);
  panel.scrollTop = top;
}

/** After every change in the panel, before it is painted. */
function keep() {
  if (!held) return;
  const { control, panel } = held;
  if (!control.isConnected || control.getClientRects().length === 0) {
    clearBlanks(panel);
    release();
    return;
  }
  // Scrolling, by the user or to a field that got the focus, does not change the place. Only a panel
  // that has become too short is scrolled by the browser, to its end.
  const cut = panel.scrollTop < held.scroll && panel.scrollTop >= panel.scrollHeight - panel.clientHeight - 1;
  const from = cut ? held.scroll : panel.scrollTop;
  const gap = blank(panel, GAP);
  if (gap > 0) setBlank(panel, GAP, 0);
  let to = from + placeOf(control, panel) - held.place;
  if (to < 0 && control.closest("[data-section=layers]") && panel.querySelector(".layer-panel")) {
    setBlank(panel, GAP, -to);
    to = 0;
  }
  if (cut || gap > 0 || Math.abs(to - from) > 0.1 || blank(panel, ROOM) > 0) scrollPanel(panel, to);
  held.place = placeOf(control, panel);
  held.scroll = panel.scrollTop;
  observer?.takeRecords(); // the changes made here
}

/** Scrolls a panel from inside the app, so that a pressed control does not bring it back. */
export function scrollHeld(panel: HTMLElement, to: number) {
  scrollPanel(panel, to);
  if (held?.panel !== panel) return;
  held.place = placeOf(held.control, panel);
  held.scroll = panel.scrollTop;
}

/** For a panel whose content is replaced by something that has nothing to do with a pressed control. */
export function clearBlanks(panel: HTMLElement) {
  setBlank(panel, ROOM, 0);
  setBlank(panel, GAP, 0);
}

function release() {
  observer?.disconnect();
  if (held) held.panel.style.overflowAnchor = "";
  held = null;
}

let observer: MutationObserver | undefined;

function hold(e: Event) {
  release();
  const control = e.target instanceof Element ? e.target.closest(CONTROLS) : null;
  const panel = control?.closest<HTMLElement>(PANELS);
  if (!control || !panel) return;
  held = { control, panel, place: placeOf(control, panel), scroll: panel.scrollTop };
  // Only while something is held: the long lists of templates need the browser's own way when they are scrolled.
  panel.style.overflowAnchor = "none";
  observer?.observe(panel, { subtree: true, childList: true, attributes: true, characterData: true });
}

/** Whether the pressed control is still there, and so decides how far its panel is scrolled. */
export const isHeld = (panel: Element) => held !== null && held.panel === panel && held.control.isConnected;

/** For the whole app, once. */
export function useStillControls() {
  useEffect(() => {
    observer = new MutationObserver(keep);
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = (e: Event) => {
      const panel = e.target;
      if (!(panel instanceof HTMLElement) || !panel.matches(PANELS)) return;
      if (held?.panel === panel) {
        held.scroll = panel.scrollTop;
        const [box, room] = [held.control.getBoundingClientRect(), panel.getBoundingClientRect()];
        if (box.bottom < room.top || box.top > room.bottom) release();
      }
      // Room that has been scrolled out of view goes. Not while the panel moves: that could stop it.
      clearTimeout(idle);
      if (blank(panel, ROOM) > 0) idle = setTimeout(() => scrollPanel(panel, panel.scrollTop), 200);
    };
    // The start of a scroll with a finger, or of a drag, is no press.
    addEventListener("pointercancel", release, true);
    addEventListener("dragstart", release, true);
    addEventListener("pointerdown", hold, true);
    addEventListener("keydown", hold, true);
    addEventListener("scroll", onScroll, true);
    return () => {
      release();
      clearTimeout(idle);
      removeEventListener("pointercancel", release, true);
      removeEventListener("dragstart", release, true);
      removeEventListener("pointerdown", hold, true);
      removeEventListener("keydown", hold, true);
      removeEventListener("scroll", onScroll, true);
    };
  }, []);
}
