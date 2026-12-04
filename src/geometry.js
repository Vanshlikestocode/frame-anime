// One Euro filter: smooths slow jitter hard, follows fast moves with little lag.
export class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.012, dCutoff = 1) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff; this.x = null;
  }
  static alpha(cutoff, dt) { return 1 / (1 + 1 / (2 * Math.PI * cutoff * dt)); }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.dx = 0; this.t = t; return x; }
    const dt = Math.max(t - this.t, 1e-3);
    this.t = t;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * ((x - this.x) / dt - this.dx);
    this.x += OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
  reset() { this.x = null; }
}

// Cover-fit a video into the screen, mirrored like a selfie view if asked.
// Returns [sx, sy, ox, oy]: texture uv = (ox + u * sx, oy + v * sy) for screen uv (u, v).
export function coverMap(screenW, screenH, videoW, videoH, mirror) {
  const as = screenW / screenH, av = videoW / videoH;
  const sx = av > as ? as / av : 1, sy = av > as ? 1 : av / as;
  const ox = (1 - sx) / 2, oy = (1 - sy) / 2;
  return mirror ? [-sx, sy, 1 - ox, oy] : [sx, sy, ox, oy];
}

// Video-normalized point -> screen uv (inverse of coverMap).
export const toScreen = (map, x, y) => [(x - map[2]) / map[0], (y - map[3]) / map[1]];

// The frame is the box around the four fingertips (thumb and index of both hands).
// A box works for both common gestures: two L shapes, or two hands holding the sides.
export function tipBox(tips) {
  const xs = tips.map((p) => p[0]), ys = tips.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// Corners in the winding the shader expects (inside = every edge cross product >= 0, y down).
export const boxCorners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// Same inside test as the fragment shader, for tests.
export function insideQuad(q, [px, py]) {
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4];
    if ((bx - ax) * (py - ay) - (by - ay) * (px - ax) < 0) return false;
  }
  return true;
}
