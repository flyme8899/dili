/**
 * 常用 3D 模型库（微缩沙盘 / 赛璐璐插画共用）。
 *
 * - 地形沙盘：阔叶树/针叶松（合并几何 + 顶点色，供 InstancedMesh 使用）、渔村小屋、灯塔、木栈桥、
 *   渔船/帆船、可拖拽测量小旗（布料波动着色器）、海拔探针、高度标尺杆；
 * - 赛璐璐插画（plateGL）：tree / willow / bamboo / banana / shrub / person / lantern / pots /
 *   bougain / bucket / duck / tray / chicken / dog / sign。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas2d } from '../room3d';

// ───────────────────────── 工具 ─────────────────────────
function withColor(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const merged = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)), false);
  for (const part of parts) part.dispose();
  return merged as THREE.BufferGeometry;
};

// ───────────────────────── 树木（InstancedMesh 用） ─────────────────────────
export interface TreeGeometries {
  broadleaf: THREE.BufferGeometry;
  pine: THREE.BufferGeometry;
}

/** 阔叶树：树干 + 两团树冠；针叶松：树干 + 三层圆锥 */
export function createTreeGeometries(): TreeGeometries {
  const trunk = (height: number, radius: number): THREE.BufferGeometry => {
    const g = new THREE.CylinderGeometry(radius * 0.7, radius, height, 6, 1);
    g.translate(0, height / 2, 0);
    return withColor(g, '#6b4a2c');
  };
  const crown = (radius: number, y: number, color: string, squash = 0.85): THREE.BufferGeometry => {
    const g = new THREE.IcosahedronGeometry(radius, 1);
    g.scale(1, squash, 1);
    g.translate(0, y, 0);
    return withColor(g, color);
  };
  const cone = (radius: number, height: number, y: number, color: string): THREE.BufferGeometry => {
    const g = new THREE.ConeGeometry(radius, height, 7, 1);
    g.translate(0, y, 0);
    return withColor(g, color);
  };
  const broadleaf = merge([
    trunk(0.5, 0.05),
    crown(0.34, 0.72, '#3f7a3a'),
    crown(0.24, 1.0, '#4c8b42', 0.9),
    crown(0.2, 0.56, '#356b33', 0.8),
  ]);
  const pine = merge([
    trunk(0.35, 0.045),
    cone(0.3, 0.6, 0.6, '#2f5d3a'),
    cone(0.24, 0.52, 0.92, '#356a41'),
    cone(0.17, 0.44, 1.22, '#3d7648'),
  ]);
  return { broadleaf, pine };
}

// ───────────────────────── 渔村小屋 ─────────────────────────
export function createHouse(roofColor: string, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.3, 0.38),
    new THREE.MeshStandardMaterial({ color: '#f1e7d4', roughness: 0.85 }),
  );
  wall.position.y = 0.15;
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  const roofGeometry = new THREE.CylinderGeometry(0.02, 0.34, 0.22, 4, 1);
  roofGeometry.rotateY(Math.PI / 4);
  roofGeometry.scale(1.05, 1, 0.82);
  const roof = new THREE.Mesh(roofGeometry, new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.7 }));
  roof.position.y = 0.41;
  roof.castShadow = true;
  group.add(roof);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.16, 0.02),
    new THREE.MeshStandardMaterial({ color: '#5b3b22', roughness: 0.8 }),
  );
  door.position.set(0.1, 0.08, 0.195);
  group.add(door);
  group.scale.setScalar(scale);
  return group;
}

// ───────────────────────── 灯塔 ─────────────────────────
export function createLighthouse(): { group: THREE.Group; lamp: THREE.Mesh } {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.14, 0.9, 12, 1),
    new THREE.MeshStandardMaterial({ color: '#f6f1e6', roughness: 0.7 }),
  );
  body.position.y = 0.45;
  body.castShadow = true;
  group.add(body);
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.12, 0.2, 12, 1),
    new THREE.MeshStandardMaterial({ color: '#b23a38', roughness: 0.7 }),
  );
  band.position.y = 0.5;
  group.add(band);
  const gallery = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12, 1),
    new THREE.MeshStandardMaterial({ color: '#3d4a52', roughness: 0.6 }),
  );
  gallery.position.y = 0.915;
  group.add(gallery);
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.14, 12, 1),
    new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd45e', emissiveIntensity: 2.4, roughness: 0.3 }),
  );
  lamp.position.y = 1.0;
  group.add(lamp);
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.1, 0.12, 12, 1),
    new THREE.MeshStandardMaterial({ color: '#b23a38', roughness: 0.6 }),
  );
  cap.position.y = 1.13;
  group.add(cap);
  return { group, lamp };
}

