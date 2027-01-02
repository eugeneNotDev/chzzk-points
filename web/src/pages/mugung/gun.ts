// 볼트액션 저격총 — 그림 파일 없이 코드로 만든 3D 모형. 단위 cm, 앞이 -z, 총열 축이 y=0.
import * as T from "three";

const toon = () => {
  const t = new T.DataTexture(new Uint8Array([88, 140, 200, 255]), 4, 1, T.RedFormat);
  t.minFilter = t.magFilter = T.NearestFilter;
  t.needsUpdate = true;
  return t;
};
// 도트에 어울리는 굵은 외곽선 — 멀수록 얇아지지 않게 거리만큼 부풀림
export const outline = (w: number) =>
  new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { w: { value: w } },
    vertexShader: "uniform float w;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);p.xyz+=n*w*(-p.z)*.01;gl_Position=projectionMatrix*p;}",
    fragmentShader: "void main(){gl_FragColor=vec4(.055,.05,.09,1.);}",
  });

type P3 = [number, number, number];
export type Gun = { G: T.Group; bolt: T.Group; handle: T.Group; right: T.Group; eye: T.Mesh };

// hands: 1인칭 화면용 손과 팔을 붙일지. line: 외곽선 굵기
export function buildGun(hands: boolean, line: number, lighter = 0): Gun {
  const ramp = toon(), edge = outline(line);
  const M = (c: number) => new T.MeshToonMaterial({ color: new T.Color(c).lerp(new T.Color(0xc4cce8), lighter), gradientMap: ramp });
  const m = {
    steel: M(0x747b98), dark: M(0x4a4e68), olive: M(0x7d9470), olive2: M(0x5f7259), rub: M(0x3a3748), glove: M(0x57506a), sleeve: M(0x4c5a8c), cuff: M(0xe9e6f2), glass: new T.MeshBasicMaterial({ color: 0x10182c }),
  };
  const G = new T.Group();
  const add = (g: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0, p: T.Object3D = G, o = true) => {
    const a = new T.Mesh(g, mat);
    a.position.set(x, y, z);
    p.add(a);
    if (o) a.add(new T.Mesh(g, edge));
    return a;
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  // r1: 앞(-z) 쪽 반지름
  const cyl = (r1: number, r2: number, l: number, n = 18) => new T.CylinderGeometry(r1, r2, l, n).rotateX(-Math.PI / 2);
  const ring6 = (n: number, f: (a: number, i: number) => void) => {
    for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2, i);
  };

  // 총열 · 소염기
  add(cyl(0.95, 1.35, 66), m.steel, 0, 0, -49);
  ring6(6, (a) => add(box(0.34, 0.34, 44), m.dark, Math.cos(a) * 1.02, Math.sin(a) * 1.02, -52, G, false));
  add(cyl(1.75, 1.75, 10), m.dark, 0, 0, -86);
  for (let i = 0; i < 3; i++) {
    add(box(3.9, 1.3, 1.1), m.rub, 0, 0.1, -83 - i * 2.9, G, false);
    add(cyl(1.95, 1.95, 0.6), m.steel, 0, 0, -81.6 - i * 2.9, G, false);
  }
  add(cyl(0.7, 0.7, 0.2), m.rub, 0, 0, -91.05, G, false);
  // 몸통
  add(cyl(1.95, 1.95, 26), m.steel, 0, 0.2, -5);
  add(box(3.5, 2.2, 25), m.steel, 0, -0.9, -5);
  add(box(0.3, 1.6, 7.5), m.rub, 1.85, 0.7, -5, G, false);
  add(box(2, 0.9, 26), m.dark, 0, 2.4, -7);
  for (let i = 0; i < 12; i++) add(box(2.1, 0.35, 0.9), m.steel, 0, 2.95, -18.6 + i * 2.05, G, false);
  // 개머리판 옆모습(엄지 구멍)
  const side = [[-38, -0.4], [-38, -3.4], [-34, -4.9], [-17, -5.2], [-9, -5.4], [5, -5.2], [7, -6], [8.5, -13.5], [10, -15.4], [14.6, -15.2], [15.6, -13.6], [15.5, -10.6], [18.5, -8.4], [26, -8.6], [36, -12.2], [43, -13.2], [43, 1], [25, 1.3], [21, -0.2], [12, -1.4], [8, -0.4]];
  const s = new T.Shape(side.map(([x, y]) => new T.Vector2(x, y)));
  s.holes.push(new T.Path([[14.6, -3.4], [21, -3], [24, -4.6], [22.6, -6.2], [16.4, -6.8], [14, -8]].map(([x, y]) => new T.Vector2(x, y))));
  const stock = new T.ExtrudeGeometry(s, { depth: 3.6, bevelEnabled: true, bevelThickness: 0.75, bevelSize: 0.6, bevelSegments: 2 });
  stock.translate(0, 0, -1.8).rotateY(-Math.PI / 2);
  add(stock, m.olive);
  add(box(4.4, 3, 13), m.olive2, 0, 2.1, 32.5);
  add(box(5, 14.6, 2.6), m.rub, 0, -6, 44.6);
  add(box(5.3, 1.1, 1), m.steel, 0, -2.6, 42.6, G, false);
  for (let i = 0; i < 7; i++) for (const k of [-1, 1]) add(box(0.3, 1.2, 1.5), m.olive2, k * 2.6, -3, -35 + i * 2.7, G, false);
  // 탄창 · 방아쇠울
  add(box(2.9, 8, 8), m.dark, 0, -8, -4);
  for (let i = 0; i < 3; i++) add(box(3.1, 0.4, 8.2), m.steel, 0, -7 - i * 1.6, -4, G, false);
  add(new T.TorusGeometry(2.3, 0.36, 6, 14, Math.PI).rotateZ(Math.PI).rotateY(Math.PI / 2), m.dark, 0, -6, 4.2);
  add(box(0.6, 2.4, 0.6), m.steel, 0, -7, 4.6, G, false);
  // 접은 양각대
  for (const k of [-1, 1]) {
    add(cyl(0.55, 0.55, 21, 8), m.dark, k * 1.8, -6.2, -26);
    add(cyl(0.95, 0.95, 2.4, 8), m.rub, k * 1.8, -6.2, -15.6);
  }
  add(box(4.4, 1.8, 2.4), m.dark, 0, -5.8, -36);
  // 조준경
  const Y = 7.6;
  const tube = [[-27, 0], [-27, 3.35], [-26.4, 3.6], [-19.5, 3.6], [-14.5, 1.95], [-4, 1.95], [-3.8, 2.35], [2.8, 2.35], [3, 1.95], [8, 1.95], [10, 2.7], [11, 2.95], [17.6, 2.95], [18.2, 2.7], [18.2, 0]];
  add(new T.LatheGeometry(tube.map(([z, r]) => new T.Vector2(r, z)), 26).rotateX(Math.PI / 2), m.dark, 0, Y, 0);
  add(cyl(3.7, 3.7, 1.2, 26), m.steel, 0, Y, -25.8, G, false);
  ring6(18, (a) => add(box(0.5, 0.5, 3.4), m.steel, Math.cos(a) * 2.95, Y + Math.sin(a) * 2.95, 13.4, G, false));
  add(cyl(3, 3, 0.3, 26), m.glass, 0, Y, -27.1, G, false);
  const eye = add(cyl(2.45, 2.45, 0.3, 26), m.glass, 0, Y, 18.3, G, false);
  for (const [x, y, rz] of [[0, Y + 2, 0], [2, Y, -Math.PI / 2], [-2, Y, Math.PI / 2]]) {
    const g = new T.Group();
    g.position.set(x, y, -0.5);
    g.rotation.z = rz;
    G.add(g);
    add(new T.CylinderGeometry(1.45, 1.6, 1.4, 16), m.dark, 0, 0.5, 0, g);
    add(new T.CylinderGeometry(1.75, 1.75, 2.4, 16), m.dark, 0, 2.1, 0, g);
    ring6(12, (a) => add(box(0.36, 2.1, 0.36), m.steel, Math.cos(a) * 1.72, 2.1, Math.sin(a) * 1.72, g, false));
  }
  for (const z of [-10, 6]) {
    add(cyl(2.55, 2.55, 2.4, 20), m.steel, 0, Y, z);
    add(box(2.6, 4, 2.4), m.steel, 0, Y - 3.4, z);
    for (const k of [-1, 1]) add(box(0.8, 1.5, 1.6), m.dark, k * 2.6, Y, z, G, false);
  }
  // 노리쇠
  const bolt = new T.Group(), handle = new T.Group();
  G.add(bolt);
  add(cyl(1.25, 1.25, 10, 14), m.steel, 0, 0.4, 9.5, bolt);
  handle.position.set(0, 0.4, 7.5);
  handle.rotation.z = -0.6;
  bolt.add(handle);
  add(new T.CylinderGeometry(0.55, 0.65, 6.6, 8).rotateZ(Math.PI / 2).translate(4.2, 0, 0), m.steel, 0, 0, 0, handle);
  add(new T.SphereGeometry(1.45, 12, 10), m.dark, 7.8, 0, 0, handle);

  // 손 — 검은 장갑, 흰 소맷단, 남색 소매
  const right = new T.Group();
  G.add(right);
  if (hands) {
    const left = new T.Group(), up = new T.Vector3(0, 1, 0), v = (p: P3) => new T.Vector3(...p);
    G.add(left);
    const between = (g: T.BufferGeometry, a: T.Vector3, b: T.Vector3, mat: T.Material, p: T.Object3D) =>
      add(g, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, p).quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    const bone = (a: P3, b: P3, r: number, p: T.Object3D) => between(new T.CapsuleGeometry(r, v(a).distanceTo(v(b)), 4, 9), v(a), v(b), m.glove, p);
    const arm = (a: P3, b: P3, p: T.Object3D) => {
      const A = v(a), B = v(b), n = B.clone().sub(A).normalize();
      between(new T.CylinderGeometry(3.5, 3.1, 3.4, 14), A, A.clone().addScaledVector(n, 3), m.cuff, p);
      between(new T.CylinderGeometry(6.2, 3.9, A.distanceTo(B) - 2, 14), A.clone().addScaledVector(n, 2.4), B, m.sleeve, p);
    };
    // 왼손: 앞덮개를 아래에서 받침
    bone([-1.6, -6.8, -22], [1.4, -6.9, -21], 2.5, left);
    bone([-1.4, -7, -18.6], [1.2, -7, -18.4], 2.3, left);
    for (let i = 0; i < 4; i++) {
      const z = -25.4 + i * 2.35;
      bone([2.4, -6.4, z], [3.8, -3.6, z + 0.2], 1.08, left);
      bone([3.8, -3.5, z + 0.2], [3.1, -1.4, z + 0.3], 0.98, left);
    }
    bone([-3, -6, -20], [-3.8, -2.6, -23.6], 1.15, left);
    bone([-1.4, -8, -18], [-3.6, -11, -12], 2.6, left);
    arm([-4, -11.6, -11], [-20, -34, 22], left);
    // 오른손: 손잡이
    bone([2.7, -7.5, 13.4], [2.4, -12, 12], 2.1, right);
    for (let i = 0; i < 4; i++) {
      const y = -7.4 - i * 1.95;
      bone([2.9, y, 11], [1.4, y - 0.1, 7.4], 1, right);
      if (i) bone([1.4, y - 0.1, 7.3], [-1.8, y, 7.6], 0.95, right);
    }
    bone([1.4, -7.2, 7.4], [1.1, -7, 4.6], 0.85, right);
    bone([2.8, -6.4, 14.6], [0.6, -3.4, 17.4], 1.15, right);
    bone([3.6, -10.4, 15], [6, -12.6, 20], 2.5, right);
    arm([6.6, -13, 21], [22, -28, 52], right);
  }
  return { G, bolt, handle, right, eye };
}
