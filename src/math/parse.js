// Text → syntax tree. Nodes:
//   { k: 'num', v }  { k: 'var', n }  { k: 'neg', a }  { k: 'bin', o: '+-*/^', a, b }
//   { k: 'call', f, args }  { k: 'call', f: 'sum' or 'int', v: its letter, args: [from, to, body, (int's interval size)] }
//   { k: 'cmp', ops: ['<'…], xs: [a, b…] }  { k: 'tuple', xs }

export class MathError extends Error {}
const fail = (msg) => { throw new MathError(msg); };

export const CONSTANTS = { pi: Math.PI, tau: 2 * Math.PI, e: Math.E, inf: Infinity };

// name → [fewest, most arguments]
export const FUNCTIONS = {
  sin: [1, 1], cos: [1, 1], tan: [1, 1], sec: [1, 1], csc: [1, 1], cot: [1, 1],
  asin: [1, 1], acos: [1, 1], atan: [1, 2], arcsin: [1, 1], arccos: [1, 1], arctan: [1, 2], atan2: [2, 2],
  sinh: [1, 1], cosh: [1, 1], tanh: [1, 1], asinh: [1, 1], acosh: [1, 1], atanh: [1, 1],
  exp: [1, 1], ln: [1, 1], log: [1, 2], log2: [1, 1], sqrt: [1, 1], cbrt: [1, 1],
  abs: [1, 1], sign: [1, 1], floor: [1, 1], ceil: [1, 1], round: [1, 1],
  min: [2, 8], max: [2, 8], mod: [2, 2], gamma: [1, 1], if: [3, 3],
  sum: [4, 4], int: [4, 5],
};
// The ones with a letter of their own, which counts or runs from one value to another: what they need
const LOOPS = {
  sum: 'Σ needs a letter, from, to, and what to add: Σ(k, 1, 5, k²)',
  int: '∫ needs a letter, from, to, and what to integrate: ∫(s, 0, x, s²), then an interval size if you like',
};
export const COMPLEX_FUNCTIONS = { re: [1, 1], im: [1, 1], arg: [1, 1], conj: [1, 1] };
const ALIASES = { arcsin: 'asin', arccos: 'acos', arctan: 'atan' };

const SYMBOLS = {
  θ: ' theta ', ϑ: ' theta ', φ: ' phi ', ϕ: ' phi ', π: ' pi ', ρ: ' rho ', τ: ' tau ', '∞': ' inf ', '√': ' sqrt ', Σ: ' sum ', '∑': ' sum ', '∫': ' int ',
  '·': '*', '×': '*', '÷': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '²': '^2', '³': '^3', '⁴': '^4', '⁵': '^5',
  '[': '(', ']': ')',
};
export const normalize = (s) => s.replace(/\*\*/g, '^').replace(/./gsu, (c) => SYMBOLS[c] ?? c);

/** `known`: names read whole; other runs of letters split into products of single letters (`ax` is a·x). */
function tokenize(src, known, functions) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (num) {
      // 2e3 is a number; 2e^x, 2e+x aren't (the pattern wants digits after the e)
      out.push({ t: 'num', v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const word = /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)?/.exec(src.slice(i));
    if (word) {
      let len = word[0].length;
      while (len > 0 && !known.has(word[0].slice(0, len)) && !functions[word[0].slice(0, len)]) len--;
      if (!len) len = /^[A-Za-z](_[A-Za-z0-9]+)?/.exec(word[0])[0].length;
      const n = word[0].slice(0, len);
      out.push(functions[n] ? { t: 'fn', n } : { t: 'id', n });
      i += len;
      continue;
    }
    const op = /^(<=|>=|[-+*/^(),=<>|!])/.exec(src.slice(i));
    if (!op) fail(`Can't read "${c}"`);
    out.push({ t: op[0] });
    i += op[0].length;
  }
  return out;
}

export const num = (v) => ({ k: 'num', v });
export const variable = (n) => ({ k: 'var', n });
export const bin = (o, a, b) => ({ k: 'bin', o, a, b });

