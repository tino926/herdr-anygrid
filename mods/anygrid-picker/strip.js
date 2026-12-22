// The thin bar above the grids: the layout's name, an error when a write
// fails, "+ GRID" (a new grid in the stack) and "+ TERMINAL", the picker over
// every terminal on every machine.
//
// The grids live in one layout (layouts/grid.json) as the children of its
// "grids" stack. The strip runs in that layout; the strip block's props name
// it ({ "role": "strip", "layout": "grid" }). The same mod still serves the
// old one-file presets (grid1, grid2): their props name that file, and the
// collapse there rewrites the file's "columns" node as before.
//
// While a grid is shown, picking an agent that grid does not show — clicking
// its sidebar row, switching spaces — collapses the view to the stack's
// "single" child: that agent alone, full window. The grid's id is parked in
// shared state (the solo is asked in the menu's copy; the strip's watcher is
// the one that must see it), and the focus leaving the grid and coming back to
// one of its cells brings the grid back on its own. A cell solo (the ▾ menu's
// ⤢) parks the grid the same way, but its focus starts on the soloed cell —
// already inside the grid — so it stays until the grid's own row brings it
// back. Moving between the shown grid's own cells, and the zoom toggle, never
// collapse it. The bar stays alive in the single view
// (commands and the picker only reach shown copies) but shrinks to a 1px
// line, so the view reads as a clean full window; the grid chip's
// grid-picker.restore, and a fresh load of the layout (init), bring the
// parked grid back. The layout-nav rows keep the bar's size in step no
// matter which path changed the view.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, terminals, panes, spaces, machines, home, window, layout, layouts, checking, run, openOverlay, nextCommand, focused, shared, setShared } from "herdr";
import {
  load, save, columns, changed, failure, keyOf, setLayout, layoutName,
  parkBackup, restorePreset, restoreFromSingle, collapseToSingle,
  childHasAgent, setStripVisible, splitCell, removeCell, swapCell, rewrite,
  healDeadCells, addGrid, removeGrid, syncChild, stackMode, inSingleView,
  activeChildId, originOf, storeError, SINGLE,
  showGridAt, stepGrid,
} from "./columns.js";

const HIST_KEY = "anygrid.cell.history";
const HIST_MAX = 30;
const LOCK_KEY = "anygrid.cell.locks";
const LOCK_SHARED = "anygrid.locks";
const STACK = "grids";
const HOME_KEY = "anygrid.home";

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function paneOf(spec, allPanes) {
  if (!spec || spec.empty) return null;
  const ps = allPanes ?? panes();
  if (spec.terminal) {
    const list = ps.filter((p) => p.terminal === spec.terminal);
    return list.find((p) => p.focused) ?? list[0] ?? null;
  }
  if (spec.active) {
    const tab = spaces().find((s) => s.active)?.tabs?.find((t) => t.active);
    if (!tab) return null;
    const list = ps.filter((p) => p.tab === tab.id);
    return list.find((p) => p.focused) ?? list[0] ?? null;
  }
  return null;
}

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

function openPicker() {
  openOverlay({ mod: "anygrid-picker", kind: "dialog", props: { role: "dialog" }, width: 720, height: 560 });
}

function openCellMenu(i) {
  openOverlay({ mod: "anygrid-picker", kind: "dialog", props: { role: "menu", index: i }, width: 560, height: 440 });
}

// The layout the home command returns to: the remembered home (anygrid.home),
// else the default "main" — never this layout, and only one that exists.
function homeLayoutName() {
  let stored = null;
  try {
    stored = localStorage.getItem(HOME_KEY);
  } catch {}
  let names = [];
  try {
    names = layouts() ?? [];
  } catch {}
  const self = layoutName();
  const usable = (n) => Boolean(n) && n !== self && (names.length === 0 || names.includes(n));
  if (usable(stored)) return stored;
  if (names.includes("main") && "main" !== self) return "main";
  return names.find((n) => n !== self) ?? "main";
}

function goHome() {
  run("layout.switch", { name: homeLayoutName() });
}

// A pause for the layout to settle after a view switch (layout.select lands,
// the click state is written, this copy reloads).
async function nap(cx, ms) {
  try {
    await cx.sleep(ms);
  } catch {
    await new Promise((r) => setTimeout(r, ms));
  }
}

