@echo off
title ICE ERP - Backend
set "ROOT=%~dp0.."
cd /d "%ROOT%\backend"
".venv\Scripts\uvicorn.exe" app.main:app --host 127.0.0.1 --port 8000
echo.
echo [AVISO] Servidor Backend encerrado.
pause
