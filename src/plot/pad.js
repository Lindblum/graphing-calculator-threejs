// The gamepad, windowed (Controls → Gamepad's, gamepads.js): read once a frame by Engine.js. While Options is open it steps
// through the panels (menuNav; the D-pad or a stick steps, A presses, B goes back, Start opens and closes it); else it works the graph.
import { chosenPads } from '../gamepads.js';
import { MENU_TOGGLE, menuNav } from '../menu.js';

const DEAD = 0.15;
const STEP_AT = 0.6;
const REPEAT_DELAY = 0.4;
const REPEAT_EVERY = 0.11;
const BUTTONS = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, start: 9, r3: 11 }; // (the standard mapping)
const live = (v = 0) => (Math.abs(v) < DEAD ? 0 : (Math.sign(v) * (Math.abs(v) - DEAD)) / (1 - DEAD));

export class Pad {
  was = {};
  held = {};

  /** This frame's: null (no pad, or a menu's), else { left: [x, y], right: [x, y], zoom (+: in), pressed: Set of a, b, x, y, lb, rb, r3 }. `rest`: a panel of its own has the pad. */
  read(dt, rest) {
    // (more than one: the one in use)
    const pads = chosenPads();
    const pad = pads.find((p) => p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > DEAD)) ?? pads.find((p) => p.index === this.index) ?? pads[0];
    if (!pad) { this.was = {}; return null; }
    if (pad.index !== this.index) this.was = {};
    this.index = pad.index;
    const now = Object.fromEntries(Object.entries(BUTTONS).map(([n, i]) => [n, !!pad.buttons[i]?.pressed]));
    const pressed = new Set(Object.keys(now).filter((n) => now[n] && !this.was[n]));
    this.was = now;
    if (rest) return null;
    if (pressed.has('start')) { menuNav.select?.(MENU_TOGGLE); return null; }
    if (menuNav.open) {
      if (pressed.has('a')) menuNav.act?.('press');
      if (pressed.has('b')) menuNav.act?.('back', { exit: true });
      this.steps(pad, dt);
      this.ready = false;
      return null;
    }
    const [lx, ly, rx, ry] = pad.axes;
    // (a stick still held from the menu does nothing till it's let go)
    if (!this.ready) this.ready = pad.axes.slice(0, 4).every((v) => Math.abs(v) < STEP_AT);
    if (!this.ready) return null;
    const value = (i) => pad.buttons[i]?.value ?? 0;
    return { left: [live(lx), live(ly)], right: [live(rx), live(ry)], zoom: value(7) - value(6), pressed };
  }

  steps(pad, dt) {
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
    const stick = (x, y) => (Math.max(Math.abs(x), Math.abs(y)) < STEP_AT ? null : Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'up' : 'down') : x < 0 ? 'left' : 'right');
    const sticks = [stick(lx, ly), stick(rx, ry)];
    ['up', 'down', 'left', 'right'].forEach((dir, i) => {
      const was = this.held[dir];
      if (!pad.buttons[12 + i]?.pressed && !sticks.includes(dir)) {
        if (was != null) menuNav.act?.(dir, { release: true });
        delete this.held[dir];
        return;
      }
      this.held[dir] = was == null ? 0 : was + dt;
      const n = (t) => (t < REPEAT_DELAY ? 0 : Math.floor((t - REPEAT_DELAY) / REPEAT_EVERY) + 1);
      if (was == null) menuNav.act?.(dir);
      else if (n(this.held[dir]) > n(was)) menuNav.act?.(dir, { repeat: true });
    });
  }
}
