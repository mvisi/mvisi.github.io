// The ride to Krujë, played inside the picture of the Skanderbeg project.
// It has its own small world, measured in dots.
import {
  ART,
  CELL,
  bayer,
  clamp,
  ease,
  hash,
  stamp,
  type Palette,
} from "./pixels";

const FADE = 0.7; // Seconds for the picture to turn into the scene
const CASTLE_WIDTH = 62;

interface Wall {
  x: number;
  width: number;
  height: number;
  hit: boolean;
}

export type Ride = ReturnType<typeof createRide>;

export const createRide = () => ({
  shown: 0, // How much of the scene has replaced the picture, 0 to 1
  km: 20,
  distance: 0,
  y: 0,
  vy: 0,
  slow: 0,
  hits: 0,
  walls: [] as Wall[],
  nextWall: 150,
  arrived: 0, // Seconds since Krujë
  held: true,
});

export const horseOffset = (width: number) => Math.min(110, width * 0.22);

/** Moves the ride on and says what happened, if anything did. */
export function stepRide(
  ride: Ride,
  dt: number,
  jump: boolean,
  widthPx: number,
  random: () => number
): "hit" | "arrived" | "over" | undefined {
  const width = Math.ceil(widthPx / CELL);
  const horse = Math.round(horseOffset(widthPx) / CELL);
  let event: "hit" | "arrived" | "over" | undefined;

  ride.shown = ride.arrived
    ? clamp(1 - (ride.arrived - 1.3) / 0.6, 0, 1)
    : Math.min(1, ride.shown + dt / FADE);
  if (ride.shown < 1 && !ride.arrived) return;

  ride.slow = Math.max(0, ride.slow - dt);
  const fullSpeed = 62 + width * 0.16;
  const pace = ride.arrived
    ? Math.max(0, 1 - ride.arrived)
    : ride.slow
      ? 0.45
      : 1;
  ride.distance += fullSpeed * pace * dt;
  if (!ride.arrived) ride.km = Math.max(0, ride.km - pace * dt * 0.95);

  if (jump && !ride.held && ride.y === 0 && !ride.arrived) ride.vy = 112;
  ride.held = jump;
  ride.vy -= (ride.vy > 0 && !jump ? 620 : 360) * dt;
  ride.y = Math.max(0, ride.y + ride.vy * dt);
  if (ride.y === 0) ride.vy = Math.max(0, ride.vy);

  if (ride.distance > ride.nextWall && ride.km > 2.2) {
    ride.walls.push({
      x: ride.distance + width + 6,
      height: 5 + Math.floor(random() * 3),
      width: 4 + Math.floor(random() * 4),
      hit: false,
    });
    ride.nextWall = ride.distance + fullSpeed * (1.35 + random() * 0.95);
  }
  for (const wall of ride.walls) {
    const x = wall.x - ride.distance;
    const over = x < horse + 5 && x + wall.width > horse - 4;
    if (!wall.hit && over && ride.y < wall.height - 1) {
      wall.hit = true;
      ride.hits++;
      ride.slow = 1;
      event = "hit";
    }
  }
  ride.walls = ride.walls.filter((wall) => wall.x - ride.distance > -12);

  if (ride.km <= 0 && !ride.arrived) {
    ride.arrived = 0.001;
    event = "arrived";
  }
  if (ride.arrived) {
    ride.arrived += dt;
    if (ride.arrived > 2) event = "over";
  }
  return event;
}

const scene = document.createElement("canvas");
const context = scene.getContext("2d")!;

