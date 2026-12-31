// The loose star while it waits to be clicked: it wakes up, blinks, watches
// the pointer, and hops now and then.
import { mix } from "./pixels";

const BLINK = 130; // ms
const REACH = 90; // How far away, in CSS px, the eyes are turned all the way

export function createIdle(star: HTMLElement, signal: AbortSignal) {
  const eyes = star.querySelector("[data-eyes]")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const timers = new Set<number>();
  let lastWatched = -Infinity;

  function after(delay: number, action: () => void) {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      action();
    }, delay);
    timers.add(timer);
  }
  /** Repeats an action, each time after a different wait in ms. */
  function sometimes(least: number, most: number, action: () => void) {
    after(mix(least, most, Math.random()), () => {
      action();
      sometimes(least, most, action);
    });
  }

  /** Turns the eyes, with x and y from -1 to 1, by whole CSS px. */
  function look(x: number, y: number) {
    const turn = (value: number) => Math.round(value * 2) / 3;
    eyes.setAttribute("transform", `translate(${turn(x)} ${turn(y)})`);
  }
  function watch({ clientX, clientY }: PointerEvent) {
    const { left, top, width, height } = star.getBoundingClientRect();
    const x = clientX - left - width / 2;
    const y = clientY - top - height / 2;
    const distance = Math.max(REACH, Math.hypot(x, y));
    look(x / distance, y / distance);
    lastWatched = performance.now();
  }
  function blink() {
    star.dataset.blink = "";
    after(BLINK, () => delete star.dataset.blink);
  }

  // It starts as one more star in the sky, and then opens its eyes.
  after(still.matches ? 0 : 1600, () => {
    star.dataset.awake = "";
    after(500, blink);
    after(500 + BLINK * 2, blink);
    sometimes(2600, 5200, blink);
    // Glances around when there is no pointer to watch, as on a phone.
    sometimes(2200, 4200, () => {
      if (performance.now() - lastWatched < 4000) return;
      const angle = Math.random() * Math.PI * 2;
      const turned = Math.random() < 0.3 ? 0 : 1;
      look(Math.cos(angle) * turned, Math.sin(angle) * turned);
    });
    // The animation lasts as long. Under reduced motion only the sparks show.
    sometimes(5000, 9000, () => {
      star.dataset.hop = "";
      after(600, () => delete star.dataset.hop);
    });
  });

  addEventListener("pointermove", watch, { passive: true, signal });
  addEventListener("pointerdown", watch, { passive: true, signal });
  signal.addEventListener("abort", () => timers.forEach(clearTimeout));
}
