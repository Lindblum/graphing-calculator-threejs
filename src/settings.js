// The settings kept in this browser (the graph itself is store.js's), each made safe as it's read.
import { CAMERA_DEFAULTS, CAMERA_SLIDERS } from './eye/options.js';
import { BACKGROUNDS, GRAPH_GROUPS, SCREEN_STEREO_VIEWS, SLIDERS, snapToSlider } from './menu.js';

const KEY = 'calculator-threejs.options';
const ALL_SLIDERS = { ...SLIDERS, ...CAMERA_SLIDERS };
const DEFAULTS = {
  quality: 'medium', surface: 'tint', grid: true, minor: true, labels: true, mesh: true, contours: true, equal: false,
  orbit: 'object', gamepad: 'auto', gyroTurning: false, ...CAMERA_DEFAULTS,
  view: 'normal', background: 'solid', vsync: true, controllerGuide: false, graphOpen: true,
  ...Object.fromEntries(Object.entries(ALL_SLIDERS).map(([k, spec]) => [k, spec.default])),
};
const CHOICES = { quality: ['low', 'medium', 'high'], surface: ['tint', 'spectrum'], orbit: ['object', 'user'], background: BACKGROUNDS, view: ['normal', ...SCREEN_STEREO_VIEWS] }; // (XR is entered by a press, not on load)

export function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* (the defaults) */ }
  if (saved.textSize === undefined) saved.textSize = saved.textScale; // (its name till December 2026)
  const s = Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, typeof saved[k] === typeof d ? saved[k] : d]));
  for (const [k, list] of Object.entries(CHOICES)) if (!list.includes(s[k])) s[k] = DEFAULTS[k];
  for (const [k, spec] of Object.entries(ALL_SLIDERS)) s[k] = snapToSlider(spec, saved[k]);
  s.graphGroups = Array.isArray(saved.graphGroups) ? GRAPH_GROUPS.filter((x) => saved.graphGroups.includes(x)) : ['equations', 'time', 'variables'];
  return s;
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* (storage blocked: they're forgotten) */ }
}
