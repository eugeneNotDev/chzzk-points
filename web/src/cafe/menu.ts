// 상단 메뉴 — 큰 묶음 넷과 펼쳤을 때 나오는 줄. 실제로 있는 메뉴만 보이도록 nav.ts 목록과 맞춰서 그림(CafeShell).
export const CAFE_MENU: { title: string; items: { path: string; label: string; desc: string }[] }[] = [
  {
    title: "방송",
    items: [
      { path: "schedule.html", label: "스케줄", desc: "이번 달 방송 일정" },
      { path: "meet.html", label: "스케줄 회의", desc: "하고 싶은 방송 올리기" },
      { path: "award.html", label: "어워드", desc: "2026 유진 어워드 투표" },
      { path: "notice.html", label: "공지", desc: "새 소식과 업데이트" },
      { path: "songs.html", label: "방종곡 신청", desc: "방송 끝에 트는 노래" },
      { path: "draw.html", label: "그림 후원", desc: "그려서 보내는 후원" },
    ],
  },
  {
    title: "포인트",
    items: [
      { path: "attendance.html", label: "출석체크", desc: "출석과 방송 코드" },
      { path: "freebox.html", label: "무료 뽑기", desc: "하루 한 번 공짜" },
      { path: "ranking.html", label: "랭킹", desc: "이번 달 순위, 명예의 전당" },
      { path: "predict.html", label: "투표", desc: "승부 예측과 현야기담" },
      { path: "quiz.html", label: "퀴즈", desc: "열리는 날에만 보여요" },
    ],
  },
  {
    title: "게임",
    items: [
      { path: "minigame.html", label: "오늘의 미니게임", desc: "매일 한 게임씩 교체" },
      { path: "wolf.html", label: "늑대와 양떼", desc: "함께하는 술래잡기" },
      { path: "bomb.html", label: "폭탄 돌리기", desc: "터지기 전에 넘기기" },
      { path: "mugung.html", label: "무궁화 꽃이 피었습니다", desc: "유진 몰래 100m 가기" },
      { path: "life.html", label: "우진 키우기", desc: "인생 시뮬레이션" },
      { path: "taboo.html", label: "금지어 저챗", desc: "유진이 말하면 신고" },
      { path: "luck.html", label: "운세", desc: "징표 세 개로 보는 운세" },
      { path: "xmas.html", label: "편지 트리", desc: "크리스마스 편지" },
    ],
  },
  {
    title: "상점",
    items: [
      { path: "shop.html", label: "포인트 상점", desc: "방송에서 쓰는 상품" },
      { path: "titles.html", label: "칭호 상점", desc: "닉네임 옆에 다는 칭호" },
      { path: "mypage.html", label: "마이페이지", desc: "내 칭호와 포인트 내역" },
      { path: "admin.html", label: "관리자", desc: "관리자만 보여요" },
    ],
  },
];

// 맨 아래 소셜 링크 — 주소를 채우면 아이콘이 나타남(at: 그림 묶음에서 몇 번째 아이콘인지)
export const SOCIAL: { label: string; url: string; at: number }[] = [
  { label: "유튜브", url: "https://www.youtube.com/@eugene4lpha", at: 0 },
  { label: "치지직", url: "https://chzzk.naver.com/37a1acfaa35d56311bf428dc96142e9f", at: 1 },
  { label: "X", url: "https://x.com/eugene4lpha", at: 2 },
  { label: "팬카페", url: "https://cafe.naver.com/eugene4lpha", at: 3 },
];
