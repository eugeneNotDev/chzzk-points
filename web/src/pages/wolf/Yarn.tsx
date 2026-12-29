// 털실 아이콘(13×13 도트) — 옷장 상자에서 이미 가진 옷이 나왔을 때 받는 것
const ART = ["....OOOOO....", "..OOHPLPHOO..", ".OHPLPHPLPHO.", ".OPLPHPLPHPO.", "OPLPHPLPHPDPO", "OLPHPLPHPDPDO", "OPHPLPHPDPDPO", "OHPLPHPDPDPDO", ".OLPHPDPDPDO.", ".OPHPDPDPDPOO", "..OOPDPDPOOPO", "....OOOOO..PO", "...........O."];
const COLOR: Record<string, string> = { O: "#7a2c4c", H: "#ffd9e6", P: "#ff8fb4", L: "#ffb6cf", D: "#e0608f" };
const PATHS = Object.entries(COLOR).map(([c, fill]) => ({ fill, d: ART.flatMap((row, y) => [...row].map((p, x) => (p === c ? `M${x} ${y}h1v1h-1z` : ""))).join("") }));

export function Yarn({ px = 2 }: { px?: number }) {
  return (
    <svg width={13 * px} height={13 * px} viewBox="0 0 13 13" shapeRendering="crispEdges" aria-hidden="true" style={{ flex: "none", display: "block" }}>
      {PATHS.map((p) => (
        <path key={p.fill} d={p.d} fill={p.fill} />
      ))}
    </svg>
  );
}
