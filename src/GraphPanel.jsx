import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { EXAMPLES, MODES, TIME_ENDS, variantsOf } from './examples.js';
import { IconButton, NumberBox, RangeBoxes, pretty } from './fields.jsx';
import Icon from './Icon.jsx';
import { tidy } from './keyboard.js';
import { complexText } from './plot/Engine.js';
import { format } from './plot/sample.js';
import { playTick } from './sound.js';
import { addFormula, addLine as insertLine, current, live, loadExample, nameProblem, newNameProblem, newVariable, results, save, state, subscribeLive, update } from './store.js';

const LETTERS = { theta: 'θ', phi: 'φ', rho: 'ρ', tau: 'τ' };
const shownName = (n) => LETTERS[n] ?? n;

/** What can be typed, in Add Equation's tooltip. */
const HELP = {
  planar: 'y = x², x = y², x² + y² = 4, y < sin x, a point (1, 2), or a curve (cos u, sin u).',
  space: 'z = x y, x² + y² + z² = 9, a curve (cos u, sin u, u/3), or a surface in u and v.',
  polar: 'r = 1 + cos θ, r < 2, θ = π/4, or a point (r, θ).',
  space_polar: { spherical: 'r = f(θ, φ): θ turns around the z axis, φ leans down from it. Or φ = π/4.', cylindrical: 'z = f(r, θ), or r = f(θ, z).' },
  complex: 'A function of z, coloured by angle (hue) and size (brightness). Also |z| = 1, a curve e^(i u), or a number like 1 + 2i.',
};

const FORMULA_HINTS = { planar: 'x² + 1', space: '√(x² + y²)', polar: 'sin(3θ)', space_polar: 'sin(3θ)', complex: 'z² + 1' };

function Line({ item, index, focus, setFocus, showVariables }) {
  const result = results.get(item.id) ?? {};
  const remove = () => update(() => {
    const m = current();
    const before = m.items[index - 1] ?? m.items[1];
    m.items = m.items.filter((x) => x !== item);
    if (before) setFocus(before.id);
  });
  return (
    <li className="line">
      <div className="line-row">
        <label className={`swatch ${result.plot?.kind === 'domain' ? 'hues' : ''}`} title="Color" style={{ '--c': item.color, opacity: item.hidden ? 0.35 : 1 }}>
          <input type="color" aria-label={`Color of equation ${index + 1}`} value={item.color} onChange={(e) => update(() => { item.color = e.target.value; })} />
        </label>
        <Maths
          item={item}
          label={`Equation ${index + 1}`}
          hint={MODES.find((m) => m.id === state.mode).hint}
          focus={focus}
          setFocus={setFocus}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); addLine(index + 1, setFocus); }
            else if (e.key === 'Backspace' && !item.text && current().items.length > 1) { e.preventDefault(); remove(); }
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const to = current().items[index + (e.key === 'ArrowDown' ? 1 : -1)]; if (to) { e.preventDefault(); setFocus(to.id); } }
          }}
        />
        <IconButton icon={item.hidden ? 'hidden' : 'shown'} label={item.hidden ? 'Show' : 'Hide'} pressed={!item.hidden} onClick={() => update(() => { item.hidden = !item.hidden; })} />
        <IconButton icon="trash" label="Delete equation" onClick={remove} />
      </div>
      <Notes result={result} showVariables={showVariables} />
      {result.formula && result.missing.includes(result.formula.name) && (
        <p className="line-note add">Or<button type="button" title="Moves it to Variables, for the other equations to use" onClick={() => { addFormula(result.formula.name, result.formula.text, item); showVariables(); }}>Calculate {shownName(result.formula.name)} from This</button></p>
      )}
    </li>
  );
}

