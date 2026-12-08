param([Parameter(Position=0)][string]$Task='dev', [Parameter(ValueFromRemainingArguments=$true)][string[]]$Rest)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$npmLocal=Join-Path (Get-Location) '.npm-runtime\bin\npm-cli.js'
if(Test-Path -LiteralPath $npmLocal){ & node $npmLocal run $Task -- @Rest }
else { & npm.cmd run $Task -- @Rest }
exit $LASTEXITCODE