export function parse(text, { known = new Set(), userFunctions = {}, complex = false } = {}) {
  const functions = Object.assign(Object.create(null), FUNCTIONS, complex ? COMPLEX_FUNCTIONS : null);
  for (const [n, f] of Object.entries(userFunctions)) functions[n] = [f.params.length, f.params.length];
  const names = new Set([...Object.keys(CONSTANTS), ...known]);
  if (complex) names.add('i');
  const toks = tokenize(normalize(text), names, functions);
  let p = 0;
  let bars = 0; // open |…|, where a | closes rather than multiplies
  const peek = () => toks[p]?.t;
  const take = (t) => (peek() === t ? toks[p++] : null);
  const want = (t) => take(t) ?? fail(p < toks.length ? `Expected "${t}" before "${toks[p].n ?? toks[p].v ?? toks[p].t}"` : `Missing "${t}"`);

  function comparison() {
    const xs = [sum()];
    const ops = [];
    while (['=', '<', '>', '<=', '>='].includes(peek())) { ops.push(toks[p++].t); xs.push(sum()); }
    return ops.length ? { k: 'cmp', ops, xs } : xs[0];
  }
  function sum() {
    let a = product();
    while (peek() === '+' || peek() === '-') { const o = toks[p++].t; a = bin(o, a, product()); }
    return a;
  }
  const startsFactor = () => {
    const t = peek();
    return t === 'num' || t === 'id' || t === 'fn' || t === '(' || (t === '|' && !bars);
  };
  function product() {
    let a = unary();
    for (;;) {
      if (peek() === '*' || peek() === '/') { const o = toks[p++].t; a = bin(o, a, unary()); }
      else if (startsFactor()) a = bin('*', a, power());
      else return a;
    }
  }
  function unary() {
    if (take('-')) return { k: 'neg', a: unary() };
    if (take('+')) return unary();
    return power();
  }
  function power() {
    let a = primary();
    while (take('!')) a = { k: 'call', f: 'gamma', args: [bin('+', a, num(1))] };
    if (take('^')) a = bin('^', a, unary());
    return a;
  }
  function group(inner) {
    const was = bars;
    bars = 0;
    const r = inner();
    bars = was;
    return r;
  }
  const list = () => group(() => {
    const xs = [comparison()];
    while (take(',')) xs.push(comparison());
    want(')');
    return xs;
  });
  function primary() {
    const tok = toks[p++];
    if (!tok) fail('Unfinished');
    if (tok.t === 'num') return num(tok.v);
    if (tok.t === 'id') return variable(tok.n);
    if (tok.t === '(') {
      const xs = list();
      return xs.length === 1 ? xs[0] : { k: 'tuple', xs };
    }
    if (tok.t === '|') {
      bars++;
      const a = sum();
      bars--;
      want('|');
      return { k: 'call', f: 'abs', args: [a] };
    }
    if (tok.t === 'fn') return call(tok.n);
    return fail(`Unexpected "${tok.t}"`);
  }
  function call(name) {
    // sin^2(x), sin^2 x
    const exponent = take('^') ? (take('-') ? { k: 'neg', a: primary() } : primary()) : null;
    let args;
    if (take('(')) args = list();
    else if (functions[name][0] <= 1 && (startsFactor() || peek() === '-')) {
      // without brackets: the product that follows, up to the next function (sin 2x cos x)
      const minus = take('-');
      let a = power();
      while (startsFactor() && peek() !== 'fn') a = bin('*', a, power());
      args = [minus ? { k: 'neg', a } : a];
    } else fail(LOOPS[name] ?? `${name} needs ( )`);
    const [min, max] = functions[name];
    if (LOOPS[name]) {
      const [letter, ...rest] = args;
      if (args.length < min || args.length > max || letter.k !== 'var') fail(LOOPS[name]);
      if (Object.hasOwn(CONSTANTS, letter.n) || (complex && letter.n === 'i')) fail(`${letter.n} already means something: use another letter`);
      const node = { k: 'call', f: name, v: letter.n, args: rest };
      return exponent ? bin('^', node, exponent) : node;
    }
    if (args.length < min || args.length > max) fail(`${name} takes ${min === max ? min : `${min}–${max}`} value${max === 1 ? '' : 's'}`);
    const node = { k: 'call', f: ALIASES[name] ?? name, args };
    return exponent ? bin('^', node, exponent) : node;
  }

  if (!toks.length) fail('Empty');
  const tree = comparison();
  if (p < toks.length) fail(`Unexpected "${toks[p].n ?? toks[p].v ?? toks[p].t}"`);
  return tree;
}

export const children = (n) => (n.k === 'bin' ? [n.a, n.b] : n.k === 'neg' ? [n.a] : n.k === 'call' ? n.args : n.xs ?? []);

export function map(n, fn) {
  switch (n.k) {
    case 'bin': return fn({ ...n, a: map(n.a, fn), b: map(n.b, fn) });
    case 'neg': return fn({ ...n, a: map(n.a, fn) });
    case 'call': return fn({ ...n, args: n.args.map((x) => map(x, fn)) });
    case 'cmp': case 'tuple': return fn({ ...n, xs: n.xs.map((x) => map(x, fn)) });
    default: return fn(n);
  }
}

/** Every variable name in the tree (not a sum's or an integral's own letter). */
export function names(n, into = new Set()) {
  if (n.v !== undefined && n.k === 'call') {
    const inside = names(n.args[2]);
    inside.delete(n.v);
    for (const x of inside) into.add(x);
    n.args.forEach((x, i) => { if (i !== 2) names(x, into); });
    return into;
  }
  if (n.k === 'var') into.add(n.n);
  for (const c of children(n)) names(c, into);
  return into;
}

/** Whether there's a sum or an integral in the tree. */
export const loops = (n) => (n.k === 'call' && n.v !== undefined) || children(n).some(loops);

const MAX_NODES = 20000;
/** The user's functions and constants written out in full. `functions`: { f: { params, body } }, `constants`: { k: tree }. */
export function expand(tree, functions, constants) {
  let count = 0;
  let letters = 0;
  const go = (n, args, depth) => {
    if (depth > 40) fail('Defined in terms of itself');
    if (++count > MAX_NODES) fail('Too long once written out');
    if (n.k === 'var') {
      if (args && Object.hasOwn(args, n.n)) return args[n.n];
      return Object.hasOwn(constants, n.n) ? go(constants[n.n], null, depth + 1) : n;
    }
    if (n.k === 'call' && n.v !== undefined) {
      // (its letter gets a name nothing typed can have, so what's put in for f(x)'s x keeps its own k)
      const v = `#${++letters}`;
      return { ...n, v, args: n.args.map((x, i) => go(x, i === 2 ? { ...args, [n.v]: variable(v) } : args, depth)) };
    }
    if (n.k === 'call') {
      const xs = n.args.map((x) => go(x, args, depth));
      if (!Object.hasOwn(functions, n.f)) return { ...n, args: xs };
      const { params, body } = functions[n.f];
      return go(body, Object.fromEntries(params.map((q, i) => [q, xs[i]])), depth + 1);
    }
    if (n.k === 'bin') return { ...n, a: go(n.a, args, depth), b: go(n.b, args, depth) };
    if (n.k === 'neg') return { ...n, a: go(n.a, args, depth) };
    if (n.xs) return { ...n, xs: n.xs.map((x) => go(x, args, depth)) };
    return n;
  };
  return go(tree, null, 0);
}