/** A box for an equation or a formula, its symbols put in for their names. */
function Maths({ item, label, hint, focus, setFocus, ...rest }) {
  const input = useRef(null);
  const caret = useRef(null);
  useEffect(() => { if (focus === item.id) { input.current.focus(); setFocus(null); } }, [focus, item.id, setFocus]);
  useEffect(() => { if (caret.current !== null) { input.current.setSelectionRange(caret.current, caret.current); caret.current = null; } });
  return (
    <input
      ref={input}
      className="formula"
      type="text"
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      aria-label={label}
      aria-invalid={!!results.get(item.id)?.error}
      placeholder={hint}
      value={item.text}
      onChange={(e) => {
        const { value, selectionStart } = e.target;
        const text = tidy(value);
        if (text !== value) caret.current = tidy(value.slice(0, selectionStart)).length;
        update(() => { item.text = text; });
      }}
      {...rest}
    />
  );
}

/** What's wrong with what's typed, the sliders it could have, or its value. */
function Notes({ result, showVariables }) {
  const addVariables = (names) => {
    update((s) => { for (const n of names) if (!s.vars.some((v) => v.name === n)) s.vars.push(newVariable(n)); });
    showVariables();
  };
  const addable = (result.missing ?? []).filter((n) => !nameProblem(n));
  const bad = (result.missing ?? []).filter((n) => nameProblem(n));
  return (
    <>
      {result.error && <p className="line-note error">{result.error}</p>}
      {bad.length > 0 && <p className="line-note error">{bad.map(shownName).join(', ')} can't be used in this graph type</p>}
      {addable.length > 0 && (
        <p className="line-note add">Add a slider for{addable.map((n) => <button type="button" key={n} onClick={() => addVariables([n])}>{shownName(n)}</button>)}{addable.length > 1 && <button type="button" onClick={() => addVariables(addable)}>All</button>}</p>
      )}
      {result.value && <Value of={result.value} />}
    </>
  );
}

/** A variable worked out from the rest: name = what's typed. */
function Formula({ item, focus, setFocus, showVariables }) {
  const name = shownName(item.name);
  const result = results.get(item.id) ?? {};
  return (
    <li className="variable" aria-label={`Variable ${name}`}>
      <div className="variable-row">
        <span className="variable-name"><b>{name}</b> =</span>
        <Maths item={item} label={`${name}'s formula`} hint={FORMULA_HINTS[state.mode]} focus={focus} setFocus={setFocus} />
        <IconButton icon="trash" label={`Delete ${name}`} onClick={() => update(() => { const m = current(); m.formulas = m.formulas.filter((x) => x !== item); })} />
      </div>
      <Notes result={item.text.trim() ? result : {}} showVariables={showVariables} />
    </li>
  );
}

function Value({ of }) {
  const text = useSyncExternalStore(subscribeLive, () => {
    const v = of();
    const f = (x) => format(x, 10 ** (Math.floor(Math.log10(Math.abs(x) || 1)) - 7));
    // (what's only rounding, e.g. the imaginary part of e^(iπ), is 0)
    if (Array.isArray(v)) { const size = Math.max(Math.abs(v[0]), Math.abs(v[1])) * 1e-12; return complexText(...v.map((x) => (Math.abs(x) < size ? 0 : x)), f); }
    return f(v);
  });
  return <p className="line-note">= {text}</p>;
}

const addLine = (at, setFocus) => setFocus(insertLine(at));

function Variable({ v }) {
  const value = useSyncExternalStore(subscribeLive, () => v.value);
  const time = v.name === 't';
  const name = shownName(v.name);
  const setValue = (x) => { v.value = Math.min(v.max, Math.max(v.min, x)); live(); save(); };
  const setBound = (k) => (x) => update(() => { v[k] = x; v.value = Math.min(v.max, Math.max(v.min, v.value)); });
  return (
    <li className="variable" aria-label={time ? 'Time' : `Variable ${name}`}>
      <div className="variable-row">
        <IconButton icon={v.playing ? 'pause' : 'play'} label={`${v.playing ? 'Pause' : 'Play'} ${time ? 'time' : name}`} pressed={v.playing} onClick={() => update(() => {
          v.playing = !v.playing;
          if (v.playing && v.loop === 'once' && v.value >= v.max) v.value = v.min;
        })} />
        <span className="variable-name"><b>{name}</b> =</span>
        <NumberBox className="value" label={`${name}'s value`} value={value} step={v.step || (v.max - v.min) / 100} check={(x) => (x < v.min || x > v.max ? `From ${pretty(v.min)} to ${pretty(v.max)}` : null)} onChange={setValue} />
        {time ? (
          <>
            <span className="tag">Speed</span>
            <NumberBox className="step" label="Speed: units of t a second" value={v.speed} step={0.25} check={(x) => (x > 0 && x <= 100 ? null : 'More than 0, up to 100')} onChange={(x) => update(() => { v.speed = x; })} />
          </>
        ) : (
          <>
            <span className="tag">Step</span>
            <NumberBox className="step" label={`${name}'s step`} blank="None" value={v.step} check={(x) => (x < 0 || x > v.max - v.min ? 'From 0 to the range\'s length' : null)} onChange={(x) => update(() => { v.step = x; })} />
            <IconButton icon="trash" label={`Delete ${name}`} onClick={() => update((s) => { s.vars = s.vars.filter((x) => x !== v); })} />
          </>
        )}
      </div>
      <div className="slide-row">
        <NumberBox className="bound" label={`${name}'s minimum`} value={v.min} check={(x) => (x < v.max ? null : 'Must be less than the maximum')} onChange={setBound('min')} />
        <input type="range" aria-label={name} min={v.min} max={v.max} step={v.step || 'any'} value={value} onChange={(e) => setValue(Number(e.target.value))} />
        <NumberBox className="bound" label={`${name}'s maximum`} value={v.max} check={(x) => (x > v.min ? null : 'Must be more than the minimum')} onChange={setBound('max')} />
      </div>
    </li>
  );
}

/** A button that opens what's beneath it, as Options' dropdowns do. */
function Dropdown({ icon, name, value, open, onToggle, children }) {
  return (
    <>
      <button type="button" className="menu-btn" aria-expanded={open} onClick={onToggle}>
        {icon && <Icon name={icon} />}
        <span className="label"><span className="name">{value ? `${name}:` : name}</span>{value && <span className="value">{value}</span>}</span>
        <Icon name={open ? 'dropdownOpen' : 'dropdown'} />
      </button>
      {open && children}
    </>
  );
}

/** A part of the panel, its controls indented beneath its button. */
const Group = ({ children, ...dropdown }) => <Dropdown {...dropdown}><div className="menu-group">{children}</div></Dropdown>;

/** A dropdown's choices: [value, label, tooltip] each. */
function Options({ label, value, options, onPick }) {
  return (
    <div className="menu-options" role="listbox" aria-label={label}>
      {options.map(([id, text, title = text, icon]) => (
        <button type="button" role="option" key={String(id)} aria-selected={id === value} className={`menu-option${id === value ? ' selected' : ''}`} title={title} onClick={() => onPick(id)}>
          {icon && <Icon name={icon} />}
          <span className="option-label">{text}</span>
          {id === value && <Icon name="check" />}
        </button>
      ))}
    </div>
  );
}

/** A name, and the two kinds: a slider, or a formula. */
function AddVariable({ setFocus }) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState(null);
  const suggestion = [...'abcdhkmnpq'].find((n) => !newNameProblem(n)) ?? 'a_1';
  const add = (kind) => (e) => {
    e.preventDefault();
    const n = (name.trim() || suggestion).replace(/ρ/g, 'rho').replace(/τ/g, 'tau');
    const wrong = newNameProblem(n) ?? (kind === 'slider' && state.vars.length >= 100 ? 'That\'s as many as there can be' : null);
    setProblem(wrong);
    if (wrong) return;
    if (kind === 'formula') setFocus(addFormula(n)); else update((s) => { s.vars.push(newVariable(n)); });
    setName('');
  };
  return (
    <form onSubmit={add('slider')}>
      <div className="add-row">
        <input type="text" className="number name" aria-label="New variable's name" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={suggestion} value={name} aria-invalid={!!problem} onChange={(e) => { setName(e.target.value); setProblem(null); }} />
        <button type="submit" className="menu-btn" title="A variable with a slider over a range"><Icon name="plus" /><span className="label">Add Slider</span></button>
        <button type="button" className="menu-btn" title={`A variable calculated from others, such as r = ${FORMULA_HINTS[state.mode]}, for the equations to use`} onClick={add('formula')}><Icon name="plus" /><span className="label">Add Formula</span></button>
      </div>
      {problem && <p className="line-note error">{problem}</p>}
    </form>
  );
}

