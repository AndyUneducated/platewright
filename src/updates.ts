/**
 * Whether the site has been deployed again since this page was opened. The names of its script
 * files change with their content and the old files are gone, so such a page can no longer load
 * the parts it has not used yet.
 */

const entryScript = (page: Document) => page.querySelector('script[type="module"][src]')?.getAttribute("src");

export async function siteUpdated(): Promise<boolean> {
  try {
    const response = await fetch(import.meta.env.BASE_URL, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok) return false;
    const current = entryScript(new DOMParser().parseFromString(await response.text(), "text/html"));
    return Boolean(current) && current !== entryScript(document);
  } catch {
    return false; // no connection
  }
}
