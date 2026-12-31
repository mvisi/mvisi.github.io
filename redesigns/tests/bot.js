// Plays 6-fallen-star through its real key inputs, one step at a time.
function bot(g, opt = {}) {
  const keys = g.keys, press = (o) => {
    for (const k in keys) {
      if (!opt.pads) keys[k] = !!o[k];
      else if (keys[k] !== !!o[k]) opt.doc.querySelector(`.pads [data-key=${k}]`).dispatchEvent(new opt.win.PointerEvent(o[k] ? "pointerdown" : "pointerup", { bubbles: true, pointerId: 5, pointerType: "touch" }));
    }
  };
  let plan = null, wrong = opt.wrong ?? false, wait = 0;
  const gap = (p, q) => Math.max(q.x1 - p.x2, p.x1 - q.x2, 0);
  function path(s, goal) {
    const all = [...s.P, ...s.S.blocks], from = s.S.ground, seen = new Map([[from, null]]), queue = [from];
    while (queue.length) {
      const p = queue.shift();
      if (goal(p)) { const out = [p]; let q = p; while ((q = seen.get(q))) out.unshift(q); return out; }
      for (const q of all) {
        if (seen.has(q) || (q.option !== undefined && !goal(q))) continue;
        const up = p.y - q.y;
        if ((up > -20 && up <= s.JUMP - 6 && gap(p, q) < (up < 40 ? 62 : 34) && (up > 0 || gap(p, q) > 0)) || (up < 0 && gap(p, q) === 0 && !p.solid) || (Math.abs(up) < 3 && gap(p, q) < 90)) { seen.set(q, p); queue.push(q); }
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
  const is = (sel, doc) => { const el = doc.querySelector(sel); return (p) => p.el === el; };
  return (doc) => {
    const s = g.state, S = s.S;
    if (!S) return "";
    if (s.mode === "ride") {
      const R = S.ride, w = (s.shots.skanderbeg.r - s.shots.skanderbeg.l) / 3, hx = Math.min(110, w * 3 * 0.22) / 3;
      const q = R.walls.find((q) => !q.hit && q.x + q.w - R.run > hx - 4), d = q ? q.x - R.run - hx : 999;
      press({ jump: opt.crash ? false : d < (62 + w * 0.16) * 0.2 || (R.y > 0 && R.vy > 0) });
      return "ride";
    }
    if (s.mode !== "play") { press({}); return s.mode; }
    if (S.fly > 0) { press({}); return "fly"; }
    const id = (x) => is(x, doc);
    if (S.ch === 0) return go(s, id("#rss"));
    if (S.ch === 1) return go(s, S.copied ? id(".posts li:last-child .desc") : id("#copy"));
    if (S.ch === 2) return go(s, S.posts ? (p) => p.k === "post9" || id("#more li:last-child b")(p) : id("#all-posts"));
    if (S.ch === 3) {
      const live = S.bugs.filter((b) => !b.dead);
      if (!live.length) return go(s, id("#mjeksia .meta p"));
      const b = live.sort((a, c) => c.i - a.i)[0], rule = S.rules[b.i], bx = s.col.l + (s.col.r - s.col.l) * b.f;
      if (opt.stomp && S.ground && S.ground.y < rule.y) { }
      const under = s.P.filter((p) => p.y > rule.y + 14 && p.y < rule.y + 82 && p.x2 - p.x1 > 40).sort((a, c) => a.y - c.y)[0];
      if (S.ground === under) {
        const aim = Math.min(Math.max(bx + b.dir * 6, under.x1), under.x2);
        if (Math.abs(S.x - bx) < 12) { plan = { q: under, x: S.x, up: true }; press({ jump: true }); } else press(steer(s, aim));
        return "hunt";
      }
      return go(s, (p) => p === under);
    }
    if (S.ch === 4) {
      if (S.busy > 0) { press({}); return "busy"; }
      if (S.q < 3) { const right = [2, 0, 1][S.q], pick = wrong && S.q === 1 ? (right + 1) % 3 : right; const r = go(s, (p) => p.option === pick); if (S.hurts && wrong && S.q === 1) wrong = false; return r; }
      return go(s, (p) => p.k === "lift");
    }
    if (S.ch === 5) return go(s, (p) => p.k === "ledge", s.shots.skanderbeg.l + Math.min(110, (s.shots.skanderbeg.r - s.shots.skanderbeg.l) * 0.22));
    if (!S.awake) return go(s, id("#leagues .meta p"));
    if (opt.lazy && S.caught < 1) { press({}); return "lazy"; }
    const top = S.y < s.shots.leagues.t - 60, x = top ? s.col.l + 60 : s.col.l + 70;
    // Jump, then again near the top of the jump, which places a block.
    const tap = S.ground ? !keys.jump : S.vy > -90 && S.place && !keys.jump;
    press({ ...steer(s, x), jump: tap || (keys.jump && S.vy < -90) });
    return "climb";
  };
}
