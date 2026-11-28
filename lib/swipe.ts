// Shared swipe physics for the deal decks (landing preview style): drag a card past a distance, or flick it fast.
export const SWIPE_DISTANCE = 110;
export const SWIPE_VELOCITY = 450;

export type SwipeDirection = "pass" | "flag";

/** Swipe left = Pass, swipe right = Flag for Later. Returns null when the drag was too small. */
export function swipeDecision(offsetX: number, velocityX: number): SwipeDirection | null {
  if (offsetX > SWIPE_DISTANCE || velocityX > SWIPE_VELOCITY) return "flag";
  if (offsetX < -SWIPE_DISTANCE || velocityX < -SWIPE_VELOCITY) return "pass";
  return null;
}

/** Ignore arrow keys while the user is typing or holding a modifier. */
export function isDeckKeyEvent(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  const target = event.target as HTMLElement | null;
  if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return false;
  return event.key === "ArrowLeft" || event.key === "ArrowRight";
}

// Exit and entry motion shared by both decks. `custom` carries the direction, so a card that is
// already leaving keeps animating the right way.
export const cardVariants = {
  enter: { opacity: 0, y: 24, scale: 0.96 },
  center: { opacity: 1, y: 0, scale: 1, x: 0, rotate: 0, transition: { type: "spring" as const, stiffness: 320, damping: 26 } },
  exit: (direction: SwipeDirection) => ({
    opacity: 0,
    x: direction === "flag" ? 440 : -440,
    rotate: direction === "flag" ? 9 : -9,
    transition: { duration: 0.26, ease: "easeIn" as const },
  }),
};

export const flashVariants = {
  enter: { opacity: 0 },
  center: { opacity: 0 },
  exit: (direction: SwipeDirection) => ({ opacity: direction === "flag" ? 1 : 0, transition: { duration: 0.12 } }),
};
