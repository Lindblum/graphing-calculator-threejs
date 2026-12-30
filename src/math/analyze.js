import { CONSTANTS, COMPLEX_FUNCTIONS, FUNCTIONS, MathError, bin, expand, names, normalize, parse, variable } from './parse.js';
import { compileReal } from './real.js';
import { compileComplex, glslBefore, glslSource, glslStart, isReal } from './complex.js';

// What each typed line is, in a mode, and how to compute it. A line's plot is one of:
//   curve    at(p, t, out)       `param`: the parameter's name (its range is the caller's)
//   point    at(0, t, out)
//   surface  at(p, q, t, out)    `params`: two names
//   implicit g(x, y, z, t), 0 on it; `region` where > 0 is filled (2D); `strict`: its edge isn't in it
//   domain   a complex function: `glsl` (with `before` ahead of its function, `start` first in it), `uniforms`, f(re, im) → [re, im]
// `out` takes Cartesian x, y, z. 2D plots leave z alone.

export const COORDS = {
  planar: ['x', 'y', 'u'],
  space: ['x', 'y', 'z', 'u', 'v'],
  polar: ['r', 'theta', 'u'],
  space_polar: ['r', 'rho', 'theta', 'phi', 'z', 'u', 'v'],
  complex: ['z', 'x', 'y', 'w', 'u'],
};
const fail = (msg) => { throw new MathError(msg); };
const RESERVED = new Set(['x', 'y', 'z', 't', 'u', 'v', 'w', 'i', 'theta', 'phi', ...Object.keys(CONSTANTS), ...Object.keys(FUNCTIONS), ...Object.keys(COMPLEX_FUNCTIONS)]);
const NAME = /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)?$/;

/** Why `name` can't be a variable's, or null. */
export function nameProblem(name, taken = []) {
  const n = normalize(name).trim();
  if (!NAME.test(n)) return 'Letters, digits and _ only, starting with a letter';
  if (RESERVED.has(n)) return `${name} already means something`;
  if (taken.includes(n)) return `${name} is already there`;
  return null;
}

const ANGLE = 'H.angle(y,x)';
const FROM_XY = { r: 'Math.hypot(x,y)', theta: ANGLE };
const FROM_XYZ = {
  spherical: { r: 'Math.hypot(x,y,z)', rho: 'Math.hypot(x,y,z)', theta: ANGLE, phi: 'Math.atan2(Math.hypot(x,y),z)' },
  cylindrical: { r: 'Math.hypot(x,y)', rho: 'Math.hypot(x,y,z)', theta: ANGLE, phi: 'Math.atan2(Math.hypot(x,y),z)' },
};

function splitDefinition(text, coords, sliders) {
  const src = normalize(text);
  const fn = /^\s*([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)?)\s*\(([^()]*)\)\s*=(.*)$/s.exec(src);
  if (fn) {
    const [, name, inside, body] = fn;
    const params = inside.split(',').map((s) => s.trim());
    if (params.every((q) => NAME.test(q)) && !sliders.has(name)) {
      // y(x) = …: y = …
      if (coords.includes(name)) return params.every((q) => coords.includes(q) || q === 't') ? { rewritten: `${name} = ${body}` } : null;
      if (!RESERVED.has(name)) return { name, params, body };
    }
    return null;
  }
  const constant = /^\s*([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)?)\s*=(.*)$/s.exec(src);
  if (!constant) return null;
  const [, name, body] = constant;
  if (coords.includes(name) || sliders.has(name) || RESERVED.has(name)) return null;
  // xy = 1 is an equation, not something called xy
  if (name.length > 1 && !name.includes('_') && [...name].some((c) => c === 't' || coords.includes(c))) return null;
  return { name, params: null, body };
}

/**
 * items: [{ id, text }] and formulas: [{ id, name, text }] (names worked out from the rest) → Map id → { error?, missing: [names], deps: Set, plot?, value?(), definition?,
 * formula? (what the line would be as a formula), check? (with a sum or an integral: sets `error` for the variables' values now) }
 * slots: Map variable name → index in `values` (t's among them).
 */
