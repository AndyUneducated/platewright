/** Downloading parts of the app and fonts. */

/** A file of the site could not be fetched, also not at the second attempt. */
export class LoadError extends Error {}

/**
 * Runs a download, and once more after a moment when it fails: a phone that changes networks often
 * loses a single request. Browsers fetch a module again when its import has failed.
 */
export async function loadTwice<T>(load: () => Promise<T>, pause = 400): Promise<T> {
  try {
    return await load();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
  try {
    return await load();
  } catch (error) {
    throw new LoadError(error instanceof Error ? error.message : String(error), { cause: error });
  }
}
