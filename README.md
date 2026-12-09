# 《英雄聯盟》ARAM / 海克斯大亂鬥即時戰術輔助

唯讀整合 Riot 本機 LCU API 與 Live Client Data API (`127.0.0.1:2999`)，選角與遊戲進行中自動查詢 OP.GG 推薦出裝、動態反制裝與海克斯增幅裝置梯度，提供 **本機 Web App（第二螢幕／手機）** 與 **Electron 遊戲內無邊框懸浮視窗** 雙模式。

> **合規聲明**：僅讀取 Riot 官方本機唯讀介面，嚴禁任何記憶體讀寫、DLL 注入、DirectX Hook 或自動化操作，完全符合 Riot 第三方開發與 Vanguard 安全規範。

---

## 快速啟動

### 方式 1：遊戲內無邊框半透明懸浮視窗（推薦）
雙擊專案目錄中的 **`start-overlay.bat`**（會自動啟動本機後端，若已有執行中的後端則自動複用）。

- **遊戲設定要求**：《英雄聯盟》影像設定需選擇 **「無邊框視窗化（Borderless）」**。
- **全域快捷鍵**：
  - `Alt + X`：顯示／隱藏懸浮視窗（採 `focusable: false` + `showInactive()` **不搶遊戲焦點**）
  - `Alt + M`：切換 **「370px 精簡側邊小窗／完整三面板大視窗」**（預設**一進入選角就會自動縮成右側小窗**，不擋選角大廳！）
  - `Alt + S`：呼出並立即聚焦海克斯搜尋列（支援空白分隔三選一即時比對，如 `靈光 雙刀 火狐`）
  - `Alt + T`：切換滑鼠點擊穿透模式（釘選在螢幕角落不擋操作）
- 可在頂部懸浮條拖曳移動、調整透明度（45%–100%），位置與大小自動記住；按右上角 `－` 隱藏至系統托盤，按電源鍵或托盤右鍵結束程式。

### 方式 2：第二螢幕／手機平板 Web App
雙擊專案目錄中的 **`start-web.bat`**，會自動啟動本機服務並開啟 `http://127.0.0.1:3456`。
點右上角手機圖示即可查看同 Wi-Fi 區網網址，在手機或平板瀏覽器同步觀看即時對局建議。

---

### 方式 3：免安裝單一 .exe（不需要安裝 Node.js）
直接執行 `release\LoL-ARAM-Assistant-<版本>-portable.exe`，可複製到任何 Windows 電腦使用。

- 快取與懸浮窗設定存放於 `%APPDATA%\LoL ARAM Assistant\data`。
- 每次啟動會先自動解壓到暫存資料夾，第一次開啟約需 10–30 秒。
- 未做程式碼簽章，首次執行若出現 SmartScreen「Windows 已保護您的電腦」，點「其他資訊 → 仍要執行」。

重新打包：

```powershell
npm run dist
```

---

## 開發與測試指令

```powershell
# 完整建置後端 + 前端 + Electron 桌面版
npm run build

# 執行後端單元與 API 整合測試
npm run test:backend

# Phase 1 終端機驗證模式
npm run mvp -- --detect
npm run mvp -- --champ 阿璃 --mode aram-mayhem --enemies DrMundo,Soraka,Nautilus --search 靈光
```
