// 새 달이 막 시작돼서 순위가 비어 있을 때(홈·랭킹)
export function NewMonth({ month }: { month: number }) {
  return (
    <div className="cf-mesh cf-newmonth">
      <b>{month}월 순위가 막 시작됐어요</b>
      <span>지금 포인트를 받으면 바로 1위예요.</span>
    </div>
  );
}
