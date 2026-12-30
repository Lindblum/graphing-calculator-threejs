// Save 3D: the graph as a .glb, for Blender, a 3D viewer or a slicer. The shaders and the clipping planes don't go with a
// file, so what they do is made real here: surfaces are cut at the box and coloured at their corners, lines are tubes, and a
// complex function's colours are drawn to a texture. The box is about a metre across, y up (glTF's way), as in XR.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Domain, FatLines } from './objects.js';
import { mapX, mapY, mapZ } from './sample.js';

const SIDES = 8; // a tube's
const TEXTURE = 1024;
const PER_PIXEL = 0.011; // half a pixel of Line Width, in the graph's units (as it's first seen)

/** Triangles cut to the box |x| ≤ half: `data` has `stride` numbers a corner, its place first; `index`, three corners each. */
export function clipTriangles(data, stride, index, half) {
  const out = [];
  const to = [];
  const moved = new Map();
  const keep = (v) => { out.push(...v); return out.length / stride - 1; };
  const corner = (i) => {
    if (!moved.has(i)) moved.set(i, keep(data.slice(i * stride, (i + 1) * stride)));
    return moved.get(i);
  };
  for (let t = 0; t < index.length; t += 3) {
    const at = [index[t], index[t + 1], index[t + 2]];
    let outside = false;
    let bad = false;
    for (const i of at) for (let a = 0; a < 3; a++) { const c = data[i * stride + a]; if (!Number.isFinite(c)) bad = true; if (Math.abs(c) > half[a]) outside = true; }
    if (bad) continue;
    if (!outside) { to.push(corner(at[0]), corner(at[1]), corner(at[2])); continue; }
    let shape = at.map((i) => Array.from(data.slice(i * stride, (i + 1) * stride)));
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      const next = [];
      shape.forEach((p, i) => {
        const q = shape[(i + 1) % shape.length];
        const dp = half[a] - s * p[a];
        const dq = half[a] - s * q[a];
        if (dp >= 0) next.push(p);
        if (dp >= 0 !== dq >= 0) next.push(p.map((x, k) => x + ((q[k] - x) * dp) / (dp - dq)));
      });
      shape = next;
    }
    const ids = shape.map(keep);
    for (let i = 2; i < ids.length; i++) to.push(ids[0], ids[i - 1], ids[i]);
  }
  return { data: out, index: to };
}

/** Segments ([x, y, z, x, y, z] each) cut to the box, joined end to end where they meet: [[Vector3, …], …]. */
export function chains(points, half) {
  const all = [];
  let end = null;
  for (let i = 0; i < points.length; i += 6) {
    let from = 0;
    let to = 1;
    for (let a = 0; a < 3; a++) {
      const p = points[i + a];
      const d = points[i + 3 + a] - p;
      if (!d) { if (Math.abs(p) > half[a]) to = -1; continue; }
      const [u, v] = [(-half[a] - p) / d, (half[a] - p) / d];
      from = Math.max(from, Math.min(u, v));
      to = Math.min(to, Math.max(u, v));
    }
    if (!(to > from)) { end = null; continue; }
    const at = (s) => new THREE.Vector3(...[0, 1, 2].map((a) => points[i + a] + (points[i + 3 + a] - points[i + a]) * s));
    const [p, q] = [at(from), at(to)];
    if (p.distanceToSquared(q) < 1e-12) continue;
    if (!end || end.distanceToSquared(p) > 1e-10) all.push([p]);
    all.at(-1).push(q);
    end = q;
  }
  return all;
}

