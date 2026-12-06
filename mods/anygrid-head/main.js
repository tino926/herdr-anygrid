// The header of one grid cell — the cell's whole control surface:
//   always   status, the program's icon, the name, the folder, and a ▾ that
//            opens the cell's swap menu (every terminal on every machine);
//   hover    split this cell down or right (a new empty sibling), zoom, and
//            close it (its neighbour takes the space);
//   alone    when the cell is an empty slot, the whole block is this bar over
//            a dashed empty body — one click into the swap menu.
// The bar shows a 2px accent line under it when the keyboard is in this cell.
//
// Props from the layout file: { "terminal": "t7", "cell": "col-t7" },
// { "active": true, "cell": "col-active" } or { "empty": true, "cell": "col-empty" }.
// The split and close buttons focus this cell's pane and then send the
// grid-picker command, which aims at the focused cell; the ▾ and the empty
// body open the grid-picker's menu overlay for this cell's index, counted in
// reading order out of the layout's "columns" node.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { panes, props, run, theme, home, spaces, terminals, layout, focused, openOverlay, shared } from "herdr";

const ROW = "columns";
const STACK = "grids";

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

// A cell: an empty slot is a bare grid-head block; a terminal or the own tab
// is a column of two blocks, its grid-head over its terminal or tab. (The
// same rule the grid-picker's columns.js applies; kept local, since a mod
// cannot import another mod's modules.)
function isCell(n) {
  if (!n || typeof n !== "object") return false;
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
  // Legacy cell: header over terminal/tab (kept readable so older files
  // still agree with grid-picker's columns.js on cell count).
  if (kids.length === 1) {
    const pr = kids[0].content?.props;
    return Boolean(pr?.terminal) || Boolean(pr?.active) || Boolean(pr?.empty);
  }
  return kids.length === 2;
}

function findById(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = findById(c, id);
    if (f) return f;
  }
  return null;
}

// The node this header's cells are counted from: in the old one-file
// layouts, the "columns" row; in the stacked layout, the grid child that
// holds this header — a header renders in its own grid, which is the one
// shown when its row is live.
function columnsNode(pr) {
  const stack = findById(layout(), STACK);
  if (stack) {
    for (const c of stack.children ?? []) {
      if (pr?.cell && findById(c, pr.cell)) return c;
    }
    return stack.children?.[0] ?? null;
  }
  return findById(layout(), ROW);
}

// This cell's index among the grid's cells, in reading order.
function myIndex() {
  const pr = props() ?? {};
  const row = columnsNode(pr);
  if (!row || !pr.cell) return 0;
  let idx = 0;
  const walk = (n) => {
    for (const c of n.children ?? []) {
      if (isCell(c)) {
        if (c.id === pr.cell) return idx;
        idx++;
      } else {
        const f = walk(c);
        if (f != null) return f;
      }
    }
    return null;
  };
  return walk(row) ?? 0;
}

// The grid's cells as specs, for the "who has the keyboard" rule.
function cellSpecs() {
  const row = columnsNode(props() ?? {});
  const out = [];
  if (!row) return out;
  const walk = (n) => {
    for (const c of n.children ?? []) {
      if (isCell(c)) {
        const pr = c.type === "block" ? c.content?.props : c.children?.[0]?.content?.props;
        const content = c.type === "block" ? c.content ?? {} : {};
        if (pr?.empty || pr?.dead) out.push({ empty: true });
        else if (pr?.active || content.tab === "active") out.push({ active: true });
        else out.push({ terminal: String(pr?.terminal ?? content.terminal ?? "?") });
      } else walk(c);
    }
  };
  walk(row);
  return out;
}

// The model pane this header names: the terminal's, or — for the window's own
// tab — a pane of the active tab (the one with the keyboard, else the first).
function me() {
  const pr = props() ?? {};
  if (pr.terminal) {
    const list = panes().filter((p) => p.terminal === pr.terminal);
    return list.find((p) => p.focused) ?? list[0];
  }
  if (pr.active) {
    const tab = spaces().find((s) => s.active)?.tabs?.find((t) => t.active);
    if (!tab) return null;
    const list = panes().filter((p) => p.tab === tab.id);
    return list.find((p) => p.focused) ?? list[0];
  }
  return null;
}

export default class GridHead extends View {
  init() { this.hovered = false; }

  openMenu() {
    openOverlay({ mod: "anygrid-picker", kind: "dialog", props: { role: "menu", index: myIndex() }, width: 560, height: 440 });
  }

  // Focus this cell's pane, then the grid-picker command that aims at the
  // focused cell. (Mod commands travel as bare names, so the pane's focus is
  // the target.)
  gridCommand(command) {
    const p = me();
    if (p) run("pane.focus", { pane: p.pane });
    run(command);
  }

