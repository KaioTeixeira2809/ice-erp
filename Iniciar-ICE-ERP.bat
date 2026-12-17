@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo ==================================================
echo   ICE ERP - Iniciando Sistema de Gestao
echo ==================================================
echo.

if not exist "%ROOT%\backend\.venv\Scripts\python.exe" (
    echo [ERRO] Ambiente Python nao encontrado em backend\.venv.
    pause
    exit /b 1
)

if not exist "%ROOT%\backend\.env" (
    echo [1/4] Criando backend\.env a partir de .env.example...
    copy /Y "%ROOT%\backend\.env.example" "%ROOT%\backend\.env" >nul
)

echo [2/4] Verificando banco de dados e migracoes...
pushd "%ROOT%\backend"
".venv\Scripts\alembic.exe" upgrade head
if errorlevel 1 (
    popd
    echo [ERRO] Falha ao atualizar o banco de dados.
    pause
    exit /b 1
)
popd

set "NODE_OK=0"
where node >nul 2>&1 && set "NODE_OK=1"
if exist "%USERPROFILE%\Documents\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" set "NODE_OK=1"
if exist "%USERPROFILE%\Downloads\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" set "NODE_OK=1"

if "%NODE_OK%"=="0" (
    echo [ERRO] Node.js nao encontrado no PATH nem em Documentos/Downloads.
    pause
    exit /b 1
)

powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if errorlevel 1 goto start_backend
echo [3/4] Backend ja esta em execucao na porta 8000.
goto check_frontend

:start_backend
echo [3/4] Iniciando servidor Backend ^(porta 8000^)...
start "ICE ERP - Backend" /MIN cmd /c ""%ROOT%\scripts\start-backend.bat""

:check_frontend
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if errorlevel 1 goto start_frontend
echo [4/4] Frontend ja esta em execucao na porta 5173.
goto wait_ready

:start_frontend
echo [4/4] Iniciando interface Web ^(porta 5173^)...
start "ICE ERP - Frontend" /MIN cmd /c ""%ROOT%\scripts\start-frontend.bat""

:wait_ready
echo Aguardando os servidores responderem...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(30); while ((Get-Date) -lt $deadline) { try { $b = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 2; $f = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:5173' -TimeoutSec 2; if ($b.StatusCode -eq 200 -and $f.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"

if errorlevel 1 (
    echo.
    echo [ERRO] Os servidores nao responderam dentro de 30 segundos.
    echo Verifique as janelas minimizadas "ICE ERP - Backend" e "ICE ERP - Frontend" na barra de tarefas.
    pause
    exit /b 1
)

echo.
echo Sistema pronto! Abrindo http://localhost:5173 ...
if /I not "%~1"=="--no-browser" start "" "http://localhost:5173"
echo.
echo Mantenha as janelas minimizadas abertas enquanto usar o sistema.
echo Para encerrar tudo depois, execute Parar-ICE-ERP.bat.
if /I not "%~1"=="--no-browser" timeout /t 4 >nul
endlocal
