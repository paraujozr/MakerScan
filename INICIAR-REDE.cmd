@echo off
cd /d "%~dp0"
for /f %%i in ('powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object IPv4DefaultGateway | Select-Object -First 1).IPv4Address.IPAddress"') do set "MAKER_IP=%%i"
if exist runtime\python.exe (
  runtime\python.exe rede.py "%MAKER_IP%"
) else (
  python rede.py "%MAKER_IP%"
)
pause
