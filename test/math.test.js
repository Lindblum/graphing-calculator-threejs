import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, MODES } from '../src/examples.js';
import { analyze, evaluate, nameProblem } from '../src/math/analyze.js';

const slots = new Map([['t', 0], ['a', 1], ['r', 2], ['speed', 3]]);
const values = [0.5, 3, 2, 7];
const run = (mode, texts, system) => {
  const list = [].concat(texts).map((text, id) => ({ id, text }));
  const r = analyze({ mode, system, items: list, slots, values });
  return Array.isArray(texts) ? list.map((x) => r.get(x.id)) : r.get(0);
};
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
const y = (text, x) => { const o = []; const r = run('planar', text); assert.equal(r.error, undefined, text); r.plot.at(x, values[0], o); return o[1]; };

test('numbers, precedence, implied products', () => {
  near(evaluate('2pi'), 2 * Math.PI); near(evaluate('-2^2'), -4); near(evaluate('2^-1'), 0.5); near(evaluate('2^3^2'), 512);
  near(evaluate('2³+√9'), 11); near(evaluate('5!'), 120); near(evaluate('|2-5|3'), 9); near(evaluate('||1-3|-5|'), 3);
  near(evaluate('0.5!'), Math.sqrt(Math.PI) / 2, 1e-9); near(evaluate('2e3'), 2000); near(evaluate('sin^2(1)+cos^2(1)'), 1);
  near(evaluate('log(8,2)'), 3); near(evaluate('mod(-1,3)'), 2); near(evaluate('if(1<2<3,4,5)'), 4);
  assert.equal(evaluate('2+'), null); assert.equal(evaluate(''), null); assert.equal(evaluate('1/0'), null);
  near(evaluate('8/2*4'), 16); near(evaluate('1-2-3'), -4);
});
test('planar lines', () => {
  near(y('y=2x^2-1', 3), 17); near(y('ax', 2), 6); near(y('sin 2x', 1), Math.sin(2)); near(y('sinx cosx', 1), Math.sin(1) * Math.cos(1));
  near(y('x^(1/3)', -8), -2); near(y('speed x + t', 1), 7.5); near(y('y = 2e^x', 1), 2 * Math.E); near(y('f(s)=s^2', 3), 9);
  near(y('3sin(x)/x', 1), 3 * Math.sin(1)); near(y('y(x)=x+1', 1), 2); near(y('sin -x', 1), Math.sin(-1));
  assert.equal(run('planar', 'x = y^2').plot.explicit, 'x');
  near(run('planar', 'x^2+y^2=r^2').plot.g(2, 0, 0, 0), 0);
  near(run('planar', 'xy=1').plot.g(2, 0.5, 0, 0), 0);
  const ring = run('planar', '1 < x^2+y^2 <= 4').plot;
  assert.ok(ring.region && ring.strict && ring.g(1.5, 0, 0, 0) > 0 && ring.g(0.5, 0, 0, 0) < 0 && ring.g(3, 0, 0, 0) < 0);
  assert.equal(run('planar', '(cos u, sin u)').plot.kind, 'curve'); assert.equal(run('planar', '(1, a)').plot.kind, 'point');
  near(run('planar', '2+3').value(), 5);
});
test('definitions and missing variables', () => {
  const [, , c] = run('planar', ['f(x)=x^2+k', 'k = a+1', 'y = f(f(2x))']);
  const o = []; c.plot.at(1, 0, o); near(o[1], 68);
  assert.deepEqual([...c.deps], ['a']);
  assert.deepEqual(run('planar', 'y = b x + c').missing, ['b', 'c']);
  assert.deepEqual(run('planar', 'c = x^2+y^2').missing, ['c']);
  assert.match(run('planar', ['f(x)=f(x)+1'])[0].error, /itself/);
  assert.match(run('planar', ['p=q', 'q=p'])[0].error, /itself/);
  assert.match(run('planar', ['f(x)=x', 'f(x)=2'])[1].error, /already/);
  assert.match(run('planar', ['f(x)=x+', 'y=f(x)'])[1].error, /error/);
  assert.ok(nameProblem('x') && nameProblem('sin') && nameProblem('2b') && nameProblem('b', ['b']) && !nameProblem('b') && !nameProblem('k_1'));
});
test('nothing typed runs as code', () => {
  for (const s of ['constructor(1)', 'x.constructor', 'H', '__proto__', 'toString()', 'alert(1)', '`1`', 'x;1'])
    { const r = run('planar', s); assert.ok(r.error || r.missing.length || r.plot || r.definition, s); }
});
test('3D, polar and 3D polar', () => {
  const o = [];
  assert.equal(run('space', 'z = x y').plot.explicit, 'z'); assert.equal(run('space', 'x^2+y^2+z^2=9').plot.kind, 'implicit');
  assert.deepEqual(run('space', '(u, v, u v)').plot.params, ['u', 'v']); assert.equal(run('space', '(cos u, sin u, u)').plot.kind, 'curve');
  run('polar', 'r = 1+cos θ').plot.at(0, 0, o); near(o[0], 2);
  assert.equal(run('polar', 'theta = pi/4').plot.kind, 'implicit'); assert.ok(run('polar', 'r < 2').plot.region);
  run('space_polar', 'r = 2').plot.at(0, Math.PI / 2, 0, o); near(o[0], 2); near(o[2], 0);
  run('space_polar', 'z = r^2', 'cylindrical').plot.at(2, Math.PI / 2, 0, o); near(o[1], 2); near(o[2], 4);
  assert.deepEqual(run('space_polar', 'r = 2', 'cylindrical').plot.params, ['theta', 'z']);
  near(run('space_polar', 'φ = pi/4').plot.g(1, 0, 1, 0), 0);
});
test('complex', () => {
  const at = (s, x, y2) => { const r = run('complex', s); assert.equal(r.error, undefined, s); return r.plot.f(x, y2); };
  const same = ([a, b], [c, d]) => { near(a, c, 1e-7); near(b, d, 1e-7); };
  same(at('z^2', 1, 1), [0, 2]); same(at('w = 1/z', 0, 1), [0, -1]); same(at('exp(i z)', Math.PI, 0), [-1, 0]);
  for (const [f, g] of [['sin', 'asin'], ['cos', 'acos'], ['tan', 'atan'], ['sinh', 'asinh'], ['cosh', 'acosh'], ['tanh', 'atanh'], ['exp', 'ln']]) same(at(`${f}(${g}(z))`, 0.4, 0.7), [0.4, 0.7]);
  same(at('gamma(z+1)-z gamma(z)', 1.3, 0.8), [0, 0]); same(at('sqrt(z)^2', -2, -1), [-2, -1]); same(at('z^0.5', -4, 0), [0, 2]);
  same(run('complex', 'e^(i pi)').value(), [-1, 0]);
  assert.equal(run('complex', '|z| = 1').plot.kind, 'implicit'); assert.match(run('complex', 'z^2=1').error, /real/);
  assert.equal(run('complex', 'z = e^(i u)').plot.kind, 'curve'); assert.match(run('complex', 'a z^2').plot.glsl, /uV\[0\]/);
});

