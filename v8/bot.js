function bot(g, opt, doc, win) {
  const press = (o) => { for (const k of ["left","right","down","jump"]) if (g.keys[k] !== !!o[k]) doc.querySelector(`[data-action=${k}]`).dispatchEvent(new win.PointerEvent(o[k] ? "pointerdown" : "pointerup", { bubbles: true, pointerId: 5, pointerType: "touch" })); };
  let plan = null, wrong = !!opt.wrong;
  const q = (s) => doc.querySelector(s), keys = g.keys;
  const gap = (p, q) => Math.max(q.x1 - p.x2, p.x1 - q.x2, 0), JUMP = 92;
  function path(s, goal) {
    const all = [...s.P, ...s.S.blocks], from = s.S.ground, seen = new Map([[from, null]]), queue = [from];
    while (queue.length) {
      const p = queue.shift();
      if (goal(p)) { const out = [p]; let q = p; while ((q = seen.get(q))) out.unshift(q); return out; }
      for (const q of all) {
        if (seen.has(q) || (q.option !== undefined && !goal(q))) continue;
        const up = p.y - q.y;
        if ((up > -20 && up <= JUMP - 6 && gap(p, q) < (up < 40 ? 62 : 34) && (up > 0 || gap(p, q) > 0)) || (up < 0 && gap(p, q) === 0 && !p.solid) || (Math.abs(up) < 3 && gap(p, q) < 90)) { seen.set(q, p); queue.push(q); }
      }
    }
    return null;
  }
  const steer = (s, x) => { const d = x - s.S.x - s.S.vx * 0.09; return { left: d < -3, right: d > 3 }; };
  function go(s, goal, x) {
    const S = s.S;
    if (!S.ground) { const q = plan?.q; press({ ...(q ? steer(s, plan.x) : {}), jump: plan?.up && S.vy < 0 }); return false; }
    const way = path(s, goal);
    if (!way) { press({}); return "stuck"; }
    if (way.length === 1) { if (x === undefined) { press({}); return true; } press(steer(s, x)); return Math.abs(S.x - x) < 6; }
    const p = way[0], q = way[1], l = Math.max(p.x1, q.x1), r = Math.min(p.x2, q.x2), m = 9;
    let tx = l < r ? Math.min(Math.max(S.x, l + Math.min(m, (r - l) / 2)), r - Math.min(m, (r - l) / 2)) : p.x2 < q.x1 ? p.x2 : p.x1;
    const land = Math.min(Math.max(tx, q.x1 + m), q.x2 - m), up = q.y < p.y + 3 || gap(p, q) > 0;
    plan = { q, x: l < r ? tx : land, up };
    if (Math.abs(S.x - tx) > 5) { press(steer(s, tx)); return false; }
    if (Math.abs(S.vx) > 60 && l < r) { press({}); return false; }
    press(up ? { jump: true, ...(l < r ? {} : steer(s, land)) } : { down: true });
    return false;
  }
  const is = (sel) => { const el = q(sel); if (!el) throw Error("no " + sel); return (p) => p.el === el; };
  const POSTS = "div:has(> #writing-title) + ul > li:last-child a > span:last-child";
  return () => {
    const s = g.state, S = s.S, hx = Math.min(110, (s.images.skanderbeg.right - s.images.skanderbeg.left) * 0.22);
    if (s.mode === "ride") {
      const R = s.ride, w = (s.images.skanderbeg.right - s.images.skanderbeg.left) / 3;
      const W = R.walls.find((q) => !q.hit && q.x + q.width - R.distance > hx / 3 - 4), d = W ? W.x - R.distance - hx / 3 : 999;
      press({ jump: opt.crash ? false : d < (62 + w * 0.16) * 0.2 || (R.y > 0 && R.vy > 0) });
      return "ride";
    }
    if (s.mode !== "play") { press({}); return s.mode; }
    if (S.flying > 0) { press({}); return "fly"; }
    if (S.mission === 0) {
      if (opt.coin && !opt.coined) { if (!S.ground) return go(s, is("footer p")); if (S.x > s.P.find(is("footer p")).x1 + 8) press({ left: true }); else { press({ jump: true }); opt.coined = 1; plan = { q: S.ground, x: S.x, up: true }; } return "coin"; }
      return go(s, is('footer a[href="/rss.xml"]'));
    }
    if (S.mission === 1) return go(s, S.copied ? is(POSTS) : is("#contact button"));
    if (S.mission === 2) return go(s, S.posts ? is("#projects > h3 + ul > li:last-child span") : is("#writing-title + a"));
    if (S.mission === 3) {
      const live = S.bugs.filter((b) => !b.dead);
      if (!live.length) return go(s, is("#mjeksia-online > div p"));
      const b = live.sort((a, c) => c.rule - a.rule)[0], rule = s.rules[b.rule], bx = s.col.left + (s.col.right - s.col.left) * b.at;
      const under = s.P.filter((p) => p.y > rule.y + 14 && p.y < rule.y + 82 && p.x2 - p.x1 > 40).sort((a, c) => a.y - c.y)[0];
      if (S.ground === under) {
        const aim = Math.min(Math.max(bx + b.direction * 6, under.x1), under.x2);
        if (Math.abs(S.x - bx) < 12) { plan = { q: under, x: S.x, up: true }; press({ jump: true }); } else press(steer(s, aim));
        return "hunt";
      }
      return go(s, (p) => p === under);
    }
    if (S.mission === 4) {
      if (S.answered > 0) { press({}); return "busy"; }
      if (S.question < 3) { const right = [2, 0, 1][S.question], pick = wrong && S.question === 1 ? (right + 1) % 3 : right; const r = go(s, (p) => p.option === pick); if (S.light < 0.6 && S.question === 1) wrong = false; return r; }
      return go(s, (p) => p.key === "lift");
    }
    if (S.mission === 5) return go(s, (p) => p.key === "ledge", s.images.skanderbeg.left + hx);
    if (!S.chased) return go(s, is("#mscl-website > div p"));
    if (opt.lazy && !opt.wasCaught) { press({}); return "lazy"; }
    const top = S.y < s.images.leagues.top - 60, x = top ? s.col.left + 60 : s.col.left + 70;
    const tap = S.ground ? !keys.jump : S.vy > -90 && S.canPlace && !keys.jump;
    press({ ...steer(s, x), jump: tap || (keys.jump && S.vy < -90) });
    return "climb";
  };
}
