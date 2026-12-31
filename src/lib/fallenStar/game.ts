// Fallen star: a star falls out of the night sky, takes the light along, and
// climbs the page to get home. Each part of the page is a mission.
import {
  ART,
  CELL,
  bayer,
  clamp,
  ease,
  fract,
  hash,
  mix,
  readPalette,
  stamp,
  type Color,
} from "./pixels";
import {
  findPage,
  measure,
  measurePlatforms,
  type Box,
  type Platform,
} from "./page";
import { loadProgress, saveProgress, type Progress } from "./progress";
import { createRide, drawRide, horseOffset, stepRide, type Ride } from "./ride";
import { pieceHome, starHome, type Sky } from "./sky";

export type Game = ReturnType<typeof createGame>;

type Mode = "quiet" | "fall" | "play" | "ride" | "caught" | "win" | "leave";
type Action = "left" | "right" | "down" | "jump";

const Mission = {
  Contact: 0,
  Copy: 1,
  Posts: 2,
  Bugs: 3,
  Exam: 4,
  Ride: 5,
  Climb: 6,
} as const;

// Lengths in CSS px, times in seconds.
const STEP = 1 / 120;
const GRAVITY = 1500;
const JUMP_HEIGHT = 92;
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
const RUN_SPEED = 195;
const BLOCK_LIFE = 7;

const EXAM = [
  { question: "Which one keeps all 3,000 questions on the phone?", answer: 2 },
  { question: "Which one wraps the app up for Android?", answer: 0 },
  { question: "Which one draws the screens?", answer: 1 },
];
const ANSWERS = ["Expo", "React Native", "SQLite"];
const BUG_RULES = [0, 1, 3, 4, 6]; // Rules in the More projects list

const GOALS = [
  "",
  "Out of reach. Copy makes copies, so jump on it.",
  "Still too high. All posts must have some posts.",
  `There are ${BUG_RULES.length} bugs in this list. Jump on them.`,
  "Exam time. Jump onto the right answer.",
  "A horse is waiting at the edge of the next picture. Get on.",
  "New trick: jump again in mid-air to place a block.",
];
const HINTS = [
  "The RSS link still sends signals upwards.",
  "Copy is the button beside the email address.",
  "All posts is on the right, level with Writing.",
];

const KEYS: Record<string, Action> = {
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
  arrowdown: "down",
  s: "down",
  arrowup: "jump",
  w: "jump",
  " ": "jump",
};

interface Block extends Platform {
  age: number;
}
interface Bug {
  rule: number;
  at: number; // Along the rule, 0 to 1
  direction: number;
  speed: number;
  dead: boolean;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: Color;
  note?: boolean;
}

const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Everything about one run. */
const createRun = (progress: Progress) => ({
  mission: progress.mission,
  time: progress.mission ? progress.time : 0,
  sinceProgress: 0,

  // The star
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  facing: 1,
  ground: undefined as Platform | undefined,
  dropped: undefined as Platform | undefined, // Falling through this one
  coyote: 0,
  jumpBuffer: 0,
  jumpHeld: false,
  flying: 0, // Launched, so the keys do nothing for this long
  walking: 0,
  idle: 0,
  safe: 0, // Can't be hurt for this long
  light: 1,
  helmet: progress.mission > 0 && progress.helmet,

  // The page
  lit: new Map<string, { time: number; x: number }>(),
  touched: new Set(progress.mission ? progress.lit : []),
  finished: [] as number[], // When each mission's part of the page lit up
  piece: undefined as { x: number; y: number; taken: boolean } | undefined,
  copied: progress.mission > Mission.Copy,
  posts: progress.mission > Mission.Posts,
  question: progress.mission > Mission.Exam ? EXAM.length : 0,
  answered: 0, // Shows the result of an answer for this long
  bugs: BUG_RULES.map((rule, i): Bug => ({
    rule,
    at: 0.2 + 0.15 * i,
    direction: i % 2 ? 1 : -1,
    speed: 26 + 5 * i,
    dead: progress.mission > Mission.Bugs,
  })),
  lift: undefined as { y: number; moving: boolean } | undefined,
  liftPlatform: undefined as Platform | undefined,
  signal: 0, // The RSS link is about to launch the star
  blocks: [] as Block[],
  canPlace: true,
  chased: false,
  darkY: Infinity,
  hasLastPiece: false,

  // Extras
  particles: [] as Particle[],
  words: [] as { text: string; x: number; y: number; age: number }[],
  steps: [] as { x: number; y: number }[],
  pins: false,
  letters: 0,
  shake: 0,
});

