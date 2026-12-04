import test from 'node:test';
import assert from 'node:assert/strict';
import { OneEuro, coverMap, toScreen, tipBox, boxCorners, insideQuad } from '../src/geometry.js';

test('coverMap fills the screen and toScreen inverts it, mirrored', () => {
  const map = coverMap(390, 844, 720, 1280, true); // portrait phone, portrait camera
  const [u0, v0] = toScreen(map, map[2], map[3]); // texture point at screen origin
  assert.ok(Math.abs(u0) < 1e-9 && Math.abs(v0) < 1e-9);
  const tx = map[2] + 0.3 * map[0], ty = map[3] + 0.7 * map[1];
  const [u, v] = toScreen(map, tx, ty);
  assert.ok(Math.abs(u - 0.3) < 1e-9 && Math.abs(v - 0.7) < 1e-9);
  assert.ok(map[0] < 0, 'mirrored: x runs backwards');
  // landscape camera on a portrait screen: crop the sides, keep full height
  const [sx, sy] = coverMap(390, 844, 1280, 704, false);
  assert.equal(sy, 1); assert.ok(sx > 0 && sx < 1);
});

test('tip box is the rectangle for both gestures, and inside test matches its winding', () => {
  // two L shapes: left index top-left, left thumb bottom-middle, right thumb top-middle, right index bottom-right
  const q = boxCorners(tipBox([[50, 100], [150, 300], [250, 100], [300, 300]]));
  assert.deepEqual(q, [[50, 100], [300, 100], [300, 300], [50, 300]]);
  assert.ok(insideQuad(q, [175, 200]));
  assert.ok(!insideQuad(q, [10, 200]) && !insideQuad(q, [175, 350]));
});

test('One Euro filter damps jitter at rest and follows a fast move', () => {
  const f = new OneEuro();
  let x = 0, t = 0;
  for (let i = 0; i < 60; i++) x = f.filter(100 + (i % 2 ? 3 : -3), (t += 1 / 30));
  assert.ok(Math.abs(x - 100) < 1.5, `jitter damped, got ${x}`);
  for (let i = 0; i < 15; i++) x = f.filter(400, (t += 1 / 30));
  assert.ok(x > 380, `caught up within half a second, got ${x}`);
});