export function analyze({ mode, system = 'spherical', items, formulas = [], slots, values }) {
  const coords = COORDS[mode];
  const complex = mode === 'complex';
  const sliders = new Set([...slots.keys()].filter((n) => !coords.includes(n)));
  for (const { name } of formulas) sliders.add(name); // (r = 3 is then an equation, not another r)
  const results = new Map();
  const functions = Object.create(null);
  const constants = {};
  const lines = [];

  for (const { id, name, text } of formulas) {
    constants[name] = null;
    lines.push({ id, text, formula: true, def: { name, params: null, body: text } });
  }
  for (const { id, text } of items) {
    if (!text.trim()) { results.set(id, { missing: [], deps: new Set() }); continue; }
    const def = splitDefinition(text, coords, sliders);
    if (def?.name && (functions[def.name] || Object.hasOwn(constants, def.name))) {
      results.set(id, { error: `${def.name} is already defined`, missing: [], deps: new Set() });
      continue;
    }
    if (def?.params) functions[def.name] = { params: def.params, body: null };
    else if (def?.name) constants[def.name] = null;
    lines.push({ id, text: def?.rewritten ?? text, def: def?.name ? def : null });
  }
  const read = (text, extra = []) => parse(text, { known: new Set([...coords, 't', ...sliders, ...Object.keys(constants), ...extra]), userFunctions: functions, complex });

  for (const line of lines) {
    try {
      if (!line.def) { line.tree = read(line.text); continue; }
      const { name, params, body } = line.def;
      if (line.formula && !body.trim()) fail(`What ${name} equals`);
      const tree = read(body, params ?? []);
      if (line.formula) {
        if (tree.k === 'cmp') fail(`Only what ${name} equals, without = or <`);
        constants[name] = tree;
      } else if (params) functions[name].body = tree;
      else if ([...names(tree)].some((n) => coords.includes(n))) {
        delete constants[name]; // c = x² + y²: an equation in x and y, c wanting a value
        line.def = null;
        line.asFormula = { name, text: line.text.slice(line.text.indexOf('=') + 1).trim() };
        line.tree = { k: 'cmp', ops: ['='], xs: [variable(name), tree] };
      } else constants[name] = tree;
    } catch (e) { line.error = e; }
  }
  // (what a broken line would have defined)
  for (const n of Object.keys(functions)) if (!functions[n].body) functions[n].body = { k: 'broken' };
  for (const n of Object.keys(constants)) if (!constants[n]) { if (formulas.some((f) => f.name === n)) constants[n] = { k: 'broken' }; else delete constants[n]; }

  for (const { name } of formulas) sliders.delete(name);
  const known = new Set([...coords, 't', ...sliders, ...Object.keys(CONSTANTS), ...(complex ? ['i'] : [])]);
  for (const line of lines) {
    const result = { missing: [], deps: new Set(), formula: line.asFormula };
    results.set(line.id, result);
    try {
      if (line.error) throw line.error;
      let tree = line.tree;
      const { def } = line;
      if (def?.params) {
        result.definition = def.name;
        const axes = { planar: ['x'], polar: ['theta'], complex: ['z'], space: ['x', 'y'], space_polar: system === 'cylindrical' ? ['r', 'theta'] : ['theta', 'phi'] }[mode];
        const plotted = def.params.length === axes.length;
        // f(x) is drawn as y = f(x); one of other arguments is only for use in other lines
        const args = def.params.map((q, i) => variable(plotted ? axes[i] : q));
        tree = expand({ k: 'call', f: def.name, args }, functions, constants);
        if (!plotted) {
          result.missing = [...names(tree)].filter((n) => !known.has(n) && !def.params.includes(n));
          continue;
        }
      } else if (def) {
        result.definition = def.name;
        tree = expand(constants[def.name], functions, constants);
      } else tree = expand(tree, functions, constants);
      if (JSON.stringify(tree).includes('"broken"')) fail('Uses a line that has an error');

      const used = names(tree);
      result.missing = [...used].filter((n) => !known.has(n));
      if (result.missing.length) continue;
      result.deps = new Set([...used].filter((n) => !coords.includes(n) && slots.has(n)));
      if (line.formula && [...used].some((n) => coords.includes(n))) continue; // (another value at each place)
      const troubles = []; // (each part with a sum or an integral: () => why it can't be worked out, or null)
      Object.assign(result, build(tree, { mode, system, slots, values, used, troubles }));
      if (troubles.length) {
        result.check = () => { result.error = troubles.reduce((why, f) => why ?? f(), null) ?? undefined; };
        result.check();
      }
      if (def && !def.params) result.plot = null;
    } catch (e) {
      if (!(e instanceof MathError)) console.error(e);
      result.error = e instanceof MathError ? e.message : 'Can\'t compute this';
    }
  }
  return results;
}

