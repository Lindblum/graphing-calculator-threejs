// The graph in XR (View Mode → XR: HMD Stereo, Phone AR or Phone Viewer): a WebXR session on Engine's renderer.
//
// The graph stands on `engine.stand`, 1.3 m before you: a 3D one's box 1 m across, a flat one a sheet of paper. A grip held
// (pointing at no menu) moves it, both turn and scale it; that hand's stick pushes or pulls and rolls it. The left stick walks
// where you face, the right turns the graph (left / right) and sizes it (up / down). Pointing at the graph reads it. A: time;
// X: the graph back before you. On a phone's screen: touch and drag it, two fingers scale it.
//
// The menus (xrPanel.js, from menu.js's models): a column docked on the left controller, upward from it View, Performance, Graph
// and Options. A grip takes a panel, which then stays where it's let go of; by a controller, it docks there, as a
// double tap of the grip at it does. B or Y opens and closes Options. The stick of the hand they're docked on steps through the one
// the other hand points at (X or A presses), the pointing hand's scrolls it. With no controllers the column stands before you, and
// looking at a control for a second presses it. The Header Label is low in front of the chest.
import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XR_CONTROLS } from '../controls.js';
import { drawHeaderLabel } from '../headerLabel.js';
import { parseSlide, slideEndId } from '../menu.js';
import { playTick, wakeSoundInXR } from '../sound.js';
import { ui } from '../theme.js';
import { ControllerGuide } from './controllerGuide.js';
import { XRPanel } from './xrPanel.js';

const AHEAD = 1.3; // m before the eyes the graph stands...
const BELOW = 0.35; // ...and below them
const WALK = 1.5; // m a second
const TURN = 1.6; // radians a second
const GROW = 1.1; // e-foldings a second
const SCALES = [0.1, 20]; // the graph's least and most
const DEAD = 0.2;
const STEP_AT = 0.6;
const REPEAT = [0.4, 0.13]; // s before a held stick steps again, and after
const RAY = 3; // m a ray's drawn, when it's on nothing
const DWELL = 1; // s a look takes to press
const DOCKED = 0.5; // a docked panel's size, to a free one's
const GAP = 0.008; // m between the panels docked
const EDGE = -0.03; // m from the column's middle to its left edge: the corner buttons over the controller
const DOCK_REACH = 0.15; // m from a controller a panel let go of docks on it
const TAP_MS = 350;
const PUSH = 1.5; // a held thing's distance a second, pushed or pulled at full tilt
const [LABEL_AHEAD, LABEL_DOWN, LABEL_FOLLOW] = [0.3, 0.5, 4];
const ONE = new THREE.Vector3(1, 1, 1);
const tilt = (v = 0) => (Math.abs(v) < DEAD ? 0 : (Math.sign(v) * (Math.abs(v) - DEAD)) / (1 - DEAD));
/** Where the column stands in a controller's pointing frame (threejs-ui XR.md, Docking). */
const dockOn = (side) => {
  const s = side === 'right' ? -1 : 1;
  return new THREE.Matrix4().compose(new THREE.Vector3(-0.01 * s, 0.06, 0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 4, 0, (5 * s * Math.PI) / 180, 'YXZ')), ONE);
};

