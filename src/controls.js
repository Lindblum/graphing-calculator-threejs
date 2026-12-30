// What each input does here, for Options → Controls (controlsGuide.js draws it) and, in XR, the XR Control Guides.

const GRIP = 'Hold: move the graph, or a menu\nBoth grips: scale and turn it\nTap twice at a menu: dock it';
const TRIGGER = 'Point and press\nAt a surface: read it';
/** The XR controllers, by hand: the XR Control Guides' labels too. */
export const XR_CONTROLS = {
  left: {
    'xr-standard-trigger': TRIGGER,
    'xr-standard-squeeze': GRIP,
    'xr-standard-thumbstick': 'Walk, where you face\nPointing at a menu: step or scroll\nGripping: push / pull, roll',
    'x-button': 'Graph back in place\nIn a menu: press',
    'y-button': 'Options',
  },
  right: {
    'xr-standard-trigger': TRIGGER,
    'xr-standard-squeeze': GRIP,
    'xr-standard-thumbstick': 'Turn the graph / its size\nPointing at a menu: scroll\nGripping: push / pull, roll',
    'a-button': 'Time: play / pause',
    'b-button': 'Options',
  },
};

export const CONTROLS = {
  mk: {
    mouse: {
      left: 'Drag: turn a 3D graph, move a flat one',
      middle: 'Drag: pan\n3D, Shift + drag: slide the ranges',
      right: '3D, drag: look around\nShift + drag: turn the graph',
      wheel: 'Zoom\n3D, Shift + scroll: zoom the ranges',
      move: 'Point at a graph to read it',
    },
    keys: [
      { keys: ['Space'], action: 'Time (or the variables, on a graph without t): play / pause' },
      { keys: ['Esc'], action: 'Options' },
      { keys: ['Alt', 'C'], action: 'Camera Tracking' },
      { keys: ['Alt', '2'], action: 'View Mode: Normal (2D)' },
      { keys: ['Alt', '3'], action: 'View Mode: 3D: SBS (Half)' },
      { keys: ['Alt', 'P'], action: 'Performance on / off' },
      { keys: ['Enter'], action: 'In an equation: a new one beneath it' },
      { keys: ['↑', '↓'], action: 'In an equation: the one above / below' },
      { keys: ['W', 'S', '/', '↑', '↓'], action: 'Mouse over a menu: step through it' },
      { keys: ['A', 'D', '/', '←', '→'], action: 'Mouse over a menu: across, set a slider' },
      { keys: ['Enter'], action: 'Mouse over a menu: press' },
      { keys: ['Backspace'], action: 'Mouse over a menu: back a level' },
    ],
  },
  touch: {
    drag: 'Move a flat graph, turn a 3D one',
    pinch: 'Zoom',
    twoDrag: '3D: slide it across',
  },
  pad: {
    L: 'Move the graph\nMenus: step',
    R: 'Flat: move it\n3D: turn it (Orbit)',
    R3: 'Head Tracking / Turning: home',
    LT: 'Zoom out',
    RT: 'Zoom in',
    LB: 'Previous graph type',
    RB: 'Next graph type',
    A: 'Time: play / pause\nMenus: press',
    B: 'Menus: back / out',
    X: 'Reset the view',
    Y: 'Orbit: User / Object',
    dpad: 'Menus: step;\n← / →: set a slider',
    start: 'Options',
  },
  xr: XR_CONTROLS,
};