const isVar = (n, name) => n.k === 'var' && n.n === name;
/** lhs = rhs, one side just `name` and the other without it → the other side. */
function solvedFor(tree, name) {
  if (tree.k !== 'cmp' || tree.ops.length !== 1 || tree.ops[0] !== '=') return null;
  const [a, b] = tree.xs;
  if (isVar(a, name) && !names(b).has(name)) return b;
  if (isVar(b, name) && !names(a).has(name)) return a;
  return null;
}
const has = (tree, list) => { const n = names(tree); return list.some((c) => n.has(c)); };
const only = (tree, list, coords) => [...names(tree)].every((n) => !coords.includes(n) || list.includes(n));

/** The tree that's 0 on an equation, or > 0 where an inequality holds. */
function zeroOf(tree) {
  const equal = tree.ops.includes('=');
  if (equal && tree.ops.length > 1) fail('One = at a time');
  if (equal) return { zero: bin('-', tree.xs[0], tree.xs[1]), region: false };
  const gaps = tree.ops.map((o, i) => (o[0] === '<' ? bin('-', tree.xs[i + 1], tree.xs[i]) : bin('-', tree.xs[i], tree.xs[i + 1])));
  return { zero: gaps.length === 1 ? gaps[0] : { k: 'call', f: 'min', args: gaps }, region: true, strict: tree.ops.some((o) => o.length === 1) };
}

