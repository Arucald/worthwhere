/** Binary-split treemap: splits the items into two halves of near-equal weight along the longer side, recursively. */
export type Rect<T> = { item: T; x: number; y: number; w: number; h: number };
export function treemap<T>(items: { item: T; weight: number }[], x: number, y: number, w: number, h: number): Rect<T>[] {
  const list = items.filter((i) => i.weight > 0).sort((a, b) => b.weight - a.weight);
  const out: Rect<T>[] = [];
  const go = (part: typeof list, x: number, y: number, w: number, h: number) => {
    if (!part.length) return;
    if (part.length === 1) { out.push({ item: part[0].item, x, y, w, h }); return; }
    const total = part.reduce((a, i) => a + i.weight, 0);
    let acc = 0, cut = 0;
    while (cut < part.length - 1 && acc + part[cut].weight <= total / 2) acc += part[cut++].weight;
    if (cut === 0) { acc = part[0].weight; cut = 1; }
    const a = part.slice(0, cut), b = part.slice(cut), k = acc / total;
    if (w >= h) { go(a, x, y, w * k, h); go(b, x + w * k, y, w * (1 - k), h); }
    else { go(a, x, y, w, h * k); go(b, x, y + h * k, w, h * (1 - k)); }
  };
  go(list, x, y, w, h);
  return out;
}
