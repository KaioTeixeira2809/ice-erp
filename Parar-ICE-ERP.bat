@echo off
chcp 65001 >nul
echo Encerrando janelas do ICE ERP...
taskkill /FI "WINDOWTITLE eq ICE ERP - Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq ICE ERP - Frontend*" /T /F >nul 2>&1
echo Servidores encerrados.
timeout /t 2 >nul
