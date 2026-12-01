# HhiCc地图 · 一键入库
# ------------------------------------------------------------
# 在入库工作台（admin.html）改完、点「下载 places.json」之后运行本脚本：
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1
# 它会：校验 JSON -> 覆盖 data/places.json -> git 提交并推送。
#
# 指定文件：  -File tools\publish-places.ps1 -Source "C:\path\places-2026-12-01.json"
# 只提交不推送：加 -NoPush

param(
    [string]$Source,
    [switch]$NoPush
)

$ErrorActionPreference = 'Stop'
$repo   = Split-Path -Parent $PSScriptRoot
$target = Join-Path $repo 'data\places.json'

if (-not $Source) {
    $downloads = Join-Path $env:USERPROFILE 'Downloads'
    $cand = Get-ChildItem $downloads -Filter 'places-*.json' -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $cand) {
        Write-Host "没在下载目录找到 places-*.json。请用 -Source 指定文件，或先在 admin.html 里点「下载 places.json」。" -ForegroundColor Red
        exit 1
    }
    $Source = $cand.FullName
}

if (-not (Test-Path $Source)) { Write-Host ("文件不存在：" + $Source) -ForegroundColor Red; exit 1 }

# 校验
try {
    $json = Get-Content $Source -Raw -Encoding UTF8 | ConvertFrom-Json
} catch {
    Write-Host ("JSON 解析失败：" + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
if ($null -eq $json.places) { Write-Host "不是 places 文件（缺少 places 数组）" -ForegroundColor Red; exit 1 }
$count = @($json.places).Count
Write-Host ("待入库：" + $count + " 条")

Copy-Item $Source $target -Force
Write-Host ("已覆盖 " + $target)

# 找 git：优先 PATH，否则用工作区里的便携版
$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git) {
    $portable = 'D:\AI工作区\_AI工具库\01-通用工具\便携Git与GitHubCLI\git\cmd\git.exe'
    if (Test-Path $portable) { $git = $portable }
}
if (-not $git) { Write-Host "找不到 git，请手动提交 data/places.json" -ForegroundColor Red; exit 1 }

& $git -C $repo add data/places.json
if ($LASTEXITCODE -ne 0) { Write-Host "git add 失败" -ForegroundColor Red; exit 1 }
& $git -C $repo commit -m ("数据：更新地点（共 " + $count + " 条）")
if ($LASTEXITCODE -ne 0) { Write-Host "git commit 失败（可能没有改动）" -ForegroundColor Yellow }
if (-not $NoPush) {
    & $git -C $repo push
    if ($LASTEXITCODE -ne 0) { Write-Host "git push 失败" -ForegroundColor Red; exit 1 }
}
Write-Host "完成。GitHub Pages 约 1 分钟后生效。" -ForegroundColor Green
