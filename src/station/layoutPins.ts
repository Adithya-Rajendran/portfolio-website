// Screen-space button positions and leader clearances for projected points of interest.
export type Point = { x: number; y: number };
export type Anchor = Point & { offset?: Point; direction?: Point; clearance?: number };

const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const smooth = (target: number, prior = target) => .8 * prior + .2 * target;

export function layoutPins(anchors: readonly Anchor[], width: number, height: number, pinWidth: number, pinHeight: number) {
  const gap = 7, lead = 17, reach = pinWidth + pinHeight + 2 * gap;
  const stepX = pinWidth + gap, stepY = pinHeight + gap;
  const left = pinWidth / 2 + gap, top = pinHeight / 2 + gap;
  const right = width - left, bottom = height - top;
  const xs = [left, right], ys = [top, bottom];
  const placed: Point[] = [];
  if (left > right || top > bottom) return placed;
  for (const { x, y } of anchors) {
    xs.push(Math.floor(x - left), Math.ceil(x + left));
    ys.push(Math.floor(y - top), Math.ceil(y + top));
  }

  function blocked(a: Point, b: Point, center: Point) {
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    return Math.abs(a.x + b.x - 2 * center.x) < pinWidth + dx
      && Math.abs(a.y + b.y - 2 * center.y) < pinHeight + dy
      && 2 * Math.abs(side(a, b, center)) < pinWidth * dy + pinHeight * dx;
  }

  for (const anchor of anchors) {
    const { x, y, offset, direction } = anchor;
    const radial = Math.atan2(y - height / 2, x - width / 2);
    let dx = Math.cos(radial), dy = Math.sin(radial);
    for (const peer of anchors) {
      const vx = x - peer.x, vy = y - peer.y;
      const distance = Math.hypot(vx, vy);
      if (distance >= reach || !distance) continue;
      const weight = (1 - distance / reach) / Math.max(distance, lead);
      dx += vx * weight;
      dy += vy * weight;
    }
    const angle = direction ? Math.atan2(direction.y, direction.x) : Math.atan2(dy, dx), u = Math.cos(angle), v = Math.sin(angle);
    const radius = (anchor.clearance ?? lead) + Math.min(pinWidth / (2 * Math.abs(u)), pinHeight / (2 * Math.abs(v)));
    const tx = Math.max(left, Math.min(right, Math.round(x + smooth(radius * u, offset?.x))));
    const ty = Math.max(top, Math.min(bottom, Math.round(y + smooth(radius * v, offset?.y))));
    let best: Point | undefined, score = Infinity;

    function consider(px: number, py: number) {
      if (py < top || py > bottom) return;
      let cost = (px - tx) ** 2 + (py - ty) ** 2;
      if (cost >= score) return;
      for (const p of placed) if (Math.abs(px - p.x) < stepX && Math.abs(py - p.y) < stepY) return;
      for (const p of anchors) {
        if (Math.abs(px - p.x) < left && Math.abs(py - p.y) < top) cost += width ** 2 + height ** 2;
      }
      cost += Math.max(0, (px - x) ** 2 + (py - y) ** 2 - (radius + gap) ** 2);
      if (cost >= score) return;
      const candidate = { x: px, y: py };
      for (let i = 0; i < placed.length; i++) {
        const other = anchors[i]!, label = placed[i]!;
        if (blocked(anchor, candidate, label) || blocked(other, label, candidate)) cost += 16 * pinWidth * pinHeight;
        else if (side(anchor, candidate, other) * side(anchor, candidate, label) < 0
          && side(other, label, anchor) * side(other, label, candidate) < 0) cost += 4 * pinWidth * pinHeight;
      }
      if (cost < score) { score = cost; best = candidate; }
    }

    consider(tx, ty);
    if (score) {
      const rows = [ty, ...ys];
      for (const px of [tx, ...xs]) {
        if (px < left || px > right || (px - tx) ** 2 >= score) continue;
        for (const py of rows) consider(px, py);
      }
    }
    if (!best) {
      const columns = Math.floor((width - gap) / stepX), rows = Math.floor((height - gap) / stepY);
      const grid = Array.from({ length: columns * rows }, (_, i) => ({
        x: (width - (columns - 1) * stepX) / 2 + i % columns * stepX,
        y: (height - (rows - 1) * stepY) / 2 + Math.floor(i / columns) * stepY,
      }));
      return anchors.slice(0, grid.length).map((a) => {
        const distance = (p: Point) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2;
        grid.sort((p, q) => distance(p) - distance(q));
        return grid.shift()!;
      });
    }
    placed.push(best);
    xs.push(best.x - stepX, best.x + stepX);
    ys.push(best.y - stepY, best.y + stepY);
  }
  return placed;
}
