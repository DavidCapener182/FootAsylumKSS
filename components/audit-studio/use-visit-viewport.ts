import { useEffect } from "react";

// Mobile keyboards can shrink and pan the visible area without changing dvh.
// Use layout pixels at normal scale only, so pinch zoom is still available.
export function useVisitViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement.style;
    const reset = () => {
      root.removeProperty("--visit-viewport-top");
      root.removeProperty("--visit-viewport-height");
    };
    let frame = 0;
    const measure = () => {
      if (Math.abs(viewport.scale - 1) > 0.01) {
        reset();
        return;
      }
      root.setProperty("--visit-viewport-top", `${Math.max(0, viewport.offsetTop)}px`);
      root.setProperty("--visit-viewport-height", `${viewport.height}px`);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      reset();
    };
  }, []);
}
