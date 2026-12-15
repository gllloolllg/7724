import { test } from "node:test";
import assert from "node:assert/strict";
import {
  room,
  join,
  state,
  action,
  advance,
  align,
  now,
  reset,
} from "../src/engine.js";
import stages from "../data/articles.json" with { type: "json" };
import words from "../data/words.json" with { type: "json" };
test("Data integrity", () => {
  assert.equal(new Set(stages.map((a) => a.rev)).size, stages.length);
  assert.equal(new Set(words.map((a) => a.word)).size, words.length);
  for (const { title, genre, p } of stages) {
    const length = p.filter((x) => !x.startsWith("#")).join("").length;
    assert(genre && length >= 1200 && length <= 1500, title);
    assert(p.filter((x) => !x.startsWith("#")).length >= 7, title);
  }
});
test("3 players: history, privacy, unlimited, locks, timer and totals", async () => {
  const r = room("code", "a", "鬼");
  join(r, "b", "枝");
  join(r, "c", "木");
  const [a, b, c] = r.people;
  a.v = true;
  await action(r, a, "start", { ...r.c, hide: 0, showAllies: false });
  assert.equal(r.phase, "hide");
  assert(!state(r, a).word);
  assert(!state(r, a).rows);
  const rev = r.a.rev,
    first = b.word;
  await action(r, b, "swap");
  assert.notEqual(b.word, first);
  const [i, j] = r.a.p
    .map((x, i) => (x.startsWith("#") ? -1 : i))
    .filter((i) => i >= 0);
  await action(r, b, "lock", { i, at: 0 });
  await assert.rejects(action(r, c, "lock", { i, at: 0 }));
  await action(r, c, "lock", { i: j, at: 0 });
  await action(r, b, "ok", b.edit);
  align(999999);
  advance(r);
  assert.equal(r.phase, "hide");
  await action(r, c, "ok", c.edit);
  assert(!state(r, a).owners);
  assert.equal(state(r, b).players.filter((p) => p.word).length, 1);
  assert.equal(
    state(r, b)
      .owners.flat()
      .filter(Boolean)
      .every((id) => id === "b"),
    true,
  );
  align(1002500);
  await action(r, a, "select", r.rows.find((x) => x.i === i).ids[0]);
  await action(r, a, "guess");
  assert.equal(b.caught, true);
  align(1300000);
  advance(r);
  assert.equal(r.phase, "result");
  assert.equal(a.total, 50);
  assert.equal(c.total, 100);
  reset(r);
  assert.deepEqual(
    state(r, r.people[0]).people.map((p) => p.total),
    [100, 50, 0],
  );
  await action(r, r.people[0], "start", r.c);
  assert.notEqual(r.a.rev, rev);
  assert.equal(new Set(r.used).size, r.used.length);
  align(0);
});

test("timeout accepts the final edit but freezes placement", async () => {
  const r = room("code", "a", "鬼");
  join(r, "b", "枝");
  const [a, b] = r.people;
  a.v = true;
  await action(r, a, "start", { ...r.c, hide: 10 });
  const i = r.a.p.findIndex(x => !x.startsWith("#"));
  await action(r, b, "lock", { i, at: 0 });
  r.end = now();
  advance(r);
  await action(r, b, "release");
  const right = "☆" + [...b.edit.r].slice(1).join("");
  await action(r, b, "edit", { ...b.edit, r: right, dr: 1 });
  r.end -= 1300;
  advance(r);
  assert.equal(r.phase, "seek");
  assert.equal(b.diff.out.map(x => x[0]).join(""),
    b.word + "☆" + [...r.a.p[i]].slice(1).join(""));
});
