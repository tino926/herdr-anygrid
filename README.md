# herdr-anygrid (AnyGrid)

**English** | [繁體中文](README.zh-TW.md)

**Any pane, any machine, any space — one shared bar.**

A custom layout and mod suite for [Herdr](https://herdr.dev) that lets you freely arrange terminals and coding agents from **different machines and spaces** in arbitrary nested splits, with multiple switchable grids, per-cell Back/Forward history, and a single shared 28px top bar.

![AnyGrid](preview.png)

## Features

- **Cross-machine & cross-space grids**: Break single-machine/single-space tab split limits — place local and remote agents side by side in any nested horizontal/vertical layout.
- **Single shared active-cell bar**: Keeps vertical space maximal with one 28px top bar (program icon, name, folder, git branch, status, split/zoom/close, `Files`/`Changes` toggles) and a crisp 2px per-cell top focus line.
- **Click-sidebar-to-swap & Per-cell Lock (`🔒`/`🔓`)**: Clicking any agent in the left sidebar loads it straight into your focused unlocked cell (or focuses it if already visible). Lock anchor cells (`🔒`) to protect them — sidebar clicks automatically route to another unlocked cell, or fall back to single view only when every cell is locked.
- **Per-cell Back/Forward history (`< >` & mouse side buttons)**: Every cell slot (including `THIS TAB`) remembers the terminals/agents it displayed; click `<` / `>` or press your mouse's Back/Forward side buttons anywhere in the window to flip the focused cell in place.
- **Multiple switchable grids**: Create `g1`, `g2`, … from the sidebar (`+ NEW GRID`) and remove them on hover (`✕`).
- **Configurable Agents sidebar (`anygrid-agents`)**: Switch between Flat (by status / fixed order) and Grouped (by status / by space) views, keep pinned agents always at the top, and toggle session-name-first labels (`yolov5_train_gpu3 · yolov5_202309...`) directly from the header popup.
- **Herdr 0.1.20+ native integration**: `sheet-side` sidebar, `Settings › Look` layout options (`space_marks`, `sidebar_button`, `helpers`, `sheet_frame`), collapsible bare `Files`/`Changes` panels, `hover`/`active` accent dividers, and command palette shortcuts.

## Install

### Option 1: Ask your Herdr agent (recommended)

Paste this into any agent inside Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/tino926/herdr-anygrid
```

### Option 2: Manual install

1. Copy `layouts/anygrid.json` to `~/.config/herdr-app/layouts/anygrid.json`.
2. Copy `mods/anygrid-picker`, `mods/anygrid-head`, `mods/anygrid-nav`, and `mods/anygrid-agents` to `~/.config/herdr-app/mods/`.
3. Optionally merge `keys.json` into `~/.config/herdr-app/keys.json`.
4. Switch layouts with `Ctrl+Shift+L` (or `herdr-app do layout.switch '{"name":"anygrid"}'`).

## Structure

- `layouts/anygrid.json` — Clean template of the `AnyGrid` layout.
- `mods/anygrid-picker/` — Top shared bar (`strip.js`), bulk picker (`dialog.js`), per-cell swap menu, and split tree mutations (`columns.js`).
- `mods/anygrid-head/` — 2px per-cell top focus accent line and headless empty-slot picker.
- `mods/anygrid-nav/` — Sidebar `Grids` section for switching, adding, and removing grids.
- `mods/anygrid-agents/` — Configurable sidebar `Agents` list (flat/grouped views, pinned-first, session-name-first toggle).
- `keys.json` — Recommended `layout:anygrid` shortcuts.
- `RECIPE.md` — Full specification for agents & `herdr.dev/layouts`.
- `sync.ps1` — Windows dev helper (`pull` / `deploy` / `deploy -IncludeLayout` / `status`).

## License

[MIT](LICENSE)
