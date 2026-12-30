/** The built-in templates in React: their list, and the file of one. */

import { useEffect, useState } from "react";
import { create } from "zustand";
import { reportLoadFailure } from "../actions";
import { t } from "../i18n";
import type { Template } from "../model/types";
import { loadLibrary, loadTemplate, type Library } from "../templates/library";

const useLoaded = create<{ library: Library | null }>()(() => ({ library: null }));
let asked = false;

function ask() {
  if (asked) return;
  asked = true;
  loadLibrary().then(
    (library) => useLoaded.setState({ library }),
    () => {
      asked = false;
      void reportLoadFailure(t("app.loadFailed"), ask, { stay: true });
    },
  );
}

/** The index, or null until it has arrived. The first component that wants it sends for it, after it has been drawn. */
export function useBuiltIn(): Library | null {
  useEffect(ask, []);
  return useLoaded((s) => s.library);
}

/** The template with this id, once its file has arrived. Files are loaded only once. */
export function useTemplate(id: string | undefined): Template | null {
  const library = useBuiltIn();
  const [template, setTemplate] = useState<Template | null>(null);
  useEffect(() => {
    let wanted = true;
    const meta = id === undefined ? undefined : library?.byId.get(id);
    // Notes are an extra: without a connection the panel is simply left out.
    if (meta) loadTemplate(meta).then((t) => wanted && setTemplate(t), () => {});
    return () => {
      wanted = false;
    };
  }, [id, library]);
  return template?.id === id ? template : null;
}
