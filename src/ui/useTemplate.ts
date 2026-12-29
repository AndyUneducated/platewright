import { useEffect, useState } from "react";
import type { Template } from "../model/types";
import { builtIn, loadTemplate } from "../templates/library";

/** The template with this id, once its file has arrived. Files are loaded only once. */
export function useTemplate(id: string | undefined): Template | null {
  const [template, setTemplate] = useState<Template | null>(null);
  useEffect(() => {
    let wanted = true;
    const meta = builtIn.find((m) => m.id === id);
    // Notes are an extra: without a connection the panel is simply left out.
    if (meta) loadTemplate(meta).then((t) => wanted && setTemplate(t), () => {});
    return () => {
      wanted = false;
    };
  }, [id]);
  return template?.id === id ? template : null;
}
