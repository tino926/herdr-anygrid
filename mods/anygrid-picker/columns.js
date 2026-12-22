// The cells of the grid layouts, read from and written to their own files.
//
// Two shapes are served by the same code:
//
//   layouts/grid.json  (the stacked grid layout)
//     root (row)
//       sidebar  spaces, agents and the grid switch
//       work (column)
//         grid-strip  a block running this mod (props role: "strip", layout: "grid")
//         grids (stack)
//           g1, g2, ...  one grid each: its children are cells and split
//                        nodes; a split node is a row or column whose children
//                        are cells or deeper splits.
//           single       the collapse/solo view: the window's own tab, alone.
//
//   layouts/gridN.json  (the old, one-file-per-preset layouts)
//     root (row)
//       sidebar, work (column)
//         gridN-strip, then "columns": the cells, in any shape, under one node.
//
// A cell is one terminal, the window's own tab, or an empty slot:
//   - a terminal or the own tab: a column of two blocks — its grid-head
//     block (the header bar with the cell's controls) over its terminal or
//     tab block;
//   - an empty slot: one grid-head block ({ "empty": true } in its props).
//
// In the stacked layout, which grid the stack shows is click state
// (layouts/.state/grid.json, nodes.grids.active). A file "active" field would
// beat the click on that field — so this mod never writes one; the click
// wins, and rewrites of the file (split, swap, a new grid) keep the view on
// the grid the person is looking at.
//
// Collapse and solo are view switches, not file rewrites: the stack moves to
// its "single" child and the grid's id is parked in shared state; restore
// moves it back. The hidden grid keeps living in the stack — the terminals,
// their scroll and their mods — so coming back finds it exactly as it was.
// The old layouts have no stack: a collapse rewrites the "columns" node into
// the single view and parks it in localStorage (as before).
//
// The save family, aimed at the grid under the keyboard (the shown stack
// child, or the "columns" node):
//   save(list)        one row of these cells — the picker's bulk edit, so it
//                     flattens any nested splits into that row
//   swapCell(i, spec) change one cell in place (a header's ▾ pick)
//   splitCell(i, dir) split one cell, an empty sibling on the far side
//   removeCell(i)     drop one cell; its neighbour takes the space
//   rewrite()         re-emit every cell in canonical shape (heals hand edits)
//   addGrid()         a new grid in the stack, one empty slot, shown
// The split shape itself lives in the file; only save() flattens it.

import { appHome, readTextFile, writeTextFile, run, layout, shared, setShared } from "herdr";

/** The id of the node in the layout file. */
export const ROW = "columns";
/** The id of the grid stack in the stacked layout. */
export const STACK = "grids";
/** The stack's collapse/solo child. */
export const SINGLE = "single";
/** The layout file the stacked layout lives in (this mod's home). */
export const GRID_LAYOUT = "anygrid";

// The preset the strip runs in: its layout file's name comes in via the
// strip block's props ({ "role": "strip", "layout": "anygrid" }).
function store() {
  return (globalThis.__herdrAnyGrid ??= {
    columns: null, waiters: [], error: null, loaded: false,
    layout: null, childId: null, stackMode: false,
  });
}

export function setLayout(name) {
  if (name) store().layout = String(name);
}

export function layoutName() {
  return store().layout ?? "anygrid";
}

const LAYOUT = () => `${appHome()}/layouts/${layoutName()}.json`;
const STATE = () => `${appHome()}/layouts/.state/${layoutName()}.json`;

