// The Options menu's model (threejs-ui: one template, two renderers: Hud.jsx windowed, plot/xrPanel.js in XR): the groups
// File and Drawing (this app's own), Controls, Display, Accessibility and About, each opening a list of settings beneath it, each
// "Name: Value". A dropdown opens a list of choices beneath it; `more` opens a panel of its own; a slider sets a value along
// its track; the rest toggle. In XR the graph's own controls are a menu too (graphMenu): windowed they're GraphPanel.jsx.

import { aboutRows } from './about.js';
import { controlsGuide } from './controlsGuide.js';
import { CONTROLS } from './controls.js';
import { EXAMPLES, MODES, TIME_ENDS, variantsOf } from './examples.js';
import { CAMERA_ITEMS, cameraItems } from './eye/options.js';
import { gamepadItem } from './gamepads.js';
import { THEMES, themeLabel, themeOptions } from './theme.js';

export const MENU_TITLE = 'Graphing Calculator';
export const MENU_TOGGLE = 'menu:toggle';
export const GRAPH_TOGGLE = 'graph:toggle';
export const VIEW_TOGGLE = 'view:toggle';
export const GROUPS = ['file', 'drawing', 'controls', 'display', 'accessibility', 'about'];

/** The Graph panel's parts, open or closed on their own (in XR without Ranges: they're typed). */
export const GRAPH_GROUPS = ['ranges', 'equations', 'time', 'variables'];

export const optionsPanel = (menu) => ({
  id: 'options', toggle: { id: MENU_TOGGLE, icon: 'gear', label: menu.open ? 'Hide options' : 'Show options' }, title: MENU_TITLE, ...menu,
});

/** The View panel's one button: outside XR the headset, entering XR; in XR the monitor, back to Normal. */
export function viewPanel(inXR, xrView = 'hmd') {
  const label = inXR ? 'Normal view' : VIEW_LABELS[xrView];
  return { id: 'view', toggle: { id: VIEW_TOGGLE, icon: inXR ? 'monitor' : VIEW_ICONS[xrView], label }, title: label, open: false, items: [] };
}

export const BACKGROUNDS = ['solid', 'skybox', 'passthrough'];
const BACKGROUND_LABELS = { solid: 'Solid', skybox: 'Skybox', passthrough: 'Passthrough (XR Only)' };

export const VIEWS = ['normal', 'sbs', 'sbsFull', 'hmd', 'phoneAR', 'phoneViewer'];
export const XR_VIEWS = ['hmd', 'phoneAR', 'phoneViewer'];
export const SCREEN_STEREO_VIEWS = ['sbs', 'sbsFull'];
const VIEW_LABELS = { normal: 'Normal', sbs: '3D: SBS (Half)', sbsFull: '3D: SBS (Full)', hmd: 'XR: HMD Stereo', phoneAR: 'XR: Phone AR', phoneViewer: 'XR: Phone Viewer' };
export const VIEW_ICONS = { normal: 'monitor', sbs: 'monitorSbs', sbsFull: 'monitorSbsFull', hmd: 'vr', phoneAR: 'phone', phoneViewer: 'phoneViewer' };

/** The views this device can show. `env`: { headset (its own browser), phone, vr, ar (what WebXR offers) }. */
export const availableViews = ({ headset, phone, vr, ar }) => VIEWS.filter((view) => {
  if (view === 'normal') return true;
  if (view === 'hmd') return vr && !phone;
  if (view === 'phoneAR') return ar && phone;
  if (view === 'phoneViewer') return vr && phone;
  return !headset;
});
const unavailable = (view) => (view === 'hmd' ? 'Needs a WebXR headset (its browser, or a PC browser with a headset connected)' : XR_VIEWS.includes(view) ? 'Needs a phone whose browser has WebXR (Chrome on Android)' : `A headset's browser can't show ${VIEW_LABELS[view]}`);

