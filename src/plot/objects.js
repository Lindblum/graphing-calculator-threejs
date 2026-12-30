import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { GLSL_LIB } from '../math/complex.js';

/** Line segments some pixels wide, whose buffer is kept and refilled. */
export class FatLines extends LineSegments2 {
  constructor({ color, width, planes = [], flat = false, opacity = 1 }) {
    super(new LineSegmentsGeometry(), new LineMaterial({
      color, linewidth: width, clipping: planes.length > 0, clippingPlanes: planes, depthTest: !flat, depthWrite: !flat, transparent: opacity < 1 || flat, opacity,
    }));
    this.width = width; // pixels (measure)
    this.capacity = 0;
    this.count = 0;
    this.frustumCulled = false;
    this.visible = false;
  }

  set(points) {
    this.points = points;
    const n = points.length / 6;
    this.visible = n > 0;
    if (!n) return;
    if (n > this.capacity) {
      this.capacity = Math.ceil(n * 1.5) + 64;
      this.geometry.dispose();
      this.geometry = new LineSegmentsGeometry();
      this.geometry.setPositions(new Float32Array(this.capacity * 6));
      this.buffer = this.geometry.attributes.instanceStart.data;
      this.buffer.setUsage(THREE.DynamicDrawUsage);
    }
    this.buffer.array.set(points);
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, points.length);
    this.buffer.needsUpdate = true;
    this.geometry.instanceCount = n;
  }

  /** The width: in pixels, or (`metres` a pixel) in the room's. */
  measure(metres) {
    const m = this.material;
    if (m.worldUnits !== (metres !== null)) { m.worldUnits = metres !== null; m.needsUpdate = true; }
    m.linewidth = metres === null ? this.width : this.width * metres;
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

/*
 * See-through surfaces. Drawn as three.js draws anything transparent, near and far parts mix in whatever order they come,
 * and what's behind isn't hidden at all: 95% looks nothing like 100%. So, before all else (opaque things by three's
 * reckoning, `transparent` left false, though they blend):
 *   the surfaces' depth alone: from then on, the nearest surface at each pixel is known;
 *   what's behind that: the lines and the like (`behind`), then the surfaces' other layers;
 *   the nearest surface over it, at its opacity.
 * Then the rest as ever, hidden where it's behind a surface. At 100% that's just what an opaque surface gives.
 */
const ORDER = { depth: -10, behind: -9, layers: -8, front: -7 };
const BLEND = { transparent: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

const kindOf = (o) => (o.isLineSegments2 ? LineSegments2 : o.isLineSegments ? THREE.LineSegments : THREE.Mesh);

/** What of `object` (a line, a dot, a complex function's surface) is behind the surfaces, for them to be seen through to; `on`: whether they can be. */
export function behind(object, on) {
  let t = object.userData.behind;
  if (!on) { if (t) t.visible = false; return; }
  if (!t) {
    const m = object.material.clone();
    Object.assign(m, BLEND, { depthTest: true, depthFunc: THREE.GreaterDepth, clippingPlanes: object.material.clippingPlanes });
    t = new (kindOf(object))(object.geometry, m);
    Object.assign(t, { frustumCulled: false, renderOrder: ORDER.behind, raycast: () => {} });
    object.userData.behind = t;
    object.add(t);
  }
  const { material: a } = t;
  const { material: b } = object;
  t.visible = true;
  t.geometry = object.geometry;
  if (b.isShaderMaterial && !b.isLineMaterial) { a.uniforms = b.uniforms; return; }
  a.color.copy(b.color);
  if (!b.isLineMaterial) return;
  if (a.worldUnits !== b.worldUnits) { a.worldUnits = b.worldUnits; a.needsUpdate = true; }
  a.linewidth = b.linewidth;
}
/** (before `object` is thrown away) */
export const dropBehind = (object) => object.userData.behind?.material.dispose();

/** A lit surface, tinted by height, with its grid drawn on it. `shared`: uniforms the engine keeps. */
export class Surface extends THREE.Mesh {
  constructor({ color, planes, shared }) {
    super(new THREE.BufferGeometry());
    this.frustumCulled = false;
    this.make = () => this.lit({ color, planes, shared });
    this.material.dispose();
    this.material = this.make();
    this.coats = []; // (the drawings a see-through one takes besides its own)
  }

  /** The surface's colour and opacity, 0 to 1. */
  look(color, opacity) {
    const clear = opacity < 1;
    if (clear && !this.coats.length) {
      const add = (renderOrder, props) => {
        const t = new THREE.Mesh(this.geometry, Object.assign(this.make(), props));
        Object.assign(t, { frustumCulled: false, renderOrder, raycast: () => {} });
        this.coats.push(t);
        this.add(t);
      };
      add(ORDER.depth, { colorWrite: false });
      // (its far side before its near one, as three does)
      for (const side of [THREE.BackSide, THREE.FrontSide]) add(ORDER.layers + (side === THREE.FrontSide ? 0.1 : 0), { ...BLEND, side, depthFunc: THREE.GreaterDepth });
    }
    if (this.clear !== clear) {
      this.clear = clear;
      Object.assign(this.material, clear ? BLEND : { blending: THREE.NormalBlending, depthWrite: true });
      this.material.needsUpdate = true;
      this.renderOrder = clear ? ORDER.front : 0;
    }
    for (const t of this.coats) t.visible = clear;
    for (const m of [this.material, ...this.coats.map((t) => t.material)]) { m.color.set(color); m.opacity = opacity; }
  }

  lit({ color, planes, shared }) {
    const material = new THREE.MeshStandardMaterial({
      color, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, clippingPlanes: planes, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 grid;\nvarying vec3 vGrid;\nvarying float vHeight;\nuniform float uHalf;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrid = grid;\nvHeight = position.z / uHalf * 0.5 + 0.5;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vGrid;
varying float vHeight;
uniform float uSpectrum;
uniform float uGrid;
vec3 spectrum(float x) { // viridis, by M. Zucker's polynomials
  vec3 c0 = vec3(0.2777, 0.0054, 0.3341), c1 = vec3(0.1051, 1.4046, 1.3846), c2 = vec3(-0.3309, 0.2148, 0.0951), c3 = vec3(-4.6342, -5.7991, -19.3324), c4 = vec3(6.2283, 14.1799, 56.6906), c5 = vec3(4.7764, -13.7451, -65.3530), c6 = vec3(-5.4355, 4.6459, 26.3124);
  vec3 s = c0 + x * (c1 + x * (c2 + x * (c3 + x * (c4 + x * (c5 + x * c6)))));
  return pow(clamp(s, 0.0, 1.0), vec3(2.2));
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float h = clamp(vHeight, 0.0, 1.0);
  vec3 tint = h < 0.5 ? mix(diffuseColor.rgb * 0.3, diffuseColor.rgb, h * 2.0) : mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1.0), 0.55), h * 2.0 - 1.0);
  diffuseColor.rgb = mix(tint, spectrum(h), uSpectrum);
  // a line where a coordinate is whole; not where it hardly changes (the surface lies along it)
  vec3 w = fwidth(vGrid);
  vec3 d = abs(fract(vGrid - 0.5) - 0.5) / max(w, 1e-6);
  vec3 on = (1.0 - smoothstep(0.4, 1.3, d)) * step(1e-4, w) * (1.0 - smoothstep(0.2, 0.5, w));
  diffuseColor.rgb *= 1.0 - 0.5 * uGrid * max(on.x, max(on.y, on.z));
}`);
    };
    return material;
  }

  set({ positions, normals, index, grid }) {
    this.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.setAttribute('grid', new THREE.BufferAttribute(grid, 3));
    g.setIndex(index);
    this.geometry = g;
    for (const t of this.coats) t.geometry = g;
    this.visible = index.length > 0;
  }

  dispose() { this.geometry.dispose(); for (const o of [this, ...this.coats]) o.material.dispose(); }
}

/** Flat colour over a 2D region. */
export class Fill extends THREE.Mesh {
  constructor(color) {
    super(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.frustumCulled = false;
  }

  set(points) {
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.visible = points.length > 0;
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

/**
 * A complex function, coloured by its value (hue: its angle; dark to light: its size), worked out by the GPU.
 * Flat, or raised to |w|, re w or im w.
 */
export class Domain extends THREE.Mesh {
  constructor({ glsl, before, start, uniforms: names }) {
    const size = Math.max(1, names.length);
    super(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uV: { value: new Array(size).fill(0) }, uCenter: { value: new THREE.Vector2() }, uSpan: { value: new THREE.Vector2(1, 1) }, uHalf: { value: new THREE.Vector3(1, 1, 1) },
        uHeight: { value: 0 }, uOz: { value: 0 }, uKz: { value: 1 }, uContours: { value: 1 },
      },
      vertexShader: `precision highp float;
uniform float uV[${size}]; uniform vec2 uCenter, uSpan; uniform vec3 uHalf; uniform int uHeight; uniform float uOz, uKz;
varying vec2 vZ; varying vec3 vP; varying vec3 vView;
${GLSL_LIB}
${before}vec2 f(vec2 z) { ${start} return ${glsl}; }
void main() {
  vZ = uCenter + position.xy * uSpan;
  vP = vec3(position.xy * uHalf.xy, 0.0);
  if (uHeight > 0) {
    vec2 w = f(vZ);
    float h = uHeight == 1 ? length(w) : uHeight == 2 ? w.x : w.y;
    if (!(h > -1e6)) h = h < 0.0 ? -1e6 : (h == h ? 1e6 : 0.0);
    vP.z = clamp((min(h, 1e6) - uOz) * uKz, -100.0, 100.0);
  }
  vec4 v = modelViewMatrix * vec4(vP, 1.0);
  vView = v.xyz;
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader: `precision highp float;
uniform float uV[${size}]; uniform vec3 uHalf; uniform int uHeight; uniform float uContours;
varying vec2 vZ; varying vec3 vP; varying vec3 vView;
${GLSL_LIB}
${before}vec2 f(vec2 z) { ${start} return ${glsl}; }
void main() {
  if (uHeight > 0 && abs(vP.z) > uHalf.z * 1.0001) discard;
  vec2 w = f(vZ);
  float m = length(w);
  vec3 c;
  if (!(m >= 0.0)) c = vec3(0.5);
  else if (m > 1e18) c = vec3(1.0);
  else {
    float a = carg(w);
    vec3 hue = 0.5 + 0.5 * cos(a - vec3(0.0, 2.0943951, 4.1887902)); // 0: red, 2π/3: green, 4π/3: blue
    hue = pow(hue, vec3(0.75));
    float l = m > 0.0 ? 0.5 + atan(log(m) * 0.35) / PI : 0.0;
    c = l < 0.5 ? hue * smoothstep(0.0, 0.42, l) : mix(hue, vec3(1.0), pow((l - 0.5) * 2.0, 1.6) * 0.9);
    if (uContours > 0.5 && m > 0.0) {
      c *= 0.78 + 0.22 * fract(log2(m));      // steps where |w| doubles
      float k = a * 6.0 / PI;                 // lines every 30° of arg w
      float fw = fwidth(k);
      float line = abs(fract(k - 0.5) - 0.5) / max(fw, 1e-6);
      if (fw < 0.5) c *= 0.8 + 0.2 * smoothstep(0.3, 1.4, line);
    }
  }
  if (uHeight > 0) {
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
    c *= 0.62 + 0.45 * abs(dot(n, normalize(vec3(0.25, 0.4, 0.9))));
  }
  gl_FragColor = vec4(c, 1.0);
}`,
    }));
    this.names = names;
    this.frustumCulled = false;
  }

  detail(n) {
    if (this.parts === n) return;
    this.parts = n;
    this.geometry.dispose();
    this.geometry = new THREE.PlaneGeometry(2, 2, n, n);
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}
