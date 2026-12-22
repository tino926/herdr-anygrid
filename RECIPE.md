# AnyGrid

Any pane, any machine, any space — one shared bar. A Herdr (0.1.20+) layout and 4-mod suite that turns single-Space / single-machine tabs into cross-machine, cross-Space **Super Tabs (Grids)** with arbitrary nested splits, per-cell Back/Forward history, and a single shared 28px top bar.

![AnyGrid](preview.png)

## What you see

- **Left sidebar (`200px`, horizontally resizable `44..480px`)**: Herdr's native `sheet-side` (`top` search bar + fold/hide button, `spaces`, `foot` machine switcher + settings), customizable **Agents** list (`anygrid-agents` with Flat/Grouped views, pinned-first, compact row toggles for secondary name/machine/age, and session-name-first toggle), plus a stacked **Grids** section (`anygrid-nav`) showing `g1`, `g2`, … and `+ NEW GRID`.
- **Top shared bar (`28px`, `window_drag: true`)**:
  - Left: sidebar restore button (when hidden), per-cell `<` / `>` history buttons (`chevron-left` / `chevron-right`), active cell program icon, name, folder, git branch (`branch.svg`), and agent status (`working` spinner, `Needs you` badge, `done` dot).
  - Right: `▾` cell swap menu, per-cell Lock/Unlock button (`lock.svg` / `unlock.svg`), split-down, split-right, zoom, close, `Files` / `Changes` panel toggles, and native Windows/Linux window buttons (`window().buttons`).
- **Workspace**:
  - Stacked `grids` node holding any number of named grids (`g1`, `g2`, …) plus a `single` view (`tab: "active"` with `veil: 0.15` and accent focus border).
  - Each live cell is a column of a **2px drag-safe top focus accent bar** (`anygrid-head` with `line: true`, solid `accent` when focused, dimmed `${accent}44` when locked & unfocused, transparent when unlocked & unfocused) over its `terminal` or `tab: "active"` block. Empty or dead-converted cells render as a headless clickable dashed slot.
  - All split dividers are `1px` `border` with `hover: "accent"` and `active: "accent"`.
  - Collapsible right `panel` (`368px`, hidden by default) hosting bare `files` and `changes` mods.
- **Settings › Look options**: `space_marks` (Color / Letter), `sidebar_button` (Fold to rail / Hide), `helpers` (Show / Folded), and `sheet_frame` (toggle rounded 11px sheet corners + outer margins).

## How it behaves

- **Cross-machine cell composition**: Click `▾` or an empty slot to swap that cell in place to `THIS TAB` or any live terminal on any machine (`t2`, `gpu3/t5`, `server/t1`). Split any cell down or right (`ctrl-shift-d` / `ctrl-shift-r`) to build nested layouts.
- **Multi-grid switching & non-destructive removal**: Switch grids from the sidebar (`g1`, `g2`, …) or via keyboard (`ctrl-1`…`ctrl-9`, `ctrl-tab`, `ctrl-shift-tab`). Grid switching follows sidebar order (excluding `single`), clears `anygrid.collapsed` when leaving `single`, updates `localStorage["anygrid.last-grid"]`, and silently no-ops on out-of-range or current-grid indices. Hovering and clicking `✕` removes only the grid arrangement — underlying terminal sessions keep running in their Spaces.
- **Click-sidebar-to-swap & Per-cell Lock**: Clicking an agent in the sidebar focuses it if already in the grid; otherwise swaps it into the focused unlocked cell (or an unlocked `THIS TAB` cell keeps following it). Locked cells (`🔒`, stored by stable cell ID in `localStorage` + `shared("anygrid.locks")`) are protected — sidebar clicks route to another unlocked cell, and only fall back to `single` (`← g1` restore chip) when every cell in the grid is locked.
- **Per-cell Back/Forward history**: Each cell slot (keyed by unique cell ID, plus `single#0`, including `THIS TAB` cells) tracks up to 30 previous terminals in `localStorage`. Clicking `<` / `>` or pressing the mouse's `back`/`forward` side buttons (`on_window_mouse_up`) swaps only the focused cell in place, skipping exited terminals.
- **Dead cell self-healing**: When a terminal in a grid exits, its cell automatically converts to a clickable empty slot remembering `was <address>`.
- **Power-friendly polling**: Background watchers throttle/pause when `window()?.visible === false` and exit immediately during `herdr-app check` (`checking()`).