/** A label's setting name and its value, split at the first ": ". */
export function splitLabel(label) {
  const at = label.indexOf(': ');
  return at < 0 ? { name: label, value: '' } : { name: label.slice(0, at), value: label.slice(at + 2) };
}

const range = (min, max, step, d) => Object.freeze({ min, max, step, default: d });
/** The settings with a slider: { id: range }. */
export const SLIDERS = {
  lineWidth: range(1, 6, 0.5, 2.5),
  opacity: range(20, 100, 5, 100),
  gyroSensitivity: range(0.25, 2, 0.25, 1),
  stereoDepth: range(0, 2, 0.1, 1),
  stereoConvergence: range(0.5, 20, 0.5, 2.5), // (the middle of a 3D graph, as it's first seen)
  xrResolution: range(0.5, 1, 0.05, 1),
  volume: range(0, 1, 0.1, 1),
  vibration: range(0, 2, 0.1, 1),
  textSize: range(0.75, 2, 0.25, 1),
};

/** `value` within `spec`, snapped to its steps. */
export function snapToSlider(spec, value) {
  const n = value == null || value === '' ? NaN : Number(value); // (nothing saved: the default, not 0)
  const v = Math.min(spec.max, Math.max(spec.min, Number.isFinite(n) ? n : spec.default));
  return spec.step ? +(spec.min + Math.round((v - spec.min) / spec.step) * spec.step).toFixed(6) : v;
}

const SLIDE_PREFIX = 'slide:';
const SLIDE_END_PREFIX = 'slideEnd:';
export const slideId = (id, value) => `${SLIDE_PREFIX}${id}=${value}`;
export function parseSlide(slide) {
  if (!slide?.startsWith(SLIDE_PREFIX)) return null;
  const [id, value] = slide.slice(SLIDE_PREFIX.length).split('=');
  return { id, value: Number(value) };
}
export const slideEndId = (id) => `${SLIDE_END_PREFIX}${id}`;
export const parseSlideEnd = (id) => (id?.startsWith(SLIDE_END_PREFIX) ? id.slice(SLIDE_END_PREFIX.length) : null);
export const colorId = (id, value) => `color:${id}=${value}`; // (Hud.jsx's colour fields: none here)

export const PICK_PREFIX = 'pick:';
const dropdown = (state, id, choices, current) => ({
  open: state.dropdowns.includes(id),
  options: choices.map((choice, i) => ({ ...choice, id: `${PICK_PREFIX}${id}:${i}`, selected: choice.value === current })),
});

/** Whether the mouse is over the menu: the movement keys work it. */
export const menuPointer = { over: false };
/** The windowed panels, for the gamepad (plot/pad.js): `open`, `act(action, opts)`, `select(id)`. Set by Hud.jsx / App.jsx. */
export const menuNav = { open: false, act: null, select: null };

/** Every setting in `items`, the ones inside groups included. */
export const settingItems = (items) => items.flatMap((item) => (item.group ? settingItems(item.group.items) : item.row ?? [item]));

/** The choice a "pick:<id>:<index>" id names: { id, value } or null. */
export function pickedChoice(items, pickId) {
  const at = pickId.lastIndexOf(':');
  const id = pickId.slice(PICK_PREFIX.length, at);
  const option = settingItems(items).find((item) => item.id === id)?.dropdown?.options[Number(pickId.slice(at + 1))];
  return option && !option.disabled ? { id, value: option.value } : null;
}

const percent = (v) => `${Math.round(v * 100)}%`;
const metres = (v) => `${v.toFixed(1)} m`;
const onOff = (v) => (v ? 'On' : 'Off');
const SURFACES = { tint: 'By Equation', spectrum: 'By Height' };
const DETAILS = { low: 'Low', medium: 'Medium', high: 'High' };
/** The settings a press turns on or off. */
export const TOGGLES = ['grid', 'minor', 'labels', 'mesh', 'equal', 'contours', 'gyroTurning', 'headTracking', 'headTurning', 'vsync', 'controllerGuide'];
export const DROPDOWNS = { drawing: ['quality', 'surface'], controls: ['gamepad', 'camera'], display: ['theme', 'view', 'background'] };

