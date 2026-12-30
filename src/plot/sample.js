// Plots → line segments, filled triangles and meshes, as plain arrays. Values are computed in doubles
// and mapped to world units (`map`: per axis, world = (value − o) · k), so deep zooms stay sharp.

export const mapX = (m, x) => (x - m.ox) * m.kx;
export const mapY = (m, y) => (y - m.oy) * m.ky;
export const mapZ = (m, z) => (z - m.oz) * m.kz;

const FAR = 1e5;
const clamp = (v) => (v > FAR ? FAR : v < -FAR ? -FAR : v);

/**
 * A curve, as pairs of points pushed on `out` (x, y, z, x, y, z…). Steps split until they're under `step`
 * world units; one that stays long without its middle in between is a jump, and left open.
 * `limit`: [x, y, z] half-sizes about `middle`; what's wholly beyond one side isn't refined.
 */
export function sampleCurve(at, a, b, n, map, out, { step, depth = 9, limit, middle = [0, 0, 0] }) {
  const v = [0, 0, 0];
  const point = (p) => {
    v[2] = 0;
    at(p, v);
    return [mapX(map, v[0]), mapY(map, v[1]), mapZ(map, v[2])];
  };
  const fine = (q) => Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2]);
  const beyond = (p, q) => {
    for (let i = 0; i < 3; i++) {
      const lo = middle[i] - limit[i];
      const hi = middle[i] + limit[i];
      if ((p[i] < lo && q[i] < lo) || (p[i] > hi && q[i] > hi)) return true;
    }
    return false;
  };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const emit = (p, q) => out.push(clamp(p[0]), clamp(p[1]), clamp(p[2]), clamp(q[0]), clamp(q[1]), clamp(q[2]));
  const go = (pa, A, okA, pb, B, okB, d) => {
    if (!okA && !okB) return;
    if (okA && okB) {
      if (beyond(A, B)) return;
      const len = dist(A, B);
      if (len <= step) { emit(A, B); return; }
      if (d === 0) {
        const M = point((pa + pb) / 2);
        if (fine(M) && dist(A, M) > 0.2 * len && dist(M, B) > 0.2 * len && dist(A, M) + dist(M, B) < 1.2 * len) emit(A, B);
        return;
      }
    } else if (d === 0) return;
    const pm = (pa + pb) / 2;
    const M = point(pm);
    const okM = fine(M);
    go(pa, A, okA, pm, M, okM, d - 1);
    go(pm, M, okM, pb, B, okB, d - 1);
  };
  let pa = a;
  let A = point(a);
  let okA = fine(A);
  for (let i = 1; i <= n; i++) {
    const pb = a + ((b - a) * i) / n;
    const B = point(pb);
    const okB = fine(B);
    go(pa, A, okA, pb, B, okB, depth);
    pa = pb; A = B; okA = okB;
  }
}

/**
 * Where f changes sign between p (value a) and q (value b): how far along, 0–1, or −1 at a jump or a pole
 * (halving the step then doesn't bring the two sides together).
 */
function crossing(f, a, b) {
  let lo = 0;
  let hi = 1;
  let fl = a;
  let fh = b;
  for (let i = 0; i < 5; i++) {
    // (halving, but the straight line's guess first: near enough at once for most)
    const m = i > 1 ? (lo + hi) / 2 : lo + (hi - lo) * Math.min(0.98, Math.max(0.02, fl / (fl - fh)));
    const fm = f(m);
    if (!Number.isFinite(fm)) return -1;
    if (Math.abs(fm) < 1e-3 * Math.abs(b - a)) return m;
    if (fm > 0 === fl > 0) { lo = m; fl = fm; } else { hi = m; fh = fm; }
  }
  if (Math.abs(fh - fl) > 0.6 * Math.abs(b - a)) return -1;
  return lo + ((hi - lo) * fl) / (fl - fh);
}

/**
 * g(x, y) = 0 over a grid: segments pushed on `lines`, and on `fill` (if given) triangles covering g > 0.
 */
