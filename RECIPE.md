# AnyGrid

Any pane, any machine, any space — one shared bar. A Herdr layout that lets you compose arbitrary nested splits of terminals and coding agents from different machines and spaces in one unified view, with multiple switchable grids, per-cell Back/Forward history, and a single shared 28px top bar.

![AnyGrid](preview.png)

## What you see

- **Left sidebar (`200px`, horizontally resizable `44..480px`)**: Herdr's native `sheet-side` (`top` search bar + fold/hide button, `spaces`, `agents` with live count, `foot` machine switcher + settings) plus a stacked **Grids** section (`anygrid-nav`) showing `g1`, `g2`, … and `+ NEW GRID`.
- **Top shared bar (`28px`, `window_drag: true`)**:
  - Left: sidebar restore button (when hidden), per-cell `<` / `>` history buttons (`chevron-left` / `chevron-right`), active cell program icon, name, folder, git branch (`branch.svg`), and agent status (`working` spinner, `Needs you` badge, `done` dot).
  - Right: `▾` cell swap menu, per-cell Lock/Unlock button (`lock.svg` / `unlock.svg`), split-down, split-right, zoom, close, `Files` / `Changes` panel toggles, and native Windows/Linux window buttons (`window().buttons`).
- **Workspace**:
  - Stacked `grids` node holding any number of named grids (`g1`, `g2`, …) plus a `single` view (`tab: "active"` with `veil: 0.15` and accent focus border).
  - Each live cell is a column of a **2px top focus accent bar** (`anygrid-head` with `line: true`, solid `accent` when focused, dimmed `${accent}44` when locked & unfocused, transparent when unlocked & unfocused) over its `terminal` or `tab: "active"` block. Empty or dead-converted cells render as a headless clickable dashed slot.
  - All split dividers are `1px` `border` with `hover: "accent"` and `active: "accent"`.
  - Collapsible right `panel` (`368px`, hidden by default) hosting bare `files` and `changes` mods.
- **Settings › Look options**: `space_marks` (Color / Letter), `sidebar_button` (Fold to rail / Hide), `helpers` (Show / Folded), and `sheet_frame` (toggle rounded 11px sheet corners + outer margins).

## How it behaves

- **Cross-machine cell composition**: Click `▾` or an empty slot to swap that cell in place to `THIS TAB` or any live terminal on any machine (`t2`, `gpu3/t5`, `server/t1`). Split any cell down or right (`ctrl-shift-d` / `ctrl-shift-r`) to build nested layouts.
- **Click-sidebar-to-swap & Per-cell Lock**: Clicking an agent in the sidebar focuses it if already in the grid; otherwise swaps it into the focused unlocked cell (or an unlocked `THIS TAB` cell keeps following it). Locked cells (`🔒`, stored by stable cell ID in `localStorage` + `shared("anygrid.locks")`) are protected — sidebar clicks route to another unlocked cell, and only fall back to `single` (`← g1` restore chip) when every cell in the grid is locked.
- **Per-cell Back/Forward history**: Each cell slot (keyed by unique cell ID, plus `single#0`, including `THIS TAB` cells) tracks up to 30 previous terminals in `localStorage`. Clicking `<` / `>` or pressing the mouse's `back`/`forward` side buttons (`on_window_mouse_up`) swaps only the focused cell in place, skipping exited terminals.
- **Dead cell self-healing**: When a terminal in a grid exits, its cell automatically converts to a clickable empty slot remembering `was <address>`.
- **Power-friendly polling**: Background watchers throttle/pause when `window()?.visible === false` and exit immediately during `herdr-app check` (`checking()`).

## Built from

- **Layout**: `layouts/anygrid.json` (`root` row → `sidebar` + `work` column → `anygrid-strip` + `work-body` row → `sheet-left-margin` + `sheet` row [`grids` stack, `panel` column] + `work-right-margin` + `work-bottom-margin`).
- **Mods**:
  - `mods/anygrid-picker/` (`main.js`, `strip.js`, `dialog.js`, `columns.js`, `mod.json`, `lock.svg`, `unlock.svg`) — top shared bar (`role: "strip"`), bulk column picker (`role: "dialog"`), per-cell swap menu (`role: "menu"`), layout JSON mutations, and command palette entries (active while `anygrid` is shown).
  - `mods/anygrid-head/` (`main.js`, `mod.json`) — 2px top focus line (`line: true`) and headless clickable empty slot (`empty: true, headless: true`).
  - `mods/anygrid-nav/` (`main.js`, `mod.json`) — sidebar `Grids` list (`g1`, `g2`, …, `+ NEW GRID`) and narrow-rail icon.
- **Shipped mods used**: `sheet-side`, `files` (`bare: true`), `changes` (`bare: true`), plus shipped icons from `mods/pane/`, `mods/workspace-chrome/`, `mods/files/`, `mods/changes/`, `mods/tabs/`.
- **Keybindings**: `keys.json` binds `ctrl-shift-g` (picker), `ctrl-shift-d` (split down), `ctrl-shift-r` (split right), `ctrl-shift-x` (close cell), and `ctrl-shift-m` (cell menu) under `layout:anygrid`.
- **Network / external programs**: None. Reads/writes only `layouts/anygrid.json` and `layouts/.state/anygrid.json` via Herdr's `readTextFile` / `writeTextFile`.

## Watch out

- QuickJS mods cannot import across mod folders, so `isCell()` is kept in sync between `anygrid-picker/columns.js` and `anygrid-head/main.js`.
- Herdr's `divider` property does not inherit into nested containers; `splitCell()` and `addGrid()` explicitly attach `{ width: 1, color: "border", hover: "accent", active: "accent" }` to every split container.
- Focus precedence uses `f?.terminal ?? f?.agent ?? null` so clicking a layout terminal block never highlights two cells simultaneously when `focused().terminal !== focused().agent`.
- `anygrid-picker` writes cell edits directly into `layouts/anygrid.json` after merging dragged sizes from `layouts/.state/anygrid.json`.

## Done when

- `herdr-app check` passes with zero errors on `mods/anygrid-picker`, `mods/anygrid-head`, and `mods/anygrid-nav`.
- `herdr-app do layout.switch '{"name":"anygrid"}'` loads with `errors: []` in `herdr-app status` and no `layout.error`.
- Splitting a cell down and right creates 1px bordered dividers with accent hover/active highlight and a 2px top accent line only on the focused cell.
- Swapping a cell via `▾` enables `<` in the top bar and restores the previous terminal in place on click (including `THIS TAB` cells).
- Toggling `Files` and `Changes` in the top bar opens and closes the right panel without disturbing the grid.