/** 2D: the ranges follow the view as it's dragged and zoomed. */
function ViewRanges({ engine }) {
  const shown = useSyncExternalStore(subscribeLive, () => JSON.stringify(engine.ranges()));
  const r = JSON.parse(shown);
  const names = state.mode === 'complex' ? ['Re', 'Im'] : ['x', 'y'];
  return ['x', 'y'].map((a, i) => <RangeBoxes key={a} name={names[i]} value={r[a]} onChange={(v) => engine.setRange(a, v)} />);
}

function Ranges({ engine }) {
  const m = current();
  useSyncExternalStore(subscribeLive, () => JSON.stringify(current().box)); // (Shift + scroll zooms them)
  const { mode } = state;
  const text = [...m.items, ...m.formulas].map((i) => i.text).join(' ');
  const uses = (re) => re.test(text);
  const polar = mode === 'polar' || (mode === 'space_polar');
  const params = [polar && 'theta', mode === 'space_polar' && m.system === 'spherical' && 'phi', uses(/(?<![A-Za-z])u(?![a-z])/) && 'u', mode.startsWith('space') && uses(/(?<![A-Za-z])v(?![a-z])/) && 'v'].filter(Boolean);
  const names = mode === 'complex' ? { x: 'Re', y: 'Im', z: { abs: '|w|', re: 'Re w', im: 'Im w' }[m.height] } : { x: 'x', y: 'y', z: 'z' };
  return (
    <div className="ranges">
      {engine?.solid ? ['x', 'y', 'z'].map((a) => <RangeBoxes key={a} name={names[a]} value={m.box[a]} onChange={(v) => update(() => { m.box[a] = v; })} />) : engine && <ViewRanges engine={engine} />}
      {params.map((p) => <RangeBoxes key={p} name={shownName(p)} value={m.domain[p]} onChange={(v) => update(() => { m.domain[p] = v; })} />)}
    </div>
  );
}