// The grid child the stack shows, and the file's shape, kept in step by
// syncChild(): prefers Herdr's live in-memory layout() tree (zero disk I/O)
// and falls back to reading the files only before the tree is ready.
export async function syncChild() {
  try {
    const liveTree = layout();
    const liveStack = findNode(liveTree, STACK);
    if (liveStack) {
      const s = store();
      s.stackMode = true;
      s.childId = liveStack.active ?? liveStack.children?.[0]?.id ?? null;
      return s.childId;
    }
    if (findNode(liveTree, ROW)) {
      const s = store();
      s.stackMode = false;
      s.childId = null;
      return null;
    }
  } catch {}
  let active = null;
  try {
    const t = await readTextFile(STATE());
    if (t) active = JSON.parse(t)?.nodes?.[STACK]?.active ?? null;
  } catch {}
  let isStack = false, fileActive = null, first = null;
  try {
    const text = await readTextFile(LAYOUT());
    if (text) {
      const stack = findNode(JSON.parse(text), STACK);
      isStack = Boolean(stack);
      if (stack) {
        fileActive = stack.active ?? null;
        first = stack.children?.[0]?.id ?? null;
      }
    }
  } catch {}
  const s = store();
  s.stackMode = isStack;
  s.childId = isStack ? (active ?? fileActive ?? first) : null;
  return s.childId;
}

export function stackMode() {
  return store().stackMode === true;
}

export function activeChildId() {
  return store().childId ?? null;
}

/** True while the stack's "single" child is the one shown. */
export function inSingleView() {
  return stackMode() && store().childId === SINGLE;
}

// --- the collapse / solo ---------------------------------------------------

// The grid the single view came from, parked in shared state: the restore
// target (the chip, and the focus returning to the grid's cells). Shared, not
// localStorage: the solo is asked in the menu's own copy, and the strip's
// watcher is the one that must see it.
const COL_KEY = "anygrid.collapsed";

export function originOf() {
  const v = shared(COL_KEY);
  return v ? String(v) : null;
}

/** Collapse: park the shown grid's id and move the stack to "single". */
export async function collapseToSingle() {
  const id = activeChildId();
  if (!id || id === SINGLE) return false;
  setShared(COL_KEY, id);
  run("layout.select", { stack: STACK, child: SINGLE });
  setStripVisible(true);
  return true;
}

/** Restore: move the stack back to the parked grid. False when none. */
export async function restoreFromSingle() {
  const origin = originOf();
  if (!origin) return false;
  setShared(COL_KEY, null);
  run("layout.select", { stack: STACK, child: origin });
  setStripVisible(true);
  return true;
}

/** True when this grid child shows the agent: one of its cells names it, or
 *  an own-tab cell — the window's tab shows whatever agent is focused. The
 *  cell's terminal id is compared too: a cell names its terminal ("t13"),
 *  while the focus reports the agent's address ("gpu3/t5"). */
export async function childHasAgent(childId, agent, terminal) {
  try {
    const liveStack = findNode(layout(), STACK);
    const liveChild = (liveStack?.children ?? []).find((c) => c.id === childId);
    if (liveChild) {
      return cellsOf(liveChild).some((s) =>
        s.active || s.terminal === agent || (Boolean(terminal) && s.terminal === terminal));
    }
  } catch {}
  try {
    const text = await readTextFile(LAYOUT());
    if (!text) return false;
    const stack = findNode(JSON.parse(text), STACK);
    const child = (stack?.children ?? []).find((c) => c.id === childId);
    if (!child) return false;
    return cellsOf(child).some((s) =>
      s.active || s.terminal === agent || (Boolean(terminal) && s.terminal === terminal));
  } catch {
    return false;
  }
}

// --- the legacy (one-file) collapse's backup -------------------------------

// A legacy collapse (clicking a sidebar agent in a gridN layout) writes the
// single view into the file and parks the preset's "columns" node — its split
// shape and its cells — in localStorage, so coming back to the preset
// restores it. layout.set would write too, but it replaces the whole tree, so
// the plain writes keep the file's other fields exactly as they were.
const BACKUP = () => `anygrid.preset.${layoutName()}`;

/** The strip block's id in the preset's layout file: "<preset>-strip". */
const stripId = () => `${layoutName()}-strip`;

/** Parks the preset's "columns" node for a legacy collapse. */
export async function parkBackup() {
  try {
    const text = await readTextFile(LAYOUT());
    if (!text) return;
    const { row } = parse(text);
    if (cellsOf(row).length > 1) localStorage.setItem(BACKUP(), JSON.stringify(row));
  } catch {}
}

