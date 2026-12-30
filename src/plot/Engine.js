import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { current, live, results, save, state, subscribe, subscribeLive, time, update, values } from '../store.js';
import { getTheme, subscribeTheme, ui } from '../theme.js';
import { HeadTracker } from '../eye/head.js';
import { turnCamera } from '../eye/turnCamera.js';
import { MODES } from '../examples.js';
import { takeGyro } from '../gyro.js';
import { menuNav } from '../menu.js';
import { perfFrameEnd, perfFrameStart, setPerf } from '../perf.js';
import { Labels } from './labels.js';
import { Domain, FatLines, Fill, Surface, behind, dropBehind } from './objects.js';
import { dash, format, gridSurface, mapX, mapY, mapZ, marchingSquares, niceStep, sampleCurve, surfaceNets, ticks } from './sample.js';
import { Pad } from './pad.js';
import { XRPlay } from './xr.js';

// Draws the state (store.js). In 2D a world unit is a CSS pixel, measured from the middle of the window; in 3D
// the box is about 10 units across, centred on the origin, z up. Each line's plot remembers what it was made
// from (`signature`) and is made again only when that changes. Everything drawn is in `world`: windowed, the scene's own
// units; in XR (xr.js) it's set on `stand`, the graph in the room: the box (z up) 1 m across, or the flat graph as a sheet
// of paper PAGE's size, the 2D labels on a plane before it.
//
// `size` is what one eye sees, in CSS pixels: the window; 3D: SBS (Half), the window, drawn squeezed into each half;
// (Full), half the window. A 3D graph's unit is 0.1 m, windowed too: that's what 3D Depth and Head Tracking go by.

const UP = new THREE.Vector3(0, 0, 1);
const PAPER = { light: '#fbfcfe', dark: '#0c101a', green: '#071a11', pink: '#fff5fa' };
const QUALITY = { low: { grid: 64, nets: 32, cell: 8 }, medium: { grid: 120, nets: 52, cell: 5 }, high: { grid: 220, nets: 84, cell: 3 } };
const TAU = 2 * Math.PI;
const AXES = ['x', 'y', 'z'];
export const UNIT = 0.1; // m
const PAGE = { w: 1120, h: 800, across: 1.2 }; // the flat graph in XR: pixels, and metres
const PAGE_SHARP = 1.5; // its labels' pixels to one of those
const XR_LINE = 0.0012; // m a pixel of Line Width is in XR
const EYES = 0.064; // m between them
const TURN_RATE = 2; // radians a second at a stick's full tilt
const MOVE_RATE = 600; // pixels a second

const AXIS_COLORS = ['#ff5a5f', '#1fa87a', '#3d8bff'];

export class Engine {
  constructor(host, options) {
    this.host = host;
    this.options = { ...options, textScale: options.textSize };
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // (alpha: Passthrough)
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.localClippingEnabled = true;
    this.overlay = document.createElement('canvas');
    this.overlay.className = 'labels';
    this.pen = this.overlay.getContext('2d');
    host.append(this.renderer.domElement, this.overlay);
    const canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.flatCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    this.camera.up.set(0, 0, 1);
    this.homeCamera();
    const lamp = new THREE.DirectionalLight('#ffffff', 2.2);
    lamp.position.set(3, 5, 8);
    this.camera.add(lamp);
    lamp.target.position.set(0, 0, -10);
    this.camera.add(lamp.target);
    this.lamp = lamp;
    this.scene.add(this.camera, new THREE.HemisphereLight('#ffffff', '#8890a8', 1.5));
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 150;
    // (one finger and the left button turn it by Orbit: turn, below)
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: null };
    this.controls.enableRotate = false; // (nor by Shift + middle-drag)
    this.controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('start', () => { this.turned = true; });
    this.controls.addEventListener('change', () => { this.stale = true; });

    this.half = [5, 5, 5];
    this.sides = AXES.flatMap((_, a) => [1, -1].map((s) => new THREE.Plane(new THREE.Vector3().setComponent(a, s), 5)));
    this.planes = this.sides.map((p) => p.clone()); // (the box's sides where they are in the scene: what the materials are cut by)
    this.wheel = { left: 0, at: [0, 0], kind: 'flat' }; // the wheel's zoom still to come (a logarithm), and where it's about; kind: 'flat', 'camera' or 'range' (Shift, 3D)
    this.shared = { uHalf: { value: 5 }, uSpectrum: { value: 0 }, uGrid: { value: 1 } };
    this.plots = new Map();
    this.frame = new THREE.Group();
    this.stand = new THREE.Group();
    this.world = new THREE.Group();
    this.scene.add(this.stand.add(this.world.add(this.frame)));
    this.pair = [0, 1].map(() => Object.assign(new THREE.PerspectiveCamera(), { matrixAutoUpdate: false }));
    // XR's flat graph: the paper, and the labels' canvas on a plane before it
    this.overlayTexture = new THREE.CanvasTexture(this.overlay);
    this.overlayTexture.colorSpace = THREE.SRGBColorSpace;
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(PAGE.w, PAGE.h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
    this.paper.position.z = -4;
    this.sheet = new THREE.Mesh(this.paper.geometry, new THREE.MeshBasicMaterial({ map: this.overlayTexture, transparent: true, depthWrite: false, toneMapped: false }));
    this.sheet.position.z = 6;
    this.sheet.renderOrder = 8;
    this.paper.visible = this.sheet.visible = false;
    this.world.add(this.paper, this.sheet);
    this.labels = new Labels(this.scene);
    this.head = new HeadTracker();
    this.head.setSmoothing(options.headSmoothing, options.eyeSmoothing);
    this.headSource = null; // () => the camera's latest frame (eye/tracker.js)
    this.pad = new Pad();
    this.pending = { right: 0, down: 0, object: true }; // a drag's turn still to take
    this.resting = false; // (Camera Tracking's panel has the pad)
    this.onEvent = null; // (type): 'xrStart', 'xrEnd', 'xrMenu', 'orbit'
    this.size = { w: 1, h: 1 };
    this.inset = 0;
    this.under = 0;
    this.right = 0;
    this.pointers = new Map();
    this.pointer = null;
    this.stale = true;

    this.stop = [subscribe(() => { this.stale = true; }), subscribeLive(() => { this.stale = true; }), subscribeTheme(() => { this.frameKey = ''; this.stale = true; })];
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.listen(canvas);
    this.clock = performance.now();
    this.xr = new XRPlay(this);
    this.running = true;
    setPerf({ renderer: this.renderer });
    this.schedule();
  }

  /** The frames: one a refresh; VSync off, one after another while there's anything new to draw. */
  schedule() {
    this.renderer.setAnimationLoop(null);
    const turn = (this.loop = {}); // (the one before stops)
    if (!this.running) return;
    if (this.options.vsync || this.presenting) { this.renderer.setAnimationLoop((t) => this.tick(t)); return; }
    const channel = new MessageChannel();
    const step = () => {
      if (this.loop !== turn) return;
      if (this.tick()) channel.port2.postMessage(0);
      else requestAnimationFrame(step);
    };
    channel.port1.onmessage = step;
    step();
  }

  get presenting() { return Boolean(this.xr?.session); }

  dispose() {
    this.running = false;
    this.listening.abort();
    this.loop = null;
    this.xr.exit();
    setPerf({ renderer: null });
    this.renderer.setAnimationLoop(null);
    this.labels.dispose();
    this.stop.forEach((f) => f());
    this.observer.disconnect();
    this.controls.dispose();
    for (const p of this.plots.values()) this.drop(p);
    this.clearFrame();
    this.renderer.dispose();
    this.host.replaceChildren();
  }

  setOptions(options) {
    const before = this.options;
    this.options = { ...options, textScale: options.textSize };
    this.head.setSmoothing(options.headSmoothing, options.eyeSmoothing);
    this.frameKey = '';
    this.stale = true;
    if (options.view !== before.view) this.resize();
    if (options.vsync !== before.vsync) this.schedule();
    if (options.background === 'skybox') this.loadSky();
  }