/**
 * `menu`, `setMenu`: the dropdown that's open (the page's: 3D: SBS draws the panel twice): 'type', 'variant', 'end', 'examples',
 * 'examples:<type>' for one of the types in Examples, or null. `groups`, `setGroups`: the parts open (menu.js's GRAPH_GROUPS).
 */
export default function GraphPanel({ engine, menu, setMenu, groups, setGroups }) {
  const [focus, setFocus] = useState(null);
  useEffect(() => { if (engine) engine.onStop = () => update(() => {}); }, [engine]);
  const m = current();
  const { mode, vars: [time] } = state;
  const help = HELP[mode].spherical ? HELP[mode][m.system] : HELP[mode];
  const variants = variantsOf(mode);
  const examples = Boolean(menu?.startsWith('examples'));
  const toggle = (id, closed = null) => () => setMenu(menu === id ? closed : id);
  const group = (id) => ({ open: groups.includes(id), onToggle: () => setGroups(groups.includes(id) ? groups.filter((x) => x !== id) : [...groups, id]) });
  const showVariables = () => { if (!groups.includes('variables')) setGroups([...groups, 'variables']); };
  const change = (k) => (v) => update(() => { m[k] = v; });
  return (
    // (every press ticks, as the menus' do: here, as these don't go through App's onSelect)
    <div className="graph-panel" onClickCapture={(e) => { if (e.target.closest('button, .swatch')) playTick(); }}>
      <Dropdown icon="calculator" name="Graph Type" value={MODES.find((x) => x.id === mode).label} open={menu === 'type'} onToggle={toggle('type')}>
        <Options label="Graph Type" value={mode} options={MODES.map((x) => [x.id, x.label])} onPick={(id) => { update((s) => { s.mode = id; }); setMenu(null); }} />
      </Dropdown>
      {variants && (
        <Dropdown icon="surface" name="Graph Variant" value={variants.options.find(([id]) => id === m[variants.key])[1]} open={menu === 'variant'} onToggle={toggle('variant')}>
          <Options label="Graph Variant" value={m[variants.key]} options={variants.options} onPick={(id) => { change(variants.key)(id); setMenu(null); }} />
        </Dropdown>
      )}
      <Group icon="ranges" name="Ranges" {...group('ranges')}>
        <Ranges engine={engine} />
        <div className="add-row">
          <button type="button" className="menu-btn" onClick={() => engine?.resetView()}><Icon name="home" /><span className="label">Reset View</span></button>
          {engine && !engine.solid && <button type="button" className="menu-btn" title="A unit as long along both axes" onClick={() => engine.equalAxes()}><Icon name="equal" /><span className="label">Equal Axes</span></button>}
        </div>
      </Group>
      <Group icon="equations" name="Equations" {...group('equations')}>
        <ul className="lines">
          {m.items.map((item, i) => <Line key={item.id} item={item} index={i} focus={focus} setFocus={setFocus} showVariables={showVariables} />)}
        </ul>
        <div className="add-row">
          <button type="button" className="menu-btn" title={help} onClick={() => addLine(m.items.length, setFocus)}><Icon name="plus" /><span className="label">Add Equation</span></button>
          <button type="button" className="menu-btn" aria-expanded={examples} onClick={() => setMenu(examples ? null : `examples:${mode}`)}><Icon name="bulb" /><span className="label">Examples</span><Icon name={examples ? 'chevronUp' : 'chevronDown'} /></button>
        </div>
        {examples && (
          <div className="menu-group">
            {MODES.map((x) => (
              <Dropdown key={x.id} name={x.label} open={menu === `examples:${x.id}`} onToggle={toggle(`examples:${x.id}`, 'examples')}>
                <Options label={`${x.label} examples`} options={EXAMPLES.filter((e) => e.mode === x.id).map((e) => [e.name, e.name, `${e.about}\n\n${[...Object.entries(e.formulas ?? {}).map(([n, text]) => `${n} = ${text}`), ...e.lines].join('\n')}`])} onPick={(name) => { loadExample(EXAMPLES.find((e) => e.mode === x.id && e.name === name)); setMenu(null); }} />
              </Dropdown>
            ))}
            <p className="note">An example replaces the equations you have in its graph type.</p>
          </div>
        )}
      </Group>
      <Group icon="time" name="Time" {...group('time')}>
        <ul className="variables"><Variable v={time} /></ul>
        <Dropdown icon="timeEnd" name="At End" value={TIME_ENDS.find(([id]) => id === time.loop)[1]} open={menu === 'end'} onToggle={toggle('end')}>
          <Options label="At End" value={time.loop} options={TIME_ENDS.map(([id, label, icon]) => [id, label, undefined, icon])} onPick={(v) => { update(() => { time.loop = v; }); setMenu(null); }} />
        </Dropdown>
      </Group>
      <Group icon="variables" name="Variables" {...group('variables')}>
        <ul className="variables">{state.vars.slice(1).map((v) => <Variable key={v.id} v={v} />)}
          {m.formulas.map((x) => <Formula key={x.id} item={x} focus={focus} setFocus={setFocus} showVariables={showVariables} />)}</ul>
        <AddVariable key={mode} setFocus={setFocus} />
      </Group>
    </div>
  );
}
