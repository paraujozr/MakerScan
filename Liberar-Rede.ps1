$ErrorActionPreference = 'Stop'
$ip = (Get-NetIPConfiguration | Where-Object IPv4DefaultGateway | Select-Object -First 1)
$python = if (Test-Path "$PSScriptRoot/runtime/python.exe") { (Resolve-Path "$PSScriptRoot/runtime/python.exe").Path } else { (Get-Command python.exe).Source }
if (!(Get-NetFirewallRule -Name 'MakerScan-Lab-HTTPS' -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -Name 'MakerScan-Lab-HTTPS' -DisplayName 'MakerScan HTTPS rede local' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4874 -InterfaceAlias $ip.InterfaceAlias -RemoteAddress LocalSubnet -Program $python -Profile Any
}
