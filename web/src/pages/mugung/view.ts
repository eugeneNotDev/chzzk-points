// 무궁화 꽃이 피었습니다 — 3D 화면. 세트장(set.ts) 위에 네루들(도트 캐릭터)·술래·총·털뭉치를 놓고, 일부러 작은 해상도로 그려서 도트처럼 보이게 함.
// 네루 시점(drawRunner)은 달리는 사람 등 뒤에서, 술래 시점(drawShooter)은 눈꺼풀·조준경까지 겹친 1인칭.
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ROW, sheetOf } from "../bomb/art";
import { easeOut, hash, mix, newCanvas, smooth } from "../bomb/util";
import type { Look } from "../../lib/wolf";
import { buildGun } from "./gun";
import { asPixel, createSet, PODIUM, pixelTexture, type Set3 } from "./set";

const PX_M = 0.0665, TALL = 32 * PX_M; // 도트 하나의 크기(m), 캐릭터 그림 한 칸의 키
const WOLF = 132; // 술래가 입는 늑대 가죽 망토(옷장 번호)
export type Pose = {
  x: number; z: number; y: number; // 발 위치
  back: boolean; // 등이 보이는지
  anim: "idle" | "walk" | "hurt"; f: number;
  rot: number; // 옆으로 기운 정도(라디안)
  wool: number; // 탈락하고 남은 털뭉치 크기(0이면 없음)
  show: boolean; lit: number;
};
export type Burst = { at: number; x: number; y: number; z: number; kind: "wool" | "spark" | "dust" | "dirt"; seed: number };
export type Eyes = { open: number; blur: number; expo: number; dark: number; after: number; pulse: number };
export type Scope = { on: number; yaw: number; pitch: number; fov: number; kick: number; hold: number; bolt: number; swayX: number; swayY: number };

