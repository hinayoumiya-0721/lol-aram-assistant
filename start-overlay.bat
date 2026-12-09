@echo off
chcp 65001 >nul
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0"

echo [LoL ARAM 戰術輔助] 正在啟動 Electron 遊戲內懸浮視窗...
echo   - Alt+X : 顯示 / 隱藏懸浮窗 (不搶遊戲焦點)
echo   - Alt+M : 精簡側邊小窗 / 完整大視窗切換 (選角自動縮到右側)
echo   - Alt+S : 立刻跳出並聚焦海克斯秒搜列
echo   - Alt+T : 切換滑鼠點擊穿透
echo   ※ 遊戲畫面請設為「無邊框 (Borderless)」
echo.

start "" "%~dp0desktop\node_modules\electron\dist\electron.exe" "%~dp0desktop\dist\main.js"
