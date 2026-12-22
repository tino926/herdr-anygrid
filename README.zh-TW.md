# herdr-anygrid (AnyGrid)

[English](README.md) | **繁體中文**

**任意格位、任意機器、任意 Space —— 共用單一頂部工具列。**

專為 [Herdr](https://herdr.dev)（0.1.20+）打造的客製化版面與 4 個 Mod 套件。它把原本受限於單一 Space 與單一機器的「分頁（Tab）」，解放成可跨機器、跨 Space 的**超級 Tab（Grid）**，並透過單一共用 28px 頂部列最大化終端機垂直可視空間。

![AnyGrid](preview.png)

## 核心亮點

- **跨機器／跨 Space 任意巢狀分割**：打破單一 Space 的分頁限制，自由將本機與遠端機器（`SSH` / `hc`）的終端機與 AI coding agents 水平或垂直巢狀並排。
- **單一共用 28px 頂部工具列**：最大化垂直空間，整合程式圖示、名稱、路徑、Git 分支、Agent 狀態、分割／放大／關閉、`Files`/`Changes` 面板開關，搭配每格精簡的 2px 頂部焦點線（防誤拖曳）。
- **多組可切換 Grid**：從左側欄 `+ NEW GRID` 新增 `g1`、`g2`…，游標移上按 `✕` 即可移除（**不殺底層終端機**）；支援左側欄點擊與鍵盤快速切換（`Ctrl+1`…`Ctrl+9`、`Ctrl+Tab` / `Ctrl+Shift+Tab`）。
- **點左側欄即時換格 & 單格鎖定（`🔒` / `🔓`）**：點擊左側欄任一 Agent，直接載入目前聚焦且未鎖定的格子（已在畫面上則直接跳焦點）。將重要參考格上鎖（`🔒`）後，點左側欄會自動導向其他未鎖定格位，僅在全部格位皆鎖定時才退回 `single` 視圖。
- **每格獨立前進／返回歷史（`< >` 與滑鼠側鍵）**：每個格位（包含 `THIS TAB`）都會記住曾經顯示過的終端機／Agent；點擊 `<` / `>` 或直接按滑鼠側邊前後鍵，即可原地切換該格的歷史對象。
- **可自訂 Agents 側欄（`anygrid-agents`）**：右上角選單即時切換不分欄（依狀態／固定順序）或分欄（依狀態／依 Space）、釘選置頂、精簡列欄位開關（次要名稱、機器、時間）與 Session 名稱優先顯示。
- **容錯與省電整合**：終端結束後自動轉為可點擊空格不破版；視窗隱藏時自動節流輪詢；原生相容 `Settings › Look`（`space_marks`、`sidebar_button`、`helpers`、`sheet_frame`）。

## 安裝方式

### 方式 1：直接請 Herdr 內的 Agent 安裝（推薦）

在 Herdr 任一 Agent 貼上這句話：

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/tino926/herdr-anygrid
```

### 方式 2：手動安裝

1. 將 `layouts/anygrid.json` 複製到 `~/.config/herdr-app/layouts/anygrid.json`。
2. 將 4 個 Mod（`anygrid-picker`、`anygrid-head`、`anygrid-nav`、`anygrid-agents`）複製到 `~/.config/herdr-app/mods/`。
3. 將 `keys.json` 中 `layout:anygrid` 的快捷鍵合併至 `~/.config/herdr-app/keys.json`。
4. 按 `Ctrl+Shift+L` 切換版面（或執行 `herdr-app do layout.switch '{"name":"anygrid"}'`）。

## 快捷鍵（`layout:anygrid`）

採 `layout:anygrid` 專屬作用域與極簡不佔坑設計，離開 AnyGrid 即自動恢復原有全域快捷鍵：

| 快捷鍵 | 指令 | 動作 |
| --- | --- | --- |
| `Ctrl+1` … `Ctrl+9` | `anygrid-picker.grid:1..9` | 切換第 1–9 組 Grid（依左側欄順序，排除 `single`） |
| `Ctrl+Tab` | `anygrid-picker.grid-next` | 下一組 Grid（循環） |
| `Ctrl+Shift+Tab` | `anygrid-picker.grid-prev` | 上一組 Grid（循環） |
| `Ctrl+Shift+G` | `anygrid-picker.dialog` | 開啟批次選格視窗 |
| `Ctrl+Shift+D` / `Ctrl+Shift+R` | `anygrid-picker.split-down` / `split-right` | 向下／向右分割聚焦格 |
| `Ctrl+Shift+X` | `anygrid-picker.remove` | 關閉聚焦格 |
| `Ctrl+Shift+M` | `anygrid-picker.menu` | 開啟單格替換選單 |

### Command Palette（`Ctrl+Shift+P`）

`Pick terminals` · `Switch focused cell` · `Add new grid` · `Next grid` · `Previous grid` · `Back to main` · `Split cell down` · `Split cell right` · `Close focused cell` · `Previous terminal in cell` · `Next terminal in cell` · `Toggle cell lock`

## 專案結構

```text
layouts/
  anygrid.json           # AnyGrid 版面範本
mods/
  anygrid-picker/        # 28px 共用頂部列 (strip.js)、批次選格 (dialog.js)、
                         # 分割樹與 Grid 切換 (columns.js)、鎖定圖示
  anygrid-head/          # 每格 2px 防拖曳焦點線與空格選擇器
  anygrid-nav/           # 左側欄 Grids 區塊 (g1, g2, ..., + NEW GRID) 與窄 rail 圖示
  anygrid-agents/        # 可自訂 Agents 側欄（不分欄／分欄、釘選、精簡列開關）
keys.json                # layout:anygrid 專屬快捷鍵
RECIPE.md                # 供 AI Agent 與 herdr.dev/layouts 參考的完整規格
sync.ps1                 # Windows 開發同步腳本（pull / deploy / deploy -IncludeLayout / status）
preview.png
LICENSE                  # MIT
```

## 授權條款

[MIT](LICENSE)
