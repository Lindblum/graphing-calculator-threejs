import { CONSTANTS, MathError, loops } from './parse.js';

// Syntax tree → a JavaScript function of real numbers. The source is built only from the tree's
// own node kinds (never from the typed text), so nothing typed can run as code.

// Lanczos
const G = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function gamma(x) {
  if (Number.isInteger(x)) {
    if (x <= 0) return NaN;
    if (x < 24) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r; }
  }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  const y = x - 1;
  let a = 0.99999999999980993;
  for (let i = 0; i < 8; i++) a += G[i] / (y + i + 1);
  const t = y + 7.5;
  return Math.sqrt(2 * Math.PI) * t ** (y + 0.5) * Math.exp(-t) * a;
}

const TAU = 2 * Math.PI;
const H = {
  gamma,
  mod: (a, b) => a - b * Math.floor(a / b),
  logb: (a, b) => Math.log(a) / Math.log(b),
  /** x^(p/q), q odd: real for negative x too */
  root: (x, p, q) => (x >= 0 ? x ** (p / q) : (p % 2 ? -1 : 1) * (-x) ** (p / q)),
  /** the angle of (x, y), 0 to 2π */
  angle: (y, x) => { const a = Math.atan2(y, x); return a < 0 ? a + TAU : a; },
};

export const TOO_MUCH = 'Too much to add up here: fewer terms, or a larger interval size (∫\'s last value)';
const INTERVALS = 64; // an integral's, with no interval size given
// How much may be added up at each point, by how many coordinates it's worked out over: a 3D equation has
// hundreds of thousands of points. Past it there's no value (and `trouble` says why), rather than a page that hangs.
const MOST = [1e6, 20000, 5000, 600];
const LOOP = {
  left: 0,
  trouble: null,
  take(n) {
    if ((this.left -= n) >= 0) return true;
    this.trouble = TOO_MUCH;
    return false;
  },
  sum(from, to, f) {
    const a = Math.ceil(from - 1e-9);
    const n = Math.floor(to + 1e-9) - a + 1;
    if (Number.isNaN(n)) return NaN;
    if (n <= 0) return 0;
    if (!this.take(n)) return NaN;
    let s = 0;
    for (let i = 0; i < n; i++) { s += f(a + i); if (this.left < 0) return NaN; }
    return s;
  },
  // (two points in each interval, Gauss–Legendre's: exact for cubics, and never at the ends, where sin(s)/s has no value)
  int(from, to, size, f) {
    if (size <= 0) { this.trouble = 'The interval size must be more than 0'; return NaN; }
    const n = size === undefined ? INTERVALS : Math.max(1, Math.ceil(Math.abs(to - from) / size - 1e-9));
    if (Number.isNaN(n)) return NaN;
    if (!this.take(2 * n)) return NaN;
    const w = (to - from) / n;
    const d = w / Math.sqrt(12);
    let s = 0;
    for (let i = 0; i < n; i++) { const m = from + (i + 0.5) * w; s += f(m - d) + f(m + d); if (this.left < 0) return NaN; }
    return (s * w) / 2;
  },
};

const MATH = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'exp', 'log2', 'sqrt', 'cbrt', 'abs', 'sign', 'floor', 'ceil', 'round', 'min', 'max', 'atan2']);
const OPS = { '=': '===', '<': '<', '>': '>', '<=': '<=', '>=': '>=' };

const literal = (n) => (n.k === 'num' ? n.v : n.k === 'neg' && n.a.k === 'num' ? -n.a.v : null);

/** `names`: variable name → its JavaScript source. */
export function realSource(n, names) {
  const go = (m) => realSource(m, names);
  switch (n.k) {
    case 'num': return Number.isFinite(n.v) ? `(${n.v})` : 'Infinity';
    case 'var':
      if (Object.hasOwn(names, n.n)) return names[n.n];
      if (Object.hasOwn(CONSTANTS, n.n)) return `(${CONSTANTS[n.n]})`;
      throw new MathError(`${n.n} has no value`);
    case 'neg': return `(-${go(n.a)})`;
    case 'bin': {
      if (n.o !== '^') return `(${go(n.a)}${n.o}${go(n.b)})`;
      const v = literal(n.b);
      if (v === 2 && n.a.k === 'var') return `(${go(n.a)}*${go(n.a)})`;
      if (n.b.k === 'bin' && n.b.o === '/') {
        const p = literal(n.b.a);
        const q = literal(n.b.b);
        if (Number.isInteger(p) && Number.isInteger(q) && Math.abs(q) % 2 === 1) return `H.root(${go(n.a)},${p},${q})`;
      }
      return `Math.pow(${go(n.a)},${go(n.b)})`;
    }
    case 'cmp': return `(${n.ops.map((o, i) => `${go(n.xs[i])}${OPS[o]}${go(n.xs[i + 1])}`).join('&&')}?1:0)`;
    case 'call': {
      if (n.v !== undefined) {
        const own = `b_${Object.keys(names).length}`;
        const [from, to, body, size] = n.args;
        const f = `(${own})=>${realSource(body, { ...names, [n.v]: own })}`;
        return n.f === 'sum' ? `H.sum(${go(from)},${go(to)},${f})` : `H.int(${go(from)},${go(to)},${size ? go(size) : 'undefined'},${f})`;
      }
      const a = n.args.map(go);
      if (MATH.has(n.f)) return `Math.${n.f}(${a})`;
      switch (n.f) {
        case 'atan': return a.length === 2 ? `Math.atan2(${a})` : `Math.atan(${a})`;
        case 'sec': return `(1/Math.cos(${a}))`;
        case 'csc': return `(1/Math.sin(${a}))`;
        case 'cot': return `(1/Math.tan(${a}))`;
        case 'ln': return `Math.log(${a})`;
        case 'log': return a.length === 2 ? `H.logb(${a})` : `Math.log10(${a})`;
        case 'mod': case 'gamma': return `H.${n.f}(${a})`;
        case 'if': return `(${a[0]}?${a[1]}:${a[2]})`;
        default: throw new MathError(`${n.f} needs the Complex mode`);
      }
    }
    case 'tuple': throw new MathError('A point can\'t be used as a number');
    default: throw new MathError('Can\'t compute this');
  }
}

/**
 * → (…args) => number. `args`: the parameter names; `names`: what each variable reads, by default itself
 * (for a parameter) or its slot in `values` (from `slots`: name → index).
 * With a sum or an integral in it, the function's `trouble(...args)` is why it can't be worked out there, or null;
 * `over`: how many coordinates it's worked out over.
 */
export function compileReal(tree, { args = [], names = {}, slots, values, over = 0 }) {
  const all = {};
  for (const [n, i] of slots) all[n] = `V[${i}]`;
  for (const a of args) all[a] = a;
  Object.assign(all, names);
  const make = (h) => new Function('H', 'V', `"use strict";return (${args.join(',')})=>${realSource(tree, all)}`)(h, values);
  if (!loops(tree)) return make(H);
  const h = { ...H, ...LOOP };
  const f = make(h);
  const run = (...a) => { h.left = MOST[over]; return f(...a); };
  run.trouble = (...a) => { h.trouble = null; run(...a); return h.trouble; };
  return run;
}
