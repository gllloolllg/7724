export function oniPoints(caught, total) {
  if (!total) return 0;
  const capturePoints = Math.round((100 * caught) / total);
  return capturePoints + (caught === total ? 50 : 0);
}
