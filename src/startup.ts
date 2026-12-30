/**
 * Opening what is in storage. Nothing stored is trusted: it may come from an older build, an
 * interrupted write or a manual edit, and a design that cannot be drawn would lock the user out.
 *
 * The check has two steps, so that the validator does not delay the first plate:
 * 1. src/model/precheck.ts, at once. What passes can be drawn.
 * 2. The full JSON Schema, in the background after the plate is on screen.
 * What fails either step stays in storage but is not used. A design of version 1 is not damaged: it is dropped without a word.
 */

import { openDefaultTemplate } from "./actions";
import { t } from "./i18n";
import { isOutdated, looksLikeDesign } from "./model/precheck";
import { cleanDesign } from "./render/clean";
import { useEditor } from "./state/editor";
import { useLibrary } from "./state/library";
import { toast, useUi } from "./state/ui";
import { loadDraft, saveDraft, saveDraftAtOnce, setDraftAside } from "./storage/db";

let saving = true;

/** Keeps the open design in storage so that a reload loses nothing. */
function autosave() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failing = false;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    const design = useEditor.getState().history?.present;
    if (!design || !saving) return;
    saveDraft({ design }).then(
      () => (failing = false),
      () => {
        // Said once, not with every keystroke. Without any storage the user already knows.
        if (!failing && !useLibrary.getState().memoryOnly) toast(t("app.draftNotKept"), { kind: "error" });
        failing = true;
      },
    );
  };
  useEditor.subscribe((state, previous) => {
    if (state.history?.present === previous.history?.present) return;
    clearTimeout(timer);
    timer = setTimeout(write, 200);
  });
  // Leaving the page within that delay must not lose the last edit.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || timer === undefined) return;
    const design = useEditor.getState().history?.present;
    if (design && saving) saveDraftAtOnce({ design });
    write();
  });
}

async function replaceDamagedDraft(draft: unknown) {
  await setDraftAside(draft).catch(() => {});
  await openDefaultTemplate();
  toast(t("app.draftDamaged"), { kind: "error" });
}

/** Opens the draft, or the default plate, and then checks everything that is stored. */
export async function openStored() {
  await openAndCheck();
  performance.mark("storage-checked"); // lets the end-to-end tests know, without guessing a time
}

async function openAndCheck() {
  const [draft] = await Promise.all([loadDraft().catch(() => undefined), useLibrary.getState().load().catch(() => {})]);
  if (useLibrary.getState().memoryOnly) toast(t("app.noStorage"), { kind: "error" });
  autosave();
  const stored = (draft as { design?: unknown } | null | undefined)?.design;
  const usable = looksLikeDesign(stored);
  // A template chosen while storage was being read wins over the draft.
  const untouched = useEditor.getState().history === null;
  if (usable) {
    if (untouched) useEditor.getState().reset(cleanDesign(stored));
  } else if (draft !== undefined && !isOutdated(stored)) await replaceDamagedDraft(draft);
  else await openDefaultTemplate();
  useUi.setState({ started: true });

  await new Promise((resolve) => setTimeout(resolve, 500));
  await useLibrary.getState().verify().catch(() => {});
  const { damaged } = useLibrary.getState();
  if (damaged > 0) toast(t("app.libraryDamaged", { n: damaged }), { kind: "error" });
  if (!usable || !untouched) return;
  const valid = await import("./model/schema").then(({ validateDesign }) => validateDesign(cleanDesign(stored)).ok, () => true);
  if (valid) return;
  const present = useEditor.getState().history?.present;
  if (present && present.id !== stored.id) {
    // Something else is open by now. It stays, without the damaged design in its undo history.
    await setDraftAside(draft).catch(() => {});
    useEditor.getState().reset({ ...present });
    return;
  }
  useEditor.setState({ history: null });
  await replaceDamagedDraft(draft);
}

/** For the crash screen: puts the open design aside and starts over. */
export async function startFresh() {
  saving = false;
  await setDraftAside().catch(() => {});
  location.reload();
}
