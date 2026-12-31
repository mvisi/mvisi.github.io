// A star falls out of the night sky and climbs the page to get home.
// Every platform is measured from the real page: lines of text, buttons, rules and pictures.
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const make = (tag, cls, parent, text = "") => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return parent.appendChild(el);
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t));
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const world = $(".world"), page = $(".page"), layer = $(".layer"), starButton = $(".star");

  const CELL = 3; // CSS px per dot, the same as the site's starfield
  const GRAVITY = 1500, JUMP = 92, RUN = 195, STEP = 1 / 120;
  const JUMP_V = Math.sqrt(2 * GRAVITY * JUMP);

  // ---------------------------------------------------------------- colours
  function resolve(css) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const x = c.getContext("2d", { willReadFrequently: true });
    const probe = make("i", "", document.body);
    probe.style.color = css;
    x.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    x.fillRect(0, 0, 1, 1);
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }
  const rgb = {
    bg: resolve("var(--background)"),
    dim: resolve("color-mix(in oklch, var(--accent) 45%, var(--background))"),
    accent: resolve("var(--accent)"),
    pale: resolve("oklch(0.93 0.03 262)"),
    grey: resolve("var(--muted-foreground)"),
    red: resolve("var(--danger)"),
  };
  const css = Object.fromEntries(Object.entries(rgb).map(([k, v]) => [k, `rgb(${v})`]));
  const u32 = ([r, g, b], a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const BAYER = Array.from({ length: 64 }, (_, i) => {
    let x = i & 7, y = i >> 3, v = 0;
    for (let k = 0; k < 3; k++) {
      const bx = (x >> k) & 1, by = (y >> k) & 1;
      v += ((bx ^ by) * 2 + by) * 4 ** (2 - k);
    }
    return (v + 0.5) / 64;
  });
  const bayer = (x, y) => BAYER[(x & 7) + ((y & 7) << 3)];

  // ---------------------------------------------------------------- saved between visits
  const KEY = "fallen-star";
  let save = { done: false, best: 0, ch: 0, time: 0, lit: [], helmet: false };
  try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

  // ---------------------------------------------------------------- the sky
  // The site's starfield, redrawn in 2D so that the game's own stars can join it.
  const sky = $(".sky canvas"), skyCtx = sky.getContext("2d");
  let haze, hazeAt = -1, sparks = [];
  const fract = (v) => v - Math.floor(v);
  function hash(x, y) {
    let a = fract(x * 123.34), b = fract(y * 456.21);
    const d = a * (a + 45.32) + b * (b + 45.32);
    a += d; b += d;
    return fract(a * b);
  }
  function smooth(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j);
    return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
  }
  function drawHaze(t) {
    haze ??= document.createElement("canvas");
    const w = (haze.width = sky.width), h = (haze.height = sky.height);
    const x = haze.getContext("2d"), img = x.createImageData(w, h), px = new Uint32Array(img.data.buffer), dim = u32(rgb.dim);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let p = (i + t * 0.09) / h * 2.1 + 2.3, q = j / h * 2.1 + 7.1, sum = 0, amp = 0.5;
      for (let k = 0; k < 4; k++) { sum += amp * smooth(p, q); [p, q] = [p * 1.6 + q * 1.2 + 11.3, q * 1.6 - p * 1.2 + 4.7]; amp /= 2; }
      if (bayer(i, j) < ease((sum - 0.49) / 0.4) * 0.22) px[j * w + i] = dim;
    }
    x.putImageData(img, 0, 0);
  }
  const home = () => {
    const l = starButton.offsetLeft + 33, t = starButton.offsetTop + 33;
    return { x: l, y: t };
  };
  // The six pieces and the star make a V, like the site's icon.
  const spot = (i) => {
    const h = home(), k = 3 - (i % 3), side = i < 3 ? -1 : 1, u = innerWidth < 640 ? 0.8 : 1;
    return { x: h.x + side * k * 14 * u, y: h.y - k * 27 * u };
  };
  function drawSky(t) {
    const w = Math.ceil(sky.clientWidth / CELL), h = Math.ceil(sky.clientHeight / CELL);
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; hazeAt = -1; }
    if (hazeAt < 0 || Math.abs(t - hazeAt) > 12) { drawHaze(t); hazeAt = t; }
    const c = skyCtx;
    c.clearRect(0, 0, w, h);
    c.drawImage(haze, 0, 0);
    for (const [grid, speed, density, peak, seed] of [[7, 0.18, 0.32, 0.55, 0], [13, 0.36, 0.42, 0.85, 41], [23, 0.6, 0.5, 1, 83]]) {
      const off = t * speed;
      for (let gx = Math.floor(off / grid); gx * grid < w + off; gx++) for (let gy = 0; gy * grid < h; gy++) {
        const id = (s) => hash(gx + seed + s, gy + seed + s);
        if (id(0) > density) continue;
        const x = Math.round(gx * grid + 1 + Math.floor(id(7.1) * (grid - 2)) - off), y = gy * grid + 1 + Math.floor(id(13.7) * (grid - 2));
        const pulse = 0.5 + 0.5 * Math.sin(t * (0.5 + 1.7 * id(5.3)) + id(2.9) * 40);
        const b = peak * (0.45 + 0.55 * id(3.3)) * mix(1, pulse, 0.6);
        if (b < 0.12) continue;
        if (b > 0.82) { c.fillStyle = css.dim; c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3); }
        c.fillStyle = b > 0.82 ? css.accent : css.dim;
        c.fillRect(x, y, 1, 1);
      }
    }
    if (save.done && (mode === "quiet" || mode === "exit")) {
      const pts = [0, 1, 2].map(spot).concat(home(), [5, 4, 3].map(spot)).map((p) => [Math.round(p.x / CELL), Math.round(p.y / CELL)]);
      pts.forEach(([x, y], i) => {
        if (i) for (let k = 1; k < 5; k++) { c.fillStyle = css.dim; c.fillRect(Math.round(mix(pts[i - 1][0], x, k / 5)), Math.round(mix(pts[i - 1][1], y, k / 5)), 1, 1); }
        if (i === 3) return;
        c.fillStyle = css.dim; c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3);
        c.fillStyle = Math.sin(t * 1.3 + i * 2) > -0.6 ? css.pale : css.accent; c.fillRect(x, y, 1, 1);
      });
    }
    sparks = sparks.filter((s) => t < s.t0 + s.life);
    for (const s of sparks) {
      const a = t - s.t0;
      if (a < 0) continue;
      const x = s.x + s.vx * a, y = s.y + s.vy * a + s.g * a * a;
      for (let k = 0; k < s.tail; k++) { c.fillStyle = k ? css.dim : css[s.c]; c.fillRect(Math.round(x - s.vx * k * 0.02), Math.round(y - s.vy * k * 0.02), 1, 1); }
    }
  }
  // Pressing the clock: shooting stars, or fireworks around New Year.
  const clock = $(".clock");
  const tirana = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Tirane", ...o }).format(new Date());
  const tick = () => { clock.textContent = tirana({ hour: "2-digit", minute: "2-digit" }) + " in Tirana"; clock.hidden = false; };
  tick(); setInterval(tick, 15e3);
  clock.addEventListener("click", () => {
    const now = performance.now() / 1000, w = sky.width, day = tirana({ day: "2-digit", month: "2-digit" });
    if (still.matches) return;
    if (day === "31/12" || day === "01/01") for (let n = 0; n < 7; n++) {
      const x = w * (0.2 + 0.6 * Math.random()), y = 18 + 50 * Math.random(), t0 = now + n * 0.45, c = ["accent", "pale", "red"][n % 3];
      sparks.push({ x, y: 130, vx: 0, vy: (y - 130) / 0.7, g: 0, t0, life: 0.7, tail: 4, c: "pale" });
      for (let k = 0; k < 44; k++) { const a = Math.random() * 7, v = 6 + 22 * Math.random(); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 9, t0: t0 + 0.7, life: 0.7 + 0.7 * Math.random(), tail: 2, c }); }
    } else for (let n = 0; n < 9; n++) sparks.push({ x: w * (0.3 + 0.8 * Math.random()), y: -4, vx: -90, vy: 48, g: 0, t0: now + n * 0.22, life: 1.6, tail: 12, c: "pale" });
  });

  // ---------------------------------------------------------------- sprites
  const ART = {
    star: ["...#...", "..###..", "#######", ".#####.", ".#####.", "..###.."],
    piece: ["..#..", "..#..", "#####", "..#..", "..#.."],
    bug: [".g.g.", "ggggg", "grgrg", "g.g.g"],
    note: [".##", ".#.", ".#.", "##.", "##."],
    pin: [".#.", "###", "###", ".#.", ".#."],
    helmet: ["w.....w", "ww...ww", ".wwwww.", "..www.."],
    horse: ["............##..", "...........####.", "..........######", ".#.......####.##", "#.###########...", "#.###########...", "..###########..."],
    legs: [["..#..#...#..#...", "..#..#...#..#...", "..#..#...#..#..."], [".##..#....#.##..", "##....#...#...#.", "#.............#."], ["...###...###....", "....#.....##....", "................"]],
  };
  function stamp(c, art, x, y, colour, size = CELL, flip = false) {
    art.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === ".") return;
      c.fillStyle = ch === "g" ? css.grey : ch === "r" ? css.red : ch === "w" ? css.pale : colour;
      c.fillRect(x + (flip ? row.length - 1 - i : i) * size, y + j * size, size, size);
    }));
  }

  // ---------------------------------------------------------------- measuring the page
  let vw = 0, vh = 0, docH = 0, col = { l: 0, r: 0 }, P = [], glows = [], zones = [], shots = {};
  const box = (el) => {
    const r = el.getBoundingClientRect(), w = world.getBoundingClientRect();
    return { l: r.left - w.left, r: r.right - w.left, t: r.top - w.top, b: r.bottom - w.top };
  };
  const ruler = document.createElement("canvas").getContext("2d");
  const capOffsets = new Map();
  function capOffset(el) {
    const s = getComputedStyle(el), font = `${s.fontWeight} ${s.fontSize} "Instrument Sans"`;
    if (!capOffsets.has(font)) { ruler.font = font; const m = ruler.measureText("H"); capOffsets.set(font, m.fontBoundingBoxAscent - m.actualBoundingBoxAscent); }
    return capOffsets.get(font);
  }
  function lines(el) {
    const range = document.createRange(), w = world.getBoundingClientRect(), out = [];
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) {
      if (r.width < 4) continue;
      const line = out.find((o) => Math.abs(o.b - (r.bottom - w.top)) < 8);
      if (line) { line.l = Math.min(line.l, r.left - w.left); line.r = Math.max(line.r, r.right - w.left); if (r.height > line.b - line.t) { line.t = r.top - w.top; line.b = r.bottom - w.top; } }
      else out.push({ l: r.left - w.left, r: r.right - w.left, t: r.top - w.top, b: r.bottom - w.top });
    }
    return out;
  }
  const at = (el, j = 0) => P.filter((p) => p.el === el).at(j);
  function build() {
    vw = root.clientWidth; vh = innerHeight; docH = page.offsetHeight;
    const pb = box(page), pad = parseFloat(getComputedStyle(page).paddingLeft);
    col = { l: pb.l + pad, r: pb.r - pad };
    P = [];
    $$("[data-text]").forEach((el, i) => { if (!el.hidden) lines(el).forEach((r, j) => P.push({ k: `t${i}.${j}`, el, x1: r.l, x2: r.r, y: r.t + capOffset(el), b: r.b, text: true })); });
    $$("[data-box]").forEach((el, i) => { const r = box(el); P.push({ k: `b${i}`, el, x1: r.l, x2: r.r, y: r.t, b: r.b, text: true }); });
    $$(".rows li + li, .posts li + li").forEach((el, i) => { const r = box(el); P.push({ k: `r${i}`, el, x1: r.l, x2: r.r, y: r.t, b: r.t + 1, rule: el.parentNode.id === "more" }); });
    P.push({ k: "floor", x1: 0, x2: vw, y: docH - 6, b: docH, solid: true });
    shots = Object.fromEntries(["leagues", "skanderbeg", "mjeksia"].map((id) => [id, box($(`#${id} .shot`))]));
    const z = (a, b = a) => ({ t: box(a).t - 12, b: box(b).b + 12 });
    zones = [z($("#foot")), z($("#contact")), z($("#writing")), z($(".sub"), $("#more")), z($("#mjeksia")), z($("#skanderbeg")), { t: -99, b: box($("#leagues")).b + 12 }];
    if (S) dress();
  }

  // Stepping stones made of stardust, for the gaps where the page itself has nothing to stand on.
  function dust(key, low, high, x0) {
    const n = Math.max(1, Math.ceil((low - high) / 78) - 1);
    for (let i = 1; i <= n; i++) {
      const x = x0 + (i % 2 ? 0 : 74);
      P.push({ k: key + i, x1: x, x2: x + 60, y: mix(low, high, i / (n + 1)), dust: true });
    }
    return P.at(-1);
  }
  const QUIZ = [["Which one keeps all 3,000 questions on the phone?", 2], ["Which one wraps the app up for Android?", 0], ["Which one draws the screens?", 1]];
  const ANSWERS = ["Expo", "React Native", "SQLite"];
  // Adds whatever the player has already set in motion. Runs again after every resize.
  function dress(fresh = "") {
    P = P.filter((p) => !p.made && !p.dust);
    layer.textContent = "";
    glows = [];
    S.piece = null;
    const put = (cls, x, y, w, h, text) => {
      const el = make("div", cls, layer, text);
      Object.assign(el.style, { left: x + "px", top: y + "px", width: w && w + "px", height: h && h + "px" });
      return el;
    };
    const appear = (el, i, from) => still.matches || el.animate([from, {}], { duration: 420, delay: i * 130, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    // Copy copies the line that it sits next to.
    const mail = at($("#email")), para = at($("#contact p")), last = at($(".posts li:last-child .desc"), -1);
    if (S.copied) {
      $("#copy").textContent = "Copied";
      const n = Math.max(1, Math.ceil((para.y - last.y) / 78) - 1), width = mail.x2 - mail.x1;
      for (let i = 1; i <= n; i++) {
        const y = mix(para.y, last.y, i / (n + 1)), x = col.l + (i % 2 ? 36 : 84), el = put("copyline", x, y - (mail.y - box($("#email")).t), 0, 0, "visarmullaj07@gmail.com");
        P.push({ k: "copy" + i, x1: x, x2: x + width, y, made: true });
        glows.push([x - 6, y - 8, x + width + 6, y + 24]);
        if (fresh === "copy") appear(el, i, { opacity: 0, transform: `translate(${mail.x1 - x}px,${mail.y - y}px)` });
      }
      if (S.ch === 1) S.piece = { x: P.at(-1).x1 + width / 2, y: P.at(-1).y - 38 };
    }
    // All posts has posts.
    const allPosts = at($("#all-posts")), bottomRow = $("#more li:last-child"), rowY = Math.max(...P.filter((p) => bottomRow.contains(p.el)).map((p) => p.y));
    // On phones no line of text reaches across to All posts.
    if (vw < 640) {
      const h2 = at($("#writing h2")), room = allPosts.x1 - h2.x2, n = Math.ceil(room / 110);
      for (let i = 0; i < n; i++) { const x = h2.x2 + (room / n) * (i + 0.5) - 27; P.push({ k: "d2." + i, x1: x, x2: x + 60, y: h2.y - (i % 2 ? 6 : 16), dust: true }); }
    }
    if (S.posts) {
      const n = Math.max(2, Math.ceil((allPosts.y - rowY) / 72) - 1), base = vw < 640 ? allPosts.y - 24 : allPosts.y + 14; // On phones the bars stand above the stepping stones.
      for (let i = 1; i <= n; i++) {
        const y = mix(allPosts.y, rowY, i / (n + 1)), x = allPosts.x1 - 14 - i * 58, el = put("post", x, y, 40, base - y);
        P.push({ k: "post" + i, x1: x, x2: x + 40, y, made: true });
        glows.push([x - 6, y - 9, x + 46, base]);
        if (fresh === "posts") appear(el, i, { transform: "scaleY(0)" });
      }
      if (S.ch === 2) S.piece = { x: P.at(-1).x1 + 20, y: P.at(-1).y - 38 };
    }
    // Five bugs, then a way out of the list.
    const sub = at($(".sub")), techs = (id) => at($(`#${id} .meta p`)), title = (id) => at($(`#${id} h3 a`));
    S.rules = P.filter((p) => p.rule);
    if (S.ch > 3 || (S.ch === 3 && S.bugs.every((b) => b.dead))) {
      const top = dust("d3.", sub.y, techs("mjeksia").y, col.l + 24);
      if (S.ch === 3) S.piece = { x: top.x1 + 30, y: top.y - 34 };
    }
    // The exam, sat inside the picture of the exam app.
    const m = shots.mjeksia, W = m.r - m.l;
    if (S.ch === 4) P.push({ k: "sill", x1: m.l, x2: m.r, y: m.b - 6, made: true });
    if (S.ch === 4 && S.q < 3) {
      const inset = W < 420 ? 10 : 26, gap = 10, w = (W - inset * 2 - gap * 2) / 3, y = m.b - 56, ask = put("ask", m.l + inset, m.t + inset, W - inset * 2, 0);
      ask.style.height = "auto";
      make("small", "", ask, `Question ${S.q + 1} of 3`);
      ask.append(QUIZ[S.q][0]);
      glows.push([m.l + inset - 6, m.t + inset - 6, m.r - inset + 6, m.t + inset + ask.offsetHeight + 6]);
      ANSWERS.forEach((a, i) => {
        const x = m.l + inset + i * (w + gap);
        P.push({ k: `a${i}`, x1: x, x2: x + w, y, made: true, option: i, node: put("option", x, y, w, 34, a) });
        glows.push([x - 6, y - 8, x + w + 6, y + 42]);
      });
    }
    if (S.ch > 4 || S.q >= 3) {
      S.lift ??= { y: m.b - 14, go: false };
      if (S.ch > 4) S.lift.y = m.t - 14;
      const p = { k: "lift", x1: m.l + 20, x2: m.r - 20, y: S.lift.y, made: true, lift: true };
      p.node = put("lift", p.x1, 0, W - 40);
      p.node.style.transform = `translateY(${p.y}px)`;
      P.push(p);
      S.lift.p = p;
    } else S.lift = null;
    dust("d4.", title("mjeksia").y, techs("skanderbeg").y, col.l + 24);
    // The horse waits on the lower edge of its picture.
    const k = shots.skanderbeg;
    P.push({ k: "ledge", x1: k.l, x2: k.r, y: k.b - 6, made: true });
    dust("d5.", title("skanderbeg").y, techs("leagues").y, col.l + 24);
    if (S.ch === 6) { const h1 = at($("h1")); S.piece = { x: h1.x1 + (h1.x2 - h1.x1) / 2, y: h1.y - 40 }; }
    if (S.k) { const p = P.find((q) => q.k === S.k); if (p) { S.ground = p; S.y = p.y; S.x = clamp(S.x, p.x1, p.x2); } else S.ground = null; }
    S.x = clamp(S.x, col.l, col.r);
  }

  // ---------------------------------------------------------------- the interface around it
  const hud = make("div", "hud off", document.body);
  hud.tabIndex = -1;
  hud.innerHTML = `<div><div><p role="status"></p><div class="slots" aria-hidden="true">${"<i></i>".repeat(6)}</div></div><div class="acts"><button type="button" class="again" hidden>Play again</button><button type="button" class="leave">Leave</button></div></div>`;
  const line = $("p", hud), again = $(".again", hud), leave = $(".leave", hud);
  const pads = make("div", "pads off", document.body);
  pads.innerHTML = `<div><button type="button" data-key="left" aria-label="Left"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" data-key="right" aria-label="Right"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div><div><button type="button" data-key="down" aria-label="Down"><svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg></button><button type="button" data-key="jump" aria-label="Jump"><svg viewBox="0 0 24 24"><path d="M5 15l7-7 7 7"/></svg></button></div>`;
  hud.inert = pads.inert = true;
  const dark = make("canvas", "over dark", document.body), fx = make("canvas", "over fx", document.body);
  dark.ariaHidden = fx.ariaHidden = "true";
  dark.hidden = fx.hidden = true;
  const dctx = dark.getContext("2d"), c = fx.getContext("2d");
  const say = (text) => { if (line.textContent !== text) line.textContent = text; };
  const touch = () => document.body.classList.contains("touch");
  const TEXT = [
    () => (touch() ? "Ylli fell, and took the light along. Find a way back up to the sky." : "Ylli fell, and took the light along. Get back up: arrow keys to move and jump."),
    () => "Out of reach. Copy makes copies, so jump on it.",
    () => "Still too high. All posts must have some posts.",
    () => "There are 5 bugs in this list. Jump on them.",
    () => "Exam time. Jump onto the right answer.",
    () => "A horse is waiting at the edge of the next picture. Get on.",
    () => "New trick: jump again in mid-air to place a block.",
  ];
  const HINTS = ["The RSS link still sends signals upwards.", "Copy is the button beside the email address.", "All posts is on the right, level with Writing.", "", "", "", ""];

  // ---------------------------------------------------------------- state
  let mode = "quiet", S = null, skyLast = -Infinity, clockT = 0, scale = 1, cam = 0, fade = 0, saved = 0, byKey = false, front = 0, frame = 0, last = 0, seed = 7;
  const keys = { left: false, right: false, down: false, jump: false };
  // A tap can start and end between two frames, so every press is held until the game has seen it once.
  const unseen = new Set(), ended = new Set();
  const pressKey = (k, on) => { if (on) { keys[k] = true; unseen.add(k); ended.delete(k); } else if (unseen.has(k)) ended.add(k); else keys[k] = false; };
  const settle = () => { unseen.clear(); for (const k of ended) keys[k] = false; ended.clear(); };
  const rand = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);
  const time = () => `${Math.floor(S.time / 60)}:${String(Math.floor(S.time % 60)).padStart(2, "0")}`;
  const checkpoint = (ch) => [at($("#foot p")), at($("#email")), at($(".posts li:last-child .desc"), -1), at($("#more li:last-child b")), at($("#mjeksia .meta p")), at($("#skanderbeg .meta p")), at($("#skanderbeg h3 a"))][ch];

  const hold = (e) => e.preventDefault();
  function start(e) {
    if (mode !== "quiet") return;
    saved = cam = scrollY;
    byKey = e?.detail === 0;
    clockT = 0; seed = 7; scale = 1;
    root.classList.add("playing");
    for (const type of ["wheel", "touchmove"]) addEventListener(type, hold, { passive: false });
    S = {
      ch: save.ch, x: 0, y: 0, vx: 0, vy: 0, face: 1, ground: null, k: "", drop: null, coyote: 0, buffer: 0, held: false, fly: 0, idle: 0, walk: 0,
      copied: save.ch > 1, posts: save.ch > 2, q: save.ch > 4 ? 3 : 0, lift: null, busy: 0, bugs: [0, 1, 3, 4, 6].map((i, n) => ({ i, f: 0.2 + 0.15 * n, dir: n % 2 ? 1 : -1, v: 26 + 5 * n, dead: save.ch > 3 })),
      lit: new Map(), touched: new Set(save.ch ? save.lit : []), zone: [], piece: null, blocks: [], place: true, awake: false, darkY: Infinity, caught: 0, invuln: 0, hurts: 0, flawless: save.ch > 0 && save.helmet,
      bits: [], words: [], trail: [], pins: false, letters: 0, since: 0, time: save.ch ? save.time : 0, shake: 0, charge: 0, dim: 1,
    };
    for (let i = 0; i < save.ch; i++) S.zone[i] = 1;
    build();
    const h = home(), to = checkpoint(S.ch);
    Object.assign(S, { x: h.x, y: h.y + 9, from: h, to: { x: clamp(to.x1 + 70, to.x1, to.x2 - 10), y: to.y } });
    starButton.classList.add("away");
    for (const el of [dark, fx]) el.hidden = false;
    hud.classList.remove("off", "end"); pads.classList.remove("off");
    hud.inert = pads.inert = false;
    again.hidden = true; leave.textContent = "Leave";
    say("");
    slots();
    hud.focus({ preventScroll: true });
    fade = 1; front = 0;
    mode = "fall";
  }
  const slots = () => $$(".slots i", hud).forEach((el, i) => el.classList.toggle("on", i < S.ch - 1 || (i === 5 && mode === "win")));

  // Puts the page back exactly as it was, scroll position included.
  function exit(now = false) {
    if (mode === "quiet") return;
    S.out = { t: 0, cam };
    mode = "exit";
    world.style.transform = "";
    if (scale !== 1) { scale = 1; S.out.cam = 0; }
    hud.classList.add("off"); pads.classList.add("off");
    hud.inert = pads.inert = true;
    release();
    if (now || still.matches) finish();
  }
  function finish() {
    mode = "quiet";
    S = null;
    skyLast = -Infinity;
    layer.textContent = "";
    $("#copy").textContent = "Copy";
    for (const el of [dark, fx]) el.hidden = true;
    starButton.classList.remove("away");
    for (const type of ["wheel", "touchmove"]) removeEventListener(type, hold);
    scrollTo(0, saved);
    root.classList.remove("playing");
    if (byKey) starButton.focus({ preventScroll: true });
  }

  function advance() {
    burst(S.x, S.y - 12, 26, "accent");
    S.zone[S.ch] = clockT;
    S.ch++;
    Object.assign(save, { ch: S.ch, time: S.time, lit: [...S.touched], helmet: S.flawless }); store();
    S.since = 0;
    say(TEXT[S.ch]());
    slots();
    dress();
  }
  function burst(x, y, n, colour, v = 170) {
    for (let i = 0; i < n; i++) { const a = rand() * 6.3, s = v * (0.3 + rand() * 0.7); S.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, t: 0, life: 0.4 + rand() * 0.5, colour }); }
  }
  const word = (text, x, y) => S.words.push({ text, x, y, t: 0 });
  const launch = (x, y, over = 40) => {
    const v = Math.sqrt(2 * GRAVITY * (S.y - y + over)), T = v / GRAVITY + Math.sqrt((2 * over) / GRAVITY);
    S.vy = -v; S.vx = (x - S.x) / T; S.fly = T; S.ground = null; S.k = "";
  };
  function hurt(dir) {
    if (S.invuln > 0) return;
    S.invuln = 1.1; S.vx = dir * 230; S.vy = -230; S.ground = null; S.k = ""; S.dim = 0.35; S.hurts++;
    S.fly = 0.25;
    burst(S.x, S.y - 10, 12, "red");
  }

  // ---------------------------------------------------------------- playing
  function land(p) {
    const hard = S.vy;
    S.ground = p; S.k = p.k; S.y = p.y; S.vy = 0; S.fly = 0; S.place = true; S.drop = null;
    if (hard > 200) for (let i = 0; i < 5; i++) S.bits.push({ x: S.x + (rand() - 0.5) * 14, y: p.y - 2, vx: (rand() - 0.5) * 120, vy: -rand() * 70, t: 0, life: 0.3, colour: "dim" });
    if (!p.block && !p.solid && !S.lit.has(p.k)) S.lit.set(p.k, { t: clockT, x: S.x });
    if (p.text) S.touched.add(p.k);
    if (!S.trail.some((q) => Math.hypot(q.x - S.x, q.y - p.y) < 60)) S.trail.push({ x: S.x, y: p.y });
    if (p.el && hard > 260 && !still.matches) (p.el.closest("li,p,h1,h2,h3,button") ?? p.el).animate([{ transform: "none" }, { transform: "translateY(2px)" }, { transform: "none" }], 170);
    const id = p.el?.id;
    if (id === "rss") S.charge = 0.35;
    if (S.ch === 0 && p.el && $("#contact").contains(p.el)) advance();
    if (id === "copy" && S.ch >= 1 && !S.copied) { S.copied = true; dress("copy"); say("Two more of the same. Up you go."); }
    if (id === "all-posts" && S.ch === 2 && !S.posts) { S.posts = true; dress("posts"); say("Posts. All of them."); }
    if (p.option !== undefined && S.busy <= 0) answer(p);
    if (S.ch === 6 && !S.awake && p.el && $("#leagues").contains(p.el)) wake();
    // Things that only curious stars find.
    if (S.ch === 0 && p.el === $("#foot p") && S.x < p.x1 + 16 && hard > 200) roll();
    const row = p.el?.closest?.("[data-row]")?.dataset.row;
    if (p.text && hard > 60) {
      if (row === "Matura Nota") word("10", S.x, p.y - 30);
      if (row === "Travel Map") S.pins = true;
      if (row === "SpottoYT") for (let i = 0; i < 3; i++) S.bits.push({ x: S.x, y: p.y - 24, vx: (i - 1) * 40, vy: -70 - i * 12, t: -i * 0.12, life: 1, note: true, colour: "accent" });
      if (row === "Hangman Ranked" && S.letters < 4) { S.letters++; word([..."YLLI"].map((l, i) => (i < S.letters ? l : "_")).join(" "), S.x, p.y - 34); if (S.letters === 4) say("Ylli. It's Albanian for the star."); }
    }
  }
  function roll() {
    const coin = $("#coin"), d = at($("#foot p")).x2 - at($("#foot p")).x1 + 120;
    if (!still.matches) coin.animate([{ transform: "none" }, { transform: `translate(${d}px,0) rotate(${d * 8}deg)`, offset: 0.8 }, { transform: `translate(${d + 30}px,60px) rotate(${d * 9}deg)`, opacity: 0, offset: 0.92 }, { transform: "none", opacity: 0, offset: 0.93 }, { transform: "none", opacity: 1 }], { duration: 2600, easing: "linear" });
  }
  function answer(p) {
    const right = p.option === QUIZ[S.q][1];
    p.node.classList.add(right ? "right" : "wrong");
    S.busy = right ? 0.8 : 0.7;
    if (right) { S.q++; burst(S.x, p.y, 14, "accent"); say(S.q < 3 ? "Right." : "All 3 right. Ride the progress bar up."); S.grade = true; }
    else { say("Not that one. Try again."); hurt(S.x < p.x1 + (p.x2 - p.x1) / 2 ? -1 : 1); S.drop = p; }
  }
  function wake() {
    S.awake = true;
    S.darkY = S.y + Math.max(vh * 0.5, 330);
    say("Something below noticed the light. Climb!");
  }

  function control(dt) {
    const dir = keys.right - keys.left;
    if (S.fly > 0) S.fly -= dt;
    else {
      const target = dir * RUN, rate = (S.ground ? 1900 : 1250) * dt;
      S.vx += clamp(target - S.vx, -rate, rate);
      if (dir) S.face = dir;
    }
    S.coyote = S.ground ? 0.09 : S.coyote - dt;
    S.buffer = keys.jump && !S.held ? 0.13 : S.buffer - dt;
    S.held = keys.jump;
    if (S.buffer > 0 && S.fly <= 0) {
      if (S.coyote > 0) { S.vy = -JUMP_V; S.ground = null; S.k = ""; S.coyote = S.buffer = 0; S.charge = 0; }
      else if (S.ch === 6 && S.place) {
        S.place = false; S.buffer = 0;
        S.blocks.push({ k: "", x1: S.x - 17, x2: S.x + 17, y: S.y + 2, t: 0, block: true });
        S.vy = -JUMP_V; S.coyote = 0;
        burst(S.x, S.y + 4, 5, "dim", 80);
      }
    }
    if (keys.down && S.ground && !S.ground.solid) { S.drop = S.ground; S.ground = null; S.k = ""; S.y += 1; S.coyote = 0; }
  }
  function physics(dt) {
    const before = S.y;
    if (S.ground) {
      const p = S.ground;
      if (S.x < p.x1 - 6 || S.x > p.x2 + 6 || (p.block && !S.blocks.includes(p)) || (!p.block && !P.includes(p))) { S.ground = null; S.k = ""; }
      else S.y = p.y;
    }
    if (!S.ground) {
      S.vy = Math.min(S.vy + GRAVITY * dt * (S.vy < 0 && !keys.jump && S.fly <= 0 ? 2.1 : 1), 780);
      S.y += S.vy * dt;
    }
    S.x = clamp(S.x + S.vx * dt, col.l, col.r);
    if (S.drop && S.y > S.drop.y + 6) S.drop = null;
    if (!S.ground && S.vy >= 0) {
      let best = null;
      const test = (p) => { if (p !== S.drop && before <= p.y + 0.5 && S.y >= p.y && S.x > p.x1 - 7 && S.x < p.x2 + 7 && (!best || p.y < best.y)) best = p; };
      P.forEach(test); S.blocks.forEach(test);
      if (best) land(best);
    }
  }
  function play(dt) {
    S.time += dt; S.since += dt;
    if (S.invuln > 0) S.invuln -= dt;
    S.dim = Math.min(1, S.dim + dt * 0.35);
    control(dt); physics(dt);
    const dir = keys.right - keys.left;
    S.walk = S.ground && dir ? S.walk + dt : 0;
    S.idle = S.ground && !dir && !keys.jump ? S.idle + dt : 0;
    if (S.since > 14 && HINTS[S.ch] && !(S.ch === 1 && S.copied) && !(S.ch === 2 && S.posts)) say(HINTS[S.ch]);

    if (S.charge > 0 && S.ground?.el?.id === "rss") { S.charge -= dt; if (S.charge <= 0) { const p = at($("#email")); launch(mix(p.x1, p.x2, 0.6), p.y); } } else S.charge = 0;

    if (S.piece) {
      const q = S.piece, d = Math.hypot(q.x - S.x, q.y - (S.y - 10));
      if (d < 30 || S.y < q.y - 24 || q.go) { q.go = true; q.x = mix(q.x, S.x, 0.12); q.y = mix(q.y, S.y - 10, 0.12); if (d < 16) { S.piece = null; if (S.ch < 6) advance(); else { S.sixth = true; burst(S.x, S.y - 12, 26, "accent"); $$(".slots i", hud)[5].classList.add("on"); say("That's all six. Now the sky."); } } }
    }
    if (S.ch === 3) bugs(dt);
    if (S.busy > 0 && (S.busy -= dt) <= 0) dress();
    if (S.lift && S.ch === 4) {
      const L = S.lift, top = shots.mjeksia.t - 14, bottom = shots.mjeksia.b - 14, on = S.ground === L.p;
      if (on) L.go = true;
      if (L.go) L.y = Math.max(top, L.y - 105 * dt);
      if (!on && S.y > shots.mjeksia.b + 4) { L.go = false; L.y = Math.min(bottom, L.y + 260 * dt); }
      L.p.y = L.y;
      if (on && L.y === top) advance();
    }
    const k = shots.skanderbeg;
    if (S.ch === 5 && S.y < k.b + 2 && S.y > k.b - 60 && Math.abs(S.x - horseX()) < 24) mount();
    S.blocks = S.blocks.filter((b) => (b.t += dt) < 7);
    if (S.awake) {
      S.darkY = Math.max(S.darkY - dt * (S.darkY - S.y > vh * 0.43 ? 190 : S.sixth ? 38 : 50), -60);
      if (S.darkY < S.y - 6) return caught();
    }
    if (S.ch === 6 && S.y < 24) win();
  }
  function bugs(dt) {
    let left = 0;
    for (const b of S.bugs) {
      if (b.dead) continue;
      left++;
      const y = S.rules[b.i].y;
      b.f += (b.dir * b.v * dt) / (col.r - col.l);
      if (b.f < 0.03 || b.f > 0.97) { b.dir *= -1; b.f = clamp(b.f, 0.03, 0.97); }
      const x = mix(col.l, col.r, b.f);
      if (Math.abs(S.x - x) > 17 || S.y < y - 13 || S.y - 17 > y) continue;
      const above = S.vy > 40 && S.y < y + 8, below = S.vy < 0 && S.y > y + 3;
      if (above || below) {
        b.dead = true; left--;
        if (above) { S.vy = -390; S.y = y - 14; }
        burst(x, y - 6, 14, "grey"); word("fixed", x, y - 24);
        S.since = 0;
        if (left) say(`${left} ${left > 1 ? "bugs" : "bug"} left.`);
        else { say("List fixed. The way up is open."); dress(); }
      } else if (S.ground || S.vy >= 0) hurt(S.x < x ? -1 : 1);
    }
    if (!left && !S.piece && S.ch === 3) dress();
  }
  function caught() {
    S.caught++;
    mode = "caught"; S.ct = 0;
    say("The dark got you. Once more.");
  }
  function respawn() {
    const p = at($("#leagues .meta p"));
    Object.assign(S, { x: p.x1 + 40, y: p.y - 2, vx: 0, vy: 0, ground: null, k: "", blocks: [], sixth: false, invuln: 0, place: true, fly: 0 });
    mode = "play";
    dress(); slots(); wake();
  }

  // ---------------------------------------------------------------- the ride
  const horseX = () => shots.skanderbeg.l + Math.min(110, (shots.skanderbeg.r - shots.skanderbeg.l) * 0.22);
  let scene = null, sctx = null, simg = null;
  function mount() {
    mode = "ride";
    S.ride = { t: 0, p: 0, km: 20, run: 0, y: 0, vy: 0, slow: 0, hits: 0, walls: [], next: 150, done: 0, held: true };
    S.vx = S.vy = 0; S.ground = null; S.k = "";
    say("Jump the walls. Krujë is 20 km away.");
  }
  function ride(dt) {
    const R = S.ride, k = shots.skanderbeg, w = Math.ceil((k.r - k.l) / CELL), hx = Math.round((horseX() - k.l) / CELL);
    S.time += dt; R.t += dt;
    R.p = R.done ? Math.max(0, 1 - Math.max(0, R.done - 1.3) / 0.6) : Math.min(1, R.p + dt / 0.7);
    if (R.p < 1 && !R.done) return;
    R.slow = Math.max(0, R.slow - dt);
    const v = R.done ? Math.max(0, 1 - R.done) : R.slow ? 0.45 : 1, speed = (62 + w * 0.16) * v;
    R.run += speed * dt;
    if (!R.done) R.km = Math.max(0, R.km - v * dt * 0.95);
    if (keys.jump && !R.held && R.y === 0 && !R.done) R.vy = 112;
    R.held = keys.jump;
    R.vy -= (R.vy > 0 && !keys.jump ? 620 : 360) * dt;
    R.y = Math.max(0, R.y + R.vy * dt);
    if (R.y === 0) R.vy = Math.max(0, R.vy);
    if (R.run > R.next && R.km > 2.2) { R.walls.push({ x: R.run + w + 6, h: 5 + Math.floor(rand() * 3), w: 4 + Math.floor(rand() * 4) }); R.next = R.run + (62 + w * 0.16) * (1.35 + rand() * 0.95); }
    for (const q of R.walls) {
      const x = q.x - R.run;
      if (!q.hit && x < hx + 5 && x + q.w > hx - 4 && R.y < q.h - 1) { q.hit = true; R.hits++; R.slow = 1; S.dim = 0.5; say(R.hits > 1 ? "That wall is a gate now too." : "That wall is a gate now."); }
    }
    R.walls = R.walls.filter((q) => q.x - R.run > -12);
    if (R.km <= 0 && !R.done) { R.done = 0.001; say(R.hits ? "Krujë." : "Krujë, and not one wall down. The helmet is yours."); S.flawless = !R.hits; }
    if (R.done && (R.done += dt) > 2) {
      const to = at($("#skanderbeg .desc"), -1);
      mode = "play";
      S.x = horseX(); S.y = k.b - 40;
      advance();
      launch(to.x1 + 70, to.y);
    }
  }
  function drawRide() {
    const R = S.ride, k = shots.skanderbeg, w = Math.ceil((k.r - k.l) / CELL), h = Math.ceil((k.b - k.t) / CELL);
    if (!scene || scene.width !== w || scene.height !== h) { scene = document.createElement("canvas"); scene.width = w; scene.height = h; sctx = scene.getContext("2d"); simg = sctx.createImageData(w, h); }
    const castleX = Math.round(w - 62 * ease(clamp(1 - R.km / 3, 0, 1)));
    const px = new Uint32Array(simg.data.buffer), bg = u32(rgb.bg), dim = u32(rgb.dim), acc = u32(rgb.accent), ground = h - 12, end = clamp(1 - R.km / 3, 0, 1);
    for (let i = 0; i < w; i++) {
      const a = i + R.run * 0.12, b = i + R.run * 0.35;
      const hill = h * 0.5 + 6 + Math.max(0, Math.abs(i - castleX - 30) - 30) * 0.45;
      const far = Math.min(hill, h * 0.46 + Math.sin(a * 0.031) * h * 0.09 + Math.sin(a * 0.083 + 1) * h * 0.035 + Math.sin(a * 0.21) * 1.2);
      const near = h * 0.72 + Math.sin(b * 0.027 + 2) * h * 0.07 + Math.sin(b * 0.071) * h * 0.025;
      for (let j = 0; j < h; j++) {
        const t = bayer(i, j);
        let v = bg;
        if (j >= ground) v = j === ground ? acc : t < 0.42 - (j - ground) * 0.03 ? dim : bg;
        else if (j > near) v = t < 0.62 ? dim : bg;
        else if (j > far) v = t < 0.3 - (j - far) * 0.006 ? dim : bg;
        else if (hash(i + Math.floor(R.run * 0.02), j) > 0.994) v = acc;
        px[j * w + i] = R.p >= 1 || t < R.p ? v : 0;
      }
    }
    sctx.putImageData(simg, 0, 0);
    if (R.p > 0.5) {
      // Krujë: its walls and tower come into view over the last few kilometres.
      if (end > 0) {
        const x = castleX, y = Math.round(h * 0.5);
        sctx.fillStyle = css.pale;
        sctx.fillRect(x, y, 60, 7); for (let i = 0; i < 60; i += 4) sctx.fillRect(x + i, y - 2, 2, 2);
        sctx.fillRect(x + 12, y - 13, 9, 13); for (let i = 0; i < 9; i += 3) sctx.fillRect(x + 12 + i, y - 15, 2, 2);
        sctx.fillRect(x + 38, y - 7, 12, 7);
        sctx.fillStyle = css.bg; sctx.fillRect(x + 15, y - 9, 2, 3); sctx.fillRect(x + 27, y + 2, 4, 5); sctx.fillRect(x + 43, y - 4, 2, 2);
        sctx.fillStyle = css.red; sctx.fillRect(x + 17, y - 21, 6, 4); sctx.fillStyle = css.pale; sctx.fillRect(x + 16, y - 21, 1, 7);
      }
      for (const q of R.walls) {
        const x = Math.round(q.x - R.run), wallH = q.hit ? 2 : q.h;
        for (let j = 0; j < wallH; j++) for (let i = 0; i < q.w; i++) { sctx.fillStyle = (i + j * 2) % 4 ? css.pale : css.grey; sctx.fillRect(x + i, ground - 1 - j, 1, 1); }
      }
      const hx = Math.round((horseX() - k.l) / CELL), y = Math.round(ground - R.y), moving = R.p >= 1 && R.done < 1;
      const legs = ART.legs[R.y > 0 ? 1 : moving ? 1 + (Math.floor(R.run / 7) % 2) : 0];
      stamp(sctx, ART.horse, hx - 8, y - 10, css.grey, 1);
      stamp(sctx, legs, hx - 8, y - 3, css.grey, 1);
      sctx.fillStyle = css.red; sctx.fillRect(hx - 7 - (moving ? 1 : 0), y - 10, 5, 3); sctx.fillRect(hx - 8, y - 8, 4, 2);
      if (R.slow % 0.2 < 0.12) star(sctx, hx - 6, y - 16, 1, 1);
    }
    c.save();
    c.beginPath(); c.roundRect(k.l, k.t, k.r - k.l, k.b - k.t, 12); c.clip();
    c.imageSmoothingEnabled = false;
    c.drawImage(scene, k.l, k.b - h * CELL, w * CELL, h * CELL);
    c.restore();
    if (R.p > 0.6) {
      c.font = '500 14px "Instrument Sans"'; c.fillStyle = css.pale; c.textAlign = "left";
      c.fillText(R.km > 0 ? `${Math.ceil(R.km)} km` : "Krujë", k.l + 18, k.t + 30);
    }
  }

  // ---------------------------------------------------------------- home
  function win() {
    mode = "win";
    S.w = { t: 0, x: S.x, y: S.y };
    S.awake = false;
    S.best = !save.best || S.time < save.best;
    save.best = S.best ? S.time : save.best;
    save.ch = 0; save.done = true; store();
    slots();
    const all = P.filter((p) => p.text).length;
    S.result = `Home in ${time()}, with ${S.touched.size} of ${all} lines lit by foot.` + (S.best ? "" : ` Your best is ${Math.floor(save.best / 60)}:${String(Math.floor(save.best % 60)).padStart(2, "0")}.`);
    say("Home.");
    hud.classList.add("end"); pads.classList.add("off"); // The bar moves down, out of the sky.
  }
  function winning(dt) {
    const w = S.w, h = home(), fit = Math.min(1, (vh - hud.offsetHeight - 20) / docH);
    w.t += dt;
    const go = ease(w.t / 1.3);
    S.x = mix(w.x, h.x, go); S.y = mix(w.y, h.y + 9, go) - Math.sin(go * Math.PI) * 40;
    if (still.matches) front = docH * ease(w.t / 1.5);
    else {
      scale = w.t < 4.4 ? mix(1, fit, ease((w.t - 1.2) / 1.3)) : mix(fit, 1, ease((w.t - 4.4) / 1.3));
      front = (docH + 200) * ease((w.t - 1.9) / 2.1);
      world.style.transform = scale === 1 ? "" : `scale(${scale})`;
    }
    if (w.t > (still.matches ? 1.6 : 5.8) && again.hidden) {
      scale = 1; world.style.transform = "";
      again.hidden = false; leave.textContent = "Back to the page";
      say(S.result);
    }
  }

  // ---------------------------------------------------------------- one step of time
  function step(dt) { advanceBy(dt); settle(); }
  function advanceBy(dt) {
    clockT += dt;
    if (mode === "fall") {
      const far = S.to.y - S.from.y, wait = 0.75, T = still.matches ? 0.4 : 1 + far / 3000, t = (clockT - wait) / T;
      if (t > 0) { S.y = S.from.y + 9 + (far - 9) * Math.min(1, t) ** 2.1; S.x = mix(S.from.x, S.to.x, clamp(t, 0, 1)); if (!still.matches) S.bits.push({ x: S.x + (rand() - 0.5) * 12, y: S.y - 14, vx: 0, vy: -20, t: 0, life: 0.5, colour: rand() < 0.5 ? "accent" : "dim" }); }
      else S.x = S.from.x + (still.matches ? 0 : Math.sin(clockT * 60) * Math.min(2, clockT * 4));
      front = S.y;
      if (t >= 1) { mode = "play"; front = Infinity; S.vy = -250; S.fly = 0.3; S.vx = 20; S.y = S.to.y - 1; S.shake = still.matches ? 0 : 0.35; burst(S.x, S.y, 30, "accent", 230); say(TEXT[S.ch]()); }
    } else if (mode === "play") play(dt);
    else if (mode === "ride") ride(dt);
    else if (mode === "caught") { if ((S.ct += dt) > 1.1) respawn(); }
    else if (mode === "win") winning(dt);
    else if (mode === "exit") {
      const t = (S.out.t += dt) / 0.55;
      fade = 1 - ease(t); cam = mix(S.out.cam, saved, ease(t));
      if (t >= 1) return finish();
    }
    if (!S) return;
    S.shake = Math.max(0, S.shake - dt);
    for (const b of S.bits) { b.t += dt; if (b.t < 0) continue; b.x += b.vx * dt; b.y += b.vy * dt; if (!b.note) b.vy += 420 * dt; }
    S.bits = S.bits.filter((b) => b.t < b.life);
    for (const w of S.words) { w.t += dt; w.y -= 22 * dt; }
    S.words = S.words.filter((w) => w.t < 1.2);
    if (mode !== "exit") {
      const max = Math.max(0, world.offsetHeight - vh), low = touch() ? 0.55 : 0.6;
      let aim = S.y - vh * low, rate = 5;
      if (mode === "ride") aim = (shots.skanderbeg.t + shots.skanderbeg.b) / 2 - vh / 2;
      if (mode === "fall") rate = 14;
      if (mode === "win") aim = 0;
      cam += (clamp(aim, 0, max) - cam) * (still.matches && mode === "fall" ? 1 : 1 - Math.exp(-rate * dt));
    }
  }

  // ---------------------------------------------------------------- drawing
  let light, dimg, dpx;
  function drawDark() {
    const w = Math.ceil(vw / CELL) + 1, h = Math.ceil(vh / CELL) + 2;
    if (dark.width !== w || dark.height !== h) { dark.width = w; dark.height = h; Object.assign(dark.style, { width: w * CELL + "px", height: h * CELL + "px" }); dimg = dctx.createImageData(w, h); dpx = new Uint32Array(dimg.data.buffer); light = new Float32Array(w * h); }
    const row0 = Math.floor(cam / CELL), shift = cam - row0 * CELL, X = (x) => ((x - vw / 2) * scale + vw / 2) / CELL, Y = (y) => (y * scale) / CELL - row0;
    dark.style.transform = `translateY(${-shift}px)`;
    const f = mode === "win" || mode === "fall" ? Y(front) : null;
    light.fill(0);
    if (f !== null) for (let j = 0; j < h; j++) { const v = mode === "fall" ? (j - f) / 14 : (f - j) / 14; if (v > 0) light.fill(Math.min(1, v), j * w, j * w + w); }
    const rect = (x1, y1, x2, y2, v = 1) => {
      const a = X(x1), b = Y(y1), d = X(x2), e = Y(y2);
      for (let j = Math.max(0, Math.floor(b - 2)); j < Math.min(h, e + 2); j++) for (let i = Math.max(0, Math.floor(a - 2)); i < Math.min(w, d + 2); i++) {
        const q = v * clamp(1 - Math.max(a - i, i - d, b - j, j - e, 0) / 3, 0, 1);
        if (q > light[j * w + i]) light[j * w + i] = q;
      }
    };
    for (const p of P) { const l = S.lit.get(p.k); if (l && !p.dust) { const g = (clockT - l.t) * 900; rect(Math.max(p.x1 - 5, l.x - g), p.y - 6, Math.min(p.x2 + 5, l.x + g), (p.b ?? p.y) + 3); } }
    for (const g of glows) rect(...g);
    S.zone.forEach((t, i) => { if (t) { const z = zones[i], g = ease((clockT - t) / 0.9), m = mix(z.b, z.t, g); rect(0, m, vw, z.b); } });
    // The star's own light.
    const breath = still.matches ? 0 : Math.sin(clockT * 2.4) * 4, R = ((vw < 640 ? 118 : 150) * S.dim + breath) * scale, sx = X(S.x), sy = Y(S.y - 10), r = R / CELL;
    if (mode !== "ride") for (let j = Math.max(0, Math.floor(sy - r)); j < Math.min(h, sy + r); j++) for (let i = Math.max(0, Math.floor(sx - r)); i < Math.min(w, sx + r); i++) {
      const q = 1.35 * (1 - Math.hypot(i - sx, j - sy) / r);
      if (q > light[j * w + i]) light[j * w + i] = q;
    }
    const a = Math.round(255 * 0.82 * fade), shade = u32(rgb.bg, a), black = u32(rgb.bg), dk = S.awake || mode === "caught" ? Y(S.darkY) : Infinity, rise = mode === "caught" ? S.ct / 0.8 : 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const n = j * w + i, t = bayer(i, j + row0);
      let v = light[n] >= 1 || 1 - light[n] < t ? 0 : shade;
      if (dk !== Infinity) { const q = (j - dk + Math.sin(i * 0.09 + clockT * 1.7) * 3 + Math.sin(i * 0.23 - clockT * 2.3) * 2) / 16; if (q > t || rise > t) v = black; }
      dpx[n] = v;
    }
    dctx.putImageData(dimg, 0, 0);
  }
  function star(ctx, x, y, size, face, eyes = true) {
    stamp(ctx, ART.star, x, y, css.pale, size);
    if (eyes) { ctx.fillStyle = css.bg; const o = face > 0 ? 1 : face < 0 ? -1 : 0; ctx.fillRect(x + (2 + o) * size, y + 3 * size, size, size); ctx.fillRect(x + (4 + o) * size, y + 3 * size, size, size); }
    if (S.flawless) stamp(ctx, ART.helmet, x, y - 2 * size, css.pale, size);
  }
  function drawFx() {
    const d = Math.min(2, devicePixelRatio || 1);
    if (fx.width !== Math.round(vw * d) || fx.height !== Math.round(vh * d)) { fx.width = Math.round(vw * d); fx.height = Math.round(vh * d); Object.assign(fx.style, { width: vw + "px", height: vh + "px" }); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, fx.width, fx.height);
    c.setTransform(d * scale, 0, 0, d * scale, (d * vw * (1 - scale)) / 2, -d * cam);
    c.globalAlpha = fade;
    const seen = (y) => y > cam - 60 && y < cam + vh + 60, bob = still.matches ? 0 : Math.round(Math.sin(clockT * 3));
    if (mode !== "win") {
      for (const p of P) if (p.dust && seen(p.y)) for (let i = 0; i < 20; i++) for (let j = 0; j < 3; j++) if (bayer(i, j + (Math.floor(clockT * 3 + i) % 7 ? 0 : 1)) < 0.85 - j * 0.3) { c.fillStyle = j ? css.dim : css.accent; c.fillRect(p.x1 + i * CELL, p.y + j * CELL, CELL, CELL); }
      for (const b of S.blocks) { const x = Math.round(b.x1), n = b.t > 5.8 && b.t % 0.24 < 0.1; if (!n) for (let j = 0; j < 9; j++) for (let i = 0; i < 11; i++) { const e = !i || !j || i === 10 || j === 8; c.fillStyle = j < 2 && !e ? css.accent : e ? css.dim : hash(i, j) > 0.6 ? css.dim : css.bg; c.fillRect(x + i * CELL + 0.5, b.y + j * CELL, CELL, CELL); } }
      if (S.ch === 3) for (const b of S.bugs) if (!b.dead) { const y = S.rules[b.i].y; if (seen(y)) stamp(c, ART.bug, Math.round(mix(col.l, col.r, b.f) - 7), y - 12 - (Math.floor(clockT * 6 + b.i) % 2 ? 1 : 0), css.grey); }
      if (S.piece && seen(S.piece.y)) stamp(c, ART.piece, Math.round(S.piece.x - 7), Math.round(S.piece.y - 7) + bob * 2, css.accent);
      if (S.ch === 5 && mode === "play") { const k = shots.skanderbeg, x = Math.round(horseX() - 24), y = k.b - 6; stamp(c, ART.horse, x, y - 30, css.grey); stamp(c, ART.legs[0], x, y - 9, css.grey); }
      if (S.lift) S.lift.p.node.style.transform = `translateY(${S.lift.y}px)`;
      if (S.charge > 0) { const p = S.ground; if (p) { c.strokeStyle = css.accent; c.lineWidth = 3; for (let i = 0; i < 3; i++) if (S.charge < 0.33 - i * 0.09) { c.beginPath(); c.arc(p.x1, p.y - 4, 12 + i * 12, -Math.PI / 2, 0); c.stroke(); } } }
      if (S.pins) for (const q of S.trail) if (seen(q.y)) stamp(c, ART.pin, Math.round(q.x - 4), q.y - 15, css.accent);
      if (S.awake) for (let i = 0; i < 7; i++) { const x = col.l + (col.r - col.l) * fract(hash(i, 3) + 0.1), y = S.darkY + 46 + hash(i, 9) * 150, open = Math.sin(clockT * (1 + hash(i, 5)) + i * 4); if (open > -0.35) { c.fillStyle = css.red; const e = open > 0.1 ? 6 : 3, look = clamp((S.x - x) / 40, -3, 3); c.fillRect(x - 9 + look, y, 6, e); c.fillRect(x + 6 + look, y, 6, e); } }
    }
    for (const b of S.bits) { if (b.t < 0) continue; if (b.note) stamp(c, ART.note, b.x, b.y, css[b.colour]); else { c.fillStyle = css[b.colour]; c.fillRect(b.x, b.y, CELL, CELL); } }
    c.font = '500 14px "Instrument Sans"'; c.textAlign = "center"; c.fillStyle = css.accent;
    for (const w of S.words) c.fillText(w.text, clamp(w.x, col.l + 24, col.r - 24), w.y);
    if (mode === "ride") drawRide();
    else if (!(S.invuln > 0 && S.invuln % 0.16 < 0.07)) {
      const asleep = S.idle > 9, blink = clockT % 3.7 < 0.12, x = Math.round((S.x - 10.5) * 2) / 2, hop = S.walk ? Math.floor(S.walk * 9) % 2 : 0, y = Math.round((S.y - 21) * 2) / 2;
      const feet = mode === "win" || mode === "fall" ? 0 : 1;
      star(c, x, y - hop + (feet ? 0 : 3), CELL, S.vx > 20 || S.vx < -20 ? S.face : 0, !asleep && !blink);
      if (feet) { c.fillStyle = css.accent; const up = !S.ground; c.fillRect(x + 6 - (hop ? 3 : 0), y + 18 - (up ? 2 : 0), 3, 3); c.fillRect(x + 12 + (hop ? 3 : 0), y + 18 - (up ? 2 : 0), 3, 3); }
      if (asleep && !still.matches) { const t = (S.idle % 1.8) / 1.8; c.globalAlpha = fade * (1 - t); c.fillStyle = css.accent; c.fillText("z", S.x + 14 + t * 10, S.y - 22 - t * 22); c.globalAlpha = fade; }
    }
    if (mode === "win") for (let i = 0; i < 6; i++) {
      const to = spot(i), t = ease((S.w.t - 0.15 * i) / 1.4), a = i * 1.05 + clockT * 3, r = 34 * (1 - t);
      stamp(c, ART.piece, Math.round(mix(S.x + Math.cos(a) * r, to.x, t) - 7), Math.round(mix(S.y - 10 + Math.sin(a) * r, to.y, t) - 7), css.accent);
    }
    c.globalAlpha = 1;
  }
  function render() {
    if (!S) return;
    const jolt = S.shake > 0 ? Math.round(Math.sin(clockT * 90) * 5 * (S.shake / 0.35)) : 0;
    cam = Math.max(0, cam);
    scrollTo(0, cam + jolt);
    const real = cam; cam = scrollY; // What the browser really scrolled to, so that overlay and page line up.
    drawDark(); drawFx();
    cam = Math.abs(real - cam) < 1.5 ? real : cam;
  }

  // ---------------------------------------------------------------- the loop
  let manual = false, acc = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (scrollY < 430 && now - skyLast > (still.matches ? 1e9 : 50)) { drawSky(still.matches ? 6 : now / 1000); skyLast = now; }
    if (mode === "quiet" || manual) return void (last = now);
    acc += Math.min(0.05, (now - last) / 1000); last = now;
    while (acc >= STEP && mode !== "quiet") { step(STEP); acc -= STEP; }
    render();
  }

  // ---------------------------------------------------------------- input
  const MAP = { ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right", ArrowDown: "down", s: "down", ArrowUp: "jump", w: "jump", " ": "jump" };
  const release = () => { settle(); for (const k in keys) keys[k] = false; $$(".pads .down").forEach((b) => b.classList.remove("down")); };
  let typed = "";
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (mode === "quiet") { typed = (typed + e.key.toLowerCase()).slice(-4); if (typed === "ylli") start(); return; }
    if (e.key === "Escape") return exit();
    const k = MAP[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!k || (e.key === " " && e.target.closest?.("button"))) return;
    e.preventDefault();
    if (!e.repeat) pressKey(k, true);
  });
  addEventListener("keyup", (e) => { const k = MAP[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k) pressKey(k, false); });
  addEventListener("blur", release);
  // Tabbing into the page means the visitor wants the page.
  page.addEventListener("focusin", () => { if (mode !== "quiet" && mode !== "exit") { const y = scrollY; exit(true); scrollTo(0, y); } });
  addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") document.body.classList.add("touch"); }, true);
  if (matchMedia("(pointer: coarse)").matches) document.body.classList.add("touch");
  for (const b of $$("button", pads)) {
    const set = (on) => (e) => { e.preventDefault(); pressKey(b.dataset.key, on); b.classList.toggle("down", on); if (on) try { b.setPointerCapture(e.pointerId); } catch {} };
    b.addEventListener("pointerdown", set(true));
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, set(false));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  starButton.addEventListener("click", start);
  leave.addEventListener("click", () => exit());
  again.addEventListener("click", () => { exit(true); start(); });
  $("#copy").addEventListener("click", (e) => navigator.clipboard?.writeText("visarmullaj07@gmail.com").then(() => { if (mode !== "quiet") return; e.target.textContent = "Copied"; setTimeout(() => mode === "quiet" && (e.target.textContent = "Copy"), 1600); }));
  let resizing = 0;
  addEventListener("resize", () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { hazeAt = -1; skyLast = -Infinity; if (S && mode !== "exit") { world.style.transform = ""; build(); if (mode === "fall") { const to = checkpoint(S.ch); S.from = home(); S.to = { x: clamp(to.x1 + 70, to.x1, to.x2 - 10), y: to.y }; } } }); });
  frame = requestAnimationFrame(loop);
  console.log("One star is loose. Or type ylli.");

  // For the play-through in ../tests.
  window.fallenStar = { keys, step, render, start, exit, build, set manual(v) { manual = v; }, get state() { return { mode, S, P, col, shots, zones, cam, docH, vh, saved, JUMP }; } };
})();