/** The preset's node parked by a collapse, or null. */
export function backupOf() {
  try {
    const row = JSON.parse(localStorage.getItem(BACKUP()) ?? "null");
    if (!row || !Array.isArray(row.children)) return null;
    return cellsOf(row).length > 1 ? row : null;
  } catch {
    return null;
  }
}

export function dropBackup() {
  try { localStorage.removeItem(BACKUP()); } catch {}
}

/** If a legacy file is the single view with a parked preset, restore the
 *  preset: put its "columns" node back (split shape and cells alike),
 *  re-apply the tree with layout.set (a file write made right after a layout
 *  switch can miss the app's live reload), and bring the strip bar back to
 *  full size, which the single view shrinks to a line. */
export async function restorePreset() {
  const preset = backupOf();
  const text = await readTextFile(LAYOUT());
  if (!preset || !text) return false;
  const { tree, row } = parse(text);
  const shown = cellsOf(row);
  if (shown.length !== 1 || keyOf(shown[0]) !== "active") return false;
  const clone = JSON.parse(JSON.stringify(preset));
  clone.id = ROW;
  for (const k of Object.keys(row)) if (!(k in clone)) delete row[k];
  Object.assign(row, clone);
  await mergeStateSizes(tree);
  await writeTextFile(LAYOUT(), JSON.stringify(tree, null, 2) + "\n", text);
  const s = store();
  s.columns = cellsOf(row);
  s.error = null;
  s.loaded = true;
  wake();
  dropBackup();
  try {
    const fresh = await readTextFile(LAYOUT());
    if (fresh) run("layout.set", { layout: JSON.parse(fresh) });
    setStripVisible(true);
  } catch {}
  return true;
}

// The single view keeps the strip alive (its commands and the picker must
// still work, and commands only reach shown copies) but shrinks it to a 1px
// line, so the view reads as a clean full window; the split restores the bar.
export function setStripVisible(visible) {
  try {
    run("layout.resize", { id: stripId(), px: visible ? STRIP : 1 });
  } catch {}
}

// The split shape itself lives in the file; only save() flattens it.

// Every cell gets the same share; `min` keeps the narrowest readable.
const SIZE = { weight: 1 };
const MIN = 260;
// A cell's header bar.
const HEAD = 30;
// The strip bar's full size (the single view shrinks it to a 1px line).
const STRIP = 28;

function wake() {
  const s = store();
  const w = s.waiters;
  s.waiters = [];
  w.forEach((r) => r());
}

/** Resolves the next time the cells change. */
export function changed() {
  return new Promise((r) => store().waiters.push(r));
}

/** The cells, in reading order; null until the first load finishes. */
export function columns() {
  return store().columns;
}

/** The last failure, as text, or null. */
export function failure() {
  return store().error;
}

/** Records a failure to show in the strip bar (the command loop's catch). */
export function storeError(text) {
  const s = store();
  s.error = String(text);
}

/** What names a cell: "active" for the own tab, "empty" for a slot, else the address. */
export function keyOf(spec) {
  return spec.active ? "active" : spec.empty ? "empty" : spec.terminal;
}

/** The short name a row shows. */
export function label(spec) {
  return spec.active ? "THIS TAB" : spec.empty ? "empty" : spec.terminal;
}

export function same(a, b) {
  return a.length === b.length && a.every((x, i) => keyOf(x) === keyOf(b[i]));
}

// --- the tree -------------------------------------------------------------

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

