export interface PackedCircle {
  x: number;
  y: number;
  r: number;
}

export interface PackOptions {
  /** Share of the box the circles cover together; the rest is breathing room. */
  fill?: number;
  /** No circle is drawn smaller than this, so its amount stays legible. */
  minR?: number;
  /** The largest radius is capped at this share of the box's short side, so
   *  one category alone is a circle in the box, not a box-sized circle. */
  maxShare?: number;
  /** Space kept between neighbours. */
  gap?: number;
}

/**
 * Circles for `values` (same order), spread across a w×h box rather than
 * lined up: area tracks the value, everything is pulled toward the middle and
 * pushed apart until nothing overlaps.
 *
 * Deterministic — the same input always gives the same picture, so it does not
 * reshuffle on every render.
 *
 * ponytail: O(n²) pair check per step; fine for a dozen categories, swap in a
 * quadtree if this ever packs hundreds.
 */
export function packCircles(values: number[], w: number, h: number, opts: PackOptions = {}): PackedCircle[] {
  const { fill = 0.68, minR = 18, maxShare = 0.36, gap = 4 } = opts;
  const n = values.length;
  if (n === 0 || w <= 0 || h <= 0) return [];

  const sum = values.reduce((s, v) => s + Math.max(v, 0), 0) || 1;
  let k = Math.sqrt((fill * w * h) / (Math.PI * sum));
  const rMax = maxShare * Math.min(w, h);
  // Over the cap, everything scales down together: trimming only the biggest
  // would make second place look nearly as large as first.
  const biggest = k * Math.sqrt(Math.max(...values, 0));
  if (biggest > rMax) k *= rMax / biggest;
  const radii = values.map((v) => Math.max(minR, k * Math.sqrt(Math.max(v, 0))));

  const cx = w / 2;
  const cy = h / 2;
  // Seed on a golden-angle spiral, biggest first at the centre, stretched to
  // the box's aspect so a wide box fills sideways.
  const order = radii.map((_, i) => i).sort((a, b) => radii[b] - radii[a]);
  const step = Math.sqrt((w * h) / Math.max(n, 1)) * 0.5;
  const pts = new Array<{ x: number; y: number }>(n);
  order.forEach((idx, rank) => {
    const a = rank * 2.399963;
    const d = step * Math.sqrt(rank);
    pts[idx] = { x: cx + Math.cos(a) * d * (w / Math.max(w, h)) * 1.4, y: cy + Math.sin(a) * d * (h / Math.max(w, h)) };
  });

  const clamp = (i: number) => {
    const r = radii[i];
    pts[i].x = Math.min(w - r, Math.max(r, pts[i].x));
    pts[i].y = Math.min(h - r, Math.max(r, pts[i].y));
  };

  const ITER = 400;
  for (let t = 0; t < ITER; t++) {
    // Gravity fades out so the last steps only settle collisions.
    const alpha = t < ITER * 0.75 ? 1 - t / (ITER * 0.75) : 0;
    for (let i = 0; i < n; i++) {
      pts[i].x += (cx - pts[i].x) * 0.005 * alpha;
      pts[i].y += (cy - pts[i].y) * 0.07 * alpha;
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pts[j].x - pts[i].x;
        let dy = pts[j].y - pts[i].y;
        let d = Math.hypot(dx, dy);
        const min = radii[i] + radii[j] + gap;
        if (d >= min) continue;
        if (d < 1e-6) { dx = 1; dy = 0; d = 1; } // coincident: split sideways
        const push = (min - d) / d;
        // The bigger circle gives way less.
        const wi = radii[j] ** 2 / (radii[i] ** 2 + radii[j] ** 2);
        pts[i].x -= dx * push * wi;
        pts[i].y -= dy * push * wi;
        pts[j].x += dx * push * (1 - wi);
        pts[j].y += dy * push * (1 - wi);
      }
    }
    for (let i = 0; i < n; i++) clamp(i);
  }

  return pts.map((p, i) => ({ x: p.x, y: p.y, r: radii[i] }));
}