// 술래 화면의 마지막 합성 — 눈꺼풀, 감은 눈의 잔상, 조준경 유리
const LENS = `varying vec2 v;uniform sampler2D W,S,Gn;uniform float eye,blur,expo,ads,r,flash,t,red,pulse,dark,warn,gb,hold,ab;uniform vec2 c,cres,PX;

float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec3 bl(sampler2D s,vec2 u,float R){if(R<.6)return texture2D(s,u).rgb;vec3 a=vec3(0.);float w=0.;for(int i=0;i<72;i++){float k=float(i)+.5,rr=sqrt(k/72.)*R,q=k*2.39996;vec3 c0=texture2D(s,clamp(u+vec2(cos(q),sin(q))*rr/PX,vec2(.002),vec2(.998))).rgb;float l=dot(c0,vec3(.3,.6,.1));float g=1.+l*l*2.2;a+=c0*g;w+=g;}return a/w;}
vec4 bg(vec2 u,float R){if(R<.6)return texture2D(Gn,u);vec4 a=vec4(0.);for(int i=0;i<48;i++){float k=float(i)+.5,rr=sqrt(k/48.)*R,q=k*2.39996;vec4 x=texture2D(Gn,clamp(u+vec2(cos(q),sin(q))*rr/PX,vec2(.002),vec2(.998)));a+=vec4(x.rgb*x.a,x.a);}a/=48.;return vec4(a.rgb/max(a.a,.001),a.a);}
void main(){vec2 p=v*PX,u=v;
 float amb=blur+ads*9.;vec3 o=bl(W,u,amb);
 o=mix(o,o*vec3(.10,.105,.15),ads*.985);
 vec4 g=bg(u,blur+gb);o=mix(o,g.rgb,g.a);
 // 조준경
 if(ads>0.){vec2 d=(p-c*PX);float R=r,l=length(d);
  float tube=R*1.13;
  if(l<tube){float a=atan(d.y,d.x);float k=(l-R)/(tube-R);
   vec3 m=mix(vec3(.035,.037,.06),vec3(.012,.012,.02),smoothstep(.0,1.,abs(k-.45)*2.));m+=vec3(.20,.21,.30)*pow(max(0.,cos(a-2.2)),7.)*smoothstep(.55,.7,k)*(1.-smoothstep(.78,.92,k));m+=vec3(.10,.10,.15)*pow(max(0.,cos(a+.9)),9.)*smoothstep(.1,.2,k)*(1.-smoothstep(.25,.4,k));
   o=mix(o,m,clamp(ads*1.4,0.,1.));}
  if(l<R){vec2 e=d/R;float q=l/R;vec2 su=vec2(.5)+d/PX;vec2 ca=e*q*q*1.6/PX;vec3 s=vec3(texture2D(S,su+ca).r,texture2D(S,su).g,texture2D(S,su-ca).b);
   if(blur>.6)s=bl(S,su,blur);
   s*=mix(vec3(1.),vec3(.97,1.02,1.03),.8);s=mix(vec3(dot(s,vec3(.3,.6,.1))),s,1.07);
   s*=1.-.62*smoothstep(.62,.97,q);s*=1.-smoothstep(.93,1.,q);
   float cr=length(e-cres);s*=1.-smoothstep(.90,1.06,cr);
   s+=vec3(.10,.14,.22)*smoothstep(.55,1.,1.-length(e-vec2(-.42,.5))/.62)*.55;
   s*=1.-hold*.22*smoothstep(.25,.9,q);
   o=mix(o,s,smoothstep(.45,.85,ads));}
 }
 {float L=dot(o,vec3(.35,.5,.15));o=mix(o,pow(L,1.25)*vec3(1.12,.34,.34)+o*vec3(.30,.16,.20),red);o*=1.-.16*red;}
 o*=expo;{float iL=ads>.5?1.-smoothstep(r*.55,r*1.0,length(p-c*PX)):1.;o=mix(o,vec3(1.,.96,.86),flash*mix(.10,1.,iL));}
 o+=vec3(.55,.03,.05)*warn*smoothstep(.35,.95,length((v-.5)*vec2(1.5,1.35)));
 o*=1.-.24*smoothstep(.45,.95,length((v-.5)*vec2(1.35,1.2)))*(1.-ads);
 // 눈꺼풀: 너무 가까워서 초점이 안 맞는 살결의 그늘
 if(eye<.999){float x=(v.x-.5)*2.,cc=x*x,line=.43+.05*cc;
  float up=line+eye*(1.02-.42*cc),dn=line-eye*(.86-.40*cc);
  float lash=(n(vec2(p.x*.15+x*5.,3.))*.6+n(vec2(p.x*.09,9.))*.4)*.06*(1.-.4*cc)*smoothstep(.0,.55,eye);
  float soft=.020+.055*eye;
  float a1=smoothstep(up-soft-lash*1.4,up+soft*.6,v.y),a2=1.-smoothstep(dn-soft*.6,dn+soft+lash*.5,v.y);float L=max(a1,a2);
  float dist=max(v.y-up,dn-v.y);
  vec3 skin=mix(vec3(.30,.135,.105),vec3(.062,.024,.032),smoothstep(-.03,.06,dist));skin=mix(skin,vec3(.018,.007,.014),smoothstep(.05,.34,dist));skin*=.35+.65*smoothstep(0.,.35,eye)+.12;
  o*=1.-.30*(1.-eye)*(1.-smoothstep(0.,.5,eye)*.6);
  o=mix(o,skin,L);}
 if(dark>0.){ // 감은 눈: 남은 잔상 + 살을 지나온 붉은 빛
  vec2 q=v*vec2(1.78,1.);float f=n(q*2.1+vec2(t*.13,-t*.09))*.55+n(q*4.3-vec2(t*.17,t*.06))*.3+n(q*9.+t*.2)*.15;
  float vg=1.-smoothstep(.15,1.05,length((v-vec2(.5,.52))*vec2(1.25,1.5)));
  vec3 k=vec3(.030,.010,.018)+vec3(.23,.052,.045)*f*f*vg*(1.+pulse*1.5);
  k+=vec3(.05,.02,.075)*smoothstep(.45,.8,n(q*1.5+vec2(-t*.1,t*.12)))*vg;
  vec3 im=bl(W,v+vec2(sin(t*.8)*.006,cos(t*.6)*.008),7.);float lum=dot(im,vec3(.3,.6,.1));
  k+=(vec3(.62,.30,.50)*(1.-lum)*.75+(1.-im)*.25)*ab*vg;
  o=mix(o,k,dark);}
 // 도트에 맞춘 색 단계
 float b=mod(floor(p.x)+2.*mod(floor(p.y),2.),4.)/4.+.125; float lv=mix(52.,150.,dark);o=floor(o*lv+mix(.5,b,mix(.22,.9,dark)))/lv;
 gl_FragColor=vec4(o,1.);}`;