// A cell: an empty slot is a bare grid-head block; a terminal or the own tab
// is a column of two blocks, its grid-head over its terminal or tab. Anything
// else under a grid's node is a split (a row or column of cells or deeper
// splits). A bare terminal/tab block — an older file, or a hand edit — is
// still read as a cell.
export function isCell(n) {
  if (!node0(n)) return false;
  if (n.type === "block") {
    const pr = n.content?.props;
    return (n.content?.mod === "anygrid-head" && (Boolean(pr?.empty) || Boolean(pr?.dead)))
      || Boolean(n.content?.terminal)
      || n.content?.tab === "active";
  }
  const kids = n.children ?? [];
  if (n.type !== "column"
      || !(kids[0]?.type === "block" && kids[0]?.content?.mod === "anygrid-head")) {
    return false;
  }
  // Legacy cell: the header over its terminal or tab (kept readable so older
  // files and hand edits still count consistently).
  if (kids.length === 1) {
    const pr = kids[0].content?.props;
    return Boolean(pr?.terminal) || Boolean(pr?.active) || Boolean(pr?.empty);
  }
  return kids.length === 2;
}

// A column whose only child is a grid-head block: a cell whose body was
// dropped (a hand edit, a dropped write) — not a cell, so nothing counts it.
export function isHeadOnly(n) {
  if (!node0(n)) return false;
  const kids = n.children ?? [];
  return n.type === "column" && kids.length === 1
    && kids[0]?.type === "block" && kids[0]?.content?.mod === "anygrid-head";
}

function node0(n) {
  return n && typeof n === "object";
}

/** The spec one cell is: its header block's props, or a bare block's content. */
function specOf(n) {
  const id = n.id ? String(n.id) : undefined;
  const pr = n.type === "block" ? n.content?.props : n.children?.[0]?.content?.props;
  if (pr?.empty) return pr.was ? { id, empty: true, was: String(pr.was) } : { id, empty: true };
  if (pr?.dead) return { id, empty: true, was: String(pr.terminal ?? pr.was ?? "?") };
  if (pr?.active) return { id, active: true };
  const content = n.type === "block" ? n.content ?? {} : {};
  if (content.tab === "active") return { id, active: true };
  return { id, terminal: String(pr?.terminal ?? content.terminal ?? "?") };
}

/** The cells under a node, in reading order (a split's children, in order). */
export function cellsOf(node) {
  const out = [];
  const walk = (n) => {
    for (const c of n.children ?? []) {
      if (isCell(c)) out.push(specOf(c));
      else walk(c);
    }
  };
  walk(node);
  return out;
}

function idOf(spec) {
  if (spec.active) return "col-active";
  const slug = String(spec.terminal).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `col-${slug}`;
}

function nextCellId(prefix, used) {
  let n = 1;
  let id;
  do {
    id = `${prefix}-c${n}`;
    n++;
  } while (used.has(id) || used.has(`${id}-line`) || used.has(`${id}-term`));
  used.add(id);
  used.add(`${id}-line`);
  used.add(`${id}-term`);
  return id;
}

function uniqueSplitId(base, used) {
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n++;
  }
  used.add(id);
  return id;
}

// The canonical node one cell is: headless! The shared active-cell header
// lives in the top anygrid-strip, so live cells only carry a 2px top focus
// accent line over their terminal/tab block, and empty (or dead-converted)
// slots are headless dashed-body blocks.
function cellNode(spec, explicitId) {
  const id = explicitId ?? spec.id ?? idOf(spec);
  if (spec.empty) {
    const props = { empty: true, headless: true, cell: id };
    if (spec.was) props.was = String(spec.was);
    return { id, type: "block", size: SIZE, min: MIN, content: { mod: "anygrid-head", props } };
  }
  const line = spec.active
    ? { id: `${id}-line`, type: "block", size: { px: 2 }, content: { mod: "anygrid-head", props: { line: true, active: true, cell: id } } }
    : { id: `${id}-line`, type: "block", size: { px: 2 }, content: { mod: "anygrid-head", props: { line: true, terminal: spec.terminal, cell: id } } };
  const term = spec.active
    ? { id: `${id}-term`, type: "block", size: SIZE, content: { tab: "active" } }
    : { id: `${id}-term`, type: "block", size: SIZE, content: { terminal: spec.terminal } };
  return { id, type: "column", size: SIZE, min: MIN, resizable: false, children: [line, term] };
}

