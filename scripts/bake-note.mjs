// Bakes the glass eighth note into public/models/note.bin (run: npm run bake:note).
import { Buffer } from "node:buffer";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { fileURLToPath } from "node:url";

// Front silhouette of the logo render: closed centripetal Catmull-Rom control points, counter-clockwise, in note units.
const OUTLINE = [
  [0.536, 1.432], [0.492, 1.404], [0.450, 1.363], [0.379, 1.267], [0.322, 1.162], [0.273, 1.055],
  [0.236, 0.960], [0.200, 0.859], [0.167, 0.750], [0.134, 0.635], [0.102, 0.520], [0.069, 0.404],
  [0.036, 0.289], [0.002, 0.176], [-0.033, 0.063], [-0.069, -0.046], [-0.107, -0.157], [-0.151, -0.266],
  [-0.200, -0.374], [-0.257, -0.478], [-0.336, -0.566], [-0.390, -0.588], [-0.447, -0.578], [-0.500, -0.554],
  [-0.556, -0.532], [-0.670, -0.504], [-0.786, -0.494], [-0.883, -0.501], [-0.988, -0.526], [-1.092, -0.571],
  [-1.188, -0.640], [-1.266, -0.729], [-1.319, -0.836], [-1.341, -0.953], [-1.329, -1.071], [-1.288, -1.181],
  [-1.218, -1.278], [-1.129, -1.357], [-1.025, -1.415], [-0.912, -1.450], [-0.796, -1.460], [-0.682, -1.449],
  [-0.577, -1.420], [-0.473, -1.369], [-0.376, -1.300], [-0.294, -1.220], [-0.218, -1.128], [-0.153, -1.028],
  [-0.097, -0.923], [-0.048, -0.814], [-0.004, -0.703], [0.038, -0.592], [0.076, -0.480], [0.113, -0.367],
  [0.148, -0.253], [0.184, -0.139], [0.222, -0.026], [0.263, 0.086], [0.314, 0.193], [0.383, 0.288],
  [0.482, 0.349], [0.598, 0.341], [0.701, 0.283], [0.790, 0.203], [0.865, 0.110], [0.923, 0.007],
  [0.960, -0.106], [0.973, -0.223], [0.958, -0.339], [0.916, -0.449], [0.848, -0.546], [0.762, -0.626],
  [0.722, -0.655], [0.702, -0.695], [0.717, -0.711], [0.835, -0.716], [0.944, -0.683], [1.046, -0.624],
  [1.137, -0.548], [1.212, -0.456], [1.271, -0.352], [1.315, -0.241], [1.337, -0.124], [1.338, -0.006],
  [1.323, 0.112], [1.291, 0.226], [1.246, 0.329], [1.190, 0.428], [1.131, 0.513], [1.060, 0.604],
  [0.985, 0.696], [0.911, 0.789], [0.842, 0.885], [0.781, 0.988], [0.733, 1.095], [0.700, 1.209],
  [0.678, 1.326], [0.653, 1.378], [0.613, 1.416], [0.576, 1.432],
];

const BOUNDS = { min: [-1.5, -1.62, -0.6], max: [1.5, 1.62, 0.6] };
const GRID = 0.008; // spacing of the 2D depth field
const CELL = 0.03; // spacing of the surface-nets grid
const DEPTH_CAP = 0.17; // half-depth the stem, flag and their join level off at
const HEAD_SCALE = 1.22; // extra inflation that makes the head round
const HEAD_BLEND = [0.45, 0.95]; // distance from the head's center over which it hands over to the capped depth
const MARGIN = 0.12; // how far past the outline the depth field continues