function build(tree, { mode, system, slots, values, used, troubles }) {
  const coords = COORDS[mode];
  const real = (n, args, replace, over = args.length) => {
    const f = compileReal(n, { args: [...args, 't'], names: replace, slots, values, over });
    if (f.trouble) troubles.push(() => f.trouble(...args.map(() => 1), values[slots.get('t')]));
    return f;
  };
  const constant = ![...used].some((n) => coords.includes(n));

  if (mode === 'complex') return buildComplex(tree, { slots, values, constant, troubles });
  if (constant && tree.k !== 'tuple' && tree.k !== 'cmp') {
    const f = real(tree, []);
    return { value: () => f(values[slots.get('t')]) };
  }

  if (tree.k === 'tuple') {
    const size = mode === 'planar' || mode === 'polar' ? 2 : 3;
    if (tree.xs.length !== size) fail(`A point here has ${size} coordinates`);
    const params = ['u', 'v'].filter((n) => used.has(n));
    if (!only(tree, ['u', 'v'], coords)) fail('Use u (and v in 3D) for a curve\'s or surface\'s parameter');
    const fs = tree.xs.map((x) => real(x, ['u', 'v'], undefined, params.length));
    const place = {
      planar: (a, b, c, o) => { o[0] = a; o[1] = b; },
      polar: (r, th, c, o) => { o[0] = r * Math.cos(th); o[1] = r * Math.sin(th); },
      space: (a, b, c, o) => { o[0] = a; o[1] = b; o[2] = c; },
      space_polar: system === 'cylindrical' ? cylindrical : spherical,
    }[mode];
    const [f, g, h] = fs;
    const at2 = (u, v, t, o) => place(f(u, v, t), g(u, v, t), h ? h(u, v, t) : 0, o);
    if (params.length === 2) return { plot: { kind: 'surface', params: ['u', 'v'], at: at2 } };
    if (params.length === 1) return { plot: { kind: 'curve', param: params[0], at: (u, t, o) => at2(u, u, t, o) } };
    return { plot: { kind: 'point', at: (u, t, o) => at2(0, 0, t, o) } };
  }
  if (used.has('u') || used.has('v')) fail(`u${mode.startsWith('space') ? ' and v are' : ' is'} for points, like (cos u, sin u${mode.startsWith('space') ? ', u' : ''})`);
  if (constant) fail(`No ${coords[0]} or ${coords[1]} in it`);

  if (mode === 'planar') {
    const bare = tree.k !== 'cmp';
    if (bare && used.has('y')) fail('Make it an equation: … = 0');
    const y = bare ? tree : solvedFor(tree, 'y');
    if (y) {
      const f = real(y, ['x']);
      return { plot: { kind: 'curve', param: 'x', explicit: 'y', at: (x, t, o) => { o[0] = x; o[1] = f(x, t); } } };
    }
    const x = solvedFor(tree, 'x');
    if (x) {
      const f = real(x, ['y']);
      return { plot: { kind: 'curve', param: 'y', explicit: 'x', at: (s, t, o) => { o[0] = f(s, t); o[1] = s; } } };
    }
    return implicit(tree, (n) => { const f = real(n, ['x', 'y']); return (px, py, pz, t) => f(px, py, t); });
  }
  if (mode === 'polar') {
    const bare = tree.k !== 'cmp';
    if (bare && used.has('r')) fail('Make it an equation: r = …');
    const r = bare ? tree : solvedFor(tree, 'r');
    if (r) {
      const f = real(r, ['theta']);
      return { plot: { kind: 'curve', param: 'theta', at: (th, t, o) => { const q = f(th, t); o[0] = q * Math.cos(th); o[1] = q * Math.sin(th); } } };
    }
    return implicit(tree, (n) => { const f = real(n, ['x', 'y'], FROM_XY); return (x, y, z, t) => f(x, y, t); });
  }
  if (mode === 'space') {
    const bare = tree.k !== 'cmp';
    if (bare && used.has('z')) fail('Make it an equation: … = 0');
    for (const [axis, p, q] of [['z', 'x', 'y'], ['y', 'x', 'z'], ['x', 'y', 'z']]) {
      const s = bare ? tree : solvedFor(tree, axis);
      if (!s) continue;
      const f = real(s, [p, q]);
      const [ip, iq, ia] = [p, q, axis].map((n) => 'xyz'.indexOf(n));
      return { plot: { kind: 'surface', params: [p, q], explicit: axis, at: (a, b, t, o) => { o[ip] = a; o[iq] = b; o[ia] = f(a, b, t); } } };
    }
    return implicit(tree, (n) => real(n, ['x', 'y', 'z']));
  }
  // 3D polar
  const bare = tree.k !== 'cmp';
  if (system === 'cylindrical') {
    const z = bare ? tree : solvedFor(tree, 'z');
    if (z && only(z, ['r', 'theta'], coords)) {
      const f = real(z, ['r', 'theta']);
      return { plot: { kind: 'surface', params: ['r', 'theta'], at: (r, th, t, o) => cylindrical(r, th, f(r, th, t), o) } };
    }
    const r = bare ? null : solvedFor(tree, 'r');
    if (r && only(r, ['theta', 'z'], coords)) {
      const f = real(r, ['theta', 'z']);
      return { plot: { kind: 'surface', params: ['theta', 'z'], at: (th, h, t, o) => cylindrical(f(th, h, t), th, h, o) } };
    }
    if (bare) fail('Use r and θ, or make it an equation');
  } else {
    const r = bare ? tree : solvedFor(tree, 'r') ?? solvedFor(tree, 'rho');
    if (r && only(r, ['theta', 'phi'], coords)) {
      const f = real(r, ['theta', 'phi']);
      return { plot: { kind: 'surface', params: ['theta', 'phi'], at: (th, ph, t, o) => spherical(f(th, ph, t), th, ph, o) } };
    }
    if (bare) fail('Use θ and φ, or make it an equation');
  }
  return implicit(tree, (n) => real(n, ['x', 'y', 'z'], FROM_XYZ[system]));
}