export class XRPlay {
  constructor(engine) {
    this.engine = engine;
    const { renderer: r, scene } = engine;
    r.xr.enabled = true;
    this.session = null;
    this.kind = 'hmd';
    this.seeThrough = false; // (the room shows behind the graph)
    this.reading = null; // THREE.Ray: what points at the graph
    this.rig = new THREE.Group();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.03, 200);
    this.rig.add(this.camera);
    this.rig.visible = false;
    scene.add(this.rig);
    const factory = new XRControllerModelFactory();
    const beam = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    const dot = () => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, depthTest: false, transparent: true }));
      d.renderOrder = 30;
      d.visible = false;
      this.rig.add(d);
      return d;
    };
    this.hands = [0, 1].map((i) => {
      const ray = r.xr.getController(i);
      const grip = r.xr.getControllerGrip(i);
      const model = factory.createControllerModel(grip);
      grip.add(model);
      const line = new THREE.Line(beam, new THREE.LineBasicMaterial({ color: '#c8ccd4', transparent: true, opacity: 0.7, toneMapped: false }));
      line.renderOrder = 22;
      line.visible = false;
      ray.add(line);
      this.rig.add(ray, grip);
      const h = { ray, ctrl: ray, grip, model, line, dot: dot(), source: null, side: null, buttons: [], hover: null, drag: null, grab: null, graph: false, tapped: 0, steps: null };
      ray.addEventListener('connected', (e) => { h.source = e.data; h.side = e.data.handedness; });
      ray.addEventListener('disconnected', () => { this.letGo(h); h.source = null; h.side = null; h.pressed = false; });
      ray.addEventListener('selectstart', () => {
        // (a phone's touch: where it is comes with the next frame)
        if (h.source?.targetRayMode === 'tracked-pointer') this.press(h); else h.pressed = true;
      });
      ray.addEventListener('selectend', () => {
        if (h.drag) h.drag.p.onSelect(slideEndId(h.drag.id));
        h.drag = null;
        if (h.source?.targetRayMode !== 'tracked-pointer') this.letGo(h);
      });
      ray.addEventListener('squeezestart', () => this.squeeze(h));
      ray.addEventListener('squeezeend', () => this.letGo(h));
      return h;
    });
    this.gaze = { ray: this.camera, dot: dot(), source: null, hover: null, since: 0, key: null };

    const make = (id) => {
      const p = { id, panel: new XRPanel(), anchor: new THREE.Group(), dock: 'left', lit: null, over: null, onSelect: (key) => this.onSelect?.(key) };
      p.anchor.add(p.panel.group);
      p.anchor.matrixAutoUpdate = false;
      p.anchor.visible = false;
      this.rig.add(p.anchor);
      return p;
    };
    this.panels = ['view', 'performance', 'graph', 'options'].map(make); // (the column's order, upward)
    this.keyboard = Object.assign(make('keyboard'), { dock: null }); // (typing, keyboard.js: before you as it opens)
    this.panels.push(this.keyboard);
    this.textSize = 1;

    const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 120 });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.04), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
    this.plaque.renderOrder = 19;
    this.rig.add(this.plaque);
    this.label = { icons: [], name: '' };
    this.guide = new ControllerGuide(scene);
    this.held = null; // the graph, by one hand or both
  }

  async enter(kind) {
    if (this.session || !navigator.xr) return;
    const { engine } = this;
    const { renderer: r } = engine;
    const through = kind === 'phoneAR' || (kind === 'hmd' && engine.options.background === 'passthrough');
    const ask = (mode) => navigator.xr.requestSession(mode, { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    // (a headset without passthrough: Background's Solid)
    let mode = through ? 'immersive-ar' : 'immersive-vr';
    if (through && kind === 'hmd' && !(await navigator.xr.isSessionSupported(mode).catch(() => false))) mode = 'immersive-vr';
    const session = await ask(mode);
    r.xr.setReferenceSpaceType('local-floor');
    r.xr.setFramebufferScaleFactor(engine.options.xrResolution);
    await r.xr.setSession(session);
    this.session = session;
    this.kind = kind;
    this.seeThrough = mode === 'immersive-ar';
    this.unwake = wakeSoundInXR(session);
    session.addEventListener('end', () => this.ended(), { once: true });
    this.placed = this.homed = false;
    this.rig.position.set(0, 0, 0);
    this.rig.visible = true;
    for (const p of this.panels) p.dock = p === this.keyboard ? null : 'left';
    const { lamp } = engine;
    this.camera.add(lamp, lamp.target);
    engine.pointer = null;
    engine.frameKey = '';
    engine.resize();
    engine.schedule();
    engine.onEvent?.('xrStart');
  }

  exit() { this.session?.end().catch(() => {}); }

  ended() {
    const { engine } = this;
    this.unwake?.();
    this.session = null;
    this.seeThrough = false;
    this.reading = null;
    this.held = null;
    for (const h of this.hands) Object.assign(h, { drag: null, grab: null, graph: false, pressed: false, hover: null });
    this.rig.visible = false;
    this.guide.update(null, () => ({}), this.camera);
    engine.labels.begin(1, '');
    engine.labels.end();
    engine.camera.add(engine.lamp, engine.lamp.target);
    const { stand } = engine;
    stand.position.set(0, 0, 0);
    stand.quaternion.identity();
    stand.scale.setScalar(1);
    engine.frameKey = engine.sheetKey = '';
    engine.resize();
    engine.schedule();
    engine.onEvent?.('xrEnd');
  }

  /** The panels' models (menu.js), what a press on them calls, the text's size. */
  setPanels({ options, graph, performance, view, keyboard, onSelect, textSize }) {
    const models = { options, graph, performance, view, keyboard };
    this.onSelect = onSelect;
    this.textSize = textSize;
    if (options.open && !this.wasOpen) this.homed = false; // (with no controllers, the column comes to where you look)
    this.wasOpen = options.open;
    const typing = Boolean(this.keyboard.panel.model);
    for (const p of this.panels) {
      p.panel.setModel(models[p.id] ?? null);
      if (!models[p.id]?.open) p.lit = null;
    }
    if (keyboard && !typing && !this.keyboard.dock) this.placeKeyboard();
  }

  /** The keyboard before you, below where you look, leaning back. */
  placeKeyboard() {
    const { camera: { position: at }, facing: yaw, keyboard: { anchor, panel } } = this;
    const k = this.textSize;
    const { w, h } = panel.size;
    const place = new THREE.Vector3(at.x - Math.sin(yaw) * 0.62, at.y - 0.36, at.z - Math.cos(yaw) * 0.62);
    anchor.matrix.compose(place, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6, yaw, 0, 'YXZ')), new THREE.Vector3(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-w / 2, h / 2, 0));
  }

  setLabel(label) { this.label = label; }

  buzz(h, strength, ms) {
    const k = this.engine.options.vibration;
    const act = h?.source?.gamepad?.hapticActuators?.[0];
    if (act && k > 0) act.pulse?.(Math.min(1, strength * k), ms)?.catch?.(() => {});
  }

  // --- each frame

  update(dt) {
    this.rig.updateMatrixWorld(true);
    if (!this.placed) this.placeGraph();
    this.tracked = this.hands.filter((h) => h.source?.targetRayMode === 'tracked-pointer');
    this.placePanels();
    this.holdPanels(dt);
    this.holdGraph(dt);
    this.rig.updateMatrixWorld(true);
    this.point(dt);
    this.buttons();
    this.sticks(dt);
    for (const p of this.panels) p.panel.ease(dt);
    this.placeLabel(dt);
    this.engine.stand.updateMatrixWorld(true);
    this.camera.getWorldPosition(new THREE.Vector3());
    const by = (side) => this.hands.find((h) => h.side === side && h.source) ?? null;
    this.guide.update(this.engine.options.controllerGuide ? { left: by('left'), right: by('right') } : null, (side) => XR_CONTROLS[side], this.camera);
  }

  /** The way the head faces, level: radians about up. */
  get facing() {
    const d = new THREE.Vector3(0, 0, -1).transformDirection(this.camera.matrixWorld);
    return Math.atan2(-d.x, -d.z);
  }

  /** The graph before you, its size as it was first. */
  placeGraph() {
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    if (!head.lengthSq()) return; // (no pose yet)
    const { stand } = this.engine;
    const yaw = this.facing;
    stand.position.set(head.x - Math.sin(yaw) * AHEAD, head.y - BELOW, head.z - Math.cos(yaw) * AHEAD);
    stand.rotation.set(0, yaw, 0);
    stand.scale.setScalar(1);
    this.held = null;
    this.placed = true;
  }

  /** The docked panels in their column, upward from the controller (or, with none, before you). */
  placePanels() {
    const bases = {};
    const base = (side) => {
      if (bases[side]) return bases[side];
      const h = this.tracked.find((q) => q.side === side) ?? (this.tracked.length ? this.tracked[0] : null);
      if (h) { h.ray.updateMatrix(); return (bases[side] = { m: h.ray.matrix.clone().multiply(dockOn(h.side)), k: DOCKED, y: 0, hand: h }); }
      if (!this.homed && this.placed) {
        // to the left of the graph, turned to you
        const c = this.camera;
        const yaw = this.facing + 0.5;
        const at = new THREE.Vector3(c.position.x - Math.sin(yaw) * 0.75, c.position.y - 0.3, c.position.z - Math.cos(yaw) * 0.75);
        this.home = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), ONE);
        this.homed = true;
      }
      return (bases[side] = { m: this.home ?? new THREE.Matrix4(), k: 0.75, y: 0, hand: null });
    };
    for (const p of this.panels) {
      p.anchor.visible = Boolean(p.panel.model);
      if (!p.anchor.visible || !p.dock) continue;
      const b = base(p.dock);
      p.on = b.hand;
      const k = b.k * this.textSize;
      const h = p.panel.size.h * k;
      p.anchor.matrix.copy(b.m).multiply(new THREE.Matrix4().makeTranslation(EDGE, b.y + h, 0)).scale(new THREE.Vector3(k, k, k));
      b.y += h + GAP;
    }
  }

  /** Each ray against the panels (lit, a slider dragged) and, off them, the graph (reading). */
  point(dt) {
    const shown = this.panels.filter((p) => p.anchor.visible);
    const over = new Map();
    const rays = [];
    const caster = (this.caster ??= new THREE.Raycaster());
    const aim = (h) => {
      const m = h.ray.matrixWorld;
      caster.set(new THREE.Vector3().setFromMatrixPosition(m), new THREE.Vector3(0, 0, -1).transformDirection(m));
      let best = null;
      for (const p of shown) {
        const hit = caster.intersectObject(p.panel.mesh, false)[0];
        if (hit && (!best || hit.distance < best.hit.distance)) best = { p, hit };
      }
      h.hover = best && { p: best.p, key: best.p.panel.pick(best.p.panel.canvasPoint(best.hit.point)), point: best.hit.point.clone(), far: best.hit.distance };
      if (h.hover?.key) over.set(best.p, parseSlide(h.hover.key)?.id ?? h.hover.key);
      h.dot.visible = Boolean(best);
      if (best) h.dot.position.copy(this.rig.worldToLocal(best.hit.point.clone()));
      if (!best && !h.grab && !h.graph) rays.push({ h, ray: caster.ray.clone() });
    };
    for (const h of this.hands) {
      const mode = h.source?.targetRayMode;
      const aiming = mode === 'tracked-pointer' || (mode === 'screen' && this.kind === 'phoneAR');
      h.line.visible = mode === 'tracked-pointer';
      if (!aiming) { h.hover = null; h.dot.visible = false; continue; }
      aim(h);
      h.line.scale.z = h.hover?.far ?? RAY;
      if (h.drag) {
        const { p, id } = h.drag;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(p.panel.mesh.matrixWorld), p.panel.mesh.getWorldPosition(new THREE.Vector3()));
        const at = caster.ray.intersectPlane(plane, new THREE.Vector3());
        const key = at && p.panel.slideAt(id, p.panel.canvasPoint(at).x);
        if (key && key !== h.drag.last) { h.drag.last = key; p.onSelect(key); }
      }
      if (mode === 'screen' && h.pressed) {
        h.pressed = false;
        h.dot.visible = false;
        if (h.hover) this.press(h); else h.graph = true;
      }
    }
    this.look(dt, aim, rays);
    // the right hand's reading before the left's
    rays.sort((a, b) => (b.h.side === 'right') - (a.h.side === 'right'));
    this.reading = rays[0]?.ray ?? null;
    for (const p of shown) {
      const key = over.get(p) ?? null;
      if (key !== p.over) { p.over = key; if (key) p.lit = null; } // (pointed at another: the stick goes on from there)
      p.panel.setHover(p.lit ?? key);
    }
  }

  /** With no controllers (a phone in a viewer, a headset without): a control looked at for a second is pressed, or at once by a tap. */
  look(dt, aim, rays) {
    const g = this.gaze;
    if (this.tracked.length || this.kind === 'phoneAR') { g.dot.visible = false; return; }
    aim(g);
    const tapped = this.hands.some((h) => h.pressed);
    for (const h of this.hands) h.pressed = false;
    const key = g.hover?.key ?? null;
    g.dot.visible = true;
    if (!g.hover) g.dot.position.set(0, 0, -AHEAD).applyMatrix4(this.camera.matrix);
    if (key !== g.key) { g.key = key; g.since = 0; g.done = false; }
    g.since += dt;
    const share = key && !g.done ? Math.min(1, g.since / DWELL) : 0;
    g.dot.scale.setScalar(1.6 - share);
    if (key && ((tapped) || (!g.done && share === 1))) { if (key.startsWith('key:')) g.since = 0; else g.done = true; this.press(g); } // (a key looked at goes on typing)
    if (!g.hover && !rays.length) rays.push({ h: g, ray: this.caster.ray.clone() });
  }

  press(h) {
    if (!h.hover?.key) return;
    const { p, key, point } = h.hover;
    this.buzz(h, 0.3, 25);
    if (p.panel.pressScroll(key, p.panel.canvasPoint(point).y)) { playTick(); return; }
    const slide = parseSlide(key);
    if (slide && h !== this.gaze) h.drag = { p, id: slide.id, last: key };
    p.lit = null;
    p.onSelect(key);
    if (slide && h === this.gaze) p.onSelect(slideEndId(slide.id));
  }

  /** A grip: the panel pointed at (tapped twice: docked here), else the graph. */
  squeeze(h) {
    const p = h.hover?.p;
    const now = performance.now();
    const twice = now - h.tapped < TAP_MS;
    h.tapped = now;
    this.buzz(h, 0.6, 50);
    if (!p) { h.graph = true; return; }
    for (const q of this.hands) if (q.grab?.p === p) q.grab = null; // (out of the other hand)
    if (twice) { p.dock = h.side; return; }
    h.ray.updateMatrix();
    const m = p.anchor.matrix;
    const size = new THREE.Vector3().setFromMatrixScale(m).x;
    if (p.dock) {
      // off the controller, it grows to its free size about where it's held
      const at = this.rig.worldToLocal(h.hover.point.clone());
      const k = this.textSize / size;
      m.premultiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)).premultiply(new THREE.Matrix4().makeScale(k, k, k)).premultiply(new THREE.Matrix4().makeTranslation(at.x, at.y, at.z));
    }
    p.dock = null;
    h.grab = { p, offset: h.ray.matrix.clone().invert().multiply(m) };
  }

  letGo(h) {
    h.graph = false;
    const p = h.grab?.p;
    h.grab = null;
    if (!p) return;
    const at = new THREE.Vector3().setFromMatrixPosition(p.anchor.matrix);
    const near = this.hands.find((q) => q !== h && q.side && q.source && q.ray.position.distanceTo(at) < DOCK_REACH);
    if (near) p.dock = near.side;
  }

  /** What `h` holds, its place in the hand's frame (`offset`) pushed or pulled and rolled by that hand's stick. */
  shove(h, offset, dt) {
    const [, , x, y] = h.source?.gamepad?.axes ?? [];
    const [sx, sy] = [tilt(x), tilt(y)];
    if (sy) {
      const away = new THREE.Vector3().setFromMatrixPosition(offset).length();
      offset.premultiply(new THREE.Matrix4().makeTranslation(0, 0, Math.min(sy * PUSH * Math.max(0.25, away) * dt, Math.max(0, away - 0.05))));
    }
    if (sx) offset.premultiply(new THREE.Matrix4().makeRotationZ(-sx * Math.PI * dt));
  }

  holdPanels(dt) {
    for (const h of this.hands) {
      if (!h.grab) continue;
      this.shove(h, h.grab.offset, dt);
      h.ray.updateMatrix();
      h.grab.p.anchor.matrix.multiplyMatrices(h.ray.matrix, h.grab.offset);
    }
  }

  /** The graph in one hand follows it; in both, goes between them, turning and growing as they do. */
  holdGraph(dt) {
    const { stand } = this.engine;
    const by = this.hands.filter((h) => h.graph && h.source);
    if (!by.length) { this.held = null; return; }
    stand.updateMatrix();
    // (a finger on a phone's screen: the place on its line as far off as the graph)
    const at = (h) => {
      const m = h.ray.matrixWorld;
      const p = new THREE.Vector3().setFromMatrixPosition(m);
      if (h.source.targetRayMode === 'screen') p.addScaledVector(new THREE.Vector3(0, 0, -1).transformDirection(m), this.held?.far ?? p.distanceTo(stand.position));
      return p;
    };
    const who = by.map((h) => this.hands.indexOf(h)).join();
    if (this.held?.who !== who) {
      this.held = { who, from: stand.matrix.clone(), far: this.camera.getWorldPosition(new THREE.Vector3()).distanceTo(stand.position) };
      if (by.length === 1) this.held.offset = by[0].ray.matrixWorld.clone().invert().multiply(stand.matrix);
      else {
        const [a, b] = by.map(at);
        Object.assign(this.held, { mid: a.clone().lerp(b, 0.5), span: b.sub(a) });
      }
    }
    const { held } = this;
    const m = new THREE.Matrix4();
    if (by.length === 1) {
      this.shove(by[0], held.offset, dt);
      m.multiplyMatrices(by[0].ray.matrixWorld, held.offset);
    } else {
      const [a, b] = by.map(at);
      const mid = a.clone().lerp(b, 0.5);
      const span = b.sub(a);
      const was = new THREE.Vector3().setFromMatrixScale(held.from).x;
      const k = Math.min(SCALES[1] / was, Math.max(SCALES[0] / was, span.length() / Math.max(0.01, held.span.length())));
      const q = new THREE.Quaternion().setFromUnitVectors(held.span.clone().normalize(), span.normalize());
      m.compose(mid, q, new THREE.Vector3(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-held.mid.x, -held.mid.y, -held.mid.z)).multiply(held.from);
    }
    m.decompose(stand.position, stand.quaternion, stand.scale);
  }

  /** The hand whose stick steps through the panel the other one points at, and that panel: [hand, panel] or null. */
  get stepping() {
    for (const h of this.tracked) {
      const p = h.hover?.p;
      if (!p || h.grab) continue;
      const other = this.tracked.find((q) => q !== h && !q.grab && !q.graph && !q.hover);
      if (other && (!p.dock || p.on === other)) return [other, p];
    }
    return null;
  }

  buttons() {
    const [stepper, p] = this.stepping ?? [];
    for (const h of this.hands) {
      const now = (h.source?.gamepad?.buttons ?? []).map((b) => b.pressed);
      const down = (i) => now[i] && !h.buttons[i];
      if (down(5)) this.engine.onEvent?.('xrMenu');
      if (down(4)) {
        if (h === stepper) {
          if (p.lit) { this.buzz(h, 0.3, 25); p.onSelect(p.lit); }
        } else if (h.side === 'left') this.placeGraph();
        else { playTick(); this.engine.playTime(); }
      }
      h.buttons = now;
    }
  }

  sticks(dt) {
    const [stepper, on] = this.stepping ?? [];
    const { stand } = this.engine;
    for (const h of this.tracked) {
      const [, , x = 0, y = 0] = h.source.gamepad?.axes ?? [];
      if (h !== stepper) this.release(h);
      if (h.grab || h.graph) continue; // (shove's)
      if (h.hover) { if (Math.abs(y) > DEAD) h.hover.p.panel.scrollBy(y * 850 * dt); continue; }
      if (h === stepper) { this.step(h, on, x, y, dt); continue; }
      const [sx, sy] = [tilt(x), tilt(y)];
      if (h.side === 'left') {
        if (!sx && !sy) continue;
        this.rig.position.add(new THREE.Vector3(sx, 0, sy).multiplyScalar(WALK * dt).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.facing));
      } else {
        if (sx) stand.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), sx * TURN * dt);
        if (sy) stand.scale.setScalar(Math.min(SCALES[1], Math.max(SCALES[0], stand.scale.x * Math.exp(-sy * GROW * dt))));
      }
    }
  }

  step(h, p, x, y, dt) {
    const dir = Math.max(Math.abs(x), Math.abs(y)) < STEP_AT ? null : Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'up' : 'down') : x < 0 ? 'left' : 'right';
    if (!dir) { this.release(h); return; }
    if (h.steps?.dir === dir) {
      h.steps.wait -= dt;
      if (h.steps.wait > 0) return;
      h.steps.wait = REPEAT[1];
    } else { this.release(h); h.steps = { dir, wait: REPEAT[0], p }; }
    const { lit, slide } = p.panel.step(dir, p.lit ?? p.over);
    if (lit !== p.lit) { playTick(); this.buzz(h, 0.15, 15); }
    p.lit = lit;
    if (slide) { h.steps.slid = lit; p.onSelect(slide); }
  }

  release(h) {
    if (h.steps?.slid) h.steps.p.onSelect(slideEndId(h.steps.slid));
    h.steps = null;
  }

  /** The Header Label low in front of the chest, swinging round after the way the head faces: the icons, the kind of graph, the scale. */
  placeLabel(dt) {
    const c = this.camera;
    const yaw = this.facing;
    this.swung = this.swung === undefined ? yaw : this.swung + Math.atan2(Math.sin(yaw - this.swung), Math.cos(yaw - this.swung)) * Math.min(1, dt * LABEL_FOLLOW);
    this.plaque.position.set(c.position.x - Math.sin(this.swung) * LABEL_AHEAD, c.position.y - LABEL_DOWN, c.position.z - Math.cos(this.swung) * LABEL_AHEAD);
    this.plaque.lookAt(c.getWorldPosition(new THREE.Vector3()));
    const s = this.engine.stand.scale.x;
    const n = (v) => (v < 9.95 ? String(+v.toFixed(1)) : String(Math.round(v)));
    const parts = [this.label.name, s >= 1 ? `${n(s)}:1` : `1:${n(1 / s)}`];
    const key = [ui.id, ...this.label.icons, ...parts].join('|');
    if (key === this.labelKey) return;
    this.labelKey = key;
    const { map } = this.plaque.material;
    drawHeaderLabel(map.image, { icons: this.label.icons, parts, mainPx: 52 }, () => { this.labelKey = ''; });
    map.needsUpdate = true;
  }
}
