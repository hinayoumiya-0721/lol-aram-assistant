@echo off
chcp 65001 >nul
title LoL ARAM Assistant (http://127.0.0.1:3456)
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0"

echo [LoL ARAM 戰術輔助] 正在啟動本機伺服器...
echo 關閉此視窗即可停止服務。
echo.

start "" http://127.0.0.1:3456
node backend\dist\index.js
pause
