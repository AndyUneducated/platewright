/** Hands a finished file to the user: through the share sheet of a phone or tablet, or as a download. */

/**
 * Whether files of this type go to the system's share sheet. On a touch device that is where a
 * picture is saved to the photos or sent to someone; a download there ends up out of sight. A
 * computer has share sheets too, but people expect a download.
 */
export function sharesFiles(type: string, fileName: string): boolean {
  if (!matchMedia("(pointer: coarse)").matches || !navigator.canShare) return false;
  return navigator.canShare({ files: [new File(["-"], fileName, { type })] });
}

/**
 * Opens the share sheet. A browser allows that only shortly after a tap (Safari: some seconds), and
 * a large file can take longer to make: then the answer is "late", and it takes another tap.
 * Closing the sheet without a choice counts as "done".
 */
export async function shareFile(file: File): Promise<"done" | "late" | "failed"> {
  if (navigator.userActivation && !navigator.userActivation.isActive) return "late";
  try {
    // Nothing but the file: with a title or a text, some apps receive that instead.
    await navigator.share({ files: [file] });
    return "done";
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") return "late";
    // InvalidStateError: the sheet of an earlier tap is still open.
    return name === "AbortError" || name === "InvalidStateError" ? "done" : "failed";
  }
}

export function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  // Safari still reads the URL shortly after the click.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
