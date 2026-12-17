@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo ==================================================
echo   ICE ERP - Configuracao Inicial (Novo Computador)
echo ==================================================
echo.

:: 1. Verificar Python
where python >nul 2>&1
if errorlevel 1 (
    echo [ERRO] Python nao encontrado no PATH.
    echo Instale o Python 3.12+ em python.org ^(marque "Add Python to PATH"^) e tente novamente.
    pause
    exit /b 1
)

:: 2. Verificar Node.js
set "NODE_OK=0"
where node >nul 2>&1 && set "NODE_OK=1"
if exist "%USERPROFILE%\Documents\node-v26.15.0-win-x64\node-v26.15.0-win-x64\node.exe" set "NODE_OK=1"
if "%NODE_OK%"=="0" (
    echo [ERRO] Node.js nao encontrado no PATH.
    echo Instale o Node.js LTS em nodejs.org e tente novamente.
    pause
    exit /b 1
)

:: 3. Criar venv e instalar dependencias do backend
if not exist "%ROOT%\backend\.venv\Scripts\python.exe" (
    echo [1/4] Criando ambiente virtual Python ^(backend\.venv^)...
    python -m venv "%ROOT%\backend\.venv"
    if errorlevel 1 (
        echo [ERRO] Falha ao criar backend\.venv.
        pause
        exit /b 1
    )
)

echo [2/4] Instalando dependencias do backend...
"%ROOT%\backend\.venv\Scripts\pip.exe" install -r "%ROOT%\backend\requirements.txt"
if errorlevel 1 (
    echo [ERRO] Falha ao instalar pacotes Python.
    pause
    exit /b 1
)

:: 4. Instalar dependencias do frontend
echo [3/4] Instalando dependencias do frontend...
pushd "%ROOT%\frontend"
call npm.cmd install
if errorlevel 1 (
    popd
    echo [ERRO] Falha ao instalar pacotes Node.
    pause
    exit /b 1
)
popd

:: 5. Configurar .env e banco local
if not exist "%ROOT%\backend\.env" (
    copy /Y "%ROOT%\backend\.env.example" "%ROOT%\backend\.env" >nul
)

echo [4/4] Aplicando migracoes do banco...
pushd "%ROOT%\backend"
".venv\Scripts\alembic.exe" upgrade head
if errorlevel 1 (
    popd
    echo [ERRO] Falha ao aplicar migracoes.
    pause
    exit /b 1
)
popd

echo.
echo Configuracao concluida! Iniciando o sistema...
call "%ROOT%\Iniciar-ICE-ERP.bat"
endlocal
