@echo off
title ICE ERP - Frontend
set "ROOT=%~dp0.."

if exist "%USERPROFILE%\Documents\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" goto add_docs_node
if exist "%USERPROFILE%\Downloads\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" goto add_dl_node
goto run_vite

:add_docs_node
set "PATH=%USERPROFILE%\Documents\node-v26.15.0-win-x64\node-v26.15.0-win-x64;%PATH%"
goto run_vite

:add_dl_node
set "PATH=%USERPROFILE%\Downloads\node-v26.15.0-win-x64\node-v26.15.0-win-x64;%PATH%"

:run_vite
cd /d "%ROOT%\frontend"
call npm.cmd run dev -- --port 5173
echo.
echo [AVISO] Servidor Frontend encerrado.
pause
