import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packCircles } from './packCircles.ts';

const VALUES = [3237.33, 1834.09, 706.83, 584.07, 384.48, 337.01, 281.45, 226.78, 187.95, 108, 62.81];

function check(values: number[], w: number, h: number) {
  const c = packCircles(values, w, h);
  assert.equal(c.length, values.length);
  for (const p of c) {
    assert.ok(p.x - p.r >= -0.5 && p.x + p.r <= w + 0.5, 'inside x');
    assert.ok(p.y - p.r >= -0.5 && p.y + p.r <= h + 0.5, 'inside y');
  }
  for (let i = 0; i < c.length; i++) {
    for (let j = i + 1; j < c.length; j++) {
      const d = Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y);
      assert.ok(d >= c[i].r + c[j].r - 0.5, `overlap ${i}/${j}`);
    }
  }
  return c;
}

test('packCircles: eleven categories fit a wide box without overlap', () => {
  const c = check(VALUES, 600, 300);
  // Bigger value, bigger circle.
  for (let i = 1; i < c.length; i++) assert.ok(c[i - 1].r >= c[i].r);
});

test('packCircles: a lone category is capped, not box-sized', () => {
  const [one] = check([500], 600, 300);
  assert.ok(one.r <= 0.36 * 300 + 1e-9);
  assert.ok(Math.abs(one.x - 300) < 1 && Math.abs(one.y - 150) < 1);
});

test('packCircles: narrow box and empty input', () => {
  check(VALUES, 360, 300);
  assert.deepEqual(packCircles([], 600, 300), []);
});