const CONTENTS = {
  file: ['saveImage', 'save3D', 'copyLink'],
  drawing: ['quality', 'lineWidth', 'grid', 'minor', 'labels', 'surface', 'opacity', 'mesh', 'equal', 'contours'],
  controls: ['orbit', 'gamepad', 'gyroTurning', 'findGyro', 'gyroSensitivity', ...CAMERA_ITEMS],
  display: ['theme', 'view', 'stereoDepth', 'stereoConvergence', 'background', 'vsync', 'xrResolution'],
  accessibility: ['volume', 'vibration', 'textSize', 'controllerGuide'],
};

/** `env`: { views, inXR, input, gamepads, gyro: { supported, name, status }, cameras, cameraError, solid (a 3D graph is shown) }. */
export function menuItems(state, env) {
  const by = settingsById(state, env);
  const group = (id, name, icon, items) => ({ id, label: name, icon, group: { open: state.groups.includes(id), items: items ?? CONTENTS[id].map((x) => by[x]) } });
  const controls = group('controls', 'Controls', 'controls');
  if (controls.group.open) controls.group.guide = controlsGuide(env.input, CONTROLS);
  return [
    group('file', 'File', 'file'),
    group('drawing', 'Drawing', 'surface'),
    controls,
    group('display', 'Display', 'display'),
    group('accessibility', 'Accessibility', 'accessibility'),
    group('about', 'About', 'about', [{ id: 'aboutWell', well: aboutRows(MENU_TITLE), selectable: true }]),
  ];
}

