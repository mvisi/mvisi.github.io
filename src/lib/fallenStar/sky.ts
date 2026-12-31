// What Fallen star adds to the starfield while nobody is playing: the
// constellation that a finished game leaves behind, and shooting stars.
import { CELL, mix, readPalette, type Color } from "./pixels";
import { loadProgress } from "./progress";

const STAR_CENTER = 33; // Half the size of the star button, in CSS px

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  start: number;
  life: number;
  tail: number;
  color: Color;
}

export type Sky = ReturnType<typeof createSky>;

/** Where the loose star rests, relative to the page. */
export const starHome = (star: HTMLElement) => ({
  x: star.offsetLeft + STAR_CENTER,
  y: star.offsetTop + STAR_CENTER,
});

/** The six pieces and the star make a V, like the site's icon. */
export function pieceHome(star: HTMLElement, i: number) {
  const home = starHome(star);
  const row = 3 - (i % 3);
  const size = innerWidth < 640 ? 0.8 : 1;
  return {
    x: home.x + (i < 3 ? -1 : 1) * row * 14 * size,
    y: home.y - row * 27 * size,
  };
}

export function createSky(
  star: HTMLElement,
  starfield: HTMLElement,
  signal: AbortSignal
) {
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 size-full [image-rendering:pixelated]";
  starfield.after(canvas);
  const context = canvas.getContext("2d")!;
  const palette = readPalette();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let sparks: Spark[] = [];
  let constellation = loadProgress().done;
  let frame = 0;

  function dot(x: number, y: number, color: Color) {
    context.fillStyle = palette.css[color];
    context.fillRect(Math.round(x), Math.round(y), 1, 1);
  }

  function drawConstellation(time: number) {
    const points = [0, 1, 2]
      .map((i) => pieceHome(star, i))
      .concat(starHome(star))
      .concat([5, 4, 3].map((i) => pieceHome(star, i)))
      .map(({ x, y }) => ({
        x: Math.round(x / CELL),
        y: Math.round(y / CELL),
      }));
    points.forEach(({ x, y }, i) => {
      const from = points[i - 1];
      for (let k = 1; from && k < 5; k++) {
        dot(mix(from.x, x, k / 5), mix(from.y, y, k / 5), "dim");
      }
      if (i === 3) return; // The loose star itself, which is a button.
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ] as const) {
        dot(x + dx, y + dy, "dim");
      }
      dot(x, y, Math.sin(time * 1.3 + i * 2) > -0.6 ? "pale" : "accent");
    });
  }

  function draw() {
    const time = performance.now() / 1000;
    canvas.width = Math.ceil(canvas.clientWidth / CELL);
    canvas.height = Math.ceil(canvas.clientHeight / CELL);
    if (constellation) drawConstellation(time);
    sparks = sparks.filter((spark) => time < spark.start + spark.life);
    for (const spark of sparks) {
      const age = time - spark.start;
      if (age < 0) continue;
      const x = spark.x + spark.vx * age;
      const y = spark.y + spark.vy * age + spark.gravity * age * age;
      for (let k = 0; k < spark.tail; k++) {
        const color = k ? "dim" : spark.color;
        dot(x - spark.vx * k * 0.02, y - spark.vy * k * 0.02, color);
      }
    }
  }

  function animate() {
    draw();
    frame = sparks.length ? requestAnimationFrame(animate) : 0;
  }

  /** Shooting stars, or fireworks around New Year in Tirana. */
  function celebrate() {
    if (still.matches) return;
    const now = performance.now() / 1000;
    const width = canvas.width;
    const day = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Tirane",
      day: "2-digit",
      month: "2-digit",
    }).format(new Date());
    if (day === "31/12" || day === "01/01") {
      for (let n = 0; n < 7; n++) {
        const x = width * (0.2 + 0.6 * Math.random());
        const y = 18 + 50 * Math.random();
        const start = now + n * 0.45;
        const color = (["accent", "pale", "red"] as const)[n % 3]!;
        const rocket = { x, y: 130, vx: 0, vy: (y - 130) / 0.7, gravity: 0 };
        sparks.push({ ...rocket, start, life: 0.7, tail: 4, color: "pale" });
        for (let k = 0; k < 44; k++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 6 + 22 * Math.random();
          sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            gravity: 9,
            start: start + 0.7,
            life: 0.7 + 0.7 * Math.random(),
            tail: 2,
            color,
          });
        }
      }
    } else {
      for (let n = 0; n < 9; n++) {
        sparks.push({
          x: width * (0.3 + 0.8 * Math.random()),
          y: -4,
          vx: -90,
          vy: 48,
          gravity: 0,
          start: now + n * 0.22,
          life: 1.6,
          tail: 12,
          color: "pale",
        });
      }
    }
    if (!frame) animate();
  }

  const resizer = new ResizeObserver(draw);
  resizer.observe(canvas);
  // The constellation only twinkles, so a few frames a second are enough.
  const twinkle = setInterval(() => {
    if (constellation && !frame && !still.matches && scrollY < 430) draw();
  }, 250);
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    clearInterval(twinkle);
    resizer.disconnect();
  });

  return {
    celebrate,
    /** The game draws its own pieces, so it hides the constellation. */
    showConstellation(shown: boolean) {
      constellation = shown;
      draw();
    },
  };
}