/** Samples a closed centripetal Catmull-Rom curve through the control points. */
function closedCurve(points, perSegment) {
  const n = points.length, out = [];
  const at = (i) => points[(i + n) % n];
  const knot = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  const lerp = (a, b, ta, tb, t) => [((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta), ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta)];
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    for (let s = 0; s < perSegment; s++) {
      const t = t1 + ((t2 - t1) * s) / perSegment;
      const a1 = lerp(p0, p1, 0, t1, t), a2 = lerp(p1, p2, t1, t2, t), a3 = lerp(p2, p3, t2, t3, t);
      out.push(lerp(lerp(a1, a2, 0, t2, t), lerp(a2, a3, t1, t3, t), t1, t2, t));
    }
  }
  return out;
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Squared half-depth Q(x, y) of the glass: the outline inflated like a membrane, sampled with a cubic B-spline. */
function depthField(polygon) {
  const nx = Math.ceil((BOUNDS.max[0] - BOUNDS.min[0]) / GRID) + 1;
  const ny = Math.ceil((BOUNDS.max[1] - BOUNDS.min[1]) / GRID) + 1;
  const X = (i) => BOUNDS.min[0] + i * GRID, Y = (j) => BOUNDS.min[1] + j * GRID;
  const edges = polygon.map((a, k) => [a, polygon[(k + 1) % polygon.length]]);
  const distance = (x, y) => {
    let best = Infinity;
    for (const [a, b] of edges) {
      const bx = b[0] - a[0], by = b[1] - a[1], px = x - a[0], py = y - a[1];
      const h = Math.min(1, Math.max(0, (px * bx + py * by) / (bx * bx + by * by)));
      best = Math.min(best, (px - bx * h) ** 2 + (py - by * h) ** 2);
    }
    return Math.sqrt(best);
  };

  // Outline crossings along every grid row (axis 1) and column (axis 0), and the inside mask.
  const crossings = (axis, v) => edges
    .filter(([a, b]) => (a[axis] > v) !== (b[axis] > v))
    .map(([a, b]) => a[1 - axis] + ((v - a[axis]) / (b[axis] - a[axis])) * (b[1 - axis] - a[1 - axis]))
    .sort((p, q) => p - q);
  const rows = Array.from({ length: ny }, (_, j) => crossings(1, Y(j)));
  const cols = Array.from({ length: nx }, (_, i) => crossings(0, X(i)));
  const inside = new Uint8Array(nx * ny);
  const dist = new Float64Array(nx * ny).fill(NaN);
  const cells = [];
  rows.forEach((xs, j) => {
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.ceil((xs[k] - BOUNDS.min[0]) / GRID); X(i) <= xs[k + 1]; i++) {
        inside[j * nx + i] = 1;
        dist[j * nx + i] = distance(X(i), Y(j));
        cells.push(j * nx + i);
      }
  });

  // Solve laplacian(u) = -1 inside with u = 0 on the outline; Shortley-Weller arms reach the exact crossings.
  const arm = (o, di, dj) => {
    if (inside[o + di + dj * nx]) return 1;
    const i = o % nx, j = (o - i) / nx, from = dj ? Y(j) : X(i), dir = di + dj;
    const t = Math.min(1, ...(dj ? cols[i] : rows[j]).map((c) => ((c - from) / GRID) * dir).filter((d) => d >= 0));
    return Math.max(0.05, t);
  };
  const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const link = new Int32Array(cells.length * 4), coef = new Float64Array(cells.length * 4), diag = new Float64Array(cells.length);
  cells.forEach((o, c) => {
    const [e, w, n, s] = steps.map(([di, dj]) => arm(o, di, dj));
    const arms = [[e, e + w], [w, e + w], [n, n + s], [s, n + s]];
    steps.forEach(([di, dj], k) => {
      const [a, span] = arms[k];
      link[c * 4 + k] = a === 1 ? o + di + dj * nx : -1;
      coef[c * 4 + k] = 2 / (a * span);
      diag[c] += coef[c * 4 + k];
    });
  });
  const u = new Float64Array(nx * ny);
  for (const o of cells) u[o] = (0.3 * dist[o] ** 2) / GRID ** 2;
  for (let iteration = 0, change = Infinity; change > 1e-7 && iteration < 20000; iteration++) {
    change = 0;
    cells.forEach((o, c) => {
      let sum = 1;
      for (let k = 0; k < 4; k++) if (link[c * 4 + k] >= 0) sum += coef[c * 4 + k] * u[link[c * 4 + k]];
      const delta = 1.94 * (sum / diag[c] - u[o]);
      u[o] += delta;
      change = Math.max(change, Math.abs(delta));
    });
  }

  // sqrt(2u) is a round tube across any strip; the head inflates further, everything else levels off at DEPTH_CAP.
  const peak = cells.reduce((a, b) => (u[b] > u[a] ? b : a));
  const head = [X(peak % nx), Y(Math.floor(peak / nx))];
  const Q = new Float64Array(nx * ny).fill(-1);
  for (const o of cells) {
    const h = Math.sqrt(2 * u[o]) * GRID;
    const capped = h / Math.pow(1 + (h / DEPTH_CAP) ** 4, 0.25);
    const w = 1 - smoothstep(HEAD_BLEND[0], HEAD_BLEND[1], Math.hypot(X(o % nx) - head[0], Y(Math.floor(o / nx)) - head[1]));
    Q[o] = (capped + (HEAD_SCALE * h - capped) * w) ** 2;
  }

  // Past the outline, Q continues along its edge slope so the rim stays round.
  const slope = new Float64Array(nx * ny).fill(NaN);
  for (const o of cells) if (dist[o] >= GRID) slope[o] = Q[o] / dist[o];
  for (let pass = 0; pass < Math.ceil(MARGIN / GRID) + 2; pass++) {
    const next = slope.slice();
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = j * nx + i;
        if (!Number.isNaN(slope[o])) continue;
        let sum = 0, count = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const s = slope[o + a + b * nx];
            if (!Number.isNaN(s)) { sum += s; count++; }
          }
        if (count) next[o] = sum / count;
      }
    slope.set(next);
  }
  for (let o = 0; o < nx * ny; o++)
    if (!inside[o] && !Number.isNaN(slope[o])) Q[o] = Math.max(-1, -slope[o] * distance(X(o % nx), Y(Math.floor(o / nx))));

  const basis = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
  const slopeBasis = (t) => [-((1 - t) ** 2) / 2, (3 * t * t - 4 * t) / 2, (-3 * t * t + 2 * t + 1) / 2, (t * t) / 2];
  /** Returns [Q, dQ/dx, dQ/dy] at (x, y). */
  return (x, y) => {
    const fx = (x - BOUNDS.min[0]) / GRID, fy = (y - BOUNDS.min[1]) / GRID;
    const i = Math.floor(fx), j = Math.floor(fy);
    const bx = basis(fx - i), by = basis(fy - j), dx = slopeBasis(fx - i), dy = slopeBasis(fy - j);
    let q = 0, qx = 0, qy = 0;
    for (let b = 0; b < 4; b++)
      for (let a = 0; a < 4; a++) {
        const v = Q[Math.min(ny - 1, Math.max(0, j - 1 + b)) * nx + Math.min(nx - 1, Math.max(0, i - 1 + a))];
        q += bx[a] * by[b] * v;
        qx += dx[a] * by[b] * v;
        qy += bx[a] * dy[b] * v;
      }
    return [q, qx / GRID, qy / GRID];
  };
}

