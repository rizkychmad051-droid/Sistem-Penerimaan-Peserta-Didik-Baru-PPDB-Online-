@echo off
title Server & Web PPDB Online (Node.js + SQLite)
cd /d "%~dp0"
echo ========================================================
echo   Menjalankan Server Backend + Database SQLite + Web PPDB
echo   URL : http://localhost:8080
echo ========================================================
echo.
node --no-warnings server.js --open
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Gagal menjalankan server. Pastikan Node.js terpasang.
    pause
)