// ───────────────────────── 木栈桥 ─────────────────────────
export function createPier(length = 1.2): THREE.Group {
  const group = new THREE.Group();
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.03, length),
    new THREE.MeshStandardMaterial({ color: '#9a6f43', roughness: 0.85 }),
  );
  deck.position.y = 0.12;
  deck.castShadow = true;
  group.add(deck);
  const postGeometry = new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6);
  const postMaterial = new THREE.MeshStandardMaterial({ color: '#6b4a2c', roughness: 0.9 });
  const count = Math.max(2, Math.round(length / 0.28));
  for (let i = 0; i <= count; i += 1) {
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeometry, postMaterial);
      post.position.set(side * 0.07, -0.03, -length / 2 + (i / count) * length);
      group.add(post);
    }
  }
  return group;
}

// ───────────────────────── 渔船 / 帆船 ─────────────────────────
export function createBoat(sail: boolean): THREE.Group {
  const group = new THREE.Group();
  const hullGeometry = new THREE.BoxGeometry(0.16, 0.07, 0.46);
  const hull = new THREE.Mesh(
    hullGeometry,
    new THREE.MeshStandardMaterial({ color: sail ? '#7a4a2b' : '#2f5d7a', roughness: 0.7 }),
  );
  hull.position.y = 0.03;
  hull.castShadow = true;
  group.add(hull);
  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(0.085, 0.16, 4, 1),
    new THREE.MeshStandardMaterial({ color: sail ? '#7a4a2b' : '#2f5d7a', roughness: 0.7 }),
  );
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.position.set(0, 0.03, 0.3);
  group.add(bow);
  if (sail) {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.46, 6),
      new THREE.MeshStandardMaterial({ color: '#6b4a2c', roughness: 0.8 }),
    );
    mast.position.y = 0.26;
    group.add(mast);
    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, 0);
    sailShape.lineTo(0.2, 0);
    sailShape.lineTo(0, 0.34);
    sailShape.closePath();
    const sailMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(sailShape),
      new THREE.MeshStandardMaterial({ color: '#fdfaf2', roughness: 0.9, side: THREE.DoubleSide }),
    );
    sailMesh.position.set(0, 0.1, 0);
    sailMesh.rotation.y = Math.PI / 2;
    group.add(sailMesh);
  } else {
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.07, 0.12),
      new THREE.MeshStandardMaterial({ color: '#f1e7d4', roughness: 0.8 }),
    );
    cabin.position.set(0, 0.1, -0.06);
    group.add(cabin);
  }
  return group;
}

// ───────────────────────── 测量小旗（布料波动） ─────────────────────────
export interface FlagModel {
  group: THREE.Group;
  cloth: THREE.Mesh;
  uniforms: { uTime: { value: number } };
}

