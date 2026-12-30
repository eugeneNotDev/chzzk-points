// 팬카페 스타일 준비 — 꾸밈 파일을 다 받은 다음에 화면을 그리게 main.tsx가 맨 앞에서 불러옴(꺼진 빌드엔 안 들어감).
// 어두운 화면 하나로만 디자인돼서 테마도 고정함(시청자가 저장한 테마 설정은 그대로 둠).
document.documentElement.dataset.theme = "dark";
await import("./cafe.css").catch(() => undefined);

export {};
