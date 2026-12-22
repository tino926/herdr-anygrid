# herdr-anygrid (AnyGrid)

**English** | [繁體中文](README.zh-TW.md)

**Any pane, any machine, any space — one shared bar.**

A custom layout and 4-mod suite for [Herdr](https://herdr.dev) (0.1.20+) that turns Herdr's single-Space / single-machine tabs into cross-machine, cross-Space **Super Tabs (Grids)** while reclaiming vertical terminal space with a single shared 28px top bar.

![AnyGrid](preview.png)

## Highlights

- **Cross-machine, cross-Space Grids**: Break single-Space / single-machine tab limits — arrange local and remote (`SSH` / `hc`) terminals and AI coding agents in arbitrary nested horizontal/vertical splits.
- **Single shared 28px top bar**: Maximizes terminal viewport height with one 28px strip (program icon, name, folder, git branch, live agent status, split/zoom/close, `Files`/`Changes` panel toggles) and a crisp 2px per-cell top focus line (drag-safe).
- **Multiple switchable Grids**: Create `g1`, `g2`, … from the sidebar (`+ NEW GRID`), remove a grid on hover (`✕`) without killing underlying terminals, and switch grids instantly via sidebar clicks or keyboard (`Ctrl+1`…`Ctrl+9`, `Ctrl+Tab` / `Ctrl+Shift+Tab`).
- **Click-sidebar-to-swap & Per-cell Lock (`🔒` / `🔓`)**: Click any agent in the left sidebar to load it into the focused unlocked cell (or focus it if already visible). Lock anchor cells (`🔒`) to protect them — sidebar clicks automatically route to another unlocked cell, falling back to `single` view only when all cells are locked.
- **Independent per-cell history (`< >` & mouse side buttons)**: Every cell slot (including `THIS TAB`) remembers the terminals/agents it displayed; click `<` / `>` or press your mouse Back/Forward side buttons to flip the focused cell in place.
- **Configurable Agents sidebar (`anygrid-agents`)**: Switch between Flat (by status / fixed order) and Grouped (by status / by Space) views, keep pinned agents on top, toggle compact row fields (secondary name, machine, age), and toggle session-name-first labels.
- **Resilient & power-aware**: Exited terminals auto-convert into clickable empty slots; background watchers throttle when the window is hidden; integrates natively with `Settings › Look` (`space_marks`, `sidebar_button`, `helpers`, `sheet_frame`).

## Installation

### Option 1: Ask your Herdr agent (Recommended)

Paste this into any agent inside Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/tino926/herdr-anygrid
```

### Option 2: Manual install

1. Copy `layouts/anygrid.json` to `~/.config/herdr-app/layouts/anygrid.json`.
2. Copy all four mods (`anygrid-picker`, `anygrid-head`, `anygrid-nav`, `anygrid-agents`) to `~/.config/herdr-app/mods/`.
3. Merge the `layout:anygrid` entries from `keys.json` into `~/.config/herdr-app/keys.json`.
4. Press `Ctrl+Shift+L` to switch to `anygrid` (or run `herdr-app do layout.switch '{"name":"anygrid"}'`).

## Shortcuts (`layout:anygrid`)

Scoped strictly to `layout:anygrid` (leaving global shortcuts untouched outside AnyGrid):

| Shortcut | Command | Action |
| --- | --- | --- |
| `Ctrl+1` … `Ctrl+9` | `anygrid-picker.grid:1..9` | Switch to the 1st–9th grid (sidebar order, `single` excluded) |
| `Ctrl+Tab` | `anygrid-picker.grid-next` | Next grid (wraps) |
| `Ctrl+Shift+Tab` | `anygrid-picker.grid-prev` | Previous grid (wraps) |
| `Ctrl+Shift+G` | `anygrid-picker.dialog` | Open batch terminal picker dialog |
| `Ctrl+Shift+D` / `Ctrl+Shift+R` | `anygrid-picker.split-down` / `split-right` | Split focused cell down / right |
| `Ctrl+Shift+X` | `anygrid-picker.remove` | Close focused cell |
| `Ctrl+Shift+M` | `anygrid-picker.menu` | Open single-cell replacement menu |

### Command Palette (`Ctrl+Shift+P`)

`Pick terminals` · `Switch focused cell` · `Add new grid` · `Next grid` · `Previous grid` · `Back to main` · `Split cell down` · `Split cell right` · `Close focused cell` · `Previous terminal in cell` · `Next terminal in cell` · `Toggle cell lock`

## Repository Structure

```text
layouts/
  anygrid.json           # Clean AnyGrid layout template
mods/
  anygrid-picker/        # 28px shared top bar (strip.js), batch picker (dialog.js),
                         # split/grid mutations (columns.js), lock/unlock icons
  anygrid-head/          # 2px drag-safe per-cell focus accent line & empty-slot picker
  anygrid-nav/           # Sidebar Grids section (g1, g2, ..., + NEW GRID) & rail icon
  anygrid-agents/        # Configurable Agents sidebar (flat/grouped, pin, compact toggles)
keys.json                # Scoped layout:anygrid keybindings
RECIPE.md                # Technical spec for AI agents & herdr.dev/layouts
sync.ps1                 # Windows dev sync helper (pull / deploy / deploy -IncludeLayout / status)
preview.png
LICENSE                  # MIT
```

## License

[MIT](LICENSE)
