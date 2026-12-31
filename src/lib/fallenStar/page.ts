// Turns the home page into a level: the star walks on real lines of text,
// buttons and rules, measured where the browser drew them.

export interface Platform {
  key: string;
  x1: number;
  x2: number;
  y: number;
  /** Bottom of what the platform lights up when it is stepped on. */
  bottom?: number;
  el?: Element;
  /** Text or a button, which count as lines lit by foot. */
  text?: boolean;
  solid?: boolean;
  /** Only there while playing. */
  added?: boolean;
  /** A stepping stone, for gaps with nothing to stand on. */
  dust?: boolean;
  /** An answer in the exam. */
  option?: number;
  node?: HTMLElement;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type Page = ReturnType<typeof findPage>;

function find(selector: string, root: ParentNode = document) {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Fallen star can't find "${selector}"`);
  return el;
}

/** The parts of the home page that the missions use. */
export function findPage() {
  const project = (slug: string) => {
    const item = find(`#${slug}`);
    return {
      item,
      title: find("h3", item),
      description: find(":scope > p", item),
      image: find(":scope > a", item),
      techs: find(":scope > div p", item),
    };
  };
  const list = (selector: string) => {
    const el = find(selector);
    return { el, last: find(":scope > li:last-child", el) };
  };
  return {
    world: find("[data-world]"),
    content: find("[data-world] > div"),
    name: find("h1"),
    leagues: project("mscl-website"),
    skanderbeg: project("skanderbeg"),
    mjeksia: project("mjeksia-online"),
    moreTitle: find("#projects > h3"),
    more: list("#projects > h3 + ul"),
    writingTitle: find("#writing-title"),
    allPosts: find("#writing-title + a"),
    posts: list("div:has(> #writing-title) + ul"),
    contact: find("#contact"),
    contactText: find("#contact p"),
    email: find("#contact a"),
    copy: find("#contact button"),
    footer: find("footer"),
    copyright: find("footer p"),
    coin: find("footer p span"),
    rss: find('footer a[href="/rss.xml"]'),
  };
}

const TEXT = [
  "header a",
  "[data-local-time]:not([hidden])",
  "h1, h1 + p",
  "#projects :is(h2, h3, p)",
  "#projects li > div a",
  "#projects > h3 + ul span",
  "#writing-title, #writing-title + a",
  "div:has(> #writing-title) + ul a > span:first-child > span",
  "div:has(> #writing-title) + ul a > span:last-child",
  "#contact :is(h2, p, a)",
  "footer :is(p, a)",
].join();
const BUTTONS = "h1 ~ ul a, #contact button";

export function measure(el: Element, world: Element): Box {
  const rect = el.getBoundingClientRect();
  const origin = world.getBoundingClientRect();
  return {
    left: rect.left - origin.left,
    right: rect.right - origin.left,
    top: rect.top - origin.top,
    bottom: rect.bottom - origin.top,
  };
}

const ruler = document.createElement("canvas").getContext("2d")!;
/** How far the top of the capitals is below the top of a line's box. */
function capOffset(el: Element) {
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(el);
  ruler.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  const metrics = ruler.measureText("H");
  return metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent;
}

function measureLines(el: Element, world: Element) {
  const range = document.createRange();
  const origin = world.getBoundingClientRect();
  const lines: Box[] = [];
  range.selectNodeContents(el);
  for (const rect of range.getClientRects()) {
    if (rect.width < 4) continue;
    const box = {
      left: rect.left - origin.left,
      right: rect.right - origin.left,
      top: rect.top - origin.top,
      bottom: rect.bottom - origin.top,
    };
    const line = lines.find((l) => Math.abs(l.bottom - box.bottom) < 8);
    if (!line) {
      lines.push(box);
      continue;
    }
    line.left = Math.min(line.left, box.left);
    line.right = Math.max(line.right, box.right);
    if (box.bottom - box.top > line.bottom - line.top) {
      line.top = box.top;
      line.bottom = box.bottom;
    }
  }
  return lines;
}

/** Everything on the page itself that the star can stand on. */
export function measurePlatforms(page: Page, width: number, height: number) {
  const platforms: Platform[] = [];
  document.querySelectorAll(TEXT).forEach((el, i) => {
    measureLines(el, page.world).forEach((line, j) => {
      platforms.push({
        key: `text${i}.${j}`,
        el,
        x1: line.left,
        x2: line.right,
        y: line.top + capOffset(el),
        bottom: line.bottom,
        text: true,
      });
    });
  });
  document.querySelectorAll(BUTTONS).forEach((el, i) => {
    const { left: x1, right: x2, top: y, bottom } = measure(el, page.world);
    platforms.push({ key: `button${i}`, el, x1, x2, y, bottom, text: true });
  });
  const rules = [page.more.el, page.posts.el].map((list, n) =>
    [...list.children].slice(0, -1).map((el, i) => {
      const { left: x1, right: x2, bottom } = measure(el, page.world);
      return { key: `rule${n}.${i}`, el, x1, x2, y: bottom - 1, bottom };
    })
  );
  platforms.push(...rules.flat(), {
    key: "floor",
    x1: 0,
    x2: width,
    y: height - 6,
    bottom: height,
    solid: true,
  });
  return { platforms, moreRules: rules[0] ?? [] };
}
