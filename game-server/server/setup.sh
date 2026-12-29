#!/bin/bash
# 서울 서버 설치·업데이트 — deploy.bat이 파일을 올린 뒤 부름. 몇 번을 돌려도 괜찮음(이미 된 건 건너뜀).
set -euo pipefail
DOMAIN="game.eugene4lpha.com"
SRC="$(cd "$(dirname "$0")" && pwd)"
APP=/opt/wolf-game
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a

if [ ! -f /swapfile ]; then
  echo "[1/4] 메모리 여유 공간 만드는 중"
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  echo "[2/4] Node.js 설치 중 (1~2분)"
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq ca-certificates curl >/dev/null
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource.sh
  bash /tmp/nodesource.sh >/dev/null
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq nodejs >/dev/null
fi
if ! command -v caddy >/dev/null; then
  echo "[3/4] Caddy(https 담당) 설치 중"
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq caddy >/dev/null
fi

echo "[4/4] 게임 서버 올리는 중"
id wolf >/dev/null 2>&1 || useradd --system --home-dir /var/lib/wolf-game --shell /usr/sbin/nologin wolf
mkdir -p "$APP"
[ -f "$APP/server.cjs" ] && cp "$APP/server.cjs" "$APP/server.prev.cjs"
install -m 644 "$SRC/server.cjs" "$APP/server.cjs"

SECRET="$(tr -d '[:space:]' < "$SRC/reward-secret.txt")"
umask 077
cat > /etc/wolf-game.env <<EOF
PORT=8787
DATA_FILE=/var/lib/wolf-game/data.json
ME_URL=https://azowisiuyeohhfxxmewb.supabase.co/functions/v1/me
REWARD_URL=https://azowisiuyeohhfxxmewb.supabase.co/functions/v1/wolf-reward
OWNER_ID=37a1acfaa35d56311bf428dc96142e9f
ALLOWED_ORIGINS=https://eugene4lpha.com
REWARD_SECRET=$SECRET
EOF
umask 022
rm -f "$SRC/reward-secret.txt"

cat > /etc/systemd/system/wolf-game.service <<EOF
[Unit]
Description=wolf-game
After=network-online.target
Wants=network-online.target

[Service]
User=wolf
EnvironmentFile=/etc/wolf-game.env
StateDirectory=wolf-game
ExecStart=/usr/bin/node $APP/server.cjs
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	reverse_proxy 127.0.0.1:8787
}
EOF
systemctl daemon-reload
systemctl enable -q wolf-game caddy
systemctl restart wolf-game
systemctl reload caddy 2>/dev/null || systemctl restart caddy

for _ in $(seq 1 20); do
  if [ "$(curl -s -m 2 http://127.0.0.1:8787/health || true)" = "ok" ]; then
    echo "게임 서버가 켜졌어요."
    exit 0
  fi
  sleep 0.5
done
echo "게임 서버가 안 켜졌어요. 아래 내용을 Claude에게 보여주세요."
journalctl -u wolf-game -n 30 --no-pager
exit 1
