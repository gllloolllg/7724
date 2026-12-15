import index from "../data/articles.json" with { type: "json" };
import words from "../data/words.json" with { type: "json" };
export const total = index.length;
export async function article(rev) {
  const a = index.find((x) => x.rev === rev);
  if (a?.p) return a;
  const result = await fetch("./articles/" + rev + ".json");
  if (!result.ok) throw Error("記事を取得できません");
  return result.json();
}
export async function nextStage(r, pick) {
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
  const used = new Set((r.used ??= []));
  const pool = words.map((w) => w.word).filter((w) => !text.includes(w));
  const deck = [];
  for (let pass = 0; pass < 2 && deck.length < n; pass++) {
    const left = pool.filter((w) => !used.has(w));
    while (left.length && deck.length < n) {
      const w = left.splice(rand(left.length), 1)[0];
      if (!deck.some((x) => x.includes(w) || w.includes(x))) deck.push(w);
    }
    if (deck.length < n) {
      used.clear();
      r.used = [];
    }
  }
  return deck;
}