export function createGame(
  starButton: HTMLButtonElement,
  sky: Sky,
  signal: AbortSignal
) {
  const page = findPage();
  const { leagues, skanderbeg, mjeksia } = page;
  const palette = readPalette();
  const { css, pixel } = palette;
  const root = document.documentElement;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const font = `500 14px ${getComputedStyle(document.body).fontFamily}`;

  const template = document.querySelector<HTMLTemplateElement>(
    "[data-star-interface]"
  )!;
  document.body.append(template.content.cloneNode(true));
  const part = <T extends HTMLElement>(name: string) =>
    document.querySelector<T>(`[data-${name}]`)!;
  const bar = part("bar");
  const pads = part("pads");
  const again = part("again");
  const leaveButton = part("leave");
  const message = bar.querySelector("p")!;
  const slots = [...part("pieces").children];
  const darkness = part<HTMLCanvasElement>("darkness");
  const darkContext = darkness.getContext("2d")!;
  const sprites = part<HTMLCanvasElement>("sprites");
  const c = sprites.getContext("2d")!;

  // Holds what the missions add to the page.
  const layer = document.createElement("div");
  layer.ariaHidden = "true";
  layer.className =
    "absolute top-0 left-0 *:absolute *:whitespace-nowrap *:transition-none";
  page.world.append(layer);

  let mode: Mode = "quiet";
  let progress = loadProgress();
  let run = createRun(progress);
  let ride: Ride = createRide();
  let clock = 0;
  let frame = 0;
  let lastFrame = 0;
  let pending = 0; // Time that has passed but isn't simulated yet
  let byKeyboard = false;

  // The view
  let viewWidth = 0;
  let viewHeight = 0;
  let pageHeight = 0;
  let camera = 0;
  let scale = 1;
  let fade = 0;
  let front = 0; // The edge of the light during the fall and the ending
  let scrollBefore = 0;

  // The level
  let column = { left: 0, right: 0 };
  let platforms: Platform[] = [];
  let moreRules: Platform[] = [];
  let zones: { top: number; bottom: number }[] = [];
  let glows: Box[] = []; // Added things that are always lit
  let images = {} as Record<"leagues" | "skanderbeg" | "mjeksia", Box>;

  // Scenes between playing
  let fallFrom = { x: 0, y: 0 };
  let fallTo = { x: 0, y: 0 };
  let caughtFor = 0;
  let ending = { time: 0, x: 0, y: 0, result: "" };
  let leaving = { time: 0, camera: 0 };

  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const say = (text: string) => {
    if (message.textContent !== text) message.textContent = text;
  };
  const isTouch = () => root.classList.contains("touch");

  /** A line of text or a button on the page, as a platform. */
  function lineOf(el: Element, index = 0) {
    const line = platforms.filter((p) => p.el === el).at(index);
    if (!line) throw new Error("Fallen star lost a line of the page");
    return line;
  }

  // -------------------------------------------------------------- the level

  function build() {
    viewWidth = root.clientWidth;
    viewHeight = innerHeight;
    pageHeight = page.content.offsetHeight;
    const content = measure(page.content, page.world);
    const padding = parseFloat(getComputedStyle(page.content).paddingLeft);
    column = {
      left: content.left + padding,
      right: content.right - padding,
    };
    const level = measurePlatforms(page, viewWidth, pageHeight);
    platforms = level.platforms;
    moreRules = level.moreRules;
    images = {
      leagues: measure(leagues.image, page.world),
      skanderbeg: measure(skanderbeg.image, page.world),
      mjeksia: measure(mjeksia.image, page.world),
    };
    const zone = (first: Element, last = first) => ({
      top: measure(first, page.world).top - 12,
      bottom: measure(last, page.world).bottom + 12,
    });
    const zoneOf = (project: typeof leagues) =>
      zone(project.title, project.techs);
    zones = [
      zone(page.footer),
      zone(page.contact),
      zone(page.writingTitle, page.posts.el),
      zone(page.moreTitle, page.more.el),
      zoneOf(mjeksia),
      zoneOf(skanderbeg),
      { top: -99, bottom: zoneOf(leagues).bottom },
    ];
    if (mode !== "quiet") addMissions();
  }

  /** Where each mission starts, for the fall and for continuing later. */
  function checkpoint() {
    const line = [
      () => lineOf(page.copyright),
      () => lineOf(page.email),
      () => lineOf(page.posts.last.querySelector("a > span:last-child")!, -1),
      () => lineOf(page.more.last.querySelector("span")!),
      () => lineOf(mjeksia.techs),
      () => lineOf(skanderbeg.techs),
      () => lineOf(skanderbeg.title),
    ][run.mission]!();
    return { x: clamp(line.x1 + 70, line.x1, line.x2 - 10), y: line.y };
  }

  /** Stepping stones of stardust between two heights. Returns the top one. */
  function addDust(key: string, low: number, high: number) {
    const count = Math.max(1, Math.ceil((low - high) / 78) - 1);
    let top!: Platform;
    for (let i = 1; i <= count; i++) {
      const x1 = column.left + (i % 2 ? 24 : 98);
      const y = mix(low, high, i / (count + 1));
      top = { key: key + i, x1, x2: x1 + 60, y, dust: true };
      platforms.push(top);
    }
    return top;
  }

  function addElement(
    className: string,
    x: number,
    y: number,
    width?: number,
    height?: number,
    text = ""
  ) {
    const el = document.createElement("div");
    el.className = className;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (width) el.style.width = `${width}px`;
    if (height) el.style.height = `${height}px`;
    layer.append(el);
    return el;
  }

  function appear(el: HTMLElement, i: number, from: Keyframe) {
    if (still.matches) return;
    el.animate([from, {}], {
      duration: 420,
      delay: i * 130,
      easing: "cubic-bezier(.2,.8,.2,1)",
      fill: "backwards",
    });
  }

  /**
   * Adds whatever the player has already set in motion. Runs again after
   * every change and every resize.
   */
  function addMissions(fresh?: "copy" | "posts") {
    platforms = platforms.filter((p) => !p.added && !p.dust);
    layer.textContent = "";
    glows = [];
    run.piece = undefined;
    const put = (x: number, y: number) => (run.piece = { x, y, taken: false });

    if (run.copied) addCopies(fresh === "copy", put);
    // On phones no line of text reaches across to All posts.
    if (viewWidth < 640) {
      const title = lineOf(page.writingTitle);
      const room = lineOf(page.allPosts).x1 - title.x2;
      const count = Math.ceil(room / 110);
      for (let i = 0; i < count; i++) {
        const x1 = title.x2 + (room / count) * (i + 0.5) - 27;
        const y = title.y - (i % 2 ? 6 : 16);
        platforms.push({ key: `path${i}`, x1, x2: x1 + 60, y, dust: true });
      }
    }
    if (run.posts) addPosts(fresh === "posts", put);

    const bugsDone = run.bugs.every((bug) => bug.dead);
    if (run.mission > Mission.Bugs || bugsDone) {
      const low = lineOf(page.moreTitle).y;
      const top = addDust("more", low, lineOf(mjeksia.techs).y);
      if (run.mission === Mission.Bugs) put(top.x1 + 30, top.y - 34);
    }
    addExam();
    addDust("mjeksia", lineOf(mjeksia.title).y, lineOf(skanderbeg.techs).y);

    // The horse waits on the lower edge of its picture.
    platforms.push({
      key: "ledge",
      x1: images.skanderbeg.left,
      x2: images.skanderbeg.right,
      y: images.skanderbeg.bottom - 6,
      added: true,
    });
    addDust("skanderbeg", lineOf(skanderbeg.title).y, lineOf(leagues.techs).y);
    if (run.mission === Mission.Climb) {
      const name = lineOf(page.name);
      put((name.x1 + name.x2) / 2, name.y - 40);
    }

    // Stand on the same thing as before.
    if (run.ground?.key) {
      const { key } = run.ground;
      run.ground = platforms.find((p) => p.key === key);
      if (run.ground) {
        run.y = run.ground.y;
        run.x = clamp(run.x, run.ground.x1, run.ground.x2);
      }
    }
    run.x = clamp(run.x, column.left, column.right);
  }

  /** Copy copies the email address into steps up to the posts. */
  function addCopies(fresh: boolean, put: (x: number, y: number) => void) {
    page.copy.textContent = "Copied";
    const email = lineOf(page.email);
    const low = lineOf(page.contactText).y;
    const lastPost = page.posts.last.querySelector("a > span:last-child")!;
    const high = lineOf(lastPost, -1).y;
    const width = email.x2 - email.x1;
    const inset = email.y - measure(page.email, page.world).top;
    const count = Math.max(1, Math.ceil((low - high) / 78) - 1);
    for (let i = 1; i <= count; i++) {
      const x = column.left + (i % 2 ? 36 : 84);
      const y = mix(low, high, i / (count + 1));
      const el = addElement(
        "text-lg text-accent underline decoration-1 underline-offset-[0.2em]",
        x,
        y - inset,
        undefined,
        undefined,
        page.email.textContent.trim()
      );
      platforms.push({ key: `copy${i}`, x1: x, x2: x + width, y, added: true });
      glows.push({
        left: x - 6,
        top: y - 8,
        right: x + width + 6,
        bottom: y + 24,
      });
      if (fresh) {
        const from = `translate(${email.x1 - x}px,${email.y - y}px)`;
        appear(el, i, { opacity: 0, transform: from });
      }
      if (i === count && run.mission === Mission.Copy) {
        put(x + width / 2, y - 38);
      }
    }
  }

  /** All posts gets posts, which reach up to the list of projects. */
  function addPosts(fresh: boolean, put: (x: number, y: number) => void) {
    const link = lineOf(page.allPosts);
    const row = platforms.filter((p) => p.el && page.more.last.contains(p.el));
    const high = Math.max(...row.map((p) => p.y));
    const count = Math.max(2, Math.ceil((link.y - high) / 72) - 1);
    // On phones they stand above the stepping stones.
    const base = link.y + (viewWidth < 640 ? -24 : 14);
    for (let i = 1; i <= count; i++) {
      const x = link.x1 - 14 - i * 58;
      const y = mix(link.y, high, i / (count + 1));
      const el = addElement(
        "origin-bottom rounded-t-md border border-b-0 border-accent bg-muted",
        x,
        y,
        40,
        base - y
      );
      platforms.push({ key: `post${i}`, x1: x, x2: x + 40, y, added: true });
      glows.push({ left: x - 6, top: y - 9, right: x + 46, bottom: base });
      if (fresh) appear(el, i, { transform: "scaleY(0)" });
      if (i === count && run.mission === Mission.Posts) put(x + 20, y - 38);
    }
  }

  /** The exam, sat inside the picture of the exam app, and its way out. */
  function addExam() {
    const { left, right, top, bottom } = images.mjeksia;
    const width = right - left;
    const question = EXAM[run.question];
    if (run.mission === Mission.Exam) {
      const y = bottom - 6;
      platforms.push({ key: "sill", x1: left, x2: right, y, added: true });
    }
    if (run.mission === Mission.Exam && question) {
      const inset = width < 420 ? 10 : 26;
      const el = addElement(
        "rounded-md bg-background px-3.5 py-2 text-lg text-balance whitespace-normal!",
        left + inset,
        top + inset,
        width - inset * 2
      );
      const count = document.createElement("small");
      count.className = "block text-sm text-muted-foreground";
      count.textContent = `Question ${run.question + 1} of ${EXAM.length}`;
      el.append(count, question.question);
      glows.push({
        left: left + inset - 6,
        top: top + inset - 6,
        right: right - inset + 6,
        bottom: top + inset + el.offsetHeight + 6,
      });
      const gap = 10;
      const size = (width - inset * 2 - gap * 2) / 3;
      const y = bottom - 56;
      ANSWERS.forEach((answer, option) => {
        const x = left + inset + option * (size + gap);
        const node = addElement(
          "grid place-items-center rounded-md border bg-background text-sm data-[result=right]:border-accent data-[result=right]:text-accent data-[result=wrong]:border-[oklch(0.68_0.19_22)] data-[result=wrong]:text-[oklch(0.68_0.19_22)]",
          x,
          y,
          size,
          34,
          answer
        );
        const key = `answer${option}`;
        const edges = { x1: x, x2: x + size, y };
        platforms.push({ key, ...edges, added: true, option, node });
        glows.push({
          left: x - 6,
          top: y - 8,
          right: x + size + 6,
          bottom: y + 42,
        });
      });
    }
    if (question) {
      run.lift = run.liftPlatform = undefined;
      return;
    }
    // The progress bar, now full, is a lift.
    run.lift ??= { y: bottom - 14, moving: false };
    if (run.mission > Mission.Exam) run.lift.y = top - 14;
    const x = left + 20;
    run.liftPlatform = {
      key: "lift",
      x1: x,
      x2: right - 20,
      y: run.lift.y,
      added: true,
      node: addElement(
        "h-2.5 rounded-full bg-accent ring-1 ring-background",
        x,
        0,
        width - 40
      ),
    };
    platforms.push(run.liftPlatform);
  }

  // ---------------------------------------------------- starting and leaving

  const preventDefault = (event: Event) => event.preventDefault();

  function start(byKey: boolean) {
    if (mode !== "quiet") return;
    progress = loadProgress();
    run = createRun(progress);
    mode = "fall";
    byKeyboard = byKey;
    clock = 0;
    seed = 7;
    scale = 1;
    fade = 1;
    front = 0;
    scrollBefore = camera = scrollY;
    root.classList.add("playing");
    for (const type of ["wheel", "touchmove"]) {
      addEventListener(type, preventDefault, { passive: false, signal });
    }
    for (let i = 0; i < run.mission; i++) run.finished[i] = 1;
    build();
    const home = starHome(starButton);
    fallFrom = { x: home.x, y: home.y + 9 };
    fallTo = checkpoint();
    Object.assign(run, fallFrom);

    starButton.dataset.away = "";
    sky.showConstellation(false);
    darkness.hidden = sprites.hidden = false;
    again.hidden = true;
    leaveButton.textContent = "Leave";
    say("");
    showPieces();
    delete bar.dataset.end;
    void bar.offsetHeight; // Starts the bar above the page, so it slides in.
    delete bar.dataset.off;
    delete pads.dataset.off;
    bar.inert = pads.inert = false;
    bar.focus({ preventScroll: true });
    lastFrame = performance.now();
    frame = requestAnimationFrame(loop);
  }

  const showPieces = () => {
    slots.forEach((slot, i) => {
      const last = i === 5 && (run.hasLastPiece || mode === "win");
      slot.toggleAttribute("data-found", i < run.mission - 1 || last);
    });
  };

  /** Puts the page back exactly as it was, scroll position included. */
  function leave(now = false) {
    if (mode === "quiet") return;
    leaving = { time: 0, camera: scale === 1 ? camera : 0 };
    mode = "leave";
    scale = 1;
    page.world.style.transform = "";
    bar.dataset.off = pads.dataset.off = "";
    bar.inert = pads.inert = true;
    releaseAll();
    if (now || still.matches) finishLeaving();
  }

  function finishLeaving() {
    mode = "quiet";
    cancelAnimationFrame(frame);
    layer.textContent = "";
    page.copy.textContent = "Copy";
    darkness.hidden = sprites.hidden = true;
    delete starButton.dataset.away;
    sky.showConstellation(loadProgress().done);
    for (const type of ["wheel", "touchmove"]) {
      removeEventListener(type, preventDefault);
    }
    scrollTo(0, scrollBefore);
    root.classList.remove("playing");
    if (byKeyboard) starButton.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ the missions

  function nextMission() {
    burst(run.x, run.y - 12, 26, "accent");
    run.finished[run.mission] = clock;
    run.mission++;
    run.sinceProgress = 0;
    progress = {
      ...progress,
      mission: run.mission,
      time: run.time,
      lit: [...run.touched],
      helmet: run.helmet,
    };
    saveProgress(progress);
    say(GOALS[run.mission] ?? "");
    showPieces();
    addMissions();
  }

  function burst(
    x: number,
    y: number,
    count: number,
    color: Color,
    speed = 170
  ) {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const v = speed * (0.3 + random() * 0.7);
      const vx = Math.cos(angle) * v;
      const vy = Math.sin(angle) * v - 60;
      const life = 0.4 + random() * 0.5;
      run.particles.push({ x, y, vx, vy, age: 0, life, color });
    }
  }
  const showWord = (text: string, x: number, y: number) =>
    run.words.push({ text, x, y, age: 0 });

  /** Throws the star in an arc that comes down on a point. */
  function launch(x: number, y: number) {
    const over = 40;
    const speed = Math.sqrt(2 * GRAVITY * (run.y - y + over));
    const time = speed / GRAVITY + Math.sqrt((2 * over) / GRAVITY);
    run.vy = -speed;
    run.vx = (x - run.x) / time;
    run.flying = time;
    run.ground = undefined;
  }

  function hurt(direction: number) {
    if (run.safe > 0) return;
    run.safe = 1.1;
    run.vx = direction * 230;
    run.vy = -230;
    run.flying = 0.25;
    run.light = 0.35;
    run.ground = undefined;
    burst(run.x, run.y - 10, 12, "red");
  }

  function land(platform: Platform) {
    const { el, y } = platform;
    const speed = run.vy;
    const isBlock = run.blocks.some((block) => block === platform);
    run.ground = platform;
    run.dropped = undefined;
    run.y = y;
    run.vy = 0;
    run.flying = 0;
    run.canPlace = true;
    if (speed > 200) {
      for (let i = 0; i < 5; i++) {
        run.particles.push({
          x: run.x + (random() - 0.5) * 14,
          y: y - 2,
          vx: (random() - 0.5) * 120,
          vy: -random() * 70,
          age: 0,
          life: 0.3,
          color: "dim",
        });
      }
    }
    if (!isBlock && !platform.solid && !run.lit.has(platform.key)) {
      run.lit.set(platform.key, { time: clock, x: run.x });
    }
    if (platform.text) run.touched.add(platform.key);
    if (!run.steps.some((p) => Math.hypot(p.x - run.x, p.y - y) < 60)) {
      run.steps.push({ x: run.x, y });
    }

    if (platform.option !== undefined && run.answered <= 0) answer(platform);
    if (!el) return;
    if (speed > 260 && !still.matches) {
      const moved = el.closest("li, p, h1, h2, h3, button") ?? el;
      const down = { transform: "translateY(2px)" };
      moved.animate([{ transform: "none" }, down, { transform: "none" }], 170);
    }
    if (el === page.rss) run.signal = 0.35;
    if (run.mission === Mission.Contact && page.contact.contains(el)) {
      nextMission();
    }
    if (el === page.copy && run.mission >= Mission.Copy && !run.copied) {
      run.copied = true;
      addMissions("copy");
      say("Two more of the same. Up you go.");
    }
    if (el === page.allPosts && run.mission === Mission.Posts && !run.posts) {
      run.posts = true;
      addMissions("posts");
      say("Posts. All of them.");
    }
    const onLeagues = leagues.item.contains(el);
    if (run.mission === Mission.Climb && !run.chased && onLeagues) wakeDark();
    findSecret(platform, el, speed);
  }

  /** Things that only curious stars find. */
  function findSecret(platform: Platform, el: Element, speed: number) {
    const onCoin = el === page.copyright && run.x < platform.x1 + 16;
    if (run.mission === Mission.Contact && onCoin && speed > 200) rollCoin();

    if (!platform.text || speed <= 60 || !page.more.el.contains(el)) return;
    const project = el.closest("li")?.querySelector("span")?.textContent ?? "";
    switch (project.trim()) {
      case "Matura Nota":
        showWord("10", run.x, platform.y - 30);
        break;
      case "Travel Map":
        run.pins = true;
        break;
      case "SpottoYT":
        for (let i = 0; i < 3; i++) {
          run.particles.push({
            x: run.x,
            y: platform.y - 24,
            vx: (i - 1) * 40,
            vy: -70 - i * 12,
            age: -i * 0.12,
            life: 1,
            color: "accent",
            note: true,
          });
        }
        break;
      case "Hangman Ranked": {
        if (run.letters === 4) break;
        run.letters++;
        const word = [..."YLLI"].map((l, i) => (i < run.letters ? l : "_"));
        showWord(word.join(" "), run.x, platform.y - 34);
        if (run.letters === 4) say("Ylli. It's Albanian for the star.");
      }
    }
  }

  function rollCoin() {
    if (still.matches) return;
    const { x1, x2 } = lineOf(page.copyright);
    const way = x2 - x1 + 120;
    const rolled = `translate(${way}px,0) rotate(${way * 8}deg)`;
    const gone = `translate(${way + 30}px,60px) rotate(${way * 9}deg)`;
    page.coin.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: rolled, opacity: 1, offset: 0.8 },
        { transform: gone, opacity: 0, offset: 0.92 },
        { transform: "none", opacity: 0, offset: 0.93 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 2600, easing: "linear" }
    );
  }

  function answer(platform: Platform) {
    const right = platform.option === EXAM[run.question]?.answer;
    if (platform.node) platform.node.dataset.result = right ? "right" : "wrong";
    run.answered = right ? 0.8 : 0.7;
    if (right) {
      run.question++;
      burst(run.x, platform.y, 14, "accent");
      say(
        run.question < EXAM.length
          ? "Right."
          : "All 3 right. Ride the progress bar up."
      );
    } else {
      say("Not that one. Try again.");
      hurt(run.x < (platform.x1 + platform.x2) / 2 ? -1 : 1);
      run.dropped = platform;
    }
  }

  function moveBugs(dt: number) {
    for (const bug of run.bugs) {
      const rule = moreRules[bug.rule];
      if (!rule) bug.dead = true; // The list got shorter.
      if (bug.dead || !rule) continue;
      bug.at += (bug.direction * bug.speed * dt) / (column.right - column.left);
      if (bug.at < 0.03 || bug.at > 0.97) {
        bug.direction *= -1;
        bug.at = clamp(bug.at, 0.03, 0.97);
      }
      const x = mix(column.left, column.right, bug.at);
      const { y } = rule;
      const near = Math.abs(run.x - x) <= 17;
      if (!near || run.y < y - 13 || run.y - 17 > y) continue;
      const above = run.vy > 40 && run.y < y + 8;
      const below = run.vy < 0 && run.y > y + 3;
      if (above || below) {
        bug.dead = true;
        if (above) {
          run.vy = -390;
          run.y = y - 14;
        }
        burst(x, y - 6, 14, "gray");
        showWord("fixed", x, y - 24);
        run.sinceProgress = 0;
        const left = run.bugs.filter((b) => !b.dead).length;
        if (left) say(`${left} ${left > 1 ? "bugs" : "bug"} left.`);
        else say("List fixed. The way up is open.");
      } else if (run.ground || run.vy >= 0) {
        hurt(run.x < x ? -1 : 1);
      }
    }
    if (!run.piece && run.bugs.every((bug) => bug.dead)) addMissions();
  }

  function moveLift(dt: number) {
    const { lift, liftPlatform } = run;
    if (!lift || !liftPlatform) return;
    const top = images.mjeksia.top - 14;
    const bottom = images.mjeksia.bottom - 14;
    const riding = run.ground === liftPlatform;
    if (riding) lift.moving = true;
    if (lift.moving) lift.y = Math.max(top, lift.y - 105 * dt);
    if (!riding && run.y > images.mjeksia.bottom + 4) {
      lift.moving = false;
      lift.y = Math.min(bottom, lift.y + 260 * dt);
    }
    liftPlatform.y = lift.y;
    if (riding && lift.y === top) nextMission();
  }

  const horseX = () => {
    const { left, right } = images.skanderbeg;
    return left + horseOffset(right - left);
  };

  function mount() {
    mode = "ride";
    ride = createRide();
    run.vx = run.vy = 0;
    run.ground = undefined;
    say("Jump the walls. Krujë is 20 km away.");
  }

  function rideOn(dt: number) {
    const { left, right, bottom } = images.skanderbeg;
    run.time += dt;
    const event = stepRide(ride, dt, keys.jump, right - left, random);
    if (event === "hit") {
      run.light = 0.5;
      say(`That wall is a gate now${ride.hits > 1 ? " too" : ""}.`);
    } else if (event === "arrived") {
      run.helmet = !ride.hits;
      say(
        ride.hits
          ? "Krujë."
          : "Krujë, and not one wall down. The helmet is yours."
      );
    } else if (event === "over") {
      mode = "play";
      run.x = horseX();
      run.y = bottom - 40;
      nextMission();
      const line = lineOf(skanderbeg.description, -1);
      launch(line.x1 + 70, line.y);
    }
  }

  function wakeDark() {
    run.chased = true;
    run.darkY = run.y + Math.max(viewHeight * 0.5, 330);
    say("Something below noticed the light. Climb!");
  }

  function respawn() {
    const line = lineOf(leagues.techs);
    mode = "play";
    Object.assign(run, {
      x: line.x1 + 40,
      y: line.y - 2,
      vx: 0,
      vy: 0,
      ground: undefined,
      blocks: [],
      hasLastPiece: false,
      safe: 0,
      canPlace: true,
      flying: 0,
    });
    addMissions();
    showPieces();
    wakeDark();
  }

  // --------------------------------------------------------------- playing

  function control(dt: number) {
    const direction = Number(keys.right) - Number(keys.left);
    if (run.flying > 0) run.flying -= dt;
    else {
      const rate = (run.ground ? 1900 : 1250) * dt;
      run.vx += clamp(direction * RUN_SPEED - run.vx, -rate, rate);
      if (direction) run.facing = direction;
    }
    run.walking = run.ground && direction ? run.walking + dt : 0;
    run.idle = run.ground && !direction && !keys.jump ? run.idle + dt : 0;

    run.coyote = run.ground ? 0.09 : run.coyote - dt;
    run.jumpBuffer = keys.jump && !run.jumpHeld ? 0.13 : run.jumpBuffer - dt;
    run.jumpHeld = keys.jump;
    if (run.jumpBuffer > 0 && run.flying <= 0) {
      const climbing = run.mission === Mission.Climb && run.canPlace;
      if (run.coyote > 0) {
        run.vy = -JUMP_SPEED;
        run.coyote = run.jumpBuffer = run.signal = 0;
        run.ground = undefined;
      } else if (climbing) {
        run.canPlace = false;
        run.jumpBuffer = run.coyote = 0;
        run.vy = -JUMP_SPEED;
        const { x, y } = run;
        run.blocks.push({ key: "", x1: x - 17, x2: x + 17, y: y + 2, age: 0 });
        burst(x, y + 4, 5, "dim", 80);
      }
    }
    if (keys.down && run.ground && !run.ground.solid) {
      run.dropped = run.ground;
      run.y += 1;
      run.coyote = 0;
      run.ground = undefined;
    }
  }

  function move(dt: number) {
    const before = run.y;
    const { ground } = run;
    if (ground) {
      const gone =
        !platforms.includes(ground) &&
        !run.blocks.some((block) => block === ground);
      if (gone || run.x < ground.x1 - 6 || run.x > ground.x2 + 6)
        run.ground = undefined;
      else run.y = ground.y;
    }
    if (!run.ground) {
      // Letting go of the key cuts a jump short.
      const cut = run.vy < 0 && !keys.jump && run.flying <= 0;
      run.vy = Math.min(run.vy + GRAVITY * dt * (cut ? 2.1 : 1), 780);
      run.y += run.vy * dt;
    }
    run.x = clamp(run.x + run.vx * dt, column.left, column.right);
    if (run.dropped && run.y > run.dropped.y + 6) run.dropped = undefined;
    if (run.ground || run.vy < 0) return;
    let highest: Platform | undefined;
    for (const p of [...platforms, ...run.blocks]) {
      const crossed = before <= p.y + 0.5 && run.y >= p.y;
      const above = run.x > p.x1 - 7 && run.x < p.x2 + 7;
      if (p === run.dropped || !crossed || !above) continue;
      if (!highest || p.y < highest.y) highest = p;
    }
    if (highest) land(highest);
  }

  function collect() {
    const { piece } = run;
    if (!piece) return;
    const distance = Math.hypot(piece.x - run.x, piece.y - (run.y - 10));
    if (distance < 30 || run.y < piece.y - 24) piece.taken = true;
    if (!piece.taken) return;
    piece.x = mix(piece.x, run.x, 0.12);
    piece.y = mix(piece.y, run.y - 10, 0.12);
    if (distance >= 16) return;
    run.piece = undefined;
    if (run.mission < Mission.Climb) {
      nextMission();
      return;
    }
    run.hasLastPiece = true;
    burst(run.x, run.y - 12, 26, "accent");
    showPieces();
    say("That's all six. Now the sky.");
  }

  function play(dt: number) {
    run.time += dt;
    run.sinceProgress += dt;
    if (run.safe > 0) run.safe -= dt;
    run.light = Math.min(1, run.light + dt * 0.35);
    control(dt);
    move(dt);

    const { mission } = run;
    const hint = HINTS[mission];
    const started =
      (mission === Mission.Copy && run.copied) ||
      (mission === Mission.Posts && run.posts);
    if (run.sinceProgress > 14 && hint && !started) say(hint);

    if (run.signal > 0 && run.ground?.el === page.rss) {
      run.signal -= dt;
      if (run.signal <= 0) {
        const { x1, x2, y } = lineOf(page.email);
        launch(mix(x1, x2, 0.6), y);
      }
    } else run.signal = 0;

    collect();
    if (run.mission === Mission.Bugs) moveBugs(dt);
    if (run.answered > 0) {
      run.answered -= dt;
      if (run.answered <= 0) addMissions();
    }
    if (run.mission === Mission.Exam) moveLift(dt);

    const { bottom } = images.skanderbeg;
    const atPicture = run.y < bottom + 2 && run.y > bottom - 60;
    const atHorse = atPicture && Math.abs(run.x - horseX()) < 24;
    if (run.mission === Mission.Ride && atHorse) mount();

    for (const block of run.blocks) block.age += dt;
    run.blocks = run.blocks.filter((block) => block.age < BLOCK_LIFE);
    if (run.chased) {
      const behind = run.darkY - run.y > viewHeight * 0.43;
      const speed = behind ? 190 : run.hasLastPiece ? 38 : 50;
      run.darkY = Math.max(run.darkY - dt * speed, -60);
      if (run.darkY < run.y - 6) {
        mode = "caught";
        caughtFor = 0;
        say("The dark got you. Once more.");
        return;
      }
    }
    if (run.mission === Mission.Climb && run.y < 24) win();
  }

  // ------------------------------------------------------------ the scenes

  function fall() {
    const wait = 0.75;
    const height = fallTo.y - fallFrom.y;
    const duration = still.matches ? 0.4 : 1 + height / 3000;
    const t = (clock - wait) / duration;
    if (t > 0) {
      run.y = fallFrom.y + height * Math.min(1, t) ** 2.1;
      run.x = mix(fallFrom.x, fallTo.x, clamp(t, 0, 1));
      if (!still.matches) {
        run.particles.push({
          x: run.x + (random() - 0.5) * 12,
          y: run.y - 14,
          vx: 0,
          vy: -20,
          age: 0,
          life: 0.5,
          color: random() < 0.5 ? "accent" : "dim",
        });
      }
    } else if (!still.matches) {
      const tremble = Math.sin(clock * 60) * Math.min(2, clock * 4);
      run.x = fallFrom.x + tremble;
    }
    front = run.y;
    if (t < 1) return;
    mode = "play";
    front = Infinity;
    run.y = fallTo.y - 1;
    run.vx = 20;
    run.vy = -250;
    run.flying = 0.3;
    run.shake = still.matches ? 0 : 0.35;
    burst(run.x, run.y, 30, "accent", 230);
    const how = isTouch()
      ? "Find a way back up to the sky."
      : "Get back up: arrow keys to move and jump.";
    const intro = `Ylli fell, and took the light along. ${how}`;
    say(GOALS[run.mission] || intro);
  }

  function win() {
    mode = "win";
    run.chased = false;
    const isBest = !progress.best || run.time < progress.best;
    const best = isBest ? run.time : progress.best;
    progress = { ...progress, mission: 0, done: true, best };
    saveProgress(progress);
    const lines = platforms.filter((p) => p.text).length;
    const result = `Home in ${formatTime(run.time)}, with ${run.touched.size} of ${lines} lines lit by foot.`;
    ending = {
      time: 0,
      x: run.x,
      y: run.y,
      result: isBest ? result : `${result} Your best is ${formatTime(best)}.`,
    };
    showPieces();
    say("Home.");
    bar.dataset.end = ""; // Moves it out of the sky.
    pads.dataset.off = "";
    pads.inert = true;
  }

  function goHome(dt: number) {
    ending.time += dt;
    const { time } = ending;
    const home = starHome(starButton);
    const t = ease(time / 1.3);
    run.x = mix(ending.x, home.x, t);
    run.y = mix(ending.y, home.y + 9, t) - Math.sin(t * Math.PI) * 40;
    if (still.matches) front = pageHeight * ease(time / 1.5);
    else {
      // Zoom out until the whole page fits, light it up, and come back.
      const room = viewHeight - bar.offsetHeight - 20;
      const fit = Math.min(1, room / pageHeight);
      scale =
        time < 4.4
          ? mix(1, fit, ease((time - 1.2) / 1.3))
          : mix(fit, 1, ease((time - 4.4) / 1.3));
      front = (pageHeight + 200) * ease((time - 1.9) / 2.1);
      page.world.style.transformOrigin = "50% 0";
      page.world.style.transform = scale === 1 ? "" : `scale(${scale})`;
    }
    if (time > (still.matches ? 1.6 : 5.8) && again.hidden) {
      scale = 1;
      page.world.style.transform = "";
      again.hidden = false;
      leaveButton.textContent = "Back to the page";
      say(ending.result);
    }
  }

  function step(dt: number) {
    clock += dt;
    if (mode === "fall") fall();
    else if (mode === "play") play(dt);
    else if (mode === "ride") rideOn(dt);
    else if (mode === "win") goHome(dt);
    else if (mode === "caught") {
      caughtFor += dt;
      if (caughtFor > 1.1) respawn();
    } else if (mode === "leave") {
      leaving.time += dt;
      const t = leaving.time / 0.55;
      fade = 1 - ease(t);
      camera = mix(leaving.camera, scrollBefore, ease(t));
      if (t >= 1) {
        finishLeaving();
        return;
      }
    }
    settleKeys();

    run.shake = Math.max(0, run.shake - dt);
    for (const p of run.particles) {
      p.age += dt;
      if (p.age < 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.note) p.vy += 420 * dt;
    }
    run.particles = run.particles.filter((p) => p.age < p.life);
    for (const word of run.words) {
      word.age += dt;
      word.y -= 22 * dt;
    }
    run.words = run.words.filter((word) => word.age < 1.2);
    if (mode !== "leave") moveCamera(dt);
  }

  function moveCamera(dt: number) {
    let target = run.y - viewHeight * (isTouch() ? 0.55 : 0.6);
    if (mode === "ride") {
      const { top, bottom } = images.skanderbeg;
      target = (top + bottom - viewHeight) / 2;
    } else if (mode === "win") target = 0;
    const max = Math.max(0, page.world.offsetHeight - viewHeight);
    const jump = still.matches && mode === "fall";
    const rate = mode === "fall" ? 14 : 5;
    camera +=
      (clamp(target, 0, max) - camera) * (jump ? 1 : 1 - Math.exp(-rate * dt));
  }

  // --------------------------------------------------------------- drawing

  let light = new Float32Array();
  let darkImage = new ImageData(1, 1);
  /** The dark over the page, dithered, with holes where there is light. */
  function drawDarkness() {
    const width = Math.ceil(viewWidth / CELL) + 1;
    const height = Math.ceil(viewHeight / CELL) + 2;
    if (darkness.width !== width || darkness.height !== height) {
      darkness.width = width;
      darkness.height = height;
      darkness.style.width = `${width * CELL}px`;
      darkness.style.height = `${height * CELL}px`;
      light = new Float32Array(width * height);
      darkImage = new ImageData(width, height);
    }
    const firstRow = Math.floor(camera / CELL);
    darkness.style.transform = `translateY(${firstRow * CELL - camera}px)`;
    const toX = (x: number) =>
      ((x - viewWidth / 2) * scale + viewWidth / 2) / CELL;
    const toY = (y: number) => (y * scale) / CELL - firstRow;

    light.fill(0);
    const brighten = (i: number, j: number, value: number) => {
      const n = j * width + i;
      if (value > (light[n] ?? 0)) light[n] = value;
    };
    if (mode === "fall" || mode === "win") {
      const edge = toY(front);
      for (let j = 0; j < height; j++) {
        const value = (mode === "fall" ? j - edge : edge - j) / 14;
        if (value > 0) {
          light.fill(Math.min(1, value), j * width, (j + 1) * width);
        }
      }
    }
    function lightBox({ left, top, right, bottom }: Box) {
      const x1 = toX(left);
      const x2 = toX(right);
      const y1 = toY(top);
      const y2 = toY(bottom);
      const lastRow = Math.min(height, y2 + 2);
      const lastColumn = Math.min(width, x2 + 2);
      for (let j = Math.max(0, Math.floor(y1 - 2)); j < lastRow; j++) {
        for (let i = Math.max(0, Math.floor(x1 - 2)); i < lastColumn; i++) {
          const outside = Math.max(x1 - i, i - x2, y1 - j, j - y2, 0);
          brighten(i, j, clamp(1 - outside / 3, 0, 1));
        }
      }
    }
    for (const p of platforms) {
      const lit = run.lit.get(p.key);
      if (!lit || p.dust) continue;
      const spread = (clock - lit.time) * 900;
      lightBox({
        left: Math.max(p.x1 - 5, lit.x - spread),
        top: p.y - 6,
        right: Math.min(p.x2 + 5, lit.x + spread),
        bottom: (p.bottom ?? p.y) + 3,
      });
    }
    glows.forEach(lightBox);
    run.finished.forEach((time, i) => {
      const zone = zones[i];
      if (!zone) return;
      const { bottom } = zone;
      const top = mix(bottom, zone.top, ease((clock - time) / 0.9));
      lightBox({ left: 0, top, right: viewWidth, bottom });
    });

    // The star's own light
    if (mode !== "ride") {
      const breath = still.matches ? 0 : Math.sin(clock * 2.4) * 4;
      const reach = (viewWidth < 640 ? 118 : 150) * run.light + breath;
      const radius = (reach * scale) / CELL;
      const x = toX(run.x);
      const y = toY(run.y - 10);
      const lastRow = Math.min(height, y + radius);
      const lastColumn = Math.min(width, x + radius);
      for (let j = Math.max(0, Math.floor(y - radius)); j < lastRow; j++) {
        for (let i = Math.max(0, Math.floor(x - radius)); i < lastColumn; i++) {
          brighten(i, j, 1.35 * (1 - Math.hypot(i - x, j - y) / radius));
        }
      }
    }

    const dots = new Uint32Array(darkImage.data.buffer);
    const alpha = Math.round(255 * 0.82 * fade);
    const shade = ((alpha << 24) | (pixel.background & 0xffffff)) >>> 0;
    const chasing = run.chased || mode === "caught";
    const darkRow = toY(run.darkY);
    const swallowed = mode === "caught" ? caughtFor / 0.8 : 0;
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const n = j * width + i;
        const threshold = bayer(i, j + firstRow);
        const lit = light[n] ?? 0;
        let dot = lit >= 1 || 1 - lit < threshold ? 0 : shade;
        if (chasing) {
          const wave =
            Math.sin(i * 0.09 + clock * 1.7) * 3 +
            Math.sin(i * 0.23 - clock * 2.3) * 2;
          const depth = (j - darkRow + wave) / 16;
          if (depth > threshold || swallowed > threshold) {
            dot = pixel.background;
          }
        }
        dots[n] = dot;
      }
    }
    darkContext.putImageData(darkImage, 0, 0);
  }

  function drawStar(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    look: number,
    eyesOpen = true
  ) {
    stamp(context, palette, ART.star, x, y, "pale", size);
    if (eyesOpen) {
      context.fillStyle = css.background;
      context.fillRect(x + (2 + look) * size, y + 3 * size, size, size);
      context.fillRect(x + (4 + look) * size, y + 3 * size, size, size);
    }
    if (run.helmet) {
      stamp(context, palette, ART.helmet, x, y - 2 * size, "pale", size);
    }
  }

  function drawSprites() {
    const density = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(viewWidth * density);
    const height = Math.round(viewHeight * density);
    if (sprites.width !== width || sprites.height !== height) {
      sprites.width = width;
      sprites.height = height;
      sprites.style.width = `${viewWidth}px`;
      sprites.style.height = `${viewHeight}px`;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, width, height);
    // From here on, positions are relative to the page.
    const zoom = density * scale;
    const offsetX = (density * viewWidth * (1 - scale)) / 2;
    c.setTransform(zoom, 0, 0, zoom, offsetX, -density * camera);
    c.globalAlpha = fade;
    c.font = font;

    if (mode !== "win") drawLevel();
    for (const p of run.particles) {
      if (p.age < 0) continue;
      if (p.note) stamp(c, palette, ART.note, p.x, p.y, p.color);
      else {
        c.fillStyle = css[p.color];
        c.fillRect(p.x, p.y, CELL, CELL);
      }
    }
    c.textAlign = "center";
    c.fillStyle = css.accent;
    for (const { text, x, y } of run.words) {
      c.fillText(text, clamp(x, column.left + 24, column.right - 24), y);
    }
    const flicker = run.safe > 0 && run.safe % 0.16 < 0.07;
    if (mode === "ride") drawRideScene();
    else if (!flicker) drawPlayer();
    if (mode === "win") {
      for (let i = 0; i < 6; i++) {
        const home = pieceHome(starButton, i);
        const t = ease((ending.time - 0.15 * i) / 1.4);
        const angle = i * 1.05 + clock * 3;
        const radius = 34 * (1 - t);
        const x = mix(run.x + Math.cos(angle) * radius, home.x, t);
        const y = mix(run.y - 10 + Math.sin(angle) * radius, home.y, t);
        const at = [Math.round(x - 7), Math.round(y - 7)] as const;
        stamp(c, palette, ART.piece, ...at, "accent");
      }
    }
    c.globalAlpha = 1;
  }

  function drawLevel() {
    const visible = (y: number) =>
      y > camera - 60 && y < camera + viewHeight + 60;
    const dot = (x: number, y: number, color: Color) => {
      c.fillStyle = css[color];
      c.fillRect(x, y, CELL, CELL);
    };
    for (const p of platforms) {
      if (!p.dust || !visible(p.y)) continue;
      for (let i = 0; i < 20; i++) {
        const glint = Math.floor(clock * 3 + i) % 7 ? 0 : 1;
        for (let j = 0; j < 3; j++) {
          if (bayer(i, j + glint) >= 0.85 - j * 0.3) continue;
          dot(p.x1 + i * CELL, p.y + j * CELL, j ? "dim" : "accent");
        }
      }
    }
    for (const block of run.blocks) {
      if (block.age > BLOCK_LIFE - 1.2 && block.age % 0.24 < 0.1) continue;
      const left = Math.round(block.x1) + 0.5;
      for (let j = 0; j < 9; j++) {
        for (let i = 0; i < 11; i++) {
          const edge = i === 0 || j === 0 || i === 10 || j === 8;
          const speck = hash(i, j) > 0.6;
          const color = edge
            ? "dim"
            : j < 2
              ? "accent"
              : speck
                ? "dim"
                : "background";
          dot(left + i * CELL, block.y + j * CELL, color);
        }
      }
    }
    if (run.mission === Mission.Bugs) {
      for (const bug of run.bugs) {
        const rule = moreRules[bug.rule];
        if (bug.dead || !rule || !visible(rule.y)) continue;
        const x = Math.round(mix(column.left, column.right, bug.at) - 7);
        const hop = Math.floor(clock * 6 + bug.rule) % 2;
        stamp(c, palette, ART.bug, x, rule.y - 12 - hop, "gray");
      }
    }
    if (run.piece && visible(run.piece.y)) {
      const float = still.matches ? 0 : Math.round(Math.sin(clock * 3)) * 2;
      const x = Math.round(run.piece.x - 7);
      const y = Math.round(run.piece.y - 7) + float;
      stamp(c, palette, ART.piece, x, y, "accent");
    }
    if (run.mission === Mission.Ride && mode === "play") {
      const x = Math.round(horseX() - 24);
      const y = images.skanderbeg.bottom - 6;
      stamp(c, palette, ART.horse, x, y - 30, "gray");
      stamp(c, palette, ART.legsStanding, x, y - 9, "gray");
    }
    if (run.lift && run.liftPlatform?.node) {
      run.liftPlatform.node.style.transform = `translateY(${run.lift.y}px)`;
    }
    if (run.signal > 0 && run.ground) {
      c.strokeStyle = css.accent;
      c.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        if (run.signal >= 0.33 - i * 0.09) continue;
        c.beginPath();
        const { x1, y } = run.ground;
        c.arc(x1, y - 4, 12 + i * 12, -Math.PI / 2, 0);
        c.stroke();
      }
    }
    if (run.pins) {
      for (const { x, y } of run.steps) {
        if (!visible(y)) continue;
        stamp(c, palette, ART.pin, Math.round(x - 4), y - 15, "accent");
      }
    }
    if (run.chased) drawEyes();
  }

  /** Whatever lives in the dark blinks, and looks at the star. */
  function drawEyes() {
    c.fillStyle = css.red;
    for (let i = 0; i < 7; i++) {
      const open = Math.sin(clock * (1 + hash(i, 5)) + i * 4);
      if (open <= -0.35) continue;
      const along = fract(hash(i, 3) + 0.1);
      const x = mix(column.left, column.right, along);
      const y = run.darkY + 46 + hash(i, 9) * 150;
      const height = open > 0.1 ? 6 : 3;
      const look = clamp((run.x - x) / 40, -3, 3);
      c.fillRect(x - 9 + look, y, 6, height);
      c.fillRect(x + 6 + look, y, 6, height);
    }
  }

  function drawPlayer() {
    const asleep = run.idle > 9;
    const blinking = clock % 3.7 < 0.12;
    const hop = run.walking ? Math.floor(run.walking * 9) % 2 : 0;
    const x = Math.round((run.x - 10.5) * 2) / 2;
    const y = Math.round((run.y - 21) * 2) / 2;
    const look = Math.abs(run.vx) > 20 ? run.facing : 0;
    const hasFeet = mode !== "win" && mode !== "fall";
    const top = y - hop + (hasFeet ? 0 : 3);
    drawStar(c, x, top, CELL, look, !asleep && !blinking);
    if (hasFeet) {
      const feet = y + (run.ground ? 18 : 16);
      const stride = hop ? 3 : 0;
      c.fillStyle = css.accent;
      c.fillRect(x + 6 - stride, feet, CELL, CELL);
      c.fillRect(x + 12 + stride, feet, CELL, CELL);
    }
    if (asleep && !still.matches) {
      const t = (run.idle % 1.8) / 1.8;
      c.globalAlpha = fade * (1 - t);
      c.fillStyle = css.accent;
      c.fillText("z", run.x + 14 + t * 10, run.y - 22 - t * 22);
      c.globalAlpha = fade;
    }
  }

  function drawRideScene() {
    const { left, right, top, bottom } = images.skanderbeg;
    const width = right - left;
    const height = bottom - top;
    const scene = drawRide(ride, palette, width, height, (context, x, y) =>
      drawStar(context, x, y, 1, 1)
    );
    const sceneWidth = scene.width * CELL;
    const sceneHeight = scene.height * CELL;
    c.save();
    c.beginPath();
    c.roundRect(left, top, width, height, 12);
    c.clip();
    c.imageSmoothingEnabled = false;
    c.drawImage(scene, left, bottom - sceneHeight, sceneWidth, sceneHeight);
    c.restore();
    if (ride.shown <= 0.6) return;
    c.fillStyle = css.pale;
    c.textAlign = "left";
    const label = ride.km > 0 ? `${Math.ceil(ride.km)} km` : "Krujë";
    c.fillText(label, left + 18, top + 30);
  }

  function render() {
    if (mode === "quiet") return;
    const shake =
      Math.round(Math.sin(clock * 90) * 5 * (run.shake / 0.35)) || 0;
    const wanted = Math.max(0, camera);
    scrollTo(0, wanted + shake);
    camera = scrollY; // Where the browser really is, so everything lines up.
    drawDarkness();
    drawSprites();
    if (Math.abs(wanted - camera) < 1.5) camera = wanted;
  }

  function loop(now: number) {
    pending += Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    while (pending >= STEP) {
      step(STEP);
      pending -= STEP;
    }
    render();
    if (mode !== "quiet") frame = requestAnimationFrame(loop);
  }

  // ----------------------------------------------------------------- input

  const keys = { left: false, right: false, down: false, jump: false };
  // A tap can start and end between two frames, so every press is held until
  // the game has seen it once.
  const unseen = new Set<Action>();
  const ended = new Set<Action>();
  function press(action: Action) {
    keys[action] = true;
    unseen.add(action);
    ended.delete(action);
  }
  function release(action: Action) {
    if (unseen.has(action)) ended.add(action);
    else keys[action] = false;
  }
  function settleKeys() {
    unseen.clear();
    for (const action of ended) keys[action] = false;
    ended.clear();
  }
  function releaseAll() {
    unseen.clear();
    ended.clear();
    keys.left = keys.right = keys.down = keys.jump = false;
    for (const pad of pads.querySelectorAll("button")) delete pad.dataset.down;
  }

  addEventListener(
    "keydown",
    (event) => {
      if (mode === "quiet" || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (event.key === "Escape") {
        leave();
        return;
      }
      const action = KEYS[event.key.toLowerCase()];
      const onButton = (event.target as Element).closest("button");
      if (!action || (event.key === " " && onButton)) return;
      event.preventDefault();
      if (!event.repeat) press(action);
    },
    { signal }
  );
  addEventListener(
    "keyup",
    (event) => {
      const action = KEYS[event.key.toLowerCase()];
      if (action) release(action);
    },
    { signal }
  );
  addEventListener("blur", releaseAll, { signal });
  for (const pad of pads.querySelectorAll("button")) {
    const action = pad.dataset.action as Action;
    pad.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      pad.dataset.down = "";
      press(action);
      pad.setPointerCapture(event.pointerId);
    });
    const up = () => {
      delete pad.dataset.down;
      release(action);
    };
    pad.addEventListener("pointerup", up);
    pad.addEventListener("pointercancel", up);
    pad.addEventListener("lostpointercapture", up);
    pad.addEventListener("contextmenu", preventDefault);
  }

  // The touch controls show for whoever turns out to use touch.
  if (matchMedia("(pointer: coarse)").matches) root.classList.add("touch");
  addEventListener(
    "pointerdown",
    ({ pointerType }) => {
      if (pointerType === "touch") root.classList.add("touch");
    },
    { signal, capture: true }
  );
  // Tabbing or clicking into the page means the visitor wants the page.
  page.content.addEventListener("focusin", () => {
    if (mode === "quiet" || mode === "leave") return;
    const here = scrollY;
    leave(true);
    scrollTo(0, here);
  });
  leaveButton.addEventListener("click", () => leave());
  again.addEventListener("click", () => {
    leave(true);
    start(byKeyboard);
  });
  addEventListener(
    "resize",
    () => {
      if (mode === "quiet" || mode === "leave") return;
      page.world.style.transform = "";
      build();
      if (mode !== "fall") return;
      const home = starHome(starButton);
      fallFrom = { x: home.x, y: home.y + 9 };
      fallTo = checkpoint();
    },
    { signal }
  );
  // Leaving the home page in the middle of a game.
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    mode = "quiet";
    root.classList.remove("playing", "touch");
  });

  return { start };
}