export default class Strip {
  init(p, cx) {
    setLayout(p?.layout);
    this.hist = this.loadHistory();
    this.locks = this.loadLocks();
    this.navLockUntil = 0;
    this.swapLockUntil = 0;
    this.lastSideNavAt = 0;
    this.navigating = false;
    this.lastCellIdx = 0;
    if (checking()) return;
    cx.spawn(async (cx) => {
      await load();
      // The shown child comes from the state file, not from load(): sync it
      // first, or a copy that starts while the single view is up never sees
      // the parked grid it should bring home.
      await syncChild();
      // A fresh load finds the view where the person left it; a parked
      // collapse comes home — the grid the single view came from restores.
      if (stackMode()) {
        if (inSingleView() && originOf()) await restoreFromSingle();
      } else {
        await restorePreset();
      }
      this.recordCells();
      cx.notify();
    });
    // The collapse watcher. Stacked layout: the focus leaving the shown
    // grid's cells collapses to the single child; while the single child is
    // shown, the focus returning to the parked grid's cells restores it.
    // Old layouts: any focus change collapses (their view is the file).
    cx.spawn(async (cx) => {
      // The first tick only records where the focus is: at startup the window
      // is still settling (no focus, then the tab's agent), and reading that
      // as a change would collapse the grid the moment the app opens.
      let last = null;
      let lastSpace = null;
      let lastTerm = null;
      let prevAgentSet = new Set();
      let agentExitSuppressUntil = 0;
      let primed = false;
      let spacePrimed = false;
      // While the single view is up: whether the focus has been outside the
      // parked grid since the view came up. Restore is a re-entry — the
      // focus leaving the grid and finding its way back to one of its cells
      // — so the view a solo asked for (the focus starts on its own cell)
      // stays, while a collapse (the focus starts on the agent it went to)
      // comes home on its own.
      let prevSingle = false;
      let sawOutside = false;
      let tick = 200;
      // The last shown child: a view switch changes it without a file write,
      // and the cached cells must follow or the menu and the picker aim at
      // the grid last seen.
      let lastChild = null;
      let lastFocusKey = null;
      let lastCellsSig = null;
      for (;;) {
        if (window()?.visible === false) {
          await cx.sleep(2000);
          continue;
        }
        await cx.sleep(tick);
        const f = focused();
        const cur = f?.agent ?? null;
        const curTerm = f?.terminal ?? null;
        const curSpace = spaces().find((s) => s.active)?.id ?? f?.space ?? null;
        const allPanes = panes();
        if (allPanes.length > 0) {
          const curAgentSet = new Set();
          for (const p of allPanes) {
            if (p.terminal && p.program?.agent) curAgentSet.add(p.terminal);
          }
          const focusedAgentExited =
            (Boolean(last) && prevAgentSet.has(last) && !curAgentSet.has(last)) ||
            (Boolean(lastTerm) && prevAgentSet.has(lastTerm) && !curAgentSet.has(lastTerm));
          if (focusedAgentExited) {
            // The focused agent just exited (returned to shell or closed):
            // Herdr's fallback focus/agent change is not a sidebar click.
            agentExitSuppressUntil = Date.now() + 1000;
          }
          prevAgentSet = curAgentSet;
        }
        const focusKey = `${curTerm ?? ""}|${cur ?? ""}|${f?.pane ?? ""}|${curSpace ?? ""}`;
        const agentChanged = primed && cur !== last;
        const spaceChanged = spacePrimed && Boolean(curSpace) && curSpace !== lastSpace;
        last = cur;
        lastTerm = curTerm;
        if (cur) primed = true;
        if (curSpace) {
          lastSpace = curSpace;
          spacePrimed = true;
        }
        const suppressExit = Date.now() < agentExitSuppressUntil;
        let selectedAddr = null;
        if (!suppressExit && spaceChanged && curSpace) {
          const sp = spaces().find((s) => s.id === curSpace);
          const tabIds = new Set((sp?.tabs ?? []).map((t) => t.id));
          const agentInSpace = Boolean(agentChanged && cur && allPanes.some((p) => p.terminal === cur && (p.space === curSpace || tabIds.has(p.tab))));
          if (agentInSpace) {
            selectedAddr = cur;
          } else {
            const tab = sp?.tabs?.find((t) => t.active) ?? sp?.tabs?.[0];
            if (tab) {
              const ps = allPanes.filter((p) => p.tab === tab.id);
              const p = ps.find((x) => x.focused) ?? ps[0];
              if (p?.terminal) selectedAddr = p.terminal;
            }
          }
        } else if (!suppressExit && agentChanged && cur) {
          selectedAddr = cur;
        }
        const focusChanged = Boolean(selectedAddr);
        const focusKeyChanged = focusKey !== lastFocusKey;
        if (focusKeyChanged) {
          lastFocusKey = focusKey;
          cx.notify();
        }
        // Sync shown child from live in-memory layout() (zero disk I/O).
        await syncChild();
        // A view switch (a grid row click, layout.select) changes the shown
        // child without a file write: refresh the cached cells so the menu
        // and the picker aim at the grid now shown, not the one last seen.
        const cid = activeChildId();
        const curNode = cid && cid !== SINGLE ? findNode(layout(), cid) : null;
        const cellsSig = curNode ? this.cellsSignature(curNode) : "";
        const gridChanged = cid !== lastChild || cellsSig !== lastCellsSig;
        if (gridChanged) {
          if (cid !== lastChild) this.lastCellIdx = 0;
          lastChild = cid;
          lastCellsSig = cellsSig;
          await load();
          cx.notify();
        }
        // Track which cell in the shown grid currently has focus, before a
        // sidebar click moves focus to an outside agent.
        if (!inSingleView() && !focusChanged) {
          const curList = columns() ?? [];
          const activeIdx = curList.findIndex((s) => s.active);
          if (f?.pane && activeIdx >= 0) {
            this.lastCellIdx = activeIdx;
          } else {
            const target = f?.terminal ?? cur ?? null;
            const hitIdx = target
              ? curList.findIndex((s) => !s.empty && !s.active && s.terminal === target)
              : -1;
            if (hitIdx >= 0) this.lastCellIdx = hitIdx;
          }
        }
        // Record per-cell terminal history only when grid or focus actually changed.
        if ((gridChanged || focusKeyChanged) && this.recordCells()) cx.notify();
        // While an explicit Back/Forward or sidebar swap is settling, keep watcher
        // baselines synced and do not trigger auto-collapse / auto-restore.
        if (Date.now() < this.navLockUntil || Date.now() < this.swapLockUntil) {
          prevSingle = inSingleView();
          sawOutside = false;
          continue;
        }
        // Auto-convert dead terminal cells in the shown grid into clickable
        // empty slots once terminals() is populated. Throttled to every 3s so
        // terminals()/machines() FFI snapshots do not run on every 200ms tick.
        const nowHeal = Date.now();
        if (!inSingleView() && nowHeal - (this.lastHealCheck ?? 0) >= 3000) {
          this.lastHealCheck = nowHeal;
          const ts = terminals();
          if (ts.length > 0) {
            const list = columns() ?? [];
            const live = new Set(ts.map((t) => t.address).filter(Boolean));
            const ms = machines() ?? [];
            const readyMachines = new Set(
              ms.filter((m) => m.name && m.layout === "ready").map((m) => m.name),
            );
            const localReady = ms.length === 0 || ms.some((m) => m.name === null && m.layout === "ready");
            const hasDead = list.some((s) => {
              if (s.empty || s.active || !s.terminal || live.has(s.terminal)) return false;
              const slash = s.terminal.indexOf("/");
              if (slash > 0) return readyMachines.has(s.terminal.slice(0, slash));
              return localReady;
            });
            if (hasDead) {
              await healDeadCells(live, readyMachines, localReady);
              cx.notify();
            }
          }
        }
        if (!stackMode()) {
          // Legacy presets collapse on a focus change; checking every tick
          // would re-collapse the moment after a restore.
          if (!focusChanged) continue;
          const list = (await load()) ?? [];
          if (list.length < 2) continue; // the single view is already shown
          await parkBackup();
          if (await save([{ active: true }])) {
            setStripVisible(false); // the single view is clean, bar and all
            cx.notify();
          }
          continue;
        }
        if (!cur && !selectedAddr) {
          // The focus is off every agent (a shell pane, the bar, a popup):
          // that is outside the grid for the re-entry, and no reason to
          // collapse the view on its own.
          if (prevSingle) sawOutside = true;
          continue;
        }
        let single = inSingleView();
        if (!single) {
          prevSingle = false;
          sawOutside = false;
          tick = 200;
          if (focusChanged) {
            const id = activeChildId();
            if (id && id !== SINGLE) {
              const list = columns() ?? [];
              const addr = selectedAddr;
              const existingIdx = list.findIndex((s) => !s.empty && !s.active && s.terminal === addr);
              const activeIdx = list.findIndex((s) => s.active);
              const activeUnlocked = activeIdx >= 0 && !this.isCellLocked(this.slotKeyOf(id, list[activeIdx], activeIdx));
              if (existingIdx >= 0) {
                this.lastCellIdx = existingIdx;
                run("pane.focus", { terminal: list[existingIdx].terminal });
              } else if (activeUnlocked) {
                // An unlocked THIS TAB cell already follows the clicked sidebar agent/space.
                this.lastCellIdx = activeIdx;
              } else {
                const prefIdx = (this.lastCellIdx >= 0 && this.lastCellIdx < list.length)
                  ? this.lastCellIdx
                  : this.focusedCell(list);
                let targetIdx = -1;
                if (prefIdx >= 0 && !list[prefIdx]?.active && !this.isCellLocked(this.slotKeyOf(id, list[prefIdx], prefIdx))) {
                  targetIdx = prefIdx;
                } else {
                  targetIdx = list.findIndex((s, i) => s.empty && !this.isCellLocked(this.slotKeyOf(id, s, i)));
                  if (targetIdx < 0) {
                    targetIdx = list.findIndex((s, i) => !s.active && !this.isCellLocked(this.slotKeyOf(id, s, i)));
                  }
                }
                if (targetIdx >= 0) {
                  if (addr) {
                    const slotKey = this.slotKeyOf(id, list[targetIdx], targetIdx);
                    this.recordCells();
                    this.swapLockUntil = Date.now() + 900;
                    const ok = await swapCell(targetIdx, { terminal: addr });
                    if (ok) {
                      this.lastCellIdx = targetIdx;
                      this.pushSlotEntry(slotKey, {
                        key: addr,
                        terminal: addr,
                        label: this.labelForTerminal(addr),
                      });
                      await nap(cx, 250);
                      run("pane.focus", { terminal: addr });
                      cx.notify();
                    }
                  }
                } else {
                  // Every cell in this grid is locked: fall back to single view.
                  await collapseToSingle();
                  cx.notify();
                }
              }
            }
          }
          continue;
        }
        // The single view is a short visit: a leave and a return can happen
        // between two ticks, so sample it closely.
        tick = 150;
        const origin = originOf();
        const inside = origin ? await childHasAgent(origin, cur, f?.terminal) : false;
        if (!prevSingle) {
          // Fresh single view: a collapse's focus is the agent it went to
          // (outside the grid); a solo's is the cell it went to (inside).
          sawOutside = !inside;
        } else if (!inside) {
          sawOutside = true;
        } else if (sawOutside) {
          // Re-entry: the focus left the grid and came back — restore.
          if (await restoreFromSingle()) {
            sawOutside = false;
            single = false;
            cx.notify();
          }
        }
        prevSingle = single;
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        await changed();
        cx.notify();
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        let name = null;
        try {
          name = await nextCommand();
          // One failing command must not kill the loop that every key and
          // button rides on: catch it, show it in the bar, keep listening.
          await this.command(name, cx);
        } catch (e) {
          try {
            storeError(String(e?.message ?? e ?? "command failed").replace(/^Error:\s*/, ""));
          } catch {}
        }
        cx.notify();
      }
    });
  }

