@echo off
chcp 65001 >nul
title GestUp - Robo Pontomais (fin.up Consultoria)
cd /d "%~dp0"

echo ====================================================================
echo   GestUp v2.0 - Robo Local Pontomais (fin.up Consultoria)
echo ====================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERRO] Node.js nao encontrado neste computador.
  echo Instale o Node.js LTS em https://nodejs.org e tente novamente.
  echo.
  pause
  exit /b 1
)

if not exist ".env" (
  echo [AVISO] Arquivo .env nao encontrado!
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo Criamos o arquivo .env a partir do modelo .env.example.
    echo Preencha suas credenciais no arquivo .env e execute rodar-ponto.bat novamente.
    notepad ".env"
  ) else (
    echo Crie o arquivo .env com PONTOMAIS_EMAIL, PONTOMAIS_SENHA, GESTUP_BASE_URL e AUTOMACAO_SECRET_KEY.
  )
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] Primeira execucao detectada: instalando dependencias...
  call npm install
  if %errorlevel% neq 0 (
    echo [ERRO] Falha ao instalar dependencias.
    pause
    exit /b 1
  )
  echo [2/2] Instalando navegador Chromium do Playwright...
  call npx playwright install chromium
  if %errorlevel% neq 0 (
    echo [ERRO] Falha ao instalar o Chromium do Playwright.
    pause
    exit /b 1
  )
)

call npx tsx index.ts
echo.
pause
