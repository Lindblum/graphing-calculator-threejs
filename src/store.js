import { COORDS, analyze, evaluate, nameProblem } from './math/analyze.js';
import { MODES, STARTERS } from './examples.js';

// The app's state: one mutable object, changed only through `update`, which works out what each line is
// again if need be and tells React and the engine. A variable's value also moves as it plays:
// that's `live`, for the engine and for the boxes showing it, without React.

const KEY = 'calculator-threejs.graph';
export const COLORS = ['#3d8bff', '#ff5a5f', '#1fb886', '#f29d1d', '#a66bff', '#10b5cf', '#f062a7', '#8aa81c'];
const TAU = 2 * Math.PI;
let ids = 1;
export const newId = () => ids++;

const freshMode = (mode) => ({
  items: STARTERS[mode].map((text, i) => ({ id: newId(), text, color: COLORS[i % COLORS.length], hidden: false })),
  formulas: [], // variables worked out from the rest: { id, name, text }
  view: null, // 2D: { cx, cy, sx, sy }, null till moved
  box: { x: [-5, 5], y: [-5, 5], z: mode === 'complex' ? [0, 5] : [-5, 5] },
  domain: { u: [0, TAU], v: [0, TAU], theta: [0, TAU], phi: [0, Math.PI] },
  system: 'spherical',
  height: 'flat',
});
const freshTime = () => ({ id: newId(), name: 't', value: 0, min: 0, max: 10, step: 0, playing: false, speed: 1, loop: 'loop' });
const fresh = () => ({ mode: 'planar', modes: Object.fromEntries(MODES.map((m) => [m.id, freshMode(m.id)])), vars: [freshTime(), { ...newVariable('a'), value: 2, min: 0, max: 5 }] });

export function newVariable(name) {
  return { id: newId(), name, value: 1, min: -5, max: 5, step: 0, playing: false, speed: 1, loop: 'bounce' };
}

/** Anything saved or shared, made safe: what isn't as it should be takes its default. */
function restore(raw) {
  const s = fresh();
  if (!raw || typeof raw !== 'object') return s;
  const number = (v, d) => (Number.isFinite(v) ? v : d);
  const range = (v, d) => (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) && v[0] < v[1] ? [v[0], v[1]] : d);
  if (MODES.some((m) => m.id === raw.mode)) s.mode = raw.mode;
  for (const { id } of MODES) {
    const from = raw.modes?.[id];
    if (!from) continue;
    const to = s.modes[id];
    if (Array.isArray(from.items)) {
      to.items = from.items.slice(0, 200).filter((x) => typeof x?.text === 'string').map((x, i) => ({
        id: newId(), text: x.text.slice(0, 2000), hidden: !!x.hidden, color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : COLORS[i % COLORS.length],
      }));
    }
    if (Array.isArray(from.formulas)) {
      for (const x of from.formulas.slice(0, 100)) {
        if (typeof x?.name === 'string' && typeof x.text === 'string' && !nameProblem(x.name, [...COORDS[id], ...to.formulas.map((f) => f.name)])) to.formulas.push({ id: newId(), name: x.name, text: x.text.slice(0, 2000) });
      }
    }
    const v = from.view;
    if (v && [v.cx, v.cy, v.sx, v.sy].every(Number.isFinite) && v.sx > 0 && v.sy > 0) to.view = { cx: v.cx, cy: v.cy, sx: v.sx, sy: v.sy };
    for (const k of Object.keys(to.box)) to.box[k] = range(from.box?.[k], to.box[k]);
    for (const k of Object.keys(to.domain)) to.domain[k] = range(from.domain?.[k], to.domain[k]);
    if (from.system === 'cylindrical') to.system = 'cylindrical';
    if (['abs', 're', 'im'].includes(from.height)) to.height = from.height;
  }
  if (Array.isArray(raw.vars)) {
    const vars = [];
    for (const x of raw.vars.slice(0, 100)) {
      const time = x?.name === 't';
      if (typeof x?.name !== 'string' || (!time && nameProblem(x.name)) || vars.some((q) => q.name === x.name)) continue;
      const d = time ? freshTime() : newVariable(x.name);
      const [min, max] = range([x.min, x.max], [d.min, d.max]);
      vars.push({
        ...d, min, max, value: Math.min(max, Math.max(min, number(x.value, d.value))), step: Math.max(0, number(x.step, 0)),
        speed: Math.min(100, Math.max(0.01, number(x.speed, 1))), playing: !!x.playing, loop: ['loop', 'bounce', 'once'].includes(x.loop) ? x.loop : d.loop,
      });
    }
    const t = vars.findIndex((x) => x.name === 't');
    s.vars = [t < 0 ? freshTime() : vars.splice(t, 1)[0], ...vars];
  }
  return s;
}

const encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(s)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (h) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(h.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));

function load() {
  const shared = /^#g=([\w-]+)$/.exec(location.hash);
  if (shared) {
    // (once: from here on it's this browser's own graph, and a reload mustn't undo its changes)
    history.replaceState(null, '', location.pathname + location.search);
    try { return restore(decode(shared[1])); } catch { /* (a broken link: what was here before) */ }
  }
  try { return restore(JSON.parse(localStorage.getItem(KEY))); } catch { return fresh(); }
}

export let state = load();
export const values = new Float64Array(128);
export let results = new Map();
let version = 0;
let analyzed = '';
const listeners = new Set();
const liveListeners = new Set();

export const current = () => state.modes[state.mode];
export const time = () => state.vars[0];

function derive() {
  state.vars.forEach((v, i) => { values[i] = v.value; });
  const { items, formulas, system } = current();
  const key = JSON.stringify([state.mode, system, items.map((x) => [x.id, x.text]), formulas, state.vars.map((v) => v.name)]);
  if (key === analyzed) { for (const r of results.values()) r.check?.(); return; } // (a slider can make a sum too long)
  analyzed = key;
  results = analyze({ mode: state.mode, system, items, formulas, slots: new Map(state.vars.map((v, i) => [v.name, i])), values });
}
derive();

let saving = 0;
export function save() {
  clearTimeout(saving);
  saving = setTimeout(saveNow, 400);
}
function saveNow() {
  clearTimeout(saving);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* (storage blocked: it's forgotten) */ }
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', saveNow);

export function update(change) {
  change(state);
  derive();
  version++;
  save();
  for (const fn of [...listeners]) fn();
  live();
}
/** The variables' values, or the 2D view, moved by themselves: nothing else changed. */
export function live() {
  state.vars.forEach((v, i) => { values[i] = v.value; });
  for (const fn of [...liveListeners]) fn();
}
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const subscribeLive = (fn) => { liveListeners.add(fn); return () => liveListeners.delete(fn); };
export const getVersion = () => version;

/** Why `name` can't be a new variable's in this graph type, or null. */
export function newNameProblem(name) {
  if (COORDS[state.mode].includes(name)) return `${name} already means something in this graph type`;
  return nameProblem(name, [...state.vars, ...current().formulas].map((v) => v.name));
}
/** A variable worked out from `text`, in this graph type: its id. */
export function addFormula(name, text = '', instead = null) {
  const f = { id: newId(), name, text };
  update(() => { const m = current(); m.formulas.push(f); if (instead) m.items = m.items.filter((x) => x !== instead); });
  return f.id;
}

/** An empty equation put in at `at` in the list: its id. */
export function addLine(at) {
  const m = current();
  const used = m.items.map((x) => x.color);
  const item = { id: newId(), text: '', color: COLORS.find((c) => !used.includes(c)) ?? COLORS[m.items.length % COLORS.length], hidden: false };
  update(() => { m.items.splice(at, 0, item); });
  return item.id;
}

export function loadExample(example) {
  update((s) => {
    const m = freshMode(example.mode);
    m.items = example.lines.map((text, i) => ({ id: newId(), text, color: COLORS[i % COLORS.length], hidden: false }));
    m.formulas = Object.entries(example.formulas ?? {}).map(([name, text]) => ({ id: newId(), name, text }));
    Object.assign(m, example.settings);
    m.box = { ...freshMode(example.mode).box, ...example.settings?.box };
    m.domain = { ...freshMode(example.mode).domain, ...example.settings?.domain };
    s.mode = example.mode;
    s.modes[example.mode] = m;
    for (const v of s.vars) v.playing = false;
    for (const [name, v] of Object.entries(example.vars ?? {})) {
      const old = s.vars.find((x) => x.name === name);
      const { id, name: _, value, ...plain } = name === 't' ? freshTime() : newVariable(name);
      if (old) Object.assign(old, plain, v);
      else s.vars.push({ ...newVariable(name), ...v });
    }
  });
}
export const shareLink = () => `${location.origin}${location.pathname}#g=${encode(state)}`;
export { evaluate, nameProblem };