// Numbered ids for empty slots, skipping ids the tree already uses.
function emptyIds(used) {
  let n = 0;
  return () => {
    let id;
    do {
      id = n ? `col-empty-${n + 1}` : "col-empty";
      n++;
    } while (used.has(id));
    used.add(id);
    return id;
  };
}

function usedIds(tree) {
  const used = new Set();
  const collect = (n) => {
    used.add(n.id);
    (n.children ?? []).forEach(collect);
  };
  collect(tree);
  return used;
}

/** Reads a layout file's text into its tree, the grid stack (stacked layout)
 *  and the row the save family aims at: the shown stack child — or the named
 *  one, when `wanted` says (the single view's commands aim at the origin
 *  grid) — or, in a one-file layout, the "columns" node. */
export function parse(text, wanted) {
  const tree = JSON.parse(text);
  const stack = findNode(tree, STACK);
  if (stack) {
    const id = wanted ?? activeChildId() ?? stack.active ?? stack.children?.[0]?.id;
    const child = (stack.children ?? []).find((c) => c.id === id) ?? stack.children?.[0];
    if (!child) throw new Error(`layouts/${layoutName()}.json stack "${STACK}" has no shown child`);
    return { tree, stack, row: child };
  }
  const row = findNode(tree, ROW);
  if (!row) throw new Error(`layouts/${layoutName()}.json has no "${ROW}" node`);
  return { tree, stack: null, row };
}

// The sizes a person dragged (the sidebar, a cell's divider) are click
// state: the app keeps them in layouts/.state/<name>.json's nodes, not in
// the file. A file rewrite — and the legacy restore's layout.set, which
// replaces the tree with the file's alone — would bring every size back to
// the file's. So before every write, the write merges those sizes into the
// tree: the file then carries them, and whatever resets the click state
// (a tree replace, a live reload) still finds them in the file. The stack's
// "active" click field is not merged: a file "active" would beat the click.
async function mergeStateSizes(tree) {
  let state = null;
  try {
    const t = await readTextFile(STATE());
    if (t) state = JSON.parse(t);
  } catch {}
  const nodes = state?.nodes;
  if (!nodes || typeof nodes !== "object") return;
  for (const [id, st] of Object.entries(nodes)) {
    if (!st || typeof st !== "object" || !("size" in st)) continue;
    const node = findNode(tree, id);
    if (!node) continue;
    // Never overwrite a 2px focus accent line's size with a dragged state size.
    if (node.type === "block" && node.content?.mod === "anygrid-head" && node.content?.props?.line) {
      node.size = { px: 2 };
      continue;
    }
    node.size = JSON.parse(JSON.stringify(st.size));
  }
}

// --- the save family ------------------------------------------------------

/** Reads the cells out of the layout file — the shown grid's, or the origin
 *  grid's when the single view is up (its commands aim at that grid). */
export async function load() {
  try {
    await syncChild();
    const text = await readTextFile(LAYOUT());
    const wanted = inSingleView() ? originOf() : undefined;
    const { row } = parse(text ?? "", wanted);
    const list = inSingleView() && !originOf() ? [] : cellsOf(row);
    const s = store();
    s.columns = list;
    s.error = null;
    s.loaded = true;
    wake();
    return list;
  } catch (e) {
    const s = store();
    s.error = `read: ${message(e)}`;
    s.loaded = true;
    wake();
    return null;
  }
}

/** The path from the row to its i-th cell, in reading order. */
function cellPath(node, i) {
  for (const c of node.children ?? []) {
    if (isCell(c)) {
      if (i === 0) return [node, c];
      i--;
    } else {
      // A split holds its own cells; descend only when the index lands in
      // them, and skip past the whole split when it lands after them.
      const n = cellsOf(c).length;
      if (i < n) {
        const f = cellPath(c, i);
        if (f) return [node, ...f];
      } else {
        i -= n;
      }
    }
  }
  return null;
}

