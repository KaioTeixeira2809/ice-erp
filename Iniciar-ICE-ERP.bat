@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo ==================================================
echo   ICE ERP - Iniciando Sistema de Gestao
echo ==================================================
echo.

:: 1. Verificar Python venv do backend
if not exist "%ROOT%\backend\.venv\Scripts\python.exe" (
    echo [ERRO] Ambiente Python nao encontrado em backend\.venv.
    echo Execute a configuracao inicial do backend antes de continuar.
    pause
    exit /b 1
)

:: 2. Garantir arquivo .env local
if not exist "%ROOT%\backend\.env" (
    echo [1/4] Criando backend\.env a partir de .env.example...
    copy /Y "%ROOT%\backend\.env.example" "%ROOT%\backend\.env" >nul
)

:: 3. Aplicar migracoes do banco automaticamente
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

:: 4. Localizar Node.js (PATH do sistema ou pasta portatil do usuario)
set "NODE_DIR="
where node >nul 2>&1
if %errorlevel%==0 (
    for /f "delims=" %%I in ('where node') do (
        if not defined NODE_DIR set "NODE_DIR=%%~dpI"
    )
)
if not defined NODE_DIR (
    if exist "%USERPROFILE%\Documents\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" (
        set "NODE_DIR=%USERPROFILE%\Documents\node-v26.15.0-win-x64\node-v26.15.0-win-x64"
    ) else if exist "%USERPROFILE%\Downloads\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" (
        set "NODE_DIR=%USERPROFILE%\Downloads\node-v26.15.0-win-x64\node-v26.15.0-win-x64"
    )
)

if not defined NODE_DIR (
    echo [ERRO] Node.js nao encontrado no PATH nem em Documentos/Downloads.
    pause
    exit /b 1
)

if "%NODE_DIR:~-1%"=="\" set "NODE_DIR=%NODE_DIR:~0,-1%"
set "PATH=%NODE_DIR%;%PATH%"

:: 5. Instalar dependencias do frontend caso node_modules ainda nao exista
if not exist "%ROOT%\frontend\node_modules" (
    echo [3/4] Instalando dependencias do frontend...
    pushd "%ROOT%\frontend"
    call npm.cmd install
    if errorlevel 1 (
        popd
        echo [ERRO] Falha ao instalar dependencias do frontend.
        pause
        exit /b 1
    )
    popd
)

:: 6. Iniciar Backend se a porta 8000 ainda nao estiver ativa
netstat -ano | findstr /R ":8000 .*LISTENING" >nul 2>&1
if %errorlevel% neq 0 (
    echo [3/4] Iniciando servidor Backend ^(porta 8000^)...
    start "ICE ERP - Backend" /D "%ROOT%\backend" cmd /c "title ICE ERP - Backend && .venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000"
) else (
    echo [3/4] Backend ja esta em execucao na porta 8000.
)

:: 7. Iniciar Frontend se a porta 5173 ainda nao estiver ativa
netstat -ano | findstr /R ":5173 .*LISTENING" >nul 2>&1
if %errorlevel% neq 0 (
    echo [4/4] Iniciando interface Web ^(porta 5173^)...
    start "ICE ERP - Frontend" /D "%ROOT%\frontend" cmd /c "title ICE ERP - Frontend && set PATH=%NODE_DIR%;%PATH% && npm.cmd run dev -- --host 127.0.0.1 --port 5173"
) else (
    echo [4/4] Frontend ja esta em execucao na porta 5173.
)

:: 8. Aguardar servidores responderem e abrir navegador
echo Aguardando o sistema ficar pronto...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(25); while ((Get-Date) -lt $deadline) { try { $b = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 2; $f = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2; if ($b.StatusCode -eq 200 -and $f.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"

if %errorlevel%==0 (
    echo Sistema pronto! Abrindo o navegador em http://localhost:5173 ...
    start "" "http://localhost:5173"
) else (
    echo Nao foi possivel confirmar a resposta automatica em 25s.
    echo Tente abrir manualmente: http://localhost:5173
    start "" "http://localhost:5173"
)

echo.
echo Para encerrar os servidores depois, execute Parar-ICE-ERP.bat.
timeout /t 3 >nul
endlocal