function settingsById(state, env) {
  const { inXR } = env;
  const pick = (id, choices, current) => dropdown(state, id, choices, current);
  const slider = (id, name, icon, shown, more) => ({ id, label: `${name}: ${shown(state[id])}`, icon, slider: { ...SLIDERS[id], value: state[id] }, ...more });
  const toggle = (id, name, icon, title, more) => ({ id, label: `${name}: ${onOff(state[id])}`, icon, title, ...more });
  const gyro = env.gyro ?? {};
  const stereo = SCREEN_STEREO_VIEWS.includes(state.view);
  const noHID = "This browser can't read a gamepad's gyro (it needs WebHID: Chrome or Edge on a computer)";
  const windowed = { disabled: true, dropdown: undefined, title: 'Not in XR: the graph is turned by hand there' };
  // Drawing: what does nothing in the graph shown is off, and says why
  const only = (on, needs) => (on ? {} : { disabled: true, dropdown: undefined, title: needs });
  const onSurfaces = only(env.surfaces, env.mode === 'complex' && env.solid ? 'Needs an equation that makes a surface, like |z| = 1: f(z) has colors of its own' : 'Needs a 3D graph: this one is flat');
  const onPage = inXR && { disabled: true, title: 'Not in XR' };
  const items = [
    // --- File ---
    { id: 'saveImage', label: 'Save Image', icon: 'saveImage', title: 'The graph as it looks now, as a PNG', ...onPage },
    { id: 'save3D', label: 'Save 3D', icon: 'save3D', disabled: !env.solid, title: env.solid ? 'The graph as a 3D model (.glb), for Blender and 3D viewers' : 'Needs a 3D graph: this one is flat', ...onPage },
    { id: 'copyLink', label: 'Copy Link', icon: 'link', title: 'A link that opens this graph', ...onPage },
    // --- Drawing ---
    { id: 'quality', label: `Detail: ${DETAILS[state.quality]}`, icon: 'quality', title: 'How finely curves and surfaces are worked out', dropdown: pick('quality', Object.entries(DETAILS).map(([value, label]) => ({ value, label })), state.quality) },
    slider('lineWidth', 'Line Width', 'width', (v) => `${v} px`),
    toggle('grid', 'Grid', 'grid'),
    toggle('minor', 'Minor Grid', 'grid', state.grid ? 'The finer lines between, in flat graphs' : 'Turn Grid on first', { disabled: !state.grid, ...only(!env.solid, 'Needs a flat graph: this one is 3D') }),
    toggle('labels', 'Numbers', 'labels', "The axes' numbers and names, and the coordinates of points and of what's pointed at"),
    { id: 'surface', label: `Surface Color: ${SURFACES[state.surface]}`, icon: 'surface', dropdown: pick('surface', Object.entries(SURFACES).map(([value, label]) => ({ value, label })), state.surface), ...onSurfaces },
    slider('opacity', 'Surface Opacity', 'opacity', (v) => `${v}%`, onSurfaces),
    toggle('mesh', 'Surface Grid', 'surface', "The axes' steps drawn on surfaces", onSurfaces),
    toggle('equal', 'Equal 3D Axes', 'equal', 'A unit as long along x, y and z', only(env.mode?.startsWith('space'), 'For the 3D and 3D Polar graph types')),
    toggle('contours', 'Complex Contours', 'contours', "Complex: steps where the size doubles, lines every 30° of angle", only(env.mode === 'complex', 'For the Complex graph type')),
    // --- Controls ---
    {
      id: 'orbit',
      label: `Orbit: ${state.orbit === 'object' ? 'Object' : 'User'}`,
      icon: state.orbit === 'object' ? 'orbitObject' : 'orbitUser',
      title: state.orbit === 'object' ? '3D graphs: a finger, the right stick and the gyro turn the graph' : '3D graphs: a finger, the right stick and the gyro look round from where you are',
      ...(inXR && windowed),
    },
    gamepadItem(state.gamepad, env.gamepads, (choices, current) => pick('gamepad', choices, current), inXR),
    toggle('gyroTurning', 'Gyro Turning', state.gyroTurning ? 'gyroOn' : 'gyroOff', !gyro.supported ? noHID : gyro.name ? 'Turn the controller to turn a 3D graph, beside the right stick' : 'Turn on, then Gyro Controller picks the gamepad (a PlayStation, PS4-style or Switch Pro controller; not one in Xbox mode)', { disabled: !gyro.supported, ...(inXR && windowed) }),
    {
      id: 'findGyro',
      label: gyro.name || gyro.status ? `Gyro Controller: ${gyro.name || gyro.status}` : 'Gyro Controller',
      icon: 'gyroOn',
      disabled: !gyro.supported || !state.gyroTurning,
      title: !gyro.supported ? noHID : !state.gyroTurning ? 'Turn Gyro Turning on first' : "Browsers don't pass a gamepad's gyro on: pick the controller here (PlayStation 4 or 5, Switch Pro) to read it directly",
      ...(inXR && windowed),
    },
    slider('gyroSensitivity', 'Gyro Sensitivity', 'gyroOn', percent, {
      disabled: inXR || !gyro.name || !state.gyroTurning,
      title: inXR ? windowed.title : !state.gyroTurning ? 'Turn Gyro Turning on first' : gyro.name ? 'How far the view turns for a turn of the controller (100%: as far)' : 'No gyro found in a gamepad',
    }),
    ...cameraItems(state, env, (choices, current) => pick('camera', choices, current), { turning: 'In 3D graphs' }).map((item) => (inXR ? { ...item, ...windowed } : item)),
    // --- Display ---
    { id: 'theme', label: `Theme: ${themeLabel(state.theme)}`, icon: 'theme', title: "The menus' and the graph's colours (none chosen: the system's light or dark)", dropdown: pick('theme', themeOptions(), state.theme) },
    {
      id: 'view',
      label: `View Mode: ${VIEW_LABELS[state.view]}`,
      icon: VIEW_ICONS[state.view],
      dropdown: pick('view', VIEWS.map((view) => ({ value: view, label: VIEW_LABELS[view], icon: VIEW_ICONS[view], disabled: !env.views.includes(view), title: env.views.includes(view) ? undefined : unavailable(view) })), state.view),
    },
    slider('stereoDepth', '3D Depth', 'stereoDepth', percent, { disabled: !stereo, title: stereo ? 'How far apart the eyes are: more for stronger 3D, 0% for flat' : 'Needs a 3D View Mode' }),
    slider('stereoConvergence', '3D Convergence', 'stereoConvergence', metres, { disabled: !stereo, title: stereo ? "The distance that sits at the screen's depth (a 3D graph is about 1 m across): nearer comes out of the screen, farther goes behind it" : 'Needs a 3D View Mode' }),
    {
      id: 'background',
      label: `Background: ${BACKGROUND_LABELS[state.background]}`,
      icon: state.background,
      title: { solid: "The theme's paper", skybox: 'The Milky Way behind 3D graphs, and all round in XR (a flat graph keeps its paper)', passthrough: 'In XR, the room you are in; elsewhere, Solid' }[state.background] + (inXR ? '. Passthrough on or off: from the next time you enter XR' : ''),
      dropdown: pick('background', BACKGROUNDS.map((value) => ({ value, label: BACKGROUND_LABELS[value], icon: value })), state.background),
    },
    toggle('vsync', 'VSync', state.vsync ? 'vsyncOn' : 'vsyncOff', inXR ? 'Not in XR: the headset sets the pace' : "On: a frame each time the display refreshes. Off: as many as it can while the graph moves", { disabled: inXR }),
    slider('xrResolution', 'XR Resolution', 'xrResolution', percent, {
      disabled: !inXR && !env.views.some((v) => XR_VIEWS.includes(v)),
      title: inXR ? "The headset's picture, sharper or lighter on the GPU: takes effect the next time you enter XR" : "The XR picture, sharper or lighter on the GPU",
    }),
    // --- Accessibility ---
    slider('volume', 'Volume', state.volume > 0 ? 'soundOn' : 'soundOff', (v) => (v > 0 ? percent(v) : 'Off'), { title: "The menu's tick" }),
    slider('vibration', 'Vibration', state.vibration > 0 ? 'vibrationOn' : 'vibrationOff', (v) => (v > 0 ? percent(v) : 'Off'), { title: "The XR controllers' buzz" }),
    slider('textSize', 'Text Size', 'textSize', percent),
    toggle('controllerGuide', 'XR Control Guides', state.controllerGuide ? 'controllerGuideOn' : 'controllerGuideOff', 'In XR, a label beside each part of the controllers, saying what it does'),
  ];
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

/** Every label the settings can show, and the names of those with a slider: the panel's as wide as the widest. */
export function labelSets(env) {
  const labels = new Set();
  const sliderNames = new Set();
  const full = { ...env, inXR: false, gamepads: [{ key: 'x', id: 'Wireless Controller Pro' }], gyro: { supported: true, name: 'PS4-Style Controller' }, cameras: [{ deviceId: 'x', label: 'Logi C270 HD WebCam' }] };
  const most = Object.fromEntries(Object.entries(SLIDERS).map(([id, spec]) => [id, spec.max]));
  for (const on of [false, true]) {
    const flags = Object.fromEntries(TOGGLES.map((id) => [id, on]));
    const base = { ...most, ...flags, groups: [], dropdowns: [], quality: 'medium', surface: on ? 'spectrum' : 'tint', orbit: on ? 'user' : 'object', gamepad: on ? 'x' : 'auto', camera: on ? 'x' : '', theme: 'light', view: 'normal', background: 'solid' };
    for (const item of Object.values(settingsById(base, full))) {
      labels.add(item.label);
      if (item.slider) sliderNames.add(splitLabel(item.label).name);
    }
  }
  for (const v of Object.values(VIEW_LABELS)) labels.add(`View Mode: ${v}`);
  for (const v of Object.values(BACKGROUND_LABELS)) labels.add(`Background: ${v}`);
  for (const v of THEMES) labels.add(`Theme: ${themeLabel(v)}`);
  return { labels: [...labels], sliderNames: [...sliderNames] };
}

// --- XR: the graph's own controls ---

const short = (v) => String(Number(v.toPrecision(3)));
/**
 * The Graph panel in XR (there's no keyboard there: the lines themselves are typed windowed): the graph's type and
 * variant, then in groups that type's examples and each equation shown or hidden, time, and the variables. `graph`:
 * store.js's state; `dropdowns`: as the menu's; `groups`: the GRAPH_GROUPS open.
 * Ids: 'graph:mode', 'graph:variant', 'graph:example', 'graph:end', 'graph:<group>', 'line:<id>', 'play:<name>', 'var:<name>'.
 */
export function graphMenu({ open, graph, dropdowns, groups }) {
  const m = graph.modes[graph.mode];
  const state = { dropdowns };
  const variants = variantsOf(graph.mode);
  const here = EXAMPLES.filter((e) => e.mode === graph.mode);
  const group = (id, label, items) => ({ id: `graph:${id}`, label, icon: id, group: { open: groups.includes(id), items } });
  const controls = (v) => [
    { id: `play:${v.name}`, label: v.name === 't' ? `Play Time: ${onOff(v.playing)}` : `Play ${v.name}: ${onOff(v.playing)}`, icon: v.playing ? 'pause' : 'play' },
    { id: `var:${v.name}`, label: `${v.name}: ${short(v.value)}`, icon: 'width', slider: { min: v.min, max: v.max, step: v.step || +((v.max - v.min) / 100).toPrecision(6), value: v.value } },
  ];
  const [time, ...variables] = graph.vars;
  const { formulas } = m;
  const items = !open ? [] : [
    { id: 'graph:mode', label: `Graph Type: ${MODES.find((x) => x.id === graph.mode).label}`, icon: 'calculator', dropdown: dropdown(state, 'graph:mode', MODES.map((x) => ({ value: x.id, label: x.label })), graph.mode) },
    ...(variants ? [{ id: 'graph:variant', label: `Graph Variant: ${variants.options.find(([value]) => value === m[variants.key])[1]}`, icon: 'surface', dropdown: dropdown(state, 'graph:variant', variants.options.map(([value, label]) => ({ value, label })), m[variants.key]) }] : []),
    group('equations', 'Equations', [
      { id: 'graph:example', label: 'Examples', icon: 'bulb', dropdown: dropdown(state, 'graph:example', here.map((e) => ({ value: e.name, label: e.name })), null) },
      // (pressed, an equation's typed on the keyboard: keyboard.js)
      ...m.items.map((x) => ({ id: `row:${x.id}`, row: [{ id: `edit:${x.id}`, label: x.text.replaceAll(': ', ':') || 'Empty', icon: 'equations' }, { id: `line:${x.id}`, icon: x.hidden ? 'hidden' : 'shown', w: 72 }, { id: `remove:${x.id}`, icon: 'trash', w: 72 }] })),
      { id: 'graph:add', label: 'Add Equation', icon: 'plus' },
    ]),
    group('time', 'Time', [
      ...controls(time),
      { id: 'graph:end', label: `At End: ${TIME_ENDS.find(([value]) => value === time.loop)[1]}`, icon: 'timeEnd', dropdown: dropdown(state, 'graph:end', TIME_ENDS.map(([value, label, icon]) => ({ value, label, icon })), time.loop) },
    ]),
    ...(variables.length || formulas.length ? [group('variables', 'Variables', [
      ...variables.flatMap(controls),
      ...formulas.map((x) => ({ id: `row:${x.id}`, row: [{ id: `edit:${x.id}`, label: `${x.name} = ${x.text}`.replaceAll(': ', ':'), icon: 'equations' }, { id: `remove:${x.id}`, icon: 'trash', w: 72 }] })),
    ])] : []),
  ];
  return { id: 'graph', toggle: { id: GRAPH_TOGGLE, icon: 'calculator', label: open ? 'Close Graph' : 'Graph' }, title: 'Graph', open, items, minWidth: 900 };
}
