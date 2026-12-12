@echo off
title Web PPDB SMAN 01 Nusantara (Server + Database SQLite)
cd /d "%~dp0"
echo ========================================================
echo   Sistem Informasi PPDB Online SMAN 01 Nusantara
echo   Backend Node.js + Database SQLite + Frontend Terintegrasi
echo ========================================================
echo.
echo Menjalankan server di http://localhost:8080 dan membuka browser...
echo Tekan Ctrl+C di jendela ini untuk menghentikan server.
echo.
node --no-warnings server.js --open
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Gagal menjalankan server. Pastikan Node.js terpasang.
    pause
)
