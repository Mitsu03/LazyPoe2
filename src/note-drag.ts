/** Where a dragged note started: the pointer's screen position (CSS pixels) and the window's (physical pixels). */
export interface NoteDrag { x: number; y: number; left: number; top: number }

/** The note window's physical position for the pointer at (screenX, screenY), in CSS pixels. */
export function dragTarget(drag: NoteDrag, screenX: number, screenY: number, scale: number) {
  const ratio = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return {
    x: Math.round(drag.left + (screenX - drag.x) * ratio),
    y: Math.round(drag.top + (screenY - drag.y) * ratio),
  };
}
