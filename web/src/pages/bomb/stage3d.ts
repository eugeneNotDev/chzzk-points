// 폭탄 돌리기 — 3D 세트장(바닥판·테두리·전광판·조명). 그림 파일 없이 코드로만 만듦.
// 좌표: 화면은 480×270 "도트"를 기준으로 계산하고(proj), 그중 보여 줄 네모(View)만 잘라서 그림 — 캐릭터(engine.ts)도 같은 좌표를 씀.
import * as T3 from "three";
import { clamp, hash, mk, mx, type RGB } from "./util";

export const W = 480;
export const H = 270;
const NX = 14, NY = 8, TS = 24, AX = NX / 2, AY = NY / 2;
const BOOMS = 2;
// 보여 줄 네모: 왼쪽 위(ox, oy)와 크기(도트)
export type View = { ox: number; oy: number; vw: number; vh: number };
export type Stage3Frame = {
  t: number; view: View;
  ca: RGB; cb: RGB; // 바닥 색 두 가지
  led: boolean; // 전광판이 보이는지
  dim: number; dark: number; // 시작 때 밝기, 뽑는 동안 어둡기
  hot: number; tick: number; boom: number; // 폭탄 다급함 0~1, 째깍 번쩍 0~1, 폭발 빛 0~1
  active: boolean;
  bombs: { x: number; y: number; e: number }[]; // 폭탄 든 사람 발밑(바닥 도트)
  booms: { x: number; y: number; age: number }[];
  spots: { x: number; y: number; a: number }[];
  win: { x: number; y: number; k: number } | null;
  bloom: boolean; // 번짐을 넣을지(느린 기기에선 뺌)
  base: number; // 이미 줄어든 단계
  falls: { r: number; age: number }[]; // 지금 줄어드는 단계
};
const wx = (x: number) => x / TS - AX;
const wz = (y: number) => y / TS - AY;