## Built from

- **Layout**: `layouts/anygrid.json` (`root` row → `sidebar` + `work` column → `anygrid-strip` + `work-body` row → `sheet-left-margin` + `sheet` row [`grids` stack, `panel` column] + `work-right-margin` + `work-bottom-margin`).
- **Mods**:
  - `mods/anygrid-picker/` (`main.js`, `strip.js`, `dialog.js`, `columns.js`, `mod.json`, `lock.svg`, `unlock.svg`) — top shared bar (`role: "strip"`), bulk column picker (`role: "dialog"`), per-cell swap menu (`role: "menu"`), layout JSON & grid-switching mutations, and command palette entries (`Pick terminals`, `Switch focused cell`, `Add new grid`, `Next grid`, `Previous grid`, `Back to main`, `Split cell down`, `Split cell right`, `Close focused cell`, `Previous terminal in cell`, `Next terminal in cell`, `Toggle cell lock`).
  - `mods/anygrid-head/` (`main.js`, `mod.json`) — 2px drag-safe top focus line (`line: true`) and headless clickable empty slot (`empty: true, headless: true`).
  - `mods/anygrid-nav/` (`main.js`, `mod.json`) — sidebar `Grids` list (`g1`, `g2`, …, `+ NEW GRID`) and narrow-rail icon.
  - `mods/anygrid-agents/` (`main.js`, `mod.json`) — configurable sidebar `Agents` list (Flat/Grouped views, pinned-first, compact row toggles, session-name-first toggle).
- **Shipped mods used**: `sheet-side`, `files` (`bare: true`), `changes` (`bare: true`), plus shipped icons from `mods/pane/`, `mods/workspace-chrome/`, `mods/files/`, `mods/changes/`, `mods/tabs/`.
- **Keybindings (`keys.json`, scoped to `layout:anygrid`)**:
  - `ctrl-1` … `ctrl-9` → `anygrid-picker.grid:1..9`
  - `ctrl-tab` / `ctrl-shift-tab` → `anygrid-picker.grid-next` / `anygrid-picker.grid-prev`
  - `ctrl-shift-g` (picker), `ctrl-shift-d` (split down), `ctrl-shift-r` (split right), `ctrl-shift-x` (close cell), `ctrl-shift-m` (cell menu)
- **Network / external programs**: None. Reads/writes only `layouts/anygrid.json` and `layouts/.state/anygrid.json` via Herdr's `readTextFile` / `writeTextFile`.

## Watch out

- QuickJS mods cannot import across mod folders, so `isCell()` is kept in sync between `anygrid-picker/columns.js` and `anygrid-head/main.js`.
- Herdr's `divider` property does not inherit into nested containers; `splitCell()` and `addGrid()` explicitly attach `{ width: 1, color: "border", hover: "accent", active: "accent" }` to every split container.
- Focus precedence uses `f?.terminal ?? f?.agent ?? null` so clicking a layout terminal block never highlights two cells simultaneously when `focused().terminal !== focused().agent`.
- `anygrid-picker` writes cell edits directly into `layouts/anygrid.json` after merging dragged sizes from `layouts/.state/anygrid.json`.
- Use `sync.ps1 deploy -IncludeLayout` intentionally on Windows so local `layouts/anygrid.json` customizations are not overwritten unexpectedly.

## Done when

- `herdr-app check` passes with zero errors on `mods/anygrid-picker`, `mods/anygrid-head`, `mods/anygrid-nav`, and `mods/anygrid-agents`.
- `herdr-app do layout.switch '{"name":"anygrid"}'` loads with `errors: []` in `herdr-app status` and no `layout.error`.
- Pressing `Ctrl+1`…`Ctrl+9` or `Ctrl+Tab` / `Ctrl+Shift+Tab` switches grids cleanly (including leaving `single` view).
- Splitting a cell down and right creates 1px bordered dividers with accent hover/active highlight and a 2px drag-safe top accent line only on the focused cell.
- Swapping a cell via `▾` enables `<` in the top bar and restores the previous terminal in place on click (including `THIS TAB` cells).
- Toggling `Files` and `Changes` in the top bar opens and closes the right panel without disturbing the grid.