function tubes(points, half, radius) {
  const position = [];
  const normal = [];
  const index = [];
  for (const chain of chains(points, half)) {
    const across = new THREE.Vector3();
    const side = new THREE.Vector3();
    const along = new THREE.Vector3();
    chain.forEach((p, i) => {
      along.copy(chain[Math.min(i + 1, chain.length - 1)]).sub(chain[Math.max(i - 1, 0)]).normalize();
      // (the ring before's direction, straightened: the tube doesn't twist)
      if (i) across.addScaledVector(along, -across.dot(along));
      if (across.lengthSq() < 1e-6) across.set(Math.abs(along.x) < 0.8 ? 1 : 0, Math.abs(along.x) < 0.8 ? 0 : 1, 0).addScaledVector(along, -(Math.abs(along.x) < 0.8 ? along.x : along.y));
      across.normalize();
      side.crossVectors(along, across);
      const base = position.length / 3;
      for (let k = 0; k < SIDES; k++) {
        const a = (2 * Math.PI * k) / SIDES;
        const n = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
        normal.push(n.x, n.y, n.z);
        position.push(p.x + n.x * radius, p.y + n.y * radius, p.z + n.z * radius);
        if (i) { const l = (k + 1) % SIDES; index.push(base - SIDES + k, base - SIDES + l, base + l, base - SIDES + k, base + l, base + k); }
      }
      if (i === 0 || i === chain.length - 1) for (let k = 2; k < SIDES; k++) index.push(base, ...(i ? [base + k - 1, base + k] : [base + k, base + k - 1]));
    });
  }
  return index.length ? geometry({ position, normal }, index) : null;
}

function geometry(attributes, index) {
  const g = new THREE.BufferGeometry();
  for (const [name, array] of Object.entries(attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute(array, name === 'uv' ? 2 : 3));
  g.setIndex(index);
  return g;
}

/** Corners as clipTriangles leaves them (place, normal, then uv) as a geometry. */
function split({ data, index }, stride) {
  const pick = (from, size) => { const a = []; for (let i = 0; i < data.length; i += stride) for (let k = 0; k < size; k++) a.push(data[i + from + k]); return a; };
  return geometry({ position: pick(0, 3), normal: pick(3, 3), ...(stride > 6 && { uv: pick(6, 2) }) }, index);
}

const SPECTRUM = [[0.2777, 0.0054, 0.3341], [0.1051, 1.4046, 1.3846], [-0.3309, 0.2148, 0.0951], [-4.6342, -5.7991, -19.3324], [6.2283, 14.1799, 56.6906], [4.7764, -13.7451, -65.353], [-5.4355, 4.6459, 26.3124]];
/** A surface's colour at height h (0–1), linear: Surface's shader (objects.js), in JS. */
function shade(h, color, spectrum) {
  return [color.r, color.g, color.b].map((c, i) => {
    if (spectrum) return Math.min(1, Math.max(0, SPECTRUM.reduceRight((s, k) => s * h + k[i], 0))) ** 2.2;
    return h < 0.5 ? c * (0.3 + 1.4 * h) : c + (1 - c) * 0.55 * (2 * h - 1);
  });
}

function surfaceMesh(mesh, engine) {
  const { half, options } = engine;
  const { position, normal } = mesh.geometry.attributes;
  const data = new Float32Array(position.count * 6);
  for (let i = 0; i < position.count; i++) for (let a = 0; a < 3; a++) { data[i * 6 + a] = position.array[i * 3 + a]; data[i * 6 + 3 + a] = normal.array[i * 3 + a]; }
  const cut = clipTriangles(data, 6, mesh.geometry.index.array, half);
  if (!cut.index.length) return null;
  const g = split(cut, 6);
  const color = [];
  for (let i = 2; i < cut.data.length; i += 6) color.push(...shade(Math.min(1, Math.max(0, cut.data[i] / half[2] / 2 + 0.5)), mesh.material.color, options.surface === 'spectrum'));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const opacity = options.opacity / 100;
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, transparent: opacity < 1, opacity }));
}