export function marchingSquares(g, [x0, x1], [y0, y1], nx, ny, map, z, lines, fill) {
  const dx = (x1 - x0) / nx;
  const dy = (y1 - y0) / ny;
  const w = nx + 1;
  const vals = new Float64Array(w * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) vals[j * w + i] = g(x0 + i * dx, y0 + j * dy);
  const X = (i) => mapX(map, x0 + i * dx);
  const Y = (j) => mapY(map, y0 + j * dy);
  const CX = [0, 1, 1, 0];
  const CY = [0, 0, 1, 1];
  for (let j = 0; j < ny; j++) {
    let run = -1; // where a run of wholly filled cells began
    const flush = (i) => {
      if (run >= 0 && fill) {
        const l = X(run); const r = X(i); const b = Y(j); const t = Y(j + 1);
        fill.push(l, b, z, r, b, z, r, t, z, l, b, z, r, t, z, l, t, z);
      }
      run = -1;
    };
    for (let i = 0; i < nx; i++) {
      const k = j * w + i;
      const v = [vals[k], vals[k + 1], vals[k + w + 1], vals[k + w]];
      const inside = (v[0] > 0) + (v[1] > 0) + (v[2] > 0) + (v[3] > 0);
      if (Number.isNaN(v[0] + v[1] + v[2] + v[3]) && v.some(Number.isNaN)) { flush(i); continue; }
      if (inside === 4) { if (run < 0) run = i; continue; }
      flush(i);
      if (inside === 0) continue;
      const cross = [];
      const poly = [];
      for (let e = 0; e < 4; e++) {
        const f = (e + 1) % 4;
        const px = i + CX[e];
        const py = j + CY[e];
        if (v[e] > 0) poly.push(X(px), Y(py));
        if (v[e] > 0 === v[f] > 0) continue;
        const ex = CX[f] - CX[e];
        const ey = CY[f] - CY[e];
        const s = crossing((q) => g(x0 + (px + q * ex) * dx, y0 + (py + q * ey) * dy), v[e], v[f]);
        const at = s < 0 ? 0.5 : s;
        const cx = X(px + at * ex);
        const cy = Y(py + at * ey);
        cross.push([cx, cy, s >= 0]);
        poly.push(cx, cy);
      }
      if (fill) for (let q = 2; q < poly.length - 2; q += 2) fill.push(poly[0], poly[1], z, poly[q], poly[q + 1], z, poly[q + 2], poly[q + 3], z);
      const join = (a, b) => { if (a[2] && b[2]) lines.push(a[0], a[1], z, b[0], b[1], z); };
      if (cross.length === 2) join(cross[0], cross[1]);
      else if (cross.length === 4) {
        const mid = g(x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy) > 0;
        if (mid === v[0] > 0) { join(cross[0], cross[1]); join(cross[2], cross[3]); }
        else { join(cross[3], cross[0]); join(cross[1], cross[2]); }
      }
    }
    flush(nx);
  }
}

/** Drops parts of the segments, leaving dashes about `size` world units long. */
export function dash(lines, size) {
  const out = [];
  for (let i = 0; i < lines.length; i += 6) {
    const across = Math.abs(lines[i + 3] - lines[i]) > Math.abs(lines[i + 4] - lines[i + 1]);
    const p = across ? (lines[i] + lines[i + 3]) / 2 : (lines[i + 1] + lines[i + 4]) / 2;
    if (Math.floor(p / size) % 2 === 0) for (let k = 0; k < 6; k++) out.push(lines[i + k]);
  }
  return out;
}

