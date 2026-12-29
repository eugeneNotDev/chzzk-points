# 늑대와 양떼 — 게임 서버

팬보드 베타의 `wolf.html`(늑대와 양떼)이 붙는 실시간 서버. Cloudflare Workers + Durable Object 하나("main" 방)가
판정을 전부 하고, 초당 15번 상태를 보냄. 로그인 확인은 팬보드 Supabase `me` 함수에 토큰을 물어봐서 함.

## 그림 만들기 (처음 한 번, 맵·캐릭터를 바꿀 때마다)

구매한 LimeZu Modern Interiors는 재배포 금지라 저장소에 안 올림. 압축 푼 폴더를 넣어서 `assets/`를 만듦.

    pip install pillow
    python tools/build-assets.py "C:\경로\moderninteriors-win"

`assets/`(그림, 화면용 맵 정보)와 `src/maps/school.json`(서버용 맵 정보)이 생김.

## 배포 (서울 서버)

실시간 게임은 서울(AWS Lightsail) 서버에서 돎: `https://game.eugene4lpha.com`. 한국에서 Cloudflare로 가면 미국을 거쳐서 옮김.
코드를 고쳤으면 `deploy.bat`을 두 번 누르면 묶어서 올리고 다시 켬(진행 중인 판은 끊김).
처음 한 번은 `server-ip.txt`(고정 주소)와 `wolf-game.pem`(Lightsail 기본 키)이 이 폴더에 있어야 함 — 둘 다 git에 안 올라감.
서버 설정은 `server/setup.sh`, 로그는 서버에서 `journalctl -u wolf-game`.

## 그림 배포 (Cloudflare)

맵·캐릭터 그림은 계속 Cloudflare에서 받음. 그림을 바꿨을 때만:

    npm install
    npx wrangler login
    npx wrangler deploy

배포가 끝나면 나오는 주소(`https://wolf-game.<계정>.workers.dev`)를 `web/src/lib/wolf.ts`의 `WOLF_HTTP`에 넣음.
베타 사이트 주소에서 접속하려면 `wrangler.jsonc`의 `ALLOWED_ORIGINS`에 그 주소가 있어야 함.

## 로컬 테스트

`.dev.vars`에 `DEV_AUTH=1`(가짜 로그인 허용 — 배포에 절대 넣지 말 것) 두고 `npx wrangler dev`.
규칙 테스트: `npx tsx test/game.test.ts`, 연결 테스트(서버 켠 상태): `node test/ws.test.mjs`.

## 규칙 숫자

`src/rules.ts` — 판 시간, 속도, 임무 시간, 사물함 횟수 등.
