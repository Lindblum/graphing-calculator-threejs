export const MODES = [
  { id: 'planar', label: '2D', hint: 'y = x²' },
  { id: 'space', label: '3D', hint: 'z = x y' },
  { id: 'polar', label: '2D Polar', hint: 'r = 1 + cos θ' },
  { id: 'space_polar', label: '3D Polar', hint: 'r = 2 + sin(3φ)' },
  { id: 'complex', label: 'Complex', hint: 'z² + 1' },
];

/** The graph types with variants of their own: the setting that keeps it, and its choices. */
const VARIANTS = {
  space_polar: { key: 'system', options: [['spherical', 'Spherical (r, θ, φ)'], ['cylindrical', 'Cylindrical (r, θ, z)']] },
  complex: { key: 'height', options: [['flat', 'Flat'], ['abs', 'Height |w|'], ['re', 'Height Re w'], ['im', 'Height Im w']] },
};
/** The variants of the graph shown (`m`: its settings), or null. Complex with time as an axis has none: time takes the height. */
export const variantsOf = (mode) => VARIANTS[mode] ?? null;

/** What t does when it reaches its maximum. */
export const TIME_ENDS = [['loop', 'Loop', 'endLoop'], ['bounce', 'Bounce', 'endBounce'], ['once', 'Stop', 'endStop']];


/** What each mode starts with. */
export const STARTERS = {
  planar: ['y = a sin(x + t)'],
  space: ['z = a sin(√(x² + y²) − t)'],
  polar: ['r = a + 2cos(5θ + t)'],
  space_polar: ['r = 3 + a/4 sin(4θ + t) sin(5φ)'],
  complex: ['(z² − 1)(z − 2 − i)²/(z² + a + i cos t)'],
};

const TAU = 2 * Math.PI;

/** A letter's range that plays from end to end, and t over one turn, so that what's periodic in it loops without a jump. */
const sweep = (value, min, max) => ({ value, min, max, playing: true });
const turn = { value: 0, min: 0, max: TAU, playing: true };

