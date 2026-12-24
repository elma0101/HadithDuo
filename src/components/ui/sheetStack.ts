/**
 * Open bottom sheets, newest last, so the Android back button closes the top one (§2).
 */
const stack: Array<() => void> = [];

export function pushSheet(close: () => void): () => void {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

export function hasOpenSheet(): boolean {
  return stack.length > 0;
}

/** Closes the newest sheet; false when none is open. */
export function closeTopSheet(): boolean {
  const close = stack[stack.length - 1];
  if (!close) return false;
  close();
  return true;
}
