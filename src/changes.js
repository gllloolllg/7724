// Keep the untouched outer edge fixed, even with repeated characters.
export function edge(original, text, count, left) {
  const chars = [...original];
  if (!Number.isInteger(count) || count < 0 || count > chars.length)
    return null;
  const boundary = left ? chars.length - count : count;
  const keep = (left ? chars.slice(0, boundary) : chars.slice(boundary)).join(
    "",
  );
  if (!(left ? text.startsWith(keep) : text.endsWith(keep))) return null;
  const removed = left ? chars.slice(boundary) : chars.slice(0, boundary);
  const extra = left
    ? text.slice(keep.length)
    : text.slice(0, text.length - keep.length);
  const raw = [...keep].map((x) => [x, ""]),
    del = removed.map((x) => [x, "del"]),
    add = [...extra].map((x) => [x, "add"]);
  return {
    keep,
    removed,
    extra,
    ops: left ? [...raw, ...del, ...add] : [...add, ...del, ...raw],
  };
}
export function parts(chars, at, range) {
  const lo = Math.max(0, at - range),
    hi = at + range;
  return {
    prefix: chars.slice(0, lo).join(""),
    l: chars.slice(lo, at).join(""),
    r: chars.slice(at, hi).join(""),
    suffix: chars.slice(hi).join(""),
  };
}