/** Smooth normals from the triangles; `rows`, `cols`: a grid's, whose ends that meet share theirs. */
function normalsOf(pos, index, rows, cols) {
  const nor = new Float32Array(pos.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3; const b = index[i + 1] * 3; const c = index[i + 2] * 3;
    const ux = pos[b] - pos[a]; const uy = pos[b + 1] - pos[a + 1]; const uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a]; const vy = pos[c + 1] - pos[a + 1]; const vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy; const y = uz * vx - ux * vz; const z = ux * vy - uy * vx;
    nor[a] += x; nor[a + 1] += y; nor[a + 2] += z;
    nor[b] += x; nor[b + 1] += y; nor[b + 2] += z;
    nor[c] += x; nor[c + 1] += y; nor[c + 2] += z;
  }
  if (rows) {
    const same = (a, b) => Math.abs(pos[a] - pos[b]) + Math.abs(pos[a + 1] - pos[b + 1]) + Math.abs(pos[a + 2] - pos[b + 2]) < 1e-4;
    const share = (list) => {
      const s = [0, 0, 0];
      for (const q of list) for (let k = 0; k < 3; k++) s[k] += nor[q + k];
      for (const q of list) for (let k = 0; k < 3; k++) nor[q + k] = s[k];
    };
    const id = (r, c) => (r * cols + c) * 3;
    // a whole edge at one point: a pole
    for (const r of [0, rows - 1]) if (same(id(r, 0), id(r, cols >> 1)) && same(id(r, 0), id(r, cols >> 2))) share(Array.from({ length: cols }, (_, c) => id(r, c)));
    for (const c of [0, cols - 1]) if (same(id(0, c), id(rows >> 1, c)) && same(id(0, c), id(rows >> 2, c))) share(Array.from({ length: rows }, (_, r) => id(r, c)));
    // opposite edges meeting: a seam
    for (let r = 0; r < rows; r++) if (same(id(r, 0), id(r, cols - 1))) share([id(r, 0), id(r, cols - 1)]);
    for (let c = 0; c < cols; c++) if (same(id(0, c), id(rows - 1, c))) share([id(0, c), id(rows - 1, c)]);
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
    nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
  }
  return nor;
}

/**
 * at(p, q, out) over a grid → { positions, normals, index, grid }. `gridP`, `gridQ`: how far apart the lines
 * drawn on it are, in p and q. `half`: the box's half-sizes; a piece leaping right across it is a jump, and left out.
 */
export function gridSurface(at, [p0, p1], [q0, q1], np, nq, map, { gridP, gridQ, half }) {
  const cols = np + 1;
  const rows = nq + 1;
  const pos = new Float32Array(cols * rows * 3);
  const grid = new Float32Array(cols * rows * 3);
  const ok = new Uint8Array(cols * rows);
  const v = [0, 0, 0];
  for (let j = 0, k = 0; j < rows; j++) {
    const q = q0 + ((q1 - q0) * j) / nq;
    for (let i = 0; i < cols; i++, k++) {
      const p = p0 + ((p1 - p0) * i) / np;
      at(p, q, v);
      const x = mapX(map, v[0]); const y = mapY(map, v[1]); const z = mapZ(map, v[2]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        ok[k] = 1;
        pos[k * 3] = clamp(x); pos[k * 3 + 1] = clamp(y); pos[k * 3 + 2] = clamp(z);
      }
      grid[k * 3] = p / gridP; grid[k * 3 + 1] = q / gridQ; grid[k * 3 + 2] = 0.5;
    }
  }
  const index = [];
  const leaps = (a, b, c) => {
    for (let s = 0; s < 3; s++) {
      const x = pos[a * 3 + s]; const y = pos[b * 3 + s]; const z = pos[c * 3 + s];
      if (Math.max(x, y, z) > half[s] && Math.min(x, y, z) < -half[s]) return true;
    }
    return false;
  };
  const tri = (a, b, c) => { if (ok[a] && ok[b] && ok[c] && !leaps(a, b, c)) index.push(a, b, c); };
  for (let j = 0; j < nq; j++) for (let i = 0; i < np; i++) {
    const a = j * cols + i;
    tri(a, a + 1, a + cols + 1);
    tri(a, a + cols + 1, a + cols);
  }
  return { positions: pos, normals: normalsOf(pos, index, rows, cols), index, grid };
}

