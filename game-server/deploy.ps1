# 서울 서버에 게임 서버 올리기 — deploy.bat이 부름.
# 필요한 것: 이 폴더에 server-ip.txt(고정 주소), wolf-game.pem(Lightsail에서 받은 키). 둘 다 git에는 안 올라감.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what 실패" } }

$key = Join-Path $PSScriptRoot "wolf-game.pem"
$ipFile = Join-Path $PSScriptRoot "server-ip.txt"
if (-not (Test-Path $ipFile)) { throw "server-ip.txt가 없어요 (서버 고정 주소를 적은 파일)" }
$ip = (Get-Content $ipFile -Raw).Trim()
if ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { throw "server-ip.txt의 주소가 이상해요: $ip" }
if (-not (Test-Path $key)) {
  # 받은 키가 이 폴더(이름 상관없음)나 다운로드 폴더에 있으면 가져옴
  $dl = Get-ChildItem $PSScriptRoot -Filter "*.pem" | Select-Object -First 1
  if (-not $dl) { $dl = Get-ChildItem (Join-Path $env:USERPROFILE "Downloads") -Filter "LightsailDefaultKey-ap-northeast-2*.pem" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1 }
  if (-not $dl) { throw "키 파일(.pem)이 없어요. Lightsail에서 받은 키를 이 폴더(game-server)에 넣고 다시 실행해 주세요" }
  Move-Item $dl.FullName $key
}
# 키 파일을 나만 읽게 (안 그러면 ssh가 거절함)
& icacls $key /inheritance:r /grant:r "$($env:USERNAME):(R)" | Out-Null
Check "키 파일 권한 바꾸기"

$secret = Join-Path $PSScriptRoot "reward-secret.txt"
if (-not (Test-Path $secret)) {
  Write-Host "승리 보상용 비밀값을 새로 만드는 중..."
  $b = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($b); $rng.Dispose()
  $v = -join ($b | ForEach-Object { $_.ToString("x2") })
  $envTmp = Join-Path $env:TEMP "wolf-secret.env"
  try {
    [IO.File]::WriteAllText($envTmp, "WOLF_REWARD_SECRET=$v`n")
    Push-Location ..
    try { & npx.cmd supabase secrets set --env-file $envTmp --project-ref azowisiuyeohhfxxmewb; Check "Supabase에 비밀값 넣기" } finally { Pop-Location }
  } finally { Remove-Item $envTmp -ErrorAction SilentlyContinue }
  [IO.File]::WriteAllText($secret, $v)
}

Write-Host "게임 서버 묶는 중..."
if (-not (Test-Path "node_modules\esbuild")) { & npm.cmd install; Check "npm install" }
& npx.cmd esbuild server/main.ts --bundle --platform=node --target=node20 --format=cjs --outfile=dist/server.cjs --log-level=warning "--alias:cloudflare:workers=./server/cloudflare-shim.ts"
Check "묶기"
# 윈도우 줄바꿈이 섞이면 리눅스에서 안 돌아서 바꿔서 올림
[IO.File]::WriteAllText((Join-Path $PSScriptRoot "dist\setup.sh"), ([IO.File]::ReadAllText((Join-Path $PSScriptRoot "server\setup.sh")) -replace "`r`n", "`n"))

$opt = @("-i", $key, "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=15")
Write-Host "서버($ip)에 올리는 중..."
& ssh @opt "ubuntu@$ip" "mkdir -p -m 700 ~/wolf-up"; Check "서버 접속"
& scp @opt -q "dist/server.cjs" "dist/setup.sh" "reward-secret.txt" "ubuntu@${ip}:wolf-up/"; Check "파일 올리기"
& ssh @opt "ubuntu@$ip" "sudo bash ~/wolf-up/setup.sh"; Check "설치"

Write-Host "바깥에서 접속되는지 확인하는 중 (처음엔 인증서 때문에 1분쯤 걸려요)..."
$done = $false
for ($i = 0; $i -lt 20 -and -not $done; $i++) {
  $r = & curl.exe -s -m 8 "https://game.eugene4lpha.com/health"
  if ($r -eq "ok") { $done = $true } else { Start-Sleep 4 }
}
if ($done) { Write-Host "`n완료! 서울 서버가 잘 돌아가고 있어요." -ForegroundColor Green }
else { Write-Host "`n게임 서버는 켜졌는데 https://game.eugene4lpha.com 접속이 아직 안 돼요. 도메인 설정(A 레코드 game)과 방화벽 443(HTTPS)을 확인해 주세요." -ForegroundColor Yellow }
