/** True when the person asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Scroll behaviour for scrollIntoView/scrollTo. CSS `scroll-behavior` does not
 * reach an explicit `behavior: "smooth"` in script, so it is decided here.
 */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth";
}
