import index from "../data/articles.json" with { type: "json" };
import words from "../data/words.json" with { type: "json" };
import { stories, kidsWords } from "../data/kids.js";
const childWords = Object.values(kidsWords).flatMap(group => group.split(" "));
export const total = index.length;
export async function article(rev) {
  const story = stories.find(x => x.rev === rev);
  if (story) return story;
  const a = index.find((x) => x.rev === rev);
  if (a?.p) return a;
  const result = await fetch("./articles/" + rev + ".json");
  if (!result.ok) throw Error("記事を取得できません");
  return result.json();
}
export async function nextStage(r, pick) {
  if (r.c?.kids) {
    const played = (r.kidsPlayed ??= []);
    if (played.length >= stories.length) played.length = 0;
    const remaining = stories.filter(a => !played.includes(a.rev));
    const other = remaining.filter(a => a.story !== r.lastStory);
    const pool = other.length ? other : remaining;
    // Prefer books with more unread scenes so one book isn't left at the end.
    const count = a => pool.filter(b => b.story === a.story).length;
    const most = Math.max(...pool.map(count));
    const scene = pick(pool.filter(a => count(a) === most));
    played.push(scene.rev);
    r.lastStory = scene.story;
    return scene;
  }
  let history = (r.played ??= []);
  let candidates = index.filter((a) => !history.includes(a.rev));
  if (!candidates.length) {
    candidates = index.filter((a) => a.rev !== history.at(-1));
    history.length = 0;
  }
  const a = await article(pick(candidates).rev);
  history.push(a.rev);
  return a;
}
export function deckFor(a, n, rand, r) {
  const text = [a.title, ...a.p].join("\n");
  const key = a.story ? "kidsUsed" : "used";
  const used = new Set((r[key] ??= []));
  const pool = (a.story ? childWords : words.map((w) => w.word)).filter((w) => !text.includes(w));
  const deck = [];
  for (let pass = 0; pass < 2 && deck.length < n; pass++) {
    const left = pool.filter((w) => !used.has(w));
    while (left.length && deck.length < n) {
      const w = left.splice(rand(left.length), 1)[0];
      if (!deck.some((x) => x.includes(w) || w.includes(x))) deck.push(w);
    }
    if (deck.length < n) {
      used.clear();
      r[key] = [];
    }
  }
  return deck;
}
