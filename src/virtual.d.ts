declare module "virtual:template-index" {
  import type { TemplateMeta } from "./templates/library";
  import type { LocalText } from "./model/types";
  export const templateIndex: TemplateMeta[];
  /** Names by ISO 3166-2 code. */
  export const subdivisionNames: Record<string, LocalText>;
}