  // The cell the keyboard is in: the one showing the focused terminal (or the
  // focused agent, when the terminal is unknown), else the own tab, else the
  // first. The split and remove commands all aim at it.
  focusedCell(list) {
    if (!list.length) return -1;
    const f = focused();
    const activeIdx = list.findIndex((s) => s.active);
    if (f?.pane && activeIdx >= 0) return activeIdx;
    if (f?.terminal) {
      const i = list.findIndex((s) => !s.empty && s.terminal === f.terminal);
      if (i >= 0) return i;
    }
    if (f?.agent) {
      const i = list.findIndex((s) => !s.empty && s.terminal === f.agent);
      if (i >= 0) return i;
    }
    if (activeIdx >= 0) return activeIdx;
    return 0;
  }

  async command(name, cx) {
    // A cell command that lands while the single view is up first brings the
    // parked grid back: the command aims at the shown grid's cells.
    if (["menu", "split-down", "split-right", "remove", "add"].includes(name)) {
      if (stackMode() && inSingleView()) {
        await restoreFromSingle();
        await nap(cx, 900);
      }
    }
    // Grid switching: the stack's order (single excluded), handled by the
    // live tree (showGrid clears a parked single view itself).
    if (name === "grid-next") return stepGrid(1);
    if (name === "grid-prev") return stepGrid(-1);
    if (typeof name === "string" && name.startsWith("grid:")) return showGridAt(name.slice("grid:".length));
    if (name === "home") return goHome();
    // Read the file, not the store: a command can arrive while this copy is
    // reloading, and the file is the one truth about what is shown.
    const list = (await load()) ?? [];
    if (name === "back") return this.navigate(-1, cx);
    if (name === "forward") return this.navigate(1, cx);
    if (name === "toggle-lock") {
      const cid = activeChildId();
      const idx = this.focusedCell(list);
      if (cid && cid !== SINGLE && idx >= 0) {
        this.toggleCellLock(this.slotKeyOf(cid, list[idx], idx));
      }
      return;
    }
    if (name === "dialog") return openPicker();
    if (name === "menu") {
      const i = this.focusedCell(list);
      if (i >= 0) return openCellMenu(i);
      return;
    }
    if (name === "split-down" || name === "split-right") {
      const i = this.focusedCell(list);
      if (i < 0) return;
      if (await splitCell(i, name === "split-down" ? "down" : "right")) setStripVisible(true);
      return;
    }
    if (name === "remove") {
      const i = this.focusedCell(list);
      if (i < 0 || list.length <= 1) return;
      const removedKey = this.slotKeyOf(activeChildId(), list[i], i);
      if (await removeCell(i)) {
        this.pruneSlotKeys([removedKey]);
        if (!stackMode()) setStripVisible(((await load()) ?? []).length > 1);
      }
      return;
    }
    if (name === "add") {
      // Split the last cell open and fill the new slot with the next
      // terminal no cell shows (an empty slot when every one does).
      const last = list.length - 1;
      if (last < 0) return;
      if (!(await splitCell(last, "right"))) return;
      const shown = new Set(list.map(keyOf).filter((k) => k !== "empty"));
      const next = terminals().find((t) => t.address && !shown.has(t.address));
      if (next) await swapCell(list.length, { terminal: next.address });
      return;
    }
    if (name === "rewrite") return rewrite(); // the canonical cell shape, re-applied
    if (name === "reload") return load();
    if (name === "restore") {
      // The grid chip, in the single view: bring the parked grid back.
      return stackMode() ? restoreFromSingle() : restorePreset();
    }
    if (name === "add-grid") return addGrid();
    if (name === "remove-grid") {
      // The id travels in the shared value the anygrid-nav row sets first.
      const id = String(shared("anygrid.remove") ?? "");
      if (id) setShared("anygrid.remove", null);
      if (!id) return false;
      this.pruneGridState(id);
      return removeGrid(id);
    }
  }