  loadSky() {
    if (this.sky !== undefined) return;
    this.sky = null; // (till it's here)
    new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}img/space.jpg`, (t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      t.colorSpace = THREE.SRGBColorSpace;
      this.sky = t;
      this.frameKey = '';
      this.stale = true;
    });
  }

  /** Where the head's home is (Set Home Position). */
  setHome(home) { this.head.setHome(home); }

  /** 3D: SBS: 'half', 'full', or null. */
  get sbs() { return this.presenting ? null : { sbs: 'half', sbsFull: 'full' }[this.options.view] ?? null; }

  /** The left `inset`, the bottom `under` and the `right` pixels of the window are the panels', open or closed: the graph is centred in the rest. */
  setInset(inset, under, right) {
    if (inset === this.inset && under === this.under && right === this.right) return;
    Object.assign(this, { inset, under, right });
    this.stale = true;
    if (this.presenting) return; // (resize places it, out of XR)
    this.placeCamera();
    if (!this.turned) this.homeCamera();
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (this.presenting) {
      // (the headset sizes its own picture; the flat graph is a page's size there)
      this.size = { w: PAGE.w, h: PAGE.h };
      this.overlay.width = PAGE.w * PAGE_SHARP;
      this.overlay.height = PAGE.h * PAGE_SHARP;
      this.ratio = PAGE_SHARP;
      this.overlayTexture.dispose(); // (its size on the GPU is another)
      this.stale = true;
      return;
    }
    this.size = { w: this.sbs === 'full' ? w / 2 : w, h };
    this.renderer.setSize(w, h);
    const ratio = this.ratio = window.devicePixelRatio || 1;
    this.overlay.width = w * ratio;
    this.overlay.height = h * ratio;
    const across = this.size.w;
    Object.assign(this.flatCamera, { left: -across / 2, right: across / 2, top: h / 2, bottom: -h / 2 });
    this.flatCamera.updateProjectionMatrix();
    this.placeCamera();
    if (!this.turned) this.homeCamera();
    this.stale = true;
  }

  placeCamera() {
    const { w, h } = this.size;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, (this.right - this.inset) / 2, this.under / 2, w, h);
  }

  homeCamera() {
    // (far enough that the box fits what the panel leaves of the window)
    const { w, h } = this.size ?? { w: 1, h: 1 };
    const room = Math.min(1, (w - (this.inset ?? 0) - (this.right ?? 0)) / h / 1.1, (1.2 * (h - (this.under ?? 0))) / h);
    this.camera.position.set(9.5, -14.5, 9.5).multiplyScalar(1.3 / Math.max(0.3, room));
    this.controls?.target.set(0, 0, 0);
    this.controls?.update();
  }

  // ---- the view

  get solid() {
    const m = current();
    return state.mode === 'space' || state.mode === 'space_polar' || (state.mode === 'complex' && m.height !== 'flat');
  }

  /** What 2D shows: the middle's value and the units a pixel is, each way. */
  get view() {
    const v = current().view;
    if (v) return v;
    const s = 13 / Math.min(this.size.w - this.inset - this.right, this.size.h - this.under);
    return { cx: ((this.right - this.inset) / 2) * s, cy: (-this.under / 2) * s, sx: s, sy: s };
  }

  setView(v) {
    if (![v.cx, v.cy].every((c) => Math.abs(c) < 1e12) || ![v.sx, v.sy].every((s) => s > 1e-13 && s < 1e9)) return;
    // (finer than doubles can tell apart there)
    if (v.sx < Math.abs(v.cx) * 1e-13 || v.sy < Math.abs(v.cy) * 1e-13) return;
    current().view = v;
    this.stale = true;
    save();
    live();
  }

  resetView() {
    this.wheel.left = 0;
    if (this.solid) {
      // (a pan still gliding, and a turn still easing, stop)
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
      this.pending.right = this.pending.down = 0;
      this.turned = false;
      this.homeCamera();
      // the ranges Shift + scroll zoomed, unless they've been set since
      const { zoomed: z } = this;
      if (z?.m === current() && z.now === JSON.stringify(z.m.box)) z.m.box = z.from;
      this.zoomed = null;
    }
    current().view = null;
    this.stale = true;
    save();
    live();
  }

  /** 2D: what x and y run over in the part of the window that isn't the panels' (open or closed). */
  ranges() {
    const { cx, cy, sx, sy } = this.view;
    const { w, h } = this.size;
    return { x: [cx + (this.inset - w / 2) * sx, cx + (w / 2 - this.right) * sx], y: [cy + (this.under - h / 2) * sy, cy + (h / 2) * sy] };
  }

  setRange(axis, [a, b]) {
    this.wheel.left = 0;
    const v = { ...this.view };
    const { w, h } = this.size;
    if (axis === 'x') { v.sx = (b - a) / (w - this.inset - this.right); v.cx = b - (w / 2 - this.right) * v.sx; } else { v.sy = (b - a) / (h - this.under); v.cy = b - (h / 2) * v.sy; }
    this.setView(v);
  }

  equalAxes() { const v = this.view; this.setView({ ...v, sy: v.sx }); }

  zoom(px, py, by) {
    const v = this.view;
    const dx = px - this.size.w / 2;
    const dy = this.size.h / 2 - py;
    this.setView({ sx: v.sx * by, sy: v.sy * by, cx: v.cx + dx * v.sx * (1 - by), cy: v.cy + dy * v.sy * (1 - by) });
  }

  /** 3D: as many times as far from what it turns about. */
  dolly(by) {
    const { camera, controls: { target, minDistance, maxDistance } } = this;
    const away = camera.position.distanceTo(target);
    camera.position.sub(target).multiplyScalar(Math.min(maxDistance, Math.max(minDistance, away * by)) / away).add(target);
    this.turned = this.stale = true;
  }

  /** 3D: new ranges, zoomed or slid with Shift; Reset View puts back those from before (unless they've been set since). */
  setBox(box) {
    const m = current();
    if (this.zoomed?.m !== m || this.zoomed.now !== JSON.stringify(m.box)) this.zoomed = { m, from: m.box };
    m.box = box;
    this.zoomed.now = JSON.stringify(box);
    this.stale = true;
    save();
    live();
  }

  /** 3D: the ranges slid so that what's `depth` before the camera goes `right` and `down` pixels. */
  slideBox(right, down, depth) {
    const m = current();
    const { camera, map, size: { h } } = this;
    const k = (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / h;
    const [x, y] = [0, 1].map((i) => new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, i));
    const by = x.multiplyScalar(right * k).addScaledVector(y, -down * k);
    const box = { ...m.box };
    for (const a of AXES) {
      const d = by[a] / map[`k${a}`];
      box[a] = m.box[a].map((v) => v - d);
      if (!box[a].every((v) => Math.abs(v) < 1e9 * (box[a][1] - box[a][0]))) return; // (finer than can be drawn there)
    }
    this.setBox(box);
  }

  /** 3D: the ranges about a value ([x, y, z]), which stays where it is. */
  zoomBox(about, by) {
    const m = current();
    const box = { ...m.box };
    for (const a of AXES) {
      const [from, to] = m.box[a];
      const p = about[AXES.indexOf(a)];
      box[a] = [p - (p - from) * by, p + (to - p) * by];
      const span = box[a][1] - box[a][0];
      if (!(span < 1e9 && span > 1e-9 && span > Math.abs(p) * 1e-9)) return; // (finer than can be drawn)
    }
    this.setBox(box);
  }

  /** 3D: the value of the graph under the pointer (a surface, or a curve or point close by), else the box's middle. */
  aim(at) {
    const { map, size: { w, h }, camera } = this;
    this.pointer = at;
    const hit = this.hoverSolid()?.point;
    if (hit) return [hit.x / map.kx + map.ox, hit.y / map.ky + map.oy, hit.z / map.kz + map.oz];
    let best = 14; // (pixels)
    let found = [map.ox, map.oy, map.oz];
    const o = [0, 0, 0];
    const q = new THREE.Vector3();
    for (const item of current().items) {
      const plot = this.plots.get(item.id)?.result.plot;
      if (item.hidden || (plot?.kind !== 'curve' && plot?.kind !== 'point')) continue;
      const [a, b] = plot.kind === 'curve' ? this.range(plot.param) : [0, 0];
      const n = plot.kind === 'curve' ? 1500 : 0;
      for (let i = 0; i <= n; i++) {
        plot.at(a + ((b - a) * i) / (n || 1), values[0], o);
        q.set(mapX(map, o[0]), mapY(map, o[1]), mapZ(map, o[2]));
        if (!q.toArray().every((c, k) => Math.abs(c) <= this.half[k] * 1.001)) continue;
        this.world.localToWorld(q).project(camera);
        const away = Math.hypot(((q.x + 1) / 2) * w - at[0], ((1 - q.y) / 2) * h - at[1]);
        if (away < best) { best = away; found = [...o]; }
      }
    }
    return found;
  }

  listen(canvas) {
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      // (3D: SBS: where it is in that eye's picture)
      return [this.sbs ? (x % (r.width / 2)) * (this.sbs === 'half' ? 2 : 1) : x, e.clientY - r.top];
    };
    // Shift + the middle button, 3D: the ranges slide with the pointer (before OrbitControls, which would move the camera)
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.solid || !this.controls.enabled || e.button !== 1 || !e.shiftKey) return;
      e.stopImmediatePropagation();
      canvas.setPointerCapture(e.pointerId);
      const p = at(e);
      const { map, camera } = this;
      const [x, y, z] = this.aim(p);
      const grabbed = this.world.localToWorld(new THREE.Vector3(mapX(map, x), mapY(map, y), mapZ(map, z)));
      this.wheel.left = 0;
      this.sliding = { id: e.pointerId, depth: Math.max(camera.near, -grabbed.applyMatrix4(camera.matrixWorldInverse).z) };
      this.pointers.set(e.pointerId, p);
      this.pointer = null;
      this.stale = true;
    }, { capture: true });
    canvas.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, at(e));
      this.pointer = null;
      this.stale = true;
      if (!this.solid) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = at(e);
      const was = this.pointers.get(e.pointerId);
      if (!was) { this.pointer = e.pointerType === 'touch' ? null : p; this.stale = true; return; }
      if (this.solid) {
        this.pointers.set(e.pointerId, p);
        if (this.sliding?.id === e.pointerId) { this.slideBox(p[0] - was[0], p[1] - was[1], this.sliding.depth); return; }
        // (the left button, or Shift + the right: round the graph; the right: from where you are; one finger: by Orbit)
        const touch = e.pointerType === 'touch';
        if (this.pointers.size > 1 || !(touch || e.buttons & 3)) return;
        const k = TAU / this.size.h;
        const object = touch ? this.options.orbit === 'object' : Boolean(e.buttons & 1) || e.shiftKey;
        if (object !== this.pending.object) this.pending = { right: 0, down: 0, object };
        this.pending.right += (p[0] - was[0]) * k;
        this.pending.down += (p[1] - was[1]) * k;
        return;
      }
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
      this.pointers.set(e.pointerId, p);
      const v = this.view;
      if (other) {
        // pinch: about the other finger
        const by = Math.hypot(was[0] - other[0], was[1] - other[1]) / Math.max(10, Math.hypot(p[0] - other[0], p[1] - other[1]));
        this.zoom(other[0], other[1], by);
      } else this.setView({ ...v, cx: v.cx - (p[0] - was[0]) * v.sx, cy: v.cy + (p[1] - was[1]) * v.sy });
    });
    // (no browser menu on a right-drag, one let go over a panel included, nor scrolling by the middle button)
    this.listening = new AbortController();
    const always = { capture: true, signal: this.listening.signal };
    let ours = false;
    window.addEventListener('pointerdown', (e) => { ours = e.target === canvas; }, always);
    window.addEventListener('contextmenu', (e) => { if (e.target === canvas || (ours && e.button === 2)) e.preventDefault(); }, always);
    canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
    const up = (e) => { this.pointers.delete(e.pointerId); if (this.sliding?.id === e.pointerId) this.sliding = null; this.stale = true; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { this.pointer = null; this.stale = true; });
    // (before OrbitControls, whose own wheel zoom jumps: steer eases both kinds of graph there)
    canvas.addEventListener('wheel', (e) => {
      const { solid, wheel } = this;
      if (solid && !this.controls.enabled) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const turned = e.deltaY || (e.shiftKey ? e.deltaX : 0); // (Shift makes the wheel scroll sideways)
      const d = Math.max(-120, Math.min(120, e.deltaMode === 1 ? turned * 30 : turned));
      if (!d) return;
      const kind = !solid ? 'flat' : e.shiftKey ? 'range' : 'camera';
      // (Ctrl: a trackpad's pinch, in small steps)
      const by = d * (kind === 'camera' ? (e.ctrlKey ? 0.005 : 0.0005) : 0.0016);
      const to = at(e);
      const going = wheel.kind === kind && wheel.left;
      // (what's under a still pointer is kept to the end of a scroll, else it'd slip onto what comes from behind)
      if (kind === 'range' && !(going && Math.hypot(to[0] - wheel.at[0], to[1] - wheel.at[1]) < 3)) wheel.about = this.aim(to);
      Object.assign(wheel, { left: (going || 0) + by, at: to, kind });
    }, { passive: false, capture: true });
  }

  // ---- each frame

  /** A frame: whether it drew. `t`: the animation frame's own time. (Measured for Performance.) */
  tick(t) {
    perfFrameStart(t);
    const drew = this.step();
    perfFrameEnd();
    return drew;
  }

  step() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.clock) / 1000);
    this.clock = now;
    if (this.play(dt)) { this.stale = true; live(); }
    if (this.presenting) {
      this.xr.update(dt);
      this.draw();
      return true;
    }
    this.controls.enabled = this.solid;
    this.steer(dt);
    if (this.solid) this.controls.update();
    // Head Tracking and Head Turning: a layer over where the controls have the camera, off again once it's drawn
    const { headTracking, headTurning } = this.options;
    const leaning = this.solid && (headTracking || headTurning);
    if (!leaning) {
      if (this.leaned) { this.head.reset(); this.stale = true; }
      this.leaned = false;
      if (!this.stale) return false;
      this.stale = false;
      this.draw();
      return true;
    }
    this.leaned = true;
    this.stale = false;
    const { camera } = this;
    const place = camera.position.clone();
    const facing = camera.quaternion.clone();
    this.head.read(this.headSource?.());
    const o = headTracking ? this.head.offset(dt) : null;
    const turn = headTurning ? this.head.turning(dt, this.options.turnMultiplier) : null;
    if (o) camera.position.add(new THREE.Vector3(o.x, o.y, o.z).multiplyScalar((0.01 / UNIT) * this.options.headParallax).applyQuaternion(facing));
    if (turn) turnCamera(camera, turn);
    this.draw();
    camera.position.copy(place);
    camera.quaternion.copy(facing);
    return true;
  }

  /** The view direction turned `right` and `down` (radians): the graph circled about its middle (`object`), or looked round from where you are. */
  turn(right, down, object) {
    const { camera, controls: { target } } = this;
    const v = object ? camera.position.clone().sub(target) : target.clone().sub(camera.position);
    const r = v.length();
    const lean = Math.min(Math.PI - 0.02, Math.max(0.02, Math.acos(Math.min(1, Math.max(-1, v.z / r))) + (object ? -down : down)));
    const round = Math.atan2(v.y, v.x) - right;
    if (object) {
      // (the box's middle is at 0: where you are and what you look at go round it together, so the graph stays put on the screen)
      const across = new THREE.Vector3(-v.y, v.x, 0).normalize();
      const by = lean - Math.acos(Math.min(1, Math.max(-1, v.z / r)));
      for (const p of [camera.position, target]) p.applyAxisAngle(across, by).applyAxisAngle(UP, -right);
    } else {
      v.set(Math.sin(lean) * Math.cos(round), Math.sin(lean) * Math.sin(round), Math.cos(lean)).multiplyScalar(r);
      target.copy(camera.position).add(v);
    }
    this.turned = true;
    this.stale = true;
  }

  /** The drags' turns, the gamepad and its gyro. */
  steer(dt) {
    const { pending: q, options } = this;
    const object = options.orbit === 'object';
    if (this.solid && (Math.abs(q.right) > 1e-5 || Math.abs(q.down) > 1e-5)) {
      const k = 1 - Math.exp(-dt / 0.05);
      this.turn(q.right * k, q.down * k, q.object);
      q.right *= 1 - k;
      q.down *= 1 - k;
    } else q.right = q.down = 0;
    const { wheel } = this;
    if ((wheel.kind !== 'flat') !== this.solid) wheel.left = 0;
    if (wheel.left) {
      const by = Math.abs(wheel.left) < 1e-3 ? wheel.left : wheel.left * (1 - Math.exp(-dt / 0.08));
      wheel.left -= by;
      if (wheel.kind === 'range') this.zoomBox(wheel.about, Math.exp(by));
      else if (this.solid) this.dolly(Math.exp(by));
      else this.zoom(...wheel.at, Math.exp(by));
    }
    const gyro = takeGyro(); // (taken either way: what's turned with it off is dropped)
    if (options.gyroOn && this.solid && !menuNav.open && !this.resting && (gyro.yaw || gyro.pitch)) {
      const k = (Math.PI / 180) * options.gyroSensitivity;
      this.turn(-gyro.yaw * k, -gyro.pitch * k, object);
    }
    const p = this.pad.read(dt, this.resting);
    if (!p) return;
    if (p.pressed.has('a')) this.playTime();
    if (p.pressed.has('x')) this.resetView();
    if (p.pressed.has('y')) this.onEvent?.('orbit');
    if (p.pressed.has('r3')) this.head.recenter();
    const by = p.pressed.has('rb') - p.pressed.has('lb');
    if (by) update((s) => { s.mode = MODES[(MODES.findIndex((m) => m.id === s.mode) + by + MODES.length) % MODES.length].id; });
    const [lx, ly] = p.left;
    const [rx, ry] = p.right;
    const { w, h } = this.size;
    if (!this.solid) {
      const [x, y] = [lx + rx, ly + ry].map((v) => v * MOVE_RATE * dt);
      if (x || y) { const v = this.view; this.setView({ ...v, cx: v.cx + x * v.sx, cy: v.cy - y * v.sy }); }
      if (p.zoom) this.zoom((w + this.inset - this.right) / 2, (h - this.under) / 2, Math.exp(-p.zoom * 1.5 * dt));
      return;
    }
    if (rx || ry) this.turn(rx * TURN_RATE * dt, ry * TURN_RATE * dt, object);
    const { camera, controls: { target } } = this;
    const away = camera.position.distanceTo(target);
    if (lx || ly) {
      const slide = new THREE.Vector3(lx, -ly, 0).multiplyScalar(away * 0.7 * dt).applyQuaternion(camera.quaternion);
      camera.position.add(slide);
      target.add(slide);
      this.turned = this.stale = true;
    }
    if (p.zoom) this.dolly(Math.exp(-p.zoom * 1.5 * dt));
  }

  /** Space, A: t played or paused; on a graph without t, the variables it has (those last paused here, else all). */
  playTime() {
    const m = current();
    const used = new Set(m.items.filter((i) => !i.hidden).flatMap((i) => [...(results.get(i.id)?.deps ?? [])]));
    const others = state.vars.filter((v) => used.has(v.name));
    const moved = used.has('t') || !others.length ? [time()] : others;
    update(() => {
      if (moved.some((v) => v.playing)) {
        this.paused = moved.filter((v) => v.playing);
        for (const v of moved) v.playing = false;
        return;
      }
      const again = moved.filter((v) => this.paused?.includes(v));
      for (const v of again.length ? again : moved) {
        v.playing = true;
        if (v.loop === 'once' && v.value >= v.max) v.value = v.min;
      }
    });
  }

  play(dt) {
    let moved = false;
    for (const v of state.vars) {
      if (!v.playing) { v.run = undefined; continue; }
      if (v.loop !== 'bounce') v.back = false; // (left from a bounce)
      const span = v.max - v.min;
      // t goes by seconds; any other variable crosses its range in 8
      const rate = (v.name === 't' ? 1 : span / 8) * v.speed * (v.back ? -1 : 1);
      // (`run`: where it would be without its step; started over if it was moved by hand)
      let x = (v.run === undefined || v.shown !== v.value ? v.value : v.run) + rate * dt;
      if (x > v.max || x < v.min) {
        if (v.loop === 'bounce') { v.back = x > v.max; x = v.back ? Math.max(v.min, 2 * v.max - x) : Math.min(v.max, 2 * v.min - x); }
        else if (v.loop === 'once') { x = v.max; v.playing = false; this.onStop?.(); }
        else x = v.min + ((((x - v.min) % span) + span) % span);
      }
      v.run = x;
      v.value = v.step ? Math.min(v.max, v.min + Math.round((x - v.min) / v.step) * v.step) : x;
      v.shown = v.value;
      moved = true;
    }
    return moved;
  }

  draw() {
    this.layout();
    this.buildFrame();
    this.updatePlots();
    this.finish();
    if (this.presenting) {
      this.drawLabelsXR();
      this.renderer.render(this.scene, this.xr.camera);
      return;
    }
    this.camera.updateMatrixWorld();
    const { renderer: r, pen, ratio, size: { w, h }, sbs } = this;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, this.overlay.width, this.overlay.height);
    const hovered = this.options.labels && this.pointer && !this.pointers.size && this.solid ? this.hoverSolid() : null;
    const wide = sbs === 'half' ? w / 2 : w; // (each eye's part of the window)
    r.setScissorTest(Boolean(sbs));
    for (const eye of sbs ? [0, 1] : [null]) {
      this.eye = !this.solid ? this.flatCamera : sbs ? this.eyeCamera(eye) : this.camera;
      r.setViewport((eye ?? 0) * wide, 0, wide, h);
      r.setScissor((eye ?? 0) * wide, 0, wide, h);
      r.render(this.scene, this.eye);
      pen.save();
      pen.setTransform((ratio * wide) / w, 0, 0, ratio, (eye ?? 0) * wide * ratio, 0);
      pen.beginPath();
      pen.rect(0, 0, w, h);
      pen.clip();
      this.drawLabels(hovered);
      pen.restore();
    }
    r.setScissorTest(false);
  }

  /** 3D: SBS: eye 0 (left) or 1, 3D Depth apart, their pictures meeting at 3D Convergence. */
  eyeCamera(i) {
    const { camera, options } = this;
    const out = (i ? 0.5 : -0.5) * (EYES / UNIT) * options.stereoDepth;
    const eye = this.pair[i];
    eye.matrix.copy(camera.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(out, 0, 0));
    eye.updateMatrixWorld(true);
    eye.projectionMatrix.copy(camera.projectionMatrix);
    eye.projectionMatrix.elements[8] -= (camera.projectionMatrix.elements[0] * out) / (options.stereoConvergence / UNIT);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    return eye;
  }

  /** The world on its stand (in XR), and what goes by that: what cuts the graph, the lines' widths, a flat graph's layers. */
  finish() {
    const { world, solid, presenting, stand } = this;
    if (presenting) {
      world.rotation.x = solid ? -Math.PI / 2 : 0;
      world.scale.setScalar(solid ? UNIT : PAGE.across / PAGE.w);
    } else {
      world.rotation.x = 0;
      world.scale.setScalar(1);
    }
    world.updateWorldMatrix(true, false);
    this.planes.forEach((p, i) => p.copy(this.sides[i]).applyMatrix4(world.matrixWorld));
    this.paper.visible = this.sheet.visible = presenting && !solid;
    const flat = !solid;
    for (const o of [...this.frame.children, ...[...this.plots.values()].flatMap((p) => p.group.children)]) {
      if (o instanceof FatLines) o.measure(presenting ? XR_LINE * stand.scale.x : null);
      if (!flat) continue;
      // (in the room, a flat graph's layers lie one before another, and are hidden by what's before them)
      o.material.depthTest = presenting;
      o.position.z = presenting ? o.renderOrder * 0.6 : 0;
    }
    // what a see-through surface lets be seen behind it
    const plots = [...this.plots.values()];
    const clear = solid && plots.some((p) => p.parts.surface?.visible && p.parts.surface.clear);
    for (const o of [...this.frame.children, ...plots.flatMap((p) => p.group.children)]) if (!(o instanceof Surface)) behind(o, clear);
  }

  /** The map from values to the world, and the box. */
  layout() {
    const m = current();
    const q = QUALITY[this.options.quality];
    this.quality = q;
    if (!this.solid) {
      const { cx, cy, sx, sy } = this.view;
      this.half = [this.size.w / 2, this.size.h / 2, 1000];
      this.fitSides();
      this.map = { ox: cx, oy: cy, oz: 0, kx: 1 / sx, ky: 1 / sy, kz: 1 };
      this.viewKey = `2d ${cx} ${cy} ${sx} ${sy} ${this.size.w} ${this.size.h} ${this.options.quality} ${JSON.stringify(m.domain)}`;
      return;
    }
    const { box } = m;
    this.box = box;
    const spans = AXES.map((a) => box[a][1] - box[a][0]);
    const flatter = state.mode === 'complex';
    const k = this.options.equal && !flatter ? spans.map(() => 10 / Math.max(...spans)) : spans.map((s, i) => (i === 2 && flatter ? 7 : 10) / s);
    this.half = spans.map((s, i) => (s * k[i]) / 2);
    const [ox, oy, oz] = AXES.map((a) => (box[a][0] + box[a][1]) / 2);
    this.map = { ox, oy, oz, kx: k[0], ky: k[1], kz: k[2] };
    this.fitSides();
    this.shared.uHalf.value = this.half[2];
    this.steps = AXES.map((a) => niceStep((box[a][1] - box[a][0]) / 11).step);
    this.viewKey = `3d ${JSON.stringify([box, m.domain, this.options.quality, this.options.equal])}`;
  }

  fitSides() { this.sides.forEach((p, i) => { p.constant = this.half[i >> 1] * 1.0002; }); }

  // ---- the plots

  updatePlots() {
    const { items } = current();
    const { solid } = this;
    const m = current();
    const seen = new Set();
    let covered = false; // (flat, only the first complex function shows: it fills the window)
    this.shared.uSpectrum.value = this.options.surface === 'spectrum' ? 1 : 0;
    this.shared.uGrid.value = this.options.mesh ? 1 : 0;
    for (const item of items) {
      const result = results.get(item.id);
      const plot = result?.plot;
      if (!plot || item.hidden) continue;
      if (plot.kind === 'domain' && m.height === 'flat') { if (covered) continue; covered = true; }
      seen.add(item.id);
      let p = this.plots.get(item.id);
      if (!p || p.result !== result || p.solid !== solid) {
        if (p) this.drop(p);
        p = { result, solid, group: new THREE.Group(), parts: {} };
        this.world.add(p.group);
        this.plots.set(item.id, p);
      }
      const { deps } = result;
      // a slow one is coarser while something plays or the ranges move, and whole again when it stops
      p.coarse = p.cost > 22 && (Boolean(this.sliding || (this.wheel.kind === 'range' && this.wheel.left)) || state.vars.some((v) => v.playing && deps.has(v.name)));
      const signature = `${this.viewKey}|${p.coarse}|${state.vars.map((v, i) => (deps.has(v.name) ? values[i] : '')).join()}`;
      if (p.signature !== signature) {
        p.signature = signature;
        p.points = [];
        const began = performance.now();
        this.build(p, plot, item);
        if (!p.coarse) p.cost = performance.now() - began;
      }
      if (plot.kind === 'domain') this.shadeDomain(p.parts.domain, m);
      this.paint(p, item);
    }
    for (const [id, p] of this.plots) if (!seen.has(id)) { this.drop(p); this.plots.delete(id); }
  }

  drop(p) {
    for (const part of Object.values(p.parts)) { dropBehind(part); part.dispose?.(); part.geometry.dispose(); part.material.dispose(); }
    p.group.removeFromParent();
  }

  part(p, name, make) {
    if (!p.parts[name]) { p.parts[name] = make(); p.group.add(p.parts[name]); }
    return p.parts[name];
  }

  paint(p, item) {
    const { surface, line, fill, dot } = p.parts;
    const opacity = this.options.opacity / 100;
    surface?.look(item.color, opacity);
    const width = this.options.lineWidth;
    if (line) { line.material.color.set(item.color); line.width = width; line.renderOrder = 6; }
    fill?.material.color.set(item.color);
    if (fill) fill.renderOrder = 4;
    if (dot) { dot.material.color.set(item.color); dot.renderOrder = 7; }
  }

  range(name) {
    const m = current();
    const { box } = this;
    if (AXES.includes(name)) return box[name];
    if (name === 'r') return [0, Math.hypot(Math.max(...box.x.map(Math.abs)), Math.max(...box.y.map(Math.abs)))];
    return m.domain[name];
  }

  gridGap(name) {
    if (AXES.includes(name)) return this.steps[AXES.indexOf(name)];
    if (name === 'r') return this.steps[0];
    if (name === 'theta' || name === 'phi') return Math.PI / 12;
    const [a, b] = this.range(name);
    return (b - a) / 16;
  }

  build(p, plot, item) {
    const t = values[0];
    if (plot.kind === 'domain') { this.part(p, 'domain', () => new Domain(plot)); return; }
    if (this.solid) this.buildSolid(p, plot, item, t);
    else this.buildFlat(p, plot, item, t);
  }

  buildFlat(p, plot, item, t) {
    const { map, size: { w, h }, quality } = this;
    const line = () => this.part(p, 'line', () => new FatLines({ color: item.color, width: 2.5, planes: this.planes, flat: true }));
    const { cx, cy, sx, sy } = this.view;
    const x = [cx - (w / 2) * sx, cx + (w / 2) * sx];
    const y = [cy - (h / 2) * sy, cy + (h / 2) * sy];
    if (plot.kind === 'curve') {
      const free = plot.param === 'x' || plot.param === 'y';
      const [a, b] = plot.param === 'x' ? x : plot.param === 'y' ? y : current().domain[plot.param];
      const n = free ? Math.round(plot.param === 'x' ? w : h) : 1500;
      sampleCurve((s, o) => plot.at(s, t, o), a, b, n, map, p.points, { step: 5, limit: [w / 2 + 8, h / 2 + 8, 1e9] });
      line().set(p.points);
    } else if (plot.kind === 'point') {
      const o = [0, 0, 0];
      plot.at(0, t, o);
      p.at = o;
      const dot = this.part(p, 'dot', () => new THREE.Mesh(new THREE.CircleGeometry(5.5, 32), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true })));
      dot.position.set(mapX(map, o[0]), mapY(map, o[1]), 0);
      dot.visible = o.every(Number.isFinite) && Math.abs(dot.position.x) < w / 2 + 6 && Math.abs(dot.position.y) < h / 2 + 6;
    } else {
      const cell = quality.cell * (state.mode === 'complex' ? 1.6 : 1);
      const tris = plot.region ? [] : null;
      let lines = p.points;
      marchingSquares((a, b) => plot.g(a, b, 0, t), x, y, Math.ceil(w / cell), Math.ceil(h / cell), map, 0, lines, tris);
      if (plot.strict) lines = p.points = dash(lines, 7);
      line().set(lines);
      if (tris) this.part(p, 'fill', () => new Fill(item.color)).set(tris);
    }
  }

  buildSolid(p, plot, item, t) {
    const { map, half, planes, quality, box, steps } = this;
    const surface = () => this.part(p, 'surface', () => new Surface({ color: item.color, planes, shared: this.shared }));
    const line = () => this.part(p, 'line', () => new FatLines({ color: item.color, width: 2.5, planes }));
    const limit = half.map((s) => s * 1.02);
    const n = quality.grid;
    if (plot.kind === 'surface') {
      const [a, b] = plot.params;
      const many = (name) => (name === 'theta' || name === 'u' ? Math.round(n * 1.5) : n);
      surface().set(gridSurface((u, v, o) => plot.at(u, v, t, o), this.range(a), this.range(b), many(a), many(b), map, { gridP: this.gridGap(a), gridQ: this.gridGap(b), half }));
    } else if (plot.kind === 'curve') {
      const [a, b] = this.range(plot.param);
      sampleCurve((s, o) => plot.at(s, t, o), a, b, 800, map, p.points, { step: 0.12, depth: 7, limit });
      line().set(p.points);
    } else if (plot.kind === 'point') {
      const o = [0, 0, 0];
      plot.at(0, t, o);
      this.placeBall(p, 'dot', o);
    } else if (plot.kind === 'implicit') {
      const g = (x, y, z) => plot.g(x, y, z, t);
      const cells = Math.round(quality.nets * (state.mode === 'complex' ? 0.6 : 1) * (p.coarse ? 0.7 : 1));
      surface().set(surfaceNets(g, AXES.map((a) => box[a]), cells, map, steps));
    }
  }

  placeBall(p, name, o) {
    const { map, half } = this;
    const ball = this.part(p, name, () => new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), new THREE.MeshStandardMaterial({ roughness: 0.4 })));
    ball.position.set(mapX(map, o[0]), mapY(map, o[1]), mapZ(map, o[2]));
    ball.visible = o.every(Number.isFinite) && ball.position.toArray().every((c, i) => Math.abs(c) <= half[i] * 1.001);
    p.at = ball.visible ? o : null;
  }

  shadeDomain(mesh, m) {
    const u = mesh.material.uniforms;
    mesh.names.forEach((n, i) => { u.uV.value[i] = values[state.vars.findIndex((v) => v.name === n)]; });
    u.uContours.value = this.options.contours ? 1 : 0;
    if (!this.solid) {
      const { w, h } = this.size;
      const { cx, cy, sx, sy } = this.view;
      mesh.detail(1);
      u.uCenter.value.set(cx, cy);
      u.uSpan.value.set((w / 2) * sx, (h / 2) * sy);
      u.uHalf.value.set(w / 2, h / 2, 1);
      u.uHeight.value = 0;
      mesh.material.depthTest = false;
      mesh.renderOrder = -1;
      return;
    }
    const { box, map, half } = this;
    const height = ['flat', 'abs', 're', 'im'].indexOf(m.height);
    mesh.detail(height ? this.quality.grid * 2 : 1);
    u.uCenter.value.set(map.ox, map.oy);
    u.uSpan.value.set((box.x[1] - box.x[0]) / 2, (box.y[1] - box.y[0]) / 2);
    u.uHalf.value.set(...half);
    u.uHeight.value = height;
    u.uOz.value = map.oz;
    u.uKz.value = map.kz;
    mesh.renderOrder = 0;
  }

  // ---- the grid and axes

  clearFrame() {
    for (const o of [...this.frame.children]) { dropBehind(o); o.geometry.dispose(); o.material.dispose(); }
    this.frame.clear();
  }

  lines(points, color, opacity, face) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: this.solid, depthWrite: false, clippingPlanes: this.solid ? null : this.planes }));
    l.frustumCulled = false;
    l.userData.face = face;
    l.renderOrder = 1;
    this.frame.add(l);
    return l;
  }

  buildFrame() {
    const key = `${this.viewKey} ${getTheme()} ${state.mode} ${this.solid} ${this.options.grid} ${this.presenting}`;
    if (key !== this.frameKey) {
      this.frameKey = key;
      this.clearFrame();
      this.backdrop();
      if (this.solid) this.buildBox();
      else this.buildPaper();
    }
    if (!this.solid) return;
    const c = this.viewer();
    // the box's sides show from within: the far ones, whichever way it's turned
    for (const o of this.frame.children) {
      const f = o.userData.face;
      if (f) o.visible = c.getComponent(f[0]) * f[1] < this.half[f[0]];
    }
  }

  /** What's behind the graph (Background), and the ink that shows on it. */
  backdrop() {
    const { scene, presenting, solid, options } = this;
    const paper = PAPER[getTheme()] ?? PAPER.dark;
    const room = presenting && this.xr.seeThrough;
    const sky = !room && options.background === 'skybox' && (solid || presenting) && this.sky;
    scene.background = room ? null : sky || new THREE.Color(paper);
    scene.backgroundRotation.x = presenting ? 0 : Math.PI / 2; // (the sky's up is y; windowed, the graph's is z)
    this.paper.material.color.set(paper);
    const dark = solid && (room || sky);
    this.ground = dark ? PAPER.dark : paper;
    this.ink = ui.scheme === 'light' && !dark ? '#1b2540' : '#dfe6fa';
  }

  /** Where it's seen from, in the graph's own units. */
  viewer() {
    if (!this.presenting) return this.camera.position;
    return this.world.worldToLocal(this.xr.camera.getWorldPosition(new THREE.Vector3()));
  }

  buildBox() {
    const { half, box, map, steps, ink } = this;
    const maps = [mapX, mapY, mapZ];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      const [u, v] = [(a + 1) % 3, (a + 2) % 3];
      const grid = [];
      const edge = [];
      const put = (to, x, y) => { const p = [0, 0, 0]; p[a] = s * half[a]; p[u] = x; p[v] = y; to.push(...p); };
      if (this.options.grid) {
        for (const x of ticks(...box[AXES[u]], steps[u])) { const w = maps[u](map, x); put(grid, w, -half[v]); put(grid, w, half[v]); }
        for (const y of ticks(...box[AXES[v]], steps[v])) { const w = maps[v](map, y); put(grid, -half[u], w); put(grid, half[u], w); }
      }
      for (const [x, y, x2, y2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { put(edge, x * half[u], y * half[v]); put(edge, x2 * half[u], y2 * half[v]); }
      this.lines(grid, ink, 0.13, [a, s]);
      this.lines(edge, ink, 0.4, [a, s]);
    }
    // the axes themselves, where 0 is in the box
    const zero = AXES.map((n, i) => (box[n][0] <= 0 && box[n][1] >= 0 ? maps[i](map, 0) : null));
    ['#ff5a5f', '#1fb886', '#3d8bff'].forEach((color, a) => {
      const others = [0, 1, 2].filter((i) => i !== a);
      if (others.some((i) => zero[i] === null)) return;
      const p = [0, 0, 0];
      for (const i of others) p[i] = zero[i];
      const q = [...p];
      p[a] = -half[a];
      q[a] = half[a];
      const l = new FatLines({ color, width: 1.5, opacity: 0.8 });
      l.set([...p, ...q]);
      this.frame.add(l);
    });
  }

  buildPaper() {
    const { map, size: { w, h }, view: { sx, sy }, ink } = this;
    const all = { x: [map.ox - (w / 2) * sx, map.ox + (w / 2) * sx], y: [map.oy - (h / 2) * sy, map.oy + (h / 2) * sy] };
    const over = state.mode === 'complex' && current().items.some((i) => !i.hidden && results.get(i.id)?.plot?.kind === 'domain');
    const faint = over ? 0.12 : 0.07;
    const tone = over ? '#000000' : ink;
    const xs = niceStep(sx * 85);
    const ys = niceStep(sy * 85);
    this.tick2D = [xs.step, ys.step];
    if (this.options.grid) {
      const minor = [];
      const major = [];
      if (state.mode === 'polar') {
        const corners = all.x.flatMap((x) => all.y.map((y) => Math.hypot(x, y)));
        const inside = all.x[0] < 0 && all.x[1] > 0 && all.y[0] < 0 && all.y[1] > 0;
        const near = inside ? 0 : Math.hypot(Math.max(all.x[0], 0, -all.x[1]), Math.max(all.y[0], 0, -all.y[1]));
        const far = Math.max(...corners);
        const ring = (r, to) => {
          const n = Math.round(Math.min(4000, Math.max(96, r / sx / 2)));
          for (let i = 0; i < n; i++) for (const j of [i, i + 1]) to.push(mapX(map, r * Math.cos((TAU * j) / n)), mapY(map, r * Math.sin((TAU * j) / n)), 0);
        };
        for (const r of ticks(near, far, xs.step)) if (r > 0) ring(r, major);
        if (this.options.minor) for (const r of ticks(near, far, xs.step / 2)) if (r > 0) ring(r, minor);
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          (i % 2 ? minor : major).push(mapX(map, 0), mapY(map, 0), 0, mapX(map, far * Math.cos(a)), mapY(map, far * Math.sin(a)), 0);
        }
      } else {
        const rule = (step, to) => {
          for (const x of ticks(...all.x, step[0])) { const p = mapX(map, x); to.push(p, -h / 2, 0, p, h / 2, 0); }
          for (const y of ticks(...all.y, step[1])) { const p = mapY(map, y); to.push(-w / 2, p, 0, w / 2, p, 0); }
        };
        rule([xs.step, ys.step], major);
        if (this.options.minor) rule([xs.step / xs.parts, ys.step / ys.parts], minor);
      }
      this.lines(minor, tone, faint);
      this.lines(major, tone, faint * 2.2);
    }
    const axes = [];
    const ox = mapX(map, 0);
    const oy = mapY(map, 0);
    if (Math.abs(ox) < w / 2) axes.push(ox, -h / 2, 0, ox, h / 2, 0);
    if (Math.abs(oy) < h / 2) axes.push(-w / 2, oy, 0, w / 2, oy, 0);
    const l = new FatLines({ color: tone, width: 1.5, planes: this.planes, flat: true, opacity: 0.6 });
    l.set(axes);
    l.renderOrder = 2;
    this.frame.add(l);
    this.over = over;
  }

  // ---- text over the picture

  text(s, x, y, { align = 'center', base = 'middle', bold = false, color = this.ink, alpha = 0.85 } = {}) {
    const { pen } = this;
    pen.font = `${bold ? 650 : 450} ${Math.round(12.5 * this.options.textScale)}px system-ui, sans-serif`;
    pen.textAlign = align;
    pen.textBaseline = base;
    pen.lineJoin = 'round';
    pen.lineWidth = 3.5;
    pen.globalAlpha = 0.85;
    pen.strokeStyle = this.ground;
    pen.strokeText(s, x, y);
    pen.globalAlpha = alpha;
    pen.fillStyle = color;
    pen.fillText(s, x, y);
    pen.globalAlpha = 1;
  }

  drawLabels(hovered) {
    if (!this.options.labels) return; // (Numbers off: no coordinates either)
    if (this.solid) this.labelBox(); else this.labelPaper();
    this.labelPoints();
    if (hovered) {
      const at = this.project(...hovered.point.toArray());
      if (at) { this.spot(...at, hovered.color); this.bubble([hovered.text], ...at, hovered.color); }
    } else if (this.pointer && !this.pointers.size && !this.solid) this.hoverFlat();
  }

  /** XR: a flat graph's labels on its sheet; a 3D one's as signs in the room, facing you. */
  drawLabelsXR() {
    const { pen, labels, world, stand } = this;
    const size = 0.02 * this.options.textScale * Math.min(2, Math.max(0.6, stand.scale.x));
    labels.begin(size, this.ground);
    const ray = this.xr.reading; // (a controller's, or the gaze's, not on a panel: { origin, direction })
    if (!this.solid) {
      this.pointer = null;
      if (ray) {
        const at = ray.clone().applyMatrix4(world.matrixWorld.clone().invert()).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
        const p = at && [at.x + this.size.w / 2, this.size.h / 2 - at.y];
        if (p && p[0] > 0 && p[1] > 0 && p[0] < this.size.w && p[1] < this.size.h) this.pointer = p;
      }
      // (drawn, and sent to the GPU, only as what's on it changes)
      const key = `${this.frameKey} ${this.pointer?.map(Math.round)} ${this.options.labels} ${this.options.textScale} ${values.slice(0, state.vars.length)} ${current().items.map((i) => [i.text, i.color, i.hidden])}`;
      if (key !== this.sheetKey) {
        this.sheetKey = key;
        pen.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
        pen.clearRect(0, 0, this.size.w, this.size.h);
        this.drawLabels(null);
        this.overlayTexture.needsUpdate = true;
      }
      labels.end();
      return;
    }
    const sign = (text, p, o) => labels.put(text, world.localToWorld(new THREE.Vector3(...p)), { color: this.ink, ...o });
    if (!this.options.labels) { // (Numbers off: no coordinates either)
      this.found = null;
      labels.end();
      return;
    }
    const { at, names, floor } = this.boxLabels(this.viewer());
    AXES.forEach((n, a) => {
      const each = (2 * this.half[a] * this.steps[a]) / (this.box[n][1] - this.box[n][0]);
      const skip = Math.max(1, Math.ceil((a === 2 ? 0.45 : 0.8) / each));
      for (const v of ticks(...this.box[n], this.steps[a])) if (Math.round(v / this.steps[a]) % skip === 0) sign(format(v, this.steps[a]), at[a](v * this.map[`k${n}`] - this.map[`o${n}`] * this.map[`k${n}`]));
      const mid = at[a](0);
      sign(names[a], a === 2 ? [mid[0] * 1.09, mid[1] * 1.09, 0] : [mid[0] * 1.13, mid[1] * 1.13, floor], { color: AXIS_COLORS[a], bold: true });
    });
    for (const p of this.plots.values()) if (p.at?.every(Number.isFinite)) sign(this.describe(p.at), [mapX(this.map, p.at[0]), mapY(this.map, p.at[1]), mapZ(this.map, p.at[2]) + 0.4], {});
    // what's pointed at (looked for ten times a second: a fine surface has many triangles)
    const now = performance.now();
    if (!ray) this.found = null;
    else if (!(now - this.soughtAt < 100)) {
      this.soughtAt = now;
      this.found = this.hoverSolid(ray);
    }
    if (this.found) sign(this.found.text, this.found.point.clone().add(new THREE.Vector3(0, 0, 0.35)).toArray(), { bold: true, front: true });
    labels.end();
  }

  labelPaper() {
    const { map, size: { w, h }, inset } = this;
    const edge = w - this.right;
    const px = (x) => w / 2 + mapX(map, x);
    const py = (y) => h / 2 - mapY(map, y);
    const [sx, sy] = this.tick2D;
    const r = this.ranges();
    const pad = 9 * this.options.textScale;
    const polar = state.mode === 'polar';
    // beside the axes, or along the window's side while they're out of it
    const ay = Math.min(h - this.under - 2 * pad, Math.max(pad, py(0) + pad + 2));
    const ax = Math.min(edge - pad, Math.max(inset + 4 * pad, px(0) - 6));
    for (const x of ticks(...r.x, sx)) if (Math.abs(x) > sx / 2) this.text(format(polar ? Math.abs(x) : x, sx), px(x), ay);
    if (polar) {
      const c = [px(0), py(0)];
      const R = Math.min(edge - inset, h - this.under) / 2 - 24 * this.options.textScale;
      if (c[0] > inset && c[0] < edge && c[1] > 0 && c[1] < h) {
        const names = ['', 'π/6', 'π/3', 'π/2', '2π/3', '5π/6', 'π', '7π/6', '4π/3', '3π/2', '5π/3', '11π/6'];
        names.forEach((n, i) => { if (n) this.text(n, c[0] + R * Math.cos((i * Math.PI) / 6) + (i % 6 === 3 ? 18 : 0), c[1] - (i === 6 ? 12 : 0) - R * Math.sin((i * Math.PI) / 6), { alpha: 0.6 }); });
      }
      return;
    }
    const i = state.mode === 'complex' ? 'i' : '';
    for (const y of ticks(...r.y, sy)) if (Math.abs(y) > sy / 2) this.text(format(y, sy) + i, ax, py(y), { align: 'right' });
    if (px(0) > inset && px(0) < edge && py(0) > 0 && py(0) < h) this.text('0', px(0) - 6, py(0) + pad + 2, { align: 'right' });
    const names = state.mode === 'complex' ? ['Re', 'Im'] : ['x', 'y'];
    if (py(0) > 0 && py(0) < h) this.text(names[0], edge - 10, py(0) - pad - 2, { align: 'right', bold: true });
    if (px(0) > inset && px(0) < edge) this.text(names[1], px(0) + 10, pad + 2, { align: 'left', bold: true });
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.eye);
    return v.z > 1 ? null : [((v.x + 1) / 2) * this.size.w, ((1 - v.y) / 2) * this.size.h];
  }

  /** The axes' names, and where the numbers along each go (at(position along it)), seen from `c`. */
  boxLabels(c) {
    const { half: [X, Y, Z] } = this;
    const floor = c.z >= -Z ? -Z : Z;
    const sx = Math.sign(c.x) || 1;
    const sy = Math.sign(c.y) || 1;
    // (z's at the corner to the left, as it's seen)
    const across = (a, b) => b * Y * c.x - a * X * c.y;
    const [a, b] = across(sx, -sy) < across(-sx, sy) ? [sx, -sy] : [-sx, sy];
    const m = current();
    const names = state.mode === 'complex' ? ['Re', 'Im', { abs: '|w|', re: 'Re w', im: 'Im w' }[m.height]] : ['x', 'y', 'z'];
    const out = 0.55;
    const at = [
      (p) => [p, sy * (Y + out), floor],
      (p) => [sx * (X + out), p, floor],
      (p) => [a * (X + out * 0.6), b * (Y + out * 0.6), p],
    ];
    return { at, names, floor };
  }

  labelBox() {
    const { box, map, steps } = this;
    const maps = [mapX, mapY, mapZ];
    const { at, names } = this.boxLabels(this.camera.position);
    const middle = this.project(0, 0, 0);
    AXES.forEach((n, a) => {
      const spots = ticks(...box[n], steps[a]).map((v) => [v, this.project(...at[a](maps[a](map, v)))]).filter((q) => q[1]);
      const ends = [this.project(...at[a](-this.half[a])), this.project(...at[a](this.half[a]))];
      if (!ends[0] || !ends[1]) return;
      // edge on, its numbers would lie over each other: as many as there's room for
      const each = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) / Math.max(1, spots.length);
      if (each < 5) return;
      const skip = Math.ceil((a === 2 ? 18 : 30) / each);
      spots.forEach(([v, p]) => { if (Math.round(v / steps[a]) % skip === 0) this.text(format(v, steps[a]), p[0], p[1], { alpha: 0.7 }); });
      const mid = [(ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2];
      const d = middle ? [mid[0] - middle[0], mid[1] - middle[1]] : [0, 1];
      const l = Math.hypot(...d) || 1;
      this.text(names[a], mid[0] + (d[0] / l) * 30, mid[1] + (d[1] / l) * 26, { bold: true, color: AXIS_COLORS[a], alpha: 1 });
    });
  }

  labelPoints() {
    for (const p of this.plots.values()) {
      if (!p.at || !p.at.every(Number.isFinite)) continue;
      const { map } = this;
      const at = this.solid ? this.project(mapX(map, p.at[0]), mapY(map, p.at[1]), mapZ(map, p.at[2])) : [this.size.w / 2 + mapX(map, p.at[0]), this.size.h / 2 - mapY(map, p.at[1])];
      if (at) this.text(this.describe(p.at), at[0] + 10, at[1] - 12, { align: 'left' });
    }
  }

  /** Coordinates as this mode writes them, to about a pixel's worth. */
  describe(p) {
    const m = current();
    const [ex, ey, ez] = this.solid ? AXES.map((a) => (this.box[a][1] - this.box[a][0]) / 1000) : [this.view.sx, this.view.sy, 1];
    const f = (v, e) => format(v, 10 ** Math.floor(Math.log10(e)));
    const angle = (v) => format(v, 0.001);
    const [x, y, z] = p;
    const turn = (Math.atan2(y, x) + TAU) % TAU;
    if (state.mode === 'complex') {
      return complexText(x, y, (v) => f(v, Math.max(ex, ey)));
    }
    if (state.mode === 'polar') return `(r ${f(Math.hypot(x, y), ex)}, θ ${angle(turn)})`;
    if (state.mode === 'space_polar') {
      return m.system === 'cylindrical' ? `(r ${f(Math.hypot(x, y), ex)}, θ ${angle(turn)}, z ${f(z, ez)})` : `(r ${f(Math.hypot(x, y, z), ex)}, θ ${angle(turn)}, φ ${angle(Math.atan2(Math.hypot(x, y), z))})`;
    }
    if (!this.solid) return `(${f(x, ex)}, ${f(y, ey)})`;
    return `(${f(x, ex)}, ${f(y, ey)}, ${f(z, ez)})`;
  }

  bubble(lines, x, y, color) {
    const { pen, size: { w, h } } = this;
    const fs = 12.5 * this.options.textScale;
    pen.font = `500 ${fs}px system-ui, sans-serif`;
    const wide = Math.max(...lines.map((l) => pen.measureText(l).width)) + 16;
    const tall = lines.length * fs * 1.4 + 8;
    const left = Math.max(4, x + 14 + wide > w ? x - 14 - wide : x + 14);
    const top = y + 14 + tall > h ? y - 14 - tall : y + 14;
    pen.beginPath();
    pen.roundRect(left, top, wide, tall, 7);
    pen.fillStyle = ui.label;
    pen.fill();
    pen.strokeStyle = color ?? ui.border;
    pen.lineWidth = 1;
    pen.stroke();
    pen.fillStyle = ui.text;
    pen.textAlign = 'left';
    pen.textBaseline = 'middle';
    lines.forEach((l, i) => pen.fillText(l, left + 8, top + 4 + fs * 1.4 * (i + 0.5)));
  }

  spot(x, y, color) {
    const { pen } = this;
    pen.beginPath();
    pen.arc(x, y, 4.5, 0, TAU);
    pen.fillStyle = color;
    pen.fill();
    pen.strokeStyle = this.ground;
    pen.lineWidth = 1.5;
    pen.stroke();
  }

  hoverFlat() {
    const { map, size: { w, h } } = this;
    const [mx, my] = this.pointer;
    const X = mx - w / 2;
    const Y = h / 2 - my;
    let best = { d: 14 };
    for (const item of current().items) {
      const p = this.plots.get(item.id);
      if (!p?.points) continue;
      const q = p.points;
      for (let i = 0; i < q.length; i += 6) {
        const dx = q[i + 3] - q[i];
        const dy = q[i + 4] - q[i + 1];
        const l = dx * dx + dy * dy;
        const s = l ? Math.min(1, Math.max(0, ((X - q[i]) * dx + (Y - q[i + 1]) * dy) / l)) : 0;
        const x = q[i] + s * dx;
        const y = q[i + 1] + s * dy;
        const d = Math.hypot(X - x, Y - y);
        if (d < best.d) best = { d, x, y, item, plot: p.result.plot };
      }
    }
    const back = (x, y) => [x / map.kx + map.ox, y / map.ky + map.oy];
    if (best.item) {
      let o = back(best.x, best.y);
      if (best.plot.explicit) {
        // the value itself rather than the drawn line's
        const e = [0, 0, 0];
        best.plot.at(best.plot.explicit === 'y' ? o[0] : o[1], values[0], e);
        if (Math.hypot(mapX(map, e[0]) - best.x, mapY(map, e[1]) - best.y) < 3) o = e;
      }
      this.spot(w / 2 + mapX(map, o[0]), h / 2 - mapY(map, o[1]), best.item.color);
      this.bubble([this.describe([o[0], o[1], 0])], mx, my, best.item.color);
      return;
    }
    const o = back(X, Y);
    const lines = [`${state.mode === 'complex' ? 'z = ' : ''}${this.describe([...o, 0])}`];
    const domain = current().items.map((i) => this.plots.get(i.id)?.result.plot).find((p) => p?.kind === 'domain');
    if (domain) lines.push(`w = ${complexText(...domain.f(...o), (v) => format(v, Math.max(1e-3, 10 ** (Math.floor(Math.log10(Math.abs(v) || 1)) - 3))))}`);
    this.bubble(lines, mx, my);
  }

  /** The surface under the pointer, or along `ray`: { point (the graph's units), text, color } or null. */
  hoverSolid(ray = null) {
    const { map, half, size: { w, h } } = this;
    this.ray ??= new THREE.Raycaster();
    if (ray) this.ray.ray.copy(ray);
    else this.ray.setFromCamera(new THREE.Vector2((this.pointer[0] / w) * 2 - 1, 1 - (this.pointer[1] / h) * 2), this.camera);
    const local = (q) => this.world.worldToLocal(q.point.clone());
    let best = null;
    for (const item of current().items) {
      const mesh = this.plots.get(item.id)?.parts.surface;
      if (!mesh?.visible) continue;
      const hit = this.ray.intersectObject(mesh).find((q) => local(q).toArray().every((c, i) => Math.abs(c) <= half[i] * 1.001));
      if (hit && (!best || hit.distance < best.hit.distance)) best = { hit, item };
    }
    if (!best) return null;
    const point = local(best.hit);
    return { point, text: this.describe([point.x / map.kx + map.ox, point.y / map.ky + map.oy, point.z / map.kz + map.oz]), color: best.item.color };
  }

  /** The 3D graph as a .glb, or null with nothing in it. */
  async model() {
    const { glb } = await import('./save3d.js');
    this.draw();
    return glb(this, current().items);
  }

  /** The graph as a PNG, its labels with it. */
  image() {
    this.pointer = null;
    this.draw();
    const from = this.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = from.width;
    c.height = from.height;
    const pen = c.getContext('2d');
    pen.drawImage(from, 0, 0);
    pen.drawImage(this.overlay, 0, 0, c.width, c.height);
    return new Promise((done) => c.toBlob(done, 'image/png'));
  }
}

export function complexText(a, b, f = (v) => format(v)) {
  if (Number.isNaN(a) || Number.isNaN(b)) return 'undefined';
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '∞';
  const im = f(Math.abs(b));
  if (im === '0') return f(a);
  const i = im === '1' ? 'i' : `${im}i`;
  const re = f(a);
  if (re === '0') return b < 0 ? `−${i}` : i;
  return `${re} ${b < 0 ? '−' : '+'} ${i}`;
}
