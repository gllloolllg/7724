import { choices } from "./settings.js";
import { oniPoints } from "./scoring.js";
import { edge, parts } from "./changes.js";
import { nextStage, deckFor, total } from "./pool.js";
const live = true;
const randomUUID = () => crypto.randomUUID();
const randomInt = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
let clockOffset = 0;
export function align(ms) {
  clockOffset = ms;
}
export const now = () => Date.now() + clockOffset;
const pick = (a) => a[randomInt(a.length)];
const defaults = {
  practice: false,
  kids: false,
  hide: 120,
  showAllies: true,
  seek: 180,
  min: 1200,
  max: 1500,
  width: 24,
  lines: 15,
  add: 30,
  remove: 5,
  swap: 2,
  penalty: 10,
  bonus: 100,
  rate: 1,
  minPlayers: 2,
  maxPlayers: 8,
  range: 30,
  seekers: 1,
};
const limits = {
  min: [100, 5000],
  max: [100, 6000],

  bonus: [0, 1000],
  rate: [0, 10],
};
const safe = (x) =>
  typeof x === "string" && !/[\p{C}\p{M}\u2028\u2029]/u.test(x);
function check(ok, m = "操作できません") {
  if (!ok) throw Error(m);
}
const others = (r) => r.people.filter((p) => p !== r.鬼);
const hidden = (r) => others(r).filter((p) => p.edit);
function draw(r, p) {
  p.word = r.deck.shift();
  (r[r.c.kids ? "kidsUsed" : "used"] ??= []).push(p.word);
  p.left = p.left == null ? r.c.swap : p.left - 1;
}
function compose(r, p, e) {
  const {
    prefix,
    l,
    r: right,
    suffix,
  } = parts([...r.a.p[e.i]], e.at, r.c.range);
  check(
    safe(e.l) &&
      safe(e.r) &&
      [...(e.l + e.r)].length <= 2 * r.c.range + r.c.add,
    "入力文字を確認してください",
  );
  const L = edge(l, e.l, e.dl ?? 0, true),
    R = edge(right, e.r, e.dr ?? 0, false);
  check(L && R, "ワードに隣接する範囲だけ編集できます");
  const raw = (x) => [...x].map((c) => [c, ""]);
  const ops = [
    ...raw(prefix),
    ...L.ops,
    ...[...p.word].map((c) => [c, "word"]),
    ...R.ops,
    ...raw(suffix),
  ];
  check(
    ops.filter((x) => x[1] === "add").length <= r.c.add,
    "追加上限を超えています",
  );
  check(
    ops.filter((x) => x[1] === "del").length <= r.c.remove,
    "削除上限を超えています",
  );
  const before = ops.filter((x) => !x[1] || x[1] === "del");
  const out = ops
    .filter((x) => x[1] !== "del")
    .map(([x, t]) => (t ? [x, t, p.id] : [x]));
  const text = out.map((x) => x[0]).join("");
  check(
    text.indexOf(p.word) === text.lastIndexOf(p.word),
    "自分のワードは1回だけ使えます",
  );
  return { before, out, display: ops };
}
function layout(r, merged) {
  const rows = [],
    segments = [],
    owners = [],
    kinds = [],
    seg =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter("ja", { granularity: "word" })
        : { segment: (s) => [...s].map((segment) => ({ segment })) };
  r.a.p.forEach((s, i) => {
    const head = s.startsWith("#"),
      p = merged && hidden(r).find((p) => p.edit.i === i);
    const chars = p ? p.diff.out : [...(head ? s.slice(1) : s)].map((x) => [x]);
    let row;
    const ids = [];
    for (const part of seg.segment(chars.map((c) => c[0]).join(""))) {
      for (const x of part.segment) ids.push(segments.length);
      segments.push(new Set());
    }
    chars.forEach(([x, t, id], k) => {
      if (k % r.c.width === 0) {
        row = { i, head, x: [], ids: [] };
        rows.push(row);
        owners.push([]);
        kinds.push([]);
      }
      row.x.push(x);
      row.ids.push(ids[k]);
      owners.at(-1).push(id || null);
      kinds.at(-1).push(t || null);
      if (id) segments[ids[k]].add(id);
      if (t === "word") {
        p.first ??= rows.length - 1;
        p.last = rows.length - 1;
      }
    });
  });
  Object.assign(r, { rows, segments, owners, kinds });
}
function state(r, p) {
  const { phase: f, code, c, end, people, 鬼, a } = r;
  const s = {
    clubs: f === "seek" || (f === "hide" && p === 鬼) ? 鬼?.clubs ?? 0 : undefined,
    volunteer: !c.practice && !!r.volunteer,
    paused: r.paused,
    phase: f,
    hideAt: f === "hide" ? r.hideAt : undefined,
    timedOut: f === "result" && !!r.results?.timedOut,
    seekAt: f === "seek" ? r.seekAt : undefined,
    code,
    c,
    end,
    time: now(),
    live: a ? !!a.rev : live,
    stageCount: total,
    solo: !!r.solo,
    host: people[0].id,
    me: p.id,
    oni: 鬼?.id,
    oniName: 鬼?.name,
    people: people.map((q) => ({
      total: f === "lobby" ? (q.total ?? 0) : undefined,
      name: q.name,
      id: q.id,
      on: !!q.sock,
      v: q.v,
      ok: q.ok,
    })),
  };
  // Only rank the outgoing roster. Room order determines the host.
  if (f === "lobby") s.people.sort((a, b) => b.total - a.total);
  if (f === "lobby" || f === "loading" || (f === "hide" && p === 鬼)) return s;
  Object.assign(s, { title: a.title, rev: a.rev, rows: r.rows });
  if (f === "hide")
    return {
      ...s,
      word: p.word,
      left: p.left,
      edit: p.edit,
      locks: hidden(r).map((q) => q.edit.i),
    };
  Object.assign(s, {
    miss: r.miss,
    active: r.results?.active ?? hidden(r).length,
    caught: r.results?.caught ?? hidden(r).filter((q) => q.caught).length,
  });
  if (f === "seek") {
    // Only disclose the first character of already caught words.
    s.caughtCells = hidden(r).filter(q => q.caught).map(q =>
      q.first + ":" + r.kinds[q.first].indexOf("word"));
  }
  if (p !== 鬼 || f === "result") {
    const ownOnly = f === "seek" && c.showAllies === false;
    const visible = (grid) =>
      ownOnly
        ? grid.map((row, i) =>
            row.map((value, k) => (r.owners[i][k] === p.id ? value : null)),
          )
        : grid;
    s.owners = visible(r.owners);
    s.kinds = visible(r.kinds);
    s.view = r.view;
    s.sel = r.sel;
    s.players =
      r.results?.players ??
      others(r).map((q) => ({
        id: q.id,
        name: q.name,
        word: ownOnly && p !== q ? undefined : q.word,
        caught: q.caught,
        placed: !!q.edit,
        ...(f === "result"
          ? {
              ms: q.ms,
              bonus: q.edit && !q.caught ? c.bonus : 0,
              points:
                Math.floor((q.ms * c.rate) / 1000) +
                (q.edit && !q.caught ? c.bonus : 0),
              diff: q.diff,
            }
          : {}),
      }));
  }
  if (f === "result") s.oniPoints = oniPoints(s.caught, s.players.length);
  return s;
}