// 네루 화면 — 눈을 뜬 동안 붉게 어둑해지고, 겨눠지면 가장자리가 붉게 뜀
const GRADE = `varying vec2 v;uniform sampler2D W;uniform vec2 PX;uniform float red,warn,flash,dim;
void main(){vec3 o=texture2D(W,v).rgb;float L=dot(o,vec3(.35,.5,.15));o=mix(o,pow(L,1.25)*vec3(1.12,.34,.34)+o*vec3(.30,.16,.20),red);o*=1.-.16*red;
o=mix(o,vec3(1.,.96,.86),flash);o+=vec3(.55,.03,.05)*warn*smoothstep(.35,.95,length((v-.5)*vec2(1.5,1.35)));o*=(1.-.24*smoothstep(.45,.95,length((v-.5)*vec2(1.35,1.2))))*(1.-dim);
vec2 p=v*PX;float b=mod(floor(p.x)+2.*mod(floor(p.y),2.),4.)/4.+.125;o=floor(o*52.+mix(.5,b,.22))/52.;gl_FragColor=vec4(o,1.);}`;
const QUAD = "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}";

const WOOL = () =>
  pixelTexture(16, 11, (g) => {
    for (const [x, y, r, c] of [[8, 6, 5, "#b9b1cf"], [3.5, 7.5, 3, "#b9b1cf"], [12.5, 7.5, 3, "#b9b1cf"], [8, 5, 4.4, "#f3effa"], [4, 6.6, 2.7, "#f3effa"], [12, 6.6, 2.7, "#f3effa"], [6.6, 3.8, 2, "#ffffff"]] as const) {
      g.fillStyle = c;
      for (let j = -r; j <= r; j++) {
        const w = Math.sqrt(r * r - j * j);
        g.fillRect(Math.round(x - w), Math.round(y + j), Math.round(w * 2), 1);
      }
    }
  });
const BURST_COLORS = { wool: [0xffffff, 0xf3effa, 0xd5cde6, 0xffdbe5], spark: [0xffe9a0, 0xffc14a, 0xffffff], dust: [0xe9dcb8, 0xcdbd94, 0xf6efd8], dirt: [0x8a6a4a, 0xa7cf72, 0x6b8f4a] };
const BITS = 70;

// 쓸 동작만 모은 작은 그림: 줄마다 등 서기·등 걷기·앞 서기·앞 걷기·(앞 맞기 3칸 + 등 맞기 3칸)
function smallSheet(look: Look) {
  const sh = sheetOf(look);
  if (!sh) return null;
  const [c, g] = newCanvas(96, 160);
  const put = (row: number, dir: number, n: number, x: number, y: number) => g.drawImage(sh, dir * n * 16, row * 32, n * 16, 32, x, y, n * 16, 32);
  put(ROW.idle, 1, 6, 0, 0);
  put(ROW.walk, 1, 6, 0, 32);
  put(ROW.idle, 3, 6, 0, 64);
  put(ROW.walk, 3, 6, 0, 96);
  put(ROW.hurt, 3, 3, 0, 128);
  put(ROW.hurt, 1, 3, 48, 128);
  return c;
}

// 안 움직이는 부품들을 재료별로 한 덩어리로 합침 — 술래가 든 총은 부품이 백 개가 넘어서 따로 그리면 폰이 느려짐
function fuse(G: T.Group) {
  const by = new Map<T.Material, T.BufferGeometry[]>(), old = new Set<T.BufferGeometry>();
  G.updateMatrixWorld(true);
  G.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const g = (o.geometry as T.BufferGeometry).index ? (o.geometry as T.BufferGeometry).toNonIndexed() : (o.geometry as T.BufferGeometry).clone(), m = o.material as T.Material;
    old.add(o.geometry);
    by.set(m, [...(by.get(m) ?? []), g.applyMatrix4(o.matrixWorld)]);
  });
  G.clear();
  for (const g of old) g.dispose();
  for (const [m, list] of by) G.add(new T.Mesh(mergeGeometries(list), m));
}

class Actor {
  mesh: T.Mesh<T.PlaneGeometry, T.MeshLambertMaterial>;
  private depth: T.MeshDepthMaterial;
  private tex: T.CanvasTexture | null = null;
  private look: Look | null = null;
  constructor(geo: T.PlaneGeometry, hq: boolean) {
    this.mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ alphaTest: 0.5, side: T.DoubleSide, emissive: 0xffffff }));
    this.depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, alphaTest: 0.5 });
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.castShadow = hq;
    this.mesh.visible = false;
  }
  // 옷 그림이 늦게 받아지면 그때까지는 안 보임
  ready(look: Look) {
    if (this.look === look && this.tex) return true;
    const c = smallSheet(look);
    if (!c) return false;
    this.tex?.dispose();
    this.look = look;
    const t = (this.tex = asPixel(new T.CanvasTexture(c)));
    t.repeat.set(1 / 6, 1 / 5);
    const m = this.mesh.material;
    m.map = m.emissiveMap = this.depth.map = t;
    m.needsUpdate = this.depth.needsUpdate = true;
    return true;
  }
  set(p: Pose, yaw: number) {
    const t = this.tex!, row = p.anim === "hurt" ? 4 : (p.back ? 0 : 2) + (p.anim === "walk" ? 1 : 0), col = p.anim === "hurt" ? (p.back ? 3 : 0) + (p.f % 3) : p.f % 6;
    t.offset.set(col / 6, 1 - (row + 1) / 5);
    this.mesh.position.set(p.x, p.y, p.z);
    this.mesh.rotation.set(0, yaw, p.rot);
    this.mesh.material.emissiveIntensity = p.lit;
  }
  dispose() {
    this.tex?.dispose();
    this.mesh.material.dispose();
    this.depth.dispose();
  }
}

