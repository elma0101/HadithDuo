import { SIZE } from './pixelRig';

/** Default character size in CSS px, and the size on short screens (characters prompt §2). */
export const CHARACTER_SIZE_DEFAULT = 112;
export const CHARACTER_SIZE_SHORT = 84;
/** Screens this tall or shorter use the short size (a 360 × 640 phone, for example). */
export const SHORT_SCREEN_MAX_HEIGHT = 720;

/**
 * The CSS size closest to `target`, without exceeding it, at which one art pixel covers a
 * whole number of device pixels. 112 px is 4 device px per art px at 2× and 6 at 3×; 84 px
 * is 3 at 2×, and becomes 74.67 px (4 device px) at 3×, where 84 would be 4.5.
 */
export function crispCharacterSize(target: number, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const devicePxPerArtPx = Math.max(1, Math.floor((target * dpr) / SIZE + 1e-9));
  return (devicePxPerArtPx * SIZE) / dpr;
}

/**
 * Small screens (characters prompt §5): a main button that is visible without scrolling
 * today must stay visible. `mainBottom` is the button's bottom edge from the top of the
 * scrolled content, measured with (`rowShown`) or without the character row; `rowCost` is
 * the height the row adds. Returns false when the row would push the button out of view.
 */
export function characterFitsAboveFold(input: {
  mainBottom: number | null;
  rowShown: boolean;
  rowCost: number;
  viewportHeight: number;
}): boolean {
  const { mainBottom, rowShown, rowCost, viewportHeight } = input;
  if (mainBottom === null) return true;
  const withoutRow = rowShown ? mainBottom - rowCost : mainBottom;
  const visibleToday = withoutRow <= viewportHeight;
  return !visibleToday || withoutRow + rowCost <= viewportHeight;
}