test('sums', () => {
  near(evaluate('sum(k,1,5,k^2)'), 55); near(evaluate('Σ(k,1,0,k)'), 0); near(evaluate('2∑(k, 1, 3, sum(j, 1, k, j))'), 20); near(evaluate('sum(k,1,2,k)^2'), 9);
  const square = (x) => [1, 3, 5, 7].reduce((s, k) => s + Math.sin(k * x) / k, 0) * 8 / Math.PI;
  for (const x of [-2, 0.3, 1, 4]) near(y('y = 8/π Σ(k, 1, 4, sin((2k − 1)x)/(2k − 1))', x), square(x));
  near(y('sum(k, 1, a, k x)', 2), 12); // (a = 3)
  assert.deepEqual(run('planar', 'y = sum(k,1,n,k x)').missing, ['n']); assert.deepEqual([...run('planar', 'y = sum(a,1,3,a x)').deps], []);
  // f(k) with a k of its own outside: not the sum's
  const r = analyze({ mode: 'planar', items: ['f(q) = sum(k, 1, 3, k q)', 'y = f(k) + x'].map((text, id) => ({ id, text })), slots: new Map([['t', 0], ['k', 1]]), values: [0, 10] });
  const o = []; r.get(1).plot.at(1, 0, o); near(o[1], 61);
  for (const s of ['sum(k,1,5)', 'sum 3', 'sum(2,1,5,k)', 'sum(pi,1,5,k)', 'sum(k,1,2,3,4)']) assert.ok(run('planar', s).error, s);
  assert.match(run('planar', 'y = sum(k,1,30000,x)').error, /Too much/); assert.match(run('planar', 'y = sum(k,1,inf,x/k)').error, /Too much/);
  assert.match(run('space', 'x^2+y^2+z^2 = sum(k,1,900,k)').error, /Too much/);
});
test('integrals, and their interval size', () => {
  near(evaluate('int(s,0,1,s^2)'), 1 / 3); near(evaluate('∫(s, 1, 0, s²)'), -1 / 3); near(evaluate('int(s,2,2,s)'), 0);
  for (const x of [-2, 0.5, 3]) { near(y('int(s,0,x,cos s)', x), Math.sin(x), 1e-6); near(y('int(x,0,x,cos x, 0.05)', x), Math.sin(x), 1e-6); }
  const off = (h) => Math.abs(y(`int(s,0,x,cos(s^2),${h})`, 4) - y('int(s,0,x,cos(s^2),0.001)', 4));
  assert.ok(off(0.05) < off(0.5) && off(0.5) < off(2)); near(y('int(s,0,x,sin(s)/s)', 1), 0.946083070367183, 1e-6);
  near(evaluate('int(s,0,1,int(r,0,s,r))'), 1 / 6, 1e-6);
  assert.match(run('planar', 'int(s,0,x,s,0)').error, /more than 0/); assert.match(run('planar', 'int(s,0,x,s,0.00001)').error, /interval size/);
  assert.match(run('complex', 'int(s,0,1,s z)').error, /Complex/);
});
test('a slider that makes a sum too long says so, and takes it back', () => {
  const v = [0, 5];
  const r = analyze({ mode: 'planar', items: [{ id: 0, text: 'sum(k,1,n,x)' }], slots: new Map([['t', 0], ['n', 1]]), values: v }).get(0);
  assert.equal(r.error, undefined); v[1] = 1e5; r.check(); assert.match(r.error, /Too much/); v[1] = 5; r.check(); assert.equal(r.error, undefined);
});
test('sums in Complex', () => {
  const { plot, error } = run('complex', 'sum(k,0,20,z^k/k!)'); assert.equal(error, undefined);
  const [re, im] = plot.f(0.5, 1); near(re, Math.exp(0.5) * Math.cos(1), 1e-9); near(im, Math.exp(0.5) * Math.sin(1), 1e-9);
  assert.match(plot.before, /vec2 sum_b1\(vec2 z\)/); assert.match(run('complex', 'sum(i,1,3,z)').error, /already means/);
  assert.match(run('complex', 'sum(k,1,900,z)').error, /Too much/);
});

