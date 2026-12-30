/**
 * Everything whose size grows with the number of templates: the index, and the address of each file.
 * Only `loadLibrary` imports this module, and only when it is needed, so that it is a script of its
 * own and not part of the first download.
 */

import type { Template } from "../model/types";

export { subdivisionNames, templateIndex } from "virtual:template-index";
export const files = import.meta.glob<Template>("/templates/*/*/*.json", { import: "default" });