/** Naive surface nets over z² = Q(x, y): one vertex per sign-changing cell, one quad per sign-changing grid edge. */
function polygonize(depth) {
  const { min, max } = BOUNDS;
  const n = min.map((m, k) => Math.ceil((max[k] - m) / CELL) + 1);
  const [nx, ny, nz] = n;
  const idx = (i, j, k) => i + nx * (j + ny * k);
  const field = new Float32Array(nx * ny * nz);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [q] = depth(min[0] + i * CELL, min[1] + j * CELL);
      for (let k = 0; k < nz; k++) field[idx(i, j, k)] = (min[2] + k * CELL) ** 2 - q;
    }

  const cellVertex = new Int32Array(nx * ny * nz).fill(-1);
  const positions = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const v = corners.map(([a, b, c]) => field[idx(i + a, j + b, k + c)]);
        let mask = 0;
        v.forEach((d, c) => { if (d < 0) mask |= 1 << c; });
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [a, b] of edges) {
          if ((v[a] < 0) === (v[b] < 0)) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
          sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
          sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
          count++;
        }
        cellVertex[idx(i, j, k)] = positions.length;
        positions.push([min[0] + (i + sx / count) * CELL, min[1] + (j + sy / count) * CELL, min[2] + (k + sz / count) * CELL]);
      }

  const tris = [];
  const quad = (a, b, c, d, flip) => {
    if ([a, b, c, d].some((q) => q < 0)) return;
    const q = flip ? [a, d, c, b] : [a, b, c, d];
    const dist = (u, w) => Math.hypot(...positions[u].map((p, x) => p - positions[w][x]));
    if (dist(q[0], q[2]) < dist(q[1], q[3])) tris.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    else tris.push(q[0], q[1], q[3], q[1], q[2], q[3]);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const inside = field[idx(i, j, k)] < 0;
        if (inside !== (field[idx(i + 1, j, k)] < 0))
          quad(cellVertex[idx(i, j - 1, k - 1)], cellVertex[idx(i, j, k - 1)], cellVertex[idx(i, j, k)], cellVertex[idx(i, j - 1, k)], !inside);
        if (inside !== (field[idx(i, j + 1, k)] < 0))
          quad(cellVertex[idx(i - 1, j, k - 1)], cellVertex[idx(i - 1, j, k)], cellVertex[idx(i, j, k)], cellVertex[idx(i, j, k - 1)], !inside);
        if (inside !== (field[idx(i, j, k + 1)] < 0))
          quad(cellVertex[idx(i - 1, j - 1, k)], cellVertex[idx(i, j - 1, k)], cellVertex[idx(i, j, k)], cellVertex[idx(i - 1, j, k)], !inside);
      }

  // Project vertices onto z² = Q, then take normals from the gradient of z² - Q.
  const gradient = (p) => {
    const [q, qx, qy] = depth(p[0], p[1]);
    return [p[2] * p[2] - q, [-qx, -qy, 2 * p[2]]];
  };
  const normals = positions.map((p) => {
    for (let it = 0; it < 6; it++) {
      const [d, g] = gradient(p);
      const step = d / (g[0] * g[0] + g[1] * g[1] + g[2] * g[2] || 1);
      p[0] -= step * g[0]; p[1] -= step * g[1]; p[2] -= step * g[2];
    }
    const g = gradient(p)[1];
    const len = Math.hypot(...g) || 1;
    return g.map((v) => v / len);
  });
  return { positions, normals, indices: tris };
}