/** Reads the file, applies fn(tree, row, stack), writes it back. fn returns
 *  false to skip this attempt (stale read) and true to write. */
async function mutate(fn) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await syncChild();
      const before = await readTextFile(LAYOUT());
      const { tree, stack, row } = parse(before ?? "");
      await mergeStateSizes(tree);
      if (fn(tree, row, stack) === false) continue;
      await writeTextFile(LAYOUT(), JSON.stringify(tree, null, 2) + "\n", before);
      const s = store();
      s.columns = cellsOf(row);
      s.error = null;
      s.loaded = true;
      wake();
      return true;
    } catch (e) {
      store().error = `write: ${message(e)}`;
    }
  }
  wake();
  return false;
}

/** Writes these cells as one row under the shown grid's node — the picker's
 *  bulk edit, so any nested splits flatten into that row. */
export async function save(list) {
  return mutate((tree, row) => {
    const used = usedIds(tree);
    const prefix = row.id || "g";
    row.children = list.map((s) => cellNode(s, nextCellId(prefix, used)));
    return true;
  });
}

/** Changes one cell in place (a header's ▾ pick); the split shape and cell id are kept. */
export async function swapCell(i, spec) {
  return mutate((tree, row) => {
    const path = cellPath(row, i);
    if (!path) return false;
    const cell = path[path.length - 1];
    const parent = path[path.length - 2];
    const used = usedIds(tree);
    // Keep the cell's own id stable so locks and per-cell history stay attached to this slot.
    let keepId = cell.id;
    let count = 0;
    const countId = (n) => {
      if (!n || typeof n !== "object") return;
      if (n.id === keepId) count++;
      for (const c of n.children ?? []) countId(c);
    };
    countId(tree);
    if (!keepId || count > 1) keepId = nextCellId(row.id || "g", used);
    const next = cellNode(spec, keepId);
    if (cell.size) next.size = JSON.parse(JSON.stringify(cell.size));
    if (cell.min != null) next.min = cell.min;
    parent.children = parent.children.map((c) => (c === cell ? next : c));
    return true;
  });
}

/** Splits one cell; the new empty cell sits on the far side — `down` stacks
 *  it under, `right` beside. The shape grows one level of nesting. */
export async function splitCell(i, dir) {
  return mutate((tree, row) => {
    const path = cellPath(row, i);
    if (!path) return false;
    const cell = path[path.length - 1];
    const parent = path[path.length - 2];
    const used = usedIds(tree);
    const newId = nextCellId(row.id || "g", used);
    const split = {
      id: uniqueSplitId(`split-${cell.id}`, used),
      type: dir === "down" ? "column" : "row",
      size: cell.size ? JSON.parse(JSON.stringify(cell.size)) : SIZE,
      divider: { width: 1, color: "border", hover: "accent", active: "accent" },
      children: [cell, cellNode({ empty: true }, newId)],
    };
    parent.children = parent.children.map((c) => (c === cell ? split : c));
    return true;
  });
}

/** Drops one cell; single-child splits unwrap, so its neighbour takes the
 *  space. A grid's node may hold one cell. */
export async function removeCell(i) {
  return mutate((_tree, row) => {
    const path = cellPath(row, i);
    if (!path) return false;
    const cell = path[path.length - 1];
    const parent = path[path.length - 2];
    if (parent.children.length <= 1) return false;
    parent.children = parent.children.filter((c) => c !== cell);
    for (let k = path.length - 2; k >= 1; k--) {
      const n = path[k];
      if (n.children.length > 1) break;
      const grand = path[k - 1];
      grand.children = grand.children.map((c) => (c === n ? n.children[0] : c));
    }
    return true;
  });
}

/** Re-emits every cell in canonical shape, the split shape untouched; heals
 *  a hand edit that dropped a header or a body, or changed a block's shape. */
