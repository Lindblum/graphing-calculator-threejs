import { useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { evaluate } from './store.js';

/** A number for a box: whole parts of π as such, else at most 6 digits. */
export function pretty(v) {
  for (const d of [1, 2, 3, 4, 6]) {
    const n = (v / Math.PI) * d;
    const r = Math.round(n);
    if (r && Math.abs(r) <= 48 && Math.abs(n - r) < 1e-9) return `${r < 0 ? '-' : ''}${Math.abs(r) === 1 ? '' : Math.abs(r)}π${d > 1 ? `/${d}` : ''}`;
  }
  return String(Number(v.toPrecision(6)));
}

/** A box for a number, or a sum that makes one (2π, sqrt 2). `check(v)`: what's wrong with it, or nothing. */
export function NumberBox({ value, onChange, check, label, step = 0, className = '', blank }) {
  const [text, setText] = useState(null); // while it's being typed in
  const [problem, setProblem] = useState(null);
  const before = useRef(value); // what it was as this was typed
  const commit = (raw) => {
    const v = blank !== undefined && !raw.trim() ? 0 : evaluate(raw);
    const wrong = v === null ? 'Not a number' : check?.(v);
    setProblem(wrong ?? null);
    if (wrong) return false;
    if (v !== value) onChange(v);
    return true;
  };
  const shown = blank !== undefined && !value ? '' : pretty(value);
  return (
    <input
      className={`number ${className}`}
      type="text"
      autoComplete="off"
      spellCheck={false}
      aria-label={label}
      aria-invalid={!!problem}
      title={problem ?? label}
      placeholder={blank}
      value={text ?? shown}
      onFocus={(e) => { 
        setText(shown);
        before.current = value;
        const el = e.target;
        requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); // (select() would take the focus back)
      }}
      onChange={(e) => { setText(e.target.value); before.current = value; setProblem(null); }}
      // (not if the slider has just been pressed: that comes first, and is the later word)
      onBlur={() => { if (text !== null && text !== shown && value === before.current) commit(text); setText(null); setProblem(null); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { if (commit(text ?? shown)) e.target.blur(); }
        else if (e.key === 'Escape') { setText(shown); setProblem(null); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const from = evaluate(text ?? shown) ?? value;
          const next = Number((from + (e.key === 'ArrowUp' ? 1 : -1) * (step || 1)).toPrecision(12));
          if (!check?.(next)) { onChange(next); setText(pretty(next)); setProblem(null); }
        }
      }}
    />
  );
}

/** From and to, in boxes. */
export function RangeBoxes({ name, label = name, value: [a, b], onChange }) {
  return (
    <div className="range-row">
      <NumberBox label={`${name} from`} value={a} check={(v) => (v < b ? null : `Must be less than ${pretty(b)}`)} onChange={(v) => onChange([v, b])} />
      <span className="between">≤ <b>{label}</b> ≤</span>
      <NumberBox label={`${name} to`} value={b} check={(v) => (v > a ? null : `Must be more than ${pretty(a)}`)} onChange={(v) => onChange([a, v])} />
    </div>
  );
}

export const IconButton = ({ icon, label, onClick, pressed, className = '' }) => (
  <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><Icon name={icon} /></button>
);