/** Layout: "HCN1", u32 vertexCount, u32 indexCount, f32×3 min, f32×3 max, u16×3 positions, i16×3 normals, u16|u32 indices. */
function encode({ positions, normals, indices }) {
  const vCount = positions.length;
  const wide = vCount > 0xffff;
  const header = 36;
  const posBytes = vCount * 6, nrmBytes = vCount * 6;
  let indexOffset = header + posBytes + nrmBytes;
  if (wide) indexOffset = Math.ceil(indexOffset / 4) * 4;
  const buf = new ArrayBuffer(indexOffset + indices.length * (wide ? 4 : 2));
  const view = new DataView(buf);
  ["H", "C", "N", "1"].forEach((ch, i) => view.setUint8(i, ch.charCodeAt(0)));
  view.setUint32(4, vCount, true);
  view.setUint32(8, indices.length, true);
  const lo = [0, 1, 2].map((k) => Math.min(...positions.map((p) => p[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...positions.map((p) => p[k])));
  [...lo, ...hi].forEach((v, i) => view.setFloat32(12 + i * 4, v, true));
  const pos = new Uint16Array(buf, header, vCount * 3);
  const nrm = new Int16Array(buf, header + posBytes, vCount * 3);
  positions.forEach((p, i) => p.forEach((v, k) => { pos[i * 3 + k] = Math.round(((v - lo[k]) / (hi[k] - lo[k])) * 65535); }));
  normals.forEach((n, i) => n.forEach((v, k) => { nrm[i * 3 + k] = Math.round(v * 32767); }));
  (wide ? new Uint32Array(buf, indexOffset, indices.length) : new Uint16Array(buf, indexOffset, indices.length)).set(indices);
  return Buffer.from(buf);
}

const started = performance.now();
const mesh = polygonize(depthField(closedCurve(OUTLINE, 12)));
const out = join(dirname(fileURLToPath(import.meta.url)), "../public/models/note.bin");
mkdirSync(dirname(out), { recursive: true });
const bytes = encode(mesh);
writeFileSync(out, bytes);
process.stdout.write(`note.bin: ${mesh.positions.length} vertices, ${mesh.indices.length / 3} triangles, ${(bytes.length / 1024).toFixed(0)} KiB in ${((performance.now() - started) / 1000).toFixed(1)}s\n`);
