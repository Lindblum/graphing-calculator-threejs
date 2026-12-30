// A 3D graph's text in XR: signs in the room that face you, each a sprite whose picture is kept while its text is the same.
import * as THREE from 'three';

const PX = 48; // the letters' height on the canvas
const PAD = 8;
let measure;

export class Labels {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.signs = [];
  }

  /** The signs of a frame: begin, put each, end (those left over are hidden). `size`: the letters' height in metres; `ground`: the outline's colour. */
  begin(size, ground) {
    this.used = 0;
    this.size = size;
    this.ground = ground;
  }

  /** `front`: over everything (what's pointed at). */
  put(text, position, { color, bold = false, front = false }) {
    let s = this.signs[this.used];
    if (!s) {
      const canvas = document.createElement('canvas');
      s = { canvas, sprite: new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false })) };
      s.sprite.raycast = () => {};
      this.group.add(s.sprite);
      this.signs.push(s);
    }
    this.used++;
    const key = `${text}|${color}|${bold}|${this.ground}`;
    if (s.key !== key) { s.key = key; this.paint(s, text, color, bold); }
    s.sprite.material.depthTest = !front;
    s.sprite.renderOrder = front ? 12 : 9;
    s.sprite.position.copy(position);
    s.sprite.scale.set((s.canvas.width / PX) * this.size, (s.canvas.height / PX) * this.size, 1);
    s.sprite.visible = true;
  }

  end() { for (const s of this.signs.slice(this.used)) s.sprite.visible = false; }

  paint({ canvas, sprite }, text, color, bold) {
    measure ??= document.createElement('canvas').getContext('2d');
    const font = `${bold ? 700 : 500} ${PX}px system-ui, sans-serif`;
    measure.font = font;
    canvas.width = Math.ceil(measure.measureText(text).width) + 2 * PAD;
    canvas.height = PX * 1.4;
    const pen = canvas.getContext('2d');
    pen.font = font;
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    pen.lineWidth = 9;
    pen.strokeStyle = this.ground;
    pen.strokeText(text, PAD, canvas.height / 2);
    pen.fillStyle = color;
    pen.fillText(text, PAD, canvas.height / 2);
    sprite.material.map?.dispose();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    if (!sprite.material.map) sprite.material.needsUpdate = true;
    sprite.material.map = map;
  }

  dispose() { for (const { sprite } of this.signs) { sprite.material.map?.dispose(); sprite.material.dispose(); } this.group.removeFromParent(); }
}
