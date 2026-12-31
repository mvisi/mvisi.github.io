// Shared by everything that Fallen star draws.

export const CELL = 3; // CSS px per dot, the same as the starfield

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
export const fract = (value: number) => value - Math.floor(value);

// The same hash as the starfield's shader.
export function hash(x: number, y: number) {
  const a = fract(x * 123.34);
  const b = fract(y * 456.21);
  const d = a * (a + 45.32) + b * (b + 45.32);
  return fract((a + d) * (b + d));
}

const BAYER = Array.from({ length: 64 }, (_, i) => {
  const x = i & 7;
  const y = i >> 3;
  let value = 0;
  for (let k = 0; k < 3; k++) {
    const bx = (x >> k) & 1;
    const by = (y >> k) & 1;
    value += ((bx ^ by) * 2 + by) * 4 ** (2 - k);
  }
  return (value + 0.5) / 64;
});
/** 8x8 ordered dither threshold for a dot. */
export const bayer = (x: number, y: number) =>
  BAYER[(x & 7) + ((y & 7) << 3)] ?? 0;

const COLORS = {
  background: "var(--background)",
  dim: "color-mix(in oklch, var(--accent) 45%, var(--background))",
  accent: "var(--accent)",
  pale: "oklch(0.93 0.03 262)",
  gray: "var(--muted-foreground)",
  red: "oklch(0.68 0.19 22)",
};
export type Color = keyof typeof COLORS;
export type Palette = ReturnType<typeof readPalette>;

/** Resolves the site's colors for a canvas, as CSS and as packed pixels. */
export function readPalette() {
  const probe = document.createElement("span");
  // Under reduced motion, global.css gives every change a tiny transition, and
  // the color read here would still be the one before it.
  probe.style.transition = "none";
  document.body.append(probe);
  const css = {} as Record<Color, string>;
  const pixel = {} as Record<Color, number>;
  for (const name of Object.keys(COLORS) as Color[]) {
    // Mixed with itself in sRGB, a color reads as "color(srgb 0.1 0.2 0.3)".
    probe.style.color = `color-mix(in srgb, ${COLORS[name]}, ${COLORS[name]})`;
    const parts = getComputedStyle(probe).color.match(/[\d.e-]+/g) ?? [];
    const [r = 0, g = 0, b = 0] = parts.map((part) =>
      Math.round(clamp(Number(part), 0, 1) * 255)
    );
    css[name] = `rgb(${r} ${g} ${b})`;
    pixel[name] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  probe.remove();
  return { css, pixel };
}

// Sprites. A "#" takes the color passed to stamp(), and letters are fixed:
// g gray, r red, w pale.
export const ART = {
  star: ["...#...", "..###..", "#######", ".#####.", ".#####.", "..###.."],
  piece: ["..#..", "..#..", "#####", "..#..", "..#.."],
  bug: [".g.g.", "ggggg", "grgrg", "g.g.g"],
  note: [".##", ".#.", ".#.", "##.", "##."],
  pin: [".#.", "###", "###", ".#.", ".#."],
  helmet: ["w.....w", "ww...ww", ".wwwww.", "..www.."],
  horse: [
    "............##..",
    "...........####.",
    "..........######",
    ".#.......####.##",
    "#.###########...",
    "#.###########...",
    "..###########...",
  ],
  legsStanding: ["..#..#...#..#...", "..#..#...#..#...", "..#..#...#..#..."],
  legsStretched: [".##..#....#.##..", "##....#...#...#.", "#.............#."],
  legsGathered: ["...###...###....", "....#.....##....", "................"],
};

export function stamp(
  context: CanvasRenderingContext2D,
  palette: Palette,
  art: string[],
  x: number,
  y: number,
  color: Color,
  size = CELL
) {
  art.forEach((row, j) => {
    [...row].forEach((dot, i) => {
      if (dot === ".") return;
      const fixed = { g: "gray", r: "red", w: "pale" } as const;
      const name = dot in fixed ? fixed[dot as keyof typeof fixed] : color;
      context.fillStyle = palette.css[name];
      context.fillRect(x + i * size, y + j * size, size, size);
    });
  });
}
