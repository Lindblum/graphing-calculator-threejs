// Typing in XR: a panel of keys (plot/xrPanel.js draws it) with the letters, the numbers, the operations and the functions a graph
// can have. Its own, not the headset's keyboard (earth-threejs's Search has that): a page can't add keys to that one.
//
// `typing`: what's typed and where, or null: { target, text, caret, shift, more }
//   target: { item: an equation's id } or { variable: its id, part: 'value', 'min', 'max', 'step' or 'speed' }
import { COMPLEX_FUNCTIONS, FUNCTIONS } from './math/parse.js';

const GREEK = [[/(?<![A-Za-z])theta(?![A-Za-z0-9_])/g, 'θ'], [/(?<![A-Za-z])phi(?![A-Za-z0-9_])/g, 'φ'], [/(?<![A-Za-z])pi(?![A-Za-z0-9_])/g, 'π'], [/(?<![A-Za-z])sqrt(?=[^A-Za-z])/g, '√'], [/(?<![A-Za-z])sum(?=\()/g, 'Σ'], [/(?<![A-Za-z])int(?=\()/g, '∫'], [/<=/g, '≤'], [/>=/g, '≥']];
/** What's typed with its symbols for their names: θ for theta. */
export const tidy = (s) => GREEK.reduce((q, [from, to]) => q.replace(from, to), s);

const words = (s) => s.split(' ');
const FN = [
  ['sin cos tan √', 'asin acos atan cbrt', 'ln log log2 exp', 'abs min max mod', 'floor ceil round if'],
  ['sec csc cot sign', 'sinh cosh tanh gamma', 'asinh acosh atanh atan2', 're im arg conj', 'Σ ∫'],
].map((page) => page.map((row) => words(row).filter(Boolean)));
const LETTERS = ['q w e r t y u i o p', 'a s d f g h j k l _', 'z x c v b n m θ φ π'].map(words);
const NUMBERS = ['7 8 9 ÷ ^', '4 5 6 × ²', '1 2 3 − (', '0 . , + )', '= < > ≤ ≥'].map(words);
const TYPED = { '−': '-', '÷': '/' }; // (what a key puts in, where it isn't what it says)
const UNIT = 70; // a key's width on the panel (px)
const KEY_GAP = 8;
const SPLIT = 26; // between the functions, the letters and the numbers
const FN_W = 112;
export const KEYBOARD_WIDTH = 4 * FN_W + 15 * UNIT + 16 * KEY_GAP + 2 * SPLIT + 2 * 32;

export const PARTS = { value: 'Value', min: 'Minimum', max: 'Maximum', step: 'Step', speed: 'Speed' };
export const partsOf = (v) => ['value', 'min', 'max', v.name === 't' ? 'speed' : 'step'];

/** Why a variable's part can't be `x` (null: not a number), or null if it can (GraphPanel's boxes' rules). */
export function partProblem(v, part, x) {
  if (x === null || !Number.isFinite(x)) return 'Not a number';
  if (part === 'value') return x < v.min || x > v.max ? `Must be from ${+v.min.toPrecision(6)} to ${+v.max.toPrecision(6)}` : null;
  if (part === 'min') return x < v.max ? null : 'Must be less than the maximum';
  if (part === 'max') return x > v.min ? null : 'Must be more than the minimum';
  if (part === 'speed') return x > 0 && x <= 100 ? null : 'Must be more than 0, up to 100';
  return x < 0 || x > v.max - v.min ? "Must be from 0 to the range's length" : null;
}

const put = (t, s, back = 0) => {
  const before = tidy(t.text.slice(0, t.caret) + s.slice(0, s.length - back));
  return { ...t, text: before + s.slice(s.length - back) + t.text.slice(t.caret), caret: before.length, shift: false };
};
const isFunction = (n) => '√Σ∫'.includes(n) || Object.hasOwn(FUNCTIONS, n) || Object.hasOwn(COMPLEX_FUNCTIONS, n);

/** `typing` after a key (its id without "key:"), or the caret put somewhere ("at:3"). */
export function type(t, key) {
  const { text, caret } = t;
  const [before, after] = [text.slice(0, caret), text.slice(caret)];
  if (key.startsWith('at:')) return { ...t, caret: Math.min(text.length, Number(key.slice(3))) };
  if (key === 'left') return { ...t, caret: Math.max(0, caret - 1) };
  if (key === 'right') return { ...t, caret: Math.min(text.length, caret + 1) };
  if (key === 'clear') return { ...t, text: '', caret: 0 };
  if (key === 'shift') return { ...t, shift: !t.shift };
  if (key === 'more') return { ...t, more: !t.more };
  if (key === 'space') return put(t, ' ');
  if (key === 'back') {
    if (!before) return t;
    // (a function's name goes with its "(", and with an empty pair's ")")
    const name = /([A-Za-z]+2?|[√Σ∫])\($/.exec(before)?.[1];
    let n = 1;
    if (name) for (let i = 0; i < name.length; i++) if (isFunction(name.slice(i))) { n = name.length - i + 1; break; }
    const pair = before.endsWith('(') && after.startsWith(')');
    return { ...t, text: before.slice(0, -n) + (pair ? after.slice(1) : after), caret: caret - n };
  }
  if (isFunction(key)) return put(t, `${key}()`, 1);
  if (key === '(') return after && !/^[\s)]/.test(after) ? put(t, '(') : put(t, '()', 1);
  if (key === ')' && after.startsWith(')')) return { ...t, caret: caret + 1 };
  return put(t, TYPED[key] ?? (t.shift && /^[a-z]$/.test(key) ? key.toUpperCase() : key));
}

const key = (label, w = UNIT, more) => ({ id: `key:${label}`, label, w, key: true, ...more });

/**
 * The panel's model. `title`; `problem`: what's wrong with what's typed; `complex`: Complex's functions work; `missing`: names in
 * it that could be variables; `item`: the equation or the formula (which has a `name`), or `variable`.
 */
export function keyboardPanel({ typing, title, problem, complex, missing = [], item, variable }) {
  const { shift, more } = typing;
  const page = FN[more ? 1 : 0];
  const letters = [
    ...LETTERS.slice(0, 2).map((row) => row.map((c) => key(shift && /[a-z]/.test(c) ? c.toUpperCase() : c, UNIT, { id: `key:${c}` }))),
    LETTERS[2].map((c) => key(shift && /[a-z]/.test(c) ? c.toUpperCase() : c, UNIT, { id: `key:${c}` })),
    [key('Shift', 2 * UNIT + KEY_GAP, { id: 'key:shift', primary: shift }), key('|'), key('!'), key('Space', 4 * UNIT + 3 * KEY_GAP, { id: 'key:space' }), key('⌫', 2 * UNIT + KEY_GAP, { id: 'key:back' })],
    [key('◀', UNIT, { id: 'key:left' }), key('▶', UNIT, { id: 'key:right' }), key('Clear', 2 * UNIT + KEY_GAP, { id: 'key:clear' }),
      key(missing.length ? `Add ${missing.join(', ')}` : 'Add Slider', 3 * UNIT + 2 * KEY_GAP, { id: 'kb:add', disabled: !missing.length }),
      key('Done', 3 * UNIT + 2 * KEY_GAP, { id: 'kb:done', primary: true })],
  ];
  const functions = page.map((row) => row.map((n) => key(n, FN_W, { disabled: Object.hasOwn(COMPLEX_FUNCTIONS, n) && !complex })));
  if (more) functions[4] = [...functions[4], key('Functions', 2 * FN_W + KEY_GAP, { id: 'key:more' })];
  else functions[4] = [...functions[4].slice(0, 3), key('More', FN_W, { id: 'key:more' })];
  return {
    id: 'keyboard',
    toggle: { id: 'kb:done', icon: 'check', label: 'Done' },
    title,
    open: true,
    status: [problem || ' '],
    labels: [],
    minWidth: KEYBOARD_WIDTH,
    items: [
      item
        ? { id: 'kb:top', row: [{ id: 'kb:field', field: { text: typing.text, caret: typing.caret } }, ...(item.name ? [] : [{ id: `line:${item.id}`, icon: item.hidden ? 'hidden' : 'shown', w: UNIT }]), { id: 'kb:remove', icon: 'trash', w: UNIT }], gap: KEY_GAP }
        : { id: 'kb:top', row: [{ id: 'kb:field', field: { text: typing.text, caret: typing.caret } }, ...partsOf(variable).map((p) => key(PARTS[p], 170, { id: `kb:part:${p}`, primary: p === typing.target.part }))], gap: KEY_GAP },
      ...letters.map((row, i) => ({ id: `kb:row${i}`, gap: KEY_GAP, row: [...functions[i], { split: SPLIT - KEY_GAP }, ...row, { split: SPLIT - KEY_GAP }, ...NUMBERS[i].map((c) => key(c))] })),
    ],
  };
}
