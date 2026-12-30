import assert from 'node:assert/strict';
import test from 'node:test';
import { keyboardPanel, tidy, type } from '../src/keyboard.js';
import { parse } from '../src/math/parse.js';

const press = (keys, from = { text: '', caret: 0 }) => keys.split(' ').reduce(type, { target: { item: 1 }, ...from });

test('keys put in what they say, functions with their brackets', () => {
  assert.equal(press('y = 2 sin x + 1 ) ² − √ a').text, 'y=2sin(x+1)²-√(a)');
  assert.equal(press('p i').text, 'π');
  const t = press('( x )');
  assert.deepEqual([t.text, t.caret], ['(x)', 3]);
  assert.equal(press('shift k a').text, 'Ka');
  assert.equal(press('Σ k , 1 , 3 , k ) ∫ back').text, 'Σ(k,1,3,k)');
  assert.deepEqual(['sum(k', 'int(s', 'sum', 'mysum('].map(tidy), ['Σ(k', '∫(s', 'sum', 'mysum(']);
});

test('Backspace takes a function whole, and the caret goes where it is put', () => {
  assert.deepEqual([press('x sin back').text, press('x sin back').caret], ['x', 1]);
  assert.equal(press('1 2 3 at:1 back').text, '23');
  assert.equal(press('1 2 left 5 right 7').text, '1527');
});

test('every function key is one the parser reads', () => {
  for (const more of [false, true]) {
    const panel = keyboardPanel({ typing: { target: {}, text: '', caret: 0, more }, title: '', complex: true, item: { id: 1 } });
    const names = panel.items.flatMap((x) => x.row).filter((k) => k.key && /^(key:)([a-z]{2,}2?|[√Σ∫])$/.test(k.id) && !/^key:(left|right|clear|shift|more|space|back)$/.test(k.id));
    assert.ok(names.length > 14);
    for (const { id } of names) {
      const n = id.slice(4);
      const args = { min: 'x,x', max: 'x,x', mod: 'x,x', atan2: 'x,x', if: 'x<1,x,x', 'Σ': 'k,1,3,k', '∫': 's,0,x,s,0.1' }[n] ?? 'x';
      assert.doesNotThrow(() => parse(`${n}(${args})`, { known: new Set(['x']), complex: true }), n);
    }
  }
});