export async function rewrite() {
  return mutate((tree, row) => {
    const rebuild = (n) => {
      n.children = (n.children ?? []).map((c) => {
        if (isHeadOnly(c)) {
          // A cell missing its body: re-emit it whole. A head that names
          // nothing becomes an empty slot under the same id.
          const pr = c.children?.[0]?.content?.props ?? {};
          const spec = pr.terminal
            ? { terminal: String(pr.terminal) }
            : pr.active
              ? { active: true }
              : { empty: true };
          return cellNode(spec, spec.empty ? c.id : undefined);
        }
        if (!isCell(c)) return rebuild(c);
        return cellNode(specOf(c), specOf(c).empty ? c.id : undefined);
      });
      return n;
    };
    rebuild(row);
    return true;
  });
}

/** Converts any terminal cell in the shown grid whose terminal is no longer
 *  live into a clickable empty slot (preserving its id, size, and remembering
 *  what was there). Remote terminals are only healed when their machine is
 *  reported ready in readyMachines, preventing false clears on reconnect. */
export async function healDeadCells(liveAddresses, readyMachines, localReady = true) {
  if (!liveAddresses || !liveAddresses.size) return false;
  return mutate((tree, row) => {
    let changedAny = false;
    const used = usedIds(tree);
    const walk = (n) => {
      if (!Array.isArray(n.children)) return;
      n.children = n.children.map((c) => {
        if (isCell(c)) {
          const sp = specOf(c);
          if (!sp.empty && !sp.active && sp.terminal && !liveAddresses.has(sp.terminal)) {
            const slash = sp.terminal.indexOf("/");
            if (slash > 0) {
              if (readyMachines && !readyMachines.has(sp.terminal.slice(0, slash))) return c;
            } else if (!localReady) {
              return c;
            }
            changedAny = true;
            const keepId = c.id || nextCellId(row.id || "g", used);
            const replacement = cellNode({ empty: true, was: sp.terminal }, keepId);
            if (c.size) replacement.size = JSON.parse(JSON.stringify(c.size));
            if (c.min != null) replacement.min = c.min;
            return replacement;
          }
          return c;
        }
        walk(c);
        return c;
      });
    };
    walk(row);
    return changedAny;
  });
}

// --- the grid stack's keyboard navigation ----------------------------------

const LAST_GRID_KEY = "anygrid.last-grid";

// The live stack node (Herdr's in-memory tree), or null before it is ready.
function liveStack() {
  try {
    return findNode(layout(), STACK);
  } catch {
    return null;
  }
}

/** The grid ids in sidebar order, the "single" collapse view excluded. */
export function gridIds() {
  return (liveStack()?.children ?? []).map((c) => String(c?.id ?? "")).filter((id) => id && id !== SINGLE);
}

// Which stack child shows now: the live tree first, the synced store second.
function shownGridId() {
  const stack = liveStack();
  const id = stack?.active ?? stack?.children?.[0]?.id ?? activeChildId();
  return id == null ? null : String(id);
}

/** Shows one grid of the stack. Silent no-op when the grid is missing, when
 *  it is the one already up, or for the single view. Leaving the single view
 *  clears the parked origin like a sidebar row click, and the grid is
 *  remembered as the last one shown for the narrow rail. */
export function showGrid(id) {
  if (!id || id === SINGLE) return false;
  const ids = gridIds();
  if (!ids.includes(id)) return false;
  const cur = shownGridId();
  if (cur === id) return false;
  if (cur === SINGLE) setShared(COL_KEY, null);
  try {
    localStorage.setItem(LAST_GRID_KEY, id);
  } catch {}
  run("layout.select", { stack: STACK, child: id });
  setStripVisible(true);
  return true;
}

/** Shows the grid at 1-based position n in the sidebar order. */
export function showGridAt(n) {
  const i = Number(n);
  if (!Number.isInteger(i) || i < 1) return false;
  return showGrid(gridIds()[i - 1]);
}

/** Shows the next (+1) or previous (-1) grid, wrapping. From the single view
 *  the step starts at the grid it came from. */