  loadLocks() {
    let locks = {};
    try {
      const raw = JSON.parse(localStorage.getItem(LOCK_KEY) ?? "null");
      if (raw && typeof raw === "object" && !Array.isArray(raw)) locks = raw;
    } catch {}
    try { setShared(LOCK_SHARED, JSON.stringify(locks)); } catch {}
    return locks;
  }

  saveLocks() {
    try { localStorage.setItem(LOCK_KEY, JSON.stringify(this.locks)); } catch {}
    try { setShared(LOCK_SHARED, JSON.stringify(this.locks)); } catch {}
  }

  slotKeyOf(cid, spec, idx) {
    if (cid === SINGLE) return "single#0";
    if (spec?.id) return String(spec.id);
    return cid && idx >= 0 ? `${cid}#${idx}` : null;
  }

  isCellLocked(slotKey) {
    if (!slotKey) return false;
    return Boolean(this.locks?.[slotKey]);
  }

  toggleCellLock(slotKey) {
    if (!slotKey) return false;
    const map = this.locks ?? (this.locks = {});
    if (map[slotKey]) delete map[slotKey];
    else map[slotKey] = true;
    this.saveLocks();
    return Boolean(map[slotKey]);
  }

  pruneSlotKeys(keys) {
    let lockChanged = false;
    let histChanged = false;
    for (const k of keys ?? []) {
      if (!k) continue;
      if (this.locks && k in this.locks) { delete this.locks[k]; lockChanged = true; }
      if (this.hist && k in this.hist) { delete this.hist[k]; histChanged = true; }
    }
    if (lockChanged) this.saveLocks();
    if (histChanged) this.saveHistory();
  }

