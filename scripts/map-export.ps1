param([Parameter(Mandatory=$true)][string]$Psd)
$ErrorActionPreference='Stop'
$Psd=(Resolve-Path -LiteralPath $Psd).Path
Set-Location (Split-Path $PSScriptRoot)
$hash=(Get-FileHash -LiteralPath $Psd -Algorithm SHA256).Hash
if($hash -ne 'a9ffa839090afa5b7a0e048d854995473120a8627e1c3d197b09fef6e0d59635'){throw 'Unknown PSD revision'}
New-Item -ItemType Directory .tools/map -Force|Out-Null
$root=(Resolve-Path .tools/map).Path.Replace('\','/')
$code=Get-Content scripts/map-export.jsx -Raw -Encoding utf8
Set-Content -LiteralPath "$root/photoshop.txt" -Value '' -Encoding ascii
Copy-Item -LiteralPath $Psd -Destination "$root/input.psd"
$psapp=New-Object -ComObject Photoshop.Application
$psapp.DoJavaScript($code.Replace('__ROOT__',$root))
Get-Content .tools/map/photoshop.txt
if((Get-Content .tools/map/photoshop.txt -Tail 1) -ne 'OK'){throw 'Photoshop export incomplete'}
node scripts/map-import.mjs
if($LASTEXITCODE){throw 'Map validation failed'}