test('formulas: variables worked out from the rest', () => {
  const go = (formulas, lines, mode = 'space') => analyze({ mode, items: lines.map((text, id) => ({ id, text })), formulas: Object.entries(formulas).map(([name, text]) => ({ id: name, name, text })), slots, values });
  const z = (r, x, y) => { const o = []; r.get(0).plot.at(x, y, values[0], o); return o[2]; };
  let r = go({ r: 'sqrt(x*x + y*y)' }, ['z = sin(r-t)', 'r = 3']); // (over the slider r)
  assert.equal(r.get(0).error, undefined); near(z(r, 3, 4), Math.sin(4.5)); assert.deepEqual([...r.get(0).deps], ['t']);
  assert.equal(r.get('r').plot, undefined); assert.equal(r.get('r').value, undefined); assert.equal(r.get(1).plot.kind, 'implicit'); near(r.get(1).plot.g(3, 0, 1, 0), 0);
  r = go({ q: 'r + a', r: 'x^2' }, ['z = q']); near(z(r, 2, 0), 7); assert.deepEqual([...r.get(0).deps], ['a']);
  near(go({ k: '2a' }, ['z = k']).get('k').value(), 6);
  assert.match(go({ q: 'q + 1' }, ['z = q']).get('q').error, /itself/); assert.ok(go({ q: 'x +' }, ['z = q']).get(0).error); assert.ok(go({ q: '' }, ['z = q']).get(0).error);
  assert.match(go({ q: 'x = 2' }, []).get('q').error, /without/); assert.deepEqual(go({ q: 'x + b' }, ['z = q']).get('q').missing, ['b']);
  assert.deepEqual(go({}, ['c = √(x² + y²)']).get(0).formula, { name: 'c', text: '√(x² + y²)' });
  assert.equal(go({ q: 'z^2' }, ['q + 1'], 'complex').get(0).plot.kind, 'domain');
});

test('every example draws with its own variables, and says what it is', () => {
  for (const { mode, name, about, lines, formulas = {}, vars = {}, settings } of EXAMPLES) {
    assert.ok(about, name);
    const letters = ['t', ...Object.keys(vars).filter((n) => n !== 't')];
    const r = analyze({ mode, system: settings?.system, items: lines.map((text, id) => ({ id, text })), formulas: Object.entries(formulas).map(([n, text]) => ({ id: n, name: n, text })), slots: new Map(letters.map((n, i) => [n, i])), values: letters.map((n) => vars[n]?.value ?? 0) });
    for (const [id, x] of r) { assert.equal(x.error, undefined, `${name}: ${lines[id]}`); assert.deepEqual(x.missing, [], `${name}: ${lines[id]}`); }
    assert.ok([...r.values()].some((x) => x.plot), name);
    for (const [n, v] of Object.entries(vars)) assert.ok(v.min <= v.value && v.value <= v.max, `${name}: ${n}`);
  }
  for (const { id } of MODES) { const names = EXAMPLES.filter((e) => e.mode === id).map((e) => e.name); assert.equal(new Set(names).size, names.length); }
});