const HEAD = `uniform float t,ledP,br,dim;uniform sampler2D led;uniform vec4 bomb[${BOOMS}];uniform vec4 boom[${BOOMS}];uniform vec3 ca,cb,win;uniform vec3 spot[2];varying vec3 wp;
float h2(vec2 p){p=mod(p,289.);return fract(sin(dot(p,vec2(12.71,31.17)))*4375.85453);} float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}

#ifdef LQ
vec3 refl(vec3 w,float rough){float d=w.z+6.0;return mix(ca,cb,.5)*step(0.,d)*exp(-d*.45)*(1.-smoothstep(5.5,7.5,abs(w.x)))*.55;}
#else
vec3 refl(vec3 w,float rough){float d=w.z+6.0;float v=d*.30;if(v<0.||v>1.2)return vec3(0);float o=1.6*rough*(.4+v)/14.;vec2 q=vec2(w.x/14.+.5,v*.8);vec3 s=texture2D(led,q,5.).rgb*.5+(texture2D(led,q-vec2(o,0.),5.).rgb+texture2D(led,q+vec2(o,0.),5.).rgb)*.25;float m=smoothstep(-.06,.06,q.x)*(1.-smoothstep(.94,1.06,q.x))*(1.-smoothstep(.85,1.,q.y));return s*m*exp(-d*.34)*1.5;}
#endif
`;
const VS = `varying vec3 wp;void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const GROUND = `void main(){vec2 p=wp.xz;float n=ns(p*1.7)*.6+ns(p*6.)*.4;vec3 c=vec3(.020,.024,.052)*(.8+.5*n);vec2 g=abs(fract(p/2.)-.5);c*=1.-.35*smoothstep(.488,.497,max(g.x,g.y));
c+=refl(wp,.55)*(.55+.5*n)*ledP;float ex=max(abs(p.x)-7.5,0.),ez=max(abs(p.y)-4.5,0.);float d=length(vec2(ex,ez));c+=mix(ca,cb,.5)*exp(-d*1.15)*.42*(.7+.5*n);
for(int i=0;i<${BOOMS};i++){float q=length(p-bomb[i].xy);c+=vec3(1.,.28,.16)*bomb[i].z*exp(-q*.75)*.35;float a=boom[i].z;if(a<1.2){q=length(p-boom[i].xy);c+=vec3(1.,.62,.3)*exp(-a*6.)*exp(-q*.35)*.45;}}
c+=vec3(.05,.10,.34)*exp(-length(p-vec2(-10.,-5.))*.35)*.8+vec3(.36,.05,.22)*exp(-length(p-vec2(10.,-5.))*.35)*.7;gl_FragColor=vec4(c,1.);}`;
const PIT = `void main(){vec2 p=wp.xz;float f=ns(p*.8+vec2(t*.35,-t*.2)+40.)*.6+ns(p*2.1-vec2(t*.3,0.)+40.)*.4;vec3 c=mix(vec3(.010,.012,.034),mix(ca,cb,.5)*.34,smoothstep(.35,.95,f));vec2 g=abs(fract(p)-.5);c+=mix(ca,cb,.4)*.10*smoothstep(.46,.5,max(g.x,g.y));for(int i=0;i<${BOOMS};i++){float q=length(p-bomb[i].xy);c+=vec3(1.,.25,.15)*bomb[i].z*exp(-q*.9)*.22;}gl_FragColor=vec4(c,1.);}`;
const TILE_V = `attribute vec4 ic;varying vec4 vc;varying vec3 wp,nn;varying vec2 lu;void main(){vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);wp=p.xyz;vc=ic;nn=normal;lu=position.xz/.985;gl_Position=projectionMatrix*viewMatrix*p;}`;
const TILE = `varying vec4 vc;varying vec3 nn;varying vec2 lu;void main(){vec2 p=wp.xz;
if(nn.y<.5){vec3 c=vec3(.03,.035,.09)+vc.rgb*.35;c+=mix(ca,cb,.5)*.6*smoothstep(.0,.03,.05-abs(wp.y+.03));gl_FragColor=vec4(c*vc.a,1.);return;}
float w=ns(p*.42+vec2(t*.22,t*.13)+40.)*.65+ns(p*1.1-vec2(t*.3,0.)+80.)*.35;float sw=pow(.5+.5*sin(p.x*.62+p.y*.35-t*1.5),6.);
vec3 c=mix(ca,cb,smoothstep(.25,.8,w))*(.34+.28*w+.40*sw);
float e=max(abs(lu.x),abs(lu.y))*2.;c*=mix(1.12,.80,smoothstep(.2,1.,e));c+=mix(ca,cb,w)*.16*smoothstep(.86,.95,e)*(1.-smoothstep(.95,.985,e));c*=1.-.72*smoothstep(.955,.995,e);
vec2 mm=abs(fract(lu*8.)-.5);c*=1.-.09*smoothstep(.38,.5,max(mm.x,mm.y));
c=mix(c,vc.rgb,clamp(max(max(vc.r,vc.g),vc.b)*1.6,0.,.94));
for(int i=0;i<${BOOMS};i++){vec4 b=bomb[i];if(b.w<=0.)continue;float q=length(p-b.xy);float in_=1.-smoothstep(br-.05,br+.02,q);vec3 rc=mix(vec3(.46,.035,.075),vec3(1.,.27,.13),b.z);c=mix(c,rc*(.62+.45*smoothstep(0.,br,q))*(1.-.45*smoothstep(.955,.995,e)),in_*.9);c+=vec3(1.,.45,.25)*(1.-smoothstep(.0,.075,abs(q-br)))*(.35+.65*b.z);float pr=mix(.2,br,1.-b.z);c+=vec3(1.,.5,.3)*(1.-smoothstep(.0,.10,abs(q-pr)))*b.z*.5;c+=vec3(1.,.20,.10)*exp(-max(q-br,0.)*1.0)*b.z*.42*(1.-in_);}
for(int i=0;i<${BOOMS};i++){float a=boom[i].z;float q=length(p-boom[i].xy);if(a<1.6){float r=a*13.;float d=(q-r)*.75;float rg=exp(-d*d);c+=vec3(.95,.50,.20)*rg*(1.-a/1.6)*.55;c+=vec3(1.,.50,.22)*exp(-a*7.)*exp(-q*.32)*.6;}if(a<4.){float s=(1.-smoothstep(.3,1.05,q+ns(p*4.+40.)*.7-.3))*(1.-smoothstep(2.6,4.,a));c=mix(c,vec3(.022,.018,.03)+vec3(.9,.22,.05)*exp(-a*2.2)*ns(p*7.+40.)*.9,s*.93);}}
for(int i=0;i<2;i++){float q=length(p-spot[i].xy);c+=vec3(1.,.92,.72)*spot[i].z*(1.-smoothstep(.72,.86,q))*(.55+.3*smoothstep(0.,.8,q));}
if(win.z>0.){float q=length(p-win.xy);vec2 ti=floor(p);float hs=h2(ti+40.);vec3 hu=mix(vec3(1.,.62,.16),mix(vec3(1.,.26,.46),vec3(.28,.52,1.),step(.5,hs)),step(.42,fract(hs*7.)));float wv=.5+.5*cos(length(ti+.5-win.xy)*1.5-t*7.);c=mix(c,hu*(.46+.6*wv*wv)*(1.-.6*smoothstep(.955,.995,e)),win.z*.95);c+=vec3(1.,.9,.6)*exp(-q*1.5)*.5*win.z;}
c+=refl(wp,.3)*.62*ledP;gl_FragColor=vec4(c*dim*vc.a,1.);}`;
// 번짐: 밝은 곳만 작은 그림에 뽑아 흐리게 한 뒤 더함 + 가장자리 어둡게
const QV = `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const BRIGHT = `uniform sampler2D a;varying vec2 u;void main(){vec3 c=texture2D(a,u).rgb;gl_FragColor=vec4(clamp((c*.72-.5)*2.3+.5,0.,1.),1.);}`;
const BLUR = `uniform sampler2D a;uniform vec2 d;varying vec2 u;void main(){vec3 s=texture2D(a,u).rgb*.2;for(int i=1;i<=5;i++){float w=.155-.0265*float(i);s+=(texture2D(a,u+d*float(i)*1.6).rgb+texture2D(a,u-d*float(i)*1.6).rgb)*w*1.05;}gl_FragColor=vec4(s,1.);}`;
const FINAL = `uniform sampler2D a,b;uniform float k;varying vec2 u;void main(){vec3 c=texture2D(a,u).rgb+texture2D(b,u).rgb*k;vec2 q=(u-.5)*vec2(1.,.86);c*=1.-.62*smoothstep(.34,.74,length(q));gl_FragColor=vec4(c,1.);}`;

