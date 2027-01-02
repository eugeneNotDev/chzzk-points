// 무궁화 꽃이 피었습니다 — 100m 목장 세트장(3D). 그림 파일 없이 코드로만 만듦.
// 좌표(m): 결승선이 z=-3.7, 출발선이 z=-103.7. 술래는 z=0 근처 단상에서 -z 쪽을 보고, 네루는 +z 쪽으로 달려옴.
import * as T from "three";
import { clamp, hash as R, newCanvas, smooth } from "../bomb/util";

export const GOAL = 3.7; // 술래 자리에서 결승선까지
export const PODIUM = 1.7; // 단상 높이
const FAR = -118; // 출발선 뒤 벽
export const SHOUT = [..."무궁화꽃이피었습니다"];

export const pixelTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const [c, g] = newCanvas(w, h);
  draw(g);
  return asPixel(new T.CanvasTexture(c));
};
export const asPixel = <X extends T.Texture>(t: X) => {
  t.minFilter = t.magFilter = T.NearestFilter;
  t.generateMipmaps = false;
  return t;
};
type BoxOpt = { ry?: number; rz?: number; rx?: number };
const lambert = (o: T.MeshLambertMaterialParameters) => new T.MeshLambertMaterial(o);

export type Set3 = {
  scene: T.Scene;
  front: T.Group; // 술래 화면에선 안 보이는 것(단상·전광판·뒤쪽 나무)
  light(z: number, dusk: number): void; // 그림자를 비출 곳, 어둑해진 정도
  board(n: number, stop: boolean): void; // 전광판 글자
  dispose(): void;
};

