/**
 * Numbers in the interface: Western digits (0 1 2 3) inside right-to-left text.
 * After Arabic letters a sign would jump to the other side of its number («%90»), so a
 * number with a sign starts with an invisible left-to-right mark.
 */
const LEFT_TO_RIGHT = '\u200e';

export function formatNumber(value: number | string): string {
  return String(value);
}

/** «90%». */
export function percentText(value: number | string): string {
  return `${LEFT_TO_RIGHT}${formatNumber(value)}%`;
}

/** «+15». */
export function plusText(value: number | string): string {
  return `${LEFT_TO_RIGHT}+${formatNumber(value)}`;
}