/** `about`: what it shows, in the option's tooltip. `vars` has every letter its lines use that isn't theirs. */
export const EXAMPLES = [
  { mode: 'planar', name: 'Tangent Line', about: 'A cubic and the line that touches it at a.', lines: ['f(x) = x³/6 − x', 'y = f(a) + (a²/2 − 1)(x − a)', '(a, f(a))'], vars: { a: sweep(1, -4, 4) } },
  { mode: 'planar', name: 'Area Under a Curve', about: 'The part between a curve and the x axis, from 0 to a.', lines: ['f(x) = 2 + sin(2x)', '0 < y < if(0 < x < a, f(x), 0)'], vars: { a: sweep(3, 0, 6) } },
  { mode: 'planar', name: 'Taylor Series', about: 'sin x, and the first four terms of its series at 0.', lines: ['y = sin x', 'y = x − x³/3! + x^5/5! − x^7/7!'] },
  { mode: 'planar', name: 'Square Wave', about: 'A square wave, and the first n sines that add up to it.', lines: ['y = 2sign(sin x)', 'y = 8/π Σ(k, 1, n, sin((2k − 1)x)/(2k − 1))'], vars: { n: { value: 7, min: 1, max: 30, step: 1 } } },
  { mode: 'planar', name: 'Fresnel Integral', about: 'cos(x²), and the area under it from 0 to x, added up in intervals of size h: large ones go wrong where it wiggles fast.', lines: ['y = cos(x²)', 'y = ∫(s, 0, x, cos(s²), h)'], vars: { h: { value: 0.1, min: 0.05, max: 2 } } },
  { mode: 'planar', name: 'Bell Curve', about: 'A normal distribution, taller than life: m is its mean, s its spread.', lines: ['y = 4e^(−(x − m)²/(2s²))'], vars: { m: { value: 0, min: -4, max: 4 }, s: sweep(1, 0.3, 2.5) } },
  { mode: 'planar', name: 'Beats', about: 'Two waves of nearly the same pitch, swelling and fading as they add.', lines: ['y = 2sin(a x) + 2sin(b x)'], vars: { a: { value: 9, min: 1, max: 12 }, b: { value: 10, min: 1, max: 12 } } },
  { mode: 'planar', name: 'Circle to Sine', about: 'A point going round a circle draws a sine wave by its height.', lines: ['(x + 4)² + y² = 4', '(2cos(t) − 4, 2sin t)', '(u, 2sin(t − u))', '(0, 2sin t)'], vars: { t: turn } },
  { mode: 'planar', name: 'Cycloid', about: 'The path of a point on the rim of a rolling wheel.', lines: ['(u − sin(u) − π, 1 − cos u)', '(x − t + π)² + (y − 1)² = 1', '(t − sin(t) − π, 1 − cos t)', 'y = 0'], vars: { t: turn } },
  { mode: 'planar', name: 'Conic Sections', about: 'One equation for every conic. a below 1: an ellipse, 1: a parabola, above 1: a hyperbola\'s branch.', lines: ['√(x² + y²) = a(x + 2)', '(0, 0)'], vars: { a: sweep(0.6, 0.1, 2) } },
  { mode: 'planar', name: 'Elliptic Curve', about: 'The kind of curve cryptography uses. It splits in two as b changes.', lines: ['y² = x³ − 3x + b'], vars: { b: sweep(1, -4, 4) } },
  { mode: 'planar', name: 'Heart', about: 'A filled heart, as an inequality.', lines: ['((x/3)² + (y/3)² − 1)³ < (x/3)²(y/3)³'] },
  { mode: 'planar', name: 'Spirograph', about: 'A circle going round a circle, a times as fast.', lines: ['(3cos(u) + 1.5cos(a u), 3sin(u) − 1.5sin(a u))'], vars: { a: { value: 6, min: 1, max: 15, step: 1 } } },
  { mode: 'planar', name: 'Lissajous', about: 'Two swings at right angles, a and b times as fast.', lines: ['(5sin(a u + t), 5sin(b u))'], vars: { a: { value: 3, min: 1, max: 8, step: 1 }, b: { value: 2, min: 1, max: 8, step: 1 }, t: turn } },
  { mode: 'planar', name: 'Regions', about: 'Inequalities, filled where they hold, with a parabola.', lines: ['x² + y² < 9', '1 ≤ |x| + |y| ≤ 5', 'y = x²−4'] },
  { mode: 'planar', name: 'Woven Curves', about: 'An equation with endless separate pieces.', lines: ['sin(x² + y²) = cos(x y)'] },
  { mode: 'planar', name: 'Passing Pulses', about: 'Two pulses passing through each other.', lines: ['y = 3e^(−(x−t+5)²) + 3e^(−(x+t−5)²)'], vars: { t: sweep(3, 0, 10) } },

  { mode: 'space', name: 'Saddle', about: 'Up along x, down along y.', lines: ['z = (x² − y²)/5'] },
  { mode: 'space', name: 'Monkey Saddle', about: 'A saddle with a third dip, for the tail.', lines: ['z = (x³ − 3x y²)/25'] },
  { mode: 'space', name: 'Ripples', about: 'Rings spreading from the middle and fading.', lines: ['z = 4sin(2r − 3t)/(1 + r)'], formulas: { r: '√(x² + y²)' }, vars: { t: turn } },
  { mode: 'space', name: 'Interference', about: 'Ripples from two places, 2a apart, adding and cancelling.', lines: ['z = sin(3√((x−a)²+y²) − 3t)/2 + sin(3√((x+a)²+y²) − 3t)/2'], vars: { a: { value: 2, min: 0, max: 4 }, t: turn } },
  { mode: 'space', name: 'Sliced Sphere', about: 'A sphere with a plane moving through it.', lines: ['x² + y² + z² = 16', 'z = a'], vars: { a: sweep(1, -4.5, 4.5) } },
  { mode: 'space', name: 'Hyperboloids', about: 'One piece when a is above 0, two when it\'s below, a cone between.', lines: ['x² + y² − z² = a'], vars: { a: sweep(2, -4, 4) } },
  { mode: 'space', name: 'Merging Spheres', about: 'Two blobs that join as they near each other.', lines: ['1/((x−a)²+y²+z²) + 1/((x+a)²+y²+z²) = 0.4'], vars: { a: sweep(2, 0, 4) } },
  { mode: 'space', name: 'Heart', about: 'A heart as one equation.', lines: ['((x/3)² + (y/2)² + (z/3)² − 1)³ = (x/3)²(z/3)³ + (y/3)²(z/3)³/9'] },
  { mode: 'space', name: 'Tanglecube', about: 'A quartic surface: a cube of eight joined blobs.', lines: ['x⁴ − 5x² + y⁴ − 5y² + z⁴ − 5z² + a = 0'], settings: { box: { x: [-3, 3], y: [-3, 3], z: [-3, 3] } }, vars: { a: { value: 11.8, min: 6, max: 18 } } },
  { mode: 'space', name: 'Gyroid', about: 'A minimal surface that repeats every way, found in butterfly wings.', lines: ['sin x cos y + sin y cos z + sin z cos x = a'], vars: { a: { value: 0, min: -1.4, max: 1.4 } } },
  { mode: 'space', name: 'Schwarz P', about: 'Another repeating minimal surface (nearly): a grid of tunnels.', lines: ['cos x + cos y + cos z = a'], vars: { a: { value: 0, min: -0.9, max: 0.9 } } },
  { mode: 'space', name: 'Torus and Its Knot', about: 'A ring, and a trefoil knot wound around it.', lines: ['((3+cos v)cos u, (3+cos v)sin u, sin v)', '((3+1.2cos(3u))cos(2u), (3+1.2cos(3u))sin(2u), 1.2sin(3u))'] },
  { mode: 'space', name: 'Möbius Strip', about: 'A band with a half twist: one side, one edge.', lines: ['((3 + v cos(u/2))cos u, (3 + v cos(u/2))sin u, v sin(u/2))'], settings: { domain: { v: [-1.3, 1.3] } } },
  { mode: 'space', name: 'Klein Bottle', about: 'A closed surface with no inside, in its figure-eight form.', lines: ['((3 + 1.5cos(u/2)sin v − 1.5sin(u/2)sin(2v))cos u, (3 + 1.5cos(u/2)sin v − 1.5sin(u/2)sin(2v))sin u, 1.5sin(u/2)sin v + 1.5cos(u/2)sin(2v))'] },
  { mode: 'space', name: 'Helicoid to Catenoid', about: 'A spiral ramp bends into a soap film between two rings, without stretching.', lines: ['(2cos(a)sinh(v)sin(u) + 2sin(a)cosh(v)cos(u), 2sin(a)cosh(v)sin(u) − 2cos(a)sinh(v)cos(u), 2u cos(a) + 2v sin(a))'], settings: { domain: { u: [-Math.PI, Math.PI], v: [-1.2, 1.2] } }, vars: { a: sweep(0, 0, Math.PI / 2) } },
  { mode: 'space', name: 'Double Helix', about: 'Two strands, half a turn apart, that turn with time.', lines: ['(2cos(u + t), 2sin(u + t), u/2)', '(−2cos(u + t), −2sin(u + t), u/2)'], settings: { domain: { u: [-10, 10] } }, vars: { t: turn } },

  { mode: 'polar', name: 'Cardioid', about: 'The heart-shaped curve light makes in a cup.', lines: ['r = 2(1 + cos θ)'] },
  { mode: 'polar', name: 'Limaçon', about: 'A dent becomes a loop when a passes 2.', lines: ['r = 2 + a cos θ'], vars: { a: sweep(3, 0, 3) } },
  { mode: 'polar', name: 'Rose', about: 'a petals when a is odd, 2a when it\'s even.', lines: ['r = 4cos(a θ)'], vars: { a: { value: 4, min: 1, max: 12, step: 1 } } },
  { mode: 'polar', name: 'Turning Rose', about: 'A rose of three petals, turning.', lines: ['r = 4cos(3θ + t)'], vars: { t: turn } },
  { mode: 'polar', name: 'Butterfly', about: 'Temple Fay\'s butterfly curve, over 12 turns.', lines: ['r = e^(sin θ) − 2cos(4θ) + sin((2θ−π)/24)^5'], settings: { domain: { theta: [0, 12 * TAU] } } },
  { mode: 'polar', name: 'Heart', about: 'A heart as one polar curve.', lines: ['r = 2 − 2sin θ + sin(θ)√|cos θ|/(sin θ + 1.4)'] },
  { mode: 'polar', name: 'Even Spiral', about: 'Archimedes\' spiral: its turns are the same distance apart.', lines: ['r = θ/5'], settings: { domain: { theta: [0, 3 * TAU] } } },
  { mode: 'polar', name: 'Growing Spiral', about: 'A logarithmic spiral, the same shape at every size, like a nautilus.', lines: ['r = e^(θ/5)/10'], settings: { domain: { theta: [-TAU, 3 * TAU] } } },
  { mode: 'polar', name: 'Lemniscate', about: 'Bernoulli\'s figure of eight, as an equation in r².', lines: ['r² = 16cos(2θ)'] },
  { mode: 'polar', name: 'Orbit', about: 'An ellipse seen from its focus, where the sun is. a is how stretched it is.', lines: ['r = 2/(1 + a cos θ)', '(2/(1 + a cos t), t)', '(0, 0)'], vars: { a: { value: 0.5, min: 0, max: 0.9 }, t: turn } },
  { mode: 'polar', name: 'Gear', about: 'Twelve teeth, turning.', lines: ['r = 3 + 0.3tanh(6sin(12θ − t))', 'r < 1'], vars: { t: turn } },
  { mode: 'polar', name: 'Flower', about: 'A filled region between a circle and a wave around it.', lines: ['1 < r < 3 + sin(6θ)', 'r < 0.8'] },

  { mode: 'space_polar', name: 'Spherical Harmonic', about: 'One of the patterns a sphere can ring in.', lines: ['r = 4|sin(φ)² cos(φ) cos(2θ)| 2.6'] },
  { mode: 'space_polar', name: 'Electron Orbital', about: 'The angular shape of the d z² orbital: two lobes and a ring.', lines: ['r = 2|3cos(φ)² − 1|'] },
  { mode: 'space_polar', name: 'Antenna Pattern', about: 'How strongly a small upright antenna sends each way: nothing straight up.', lines: ['r = 4sin(φ)²'] },
  { mode: 'space_polar', name: 'Apple', about: 'A cardioid turned around its axis.', lines: ['r = 2(1 − cos φ)'] },
  { mode: 'space_polar', name: 'Pumpkin', about: 'A flattened sphere with ten ribs.', lines: ['r = 4(1 − 0.15|cos(5θ)|)(0.7 + 0.3sin φ)'] },
  { mode: 'space_polar', name: 'Pulsing Star', about: 'A sphere whose bumps swell in and out.', lines: ['r = 3 + sin(t) sin(5φ) cos(5θ)'], vars: { t: turn } },
  { mode: 'space_polar', name: 'Sphere and Cone', about: 'The plainest equations here: r is constant on a sphere, φ on a cone.', lines: ['r = 3', 'φ = a'], vars: { a: sweep(0.8, 0.2, 2.9) } },
  { mode: 'space_polar', name: 'Seashell', about: 'r grows as θ goes around twice.', lines: ['r = θ/4 · sin(φ)²'], settings: { domain: { theta: [0, 2 * TAU] } } },
  { mode: 'space_polar', name: 'Cylindrical Drum', about: 'Waves on a round skin, in cylindrical coordinates.', lines: ['z = 2cos(r − t) cos(3θ)'], settings: { system: 'cylindrical' }, vars: { t: turn } },
  { mode: 'space_polar', name: 'Vase', about: 'A radius that changes with height, in cylindrical coordinates.', lines: ['r = 2 + sin z'], settings: { system: 'cylindrical' } },
  { mode: 'space_polar', name: 'Twisted Column', about: 'Five flutes winding up a column, in cylindrical coordinates.', lines: ['r = 2.5 + 0.5cos(5θ + z − t)'], settings: { system: 'cylindrical' }, vars: { t: turn } },
  { mode: 'space_polar', name: 'Spiral Ramp', about: 'Height grows with the angle, over two turns, in cylindrical coordinates.', lines: ['z = θ/2'], settings: { system: 'cylindrical', domain: { theta: [-TAU, TAU] } } },
  { mode: 'space_polar', name: 'Gravity Well', about: 'The potential around a mass, in cylindrical coordinates.', lines: ['z = 3 − 4/r'], settings: { system: 'cylindrical' } },

  { mode: 'complex', name: 'Zeros and Poles', about: 'Dark at the zeros ±2, bright at the poles ±2i. The colours go round each, opposite ways.', lines: ['(z² − 4)/(z² + 4)'] },
  { mode: 'complex', name: 'Powers of z', about: 'The colours go round a times. Between whole numbers there\'s a cut.', lines: ['z^a', '|z| = 1'], vars: { a: sweep(2, -4, 4) } },
  { mode: 'complex', name: 'Roots of Unity', about: 'The five fifth roots of 1, evenly around the unit circle.', lines: ['z^5 − 1', 'z = e^(i u)', 'e^(i t)'], vars: { t: turn } },
  { mode: 'complex', name: 'Exponential', about: 'Size grows to the right; the colours repeat every 2πi upwards.', lines: ['e^z'] },
  { mode: 'complex', name: 'Sine', about: 'The usual zeros along the real axis, and growth away from it.', lines: ['sin z'] },
  { mode: 'complex', name: 'Logarithm', about: 'Raised to its imaginary part: one turn of a spiral ramp, with a cliff at the cut.', lines: ['ln z'], settings: { height: 'im', box: { z: [-4, 4] } } },
  { mode: 'complex', name: 'Saddle in z²', about: 'The real part of z² is x² − y²: a saddle.', lines: ['z²/4'], settings: { height: 're', box: { z: [-5, 5] } } },
  { mode: 'complex', name: 'Gamma Function', about: 'The factorial for complex numbers, with poles at 0, −1, −2, …', lines: ['gamma(z)'], settings: { height: 'abs' } },
  { mode: 'complex', name: 'Zeta\'s First Terms', about: 'The first six terms of the Riemann zeta function.', lines: ['1 + 2^(−z) + 3^(−z) + 4^(−z) + 5^(−z) + 6^(−z)'] },
  { mode: 'complex', name: 'Essential Singularity', about: 'Near 0 it takes nearly every value, endlessly often.', lines: ['e^(a/z)'], vars: { a: { value: 3, min: 0.5, max: 6 } } },
  { mode: 'complex', name: 'Möbius Transform', about: 'Sends a to 0 and −a to infinity. The curve is where its size is 1.', lines: ['(z − a)/(z + a)', '|(z − a)/(z + a)| = 1', '|(z − a)/(z + a)| = 1/2'], vars: { a: { value: 2, min: 0.5, max: 4 } } },
  { mode: 'complex', name: 'Wing from a Circle', about: 'Joukowski\'s map z + 1/z turns the circle into a wing\'s outline.', lines: ['1.5(1.12e^(i u) − 0.1 + 0.08i + 1/(1.12e^(i u) − 0.1 + 0.08i))', '1.5(1.12e^(i u) − 0.1 + 0.08i)'] },
  { mode: 'complex', name: 'Turning Poles', about: 'Five poles going around.', lines: ['1/((z/2)^5 − e^(i t))'], vars: { t: turn } },
  { mode: 'complex', name: 'Mandelbrot Set', about: 'q² + z/3 done six times over, from 0. The set is where that stays small.', lines: ['f(f(f(f(f(f(0))))))', 'f(q) = q² + z/3'] },
  { mode: 'complex', name: 'Julia Set', about: 'q² + a + b i done five times over, from z/3. Move a and b to reshape it.', lines: ['f(f(f(f(f(z/3)))))', 'f(q) = q² + a + b i'], vars: { a: { value: -0.75, min: -1.5, max: 0.5 }, b: { value: 0.15, min: -1, max: 1 } } },
  { mode: 'complex', name: 'Newton\'s Method', about: 'Four steps of Newton\'s method on z³ = 1. Each colour ends at its own root.', lines: ['n(n(n(n(z))))', 'n(q) = (2q³ + 1)/(3q²)'] },
];