export class View {
  cam = new T.PerspectiveCamera(46, 1, 0.1, 200);
  w = 640;
  h = 360;
  private rn: T.WebGLRenderer;
  private set: Set3;
  private sc = new T.PerspectiveCamera(9, 1, 0.1, 200);
  private gc = new T.PerspectiveCamera(46, 1, 1, 400);
  private gs = new T.Scene(); // 1인칭 총
  private gun = buildGun(true, 0.24);
  private far = buildGun(false, 0.13, 0.16); // 술래가 든 총(네루 쪽에서 보이는 것)
  private tag: Actor;
  private geo = new T.PlaneGeometry(16 * PX_M, TALL).translate(0, TALL / 2 - PX_M, 0);
  private actors = new Map<number, { a: Actor; wool: T.Mesh }>();
  private woolMat = new T.MeshLambertMaterial({ map: WOOL(), alphaTest: 0.5, side: T.DoubleSide, emissive: 0x555560 });
  private woolGeo = new T.PlaneGeometry(1.1, 0.76);
  private warm = new T.Mesh(this.woolGeo, this.woolMat);
  private blobs: T.InstancedMesh;
  private bits: T.InstancedMesh[] = [];
  private cone: T.Mesh<T.CylinderGeometry, T.ShaderMaterial>;
  private spot = new T.SpotLight(0xfff0d8, 0, 0, 0.06, 0.35, 0);
  private ring: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private glint: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private rt: T.WebGLRenderTarget[] = [];
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private qs = new T.Scene();
  private qc = new T.Camera();
  private lens: T.ShaderMaterial;
  private grade: T.ShaderMaterial;
  private managed = T.ColorManagement.enabled;
  private tmp = new T.Object3D();