function implicit(tree, compile) {
  const { zero, region, strict } = zeroOf(tree);
  return { plot: { kind: 'implicit', g: compile(zero), region, strict } };
}

// θ: around from +x, φ: down from +z
function spherical(r, th, ph, o) {
  const s = r * Math.sin(ph);
  o[0] = s * Math.cos(th); o[1] = s * Math.sin(th); o[2] = r * Math.cos(ph);
}
function cylindrical(r, th, z, o) { o[0] = r * Math.cos(th); o[1] = r * Math.sin(th); o[2] = z; }

function buildComplex(tree, { slots, values, constant, troubles }) {
  const compile = (n) => {
    const f = compileComplex(n, { slots, values });
    if (f.trouble) troubles.push(() => f.trouble({ z: [1, 1], x: [1, 0], y: [1, 0], u: [1, 0], t: [values[slots.get('t')], 0] }));
    return f;
  };
  if (tree.k === 'cmp') {
    const w = solvedFor(tree, 'w');
    const z = solvedFor(tree, 'z');
    if (w) return buildComplex(w, { slots, values, constant: !has(w, COORDS.complex), troubles });
    if (z) {
      if (has(z, ['x', 'y', 'w'])) fail('Use u for a curve\'s parameter: z = e^(iu)');
      return complexCurve(compile(z), names(z).has('u'));
    }
    if (constant) fail('No z in it');
    if (has(tree, ['w', 'u'])) fail('Use z, or its parts x and y');
    if (!tree.xs.every(isReal)) fail('Both sides must be real, like |z| = 1 or re(z²) = 1');
    return implicit(tree, (n) => {
      const f = compile(n);
      const env = { z: [0, 0], x: [0, 0], y: [0, 0], t: [0, 0] };
      return (x, y, _, t) => { env.z[0] = env.x[0] = x; env.z[1] = env.y[0] = y; env.t[0] = t; return f(env)[0]; };
    });
  }
  if (tree.k === 'tuple') {
    if (tree.xs.length !== 2) fail('A point here has 2 coordinates');
    if (has(tree, ['z', 'x', 'y', 'w'])) fail('Use u for a curve\'s parameter');
    if (!tree.xs.every(isReal)) fail('A point\'s coordinates must be real');
    const at = bin('+', tree.xs[0], bin('*', variable('i'), tree.xs[1]));
    return complexCurve(compile(at), names(tree).has('u'));
  }
  if (has(tree, ['w'])) fail('Use w = f(z)');
  const f = compile(tree);
  if (constant) return { ...complexCurve(f, false), value: () => f({}) };
  if (has(tree, ['u'])) {
    if (has(tree, ['z', 'x', 'y'])) fail('Use z, or u for a curve, not both');
    return complexCurve(f, true);
  }
  const uniforms = [];
  const lib = [];
  const glsl = glslSource(tree, uniforms, lib);
  return { plot: { kind: 'domain', glsl, before: glslBefore(lib), start: glslStart(lib), uniforms, f: (x, y) => f({ z: [x, y], x: [x, 0], y: [y, 0] }) } };
}
function complexCurve(f, moves) {
  const env = { u: [0, 0], t: [0, 0] };
  const at = (u, t, o) => { env.u[0] = u; env.t[0] = t; const w = f(env); o[0] = w[0]; o[1] = w[1]; };
  return { plot: moves ? { kind: 'curve', param: 'u', at } : { kind: 'point', at } };
}

/** A number typed in a box: 2, -1.5, 2π, sqrt 2 → its value, or null. */
export function evaluate(text) {
  try {
    const v = compileReal(parse(String(text)), { slots: new Map(), values: [] })();
    return Number.isFinite(v) ? v : null;
  } catch { return null; }
}