function send(r) {
  r.v++;
}
function notice(r, m) {
  r.msg = m;
  r.seq++;
}
function reset(r) {
  r.volunteer = false;
  r.c = { ...defaults, kids: r.c.kids === true };
  r.paused = null;
  r.calls = [];
  r.solo = false;
  r.people = r.people.filter((p) => !p.bot);
  r.results = null;
  r.phase = "lobby";
  r.鬼 = null;
  r.end = null;
  r.a = null;
  r.round = randomUUID();
  r.people = r.people.map(({ total, id, name, key, sock, off, lastSeen }) => ({
    total,
    id,
    name,
    key,
    sock,
    off,
    lastSeen,
  }));
  send(r);
}
function score(r) {
  const t = Math.min(now(), r.end),
    dt = Math.max(0, t - r.tick);
  if (r.view && r.鬼.sock && !r.paused)
    for (const p of hidden(r))
      if (!p.caught && p.first >= r.view[0] && p.last <= r.view[1]) {
        const prior = Math.floor(p.ms / 1000);
        p.ms += dt;
        if (r.c.rate > 0 && Math.floor(p.ms / 1000) > prior) {
          const events = [];
          for (let n = prior + 1; n <= Math.floor(p.ms / 1000); n++) {
            events.push({
              at: t - (p.ms - n * 1000),
              value: r.c.rate,
            });
          }
          p.gains = [...(p.gains || []), ...events].slice(-3);
        }
      }
  r.tick = Math.max(r.tick, t);
}
function finish(r, timedOut = false) {
  score(r);
  r.phase = "result";
  const { players, active, caught, oniPoints } = state(r, r.鬼);
  if (!r.c.practice) {
    const earned = new Map(players.map((p) => [p.id, p.points]));
    earned.set(r.鬼.id, oniPoints);
    for (const p of r.people) {
      p.total = (p.total ?? 0) + (earned.get(p.id) ?? 0);
    }
  }
  r.results = { players, active, caught, timedOut };
  send(r);
}
function seek(r) {
  for (const p of hidden(r)) p.diff = compose(r, p, p.edit);
  layout(r, true);
  const seekAt = now() + 2000;
  Object.assign(r, {
    phase: "seek",
    seekAt,
    end: seekAt + r.c.seek * 1000,
    tick: seekAt,
    seen: 0,
    sel: null,
    view: null,
    miss: 0,
  });
  if (!hidden(r).length) return finish(r);
  if (r.鬼.bot) {
    r.started = seekAt;
    r.total = r.rows.length;
    scan(r);
  }
  send(r);
}
function scan(r) {
  const span = Math.max(0, r.total - r.c.lines);
  const step =
    Math.floor(Math.max(0, now() - r.started) / 650) % Math.max(1, span * 2);
  const first = Math.min(step, 2 * span - step);
  r.seen = now();
  if (r.view?.[0] === first) return;
  r.view = [first, Math.min(first + r.c.lines, r.total) - 1];
  sync(r);
}
function advance(r) {
  if (r.paused) return;
  if (r.phase === "hide" && r.end != null && now() >= r.end) {
    // Allow the deadline snapshot to cross Firebase before building the board.
    if (now() < r.end + 1200 && hidden(r).some((p) => !p.ok)) return;
    seek(r);
  }
  if (r.phase === "seek") {
    score(r);
    if (now() >= r.end) finish(r, true);
    else if (r.鬼.bot) scan(r);
  }
}