export function createFlag(color: string): FlagModel {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 1, 8),
    new THREE.MeshStandardMaterial({ color: '#3d2c12', roughness: 0.6, metalness: 0.2 }),
  );
  pole.position.y = 0.5;
  pole.castShadow = true;
  group.add(pole);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 0.03, 12),
    new THREE.MeshStandardMaterial({ color: '#3d2c12', roughness: 0.6 }),
  );
  base.position.y = 0.015;
  group.add(base);
  const uniforms = { uTime: { value: 0 } };
  const clothMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide });
  clothMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  float fw = uv.x;
  transformed.z += sin(uv.x * 9.0 - uTime * 6.5) * 0.05 * fw + sin(uv.x * 4.0 - uTime * 3.1) * 0.03 * fw;
  transformed.y += sin(uv.x * 6.0 - uTime * 5.0) * 0.012 * fw;`,
      );
  };
  clothMaterial.customProgramCacheKey = () => 'flag-cloth';
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26, 12, 4), clothMaterial);
  cloth.geometry.translate(0.21, 0, 0);
  cloth.position.set(0.012, 0.86, 0);
  cloth.castShadow = true;
  group.add(cloth);
  return { group, cloth, uniforms };
}

// ───────────────────────── 海拔探针 ─────────────────────────
export function createProbe(): THREE.Group {
  const group = new THREE.Group();
  const needle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 1.2, 8),
    new THREE.MeshStandardMaterial({ color: '#b23a38', roughness: 0.5 }),
  );
  needle.position.y = 0.6;
  needle.castShadow = true;
  group.add(needle);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 16, 12),
    new THREE.MeshPhysicalMaterial({ color: '#b23a38', roughness: 0.4, clearcoat: 0.6 }),
  );
  head.position.y = 1.2;
  group.add(head);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.12, 0.012, 8, 32),
    new THREE.MeshStandardMaterial({ color: '#b23a38', roughness: 0.5 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.02;
  group.add(ring);
  return group;
}

// ───────────────────────── 高度标尺杆 ─────────────────────────
export function createRuler(renderer: THREE.WebGLRenderer, maxMeters = 1100): THREE.Mesh {
  const [canvas, ctx] = canvas2d(32, 1024);
  ctx.fillStyle = '#fffdf6';
  ctx.fillRect(0, 0, 32, 1024);
  ctx.fillStyle = '#2f261e';
  for (let meters = 0; meters <= maxMeters; meters += 50) {
    const y = 1024 - (meters / maxMeters) * 1024;
    const width = meters % 100 ? 9 : 18;
    ctx.fillRect(0, y - 1, width, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1, 0.02),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }),
  );
  mesh.geometry.translate(0, 0.5, 0);
  return mesh;
}

// ───────────────────────── 赛璐璐道具（plateGL） ─────────────────────────
export interface PropParams {
  x?: number;
  z?: number;
  y?: number;
  s?: number;
  r?: number;
  h?: number;
  w?: number;
  d?: number;
  c?: string;
  c2?: string;
  n?: number;
  [key: string]: unknown;
}

const mat = (color: string): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 });

function box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(rTop: number, rBottom: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 10): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  return mesh;
}

function ball(r: number, color: string, x = 0, y = 0, z = 0, sy = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat(color));
  mesh.scale.y = sy;
  mesh.position.set(x, y + r * sy, z);
  mesh.castShadow = true;
  return mesh;
}

export type PropBuilder = (params: PropParams) => THREE.Object3D;

export const PROPS: Record<string, PropBuilder> = {
  tree(p) {
    const g = new THREE.Group();
    const h = (p.h as number) ?? 2.2;
    g.add(cyl(0.06, 0.1, h * 0.48, '#6b4a2c'));
    g.add(cyl(0.02, h * 0.32, h * 0.36, p.c ?? '#2f6e38', 0, h * 0.4, 0, 8));
    g.add(cyl(0.02, h * 0.22, h * 0.3, p.c2 ?? '#3d8a44', 0, h * 0.62, 0, 8));
    g.add(cyl(0.01, h * 0.12, h * 0.22, '#57a84e', 0, h * 0.82, 0, 7));
    return g;
  },
  willow(p) {
    const g = new THREE.Group();
    const h = (p.h as number) ?? 2.4;
    g.add(cyl(0.07, 0.12, h * 0.7, '#5b4630'));
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2;
      const strand = cyl(0.012, 0.028, h * 0.55, '#7fbf62', Math.cos(a) * h * 0.22, h * 0.42, Math.sin(a) * h * 0.22, 5);
      strand.rotation.z = Math.cos(a) * 0.35;
      strand.rotation.x = Math.sin(a) * 0.35;
      g.add(strand);
    }
    return g;
  },
  bamboo(p) {
    const g = new THREE.Group();
    const n = (p.n as number) ?? 5;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const h = 2 + ((i * 37) % 10) / 10;
      g.add(cyl(0.035, 0.045, h, '#7da65a', Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22, 6));
      g.add(ball(0.28, '#8fbf66', Math.cos(a) * 0.22, h * 0.82, Math.sin(a) * 0.22, 0.6));
    }
    return g;
  },
  banana(p) {
    const g = new THREE.Group();
    g.add(cyl(0.08, 0.11, 1.1, '#6b7a3a'));
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 0.3), mat('#5f9a45'));
      leaf.position.set(Math.cos(a) * 0.5, 1.15, Math.sin(a) * 0.5);
      leaf.rotation.y = -a;
      leaf.rotation.z = -0.35;
      leaf.castShadow = true;
      g.add(leaf);
    }
    void p;
    return g;
  },
  shrub(p) {
    const g = new THREE.Group();
    g.add(ball(0.42, p.c ?? '#5f8f45', 0, 0, 0, 0.75));
    g.add(ball(0.3, p.c2 ?? '#4f7d3a', 0.3, 0, 0.12, 0.8));
    return g;
  },
  person(p) {
    const g = new THREE.Group();
    const color = p.c ?? '#3d4a52';
    g.add(cyl(0.09, 0.11, 0.75, color, 0, 0, 0, 8));
    g.add(ball(0.13, '#f0d2b4', 0, 0.78, 0, 1));
    g.add(cyl(0.14, 0.14, 0.05, p.c2 ?? '#2f261e', 0, 0.86, 0, 8));
    return g;
  },
  lantern(p) {
    const g = new THREE.Group();
    g.add(cyl(0.02, 0.02, 1.5, '#3d2c12'));
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({ color: p.c ?? '#d8452e', emissive: p.c ?? '#d8452e', emissiveIntensity: 0.8, roughness: 0.6 }),
    );
    body.position.y = 1.55;
    g.add(body);
    return g;
  },
  pots(p) {
    const g = new THREE.Group();
    const n = (p.n as number) ?? 3;
    for (let i = 0; i < n; i += 1) {
      g.add(cyl(0.16, 0.11, 0.26, i % 2 ? '#8a5a3c' : '#a36a48', (i - (n - 1) / 2) * 0.36, 0, 0, 10));
    }
    return g;
  },
  bougain(p) {
    const g = new THREE.Group();
    g.add(ball(0.5, '#4f7d3a', 0, 0.1, 0, 0.8));
    g.add(ball(0.32, p.c ?? '#d94f8a', 0.12, 0.42, 0.1, 0.7));
    g.add(ball(0.26, p.c2 ?? '#e86aa0', -0.2, 0.3, -0.1, 0.7));
    return g;
  },
  bucket() {
    const g = new THREE.Group();
    g.add(cyl(0.14, 0.1, 0.24, '#7a6a55'));
    return g;
  },
  duck(p) {
    const g = new THREE.Group();
    g.add(ball(0.13, p.c ?? '#fdfaf2', 0, 0, 0, 0.75));
    g.add(ball(0.07, p.c ?? '#fdfaf2', 0.12, 0.14, 0, 1));
    g.add(box(0.07, 0.02, 0.04, '#e8a23a', 0.19, 0.17, 0));
    return g;
  },
  tray() {
    const g = new THREE.Group();
    g.add(cyl(0.34, 0.34, 0.05, '#b98a4e', 0, 0, 0, 14));
    return g;
  },
  chicken(p) {
    const g = new THREE.Group();
    g.add(ball(0.1, p.c ?? '#f6f1e6', 0, 0.06, 0, 0.9));
    g.add(ball(0.06, p.c ?? '#f6f1e6', 0.09, 0.17, 0, 1));
    g.add(box(0.03, 0.03, 0.02, '#d8452e', 0.09, 0.24, 0));
    return g;
  },
  dog(p) {
    const g = new THREE.Group();
    const color = p.c ?? '#b98a4e';
    g.add(box(0.34, 0.16, 0.14, color, 0, 0.1, 0));
    g.add(box(0.14, 0.14, 0.12, color, 0.22, 0.22, 0));
    for (const [x, z] of [
      [-0.12, 0.05],
      [0.12, 0.05],
      [-0.12, -0.05],
      [0.12, -0.05],
    ]) {
      g.add(box(0.05, 0.1, 0.05, color, x, 0, z));
    }
    return g;
  },
  sign(p) {
    const g = new THREE.Group();
    const w = (p.w as number) ?? 1.2;
    const h = (p.h as number) ?? 0.45;
    g.add(box(w, h, 0.06, '#3d2c12', 0, 1.6, 0));
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.86, h * 0.7),
      new THREE.MeshStandardMaterial({ color: '#c99c4c', roughness: 0.45, metalness: 0.6 }),
    );
    plate.position.set(0, 1.6 + h / 2, 0.035);
    g.add(plate);
    return g;
  },
};

/** 丘陵（InstancedMesh 用）：圆润的半椭球 */
export function createHillGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  geometry.scale(1, 0.5, 1);
  return geometry;
}

/** 草地野花（InstancedMesh 用） */
export function createGrassGeometry(): THREE.BufferGeometry {
  const blade = new THREE.ConeGeometry(0.03, 0.24, 4, 1);
  blade.translate(0, 0.12, 0);
  return blade;
}

/** 按参数把道具摆到场景里 */
export function placeProp(target: THREE.Object3D, key: string, params: PropParams): THREE.Object3D | null {
  const builder = PROPS[key];
  if (!builder) return null;
  const object = builder(params);
  object.position.set(params.x ?? 0, params.y ?? 0, params.z ?? 0);
  if (params.r !== undefined) object.rotation.y = params.r;
  object.scale.setScalar(params.s ?? 1);
  target.add(object);
  return object;
}
