// The page: the graph (plot/Engine.js) filling the window, the panels (Hud.jsx: Options from menu.js, Performance and View in
// the top-left corner, Graph in the top-right one), the Header Label. The settings are kept by settings.js,
// the graph by store.js. In XR (plot/xr.js) the same menus are drawn on panels of their own.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getLastInput, subscribeLastInput, watchXRInput } from './controlsGuide.js';
import { EXAMPLES, MODES, variantsOf } from './examples.js';
import CameraPanel from './eye/CameraPanel.jsx';
import HeadGuide from './eye/HeadGuide.jsx';
import { ALLOW_CAMERAS } from './eye/options.js';
import { useCameraTracking } from './eye/useCameraTracking.js';
import { choosePad, useGamepads } from './gamepads.js';
import GraphPanel from './GraphPanel.jsx';
import { gyroName, gyroSupported, requestGyro, restoreGyro, subscribeGyro } from './gyro.js';
import { headerIcons } from './headerLabel.js';
import Hud, { useMenuKeys } from './Hud.jsx';
import Icon from './Icon.jsx';
import {
  DROPDOWNS, GRAPH_GROUPS, GRAPH_TOGGLE, GROUPS, MENU_TOGGLE, PICK_PREFIX, SCREEN_STEREO_VIEWS, SLIDERS, TOGGLES, VIEW_ICONS, VIEW_TOGGLE, XR_VIEWS,
  availableViews, graphMenu, labelSets, menuItems, menuNav, optionsPanel, parseSlide, parseSlideEnd, pickedChoice, snapToSlider, viewPanel,
} from './menu.js';
import { PERFORMANCE_TOGGLE, getPerf, performancePanel, setPerf, subscribePerf, watchPerf } from './perf.js';
import { Engine } from './plot/Engine.js';
import { keyboardPanel, partProblem, type } from './keyboard.js';
import { loadSettings, saveSettings } from './settings.js';
import { initSound, playTick, setVolume } from './sound.js';
import * as store from './store.js';
import { useTheme } from './useTheme.js';
import { useViewKeys } from './viewKeys.js';

const APP = 'calculator-threejs';
const HEADSET = /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent);
const PHONE = !HEADSET && /Android|iPhone/i.test(navigator.userAgent);
/** `id` added to the list, or taken out if there; added, it closes the others at its level. */
const toggleAlone = (id, siblings) => (list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list.filter((x) => !siblings.includes(x)), id]);

/** What WebXR offers here: { vr, ar }. */
function useXRSupport() {
  const [offers, setOffers] = useState({ vr: false, ar: false });
  useEffect(() => {
    if (!navigator.xr) return;
    const asks = (mode) => navigator.xr.isSessionSupported(mode).catch(() => false);
    Promise.all([asks('immersive-vr'), asks('immersive-ar')]).then(([vr, ar]) => setOffers({ vr, ar }));
  }, []);
  return offers;
}