/** Draws the ride at one pixel per dot, to be scaled up by the caller. */
export function drawRide(
  ride: Ride,
  palette: Palette,
  widthPx: number,
  heightPx: number,
  drawRider: (c: CanvasRenderingContext2D, x: number, y: number) => void
) {
  const { css, pixel } = palette;
  const width = Math.ceil(widthPx / CELL);
  const height = Math.ceil(heightPx / CELL);
  if (scene.width !== width) scene.width = width;
  if (scene.height !== height) scene.height = height;

  const near = clamp(1 - ride.km / 3, 0, 1); // Krujë comes into view
  const castleX = Math.round(width - CASTLE_WIDTH * ease(near));
  const ground = height - 12;
  const image = context.createImageData(width, height);
  const dots = new Uint32Array(image.data.buffer);
  for (let i = 0; i < width; i++) {
    const a = i + ride.distance * 0.12;
    const b = i + ride.distance * 0.35;
    const beside = Math.max(0, Math.abs(i - castleX - 30) - 30);
    const castleHill = height * 0.5 + 6 + beside * 0.45;
    const farHills =
      height * 0.46 +
      Math.sin(a * 0.031) * height * 0.09 +
      Math.sin(a * 0.083 + 1) * height * 0.035 +
      Math.sin(a * 0.21) * 1.2;
    const farY = Math.min(castleHill, farHills);
    const nearY =
      height * 0.72 +
      Math.sin(b * 0.027 + 2) * height * 0.07 +
      Math.sin(b * 0.071) * height * 0.025;
    for (let j = 0; j < height; j++) {
      const threshold = bayer(i, j);
      if (ride.shown < 1 && threshold >= ride.shown) continue;
      let dot = pixel.background;
      if (j === ground) dot = pixel.accent;
      else if (j > ground) {
        if (threshold < 0.42 - (j - ground) * 0.03) dot = pixel.dim;
      } else if (j > nearY) {
        if (threshold < 0.62) dot = pixel.dim;
      } else if (j > farY) {
        if (threshold < 0.3 - (j - farY) * 0.006) dot = pixel.dim;
      } else if (hash(i + Math.floor(ride.distance * 0.02), j) > 0.994) {
        dot = pixel.accent;
      }
      dots[j * width + i] = dot;
    }
  }
  context.putImageData(image, 0, 0);
  if (ride.shown <= 0.5) return scene;

  if (near > 0) drawCastle(castleX, Math.round(height * 0.5), css);
  for (const wall of ride.walls) {
    const x = Math.round(wall.x - ride.distance);
    const rows = wall.hit ? 2 : wall.height;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < wall.width; i++) {
        context.fillStyle = (i + j * 2) % 4 ? css.pale : css.gray;
        context.fillRect(x + i, ground - 1 - j, 1, 1);
      }
    }
  }

  const x = Math.round(horseOffset(widthPx) / CELL);
  const y = Math.round(ground - ride.y);
  const moving = ride.shown >= 1 && ride.arrived < 1;
  const stride = Math.floor(ride.distance / 7) % 2;
  const legs =
    ride.y > 0 || (moving && !stride)
      ? ART.legsStretched
      : moving
        ? ART.legsGathered
        : ART.legsStanding;
  stamp(context, palette, ART.horse, x - 8, y - 10, "gray", 1);
  stamp(context, palette, legs, x - 8, y - 3, "gray", 1);
  context.fillStyle = css.red; // The cape
  context.fillRect(x - 7 - (moving ? 1 : 0), y - 10, 5, 3);
  context.fillRect(x - 8, y - 8, 4, 2);
  if (ride.slow % 0.2 < 0.12) drawRider(context, x - 6, y - 16);
  return scene;
}

function drawCastle(x: number, y: number, css: Palette["css"]) {
  const rect = (dx: number, dy: number, width: number, height: number) =>
    context.fillRect(x + dx, y + dy, width, height);
  context.fillStyle = css.pale;
  rect(0, 0, 60, 7);
  for (let i = 0; i < 60; i += 4) rect(i, -2, 2, 2);
  rect(12, -13, 9, 13);
  for (let i = 0; i < 9; i += 3) rect(12 + i, -15, 2, 2);
  rect(38, -7, 12, 7);
  context.fillStyle = css.background;
  rect(15, -9, 2, 3);
  rect(27, 2, 4, 5);
  rect(43, -4, 2, 2);
  context.fillStyle = css.red;
  rect(17, -21, 6, 4);
  context.fillStyle = css.pale;
  rect(16, -21, 1, 7);
}
