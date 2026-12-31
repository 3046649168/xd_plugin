#Requires -Version 5.1
<#
  一键安装：拷插件到 B:\xd_plugin\dsh-xd-pet-bridge，并写入 DeepSeek Harness。
  默认 deviceUrl=http://192.168.10.250（与 Cursor 插件统一）。

  用法: 双击 一键安装.cmd
#>
param(
  [string]$DeviceUrl = "http://192.168.10.250",
  [string]$PluginDir = ""
)

$ErrorActionPreference = "Stop"

$PluginName = "dsh-xd-pet-bridge"
$PluginId = "xd-pet-bridge"
if (-not $DeviceUrl) { $DeviceUrl = "auto" }
$DeviceUrl = $DeviceUrl.Trim().TrimEnd("/")
$ProfileName = if ($env:DSH_PROFILE) { $env:DSH_PROFILE } else { "desktop" }

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = $ScriptDir
$DshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE ".dsh" }
$ProfileDir = Join-Path $DshHome "profiles\$ProfileName"
$PluginSource = Join-Path $ProfileDir ".plugin-sources\$PluginName"
$NodeModule = Join-Path $ProfileDir "node_modules\$PluginName"
$WinMirror = Join-Path $env:USERPROFILE "dsh-plugins\$PluginName"
if (-not $PluginDir) {
  $PluginDir = "B:\xd_plugin\dsh-xd-pet-bridge"
}
$DesktopPlugin = $PluginDir
$PkgJson = Join-Path $ProfileDir "package.json"
$PatchYml = Join-Path $ProfileDir "cordis.patch.yml"

function Write-Step($msg) { Write-Host "[xd-pet] $msg" -ForegroundColor Cyan }
function Write-Ok($msg) { Write-Host "[xd-pet] $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "[xd-pet] $msg" -ForegroundColor Yellow }

function Sync-Tree($from, $to) {
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  & robocopy $from $to /E /XD node_modules .git /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
  $code = $LASTEXITCODE
  if ($code -ge 8) { throw "robocopy failed ($code): $from -> $to" }
}

function Ensure-Profile {
  if (-not (Test-Path $PkgJson)) {
    throw "找不到 DeepSeek Harness 配置: $ProfileDir`n请先打开过一次 DeepSeek Harness。"
  }
}

function Update-PackageJson {
  $fileSpec = "file:" + ($PluginSource -replace "\\", "/")
  $nodeScript = @"
const fs = require('fs');
const p = process.argv[2];
const name = process.argv[3];
const fileSpec = process.argv[4];
const pkg = JSON.parse(fs.readFileSync(p, 'utf8'));
pkg.dependencies = pkg.dependencies || {};
pkg.dependencies[name] = fileSpec;
pkg.dsh = pkg.dsh || {};
pkg.dsh.profile = pkg.dsh.profile || {};
pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : [];
if (!pkg.dsh.profile.bundles.includes(name)) pkg.dsh.profile.bundles.push(name);
fs.writeFileSync(p, JSON.stringify(pkg, null, 2) + '\n');
console.log('ok');
"@
  $tmp = Join-Path $env:TEMP "xd-pet-patch-pkg.js"
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($tmp, $nodeScript, $utf8NoBom)
  & node $tmp $PkgJson $PluginName $fileSpec
  if ($LASTEXITCODE -ne 0) { throw "package.json 写入失败" }
  Write-Ok "已写入 profile 依赖"
}

function Update-CordisPatch {
  $block = @"
- id: $PluginId
  name: $PluginName
  config:
    enabled: true
    deviceUrl: $DeviceUrl
"@

  if (-not (Test-Path $PatchYml)) {
    [System.IO.File]::WriteAllText($PatchYml, ($block.TrimEnd() + "`n"), (New-Object System.Text.UTF8Encoding $false))
    Write-Ok "已创建 cordis.patch.yml"
    return
  }

  $text = Get-Content -LiteralPath $PatchYml -Raw -Encoding UTF8
  if ($text -match "(?m)^- id:\s*$([regex]::Escape($PluginId))\s*$") {
    $pattern = "(?ms)^- id:\s*$([regex]::Escape($PluginId))\s*\r?\n.*?(?=(\r?\n- id:|\z))"
    $text2 = [regex]::Replace($text, $pattern, ($block.TrimEnd() + "`n"))
    if ($text2 -eq $text) {
      Write-Warn "已有 $PluginId，未能自动改写；请确认 deviceUrl=$DeviceUrl"
    } else {
      [System.IO.File]::WriteAllText($PatchYml, $text2.TrimEnd() + "`n", (New-Object System.Text.UTF8Encoding $false))
      Write-Ok "已更新 cordis.patch.yml（enabled + 自动找桌宠）"
    }
  } else {
    $newText = $text.TrimEnd() + "`n" + $block.TrimEnd() + "`n"
    [System.IO.File]::WriteAllText($PatchYml, $newText, (New-Object System.Text.UTF8Encoding $false))
    Write-Ok "已追加 $PluginId 到 cordis.patch.yml"
  }
}

try {
  Write-Host ""
  Write-Host "=== 桌宠桥 一键安装 ===" -ForegroundColor White
  Write-Host "一共 4 步，请看到「全部完成」再关窗口。" -ForegroundColor DarkGray
  Write-Host ""

  Ensure-Profile

  Write-Step "步骤 1/4  复制插件到 $DesktopPlugin"
  Write-Host "         -> $DesktopPlugin"
  New-Item -ItemType Directory -Force -Path $DesktopPlugin | Out-Null
  Sync-Tree $Src $DesktopPlugin
  Write-Ok "步骤 1/4 完成"

  Write-Step "步骤 2/4  同步到 DeepSeek Harness 插件目录"
  Sync-Tree $Src $WinMirror
  Sync-Tree $WinMirror $PluginSource
  Write-Ok "步骤 2/4 完成"

  Write-Step "步骤 3/4  写入 Harness 配置（自动找桌宠）"
  Update-PackageJson
  Update-CordisPatch
  Write-Ok "步骤 3/4 完成"

  Write-Step "步骤 4/4  安装到 node_modules"
  Sync-Tree $WinMirror $NodeModule
  Write-Ok "步骤 4/4 完成"

  Write-Host ""
  Write-Host "======== 全部完成 ========" -ForegroundColor Green
  Write-Host ""
  Write-Host "请按顺序做：" -ForegroundColor Yellow
  Write-Host "  A. 完全退出 DeepSeek Harness（托盘也要退），再重新打开"
  Write-Host "  B. 桌宠连上同一 Wi-Fi"
  Write-Host "  C. 打开桌宠控制台 -> 设置 -> AI助手联动 -> 打开「启用」"
  Write-Host "     （默认是关的；拨一下开关就会记住，直到你再关掉）"
  Write-Host "  桌宠只提醒换脸；工具批准请在电脑 Harness 弹窗里点。"
  Write-Host ""
  Write-Host "默认桌宠地址与 Cursor 相同: $DeviceUrl"
  Write-Host "插件位置: $DesktopPlugin"
  Write-Host "配置: deviceUrl=$DeviceUrl"
  Write-Host ""
  exit 0
} catch {
  Write-Host ""
  Write-Host "[失败] 停在当前步骤，请把上面整段文字发助手。" -ForegroundColor Red
  Write-Host $_.Exception.Message -ForegroundColor Red
  if ($_.ScriptStackTrace) {
    Write-Host $_.ScriptStackTrace -ForegroundColor DarkRed
  }
  Write-Host ""
  exit 1
}
