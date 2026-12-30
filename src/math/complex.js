import { CONSTANTS, MathError, loops } from './parse.js';
import { TOO_MUCH } from './real.js';

// Syntax tree → complex functions: closures over [re, im] in JavaScript, and GLSL for the shaders.
// Both take the principal branches.

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a, b) => {
  if (b[1] === 0) return [a[0] / b[0], a[1] / b[0]];
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const I = [0, 1];
const ONE = [1, 0];
const scale = (a, s) => [a[0] * s, a[1] * s];
const exp = (a) => { const r = Math.exp(a[0]); return a[1] === 0 ? [r, 0] : [r * Math.cos(a[1]), r * Math.sin(a[1])]; };
const ln = (a) => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
const sqrt = (a) => {
  const m = Math.hypot(a[0], a[1]);
  const im = Math.sqrt(Math.max(0, (m - a[0]) / 2));
  return [Math.sqrt(Math.max(0, (m + a[0]) / 2)), a[1] < 0 ? -im : im];
};
const pow = (a, b) => {
  if (b[1] === 0 && Number.isInteger(b[0]) && Math.abs(b[0]) <= 64) {
    let r = ONE;
    let base = a;
    for (let n = Math.abs(b[0]); n; n >>= 1) { if (n & 1) r = mul(r, base); base = mul(base, base); }
    return b[0] < 0 ? div(ONE, r) : r;
  }
  if (a[0] === 0 && a[1] === 0) return b[0] > 0 ? [0, 0] : [NaN, NaN];
  return exp(mul(b, ln(a)));
};
const sin = (a) => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];
const cos = (a) => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])];
const sinh = (a) => [Math.sinh(a[0]) * Math.cos(a[1]), Math.cosh(a[0]) * Math.sin(a[1])];
const cosh = (a) => [Math.cosh(a[0]) * Math.cos(a[1]), Math.sinh(a[0]) * Math.sin(a[1])];
// tan(x+iy) in a form that doesn't overflow far from the real axis
const tan = (a) => {
  if (Math.abs(a[1]) > 20) return [0, Math.sign(a[1])];
  return div(sin(a), cos(a));
};
const tanh = (a) => { const t = tan([-a[1], a[0]]); return [t[1], -t[0]]; };
const asinh = (a) => ln(add(a, sqrt(add(mul(a, a), ONE))));
const asin = (a) => { const r = asinh([-a[1], a[0]]); return [r[1], -r[0]]; };
const acos = (a) => sub([Math.PI / 2, 0], asin(a));
const atanh = (a) => scale(sub(ln(add(ONE, a)), ln(sub(ONE, a))), 0.5);
const atan = (a) => { const r = atanh([-a[1], a[0]]); return [r[1], -r[0]]; };
const acosh = (a) => ln(add(a, mul(sqrt(add(a, ONE)), sqrt(sub(a, ONE)))));
const G = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
const gamma = (z) => {
  if (z[0] < 0.5) return div([Math.PI, 0], mul(sin(scale(z, Math.PI)), gamma(sub(ONE, z))));
  const y = sub(z, ONE);
  let a = ONE;
  G.forEach((g, i) => { a = add(a, div([g, 0], [y[0] + i + 1, y[1]])); });
  const t = [y[0] + 7.5, y[1]];
  return mul(scale(exp(sub(mul([y[0] + 0.5, y[1]], ln(t)), t)), Math.sqrt(2 * Math.PI)), a);
};
const each = (f) => (a) => [f(a[0]), f(a[1])];
const real = (f) => (...a) => [f(...a.map((x) => x[0])), 0];

const FN = {
  sin, cos, tan, sinh, cosh, tanh, asin, acos, atan, asinh, acosh, atanh, exp, ln, sqrt, gamma,
  sec: (a) => div(ONE, cos(a)), csc: (a) => div(ONE, sin(a)), cot: (a) => div(ONE, tan(a)),
  log: (a, b) => (b ? div(ln(a), ln(b)) : scale(ln(a), 1 / Math.LN10)),
  log2: (a) => scale(ln(a), 1 / Math.LN2),
  cbrt: (a) => pow(a, [1 / 3, 0]),
  abs: (a) => [Math.hypot(a[0], a[1]), 0], arg: (a) => [Math.atan2(a[1], a[0]), 0],
  re: (a) => [a[0], 0], im: (a) => [a[1], 0], conj: (a) => [a[0], -a[1]],
  sign: (a) => { const m = Math.hypot(a[0], a[1]); return m ? scale(a, 1 / m) : [0, 0]; },
  floor: each(Math.floor), ceil: each(Math.ceil), round: each(Math.round),
  min: real(Math.min), max: real(Math.max), atan2: real(Math.atan2), mod: real((a, b) => a - b * Math.floor(a / b)),
};
const BIN = { '+': add, '-': sub, '*': mul, '/': div, '^': pow };
const CMP = { '=': (a, b) => a === b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b };
const isPlainAtan2 = (n) => n.f === 'atan' && n.args.length === 2;

