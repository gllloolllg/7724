import { test } from "node:test";
import assert from "node:assert/strict";
import {
  room,
  chooseOni, save, restore,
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
  await action(r, a, "oniMode", true);
  await action(r, a, "vote");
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
  await action(r, a, "oniMode", true);
  await action(r, a, "vote");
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

test("equal turns survive lobby resets and adjudicator transfers", async () => {
  let r = room("code", "a", "甲");
  join(r, "b", "乙");
  join(r, "c", "丙");
  for (let cycle = 0; cycle < 2; cycle++) {
    const seen = new Set();
    for (let turn = 0; turn < 3; turn++) {
      const [host, guest] = r.people;
      await action(r, guest, "oniMode", true);
      assert.equal(state(r, host).volunteer, false);
      await action(r, guest, "vote");
      assert(!guest.v);
      r.chosen = chooseOni(r).id;
      r = restore(save(r));
      await action(r, r.people[0], "start", r.c);
      seen.add(r.鬼.id);
      reset(r);
    }
    assert.equal(seen.size, 3);
  }
  await action(r, r.people[0], "oniMode", true);
  await action(r, r.people[1], "vote");
  assert.equal(chooseOni(r).id, "b");
  await action(r, r.people[0], "oniMode", false);
  assert(!r.people[1].v);
});

test("club rewards are private until search and cancel one timed penalty each", async () => {
  const r = room("slot", "a", "鬼");
  join(r, "b", "枝");
  const [a,b] = r.people;
  await action(r,a,"oniMode",true);
  await action(r,a,"vote");
  await action(r,a,"start",{...r.c,penalty:10});
  const reward = (p,count,round=r.hideAt) => action(r,p,"club",{count,round});
  await reward(b,1);
  await reward(a,1,r.hideAt-1);
  await reward(a,4);
  assert.equal(state(r,a).clubs,0);
  await reward(a,1);
  await reward(a,1);
  assert.equal(state(r,a).clubs,1);
  assert.equal(state(r,b).clubs,undefined);
  const i=r.a.p.findIndex(x=>!x.startsWith("#"));
  await action(r,b,"lock",{i,at:0});
  await action(r,b,"ok",b.edit);
  assert.equal(state(r,b).clubs,1);
  const end=r.end;
  align(2500);
  try {
    await reward(a,3);
    const miss = async () => {
      await action(r,a,"select",r.segments.findIndex(set=>!set.size));
      await action(r,a,"guess");
    };
    await miss();
    assert.equal(r.end,end);
    assert.equal(state(r,b).clubs,0);
    assert.equal(r.calls.at(-1).shield,true);
    await miss();
    assert.equal(r.end,end-10000);
    assert.equal(r.calls.at(-1).penalty,10);
  } finally {align(0)}
});

test("practice fixes the host, preserves rotation and shows scores without banking them", async () => {
  for (const volunteer of [false, true]) {
    const r = room("practice", "a", "親");
    join(r, "b", "枝");
    const [a,b] = r.people;
    a.total = 25;
    b.total = 50;
    r.served = ["a"];
    assert.equal(r.c.practice, false);
    await action(r,a,"oniMode",volunteer);
    if (volunteer) await action(r,b,"vote");
    await action(r,a,"practice",true);
    assert.equal(chooseOni(r),a);
    await action(r,a,"start",{...r.c,hide:10});
    assert.equal(r.鬼,a);
    assert.equal(r.end,null);
    assert.deepEqual(r.served,["a"]);
    const i = r.a.p.findIndex(x=>!x.startsWith("#"));
    await action(r,b,"lock",{i,at:0});
    await action(r,b,"ok",b.edit);
    r.end = now()-1;
    advance(r);
    assert.equal(state(r,a).players[0].points,100);
    assert.deepEqual([a.total,b.total],[25,50]);
    reset(r);
    assert.equal(r.c.practice,false);
    assert.equal(r.c.hide,120);
  }
});
