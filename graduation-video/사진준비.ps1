# 원본 사진을 영상용으로 준비한다. 원본은 건드리지 않는다.
#   powershell -NoProfile -ExecutionPolicy Bypass -File 사진준비.ps1 -Work "<작업 폴더>"
# 원본 위치: <작업 폴더>\원본사진\01_비즈니스기본 · 02_OA · 03_직무 · 04_커리어설계 · 05_기타  (앞 번호만 맞으면 된다)
# 결과: 사진\(긴 변 2200px) · 작은사진\(200px) · 영상조각\(mp4) · 사진목록.json
# 사진 이름 = 파일 이름(확장자 뺀 것). 내용.json의 ids에 그 이름을 적는다.
param([Parameter(Mandatory = $true)][string]$Work)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, WindowsBase
$src = Join-Path $Work '원본사진'
if (-not (Test-Path -LiteralPath $src)) { Write-Output "원본사진 폴더가 없습니다: $src"; exit 1 }
$src = (Resolve-Path -LiteralPath $src).ProviderPath
$outP = Join-Path $Work '사진'; $outT = Join-Path $Work '작은사진'; $outC = Join-Path $Work '영상조각'
foreach ($d in $outP, $outT, $outC) { [IO.Directory]::CreateDirectory($d) | Out-Null }

function Save-Jpg($bmp, $path, $q) {
  $enc = New-Object System.Windows.Media.Imaging.JpegBitmapEncoder; $enc.QualityLevel = $q
  $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bmp))
  $fs = [IO.File]::Create($path); try { $enc.Save($fs) } finally { $fs.Close() }
}
function Read-Photo($path, $long, $o, $sw, $sh) {
  # 긴 변을 줄여 읽고, 휴대폰이 적어 둔 방향대로 세운다
  $bi = New-Object System.Windows.Media.Imaging.BitmapImage
  $bi.BeginInit(); $bi.UriSource = New-Object Uri $path; $bi.CacheOption = 'OnLoad'; $bi.CreateOptions = 'IgnoreColorProfile'
  if ([Math]::Max($sw, $sh) -gt $long) { if ($sw -ge $sh) { $bi.DecodePixelWidth = $long } else { $bi.DecodePixelHeight = $long } }
  $bi.EndInit()
  $ang = switch ($o) { 3 { 180 } 6 { 90 } 8 { 270 } default { 0 } }
  if ($ang) { $r = New-Object System.Windows.Media.Imaging.TransformedBitmap ($bi, (New-Object System.Windows.Media.RotateTransform $ang)); $r.Freeze(); return $r }
  $bi.Freeze(); return $bi
}

$photos = New-Object Collections.Generic.List[object]; $clips = New-Object Collections.Generic.List[object]
$seen = @{}; $n = 0; $cn = 0; $fail = 0
$files = Get-ChildItem -LiteralPath $src -Recurse -File | Sort-Object FullName
foreach ($f in $files) {
  $rel = $f.FullName.Substring($src.Length + 1)
  $key = [IO.Path]::GetFileNameWithoutExtension($f.Name).Trim()
  $isClip = $f.Extension -match '^\.(mp4|mov)$'
  if (-not $isClip -and $f.Extension -notmatch '^\.(jpe?g|png|heic|heif)$') { continue }
  if ($seen.ContainsKey($key)) { Write-Output "이름이 겹쳐 건너뜀 (파일 이름을 바꿔 주세요): $rel"; continue }
  $seen[$key] = 1
  if ($isClip) {
    $cn++; $name = '{0:D2}{1}' -f $cn, $f.Extension.ToLower()
    Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $outC $name) -Force
    $clips.Add([ordered]@{ key = $key; src = "clips/$name"; rel = $rel }); continue
  }
  $num = [regex]::Match(($rel -split '\\')[0], '^\d+').Value
  $n++; $id = '{0:D4}' -f $n; $s = $null
  try {
    $s = [IO.File]::OpenRead($f.FullName)
    $fr = [System.Windows.Media.Imaging.BitmapDecoder]::Create($s, 'DelayCreation', 'None').Frames[0]
    $sw = $fr.PixelWidth; $sh = $fr.PixelHeight; $o = 1
    foreach ($q in '/app1/ifd/{ushort=274}', '/ifd/{ushort=274}') { try { $v = $fr.Metadata.GetQuery($q); if ($v) { $o = [int]$v; break } } catch {} }
    $s.Close(); $s = $null
    $w = $sw; $h = $sh; if ($o -ge 5) { $w = $sh; $h = $sw }
    Save-Jpg (Read-Photo $f.FullName 2200 $o $sw $sh) (Join-Path $outP "$id.jpg") 90
    Save-Jpg (Read-Photo $f.FullName 200 $o $sw $sh) (Join-Path $outT "$id.jpg") 85
    $k = [Math]::Min(1.0, 2200 / [Math]::Max($w, $h))
    $photos.Add([ordered]@{ key = $key; src = "photos/$id.jpg"; thumb = "thumbs/$id.jpg"; w = [int]($w * $k); h = [int]($h * $k); folder = $num; rel = $rel })
  } catch { $fail++; Write-Output "열지 못함: $rel - $($_.Exception.Message)" } finally { if ($s) { $s.Close() } }
}
$json = ConvertTo-Json -InputObject @{ photos = [object[]]$photos.ToArray(); clips = [object[]]$clips.ToArray() } -Depth 4
[IO.File]::WriteAllText((Join-Path $Work '사진목록.json'), $json, (New-Object Text.UTF8Encoding $false))
Write-Output "사진 $($photos.Count)장 · 영상 $($clips.Count)개 준비됨 · 실패 $fail"
$photos | Group-Object { $_.folder } | Sort-Object Name | ForEach-Object { Write-Output ("  {0} 폴더: {1}장 (가로 {2} · 세로 {3})" -f $_.Name, $_.Count, @($_.Group | Where-Object { $_.w -ge $_.h }).Count, @($_.Group | Where-Object { $_.w -lt $_.h }).Count) }