const MOST = 250; // a sum's terms at each point (the GPU works them out for every pixel)

/**
 * → (env) => [re, im]; `env`: name → [re, im] of the coordinates, `slots`, `values` the variables.
 * With a sum in it, the function's `trouble(env)` is why it can't be worked out there, or null.
 */
export function compileComplex(n, { slots, values }) {
  const run = { left: 0, trouble: null };
  const f = closure(n, { slots, values, run });
  if (!loops(n)) return f;
  const go = (env) => { run.left = MOST; return f(env); };
  go.trouble = (env) => { run.trouble = null; go(env); return run.trouble; };
  return go;
}

function closure(n, all) {
  const { slots, values, run } = all;
  const go = (m) => closure(m, all);
  switch (n.k) {
    case 'num': { const c = [n.v, 0]; return () => c; }
    case 'var': {
      const name = n.n;
      const slot = slots.get(name);
      const c = name === 'i' ? I : Object.hasOwn(CONSTANTS, name) ? [CONSTANTS[name], 0] : null;
      return (env) => {
        const own = env[name];
        if (own) return own;
        if (c) return c;
        if (slot === undefined) throw new MathError(`${name} has no value`);
        return [values[slot], 0];
      };
    }
    case 'neg': { const a = go(n.a); return (e) => { const x = a(e); return [-x[0], -x[1]]; }; }
    case 'bin': { const a = go(n.a); const b = go(n.b); const f = BIN[n.o]; return (e) => f(a(e), b(e)); }
    case 'cmp': {
      const xs = n.xs.map(go);
      return (e) => { const v = xs.map((x) => x(e)[0]); return [n.ops.every((o, i) => CMP[o](v[i], v[i + 1])) ? 1 : 0, 0]; };
    }
    case 'call': {
      if (n.f === 'int') throw new MathError('∫ is for the other graph types, not Complex');
      const args = n.args.map(go);
      if (n.f === 'sum') {
        const [from, to, body] = args;
        return (e) => {
          const a = Math.ceil(from(e)[0] - 1e-4);
          const b = Math.floor(to(e)[0] + 1e-4);
          const was = e[n.v];
          let s = [0, 0];
          for (let k = a; k <= b; k++) {
            if (--run.left < 0) { run.trouble = TOO_MUCH; s = [NaN, NaN]; break; }
            e[n.v] = [k, 0];
            s = add(s, body(e));
          }
          e[n.v] = was;
          return s;
        };
      }
      if (n.f === 'if') return (e) => (args[0](e)[0] ? args[1](e) : args[2](e));
      const f = isPlainAtan2(n) ? FN.atan2 : FN[n.f];
      if (args.length === 1) { const [a] = args; return (e) => f(a(e)); }
      return (e) => f(...args.map((a) => a(e)));
    }
    default: throw new MathError('A point can\'t be used as a number');
  }
}

const REAL_CALLS = new Set(['abs', 're', 'im', 'arg', 'min', 'max', 'mod', 'atan2']);
const REAL_IF_ARGS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'atan', 'sinh', 'cosh', 'tanh', 'asinh', 'exp', 'sign', 'floor', 'ceil', 'round', 'gamma', 'conj', 'sqrt', 'ln', 'log', 'log2', 'cbrt', 'if', 'sum', 'int']);
/** Whether the tree's value is a real number (reals under a root or logarithm taken as positive). */
export function isReal(n) {
  switch (n.k) {
    case 'num': case 'cmp': return true;
    case 'var': return n.n !== 'z' && n.n !== 'i';
    case 'neg': return isReal(n.a);
    case 'bin': return isReal(n.a) && isReal(n.b);
    case 'call': return REAL_CALLS.has(n.f) || (REAL_IF_ARGS.has(n.f) && n.args.every(isReal));
    default: return false;
  }
}