/** A complex function's colours over the box, as a picture. */
function domainTexture(mesh, plot, renderer) {
  const flat = new Domain(plot);
  const u = flat.material.uniforms;
  for (const [k, { value }] of Object.entries(mesh.material.uniforms)) u[k].value = value;
  Object.assign(u, { uHalf: { value: new THREE.Vector3(1, 1, 1) }, uHeight: { value: 0 } });
  const target = new THREE.WebGLRenderTarget(TEXTURE, TEXTURE);
  const scene = new THREE.Scene().add(flat);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1));
  const bytes = new Uint8Array(TEXTURE * TEXTURE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, TEXTURE, TEXTURE, bytes);
  renderer.setRenderTarget(before);
  target.dispose();
  flat.dispose();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEXTURE;
  const pen = canvas.getContext('2d');
  const picture = pen.createImageData(TEXTURE, TEXTURE);
  const row = TEXTURE * 4;
  for (let y = 0; y < TEXTURE; y++) picture.data.set(bytes.subarray(y * row, (y + 1) * row), (TEXTURE - 1 - y) * row); // (WebGL's rows go up)
  pen.putImageData(picture, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function domainMesh(mesh, plot, { half, map, renderer, quality }) {
  const { uHeight } = mesh.material.uniforms;
  const n = uHeight.value ? quality.grid * 2 : 1;
  const plane = new THREE.PlaneGeometry(2 * half[0], 2 * half[1], n, n);
  const { position, uv } = plane.attributes;
  for (let i = 0; i < position.count; i++) {
    let z = 0;
    if (uHeight.value) {
      const [a, b] = plot.f(position.getX(i) / map.kx + map.ox, position.getY(i) / map.ky + map.oy);
      z = Math.min(100, Math.max(-100, mapZ(map, [Math.hypot(a, b), a, b][uHeight.value - 1])));
    }
    position.setZ(i, z);
  }
  plane.computeVertexNormals();
  const { normal } = plane.attributes;
  const data = new Float32Array(position.count * 8);
  for (let i = 0; i < position.count; i++) data.set([position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i), uv.getX(i), uv.getY(i)], i * 8);
  const cut = clipTriangles(data, 8, plane.index.array, half);
  plane.dispose();
  if (!cut.index.length) return null;
  return new THREE.Mesh(split(cut, 8), new THREE.MeshStandardMaterial({ map: domainTexture(mesh, plot, renderer), roughness: 0.6, metalness: 0, side: THREE.DoubleSide }));
}

/** The 3D graph shown, as a scene of plain meshes; null if there's nothing in it. */
export function model(engine, items) {
  const { half, plots, options, map, box } = engine;
  const graph = new THREE.Group();
  graph.name = 'Graph';
  graph.rotation.x = -Math.PI / 2;
  graph.scale.setScalar(0.1);
  const radius = options.lineWidth * PER_PIXEL;
  const tube = (points, color, r) => { const g = tubes(points, half, r); return g && new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0 })); };
  for (const item of items) {
    const p = plots.get(item.id);
    if (!p) continue;
    for (const part of Object.values(p.parts)) {
      if (!part.visible) continue;
      let mesh;
      if (part instanceof Domain) mesh = domainMesh(part, p.result.plot, engine);
      else if (part instanceof FatLines) mesh = tube(part.points, part.material.color, radius);
      else if (part === p.parts.surface) mesh = surfaceMesh(part, engine);
      else { mesh = new THREE.Mesh(part.geometry.clone(), new THREE.MeshStandardMaterial({ color: part.material.color, roughness: 0.4, metalness: 0 })); mesh.position.copy(part.position); }
      if (mesh) { mesh.name = item.text; graph.add(mesh); }
    }
  }
  if (!graph.children.length) return null;
  // the axes, where 0 is in the box
  const zero = [mapX, mapY, mapZ].map((f, a) => { const [lo, hi] = box['xyz'[a]]; return lo <= 0 && hi >= 0 ? f(map, 0) : null; });
  ['#ff5a5f', '#1fb886', '#3d8bff'].forEach((color, a) => {
    if (zero.some((z, i) => i !== a && z === null)) return;
    const ends = [-1, 1].flatMap((s) => zero.map((z, i) => (i === a ? s * half[a] : z)));
    const mesh = tube(ends, color, 1.5 * PER_PIXEL);
    mesh.name = `${'xyz'[a]} axis`;
    graph.add(mesh);
  });
  return graph;
}

export async function glb(engine, items) {
  const graph = model(engine, items);
  if (!graph) return null;
  try {
    return new Blob([await new GLTFExporter().parseAsync(new THREE.Scene().add(graph), { binary: true })], { type: 'model/gltf-binary' });
  } finally {
    graph.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
  }
}
