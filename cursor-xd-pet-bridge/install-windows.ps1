#Requires -Version 5.1
<#
  安装 Cursor → xd 桌宠 hooks 到 %USERPROFILE%\.cursor\xd-pet-bridge
  并合并 hooks.json。默认 deviceUrl=auto。
#>
param(
  [string]$DeviceUrl = "auto"
)

$ErrorActionPreference = "Stop"

if (-not $DeviceUrl) { $DeviceUrl = "auto" }
$DeviceUrl = $DeviceUrl.Trim().TrimEnd("/")

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$CursorHome = Join-Path $env:USERPROFILE ".cursor"
$InstallDir = Join-Path $CursorHome "xd-pet-bridge"
$HooksJson = Join-Path $CursorHome "hooks.json"
$ConfigJson = Join-Path $CursorHome "xd-pet-bridge.json"
$SeriesDir = "B:\xd_plugin\cursor-xd-pet-bridge"

function Write-Step($msg) { Write-Host "[xd-pet-cursor] $msg" -ForegroundColor Cyan }
function Write-Ok($msg) { Write-Host "[xd-pet-cursor] $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "[xd-pet-cursor] $msg" -ForegroundColor Yellow }

function Sync-Tree($from, $to) {
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  & robocopy $from $to /E /XD node_modules .git /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
  $code = $LASTEXITCODE
  if ($code -ge 8) { throw "robocopy failed ($code): $from -> $to" }
}

function Merge-HooksJson {
  $fragmentPath = Join-Path $InstallDir "hooks.json"
  if (-not (Test-Path $fragmentPath)) { throw "missing hooks.json in install dir" }
  $frag = Get-Content -LiteralPath $fragmentPath -Raw -Encoding UTF8 | ConvertFrom-Json

  $base = $null
  if (Test-Path $HooksJson) {
    $base = Get-Content -LiteralPath $HooksJson -Raw -Encoding UTF8 | ConvertFrom-Json
  }
  if (-not $base) {
    $base = [pscustomobject]@{ version = 1; hooks = [pscustomobject]@{} }
  }
  if (-not $base.hooks) {
    $base | Add-Member -NotePropertyName hooks -NotePropertyValue ([pscustomobject]@{}) -Force
  }

  $marker = "xd-pet-bridge/hooks/xd-pet.mjs"
  $events = @("preToolUse", "beforeShellExecution", "postToolUseFailure", "stop", "sessionEnd")
  foreach ($ev in $events) {
    $incoming = @()
    if ($frag.hooks.$ev) { $incoming = @($frag.hooks.$ev) }

    $existing = @()
    if ($base.hooks.$ev) { $existing = @($base.hooks.$ev) }

    $kept = @()
    foreach ($item in $existing) {
      $cmd = [string]$item.command
      if ($cmd -and $cmd -notmatch [regex]::Escape($marker)) {
        $kept += $item
      }
    }
    foreach ($item in $incoming) { $kept += $item }

    $base.hooks | Add-Member -NotePropertyName $ev -NotePropertyValue $kept -Force
  }

  if (-not $base.version) { $base | Add-Member -NotePropertyName version -NotePropertyValue 1 -Force }

  $json = $base | ConvertTo-Json -Depth 12
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($HooksJson, $json + "`n", $utf8)
}

try {
  Write-Host ""
  Write-Host "=== Cursor 桌宠联动 一键安装 ===" -ForegroundColor White
  Write-Host ""

  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    throw "找不到 node。请先安装 Node.js 18+ 并确保 node 在 PATH 里。"
  }
  Write-Ok ("Node: " + $node.Source)

  Write-Step "步骤 1/4  复制到系列目录 $SeriesDir"
  if (Test-Path "B:\") {
    New-Item -ItemType Directory -Force -Path (Split-Path $SeriesDir -Parent) | Out-Null
    Sync-Tree $ScriptDir $SeriesDir
    Write-Ok "步骤 1/4 完成"
  } else {
    Write-Warn "本机没有 B:，跳过系列目录副本"
  }

  Write-Step "步骤 2/4  安装到 $InstallDir"
  Sync-Tree $ScriptDir $InstallDir
  Write-Ok "步骤 2/4 完成"

  Write-Step "步骤 3/4  写入配置 $ConfigJson"
  $cfg = @{
    enabled = $true
    deviceUrl = $DeviceUrl
    pushTimeoutMs = 2500
    doneTtlS = 5
    errorTtlS = 3
    approveShell = $true
    approvalTimeoutMs = 90000
    pollDecisionMs = 400
  } | ConvertTo-Json
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($ConfigJson, $cfg + "`n", $utf8)
  Write-Ok "步骤 3/4 完成 (deviceUrl=$DeviceUrl, approveShell=true)"

  Write-Step "步骤 4/4  合并 ~/.cursor/hooks.json"
  Merge-HooksJson
  Write-Ok "步骤 4/4 完成 → $HooksJson"

  Write-Host ""
  Write-Host "======== 全部完成 ========" -ForegroundColor Green
  Write-Host ""
  Write-Host "请按顺序做：" -ForegroundColor Yellow
  Write-Host "  A. 重开 Cursor（或打开 Settings → Hooks 确认已加载）"
  Write-Host "  B. 桌宠连同一 Wi-Fi，控制台 → AI助手联动 → 打开开关"
  Write-Host "  C. 在 Cursor 里让 Agent 跑一步（会读文件/跑命令），看桌宠是否换「运行中」脸"
  Write-Host ""
  Write-Host "日志: $CursorHome\xd-pet-bridge.log"
  Write-Host "配置: $ConfigJson"
  Write-Host ""
  Write-Host "Shell 会先进入「等待批准」：网页点批准/拒绝，或真机摸头。"
  Write-Host ""
  exit 0
} catch {
  Write-Host ""
  Write-Host "[失败] $($_.Exception.Message)" -ForegroundColor Red
  if ($_.ScriptStackTrace) { Write-Host $_.ScriptStackTrace -ForegroundColor DarkRed }
  Write-Host ""
  exit 1
}
