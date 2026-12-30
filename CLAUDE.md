# graphing-calculator-threejs

The menu, its look, controls and XR follow our other three.js projects: ../threejs-ui (README.md, LOOK.md, CONTROLS.md, CAMERA.md, XR.md; DRIFT.md for where this differs). Copied from there or a sibling unchanged, so change them at their source: src/eye/, controlsGuide.js, gamepads.js, gyro.js, headerLabel.js, keepPlace.js, perf.js, stepCell.js, theme.js, toggle.*, viewKeys.js. Background → Solid is the theme's paper.
Dev server: http://localhost:5179, preview: http://localhost:5279. `npm test` runs test/.

- `src/math/`: parse.js (text → tree), real.js (tree → JS), complex.js (tree → JS closures and GLSL), analyze.js (what each line is, per mode).
- `src/plot/`: sample.js (curves, marching squares, surface nets; pure), objects.js (three.js objects), Engine.js (views, frame, hover, SBS, head tracking), save3d.js (File → Save 3D: a .glb), pad.js (gamepad), xr.js (the session: hands, panels, the graph in the room), xrPanel.js (a menu drawn on a canvas), labels.js (3D text in XR), controllerGuide.js.
- `src/menu.js`: every panel as plain data, drawn by Hud.jsx windowed and xrPanel.js in XR. GraphPanel.jsx is windowed only; `graphMenu` is its XR version, and `src/keyboard.js` the keyboard it types with.
- `src/store.js`: one mutable state, changed through `update()`; playing values go through `live()` without React.
- In dev, `window.engine` and `window.store` are the app's own (importing /src/store.js in the console may give a second copy).
