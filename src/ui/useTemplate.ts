import { useEffect, useState } from "react";
import type { Design, Template } from "../model/types";
import { useLibrary } from "../state/library";
import { builtIn, loadTemplate, personalMeta, type TemplateMeta } from "../templates/library";

/** What is known at once about the template a design was made from. */
export function useTemplateMeta(design: Design): TemplateMeta | undefined {
  const personal = useLibrary((s) => s.templates);
  const own = personal.find((t) => t.id === design.templateId);
  return builtIn.find((m) => m.id === design.templateId) ?? (own && personalMeta(own));
}

/** The whole template file, once it has arrived. The files of built-in templates are loaded only once. */
export function useFullTemplate(id: string | undefined): Template | null {
  const personal = useLibrary((s) => s.templates);
  const [template, setTemplate] = useState<Template | null>(null);
  useEffect(() => {
    let wanted = true;
    const own = personal.find((t) => t.id === id);
    const meta = builtIn.find((m) => m.id === id) ?? (own && personalMeta(own));
    // Notes are an extra: without a connection the panel is simply left out.
    if (meta) loadTemplate(meta, personal).then((t) => wanted && setTemplate(t), () => {});
    return () => {
      wanted = false;
    };
  }, [id, personal]);
  return template?.id === id ? template : null;
}
