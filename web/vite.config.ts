import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// 사이트 버전 값 — 열어둔 탭이 새 배포를 알아채고 저절로 새로고침하게(src/lib/autoUpdate.ts).
// 파일 이름에 내용 해시가 들어 있어서, 화면 파일이 하나라도 바뀌면 값이 바뀌고 안 바뀌면 그대로임.
export function appVersion(): Plugin {
  let v = "";
  let outDir = "";
  return {
    name: "app-version",
    apply: "build",
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => !f.endsWith(".html")).sort();
        v = createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 12);
        return html.replace("</title>", `</title>\n    <meta name="app-version" content="${v}" />`);
      },
    },
    closeBundle() {
      if (v) writeFileSync(resolve(outDir, "version.json"), JSON.stringify({ v }));
    },
  };
}

// 빌드 두 가지(배포는 GitHub Actions가 main에 push될 때 둘 다 해서 올림 — .github/workflows/deploy.yml):
//   npm run build:live → 실제 사이트(/, dist/). public/의 직접 관리 파일(overlay.html, sw.js, assets/ …)도 같이 복사됨.
//                        앱 파일은 public/assets와 섞이지 않게 dist/app/에 넣음.
//   npm run build      → 베타(eugene4lpha.com/beta/, dist/beta/). 베타 전용 기능이 켜짐(MODE !== "live")
//   npm run build:all  → 위 둘을 순서대로(실제 사이트가 dist/를 비우고 시작하므로 이 순서여야 함)
// 같은 도메인이라 로그인 토큰(localStorage)이 베타와 실제 사이트에서 그대로 공유됨.
export default defineConfig(({ mode }) => {
  const live = mode === "live";
  // 팬카페 스타일(2차 개편, src/cafe) — 2026-12-31부터 실제 사이트에도 켬. 옛 디자인으로 되돌리려면 이 줄만 !live로.
  const cafe = true;
  return {
    base: live ? "/" : "/beta/",
    // 직접 관리하는 정적 파일(public/)은 사이트 맨 앞에만 — 베타 폴더에까지 복사할 필요 없음
    publicDir: live ? "public" : false,
    define: { "import.meta.env.VITE_CAFE": JSON.stringify(cafe) },
    plugins: [
      react(),
      // 팬카페 스타일이 꺼진 빌드엔 그 화면·그림·글꼴이 하나도 안 들어가게 빈 파일로 바꿔 끼움
      !cafe && {
        name: "cafe-off",
        enforce: "pre" as const,
        resolveId: (id: string) => (/\/cafe\/(boot|CafeShell|Home|Ranking|Wheel|SmoothRoutes)$/.test(id) ? "\0cafe-off" : null),
        load: (id: string) => (id === "\0cafe-off" ? "export const CafeShell = null; export const Wheel = null; export const SmoothRoutes = null; export default null;" : null),
      },
      appVersion(),
      // 실제 사이트 빌드(live)에선 베타 표시를 뺌 — 제목 "(베타)"와 검색엔진 차단(noindex)은 베타 주소에서만
      {
        name: "live-html",
        transformIndexHtml(html: string) {
          if (!live) return html;
          return html.replace(" (베타)", "").replace(/\s*<meta name="robots" content="noindex" \/>/, "");
        },
      },
    ],
    // 팬카페 스타일: 화면별 CSS 이름을 알아볼 수 있게(Ranking-module__podium) — 팬카페 스타일(src/cafe/cafe.css)이 이 이름으로 덮어씀.
    // 꺼진 빌드는 예전처럼 짧은 이름 그대로.
    css: !cafe ? undefined : { modules: { generateScopedName: "[name]__[local]" } },
    build: {
      outDir: live ? "dist" : "dist/beta",
      emptyOutDir: true,
      assetsDir: live ? "app" : "assets",
      // 라이브러리를 앱 코드와 따로 묶어두면 사이트를 다시 배포해도 시청자 브라우저가 라이브러리는 캐시된 걸 그대로 씀.
      // (패키지 이름 목록으로 지정하면 react-dom/client·framer-motion처럼 하위 경로·내부 패키지가 앱 파일에 섞여 들어가서 경로로 나눔)
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            const m = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
            if (!m) return;
            const pkg = m[1];
            if (/^(react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)$/.test(pkg)) return "react";
            if (/^(@supabase\/|@tanstack\/)/.test(pkg)) return "data";
            if (/^(motion|framer-motion|motion-dom|motion-utils)$/.test(pkg)) return "motion";
          },
        },
      },
    },
    server: {
      port: 5173,
    },
  };
});