export function createSet(hq: boolean): Set3 {
  const scene = new T.Scene(), front = new T.Group();
  scene.fog = new T.Fog(0xf2d9b4, 60, 175);
  scene.add(front);
  // 같은 재료의 상자는 한 번에 그림(기둥·울타리가 수백 개라 따로 그리면 느림)
  const lots = new Map<T.Group | T.Scene, Map<T.Material, T.Matrix4[]>>();
  const colors = new Map<number, T.Material>();
  const paint = (c: number) => {
    let m = colors.get(c);
    if (!m) colors.set(c, (m = lambert({ color: c })));
    return m;
  };
  const dummy = new T.Object3D();
  const box = (w: number, h: number, d: number, mat: number | T.Material, x: number, y: number, z: number, o: BoxOpt = {}, to: T.Group | T.Scene = scene) => {
    const m = typeof mat === "number" ? paint(mat) : mat;
    dummy.position.set(x, y, z);
    dummy.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    let g = lots.get(to);
    if (!g) lots.set(to, (g = new Map()));
    const l = g.get(m);
    if (l) l.push(dummy.matrix.clone());
    else g.set(m, [dummy.matrix.clone()]);
  };

  // ── 빛 ──
  const sun = new T.DirectionalLight(0xffdfa6, 2.5), sky = new T.HemisphereLight(0xd4e2ff, 0xa4b888, 1.9);
  sun.castShadow = hq;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 30, bottom: -30, near: 1, far: 110 });
  sun.shadow.bias = -0.002;
  scene.add(sun, sun.target, sky);

  // ── 바닥 ──
  const grass = pixelTexture(256, 256, (g) => {
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const n = R(x * 3.1 + y * 17.7), b = Math.sin(x * 0.05 + Math.sin(y * 0.04) * 2) * 0.5 + 0.5;
        g.fillStyle = n > 0.94 ? "#9ece68" : n < 0.1 ? "#609650" : b > 0.55 ? "#80b85c" : "#76ae58";
        g.fillRect(x, y, 1, 1);
      }
    for (let i = 0; i < 190; i++) {
      const x = (R(i) * 250) | 0, y = (R(i + 500) * 250) | 0;
      g.fillStyle = "#5c9650";
      g.fillRect(x, y + 1, 3, 1);
      g.fillStyle = "#b0de80";
      g.fillRect(x, y, 1, 1);
      g.fillRect(x + 2, y, 1, 1);
      if (i % 9 === 0) {
        g.fillStyle = i % 2 ? "#fff6d0" : "#ffd0dc";
        g.fillRect(x + 1, y, 1, 1);
      }
    }
  });
  grass.wrapS = grass.wrapT = T.RepeatWrapping;
  grass.repeat.set(3.2, 11.2);
  const flat = (w: number, d: number, z: number, y: number, m: T.Material) => {
    const a = new T.Mesh(new T.PlaneGeometry(w, d), m);
    a.rotation.x = -Math.PI / 2;
    a.position.set(0, y, z);
    a.receiveShadow = true;
    scene.add(a);
  };
  flat(40, 140, -50, 0, lambert({ map: grass, color: 0xe2dcd0 }));
  for (let m = 10; m < 100; m += 10) flat(17.6, m === 50 ? 0.26 : 0.16, -GOAL - m, 0.02, lambert({ color: m === 50 ? 0xf6f3e2 : 0xdfe8c2 }));
  flat(17.6, 0.2, -GOAL - 100, 0.012, lambert({ color: 0xf6f3e2 }));
  const check = pixelTexture(56, 2, (g) => {
    for (let i = 0; i < 28; i++)
      for (let y = 0; y < 2; y++) {
        g.fillStyle = (i + y) & 1 ? "#d8424a" : "#f8f2e4";
        g.fillRect(i * 2, y, 2, 1);
      }
  });
  flat(17.6, 0.62, -GOAL, 0.014, lambert({ map: check }));

  // ── 벽에 그린 하늘과 들판 ──
  const painted = pixelTexture(1024, 256, (g) => {
    const c = ["#6fa9d8", "#83b8de", "#9cc8e2", "#b9d6df", "#d8dfd2", "#f0dfb8", "#f8d79c"];
    for (let y = 0; y < 256; y++) {
      const v = clamp(y / 196) * (c.length - 1), k = v | 0, d = v - k;
      g.fillStyle = c[k];
      g.fillRect(0, y, 1024, 1);
      if (d > 0.72 && c[k + 1]) {
        g.fillStyle = c[k + 1];
        for (let x = (y & 1) * 2; x < 1024; x += d > 0.86 ? 2 : 4) g.fillRect(x, y, 1, 1);
      }
    }
    for (const [cx, cy, s] of [[90, 70, 24], [250, 104, 15], [420, 58, 30], [560, 110, 13], [690, 76, 22], [860, 52, 27], [985, 108, 14]]) {
      const puffs = Array.from({ length: 9 }, (_, i) => {
        const q = Math.sin(((i + 0.6) / 9) * Math.PI);
        return [cx + (i - 4) * s * 0.6, cy - q * s * 0.55 * (0.7 + R(cx * 3 + i) * 0.6), s * (0.3 + 0.42 * q)];
      });
      for (const [ox, oy, col] of [[2, 3, "#c9c6d6"], [0, 0, "#fbeed6"], [-1, -2, "#fffaf0"]] as const)
        for (const [x, y, r0] of puffs) {
          const r = r0 * (col === "#fffaf0" ? 0.72 : 1);
          g.fillStyle = col;
          for (let yy = -r; yy < r; yy++) {
            if (y + yy + oy > cy + s * 0.1 + (ox ? 2 : 0)) continue;
            const w = Math.sqrt(r * r - yy * yy);
            g.fillRect(Math.round(x - w + ox), Math.round(y + yy + oy), Math.round(w * 2), 1);
          }
        }
    }
    const hill = (b: number, a: number, f: number, p: number, c1: string, c2: string) => {
      for (let x = 0; x < 1024; x++) {
        const y = Math.round(b + a * Math.sin((x / 1024) * 6.2832 * f + p) + a * 0.45 * Math.sin((x / 1024) * 6.2832 * (f * 2 + 1) + p * 2));
        g.fillStyle = c1;
        g.fillRect(x, y, 1, 256 - y);
        g.fillStyle = c2;
        g.fillRect(x, y, 1, 2 + ((x >> 2) & 1));
      }
    };
    hill(196, 9, 3, 1, "#a9bd94", "#c9cd9c");
    hill(210, 8, 5, 2.4, "#86ab78", "#b2c283");
    hill(226, 5, 4, 0.7, "#6c9a64", "#9bbb70");
    g.fillStyle = "rgba(70,60,90,.13)";
    for (let x = 0; x < 1024; x += 64) g.fillRect(x, 0, 1, 256);
  });
  painted.wrapS = T.RepeatWrapping;
  const wall = (w: number, x: number, z: number, ry: number, rx: number, ox: number) => {
    const t = painted.clone();
    t.repeat.set(rx, 1);
    t.offset.x = ox;
    const a = new T.Mesh(new T.PlaneGeometry(w, 11), new T.MeshBasicMaterial({ map: t, fog: false }));
    a.position.set(x, 5.5, z);
    a.rotation.y = ry;
    scene.add(a);
  };
  wall(26, 0, FAR, 0, 0.62, 0.12);
  wall(140, -13, -50, Math.PI / 2, 3.3, 0.05);
  wall(140, 13, -50, -Math.PI / 2, 3.3, 0.4);
  wall(26, 0, 14, Math.PI, 0.62, 0.5);
  const roof = new T.Mesh(new T.PlaneGeometry(26, 140), new T.MeshBasicMaterial({ color: 0x2a2940, fog: false }));
  roof.rotation.x = Math.PI / 2;
  roof.position.set(0, 11, -50);
  scene.add(roof);

  // ── 천장 트러스와 조명 ──
  const truss = new T.MeshBasicMaterial({ color: 0x4a4866, fog: false }), glow = new T.MeshBasicMaterial({ color: 0xfff3cf, fog: false }), lamp = new T.MeshBasicMaterial({ color: 0x17162a, fog: false });
  for (let z = 8; z > -114; z -= 8) {
    for (const y of [9.6, 10.3]) box(26, 0.12, 0.12, truss, 0, y, z);
    for (let x = -12; x < 12; x++) box(0.07, 0.95, 0.07, truss, x + 0.5, 9.95, z, { rz: x & 1 ? 0.8 : -0.8 });
    for (let x = -9; x <= 9; x += 4.5) {
      box(0.75, 0.6, 0.6, lamp, x, 9.2, z);
      box(0.58, 0.1, 0.62, glow, x, 8.88, z + 0.02);
      for (const s of [-1, 1]) box(0.58, 0.44, 0.05, glow, x, 9.16, z + s * 0.33);
    }
  }
  // ── 울타리 ──
  const wood = 0xc99a68, wood2 = 0xb0805a;
  for (const s of [-1, 1]) {
    for (let z = 8; z > -112; z -= 1.7) box(0.2, 1.5, 0.2, wood, s * 9.3, 0.75, z);
    for (const y of [0.55, 1.12]) box(0.09, 0.2, 121, wood2, s * 9.3, y, -52);
  }
  for (let x = -8.4; x < 9; x += 1.7) if (Math.abs(x) > 3.8) box(0.2, 1.5, 0.2, wood, x, 0.75, -111);
  for (const s of [-1, 1]) for (const y of [0.55, 1.12]) box(5.2, 0.2, 0.09, wood2, s * 6.7, y, -111);

  // ── 헛간(출발선 뒤) ──
  const plank = (a: string, b: string) =>
    pixelTexture(64, 64, (g) => {
      g.fillStyle = a;
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = b;
      for (let x = 0; x < 64; x += 8) {
        g.fillRect(x, 0, 1, 64);
        for (let i = 0; i < 4; i++) g.fillRect((x + 2 + R(x + i) * 5) | 0, (R(x * 3 + i) * 60) | 0, 1, 5);
      }
    });
  const red = lambert({ map: plank("#b2473f", "#92353a") }), white = lambert({ color: 0xf3e6cf }), tiles = lambert({ map: plank("#5a4c66", "#47395a") }), B = -113;
  {
    const g = new T.ExtrudeGeometry(new T.Shape([[-4, 0], [-4, 3.7], [-2.8, 5.6], [0, 7], [2.8, 5.6], [4, 3.7], [4, 0]].map(([x, y]) => new T.Vector2(x, y))), { depth: 0.4, bevelEnabled: false });
    const u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 4, u.getY(i) / 4);
    red.map!.wrapS = red.map!.wrapT = T.RepeatWrapping;
    const a = new T.Mesh(g, red);
    a.position.set(0, 0, B - 0.4);
    a.receiveShadow = true;
    scene.add(a);
    for (const [x0, y0, x1, y1] of [[-4.3, 3.4, -2.8, 5.8], [-2.9, 5.75, 0, 7.25], [0, 7.25, 2.9, 5.75], [2.8, 5.8, 4.3, 3.4]]) {
      const l = Math.hypot(x1 - x0, y1 - y0), rz = Math.atan2(y1 - y0, x1 - x0);
      box(l + 0.1, 0.26, 1.3, tiles, (x0 + x1) / 2, (y0 + y1) / 2, B, { rz });
      box(l, 0.14, 0.1, white, (x0 + x1) / 2, (y0 + y1) / 2 - 0.2, B + 0.6, { rz });
    }
    box(4.2, 3.5, 0.1, new T.MeshBasicMaterial({ color: 0x2b1f2e }), 0, 1.75, B + 0.02);
    for (const s of [-1, 1]) {
      box(0.22, 3.7, 0.16, white, s * 2.15, 1.85, B + 0.1);
      const x = s * 3.4;
      box(2, 3.4, 0.12, red, x, 1.7, B + 0.2);
      for (const [w, h, dx, y, rz] of [[2, 0.18, 0, 3.3, 0], [2, 0.18, 0, 0.1, 0], [0.18, 3.4, -0.9, 1.7, 0], [0.18, 3.4, 0.9, 1.7, 0], [0.16, 3.7, 0, 1.7, 0.5], [0.16, 3.7, 0, 1.7, -0.5]]) box(w, h, 0.16, white, x + dx, y, B + 0.24, { rz });
    }
    box(4.6, 0.24, 0.18, white, 0, 3.65, B + 0.1);
    box(1.5, 1.2, 0.1, white, 0, 5.1, B + 0.05);
    box(1.15, 0.88, 0.12, new T.MeshBasicMaterial({ color: 0xffcf7a }), 0, 5.1, B + 0.08);
    box(0.1, 0.9, 0.14, white, 0, 5.1, B + 0.1);
    box(1.2, 0.1, 0.14, white, 0, 5.1, B + 0.1);
  }

  // ── 짚더미 · 나무 · 거리 팻말 ──
  const hay = lambert({
    map: pixelTexture(32, 24, (g) => {
      g.fillStyle = "#e2b95e";
      g.fillRect(0, 0, 32, 24);
      for (let i = 0; i < 120; i++) {
        g.fillStyle = ["#f4d684", "#c9963f", "#d8aa4c"][i % 3];
        g.fillRect((R(i) * 30) | 0, (R(i + 99) * 24) | 0, 3, 1);
      }
      g.fillStyle = "#9a5c3c";
      g.fillRect(8, 0, 1, 24);
      g.fillRect(23, 0, 1, 24);
    }),
  });
  for (let i = 0; i < 15; i++) {
    const s = i & 1 ? 1 : -1, z = -9 - i * 7 - R(i) * 3, x = s * (8.1 + R(i + 40) * 0.3);
    box(1.4, 0.8, 0.85, hay, x, 0.4, z, { ry: R(i + 7) * 0.5 - 0.25 });
    if (i % 3 === 0) {
      box(1.4, 0.8, 0.85, hay, x - s * 0.1, 0.4, z - 1.1, { ry: -0.15 });
      box(1.4, 0.8, 0.85, hay, x, 1.2, z - 0.5, { ry: 0.1 });
    }
  }
  const leaf = [0x7aa35c, 0x93b862, 0x608f58];
  const tree = (x: number, z: number, s: number, to?: T.Group) => {
    box(0.42 * s, 2.4 * s, 0.42 * s, 0x7a5644, x, 1.2 * s, z, {}, to);
    for (const [a, b, c, d, k] of [[0, 3.1, 0, 2.5, 0], [0.5, 4, 0.2, 1.9, 1], [-0.7, 3.8, -0.2, 1.7, 2], [-0.1, 4.9, 0, 1.3, 1]]) box(d * s, d * 0.82 * s, d * s, leaf[k], x + a * s, b * s, z + c * s, { ry: a }, to);
  };
  for (let i = 0; i < 28; i++) for (const s of [-1, 1]) tree(s * (10.9 + R(i * 2 + (s > 0 ? 1 : 0)) * 0.5), 1 - i * 4.1 - R(i + 60 + s) * 2, 0.95 + R(i * 5 + s) * 0.32);
  tree(6.6, B - 0.9, 1);
  tree(-6.8, B - 1, 1.1);
  for (const [x, z, s] of [[-7, 9.6, 1.15], [7.4, 9.4, 1.2], [-3.4, 11, 1], [3.6, 11.4, 0.95]]) tree(x, z, s, front);
  for (const m of [20, 40, 50, 60, 80, 100]) {
    const t = pixelTexture(40, 20, (g) => {
      g.fillStyle = "#8a5a3c";
      g.fillRect(0, 0, 40, 20);
      g.fillStyle = m === 50 ? "#ffe6b4" : "#f6ecd2";
      g.fillRect(1, 1, 38, 18);
      g.fillStyle = m === 50 ? "#b5333f" : "#4a3340";
      // 3×5 숫자 도트를 키워서
      const bits: Record<string, number[]> = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 8: [7, 5, 7, 5, 7] };
      const s = String(m), k = s.length > 2 ? 2 : 3, w = s.length * 4 * k - k, x0 = Math.round((40 - w) / 2), y0 = Math.round((20 - 5 * k) / 2);
      [...s].forEach((c, i) => bits[c].forEach((row, y) => [4, 2, 1].forEach((b, x) => row & b && g.fillRect(x0 + (i * 4 + x) * k, y0 + y * k, k, k))));
    });
    for (const s of [-1, 1]) {
      box(0.14, 2.1, 0.14, wood2, s * 8.75, 1.05, -GOAL - m);
      const a = new T.Mesh(new T.PlaneGeometry(1.7, 0.85), lambert({ map: t }));
      a.position.set(s * 8.75, 2.2, -GOAL - m - 0.09);
      a.rotation.y = Math.PI;
      front.add(a);
      const b = a.clone();
      b.position.z += 0.18;
      b.rotation.y = 0;
      scene.add(b);
    }
  }
  // ── 풀포기 ──
  const tuft = pixelTexture(9, 6, (g) => {
    for (const [x, y, h, c] of [[1, 2, 4, "#4f8a48"], [3, 0, 6, "#74ab58"], [5, 1, 5, "#62994f"], [7, 3, 3, "#86bb62"]] as const) {
      g.fillStyle = c;
      g.fillRect(x, y, 1, h);
    }
  });
  const N = 560, tufts = new T.InstancedMesh(new T.PlaneGeometry(0.42, 0.28), lambert({ map: tuft, alphaTest: 0.5, side: T.DoubleSide, emissive: 0x304020 }), N);
  for (let i = 0; i < N; i++) {
    const edge = i < 200, s = 0.7 + R(i + 9) * 0.6;
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(edge ? (i & 1 ? 1 : -1) * (8.6 + R(i) * 1.2) : (R(i) - 0.5) * 17, 0.13, -4.6 - R(i + 300) * 103);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tufts);

  // ── 단상과 전광판 ──
  const Z = -0.9;
  box(4.6, PODIUM, 2.6, lambert({ map: plank("#c99a68", "#9a6c4c") }), 0, PODIUM / 2, Z + 0.2, {}, front);
  box(4.9, 0.16, 2.9, 0xe6c08c, 0, PODIUM, Z + 0.2, {}, front);
  box(4.6, 0.5, 0.06, lambert({ map: check }), 0, PODIUM - 0.45, Z - 1.13, {}, front);
  for (const s of [-1, 1]) {
    box(0.34, 7.4, 0.34, 0x4a4866, s * 4.6, 3.7, Z + 1.6, {}, front);
    box(0.9, 0.5, 0.9, 0x34324c, s * 4.6, 0.25, Z + 1.6, {}, front);
  }
  box(9.6, 2.1, 0.3, 0x22203a, 0, 6.7, Z + 1.6, {}, front);
  const [led, lg] = newCanvas(192, 40), ledT = asPixel(new T.CanvasTexture(led)), screen = new T.Mesh(new T.PlaneGeometry(9.2, 1.92), new T.MeshBasicMaterial({ map: ledT, fog: false }));
  screen.rotation.y = Math.PI;
  screen.position.set(0, 6.7, Z + 1.42);
  front.add(screen);

  // 모아 둔 상자들을 실제로 올림
  const unit = new T.BoxGeometry(1, 1, 1);
  for (const [to, g] of lots)
    for (const [m, list] of g) {
      const a = new T.InstancedMesh(unit, m, list.length), basic = m instanceof T.MeshBasicMaterial;
      list.forEach((x, i) => a.setMatrixAt(i, x));
      a.castShadow = !basic;
      a.receiveShadow = !basic;
      a.frustumCulled = false;
      to.add(a);
    }

  let shown = "";
  return {
    scene,
    front,
    light(z, dusk) {
      const f = Math.round(z);
      sun.target.position.set(0, 0, f);
      sun.position.set(-15, 24, f - 36);
      const k = smooth(dusk);
      sun.intensity = 2.5 - 1.5 * k;
      sky.intensity = 1.9 - 0.75 * k;
    },
    board(n, stop) {
      const key = stop ? "stop" : String(n);
      if (key === shown) return;
      shown = key;
      lg.fillStyle = stop ? "#5a0f1c" : "#15142a";
      lg.fillRect(0, 0, 192, 40);
      lg.textAlign = "center";
      lg.textBaseline = "middle";
      lg.font = `900 ${stop ? 28 : 17}px "Noto Serif KR", serif`;
      if (stop) {
        lg.fillStyle = "#ffe3da";
        lg.fillText("멈춰!", 96, 21);
      } else
        SHOUT.forEach((c, i) => {
          lg.fillStyle = i < n ? "#ffd98a" : "#3a3760";
          lg.fillText(c, 15 + i * 17.2 + (i > 2 ? 4 : 0) + (i > 4 ? 4 : 0), 21);
        });
      ledT.needsUpdate = true;
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as T.Mesh;
        m.geometry?.dispose();
        for (const x of [m.material].flat()) {
          (x as T.MeshLambertMaterial | undefined)?.map?.dispose();
          x?.dispose();
        }
        if (o instanceof T.InstancedMesh) o.dispose();
      });
      sun.shadow.map?.dispose();
    },
  };
}