export function stepGrid(dir) {
  const ids = gridIds();
  if (!ids.length) return false;
  const cur = shownGridId();
  const base = cur === SINGLE ? originOf() : cur;
  let at = ids.indexOf(base ?? "");
  if (at < 0) at = dir > 0 ? -1 : 0;
  const next = ids[((at + dir) % ids.length + ids.length) % ids.length];
  return showGrid(next);
}

/** Adds a new grid to the stack — one empty slot to fill in — and shows it.
 *  The file is written without an "active" field, so the switch is the click
 *  state's, and no other grid's view is touched. */
export async function addGrid() {
  let id = null;
  const ok = await mutate((tree, _row, stack) => {
    if (!stack) return false;
    let n = 1;
    const taken = new Set((stack.children ?? []).map((c) => c.id));
    while (taken.has(`g${n}`)) n++;
    id = `g${n}`;
    const used = usedIds(tree);
    const node = {
      id,
      type: "row",
      divider: { width: 1, color: "border", hover: "accent", active: "accent" },
      children: [cellNode({ empty: true }, nextCellId(id, used))],
    };
    stack.children = [...(stack.children ?? []), node];
    return true;
  });
  if (ok && id) {
    // layout.select targets the app's in-memory tree, which gains the new
    // child only when the file's live reload lands — a fixed pause is a race,
    // so poll the live tree for the child (the file watcher's cadence varies)
    // and select it as soon as it is there.
    // Keep the whole command under ~4s: the app re-sends a mod command that
    // runs too long, and a re-sent add-grid would create a second grid. A
    // focused window picks the file up in a couple of seconds; unfocused,
    // the grid is still created (it is in the file and the sidebar row) —
    // only the view switch waits for the person to click the row.
    for (let i = 0; i < 20; i++) {
      try {
        if (findNode(layout(), id)) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    run("layout.select", { stack: STACK, child: id });
  }
  return ok;
}

/** Drops a grid from the stack (a grid row's ✕ in the sidebar). The "single"
 *  child can't go — it is the collapse view. When the shown grid is the one
 *  dropped, the stack moves to a neighbour grid first; when the parked
 *  collapse came from the dropped grid, the parking clears with it. */
export async function removeGrid(childId) {
  let text;
  try {
    text = await readTextFile(LAYOUT());
  } catch {
    text = null;
  }
  if (!text) return false;
  let tree, stack, remaining;
  let kids = [];
  try {
    tree = JSON.parse(text);
    stack = findNode(tree, STACK);
    if (!stack) return false;
    kids = stack.children ?? [];
    if (!kids.some((c) => c.id === childId) || childId === SINGLE) return false;
    remaining = kids.filter((c) => c.id !== childId);
    if (!remaining.length) return false;
    stack.children = remaining;
  } catch (e) {
    store().error = `write: ${message(e)}`;
    return false;
  }
  await mergeStateSizes(tree);
  try {
    await writeTextFile(LAYOUT(), JSON.stringify(tree, null, 2) + "\n", text);
  } catch (e) {
    store().error = `write: ${message(e)}`;
    return false;
  }
  // The parked collapse came from the dropped grid: it has nowhere to go.
  if (originOf() === childId) setShared(COL_KEY, null);
  // The view keeps its child when that one survived; a dropped shown grid
  // moves the stack to the grid before it in the stack's order, else the
  // first remaining grid, else the single view.
  const shown = activeChildId();
  if (shown !== childId) return true;
  const gridOrder = kids.filter((c) => c.id !== SINGLE).map((c) => c.id);
  const i = gridOrder.indexOf(childId);
  const grids = remaining.filter((c) => c.id !== SINGLE);
  let next = i > 0 && grids.some((c) => c.id === gridOrder[i - 1]) ? gridOrder[i - 1] : null;
  if (!next) next = grids[0]?.id ?? remaining[0]?.id;
  run("layout.select", { stack: STACK, child: next });
  return true;
}

function message(e) {
  return String(e?.message ?? e ?? "failed").replace(/^Error:\s*/, "");
}