export function createStage(canvas: HTMLCanvasElement, led: HTMLCanvasElement, hq: boolean) {
  T3.ColorManagement.enabled = false;
  const rn = new T3.WebGLRenderer({ canvas, antialias: !hq, powerPreference: "high-performance" });
  rn.outputColorSpace = T3.LinearSRGBColorSpace;
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const S3 = new T3.Scene();
  S3.background = new T3.Color(0x05060f);
  S3.fog = new T3.Fog(0x070a1a, 30, 52);
  const PITCH = (54 * Math.PI) / 180, DIST = 31.5;
  const cam = new T3.PerspectiveCamera(22, W / H, 1, 90);
  cam.position.set(0, Math.sin(PITCH) * DIST, Math.cos(PITCH) * DIST);
  cam.lookAt(0, 0, 0);
  cam.setViewOffset(W, H, 47, -31, W, H);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const cam2 = cam.clone();
  const v3 = new T3.Vector3();
  const proj3 = (x: number, y: number, z: number): [number, number] => {
    v3.set(x, y, z).project(cam);
    return [((v3.x + 1) / 2) * W, ((1 - v3.y) / 2) * H];
  };
  // 바닥 도트 → 화면 도트
  const proj = (x: number, y: number) => proj3(wx(x), 0, wz(y));

  const LM = (o: T3.MeshLambertMaterialParameters) => keep(new T3.MeshLambertMaterial(o));
  const BM = (c: number) => keep(new T3.MeshBasicMaterial({ color: c }));
  const box = (w: number, h: number, d: number, m: T3.Material, x: number, y: number, z: number, rz = 0) => {
    const a = new T3.Mesh(keep(new T3.BoxGeometry(w, h, d)), m);
    a.position.set(x, y, z);
    a.rotation.z = rz;
    a.matrixAutoUpdate = false;
    a.updateMatrix();
    S3.add(a);
    return a;
  };
  const hemi = new T3.HemisphereLight(0x6f8cff, 0x1a1230, 0.75);
  const key = new T3.DirectionalLight(0xa8c0ff, 0.7);
  key.position.set(-8, 18, 10);
  S3.add(hemi, key);
  const wash = ([[-9, 0x2a7bff], [0, 0x5a5cff], [9, 0xff3f9a]] as const).map(([x, c]) => {
    const l = new T3.PointLight(c, 60, 16, 1.8);
    l.position.set(x, 4.2, -5.2);
    S3.add(l);
    return l;
  });
  const flash = new T3.PointLight(0xffd090, 0, 30, 1.4);
  S3.add(flash);

  const lT = keep(new T3.CanvasTexture(led));
  if (!hq) lT.generateMipmaps = false;
  lT.minFilter = hq ? T3.LinearMipmapLinearFilter : T3.LinearFilter; // 작게 보일 때 점무늬가 어른거리지 않게
  const vec4s = (z = 0) => Array.from({ length: BOOMS }, () => new T3.Vector4(0, 0, z, 0));
  const U = {
    t: { value: 0 }, led: { value: lT }, ledP: { value: 1 }, bomb: { value: vec4s() }, boom: { value: vec4s(99) }, ca: { value: new T3.Color() }, cb: { value: new T3.Color() },
    win: { value: new T3.Vector3() }, br: { value: 23 / TS }, dim: { value: 1 }, spot: { value: [new T3.Vector3(), new T3.Vector3()] },
  };
  const SM = (fragmentShader: string, vertexShader = VS) => keep(new T3.ShaderMaterial({ uniforms: U, vertexShader, defines: hq ? {} : { LQ: 1 }, fragmentShader: HEAD + fragmentShader }));
  const plane = (w: number, h: number, m: T3.Material, x: number, y: number, z: number, flat = true) => {
    const a = new T3.Mesh(keep(new T3.PlaneGeometry(w, h)), m);
    if (flat) a.rotation.x = -Math.PI / 2;
    a.position.set(x, y, z);
    S3.add(a);
    return a;
  };
  plane(90, 60, SM(GROUND), 0, -1.05, 6);
  plane(NX, NY, SM(PIT), 0, -0.98, 0);
  // 무대 테두리
  const chrome = LM({ color: 0x4a5488 }), dark = LM({ color: 0x1b1f3d }), ex = NX / 2, ez = NY / 2, tubeM = BM(0x66ccff), tubeN = BM(0xff5ab0);
  for (const s of [-1, 1]) {
    box(NX + 1.1, 1.12, 0.5, dark, 0, -0.5, s * (ez + 0.27));
    box(NX + 1.1, 0.1, 0.55, chrome, 0, 0.08, s * (ez + 0.28));
    box(0.5, 1.12, NY + 0.02, dark, s * (ex + 0.27), -0.5, 0);
    box(0.55, 0.1, NY + 1.1, chrome, s * (ex + 0.28), 0.08, 0);
  }
  box(NX + 1.12, 0.07, 0.06, tubeM, 0, -0.22, ez + 0.53);
  box(NX + 1.12, 0.05, 0.06, tubeN, 0, -0.74, ez + 0.53);
  for (let i = 0; i < 8; i++) box(0.09, 0.42, 0.05, chrome, -7 + i * 2, -0.48, ez + 0.53);
  box(NX + 1.9, 0.4, 1.0, dark, 0, -0.86, ez + 0.55);
  box(NX + 1.9, 0.05, 0.05, chrome, 0, -0.65, ez + 1.05);
  // 바닥판
  const N = NX * NY, pg = keep(new T3.BoxGeometry(0.985, 0.42, 0.985));
  const aC = new T3.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  aC.setUsage(T3.DynamicDrawUsage);
  pg.setAttribute("ic", aC);
  const pn = new T3.InstancedMesh(pg, SM(TILE, TILE_V), N);
  pn.frustumCulled = false;
  S3.add(pn);
  trash.push(pn);
  // 뒤 벽 — 막, 기둥
  const BZ = -6.35;
  for (const [x, w] of [[-13.5, 11], [13.8, 12], [0, 16], [-26, 16], [27, 16]]) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 8;
    const g = c.getContext("2d")!;
    for (let i = 0; i < 64; i++) {
      const q = 0.5 + 0.5 * Math.sin((i / 64) * 6.283 * 4);
      g.fillStyle = mk(mx([18, 14, 48], [70, 38, 116], q ** 1.6));
      g.fillRect(i, 0, 1, 8);
    }
    const t = keep(new T3.CanvasTexture(c));
    t.wrapS = T3.RepeatWrapping;
    t.repeat.x = w / 3.2;
    plane(w, 7, LM({ map: t }), x, 2.2, BZ - 1.1, false);
  }
  box(60, 0.5, 2.2, dark, 0, -0.8, BZ - 0.4);
  const tA = BM(0x3aa0ff), tB = BM(0xff4aa0);
  for (const [x, m] of [[-7.75, tA], [7.75, tB]] as const) {
    box(0.7, 5.2, 0.6, dark, x, 1.4, BZ + 0.1);
    box(0.16, 4.6, 0.1, m, x - 0.18, 1.5, BZ + 0.44);
    box(0.16, 4.6, 0.1, m, x + 0.18, 1.5, BZ + 0.44);
  }
  for (const [x, m] of [[-9.6, tA], [-11, tA], [-12.6, tA], [9.6, tB], [11, tB], [12.6, tB]] as const) {
    box(0.42, 3.6, 0.4, dark, x, 0.6, BZ + 0.2);
    box(0.14, 3.2, 0.08, m, x, 0.7, BZ + 0.44);
  }
  // 전광판 — 카메라를 정면으로 보는 판(화면에선 300×52 도트 네모로 딱 맞음)
  const LW = 300, LH = 52;
  const board = new T3.Group();
  {
    const at = new T3.Vector3(0, 1.55, BZ + 0.4), d = at.clone().sub(cam.position).dot(cam.getWorldDirection(new T3.Vector3()));
    const px = (2 * d * Math.tan((22 * Math.PI) / 360)) / H;
    const flat = (w: number, h: number, m: T3.Material, z: number) => {
      const a = new T3.Mesh(keep(new T3.PlaneGeometry(w * px, h * px)), m);
      a.position.z = z;
      board.add(a);
    };
    const front = (o: T3.MeshBasicMaterialParameters) => keep(new T3.MeshBasicMaterial({ fog: false, ...o }));
    flat(LW + 9, LH + 9, front({ color: 0x3a447c }), 0);
    flat(LW + 7.4, LH + 7.4, front({ color: 0x05060f }), 0.01);
    flat(LW, LH, front({ map: lT }), 0.02);
    board.position.copy(at);
    board.quaternion.copy(cam.quaternion);
    S3.add(board);
  }
  // 천장 트러스와 조명
  const tr = LM({ color: 0x59639a }), TY = 6.4, TZ = -5.2;
  for (const y of [0, 0.55]) box(34, 0.1, 0.1, tr, 0, TY + y, TZ);
  for (let x = -17; x < 17; x += 0.8) box(0.06, 0.72, 0.06, tr, x + 0.4, TY + 0.27, TZ, Math.round(x / 0.8) & 1 ? 0.78 : -0.78);
  const beam = (c: number, r: number) => {
    const g = keep(new T3.CylinderGeometry(0.08, r, 1, 20, 1, true));
    g.translate(0, -0.5, 0);
    const m = keep(
      new T3.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T3.AdditiveBlending, side: T3.DoubleSide, uniforms: { c: { value: new T3.Color(c) }, a: { value: 0.2 } },
        vertexShader: `varying float v;varying vec3 n,e;void main(){v=uv.y;n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);e=normalize(-p.xyz);gl_Position=projectionMatrix*p;}`,
        fragmentShader: `uniform vec3 c;uniform float a;varying float v;varying vec3 n,e;void main(){float r=pow(abs(dot(n,e)),1.6);gl_FragColor=vec4(c*a*r*(.12+.88*v*v),1.);}`,
      }),
    );
    const a = new T3.Mesh(g, m);
    a.frustumCulled = false;
    S3.add(a);
    return { mesh: a, u: m.uniforms as { c: { value: T3.Color }; a: { value: number } } };
  };
  const down = new T3.Vector3(0, -1, 0), dv = new T3.Vector3();
  const aim = (b: T3.Mesh, x0: number, x1: number, y1: number, z1: number) => {
    dv.set(x1 - x0, y1 - TY + 0.4, z1 - TZ);
    const l = dv.length();
    b.position.set(x0, TY - 0.4, TZ);
    b.scale.set(1, l, 1);
    b.quaternion.setFromUnitVectors(down, dv.normalize());
  };
  const beams = [-11, -7, -3.5, 3.5, 7, 11].map((x, i) => {
    box(0.5, 0.5, 0.5, dark, x, TY - 0.3, TZ);
    return { x, i, ...beam(i < 3 ? 0x4f8dff : 0xff5fae, 1.1) };
  });
  const spots = [-6, 0].map((x) => ({ x, ...beam(0xffe6b0, 0.8) }));
  const RED = new T3.Color(1, 0.25, 0.18), WARM = new T3.Color(1, 0.3, 0.2);
  const PARTY = [0xff6080, 0xffd050, 0x60e090, 0x60b0ff, 0xb080ff, 0xff80c0], WASH = [0x2a7bff, 0x6a5cff, 0xff3f9a];

  // 번짐(고품질에서만)
  const quad = keep(new T3.PlaneGeometry(2, 2)), qs = new T3.Scene(), qc = new T3.Camera();
  const qm = (f: string, uniforms: Record<string, { value: unknown }>) => keep(new T3.ShaderMaterial({ uniforms, vertexShader: QV, fragmentShader: f, depthTest: false, depthWrite: false }));
  const main = hq ? keep(new T3.WebGLRenderTarget(4, 4, { samples: 4 })) : null;
  const rA = keep(new T3.WebGLRenderTarget(4, 4, { depthBuffer: false })), rB = keep(new T3.WebGLRenderTarget(4, 4, { depthBuffer: false }));
  const mBright = qm(BRIGHT, { a: { value: main?.texture } });
  const mBlur = qm(BLUR, { a: { value: null }, d: { value: new T3.Vector2() } });
  const mFinal = qm(FINAL, { a: { value: main?.texture }, b: { value: rA.texture }, k: { value: 0.6 } });
  const qmesh = new T3.Mesh(quad, mBright);
  qmesh.frustumCulled = false;
  qs.add(qmesh);
  const pass = (m: T3.Material, to: T3.WebGLRenderTarget | null) => {
    qmesh.material = m as T3.ShaderMaterial;
    rn.setRenderTarget(to);
    rn.render(qs, qc);
  };

  const M4 = new T3.Matrix4(), Q = new T3.Quaternion(), E = new T3.Euler(), P = new T3.Vector3(), ONE = new T3.Vector3(1, 1, 1);
  const inRing = (x: number, y: number, r: number) => {
    const ry = Math.min(r, 2);
    return x < r || x >= NX - r || y < ry || y >= NY - ry;
  };
  let size = [0, 0];

  return {
    proj,
    proj3,
    boardRect: (() => {
      const [x, y] = proj3(0, 1.55, BZ + 0.4);
      return { x: x - LW / 2, y: y - LH / 2, w: LW, h: LH };
    })(),
    ledChanged: () => (lT.needsUpdate = true),
    // 화면 도트 → 바닥 도트(바나나 던질 곳)
    unproj(sx: number, sy: number): [number, number] | null {
      v3.set((sx / W) * 2 - 1, 1 - (sy / H) * 2, 0.5).unproject(cam).sub(cam.position);
      if (v3.y >= -1e-4) return null;
      const k = -cam.position.y / v3.y;
      return [(cam.position.x + v3.x * k + AX) * TS, (cam.position.z + v3.z * k + AY) * TS];
    },
    resize(w: number, h: number) {
      if (size[0] === w && size[1] === h) return;
      size = [w, h];
      rn.setSize(w, h, false);
      main?.setSize(w, h);
      const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
      rA.setSize(bw, bh);
      rB.setSize(bw, bh);
    },
    render(f: Stage3Frame) {
      const { t } = f;
      U.t.value = t % 1000;
      U.ca.value.setRGB(f.ca[0] / 255, f.ca[1] / 255, f.ca[2] / 255);
      U.cb.value.setRGB(f.cb[0] / 255, f.cb[1] / 255, f.cb[2] / 255);
      U.ledP.value = 1 - f.boom * 0.25;
      U.dim.value = f.dim * (1 - 0.66 * f.dark);
      hemi.intensity = 0.75 * (1 - 0.6 * f.dark);
      key.intensity = 0.7 * (1 - 0.8 * f.dark);
      for (let i = 0; i < BOOMS; i++) {
        const b = f.bombs[i], q = f.booms[i];
        if (b) U.bomb.value[i].set(wx(b.x), wz(b.y - 2), b.e, 1);
        else U.bomb.value[i].set(0, 0, 0, 0);
        U.boom.value[i].set(q ? wx(q.x) : 0, q ? wz(q.y) : 0, q ? q.age : 99, 0);
      }
      const last = f.booms[f.booms.length - 1];
      flash.intensity = 0;
      if (last && last.age < 1) {
        flash.position.set(wx(last.x), 2.2, wz(last.y));
        flash.intensity = 110 * Math.exp(-last.age * 5);
      }
      U.win.value.set(f.win ? wx(f.win.x) : 0, f.win ? wz(f.win.y) : 0, f.win ? f.win.k : 0);
      for (let y = 0, k = 0; y < NY; y++)
        for (let x = 0; x < NX; x++, k++) {
          let fall = 0, hide = f.base > 0 && inRing(x, y, f.base), r = 0, g = 0, b = 0;
          if (!hide)
            for (const q of f.falls) {
              if (!inRing(x, y, q.r)) continue;
              const late = hash(x * 7 + y * 13) * 0.42;
              if (q.age >= 0 && q.age < 1.25 + late) [r, g, b] = Math.floor(q.age * (q.age > 0.7 ? 12 : 6)) & 1 ? [0.95, 0.62, 0.5] : [0.92, 0.12, 0.16];
              fall = Math.max(0, q.age - 1.25 - late);
            }
          const y0 = -0.21 - fall * fall * 9;
          hide ||= y0 < -6;
          if (hide) {
            M4.makeScale(0, 0, 0);
            aC.setXYZW(k, 0, 0, 0, 0);
          } else {
            const shake = fall === 0 && r ? (hash(k + Math.floor(t * 60)) - 0.5) * 0.05 : 0;
            E.set(fall * 6 * (hash(k) - 0.5), 0, fall * 6 * (hash(k + 9) - 0.5));
            M4.compose(P.set(x - AX + 0.5 + shake, y0, y - AY + 0.5), Q.setFromEuler(E), ONE);
            aC.setXYZW(k, r, g, b, clamp(1 - fall * 1.6));
          }
          pn.setMatrixAt(k, M4);
        }
      pn.instanceMatrix.needsUpdate = true;
      aC.needsUpdate = true;
      const pulse = 0.55 + 0.45 * f.tick, hot = f.active ? f.hot * 0.8 : 0;
      const tint = (m: T3.MeshBasicMaterial, c: RGB, k: number, hue: number) => {
        if (f.win) m.color.setHSL((t * 0.4 + hue) % 1, 0.9, 0.62);
        else m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255).lerp(RED, Math.max(hot, f.boom)).multiplyScalar(k * (f.active ? pulse : 0.9) + f.boom * 0.6);
      };
      const a = mx(f.cb, [255, 255, 255], 0.25);
      tint(tubeM, a, 1, 0);
      tint(tA, a, 1, 0.3);
      tint(tubeN, [255, 82, 168], 0.8, 0);
      tint(tB, [255, 82, 168], 1, 0.6);
      wash.forEach((l, i) => {
        l.intensity = last && last.age < 1 ? 40 + 120 * f.boom : 46 * (f.active ? 0.7 + 0.5 * pulse : 1);
        l.color.set(WASH[i]).lerp(RED, Math.max(hot, f.boom));
      });
      for (const o of beams) {
        const tx = f.win ? wx(f.win.x) : o.x * 0.75 + Math.sin(t * 0.7 + o.i * 1.3) * 3.2, tz = f.win ? wz(f.win.y) : 1 + Math.sin(t * 0.5 + o.i * 2.1) * 3;
        aim(o.mesh, o.x, tx, -0.2, tz);
        o.u.a.value = (f.win ? 0.34 : 0.15) + f.boom * 0.3;
        o.u.c.value.set(f.win ? PARTY[o.i] : o.i < 3 ? 0x4f8dff : 0xff5fae).lerp(WARM, f.win ? 0 : Math.max(f.boom, hot * 0.75));
      }
      spots.forEach((o, i) => {
        const s = f.spots[i];
        o.mesh.visible = !!s;
        U.spot.value[i].set(0, 0, 0);
        if (!s) return;
        aim(o.mesh, o.x, wx(s.x), 0, wz(s.y - 2));
        o.u.a.value = 0.5 * s.a;
        U.spot.value[i].set(wx(s.x), wz(s.y - 2), s.a * 0.75 * (1 + 1.5 * f.dark));
      });
      board.visible = f.led;
      const v = f.view;
      cam2.setViewOffset(W, H, 47 + v.ox, -31 + v.oy, v.vw, v.vh);
      if (!main || !f.bloom) {
        rn.setRenderTarget(null);
        rn.render(S3, cam2);
        return;
      }
      rn.setRenderTarget(main);
      rn.render(S3, cam2);
      pass(mBright, rA);
      for (const k of [1, 2.6]) {
        mBlur.uniforms.a.value = rA.texture;
        (mBlur.uniforms.d.value as T3.Vector2).set(k / rA.width, 0);
        pass(mBlur, rB);
        mBlur.uniforms.a.value = rB.texture;
        (mBlur.uniforms.d.value as T3.Vector2).set(0, k / rA.height);
        pass(mBlur, rA);
      }
      pass(mFinal, null);
    },
    dispose() {
      trash.forEach((x) => x.dispose());
      rn.dispose();
      rn.forceContextLoss();
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