  constructor(canvas: HTMLCanvasElement, private hq: boolean) {
    T.ColorManagement.enabled = false; // 색을 적은 그대로(도트 그림과 같은 색) 쓰려고 — 끝나면 되돌림
    this.rn = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.rn.outputColorSpace = T.LinearSRGBColorSpace;
    this.rn.shadowMap.enabled = hq;
    this.rn.shadowMap.type = T.BasicShadowMap;
    this.rn.autoClear = false;
    this.set = createSet(hq);
    const S = this.set.scene;
    for (let i = 0; i < 3; i++) this.rt.push(new T.WebGLRenderTarget(4, 4, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }));
    const u = (v: unknown) => ({ value: v });
    const px = u(new T.Vector2(640, 360));
    this.lens = new T.ShaderMaterial({
      depthTest: false, vertexShader: QUAD, fragmentShader: LENS,
      uniforms: {
        W: u(this.rt[0].texture), S: u(this.rt[1].texture), Gn: u(this.rt[2].texture), PX: px, c: u(new T.Vector2(0.5, 0.5)), cres: u(new T.Vector2()),
        eye: u(1), blur: u(0), expo: u(1), ads: u(0), r: u(1), flash: u(0), t: u(0), red: u(0), pulse: u(0), dark: u(0), warn: u(0), gb: u(0), hold: u(0), ab: u(0),
      },
    });
    this.grade = new T.ShaderMaterial({ depthTest: false, vertexShader: QUAD, fragmentShader: GRADE, uniforms: { W: u(this.rt[0].texture), PX: px, red: u(0), warn: u(0), flash: u(0), dim: u(0) } });
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);

    // 1인칭 총
    const key = new T.DirectionalLight(0xffe9c8, 3.6);
    key.position.set(-30, 50, 10);
    this.gs.add(key, new T.HemisphereLight(0xd6e4ff, 0x8a8a78, 2.1), this.gun.G);

    // 술래
    this.tag = new Actor(new T.PlaneGeometry(1.7, 3.4).translate(0, 1.6, 0), hq);
    this.set.front.add(this.tag.mesh, this.far.G);
    fuse(this.far.G);
    this.far.G.scale.setScalar(0.0225);
    const edge = new T.MeshBasicMaterial({ color: 0x3a3658 }), skin = new T.MeshLambertMaterial({ color: 0xffcfb4 });
    for (const [x, y, z, w] of [[0, -5.2, -24, 10], [1, -9, 10, 10]])
      for (const [a, b, c, m] of [[w + 5, w + 4, w + 5, edge], [w, w - 1, w + 6, skin], [w + 6, w - 1, w, skin]] as [number, number, number, T.Material][]) {
        const q = new T.Mesh(new T.BoxGeometry(a, b, c), m);
        q.position.set(x, y, z);
        this.far.G.add(q);
      }
    // 총에 달린 조명
    const cg = new T.CylinderGeometry(1, 0.04, 1, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.cone = new T.Mesh(cg, new T.ShaderMaterial({
      uniforms: { k: u(0) }, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      vertexShader: "varying float z;varying vec3 n,e;void main(){z=position.z;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*vec3(normal.xy,0.));e=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
      fragmentShader: "varying float z;varying vec3 n,e;uniform float k;void main(){float f=pow(abs(dot(normalize(n),normalize(e))),1.6);gl_FragColor=vec4(vec3(1.,.86,.68)*k*f*mix(1.15,.10,pow(z,.55)),1.);}",
    }));
    this.cone.frustumCulled = false;
    const ringT = pixelTexture(40, 40, (g) => {
      for (let y = 0; y < 40; y++)
        for (let x = 0; x < 40; x++) {
          const d = Math.hypot(x - 19.5, y - 19.5), w = ((((Math.atan2(y - 19.5, x - 19.5) / 6.2832) * 8) % 1) + 1) % 1;
          g.fillStyle = d > 15.6 ? "#fff" : `rgba(255,255,255,${0.05 + 0.16 * (d / 15.6) ** 4})`;
          if (d <= 15.6 || (d < 18.8 && w > 0.14)) g.fillRect(x, y, 1, 1);
        }
    });
    this.ring = new T.Mesh(new T.PlaneGeometry(2.1, 2.1), new T.MeshBasicMaterial({ map: ringT, transparent: true, depthWrite: false, fog: false }));
    this.ring.rotation.x = -Math.PI / 2;
    const star = pixelTexture(15, 15, (g) => {
      g.fillStyle = "#fff";
      for (const [x, y, w, h] of [[7, 0, 1, 15], [0, 7, 15, 1], [6, 4, 3, 7], [4, 6, 7, 3]]) g.fillRect(x, y, w, h);
    });
    this.glint = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: star, transparent: true, blending: T.AdditiveBlending, depthTest: false, fog: false, side: T.DoubleSide }));
    S.add(this.cone, this.spot, this.spot.target, this.ring, this.glint);
    // 그림자를 못 쓰는 기기에선 발밑에 둥근 그늘
    this.blobs = new T.InstancedMesh(new T.CircleGeometry(0.42, 14).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x1c2a1c, transparent: true, opacity: 0.34, depthWrite: false }), 24);
    this.blobs.frustumCulled = false;
    this.blobs.visible = !hq;
    S.add(this.blobs);
    for (let k = 0; k < 6; k++) {
      const m = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false }), BITS);
      m.frustumCulled = m.visible = false;
      m.setColorAt(0, new T.Color(1, 1, 1));
      this.bits.push(m);
      S.add(m);
    }
    // 처음 쏘거나 눈을 뜨는 순간 멈칫하지 않게 그림 재료를 미리 준비함
    S.add(this.warm);
    this.rn.compile(S, this.cam);
    this.warm.removeFromParent();
    this.rn.compile(this.gs, this.gc);
    for (const m of [this.lens, this.grade]) {
      this.quad.material = m;
      this.rn.compile(this.qs, this.qc);
    }
  }

  // 보이는 크기에 맞춰 도트 수를 정함 — 짧은 쪽이 늘 360(가벼운 화면은 288)쯤
  // tier: 기기가 못 따라올 때 낮춘 단계
  resize(cw: number, ch: number, tier = 0) {
    const short = (this.hq ? [360, 300, 240] : [288, 240, 200])[tier], k = Math.min(cw, ch) / short;
    this.w = Math.round(Math.min(1100, cw / k));
    this.h = Math.round(Math.min(1100, ch / k));
    this.rn.setSize(this.w, this.h, false);
    for (const r of this.rt) r.setSize(this.w, this.h);
    for (const c of [this.cam, this.sc, this.gc]) {
      c.aspect = this.w / this.h;
      c.updateProjectionMatrix();
    }
    (this.lens.uniforms.PX.value as T.Vector2).set(this.w, this.h);
  }

  board(n: number, stop: boolean) {
    this.set.board(n, stop);
  }
  light(z: number, dusk: number) {
    this.set.light(z, dusk);
  }

  // 네루들 놓기. id마다 옷과 자세. fromGoal: 술래 쪽에서 보는 화면인지(종이 인형처럼 납작해서 보는 쪽으로 돌려 세움)
  place(list: { id: number; look: Look; p: Pose }[], fromGoal: boolean) {
    const yaw = fromGoal ? 0 : Math.PI;
    const seen = new Set<number>();
    let n = 0;
    for (const { id, look, p } of list) {
      seen.add(id);
      let q = this.actors.get(id);
      if (!q) {
        q = { a: new Actor(this.geo, this.hq), wool: new T.Mesh(this.woolGeo, this.woolMat) };
        this.actors.set(id, q);
        this.set.scene.add(q.a.mesh, q.wool);
      }
      const ok = q.a.ready(look);
      if (ok) q.a.set(p, yaw);
      q.a.mesh.visible = ok && p.show;
      q.wool.visible = p.wool > 0;
      q.wool.position.set(p.x, 0.34 * p.wool, p.z);
      q.wool.scale.setScalar(Math.max(0.01, p.wool));
      if (!this.hq && ok && (p.show || p.wool) && n < 24) {
        this.tmp.position.set(p.x, 0.02, p.z);
        this.tmp.rotation.set(0, 0, 0);
        this.tmp.scale.setScalar(1);
        this.tmp.updateMatrix();
        this.blobs.setMatrixAt(n++, this.tmp.matrix);
      }
    }
    this.blobs.count = n;
    this.blobs.instanceMatrix.needsUpdate = true;
    for (const [id, q] of this.actors)
      if (!seen.has(id)) {
        q.a.mesh.removeFromParent();
        q.wool.removeFromParent();
        q.a.dispose();
        this.actors.delete(id);
      }
  }

  bursts(list: Burst[], now: number) {
    const O = this.tmp, C = new T.Color();
    this.bits.forEach((m, k) => {
      const s = list[list.length - 1 - k], q = s ? now - s.at : -1;
      m.visible = q > 0 && q < 1.3;
      if (!m.visible) return;
      const pal = BURST_COLORS[s.kind], big = s.kind === "wool", low = s.kind === "dust" || s.kind === "dirt";
      for (let i = 0; i < BITS; i++) {
        const u = q / (0.5 + 0.7 * hash(i + s.seed * 9)), a = hash(i * 3 + s.seed) * 6.283, b = (hash(i * 7 + s.seed) - 0.35) * 2.4, v = (big ? 1 : 0.6) * (0.5 + 1.5 * hash(i + 9)), e = easeOut(u);
        O.position.set(s.x + Math.cos(a) * v * e * (low ? 0.5 : 1), Math.max(0.03, s.y + b * 0.5 * e * (low ? 0.5 : 1) + Math.sin(a) * v * 0.5 * e * (low ? 0.4 : 1) - u * u * 0.55), s.z + (hash(i) - 0.5) * 0.4);
        O.rotation.set(0, 0, 0);
        O.scale.setScalar(u >= 1 || (s.kind === "dust" && i > 26) ? 0 : (big ? 0.2 : 0.1) * (0.35 + hash(i + 70)) * (1 - u * u * 0.8));
        O.updateMatrix();
        m.setMatrixAt(i, O.matrix);
        m.setColorAt(i, C.set(pal[i % pal.length]));
      }
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    });
  }

  // 단상 위 술래. rise: 총을 들어 올린 정도, front: 이쪽을 보는지, aim: 겨누는 곳, on: 조명 밝기
  tagger(look: Look | null, o: { front: boolean; rise: number; aim: [number, number, number]; on: number; kick: number; f: number; t: number }) {
    const show = !!look;
    this.tag.mesh.visible = this.far.G.visible = false;
    this.cone.visible = false;
    this.spot.intensity = 0;
    if (!show || !this.tag.ready(this.wolfLook(look))) return;
    this.tag.mesh.visible = this.far.G.visible = true;
    const dx = o.aim[0], dz = o.aim[2] + 0.9, ya = Math.atan2(-dx, -dz) * 3, pi = Math.atan2(o.aim[1] - (PODIUM + 1), Math.hypot(dx, dz)) * 2.1, x = o.front ? -Math.sin(ya) * 0.16 * o.rise : 0;
    this.tag.set({ x, y: PODIUM, z: -0.9 + o.kick * 0.12, back: !o.front, anim: "idle", f: o.f, rot: o.front ? ya * 0.16 * o.rise : 0, wool: 0, show: true, lit: 0.15 + 0.6 * o.rise }, Math.PI);
    const g = this.far.G;
    if (o.front) {
      g.rotation.set(mix(0.5, pi, o.rise) + o.kick * 0.22, mix(1.25, ya + 0.1, o.rise), 0, "YXZ");
      const d = new T.Vector3(0, 0, -1).applyEuler(g.rotation);
      g.position.set(x + mix(0.62, 0.34, o.rise), PODIUM + mix(0.46, 0.92, o.rise), -1.24).addScaledVector(d, 0.99 * mix(1, 0.62, o.rise));
    } else {
      g.position.set(-0.5, PODIUM + 1.25, -0.45);
      g.rotation.set(1.36, 0.12, 0.22, "YXZ");
    }
    g.updateMatrixWorld(true);
    const from = g.localToWorld(new T.Vector3(0, -3.4, -40));
    this.spot.position.copy(from);
    this.spot.target.position.set(o.aim[0], o.aim[1] - 0.55, o.aim[2]);
    this.spot.target.updateMatrixWorld();
    const far = from.distanceTo(this.spot.target.position), rad = 1.55;
    this.spot.intensity = o.on * 24;
    this.spot.angle = Math.atan(rad / far);
    if (o.on <= 0.05) return;
    this.cone.visible = true;
    this.cone.position.copy(from);
    this.cone.lookAt(this.spot.target.position);
    this.cone.scale.set(rad, rad, far);
    this.cone.material.uniforms.k.value = o.on * (0.62 + 0.04 * Math.sin(o.t * 40));
  }
  private wolfFor: { from: Look; to: Look } | null = null;
  private wolfLook(l: Look) {
    if (this.wolfFor?.from !== l) this.wolfFor = { from: l, to: { ...l, outfit: WOLF, acc: -1, oc: 0 } };
    return this.wolfFor.to;
  }
  // 발밑 고리(내 자리). color null이면 안 보임
  foot(x: number, z: number, size: number, color: number | null) {
    this.ring.visible = color !== null;
    if (color === null) return;
    this.ring.position.set(x, 0.03, z);
    this.ring.scale.set(size, size, 1);
    this.ring.material.color.set(color);
  }
  // 조준경 반짝임·총구 불빛
  flare(size: number, muzzle: boolean) {
    this.glint.visible = size > 0.05;
    if (!this.glint.visible) return;
    this.glint.position.copy(this.far.G.localToWorld(muzzle ? new T.Vector3(0, 0, -92) : new T.Vector3(0, 7.6, -28)));
    this.glint.scale.setScalar(size);
    this.glint.quaternion.copy(this.cam.quaternion);
  }

  private pass(scene: T.Scene, cam: T.Camera, to: T.WebGLRenderTarget | null, alpha = 1) {
    this.rn.setRenderTarget(to);
    this.rn.setClearColor(0x000000, alpha);
    this.rn.clear();
    this.rn.render(scene, cam);
  }
  drawRunner(fx: { red: number; warn: number; flash: number; dim: number }) {
    this.set.front.visible = true;
    const u = this.grade.uniforms;
    u.red.value = fx.red;
    u.warn.value = fx.warn;
    u.flash.value = fx.flash;
    u.dim.value = fx.dim;
    this.pass(this.set.scene, this.cam, this.rt[0]);
    this.quad.material = this.grade;
    this.pass(this.qs, this.qc, null);
  }

  // 조준경 원의 반지름(도트)
  get lensRadius() {
    return Math.min(this.w, this.h) * 0.439;
  }
  drawShooter(t: number, eyes: Eyes, s: Scope, fx: { flash: number; warn: number; lower: number; enter: number }) {
    this.set.front.visible = this.glint.visible = this.ring.visible = this.tag.mesh.visible = this.far.G.visible = this.cone.visible = false;
    this.spot.intensity = 0;
    const ads = smooth(s.on), br = Math.sin(t * 1.25), L = this.lens.uniforms, { gun, gc } = this, zoom = s.fov;
    // 본 카메라 — 눈을 감은 동안은 마지막에 본 장면을 그대로 둠(잔상)
    if (eyes.dark < 0.98) {
      this.cam.position.set(Math.sin(t * 0.6) * 0.02, 2.4 + br * 0.012, 0);
      this.cam.rotation.set(s.pitch + br * 0.002 + s.kick * 0.02, -s.yaw + Math.sin(t * 0.7) * 0.003, 0, "YXZ");
      this.cam.fov = (this.w < this.h ? 62 : 46) - ads * 5;
      this.cam.updateProjectionMatrix();
      this.pass(this.set.scene, this.cam, this.rt[0]);
    }
    // 총 — 평소엔 몸 앞에 비스듬히, 겨누면 눈앞으로
    const bu = s.bolt, up = bu < 0 ? 0 : Math.min(smooth(bu / 0.16), 1 - smooth((bu - 0.7) / 0.16)), pull = bu < 0 ? 0 : Math.min(smooth((bu - 0.16) / 0.2), 1 - smooth((bu - 0.48) / 0.2));
    gun.handle.rotation.z = -0.6 + up * 1.15;
    gun.bolt.position.z = pull * 8;
    gun.right.position.set(up * 3, up * 5, pull * 8);
    const mid = Math.sin(ads * Math.PI), idle = 1 - ads, k = s.kick;
    gun.G.position.set(mix(19, 0, ads) + mid * 3 + Math.sin(t * 0.9) * 0.35 * idle, mix(-15.5, -7.6, ads) - mid * 2.5 + br * 0.45 * idle + k * 0.6 - fx.lower * 34 - fx.enter * 26, mix(-66, -37, ads) + k * 5 + ads);
    gun.G.rotation.set(mix(0.06, 0, ads) + k * 0.05, mix(0.86, 0, ads), mix(0.1, 0, ads) + mid * 0.16, "YXZ");
    gun.G.visible = ads < 0.97 && eyes.dark < 0.98;
    gun.G.updateMatrixWorld(true);
    const ew = gun.eye.getWorldPosition(new T.Vector3()), dep = -ew.z, pp = ew.clone().project(gc), pr = (2.45 / dep / Math.tan((23 * Math.PI) / 180)) * (this.h / 2);
    this.pass(this.gs, gc, this.rt[2], 0);
    // 조준경 속
    const bj = bu >= 0 && bu < 0.86 ? (Math.sin(bu * 38) * 0.0022 + Math.sin(bu * 23) * 0.002) * (1 - bu) : 0, R = this.lensRadius;
    if (s.on > 0.2) {
      this.sc.position.copy(this.cam.position);
      this.sc.rotation.set(s.pitch + s.swayY + k * 0.025 + bj, -(s.yaw + s.swayX) + k * 0.008 * Math.sin(t * 40) - bj, k * 0.02 + bj * 3, "YXZ");
      this.sc.fov = zoom - s.hold * 0.7 + k * 0.9;
      this.sc.updateProjectionMatrix();
      this.pass(this.set.scene, this.sc, this.rt[1]);
    }
    const near = smooth((ads - 0.9) / 0.1);
    L.ads.value = smooth((s.on - 0.7) / 0.26);
    (L.c.value as T.Vector2).set(mix(pp.x * 0.5 + 0.5, 0.5, near), mix(pp.y * 0.5 + 0.5, 0.5, near));
    L.r.value = mix(Math.min(pr * 1.05, R), R, near) * (1 + k * 0.05);
    (L.cres.value as T.Vector2).set(-s.swayX * 24 + k * 0.1 * Math.sin(t * 33) + (1 - s.on) * 0.7, -s.swayY * 24 - k * 0.62 - (1 - s.on) * 0.9 - bj * 30);
    L.eye.value = eyes.open;
    L.blur.value = eyes.blur;
    L.expo.value = eyes.expo;
    L.dark.value = eyes.dark;
    L.ab.value = eyes.after;
    L.pulse.value = eyes.pulse;
    L.gb.value = ads > 0.6 ? (ads - 0.6) * 14 : 0;
    L.flash.value = fx.flash;
    L.warn.value = fx.warn;
    L.hold.value = s.hold;
    L.t.value = t;
    this.quad.material = this.lens;
    this.pass(this.qs, this.qc, null);
  }

  // 3D 위치 → 화면 비율(0~1). 뒤쪽이면 null
  spotOn(x: number, y: number, z: number): [number, number] | null {
    const v = new T.Vector3(x, y, z).project(this.cam);
    return v.z > 1 ? null : [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5];
  }

  dispose() {
    for (const q of this.actors.values()) q.a.dispose();
    this.tag.dispose();
    this.set.dispose();
    this.gs.traverse((o) => (o as T.Mesh).geometry?.dispose());
    for (const r of this.rt) r.dispose();
    this.lens.dispose();
    this.grade.dispose();
    this.woolMat.map?.dispose();
    this.rn.dispose();
    this.rn.forceContextLoss();
    T.ColorManagement.enabled = this.managed;
  }
}