function sync() {}
function penalty(r) {
  r.miss++;
  r.end = Math.max(now(), r.end - r.c.penalty * 1000);
  return now() >= r.end;
}
function guess(r) {
  const id = [...r.segments[r.sel]][0],
    q = hidden(r).find((p) => p.id === id);
  if (q?.caught) throw Error("すでに捕獲済みです");
  const target = r.rows
    .flatMap((row) => row.x.filter((_, k) => row.ids[k] === r.sel))
    .join("");
  const shield = !q && r.c.penalty > 0 && r.鬼.clubs > 0;
  const event = {
    shield,
    target,
    hit: q ? { id: q.id, name: q.name } : null,
    penalty: q || shield ? 0 : r.c.penalty,
  };
  r.seq++;
  r.msg = null;
  r.calls = [...(r.calls || []), { ...event, seq: r.seq, at: now() }].slice(
    -16,
  );
  r.sel = null;
  if (q) {
    q.caught = true;

    if (hidden(r).every((p) => p.caught)) return finish(r);
  } else {
    if (shield) r.鬼.clubs--;
    else if (penalty(r)) return finish(r, true);
  }
  send(r);
}

// Draw without replacement from the current roster. Only record a turn
// after loading succeeds, even when adjudication moves to another device.
export function chooseOni(r) {
  if (r.c.practice) return r.people[0];
  if (r.volunteer) {
    const volunteers = r.people.filter((q) => q.v);
    return pick(volunteers.length ? volunteers : r.people);
  }
  if (r.solo) return r.people.find((q) => q.bot);
  const remaining = r.people.filter((q) => !r.served?.includes(q.id));
  return pick(remaining.length ? remaining : r.people);
}

