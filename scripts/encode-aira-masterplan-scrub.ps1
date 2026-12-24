param(
  [string]$InputVideo = (Join-Path $PSScriptRoot '../public/AIRA_360_4K_30fps.mp4'),
  [string]$OutputVideo = (Join-Path $PSScriptRoot '../public/AIRA_360_4K_30fps_scrub_gop3_45mbps.mp4')
)

$ErrorActionPreference = 'Stop'
$inputVideoPath = (Resolve-Path -LiteralPath $InputVideo).Path
$outputVideoPath = [System.IO.Path]::GetFullPath($OutputVideo)
if (Test-Path -LiteralPath $outputVideoPath) {
  throw "Output already exists; refusing to overwrite: $outputVideoPath"
}
$ffmpegCommand = (Get-Command ffmpeg -ErrorAction Stop).Source
$passDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ('aira-masterplan-encode-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $passDirectory | Out-Null
$passLog = Join-Path $passDirectory 'gop3-two-pass'

# Match the verified Laurels masterplan's final x264 settings. The slow preset
# supplies ref=5, subme=8, trellis=2 and rc-lookahead=50; these are also explicit
# here because the original Laurels named preset was not recorded.
$commonArguments = @(
  '-hide_banner', '-loglevel', 'warning', '-nostats', '-stats_period', '10', '-progress', 'pipe:1', '-n',
  '-i', $inputVideoPath,
  '-map', '0:v:0', '-an', '-sn', '-dn', '-map_metadata', '-1',
  '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level:v', '5.1',
  '-pix_fmt', 'yuv420p', '-r', '30', '-fps_mode', 'cfr',
  '-b:v', '45000k', '-maxrate', '60000k', '-bufsize', '120000k',
  '-g', '3', '-keyint_min', '2', '-sc_threshold', '0', '-bf', '0',
  '-x264-params', 'ref=5:me=hex:subme=8:trellis=2:rc-lookahead=50:aq-mode=1:aq-strength=1.0',
  '-passlogfile', $passLog
)

Write-Output 'Starting pass 1 of 2 (bitrate analysis).'
& $ffmpegCommand @commonArguments -pass 1 -f null NUL
if ($LASTEXITCODE -ne 0) { throw "FFmpeg pass 1 failed with exit code $LASTEXITCODE" }

Write-Output 'Starting pass 2 of 2 (final GOP3 MP4).'
& $ffmpegCommand @commonArguments -pass 2 -movflags '+faststart' $outputVideoPath
if ($LASTEXITCODE -ne 0) { throw "FFmpeg pass 2 failed with exit code $LASTEXITCODE" }

Write-Output "Encoded video: $outputVideoPath"
Write-Output "Two-pass analysis logs retained at: $passDirectory"