export const GLSL_LIB = /* glsl */ `
const float PI = 3.141592653589793;
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b) { float d = dot(b, b); return vec2(dot(a, b), a.y*b.x - a.x*b.y) / d; }
vec2 cexp(vec2 a) { return exp(a.x) * vec2(cos(a.y), sin(a.y)); }
float carg(vec2 a) { return (a.x == 0.0 && a.y == 0.0) ? 0.0 : atan(a.y, a.x); }
vec2 cln(vec2 a) { return vec2(log(length(a)), carg(a)); }
vec2 csqrt(vec2 a) { float m = length(a); float i = sqrt(max(0.0, (m - a.x) * 0.5)); return vec2(sqrt(max(0.0, (m + a.x) * 0.5)), a.y < 0.0 ? -i : i); }
vec2 cpow(vec2 a, vec2 b) { if (a.x == 0.0 && a.y == 0.0) return vec2(0.0); return cexp(cmul(b, cln(a))); }
vec2 cipow(vec2 a, int n) {
  vec2 r = vec2(1.0, 0.0);
  int m = n < 0 ? -n : n;
  for (int k = 0; k < 7; k++) { if ((m & 1) == 1) r = cmul(r, a); a = cmul(a, a); m >>= 1; if (m == 0) break; }
  return n < 0 ? cdiv(vec2(1.0, 0.0), r) : r;
}
float ch(float x) { return 0.5 * (exp(x) + exp(-x)); }
float sh(float x) { return abs(x) < 0.02 ? x * (1.0 + x * x / 6.0) : 0.5 * (exp(x) - exp(-x)); }
vec2 csin(vec2 a) { return vec2(sin(a.x) * ch(a.y), cos(a.x) * sh(a.y)); }
vec2 ccos(vec2 a) { return vec2(cos(a.x) * ch(a.y), -sin(a.x) * sh(a.y)); }
vec2 csinh(vec2 a) { return vec2(sh(a.x) * cos(a.y), ch(a.x) * sin(a.y)); }
vec2 ccosh(vec2 a) { return vec2(ch(a.x) * cos(a.y), sh(a.x) * sin(a.y)); }
vec2 ctan(vec2 a) { vec2 b = vec2(a.x, clamp(a.y, -20.0, 20.0)); return cdiv(csin(b), ccos(b)); }
vec2 ctanh(vec2 a) { vec2 t = ctan(vec2(-a.y, a.x)); return vec2(t.y, -t.x); }
vec2 csec(vec2 a) { return cdiv(vec2(1.0, 0.0), ccos(a)); }
vec2 ccsc(vec2 a) { return cdiv(vec2(1.0, 0.0), csin(a)); }
vec2 ccot(vec2 a) { return cdiv(vec2(1.0, 0.0), ctan(a)); }
vec2 casinh(vec2 a) { return cln(a + csqrt(cmul(a, a) + vec2(1.0, 0.0))); }
vec2 casin(vec2 a) { vec2 r = casinh(vec2(-a.y, a.x)); return vec2(r.y, -r.x); }
vec2 cacos(vec2 a) { return vec2(PI * 0.5, 0.0) - casin(a); }
vec2 catanh(vec2 a) { return 0.5 * (cln(vec2(1.0, 0.0) + a) - cln(vec2(1.0, 0.0) - a)); }
vec2 catan(vec2 a) { vec2 r = catanh(vec2(-a.y, a.x)); return vec2(r.y, -r.x); }
vec2 cacosh(vec2 a) { return cln(a + cmul(csqrt(a + vec2(1.0, 0.0)), csqrt(a - vec2(1.0, 0.0)))); }
vec2 clog(vec2 a) { return cln(a) / 2.302585092994046; }
vec2 clog2(vec2 a) { return cln(a) / 0.6931471805599453; }
vec2 ccbrt(vec2 a) { return cpow(a, vec2(1.0 / 3.0, 0.0)); }
vec2 csign(vec2 a) { float m = length(a); return m > 0.0 ? a / m : vec2(0.0); }
// Lanczos, summed as a logarithm so large values don't overflow on the way
vec2 cgammaHalf(vec2 z) {
  vec2 y = z - vec2(1.0, 0.0);
  vec2 a = vec2(1.0, 0.0);
  a += cdiv(vec2(76.18009172947146, 0.0), y + vec2(1.0, 0.0));
  a += cdiv(vec2(-86.50532032941677, 0.0), y + vec2(2.0, 0.0));
  a += cdiv(vec2(24.01409824083091, 0.0), y + vec2(3.0, 0.0));
  a += cdiv(vec2(-1.231739572450155, 0.0), y + vec2(4.0, 0.0));
  a += cdiv(vec2(0.001208650973866179, 0.0), y + vec2(5.0, 0.0));
  vec2 t = y + vec2(5.5, 0.0);
  return cexp(cmul(y + vec2(0.5, 0.0), cln(t)) - t + cln(a) + vec2(0.9189385332046727, 0.0));
}
vec2 cgamma(vec2 z) {
  bool left = z.x < 0.5;
  vec2 g = cgammaHalf(left ? vec2(1.0, 0.0) - z : z);
  return left ? cdiv(vec2(PI, 0.0), cmul(csin(PI * z), g)) : g;
}
`;

const DIRECT = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'asin', 'acos', 'atan', 'asinh', 'acosh', 'atanh', 'exp', 'ln', 'log2', 'sqrt', 'cbrt', 'sign', 'gamma']);
const float = (v) => {
  if (v === Infinity) return '1e30';
  const s = String(v);
  return /[.e]/.test(s) ? s : `${s}.0`;
};
const integer = (n) => {
  const v = n.k === 'num' ? n.v : n.k === 'neg' && n.a.k === 'num' ? -n.a.v : NaN;
  return Number.isInteger(v) && Math.abs(v) <= 64 ? v : null;
};