/** g(x, y, z) = 0 in a box, by surface nets: one vertex in each cell it passes through. */
export function surfaceNets(g, bounds, n, map, steps) {
  // one more cell all round, so that it reaches the box's sides (and is cut there)
  const N = n + 3;
  const lo = bounds.map(([a, b]) => a - (b - a) / n);
  const d = bounds.map(([a, b]) => (b - a) / n);
  const vals = new Float64Array(N * N * N);
  for (let k = 0, q = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++, q++) vals[q] = g(lo[0] + i * d[0], lo[1] + j * d[1], lo[2] + k * d[2]);

  const stride = [1, N, N * N];
  const cell = new Int32Array(N * N * N).fill(-1); // cell → its vertex
  const sums = [];
  const edges = []; // axis, i, j, k, rising
  const at = [0, 0, 0];
  const p = [0, 0, 0];
  let axis = 0;
  const along = (m) => {
    p[axis] = at[axis] + m;
    return g(lo[0] + p[0] * d[0], lo[1] + p[1] * d[1], lo[2] + p[2] * d[2]);
  };
  for (let k = 0, q = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++, q++) {
    const a = vals[q];
    if (Number.isNaN(a)) continue;
    at[0] = i; at[1] = j; at[2] = k;
    for (axis = 0; axis < 3; axis++) {
      if (at[axis] === N - 1) continue;
      const b = vals[q + stride[axis]];
      if (a > 0 === b > 0 || Number.isNaN(b)) continue;
      p[0] = i; p[1] = j; p[2] = k;
      const s = crossing(along, a, b);
      if (s < 0) continue;
      p[axis] = at[axis] + s;
      // the four cells round the edge
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      for (let e = 0; e < 4; e++) {
        const cu = at[u] - (e & 1);
        const cv = at[v] - (e >> 1);
        if (cu < 0 || cv < 0 || cu >= N - 1 || cv >= N - 1) continue;
        const c = q - (e & 1) * stride[u] - (e >> 1) * stride[v];
        if (cell[c] < 0) { cell[c] = sums.length / 4; sums.push(0, 0, 0, 0); }
        const w = cell[c] * 4;
        sums[w] += p[0]; sums[w + 1] += p[1]; sums[w + 2] += p[2]; sums[w + 3] += 1;
      }
      edges.push(axis, i, j, k, a > 0 ? 1 : 0);
    }
  }
  const count = sums.length / 4;
  const o = [map.ox, map.oy, map.oz];
  const scale = [map.kx, map.ky, map.kz];
  const pos = new Float32Array(count * 3);
  const grid = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) for (let a = 0; a < 3; a++) {
    const x = lo[a] + (sums[v * 4 + a] / sums[v * 4 + 3]) * d[a];
    pos[v * 3 + a] = (x - o[a]) * scale[a];
    grid[v * 3 + a] = x / steps[a];
  }
  const index = [];
  for (let e = 0; e < edges.length; e += 5) {
    const u = (edges[e] + 1) % 3;
    const v = (edges[e] + 2) % 3;
    const cu = edges[e + 1 + u];
    const cv = edges[e + 1 + v];
    if (cu < 1 || cv < 1 || cu >= N - 1 || cv >= N - 1) continue;
    const q = (edges[e + 3] * N + edges[e + 2]) * N + edges[e + 1];
    const c0 = cell[q]; const c1 = cell[q - stride[u]]; const c2 = cell[q - stride[u] - stride[v]]; const c3 = cell[q - stride[v]];
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) continue;
    if (edges[e + 4]) index.push(c0, c1, c2, c0, c2, c3);
    else index.push(c3, c2, c1, c3, c1, c0);
  }
  return { positions: pos, normals: normalsOf(pos, index), index, grid };
}

/** The 1, 2 or 5 × 10ⁿ nearest above `rough`, and how many parts to divide it in. */
export function niceStep(rough) {
  const p = 10 ** Math.floor(Math.log10(rough));
  const m = rough / p;
  const s = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return { step: s * p, parts: s === 2 ? 4 : 5 };
}
export function ticks(a, b, step) {
  const out = [];
  for (let i = Math.ceil(a / step - 1e-9); i <= b / step + 1e-9 && out.length < 2000; i++) out.push(i * step);
  return out;
}
const SUPER = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** A number for a label: `step`, the gap to its neighbours, says how many decimals it needs. */
export function format(v, step = Math.abs(v) * 1e-4 || 1) {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'undefined' : v > 0 ? '∞' : '−∞';
  if (Math.abs(v) < step * 1e-6) return '0';
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const abs = Math.abs(v);
  let s;
  if (abs >= 1e6 || abs < 1e-4) {
    const [m, e] = abs.toExponential(Math.min(12, Math.max(0, Math.floor(Math.log10(abs)) + digits))).split('e');
    s = `${m.includes('.') ? m.replace(/\.?0+$/, '') : m}×10${[...String(Number(e))].map((c) => SUPER[c]).join('')}`;
  } else {
    s = abs.toFixed(Math.min(15, digits));
    if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  }
  return v < 0 ? `−${s}` : s;
}
