/** Puts a text on the clipboard. False where the browser does not allow it (an address without https, for example). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