async function action(r, p, type, b) {
  const host = p === r.people[0],
    oni = p === r.鬼;
  if (type === "club" && oni) {
    // A final draw may arrive during the search intro. Never refill during play.
    if (r.phase !== "hide" && !(r.phase === "seek" && now() < r.seekAt)) return;
    if (b?.round !== r.hideAt || !Number.isInteger(b.count) ||
        b.count <= (p.clubs ?? 0) || b.count > 3) return;
    p.clubs = b.count;
    if (r.phase === "seek") send(r);
    return;
  }
  if (type === "leave" && ["lobby", "result"].includes(r.phase)) {
    r.people = r.people.filter((q) => q !== p && !q.bot);
    send(r);
    return;
  }
  if (type === "endTest" && host && r.solo) {
    if (r.phase === "seek") return finish(r);
    if (r.phase === "hide") return reset(r);
  }
  if (type === "reset" && host && r.phase === "result") return reset(r);
  if (r.phase === "lobby") {
    if (type === "clearScores") {
      check(host, "ホストだけが得点をリセットできます");
      for (const player of r.people) player.total = 0;
    } else if (type === "practice" && host && typeof b === "boolean") {
      r.c = { ...r.c, practice: b, hide: b ? 0 : defaults.hide };
    } else if (type === "oniMode" && !r.c.practice && host && typeof b === "boolean") {
      r.volunteer = b;
      if (!b) for (const q of r.people) q.v = false;
    } else if (type === "vote" && !r.c.practice && r.volunteer) p.v = !p.v;
    else if (type === "start" && host) {
      check(
        r.people.every((x) => x.sock),
        "全員の接続を確認してください",
      );
      for (const [k, [lo, hi]] of Object.entries(limits))
        check(
          Number.isInteger(b[k]) && b[k] >= lo && b[k] <= hi,
          "設定範囲外です",
        );
      for (const [k, values] of Object.entries(choices))
        check(values.includes(b[k]), "設定範囲外です");
      check(b.min <= b.max);
      for (const k in choices) r.c[k] = b[k];
      for (const k in limits) r.c[k] = b[k];
      if (r.c.practice) r.c.hide = 0;
      r.c.kids = b.kids === true;
      r.c.showAllies = b.showAllies !== false;
      r.c.width = defaults.width;
      r.c.lines = defaults.lines;
      r.solo = r.people.length === 1;
      if (r.solo)
        r.people.push({
          id: randomUUID(),
          key: randomUUID(),
          name: p.v ? "CPU ナナフシ" : "CPU 鬼",
          bot: true,
          v: !p.v,
          sock: true,
        });
      r.鬼 = r.people.find((q) => q.id === r.chosen) ?? chooseOni(r);
      delete r.chosen;
      r.phase = "loading";
      send(r);
      const room = r,
        round = r.round;
      try {
        const a = await nextStage(r, pick);
        r.stageRev = a.rev;
        if (room.round !== round) return;
        r.a = a;
        const need = others(r).length * (r.c.swap + 1);
        r.deck = deckFor(a, need, randomInt, r);
        check(r.deck.length === need, "ワード不足");
        for (const q of others(r)) {
          draw(r, q);
          q.ms = 0;
        }
        layout(r, false);
        if (!r.c.practice && !r.solo && !r.volunteer) {
          const served = r.served ?? [];
          r.served = served.includes(r.鬼.id) ? [r.鬼.id] : [...served, r.鬼.id];
          if (r.people.every((q) => r.served.includes(q.id))) r.served = [];
        }
        r.phase = "hide";
        r.hideAt = now();
        r.end = r.c.hide === 0 ? null : r.hideAt + r.c.hide * 1000;
        if (r.solo && !r.鬼.bot) {
          const bot = r.people[1];
          const i = pick(
            a.p
              .map((x, i) => (!x.startsWith("#") ? i : -1))
              .filter((i) => i >= 0),
          );
          const at = [...a.p[i]].length;
          const { l, r: right } = parts([...a.p[i]], at, r.c.range);
          bot.edit = { i, at, l, r: right };
          if (r.c.add >= 8) {
            bot.edit.l += r.c.kids ? "小さな" : pick(["一例に", "例として", "ほかに", "このほか"]);
            bot.edit.r = (r.c.kids ? "もいたよ。" : "もある。") + right;
          }
          bot.ok = true;
          if (r.c.practice) return seek(r);
          r.end = now() + 3000;
        }
      } catch (e) {
        notice(room, e.message);
        return reset(room);
      }
    } else return;
  } else if (r.phase === "hide" && !oni && !p.ok) {
    if (r.end != null && now() >= r.end && type !== "edit" && type !== "ok")
      return;
    if (type === "swap") {
      check(p.left > 0 && !p.edit);
      draw(r, p);
    } else if (type === "lock") {
      check(
        Number.isInteger(b.i) &&
          r.a.p[b.i] &&
          !r.a.p[b.i].startsWith("#") &&
          Number.isInteger(b.at) &&
          b.at >= 0 &&
          b.at <= [...r.a.p[b.i]].length,
      );
      check(
        !hidden(r).some((q) => q !== p && q.edit.i === b.i),
        "先に確保されました",
      );
      const { l, r: right } = parts([...r.a.p[b.i]], b.at, r.c.range);
      const e = { i: b.i, at: b.at, l, r: right };
      compose(r, p, e);
      p.edit = e;
    } else if (type === "release") p.edit = null;
    else if (type === "edit" || type === "ok") {
      check(p.edit);
      const e = { ...p.edit, l: b.l, r: b.r, dl: b.dl ?? 0, dr: b.dr ?? 0 };
      compose(r, p, e);
      p.edit = e;
      if (type === "edit") return;
      p.ok = true;
      if (others(r).every((x) => x.ok)) return seek(r);
    } else return;
  } else if (r.phase === "seek" && oni) {
    if (type === "view") {
      check(
        b === null ||
          (Array.isArray(b) &&
            b.length === 2 &&
            b.every(Number.isInteger) &&
            b[0] >= 0 &&
            b[1] < r.rows.length &&
            b[0] <= b[1] &&
            b[1] - b[0] < (r.c.lines || 15)),
      );
      r.seen = now();
      r.view = b;
      return sync(r);
    }
    if (now() < r.seekAt) return;
    if (type === "select") {
      check(Number.isInteger(b) && r.segments[b]);
      r.sel = b;
      return sync(r);
    }
    if (type === "guess" && r.sel != null) return guess(r);
    return;
  } else return;
  send(r);
}

export function room(code, id, name) {
  const r = {
    code,
    phase: "lobby",
    c: { ...defaults },
    people: [],
    v: 0,
    seq: 0,
  };
  join(r, id, name);
  return r;
}
export function join(r, id, name) {
  check(r.phase === "lobby", "ゲーム進行中です");
  check(r.people.length < 8, "満員です");
  check(
    safe(name) && name.trim() && [...name].length <= 12,
    "名前を確認してください",
  );
  check(!r.people.some((p) => p.name === name), "同じ名前が使われています");
  r.people.push({ id, name, sock: true });
  send(r);
}
export function save(r) {
  const { a, rows, owners, kinds, segments, 鬼, ...rest } = r;
  return JSON.stringify({ ...rest, oni: 鬼?.id });
}
export function restore(data) {
  const r = JSON.parse(data);
  r.鬼 = r.people.find((p) => p.id === r.oni);
  if (r.phase !== "lobby") layout(r, r.phase !== "hide");
  return r;
}
export { action, state, advance, layout, send, reset, seek, score, pick };