/** What GLSL needs before a function made of `lib` (glslSource's). */
export const glslBefore = (lib) => (lib.length ? `int termsLeft;\n${lib.join('\n')}\n` : '');
/** The start of that function's body. */
export const glslStart = (lib) => (lib.length ? `termsLeft = ${MOST};` : '');
const letter = (v) => `b${v.slice(1)}`; // (a sum's, as expand() names it: #1)

/**
 * → a GLSL vec2 expression of `vec2 z`; `uniforms`: a list the variables used are added to, read as uV[i];
 * `lib`: a list the functions it calls are added to, one for each sum. `inside`: the letters of the sums it's in.
 */
export function glslSource(n, uniforms, lib = [], inside = []) {
  const go = (m) => glslSource(m, uniforms, lib, inside);
  switch (n.k) {
    case 'num': return `vec2(${float(n.v)},0.0)`;
    case 'var': {
      if (n.n === 'z') return 'z';
      if (n.n === 'x') return 'vec2(z.x,0.0)';
      if (n.n === 'y') return 'vec2(z.y,0.0)';
      if (n.n === 'i') return 'vec2(0.0,1.0)';
      if (inside.includes(n.n)) return letter(n.n);
      if (Object.hasOwn(CONSTANTS, n.n)) return `vec2(${float(CONSTANTS[n.n])},0.0)`;
      let i = uniforms.indexOf(n.n);
      if (i < 0) i = uniforms.push(n.n) - 1;
      return `vec2(uV[${i}],0.0)`;
    }
    case 'neg': return `(-${go(n.a)})`;
    case 'bin': {
      if (n.o === '+' || n.o === '-') return `(${go(n.a)}${n.o}${go(n.b)})`;
      if (n.o === '^') { const i = integer(n.b); if (i !== null) return `cipow(${go(n.a)},${i})`; }
      return `${{ '*': 'cmul', '/': 'cdiv', '^': 'cpow' }[n.o]}(${go(n.a)},${go(n.b)})`;
    }
    case 'cmp': return `vec2((${n.ops.map((o, i) => `${go(n.xs[i])}.x${o === '=' ? '==' : o}${go(n.xs[i + 1])}.x`).join('&&')})?1.0:0.0,0.0)`;
    case 'call': {
      if (n.f === 'sum') {
        const [from, to] = n.args.slice(0, 2).map(go);
        const own = letter(n.v);
        const body = glslSource(n.args[2], uniforms, lib, [...inside, n.v]);
        const f = `vec2 sum_${own}(${['z', ...inside.map(letter)].map((x) => `vec2 ${x}`).join(', ')}) {
  vec2 s = vec2(0.0);
  float a = ceil(${from}.x - 1e-4), b = floor(${to}.x + 1e-4);
  for (int i = 0; i <= ${MOST}; i++) {
    vec2 ${own} = vec2(a + float(i), 0.0);
    if (${own}.x > b) break;
    if (--termsLeft < 0) return vec2(uintBitsToFloat(0x7fc00000u));
    s += ${body};
  }
  return s;
}`;
        if (!lib.includes(f)) lib.push(f);
        return `sum_${own}(${['z', ...inside.map(letter)].join(', ')})`;
      }
      const a = n.args.map(go);
      if (n.f === 'atan2' || isPlainAtan2(n)) return `vec2(atan(${a[0]}.x,${a[1]}.x),0.0)`;
      if (DIRECT.has(n.f)) return `c${n.f}(${a})`;
      switch (n.f) {
        case 'log': return a.length === 2 ? `cdiv(cln(${a[0]}),cln(${a[1]}))` : `clog(${a[0]})`;
        case 'abs': return `vec2(length(${a}),0.0)`;
        case 'arg': return `vec2(carg(${a}),0.0)`;
        case 're': return `vec2(${a}.x,0.0)`;
        case 'im': return `vec2(${a}.y,0.0)`;
        case 'conj': return `(${a}*vec2(1.0,-1.0))`;
        case 'floor': case 'ceil': return `${n.f}(${a})`;
        case 'round': return `floor(${a}+0.5)`;
        case 'mod': return `vec2(mod(${a[0]}.x,${a[1]}.x),0.0)`;
        case 'min': case 'max': return `vec2(${a.map((x) => `${x}.x`).reduce((q, x) => `${n.f}(${q},${x})`)},0.0)`;
        case 'if': return `(${a[0]}.x!=0.0?${a[1]}:${a[2]})`;
        default: throw new MathError(`${n.f} can't be drawn`);
      }
    }
    default: throw new MathError('A point can\'t be used as a number');
  }
}
