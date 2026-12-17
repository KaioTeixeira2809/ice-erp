@echo off
chcp 65001 >nul
echo Encerrando servidores do ICE ERP...
taskkill /FI "WINDOWTITLE eq ICE ERP - Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq ICE ERP - Frontend*" /T /F >nul 2>&1
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8000,5173 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
echo Servidores encerrados.
timeout /t 2 >nul