  pruneGridState(gridId) {
    const keys = [];
    const node = findNode(layout(), gridId);
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (n.id) keys.push(String(n.id));
      for (const c of n.children ?? []) walk(c);
    };
    walk(node);
    for (const map of [this.locks, this.hist]) {
      if (!map) continue;
      for (const k of Object.keys(map)) {
        if (k.startsWith(`${gridId}#`) || k.startsWith(`${gridId}-`)) keys.push(k);
      }
    }
    this.pruneSlotKeys(keys);
  }

  cellsSignature(node) {
    const out = [];
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (n.type === "block") {
        const pr = n.content?.props;
        if (n.content?.terminal) out.push(`T:${n.content.terminal}`);
        else if (n.content?.tab === "active") out.push("A");
        else if (n.content?.mod === "anygrid-head" && (pr?.empty || pr?.dead)) out.push("E");
        return;
      }
      for (const c of n.children ?? []) walk(c);
    };
    walk(node);
    return out.join(",");
  }

  loadHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(HIST_KEY) ?? "null");
      if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
    } catch {}
    return {};
  }

  saveHistory() {
    try {
      localStorage.setItem(HIST_KEY, JSON.stringify(this.hist));
    } catch {}
  }

  labelForTerminal(term, paneObj) {
    const p = paneObj ?? panes().find((x) => x.terminal === term) ?? null;
    if (p) {
      const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || term || "Terminal";
      return term ? `${name} (${term})` : name;
    }
    return term || "Terminal";
  }

  pushSlotEntry(slotKey, entry) {
    if (!slotKey || !entry?.key) return false;
    const map = this.hist ?? (this.hist = {});
    const slot = map[slotKey] ?? (map[slotKey] = { items: [], index: -1 });
    const cur = slot.index >= 0 ? slot.items[slot.index] : null;
    if (cur && cur.key === entry.key) {
      if (cur.label !== entry.label || cur.pane !== entry.pane) {
        slot.items[slot.index] = entry;
        this.saveHistory();
      }
      return false;
    }
    slot.items = slot.items.slice(0, slot.index + 1);
    slot.items.push(entry);
    if (slot.items.length > HIST_MAX) slot.items.shift();
    slot.index = slot.items.length - 1;
    this.saveHistory();
    return true;
  }

  recordCells() {
    if (Date.now() < this.navLockUntil || Date.now() < this.swapLockUntil) return false;
    if (!stackMode()) return false;
    const cid = activeChildId();
    if (!cid) return false;
    let changedAny = false;
    if (cid === SINGLE) {
      const p = paneOf({ active: true }) ?? panes().find((x) => x.focused) ?? null;
      if (!p) return false;
      const term = p.terminal ?? null;
      const entry = {
        key: term || p.pane,
        terminal: term,
        pane: p.pane,
        space: p.space ?? null,
        tab: p.tab ?? null,
        label: this.labelForTerminal(term, p),
      };
      return this.pushSlotEntry("single#0", entry);
    }
    const list = columns() ?? [];
    for (let i = 0; i < list.length; i++) {
      const spec = list[i];
      if (!spec || spec.empty) continue;
      const slotKey = this.slotKeyOf(cid, spec, i);
      if (spec.active) {
        const p = paneOf({ active: true }) ?? panes().find((x) => x.focused) ?? null;
        if (!p) continue;
        const term = p.terminal ?? null;
        const entry = {
          key: `active:${term || p.pane}`,
          active: true,
          terminal: term,
          pane: p.pane,
          space: p.space ?? null,
          tab: p.tab ?? null,
          label: this.labelForTerminal(term, p),
        };
        if (this.pushSlotEntry(slotKey, entry)) changedAny = true;
        continue;
      }
      if (!spec.terminal) continue;
      const entry = {
        key: spec.terminal,
        terminal: spec.terminal,
        label: this.labelForTerminal(spec.terminal),
      };
      if (this.pushSlotEntry(slotKey, entry)) changedAny = true;
    }
    return changedAny;
  }

  activeSlotKey() {
    if (!stackMode()) return null;
    const cid = activeChildId();
    if (!cid) return null;
    if (cid === SINGLE) return "single#0";
    const list = columns() ?? [];
    const idx = this.focusedCell(list);
    if (idx < 0) return null;
    return this.slotKeyOf(cid, list[idx], idx);
  }

  isEntryValid(entry, single, allPanes, allTerms) {
    if (!entry) return false;
    const ts = allTerms ?? terminals();
    if (single || entry.active) {
      const ps = allPanes ?? panes();
      if (ps.some((p) => (entry.terminal && p.terminal === entry.terminal) || (entry.pane && p.pane === entry.pane))) {
        return true;
      }
      return Boolean(entry.terminal && ts.some((t) => t.address === entry.terminal));
    }
    return Boolean(entry.terminal && ts.some((t) => t.address === entry.terminal));
  }

  peekNav(dir, allPanes, allTerms) {
    const slotKey = this.activeSlotKey();
    if (!slotKey) return null;
    const slot = this.hist?.[slotKey];
    if (!slot || !slot.items?.length) return null;
    const single = slotKey === "single#0";
    let i = slot.index + dir;
    while (i >= 0 && i < slot.items.length) {
      if (this.isEntryValid(slot.items[i], single, allPanes, allTerms)) return { slotKey, index: i, entry: slot.items[i] };
      i += dir;
    }
    return null;
  }

  async navigate(dir, cx) {
    if (this.navigating) return false;
    const hit = this.peekNav(dir);
    if (!hit) return false;
    this.navigating = true;
    try {
      const slot = this.hist[hit.slotKey];
      this.navLockUntil = Date.now() + 1200;
      const target = hit.entry;
      if (hit.slotKey === "single#0") {
        slot.index = hit.index;
        this.saveHistory();
        const p = panes().find((x) => (target.terminal && x.terminal === target.terminal) || (target.pane && x.pane === target.pane));
        if (p) {
          if (p.space) run("space.select", { id: p.space });
          if (p.tab) run("tab.select", { id: p.tab });
          run("pane.focus", { pane: p.pane });
        } else if (target.terminal) {
          run("pane.focus", { terminal: target.terminal });
        }
        return true;
      }
      const list = (await load()) ?? [];
      const idx = this.focusedCell(list);
      if (idx < 0) return false;
      if (target.active) {
        if (!list[idx]?.active) {
          const swapped = await swapCell(idx, { active: true });
          if (!swapped) return false;
          if (cx) await nap(cx, 250);
        }
        slot.index = hit.index;
        this.saveHistory();
        const p = panes().find((x) => (target.terminal && x.terminal === target.terminal) || (target.pane && x.pane === target.pane));
        if (p) {
          if (p.space) run("space.select", { id: p.space });
          if (p.tab) run("tab.select", { id: p.tab });
          run("pane.focus", { pane: p.pane });
        } else if (target.terminal) {
          run("pane.focus", { terminal: target.terminal });
        }
        return true;
      }
      const ok = await swapCell(idx, { terminal: target.terminal });
      if (ok) {
        slot.index = hit.index;
        this.saveHistory();
        if (cx) await nap(cx, 250);
        run("pane.focus", { terminal: target.terminal });
      }
      return ok;
    } finally {
      this.navigating = false;
    }
  }

  headButton(c, id, name, tip, onClick) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(c.dim)
      .cursor_pointer()
      .hover((s) => s.bg(c.hover).text_color(c.text))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick();
      })
      .tooltip(tip)
      .child(svg(`mods/pane/${name}.svg`).size(14));
  }

  sharedHeader(c, allPanes, allTerms) {
    const list = columns() ?? [];
    const idx = this.focusedCell(list);
    const spec = idx >= 0 ? list[idx] : null;
    const p = paneOf(spec, allPanes);

    if (!spec || spec.empty || !p) {
      const was = spec?.was ?? (!spec?.empty && spec?.terminal ? spec.terminal : null);
      return h_flex()
        .id("grid-shared-head-empty")
        .flex_1()
        .min_w(0)
        .h_full()
        .px(10)
        .gap(8)
        .items_center()
        .text_size(12)
        .cursor_pointer()
        .on_click(() => openCellMenu(idx >= 0 ? idx : 0))
        .child(div().flex_none().font_medium().text_color(c.muted).child("＋ Pick a terminal"))
        .when(Boolean(was), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(c.dim).child(`was ${was}`)));
    }

    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const pic = icon(p.program, 14, c.dim);
    const st = p.status;
    const pane = p.pane;
    const gone = !spec.active && !(allTerms ?? terminals()).some((x) => x.address === spec.terminal);
    const focusCell = () => (spec.active ? run("pane.focus", { pane }) : run("pane.focus", { terminal: spec.terminal }));

    const cid = activeChildId();
    const slotKey = cid && cid !== SINGLE && idx >= 0 ? this.slotKeyOf(cid, spec, idx) : null;
    const locked = Boolean(slotKey && this.isCellLocked(slotKey));

    return h_flex()
      .id(`grid-shared-head-${spec.terminal ?? "active"}`)
      .flex_1()
      .min_w(0)
      .h_full()
      .px(10)
      .gap(8)
      .items_center()
      .text_size(12)
      .cursor_pointer()
      .on_click(focusCell)
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(gone ? c.blocked : c.accent).child(name))
      .child(div().flex_1().min_w(0).truncate().text_color(c.dim).child(folder(p.cwd)))
      .when(Boolean(p.branch), (el) => el.child(
        h_flex()
          .flex_none()
          .gap(4)
          .items_center()
          .max_w(150)
          .text_size(11)
          .text_color(c.muted)
          .child(svg("mods/workspace-chrome/branch.svg").size(11).flex_none())
          .child(div().min_w(0).truncate().child(p.branch)),
      ))
      .when(st === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(c.working).spin(900)))
      .when(st === "blocked", (el) => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(c.blocked + "26").text_size(10.5).font_semibold().text_color(c.blocked).child("Needs you")))
      .when(st === "done", (el) => el.child(div().size(7).flex_none().rounded(4).bg(c.done)))
      .child(
        div()
          .id("grid-shared-head-menu")
          .flex_none()
          .px(6)
          .rounded(3)
          .text_size(11)
          .text_color(c.muted)
          .cursor_pointer()
          .hover((s) => s.bg(c.hover).text_color(c.text))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            openCellMenu(idx);
          })
          .tooltip("Switch this cell — every terminal on every machine")
          .child("▾"),
      )
      .when(Boolean(slotKey), (el) => el.child(
        div()
          .id(`gh-lock-${slotKey}`)
          .p(3)
          .rounded(4)
          .when(locked, (b) => b.bg(c.accent + "24"))
          .text_color(locked ? c.accent : c.dim)
          .cursor_pointer()
          .hover((s) => s.bg(c.hover).text_color(locked ? c.accent : c.text))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.toggleCellLock(slotKey);
            cx.notify();
          })
          .tooltip(locked ? "Unlock this cell — sidebar clicks can replace it" : "Lock this cell — protect from sidebar clicks")
          .child(svg(`mods/anygrid-picker/${locked ? "lock" : "unlock"}.svg`).size(13)),
      ))
      .child(this.headButton(c, `gh-d-${pane}`, "split-down", "Split this cell top and bottom (ctrl-shift-d)", () => {
        focusCell();
        run("anygrid-picker.split-down");
      }))
      .child(this.headButton(c, `gh-r-${pane}`, "split-right", "Split this cell left and right (ctrl-shift-r)", () => {
        focusCell();
        run("anygrid-picker.split-right");
      }))
      .child(this.headButton(c, `gh-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "Zoom this cell", () => run("pane.zoom", { pane })))
      .child(this.headButton(c, `gh-x-${pane}`, "close", "Close this cell — its neighbour takes the space (ctrl-shift-x)", () => {
        focusCell();
        run("anygrid-picker.remove");
      }));
  }

  singleHeader(c, allPanes) {
    const origin = originOf();
    const ps = allPanes ?? panes();
    const p = paneOf({ active: true }, ps) ?? ps.find((x) => x.focused) ?? ps[0] ?? null;
    const name = p
      ? (p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell")
      : "Terminal";
    const pic = p ? icon(p.program, 14, c.dim) : null;
    const st = p?.status;
    const stop = (_e, cx) => cx.stop_propagation();

    return h_flex()
      .id("grid-single-head")
      .flex_1()
      .min_w(0)
      .h_full()
      .px(10)
      .gap(8)
      .items_center()
      .text_size(12)
      .when(Boolean(origin), (el) => el.child(
        div()
          .id("grid-single-back")
          .flex_none()
          .h(20)
          .px(8)
          .flex()
          .items_center()
          .rounded(3)
          .border_1()
          .border_color(c.border)
          .text_size(11)
          .text_color(c.muted)
          .cursor_pointer()
          .hover((s) => s.bg(c.hover).text_color(c.text))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            run("anygrid-picker.restore");
          })
          .tooltip(`Back to ${origin}`)
          .child(`← ${origin}`),
      ))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(c.accent).child(name))
      .when(Boolean(p?.cwd), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(c.dim).child(folder(p.cwd))))
      .when(!p?.cwd, (el) => el.child(div().flex_1()))
      .when(Boolean(p?.branch), (el) => el.child(
        h_flex()
          .flex_none()
          .gap(4)
          .items_center()
          .max_w(150)
          .text_size(11)
          .text_color(c.muted)
          .child(svg("mods/workspace-chrome/branch.svg").size(11).flex_none())
          .child(div().min_w(0).truncate().child(p.branch)),
      ))
      .when(st === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(c.working).spin(900)))
      .when(st === "blocked", (el) => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(c.blocked + "26").text_size(10.5).font_semibold().text_color(c.blocked).child("Needs you")))
      .when(st === "done", (el) => el.child(div().size(7).flex_none().rounded(4).bg(c.done)));
  }

  render(cx) {
    const u = (n) => n;
    const t = theme() ?? {};
    const c = {
      chrome: t.chrome ?? "#1b1f23",
      raised: t.raised ?? "#2a3036",
      selected: t.selected ?? "#22335a",
      border: t.border ?? "#2a3036",
      hover: t.hover ?? "#ffffff14",
      muted: t.muted ?? "#a7afb6",
      dim: t.dim ?? "#8f989f",
      text: t.foreground ?? "#e9ecee",
      accent: t.accent ?? "#4f8cff",
      working: t.working ?? "#9ece6a",
      done: t.done ?? "#9ece6a",
      blocked: t.blocked ?? "#d7332b",
    };
    const err = failure();
    const w = window();
    const root = layout();
    const sidebar = findNode(root, "sidebar");
    const panel = findNode(root, "panel");
    const panelBody = findNode(root, "panel-body");
    const activePanel = panel && !panel.hidden ? (panelBody?.active ?? null) : null;
    const togglePanel = (kind) => {
      if (activePanel === kind) {
        run("layout.hide", { id: "panel" });
      } else {
        run("layout.select", { stack: "panel-body", child: kind });
        run("layout.show", { id: "panel" });
      }
    };
    const showSidebar = () => {
      run("layout.show", { id: "sidebar" });
      if (findNode(root, "sheet-left-margin")) run("layout.hide", { id: "sheet-left-margin" });
    };
    const single = inSingleView();
    const stop = (_e, cx) => cx.stop_propagation();
    const allPanes = panes();
    const allTerms = terminals();
    const prevHit = stackMode() ? this.peekNav(-1, allPanes, allTerms) : null;
    const nextHit = stackMode() ? this.peekNav(1, allPanes, allTerms) : null;
    const navBtn = (id, iconPath, hit, dir, emptyTip) => {
      const enabled = Boolean(hit);
      const tip = enabled ? `${dir < 0 ? "Previous" : "Next"} in this cell: ${hit.entry.label}` : emptyTip;
      return div()
        .id(id)
        .w(u(22))
        .h(u(20))
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(u(4))
        .text_color(enabled ? c.muted : c.dim)
        .when(!enabled, (el) => el.opacity(0.35))
        .when(enabled, (el) => el
          .cursor_pointer()
          .hover((s) => s.bg(c.hover).text_color(c.text))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            cx.spawn(async (c2) => {
              await this.navigate(dir, c2);
              c2.notify();
            });
          }))
        .tooltip(tip)
        .child(svg(iconPath).size(13));
    };
    const panelBtn = (kind, iconPath, tip) => {
      const on = activePanel === kind;
      return div()
        .id(`grid-panel-${kind}`)
        .w(u(24))
        .h(u(20))
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(u(4))
        .when(on, (el) => el.bg(c.selected))
        .text_color(on ? c.text : c.dim)
        .cursor_pointer()
        .hover((s) => s.bg(c.hover).text_color(c.text))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          togglePanel(kind);
        })
        .tooltip(tip)
        .child(svg(iconPath).size(13));
    };
    const winBtn = (id, iconEl, tip, action, danger) =>
      div()
        .id(id)
        .w(u(26))
        .h(u(22))
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(u(4))
        .text_color(c.dim)
        .cursor_pointer()
        .hover((s) => (danger ? s.bg("#e81123").text_color("#ffffff") : s.bg(c.hover).text_color(c.text)))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          action();
        })
        .tooltip(tip)
        .child(iconEl);

    const onSideNav = (dir) => (_e, cx) => {
      if (!stackMode() || window()?.visible === false) return;
      const now = Date.now();
      if (now - (this.lastSideNavAt ?? 0) < 120) return;
      this.lastSideNavAt = now;
      cx.spawn(async (c2) => {
        if (await this.navigate(dir, c2)) c2.notify();
      });
    };

    return h_flex()
      .id("grid-strip")
      .size_full()
      .on_window_mouse_up("back", onSideNav(-1))
      .on_window_mouse_up("forward", onSideNav(1))
      .pl(u(0))
      .pr(u(6))
      .gap(u(6))
      .items_center()
      .bg(c.chrome)
      .border_b(u(1))
      .border_color(c.border)
      .when(Boolean(sidebar?.hidden), (el) => el.child(
        div()
          .id("grid-restore-sidebar")
          .ml(u(6))
          .w(u(24))
          .h(u(20))
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(u(4))
          .text_color(c.muted)
          .cursor_pointer()
          .hover((s) => s.bg(c.hover).text_color(c.text))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            showSidebar();
          })
          .tooltip("Show sidebar")
          .child(svg("mods/workspace-chrome/sidebar.svg").size(14)),
      ))
      .when(stackMode(), (el) => el
        .child(
          h_flex()
            .flex_none()
            .ml(u(sidebar?.hidden ? 2 : 6))
            .gap(u(1))
            .items_center()
            .child(navBtn("grid-nav-back", "mods/workspace-chrome/chevron-left.svg", prevHit, -1, "No previous terminal in this cell"))
            .child(navBtn("grid-nav-fwd", "mods/workspace-chrome/chevron-right.svg", nextHit, 1, "No next terminal in this cell")),
        )
        .child(div().flex_none().w(u(1)).h(u(14)).bg(c.border)))
      .child(single ? this.singleHeader(c, allPanes) : this.sharedHeader(c, allPanes, allTerms))
      .when(Boolean(err), (el) => el.child(div().flex_none().text_size(u(10)).text_color(c.blocked).child(err)))
      .when(Boolean(panel), (el) => el
        .child(div().flex_none().w(u(1)).h(u(14)).bg(c.border))
        .child(
          h_flex()
            .flex_none()
            .gap(u(2))
            .items_center()
            .child(panelBtn("files", "mods/files/file.svg", "Toggle Files panel"))
            .child(panelBtn("changes", "mods/changes/changes.svg", "Toggle Changes panel")),
        ))
      .when(Boolean(w?.buttons), (el) => el
        .child(div().flex_none().w(u(1)).h(u(14)).bg(c.border))
        .child(
          h_flex()
            .flex_none()
            .gap(u(2))
            .items_center()
            .child(winBtn("grid-win-min", w.platform === "windows" ? svg("mods/tabs/win-min.svg").size(14) : "−", "Minimize", () => run("window.minimize"), false))
            .child(winBtn("grid-win-max", w.platform === "windows" ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(14) : "□", w.maximized ? "Restore" : "Maximize", () => run("window.maximize"), false))
            .child(winBtn("grid-win-close", w.platform === "windows" ? svg("mods/tabs/win-close.svg").size(14) : svg("mods/pane/close.svg").size(12), "Close window", () => run("window.close"), true)),
        ));
  }
}