  button(t, id, name, tip, onClick) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick();
      })
      .tooltip(tip)
      .child(svg(`mods/pane/${name}.svg`).size(14));
  }

  empty(t) {
    const pr = props() ?? {};
    const hint = pr.was ? `was ${pr.was} — click to pick a terminal` : "empty — click to pick a terminal";
    return v_flex()
      .id(`grid-cell-empty-${pr.cell ?? ""}`)
      .size_full()
      .bg(t.surface)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.openMenu())
      .when(!pr.headless, (el) => el.child(
        h_flex()
          .flex_none()
          .h(30)
          .px(10)
          .gap(8)
          .items_center()
          .bg(t.chrome)
          .border_b(1)
          .border_color(t.border)
          .child(div().text_size(12).font_medium().text_color(t.muted).child("＋ Pick a terminal")),
      ))
      .child(
        div()
          .flex_1()
          .min_h(0)
          .p(10)
          .child(
            div()
              .size_full()
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .flex()
              .items_center()
              .justify_center()
              .text_size(11)
              .text_color(t.dim)
              .child(hint),
          ),
      );
  }

  render(cx) {
    const t = theme();
    const pr = props() ?? {};
    if (pr.empty || pr.dead) return this.empty(t);
    if (pr.line) {
      const f = focused();
      const target = f?.terminal ?? f?.agent ?? null;
      const specs = cellSpecs();
      const hasActiveCell = specs.some((s) => s.active);
      const inTabBlock = Boolean(f?.pane) && hasActiveCell;
      const onKey = inTabBlock
        ? Boolean(pr.active)
        : (pr.active
            ? !specs.some((s) => !s.empty && !s.active && s.terminal === target)
            : Boolean(target) && pr.terminal === target);
      let locked = false;
      try {
        const raw = shared("anygrid.locks");
        const locks = typeof raw === "string" ? JSON.parse(raw) : (raw && typeof raw === "object" ? raw : null);
        if (locks && pr.cell) {
          locked = Boolean(locks[pr.cell]);
        }
      } catch {}
      const bg = onKey ? t.accent : locked ? `${t.accent}44` : "#00000000";
      return div()
        .id(`grid-line-${pr.cell ?? pr.terminal ?? "active"}`)
        .size_full()
        .bg(bg);
    }
    const p = me();
    if (!p) {
      // The cell's terminal has no pane behind it (closed, in no tab): the
      // bar becomes the pick surface for a replacement, and names what was
      // there, so the cell reads as fillable, not dead.
      return h_flex()
        .id(`grid-head-${pr.terminal ?? "active"}`)
        .size_full()
        .px(10)
        .gap(8)
        .items_center()
        .bg(t.chrome)
        .border_b(1)
        .border_color(t.border)
        .text_size(12)
        .cursor_pointer()
        .on_click(() => this.openMenu())
        .child(div().text_size(12).font_medium().text_color(t.muted).child("＋ Pick a terminal"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`was ${pr.terminal ?? "this tab"}`));
    }
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const pic = icon(p.program, 14, t.dim);
    const st = p.status;
    const pane = p.pane;
    // The cell with the keyboard: a terminal cell's when the focus is on it
    // (or its agent); the own tab's when no terminal cell owns that agent.
    const f = focused();
    const target = f?.terminal ?? f?.agent ?? null;
    const onKey = pr.active
      ? !cellSpecs().some((s) => !s.empty && !s.active && s.terminal === target)
      : Boolean(target) && pr.terminal === target;
    const gone = !pr.active && !terminals().some((x) => x.address === pr.terminal);

    return h_flex()
      .id(`grid-head-${pr.terminal ?? "active"}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(onKey ? t.raised : t.chrome)
      .border_b(onKey ? 2 : 1)
      .border_color(onKey ? t.accent : t.border)
      .text_size(12)
      .cursor_pointer()
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(gone ? t.blocked : onKey ? t.accent : t.foreground).child(name))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(folder(p.cwd)))
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      .child(
        div()
          .id(`gh-menu-${pr.cell ?? pr.terminal ?? "active"}`)
          .flex_none()
          .px(6)
          .rounded(3)
          .text_size(11)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.openMenu();
          })
          .tooltip("Switch this cell — every terminal on every machine")
          .child("▾"),
      )
      .when(this.hovered, el => el
        .child(this.button(t, `gh-d-${pane}`, "split-down", "Split this cell top and bottom (ctrl-shift-d)", () => this.gridCommand("anygrid-picker.split-down")))
        .child(this.button(t, `gh-r-${pane}`, "split-right", "Split this cell left and right (ctrl-shift-r)", () => this.gridCommand("anygrid-picker.split-right")))
        .child(this.button(t, `gh-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "Zoom this cell", () => run("pane.zoom", { pane })))
        .child(this.button(t, `gh-x-${pane}`, "close", "Close this cell — its neighbour takes the space (ctrl-shift-x)", () => this.gridCommand("anygrid-picker.remove"))));
  }
}