export default function App() {
  useSyncExternalStore(store.subscribe, store.getVersion);
  const host = useRef(null);
  const [engine, setEngine] = useState(null);
  const [failed, setFailed] = useState(false);
  const [settings, setSettings] = useState(loadSettings);
  const [theme, setTheme] = useTheme(APP);
  const [open, setOpen] = useState(true); // (Options, as the page starts: threejs-ui)
  const [xrGraph, setXRGraph] = useState(false);
  const [perfOpen, setPerfOpen] = useState(false);
  const [groups, setGroups] = useState([]);
  const [dropdowns, setDropdowns] = useState([]);
  const [typing, setTyping] = useState(null); // (the XR keyboard's: keyboard.js)
  const [graphDropdown, setGraphDropdown] = useState(null); // (the windowed Graph panel's)
  const [textSizeDrag, setTextSizeDrag] = useState(null);
  const [said, setSaid] = useState('');
  const [inXR, setInXR] = useState(false);
  const [problem, setProblem] = useState(null);
  const [gyroStatus, setGyroStatus] = useState(null);
  const gyro = useSyncExternalStore(subscribeGyro, gyroName);
  const input = useSyncExternalStore(subscribeLastInput, getLastInput);
  const pads = useGamepads();
  const offers = useXRSupport();
  const tracking = useCameraTracking({ app: APP, settings, inXR });
  const set = useCallback((patch) => setSettings((s) => ({ ...s, ...patch })), []);

  useEffect(() => {
    let e;
    try { e = new Engine(host.current, settings); } catch (err) { console.error(err); setFailed(true); return undefined; }
    if (import.meta.env.DEV) Object.assign(window, { engine: e, store }); // (to try things from the console)
    let unwatch;
    e.onEvent = (type) => {
      if (type === 'xrStart') { setInXR(true); setOpen(false); setXRGraph(false); setProblem(null); unwatch = watchXRInput(e.xr.session); }
      else if (type === 'xrEnd') { setInXR(false); setTyping(null); unwatch?.(); }
      else if (type === 'xrMenu') selectRef.current('xr:menu');
      else if (type === 'orbit') setSettings((s) => ({ ...s, orbit: s.orbit === 'object' ? 'user' : 'object' }));
    };
    setEngine(e);
    return () => { unwatch?.(); e.dispose(); };
    // (made once; its settings follow below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { headTracking, headTurning } = tracking;
  const gyroOn = Boolean(gyro) && settings.gyroTurning && !inXR;
  useEffect(() => {
    engine?.setOptions({ ...settings, headTracking, headTurning, gyroOn });
  }, [engine, settings, headTracking, headTurning, gyroOn]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => engine?.setHome(tracking.home), [engine, tracking.home]);
  useEffect(() => { if (engine) engine.headSource = () => tracking.tracker.latest; }, [engine, tracking.tracker]);
  useEffect(() => { if (engine) engine.resting = tracking.open; }, [engine, tracking.open]);
  useEffect(() => { choosePad(settings.gamepad); }, [settings.gamepad]);
  useEffect(() => document.documentElement.style.setProperty('--text-scale', settings.textSize), [settings.textSize]);
  useEffect(() => { menuNav.open = open && !inXR; }, [open, inXR]);
  useEffect(() => initSound(), []);
  useEffect(() => setVolume(settings.volume), [settings.volume]);
  useEffect(() => { restoreGyro(); }, []);
  useEffect(() => { watchPerf(perfOpen); return () => watchPerf(false); }, [perfOpen]);
  useEffect(() => setPerf({ vsync: settings.vsync }), [settings.vsync]);
  useEffect(() => {
    if (!said) return undefined;
    const id = setTimeout(() => setSaid(''), 2200);
    return () => clearTimeout(id);
  }, [said]);

  // the graph is in the window's middle (in 3D: SBS, of each eye's half), as large as fits between Options and Graph: the
  // same whether they're open or closed, so toggling them never moves it (`widths`: theirs, when last open)
  const widths = useRef({ options: 0, graph: 0 });
  const sbs = SCREEN_STEREO_VIEWS.includes(settings.view) && !inXR ? (settings.view === 'sbs' ? 'half' : 'full') : null;
  const { graphOpen } = settings;
  useLayoutEffect(() => {
    const stack = document.querySelector('.hud-stack');
    if (!engine || !stack) return undefined;
    if (inXR) { engine.setInset(0, 0, 0); return undefined; } // (there the graph has a page of its own)
    const measure = () => {
      const { w } = engine.size;
      if (matchMedia('(max-width: 700px)').matches && !sbs) { // (styles.css: along the bottom)
        engine.setInset(0, Math.round(window.innerHeight / 2) + 8, 0); // (they take up to half of it)
        return;
      }
      const k = sbs === 'half' ? 2 : 1;
      for (const id of ['options', 'graph']) {
        const panel = stack.querySelector(`.hud[data-panel='${id}']:not(.collapsed)`);
        if (panel) widths.current[id] = panel.getBoundingClientRect().width;
      }
      const { options, graph } = widths.current;
      // (Graph closed since the page opened: its width in styles.css)
      const side = Math.round(k * ((options + (graph || 404 * settings.textSize)) / 2 + 12) + 6);
      // (too little left between them: under both)
      if (w - 2 * side >= 300) engine.setInset(side, 0, side); else engine.setInset(0, 0, 0);
    };
    const seen = new ResizeObserver(measure);
    for (const el of [stack, ...stack.children]) seen.observe(el);
    seen.observe(host.current);
    measure();
    return () => seen.disconnect();
  }, [engine, open, graphOpen, perfOpen, sbs, inXR, settings.textSize]);

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(store.shareLink()); setSaid('Link copied'); } catch { setSaid("The browser didn't allow copying"); }
  };
  const download = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const saveImage = async () => download(await engine.image(), `graph-${store.state.mode}.png`);
  const save3D = async () => {
    try {
      const blob = await engine.model();
      if (blob) download(blob, `graph-${store.state.mode}.glb`); else setSaid("There's nothing in the graph to save");
    } catch (e) { console.error(e); setSaid("The 3D model couldn't be made"); }
  };

  // --- the menus ---
  const { cameras, cameraError } = tracking;
  const views = useMemo(() => availableViews({ headset: HEADSET, phone: PHONE, ...offers }), [offers]);
  const xrView = views.find((v) => XR_VIEWS.includes(v));
  const solid = Boolean(engine?.solid);
  const { mode } = store.state;
  const surfaces = hasSurfaces();
  const env = useMemo(() => ({ solid, mode, surfaces, views, inXR, input, gamepads: pads, gyro: { supported: gyroSupported(), name: gyro, status: gyroStatus }, cameras, cameraError }), [solid, mode, surfaces, views, inXR, input, pads, gyro, gyroStatus, cameras, cameraError]);
  const sizes = useMemo(() => labelSets({ views }), [views]);
  const shownView = inXR ? engine.xr.kind : settings.view;
  const items = open ? menuItems({ ...settings, theme, view: shownView, textSize: textSizeDrag ?? settings.textSize, groups, dropdowns }, env) : [];
  const options = optionsPanel({ open, items, ...sizes });
  const graphXR = inXR ? graphMenu({ open: xrGraph, graph: store.state, dropdowns, groups: settings.graphGroups }) : null;
  const typed = (() => {
    if (!inXR || !typing) return null;
    const { item: line, variable: id } = typing.target;
    const item = line && typedIn().find((x) => x.id === line);
    const variable = id && store.state.vars.find((v) => v.id === id);
    if (item) {
      const { error, missing = [] } = store.results.get(line) ?? {};
      const [add, bad] = [missing.filter((n) => !store.nameProblem(n)), missing.filter((n) => store.nameProblem(n))];
      return { item, missing: add, title: item.name ? `Variable ${item.name} =` : `Equation ${store.current().items.indexOf(item) + 1}`, problem: error || (bad.length ? `${bad.join(', ')} can't be used in this graph type` : null) };
    }
    return variable ? { variable, title: variable.name === 't' ? 'Time' : `Variable ${variable.name}`, problem: partProblem(variable, typing.target.part, store.evaluate(typing.text)) } : null;
  })();
  const keyboard = typed ? keyboardPanel({ typing, complex: store.state.mode === 'complex', ...typed }) : null;
  const perf = useSyncExternalStore(subscribePerf, getPerf);
  const performance = performancePanel({ open: perfOpen, perf });
  const view = xrView || inXR ? viewPanel(inXR, xrView) : null;
  const graph = {
    id: 'graph', toggle: { id: GRAPH_TOGGLE, icon: 'calculator', label: graphOpen ? 'Close Graph' : 'Graph' }, title: 'Graph', side: 'right', open: graphOpen, items: [],
    body: <GraphPanel engine={engine} menu={graphDropdown} setMenu={setGraphDropdown} groups={settings.graphGroups} setGroups={(graphGroups) => set({ graphGroups })} />,
  };

  const enterXR = (kind) => {
    setProblem(null);
    engine?.xr.enter(kind).catch((e) => setProblem(`Couldn't start XR: ${e?.message || 'the headset refused'}`));
  };
  const pickView = (next) => {
    if (XR_VIEWS.includes(next)) { if (!inXR) enterXR(next); return; }
    set({ view: next });
    if (inXR) engine.xr.exit();
  };
  const openCamera = () => { setOpen(false); tracking.setOpen(true); };

  const typeLine = (item) => setTyping({ target: { item: item.id }, text: item.text, caret: item.text.length });
  const typePart = (v, part) => { const text = String(+v[part].toPrecision(6)); setTyping({ target: { variable: v.id, part }, text, caret: text.length }); };
  const removeLine = (id) => store.update(() => { const m = store.current(); m.items = m.items.filter((x) => x.id !== id); m.formulas = m.formulas.filter((x) => x.id !== id); });
  /** The keyboard's keys and what's round them. Returns whether it was one. */
  const onKeyboard = (id) => {
    if (!typed) return false;
    const { item, variable, missing } = typed;
    if (id.startsWith('key:')) {
      const next = type(typing, id.slice(4));
      setTyping(next);
      if (item && next.text !== item.text) store.update(() => { item.text = next.text; });
      return true;
    }
    if (!id.startsWith('kb:')) return false;
    if (id === 'kb:add') store.update((s) => { for (const n of missing) s.vars.push(store.newVariable(n)); });
    else if (id === 'kb:remove') { removeLine(item.id); setTyping(null); }
    else if (item) { if (!item.text.trim() && (item.name || store.current().items.length > 1)) removeLine(item.id); setTyping(null); }
    else if (!typed.problem) {
      // Done, or on to another of its numbers
      const { part } = typing.target;
      store.update(() => { variable[part] = store.evaluate(typing.text); variable.value = Math.min(variable.max, Math.max(variable.min, variable.value)); });
      if (id.startsWith('kb:part:')) typePart(variable, id.slice(8)); else setTyping(null);
    } else if (id.startsWith('kb:part:')) typePart(variable, id.slice(8)); // (what's no number there is dropped)
    return true;
  };

  /** The graph's own ids (graphMenu). Returns whether it was one. */
  const onGraph = (id) => {
    const choice = id.startsWith(`${PICK_PREFIX}graph:`) && graphXR && pickedChoice(graphXR.items, id);
    const { state } = store;
    if (choice) {
      setDropdowns([]);
      if (choice.id === 'graph:mode') store.update((s) => { s.mode = choice.value; });
      else if (choice.id === 'graph:example') store.loadExample(EXAMPLES.find((e) => e.mode === state.mode && e.name === choice.value));
      else if (choice.id === 'graph:end') store.update((s) => { s.vars[0].loop = choice.value; });
      else store.update(() => { const m = store.current(); m[variantsOf(state.mode).key] = choice.value; });
      return true;
    }
    const [kind, name] = id.split(':');
    if (id === 'graph:add') { const line = store.addLine(store.current().items.length); typeLine({ id: line, text: '' }); }
    else if (kind === 'edit') { const x = typedIn().find((q) => String(q.id) === name); if (x) typeLine(x); }
    else if (kind === 'remove') removeLine(Number(name));
    else if (kind === 'var') { const v = state.vars.find((q) => q.name === name); if (v) typePart(v, 'value'); }
    else if (kind === 'graph' && GRAPH_GROUPS.includes(name)) { const { graphGroups: g } = settings; set({ graphGroups: g.includes(name) ? g.filter((x) => x !== name) : [...g, name] }); setDropdowns([]); }
    else if (kind === 'graph' && id !== GRAPH_TOGGLE) setDropdowns(toggleAlone(id, ['graph:mode', 'graph:variant', 'graph:example', 'graph:end']));
    else if (kind === 'line') store.update(() => { const x = store.current().items.find((q) => String(q.id) === name); if (x) x.hidden = !x.hidden; });
    else if (kind === 'play') store.update((s) => { const v = s.vars.find((q) => q.name === name); if (v) { v.playing = !v.playing; if (v.playing && v.loop === 'once' && v.value >= v.max) v.value = v.min; } });
    else return false;
    return true;
  };

  const onSelect = (id) => {
    const slide = parseSlide(id);
    if (slide) {
      if (slide.id.startsWith('var:')) store.update((s) => { const v = s.vars.find((q) => `var:${q.name}` === slide.id); if (v) v.value = Math.min(v.max, Math.max(v.min, slide.value)); });
      else if (slide.id === 'textSize') setTextSizeDrag(slide.value);
      else if (SLIDERS[slide.id]) set({ [slide.id]: snapToSlider(SLIDERS[slide.id], slide.value) });
      return;
    }
    const slideEnd = parseSlideEnd(id);
    if (slideEnd) {
      if (slideEnd === 'textSize' && textSizeDrag != null) { set({ textSize: textSizeDrag }); setTextSizeDrag(null); }
      return;
    }
    playTick();
    if (id === 'xr:menu' && typed) onKeyboard('kb:done');
    else if (id === 'xr:menu') {
      // (B or Y: what's open closes, else Options opens)
      setOpen(!(open || xrGraph));
      setXRGraph(false);
    } else if (id === MENU_TOGGLE) { setOpen(!open); setXRGraph(false); }
    else if (id === GRAPH_TOGGLE) {
      if (inXR) { if (!xrGraph) setOpen(false); setXRGraph(!xrGraph); } else set({ graphOpen: !graphOpen });
    } else if (id === PERFORMANCE_TOGGLE) setPerfOpen(!perfOpen);
    else if (id === VIEW_TOGGLE) { if (inXR) pickView('normal'); else enterXR(xrView); }
    else if (onKeyboard(id) || onGraph(id)) return;
    else if (GROUPS.includes(id)) { setGroups(toggleAlone(id, GROUPS)); setDropdowns([]); }
    else if (id.startsWith(PICK_PREFIX)) {
      const choice = pickedChoice(items, id);
      if (!choice) return;
      if (choice.value === ALLOW_CAMERAS) { tracking.allow(); return; } // (its dropdown stays open, to choose one)
      setDropdowns((list) => list.filter((x) => x !== choice.id));
      if (choice.id === 'view') pickView(choice.value);
      else if (choice.id === 'theme') setTheme(choice.value);
      else set({ [choice.id]: choice.value });
    } else if (TOGGLES.includes(id)) set({ [id]: !settings[id] });
    else if (id === 'orbit') set({ orbit: settings.orbit === 'object' ? 'user' : 'object' });
    else if (id === 'saveImage') saveImage();
    else if (id === 'save3D') save3D();
    else if (id === 'copyLink') copyLink();
    else if (id === 'calibrate') openCamera();
    else if (id === 'findGyro') {
      setGyroStatus(null);
      requestGyro().then((found) => setGyroStatus(found === '' ? 'No Gyro in It' : null)).catch(() => setGyroStatus('Not Found'));
    } else {
      const siblings = Object.values(DROPDOWNS).find((list) => list.includes(id));
      if (siblings) setDropdowns(toggleAlone(id, siblings));
    }
  };
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useMenuKeys(selectRef);
  useViewKeys({
    view: shownView,
    views: tracking.open ? [] : views,
    pick: (next) => { playTick(); pickView(next); },
    performance: () => selectRef.current(PERFORMANCE_TOGGLE),
  });
  // a Text Size drag let go off the slider takes too
  useEffect(() => {
    if (textSizeDrag == null) return undefined;
    const up = () => selectRef.current('slideEnd:textSize');
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [textSizeDrag]);
  // Space: time played or paused, wherever the focus is but in a box typed in (Enter presses a button)
  useEffect(() => {
    const onSpace = (e) => {
      if (e.code !== 'Space' || e.altKey || e.ctrlKey || e.metaKey || tracking.open || e.target.closest?.('input[type="text"], textarea')) return;
      e.preventDefault(); // (nor the button in focus pressed, which Firefox does as the key's let go)
      if (e.type === 'keydown' && !e.repeat) engine?.playTime();
    };
    window.addEventListener('keydown', onSpace);
    window.addEventListener('keyup', onSpace);
    return () => { window.removeEventListener('keydown', onSpace); window.removeEventListener('keyup', onSpace); };
  }, [engine, tracking.open]);
  // keys: Esc, Options; Alt + C, Camera Tracking
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.defaultPrevented || tracking.open || e.target.closest?.('input:not([type="range"]), textarea, select')) return;
      if (e.code === 'Escape') { e.preventDefault(); selectRef.current(MENU_TOGGLE); }
      else if (e.code === 'KeyC' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !inXR && settings.camera) { e.preventDefault(); openCamera(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // --- the Header Label ---
  const icons = headerIcons({ view: VIEW_ICONS[shownView], orbit: solid && !inXR ? settings.orbit === 'object' : null, input, gyro: gyroOn, headTurning, headTracking });
  const modeName = MODES.find((m) => m.id === store.state.mode).label;

  // XR: the menus on panels there, the Header Label on its plaque
  useEffect(() => {
    if (!inXR) return;
    engine.xr.setPanels({ options, graph: graphXR, performance, view, keyboard, onSelect: (id) => selectRef.current(id), textSize: settings.textSize });
    engine.xr.setLabel({ icons, name: modeName });
  });

  const cameraTrouble = tracking.open ? null : tracking.error || cameraError;
  const menuError = [problem, cameraTrouble && `Camera: ${cameraTrouble}`].filter(Boolean).join('\n') || null;
  return (
    <>
      <div className="graph" ref={host} />
      {failed && <p className="failed">This browser couldn't start WebGL, which the graphs are drawn with.</p>}
      {!inXR && <HeadGuide guide={tracking.guide} sbs={sbs} />}
      <Eyes sbs={sbs}>
        <div className="header-label">
          <span className="header-icons">{icons.map((name) => <Icon key={name} name={name} />)}</span>
          <span className="header-part">{modeName}</span>
        </div>
      </Eyes>
      <Hud panels={[options, graph, performance, ...(view ? [view] : [])]} onSelect={onSelect} error={menuError} sbs={sbs} resizable />
      <div className="toast" role="status">{said}</div>
      {tracking.open && <CameraPanel key={settings.camera} tracker={tracking.tracker} settings={settings} onSetting={set} onClose={() => tracking.setOpen(false)} />}
    </>
  );
}

/** Whether the graph shown can have surfaces: any 3D one; a raised complex one when an equation makes one (f(z) itself has colours of its own). */
function hasSurfaces() {
  const { state, results } = store;
  const m = store.current();
  if (state.mode === 'complex') {
    return m.height !== 'flat' && m.items.some((x) => !x.hidden && results.get(x.id)?.plot?.kind === 'implicit');
  }
  return state.mode.startsWith('space');
}

/** What's typed in: the equations and the formulas. */
const typedIn = () => { const m = store.current(); return [...m.items, ...m.formulas]; };

/** Its children once, or in 3D: SBS a copy for each eye. */
function Eyes({ sbs, children }) {
  if (!sbs) return children;
  return <div className={`sbs-eyes ${sbs}`}>{[0, 1].map((eye) => <div key={eye} className="sbs-eye" aria-hidden={eye === 1 || undefined}>{children}</div>)}</div>;
}

