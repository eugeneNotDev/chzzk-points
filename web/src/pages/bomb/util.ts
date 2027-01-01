export type RGB = [number, number, number];
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const easeOut = (u: number) => 1 - (1 - clamp(u)) ** 3;
export const smooth = (v: number) => ((v = clamp(v)), v * v * (3 - 2 * v));
// 살짝 넘쳤다 돌아오는 움직임
export const back = (u: number) => ((u = clamp(u)), 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2);
// 번호마다 늘 같은 0~1 값
export const hash = (i: number) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
export const mk = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mx = (a: RGB, b: RGB, u: number): RGB => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
export const newCanvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  return [c, g];
};
