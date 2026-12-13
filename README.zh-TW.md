# herdr-anygrid (AnyGrid)

[English](README.md) | **繁體中文**

**任意格位、任意機器、任意 Space —— 共用單一頂部工具列。**

專為 [Herdr](https://herdr.dev) 打造的客製化版面與 Mod 套件，讓你自由將**不同機器與不同 Space** 的終端機與 AI coding agents 並排在任意巢狀分割中，支援多組可切換的 Grid、每格獨立的前進/返回歷史紀錄，以及精簡的 28px 共用頂部列。

![AnyGrid](preview.png)

## 主要功能

- **跨機器與跨 Space 自由分格**：打破單一機器／單一 Space 分頁限制，將本機與遠端機器（SSH / `hc`）的 agent 自由水平或垂直巢狀並排。
- **單一共用頂部工具列**：最大化垂直空間，只保留一條 28px 共用頂部列（程式圖示、名稱、路徑、Git 分支、狀態、分割／放大／關閉、`Files`/`Changes` 面板開關），搭配每格精簡的 2px 頂部焦點線。
- **點左側欄即時換格 & 單格鎖定（`🔒`/`🔓`）**：點擊左側欄任一 agent，直接載入目前聚焦且未鎖定的格子（若已在畫面上則直接跳焦點）。把重要參考格上鎖（`🔒`）保護後，點左側欄會自動導向其他未鎖定格位。
- **每格獨立的前進／返回歷史（`< >` 與滑鼠側鍵）**：每個格位（包含 `THIS TAB`）都會記住曾經顯示過的終端機／agent；點擊 `<` / `>` 或直接按滑鼠側邊前後鍵，即可原地切換該格的歷史對象。
- **多組可切換 Grid**：從左側欄 `+ NEW GRID` 新增 `g1`、`g2`…，游標移上按 `✕` 即可移除。
- **可自訂的 Agents 側欄（`anygrid-agents`）**：右上角選單即時切換不分欄（依狀態／固定順序）或分欄（依狀態／依 Space）、釘選項目永遠置頂，並可切換「Session 名稱優先顯示」（如 `yolov5_train_gpu3 · yolov5_202309...`）。
- **原生整合 Herdr 0.1.20+**：沿用 `sheet-side` 側欄、支援 `Settings › Look` 版面選項（`space_marks`、`sidebar_button`、`helpers`、`sheet_frame`）、可收合 `Files`/`Changes` 面板、分隔線 hover/active 高亮與 Command Palette 快捷指令。

## 安裝方式

### 方式 1：直接請 Herdr 裡的 Agent 安裝（推薦）

在 Herdr 任一 agent 貼上這句話：

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/tino926/herdr-anygrid
```

### 方式 2：手動安裝

1. 將 `layouts/anygrid.json` 複製到 `~/.config/herdr-app/layouts/anygrid.json`。
2. 將 `mods/anygrid-picker`、`mods/anygrid-head`、`mods/anygrid-nav`、`mods/anygrid-agents` 複製到 `~/.config/herdr-app/mods/`。
3. （選用）將 `keys.json` 合併至 `~/.config/herdr-app/keys.json`。
4. 按 `Ctrl+Shift+L` 切換版面（或執行 `herdr-app do layout.switch '{"name":"anygrid"}'`）。

## 專案結構

- `layouts/anygrid.json` — `AnyGrid` 版面範本。
- `mods/anygrid-picker/` — 頂部共用列（`strip.js`）、批次選格視窗（`dialog.js`）、單格替換選單與分割樹操作（`columns.js`）。
- `mods/anygrid-head/` — 每格頂部 2px 焦點高亮相與空格選擇器。
- `mods/anygrid-nav/` — 左側欄 `Grids` 區塊（切換、新增、移除 Grid）。
- `mods/anygrid-agents/` — 左側欄可自訂 `Agents` 清單（不分欄／分欄、釘選置頂、Session 名稱優先開關）。
- `keys.json` — 推薦的 `layout:anygrid` 快捷鍵設定。
- `RECIPE.md` — 供 AI agent 與 `herdr.dev/layouts` 參考的完整規格。
- `sync.ps1` — Windows 開發同步腳本（`pull` / `deploy` / `deploy -IncludeLayout` / `status`）。

## 授權

[MIT](LICENSE)
