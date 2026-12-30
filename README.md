# Graphing Calculator

Graphs drawn with [three.js](https://threejs.org): 2D, 3D, 2D polar, 3D polar and complex, with sliders and time, on the screen or in XR. Built with React and Vite.

```sh
npm install
npm run dev      # http://localhost:5179
npm test         # the maths and the sampling
npm run build    # static site in dist/ (relative paths, any host)
```

## What can be typed

| Graph Type | Lines |
| --- | --- |
| 2D | `y = x²`, `x = y²`, `x² + y² = 4`, `y < sin x`, `1 < x² + y² ≤ 4`, a point `(1, 2)`, a curve `(cos u, sin u)` |
| 3D | `z = x y` (or `x =`, `y =`), `x² + y² + z² = 9`, a curve `(cos u, sin u, u)`, a surface in `u` and `v`. An inequality shows its boundary |
| 2D Polar | `r = 1 + cos θ`, `r < 2`, `θ = π/4`, points and curves `(r, θ)` |
| 3D Polar | Spherical `r = f(θ, φ)` (θ around the z axis, φ down from it), or cylindrical `z = f(r, θ)`, `r = f(θ, z)`; equations such as `φ = π/4` |
| Complex | `f(z)` coloured by its angle and size, flat or raised to \|w\|, Re w or Im w; `\|z\| = 1`; a curve `e^(i u)`; a number `1 + 2i` |

- **Graph Type** at the top of Graph picks one of these. 3D Polar and Complex also have a **Graph Variant**: spherical or cylindrical; flat or raised. **Examples** lists some for each type; point at one to read what it shows and its equations.
- `2x`, `a sin x`, `sin²`-style `sin^2 x`, `|x|`, `5!` and `√` all work; `theta`, `phi`, `pi`, `sqrt` turn into their symbols. Letters run together are multiplied (`ax` is a·x) unless they're a variable's name.
- Functions: sin cos tan sec csc cot, asin…, sinh…, exp ln log log2 (`log(x, base)`), sqrt cbrt, abs sign floor ceil round min max mod gamma, `if(condition, a, b)`; in Complex also re im arg conj.
- **Sums**: `Σ(k, 1, n, sin(k x)/k)` adds up what's last for k = 1, 2, … n. Type `sum(` for Σ. The letter is the sum's own, whatever it means elsewhere.
- **Integrals**: `∫(s, 0, x, cos(s²))` integrates over s from 0 to x. Type `int(` for ∫. It's worked out in 64 intervals, or give their size last: `∫(s, 0, x, cos(s²), 0.1)`; smaller is finer and slower. Not in Complex.
- There's a limit to what one point may add up (20,000 values along a curve, 5,000 on a surface or a 2D equation, 600 for a 3D equation, 250 terms in Complex; an integral takes two an interval, and one inside another multiplies). Past it the line says so.
- `f(x) = x² + 1` defines f for the other lines, `k = 2a` a constant. A line with only numbers in it shows its value.
- **Variables**: any other letter offers to add a slider. Each has its value, minimum and maximum in boxes (which take sums, like `2π`), an optional step, and a play button. Or a variable can be a formula (Variables → Add Formula): with `r = √(x² + y²)`, `z = sin(r − t)` makes ripples. A formula can use the coordinates, `t`, sliders and other formulas, and belongs to its graph type. Typed as an equation, `r = √(x² + y²)` offers to become one.
- **Time** is `t`. It plays at so many units a second, and loops, bounces or stops (At End); Space plays and pauses it, except while you type in a box; on a graph without `t`, it plays and pauses the variables that graph uses.
- Drag and scroll to move a 2D graph. On a 3D one, left-drag (or Shift + right-drag) turns the graph about its middle, wherever you've panned to; right-drag looks round from where you are, and middle-drag pans. Point at a graph to read it. On a 3D graph, Shift + scroll zooms its ranges instead of the camera, about the part of the graph under the pointer (else about the middle), and Shift + middle-drag slides them; Reset View puts them back. The graph is kept in this browser; File → Copy Link copies one that holds all of it. Graph's parts (Ranges, Equations, Time, Variables) open and close on their own, and stay as you leave them; Reset View is in Ranges.

## Options

- **File**: Save Image (a PNG), Save 3D (a 3D graph as a `.glb` model, a metre across, cut to its box, with its axes; without the lines Surface Grid draws), Copy Link.
- **Drawing**: detail, lines, grids, surfaces; what does nothing in the graph shown is off. **Controls**: Orbit (what a finger, the gamepad's stick and the gyro turn a 3D graph round; the mouse has a button for each), the gamepad and its gyro, and the camera's Head Tracking and Head Turning (3D graphs only). **Display**: theme, side-by-side 3D, background, VSync, XR resolution. **Accessibility**: volume, vibration, text size, labels on the XR controllers.
- `Alt+2` / `Alt+3`: Normal / 3D: SBS (Half). `Alt+P`: Performance. `Alt+C`: Camera Tracking, once a camera is chosen.
- **Gamepad**: Start opens Options. The sticks move a flat graph; on a 3D one the left slides, the right turns. LT / RT zoom, LB / RB change the graph type, A plays time, X resets the view, Y switches Orbit.

## XR

With a headset or an AR phone, the last button on the left enters XR (it needs https, or localhost).

- A 3D graph is a box a metre across; a flat one is a sheet of paper before you. Point at a graph to read it.
- Hold a grip to move the graph, both to turn and scale it. The right stick turns and scales it too, the left walks. A plays time, X brings the graph back before you.
- The menus are on the left controller: B or Y opens Options, and Graph has the graph type and variant, examples, time and variables (below). Grip a panel to take it off; double tap the grip to dock it.
- **Typing**: in Graph, press an equation, Add Equation, or a variable's name for a keyboard with letters, numbers, operations and functions (More has the rest). The graph follows as you type; press the text to move the caret. Add makes sliders for new letters. A variable's keyboard sets its value, limits and step. Done, B or Y closes it, and a grip moves it.
- Background → Passthrough shows the room, chosen before entering.

A curve that only touches 0 without crossing it, like `(x − y)² = 0`, isn't found: equations are drawn where their two sides change places.
