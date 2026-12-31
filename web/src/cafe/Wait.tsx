// 다음 화면 내용을 받는 동안 보이는 뼈대 — 페이지마다 실제 배치와 같은 자리에 같은 재료(티켓·찢긴 종이·카드)로.
// 언제 보일지는 SmoothRoutes가 정하고, 모양은 cafe.css의 "뼈대".
import type { CSSProperties, ReactNode } from "react";

const B = ({ w, h, c }: { w: number | string; h?: number; c?: string }) => <b className={c} style={{ width: w, height: h } as CSSProperties} />;
const Desc = () => (
  <div className="w-desc">
    <B w={250} h={13} />
  </div>
);
const Head = () => (
  <div className="w-head">
    <B w={150} h={26} c="w-bk" />
    <B w={260} h={12} />
  </div>
);
const Tk = ({ big, tone }: { big?: boolean; tone?: string }) => (
  <div className={`w-tk ${big ? "w-big" : ""} ${tone ?? ""}`}>
    <span>
      <B w="52%" h={big ? 30 : 22} />
      <B w="70%" h={11} />
    </span>
    <span>
      <B w="58%" h={big ? 28 : 24} />
    </span>
  </div>
);
const Row = ({ i }: { i: number }) => (
  <div className="w-row">
    <B w={18} h={20} />
    <B w={`${[34, 26, 40, 30, 22, 36][i % 6]}%`} h={15} />
    <B w={62} h={17} />
  </div>
);
const Rows = ({ n }: { n: number }) => (
  <>
    {Array.from({ length: n }, (_, i) => (
      <Row key={i} i={i} />
    ))}
  </>
);
const Card = ({ children, h, title = true, c }: { children?: ReactNode; h?: number; title?: boolean; c?: string }) => (
  <div className={`w-card ${c ?? ""}`} style={{ minHeight: h }}>
    {title && <B w={120} h={20} c="w-t" />}
    {children}
  </div>
);
const Paper = ({ children, h }: { children?: ReactNode; h?: number }) => (
  <div className="w-paper" style={{ minHeight: h }}>
    {children}
  </div>
);
const Band = ({ h = 64 }: { h?: number }) => (
  <div className="w-card w-band" style={{ height: h }}>
    <B w={64} h={26} />
    <B w={170} h={18} />
    <B w={190} h={24} />
  </div>
);
const Form = () => (
  <>
    <B w="58%" h={24} />
    <B w="80%" h={12} />
    <B w="100%" h={46} />
    <B w="100%" h={46} />
    <B w="100%" h={48} c="w-red" />
  </>
);
const Podium = () => (
  <div className="w-pod">
    {[2, 1, 3].map((n) => (
      <div key={n} className={`w-card w-p${n}`}>
        <B w={n === 1 ? 54 : 40} h={n === 1 ? 130 : 78} />
        <span>
          <B w="60%" h={n === 1 ? 26 : 17} />
          <B w="40%" h={13} />
        </span>
        <B w={n === 1 ? 112 : 60} h={n === 1 ? 38 : 20} />
      </div>
    ))}
  </div>
);
const Cal = () => (
  <div className="w-cal">
    {Array.from({ length: 28 }, (_, i) => (
      <span key={i}>
        <B w={26} h={20} />
        {i % 3 !== 1 && <B w="70%" h={11} />}
      </span>
    ))}
  </div>
);

const PAGES: Record<string, () => ReactNode> = {
  "shop.html": () => (
    <>
      <Head />
      <div className="w-2">
        <Tk big tone="w-tkred" />
        <Tk big />
      </div>
      <div className="w-3">
        <Tk />
        <Tk />
        <Tk />
      </div>
      <Head />
      <div className="w-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="w-plate">
            <B w="46%" h={22} />
            <B w="30%" h={12} />
          </div>
        ))}
      </div>
    </>
  ),
  "ranking.html": () => (
    <>
      <div className="w-season">
        <B w={250} h={46} c="w-bk" />
        <B w={290} h={46} />
      </div>
      <Podium />
      <Band h={88} />
      <div className="w-2 w-tight">
        <Rows n={10} />
      </div>
    </>
  ),
  "songs.html": () => (
    <>
      <Desc />
      <div className="w-side">
        <Card>
          <Rows n={6} />
        </Card>
        <Paper h={520}>
          <Form />
        </Paper>
      </div>
    </>
  ),
  "schedule.html": () => (
    <>
      <Desc />
      <Band h={100} />
      <Paper h={560}>
        <B w={150} h={56} />
        <Cal />
      </Paper>
    </>
  ),
  "attendance.html": () => (
    <>
      <Desc />
      <div className="w-side w-flip">
        <div>
          <Card h={300} title={false}>
            <B w={86} h={110} c="w-mid w-round" />
            <B w="60%" h={14} c="w-mid" />
          </Card>
          <Card h={230}>
            <B w="100%" h={46} />
            <B w="100%" h={12} />
            <B w="100%" h={12} />
          </Card>
        </div>
        <Card h={550}>
          <Cal />
        </Card>
      </div>
    </>
  ),
  "mypage.html": () => (
    <>
      <Band h={120} />
      <div className="w-2">
        <div>
          <Card h={92} />
          <Card h={240}>
            <B w="80%" h={13} />
            <B w="64%" h={13} />
          </Card>
        </div>
        <Card>
          <Rows n={6} />
        </Card>
      </div>
    </>
  ),
  "minigame.html": () => (
    <>
      <Desc />
      <Band />
      <div className="w-side">
        <Card h={600} title={false}>
          <B w="min(84%, 540px)" c="w-mid w-wheel" />
        </Card>
        <div>
          <Paper h={350}>
            <Form />
          </Paper>
          <Card>
            <Rows n={3} />
          </Card>
        </div>
      </div>
    </>
  ),
  "notice.html": () => (
    <>
      <Desc />
      <Card title={false}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="w-note">
            <B w={`${[34, 28, 40, 32, 24, 36][i]}%`} h={18} />
            <B w={`${[62, 54, 70, 58, 66, 50][i]}%`} h={12} />
            <B w={120} h={11} />
          </div>
        ))}
      </Card>
    </>
  ),
  "life.html": () => (
    <div className="w-side">
      <Paper h={480}>
        <B w={110} h={14} />
        <B w={220} h={64} />
        <B w="66%" h={13} />
        <B w="54%" h={13} />
        <Tk big tone="w-tkred" />
      </Paper>
      <div>
        <Card>
          <Rows n={4} />
        </Card>
        <Card h={180} />
      </div>
    </div>
  ),
  "": () => (
    <>
      <div className="w-season" />
      <Band h={160} />
      <div className="w-2">
        <div>
          <Tk />
          <Tk />
          <Tk />
          <Tk tone="w-tkred" />
        </div>
        <Card>
          <Rows n={6} />
        </Card>
      </div>
    </>
  ),
};
const Default = () => (
  <>
    <Desc />
    <div className="w-side">
      <Card h={480}>
        <B w="70%" h={14} />
        <B w="52%" h={14} />
        <B w="100%" h={230} />
        <B w="100%" h={50} c="w-red" />
      </Card>
      <div>
        <Card h={130} />
        <Card>
          <Rows n={4} />
        </Card>
      </div>
    </div>
  </>
);

export function Wait({ path }: { path: string }) {
  return (
    <div className="cf-wait" aria-hidden="true">
      {(PAGES[path === "titles.html" ? "shop.html" : path] ?? Default)()}
    </div>
  );
}
