// The "Grids" section of the sidebar, drawn in the Spaces/Agents style:
// a header plus the grid rows.
//
// In the stacked grid layout (layouts/grid.json), the rows are the children
// of the layout's "grids" stack (g1, g2, ...) plus a "+ NEW GRID" row:
//   - click a row: show that grid (layout.select — the stack's click state);
//   - click the row that is already shown: back to home (the layout the
//     person came from, remembered as home);
//   - the ✕ on a row's hover: drop that grid from the stack (its terminals
//     keep living in their spaces; only this arrangement goes);
//   - "+ NEW GRID": a new grid in the stack, one empty slot, shown.
// The single view (the grid's collapse/solo) is not a row; while it is up,
// the row of the grid it came from stays lit-dim with its "1" badge.
//
// In the old one-file layouts (grid1, grid2, ...) the rows are the preset
// layouts themselves, switched with layout.switch — as before: clicking the
// shown preset's row returns to home; clicking the row while its preset is
// collapsed to the single view restores the parked columns.
//
// The section also keeps the strip bar's size in step with the view: the
// single view shrinks it to a 1px line, the grid restores the full bar.
// This self-heals whatever path changed the view (a collapse, a hand edit,
// a start).
//
// The block sizes itself: header plus one 30px row per grid (a 1px line when
// there are no presets, one icon row in the rail).
//
// The sidebar's rail goes by its width, like the agents and spaces mods:
// narrowed, the section shows one ⊞ that opens the last grid used.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layouts, layout, shared, setShared, run, theme, readTextFile, appHome, checking, window } from "herdr";

const HOME_KEY = "anygrid.home";
const LAST_KEY = "anygrid.last-grid";
// The stacked grid layout and its stack (layouts/anygrid.json, node "grids");
// the "single" child is the collapse/solo view, the parked collapse target
// anygrid-picker parks in this shared key.
const GRID_LAYOUT = "anygrid";
const STACK = "grids";
const SINGLE = "single";
const COL_KEY = "anygrid.collapsed";
// The grid id the strip's remove-grid command drops, set by the row's ✕.
const REMOVE_SHARED = "anygrid.remove";

// The section's own height: header plus one row per grid.
const HEADER = 41, ROW = 30, PAD = 8;

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

// The block of the layout tree that hosts this mod (to resize it to fit).
function selfBlock() {
  const walk = (n) => {
    if (!n || typeof n !== "object") return null;
    if (n.content?.mod === "anygrid-nav") return n;
    for (const c of n.children ?? []) {
      const f = walk(c);
      if (f) return f;
    }
    return null;
  };
  return walk(layout());
}

// The old one-file presets, the stacked layout first when it is here.
function presets() {
  const old = layouts().filter((n) => /^grid\d+$/.test(n)).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
  return layouts().includes(GRID_LAYOUT) ? [GRID_LAYOUT, ...old] : old;
}

// The preset name whose single view is shown now, or null (legacy shapes).
function singleOf() {
  const name = shared("layout");
  if (!name || !/^grid\d+$/.test(name)) return null;
  const row = find(layout(), "columns");
  const kids = row?.children ?? [];
  return kids.length === 1 && kids[0]?.id === "col-active" ? name : null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

export default class LayoutNav extends View {
  init(_p, cx) {
    this.sig = "";
    this.children = [];
    this.active = null;
    this.origin = null;
    this.hoverId = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        if (window()?.visible !== false) {
          if (shared("layout") === GRID_LAYOUT) await this.syncStack();
          const sig = this.signature();
          if (sig !== this.sig) {
            this.sig = sig;
            cx.notify();
          }
          this.stripSync();
          this.sizeSync();
        }
        await cx.sleep(window()?.visible === false ? 3000 : 1500);
      }
    });
  }

  signature() {
    const name = shared("layout");
    if (name === GRID_LAYOUT) {
      return `grid|${this.active ?? ""}|${this.origin ?? ""}|${this.children.length}|${narrow()}|${this.hoverId ?? ""}`;
    }
    return `${name ?? ""}|${singleOf() ?? ""}|${narrow()}|${presets().length}|${this.hoverId ?? ""}`;
  }

  // The stacked layout's grids (its stack's children, the "single" child
  // excluded) and the shown child: prefers Herdr's live in-memory layout()
  // tree (zero disk I/O), falling back to files only before the tree is ready.
  async syncStack() {
    try {
      const liveStack = find(layout(), STACK);
      if (liveStack) {
        const children = (liveStack.children ?? []).filter((c) => c.id !== SINGLE).map((c) => c.id);
        this.children = children;
        this.active = liveStack.active ?? children[0] ?? null;
        this.origin = shared(COL_KEY) || null;
        return;
      }
    } catch {}
    let active = null;
    try {
      const t = await readTextFile(`${appHome()}/layouts/.state/${GRID_LAYOUT}.json`);
      if (t) active = JSON.parse(t)?.nodes?.[STACK]?.active ?? null;
    } catch {}
    let fileActive = null, children = [];
    try {
      const text = await readTextFile(`${appHome()}/layouts/${GRID_LAYOUT}.json`);
      if (text) {
        const stack = find(JSON.parse(text), STACK);
        fileActive = stack?.active ?? null;
        children = (stack?.children ?? []).filter((c) => c.id !== SINGLE).map((c) => c.id);
      }
    } catch {}
    this.children = children;
    this.active = active ?? fileActive ?? children[0] ?? null;
    this.origin = shared(COL_KEY) || null;
  }

  // The section's block sizes itself to header + rows (a 1px line without
  // grids, one icon row in the rail).
  sizeSync() {
    const node = selfBlock();
    if (!node) return;
    const name = shared("layout");
    const n = name === GRID_LAYOUT ? this.children.length + 1 : presets().length;
    const want = narrow() ? 30 : (n ? HEADER + n * ROW + PAD : 1);
    if ((node.size?.px ?? 0) !== want) run("layout.resize", { id: node.id, px: want });
  }

  // The single view shrinks its strip bar to a line; the grid restores it.
  // Called on every tick, so it only issues commands when they are out of
  // step (and un-hides a bar an older build left hidden).
  stripSync() {
    const name = shared("layout");
    if (name === GRID_LAYOUT) {
      const strip = find(layout(), "anygrid-strip");
      if (!strip) return;
      if (strip.hidden === true) run("layout.show", { id: "anygrid-strip" });
      const px = strip.size?.px ?? 28;
      // Keep the 28px bar in single view too so the title and window controls stay visible.
      const want = 28;
      if (px !== want) run("layout.resize", { id: "anygrid-strip", px: want });
      return;
    }
    if (!name || !/^grid\d+$/.test(name)) return;
    const single = singleOf();
    const strip = find(layout(), `${name}-strip`);
    if (!strip) return;
    if (strip.hidden === true) run("layout.show", { id: `${name}-strip` });
    const px = strip.size?.px ?? 28;
    const want = single === name ? 1 : 28;
    if (px !== want) run("layout.resize", { id: `${name}-strip`, px: want });
  }

  go(name) {
    let home = null;
    try { home = localStorage.getItem(HOME_KEY); } catch {}
    if (name) {
      if (name !== GRID_LAYOUT) {
        try { localStorage.setItem(LAST_KEY, name); } catch {}
      }
      run("layout.switch", { name });
    } else {
      run("layout.switch", { name: home || "main" });
    }
  }

  // A row of the stacked layout's grids.
  childClick(id) {
    const cur = shared("layout");
    if (cur !== GRID_LAYOUT) {
      if (cur) {
        try { localStorage.setItem(HOME_KEY, cur); } catch {}
      }
      try { localStorage.setItem(LAST_KEY, id); } catch {}
      this.go(GRID_LAYOUT);
      return;
    }
    if (this.active === id) this.go(null); // this grid is showing: back to home
    else {
      try { localStorage.setItem(LAST_KEY, id); } catch {}
      // A row click on the grid the single view came from is that restore:
      // the parked key goes with it, as the focus re-entry path clears it.
      if (this.active === SINGLE) {
        setShared(COL_KEY, null);
      }
      run("layout.select", { stack: STACK, child: id });
    }
  }

  // The ✕ on a grid row's hover: drop the grid from the stack.
  removeChild(id) {
    setShared(REMOVE_SHARED, id);
    run("anygrid-picker.remove-grid");
  }

  // The chip click in the old one-file layouts.
  chipClick(name, cx) {
    cx.stop_propagation();
    const cur = shared("layout");
    const single = singleOf();
    if (cur === name && single !== name) this.go(null); // the preset is showing: back to home
    else if (single === name) { // single view: restore the configured columns
      run("anygrid-picker.restore");
      this.go(name);
    }
    else {
      if (cur && !/^grid\d+$/.test(cur)) {
        try { localStorage.setItem(HOME_KEY, cur); } catch {}
      }
      this.go(name);
    }
  }

  // One row of the section, in the Spaces/Agents row style.
  row(t, name, cx) {
    const cur = shared("layout");
    const single = singleOf();
    const lit = cur === name && single !== name;
    const dim = single === name;
    const home = (() => { try { return localStorage.getItem(HOME_KEY) || "main"; } catch { return "main"; } })();
    const on = lit || dim;
    const hover = this.hoverId === name;
    return h_flex()
      .id(`grid-row-${name}`)
      .px(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(9)
      .when(lit, (el) => el.bg(t.selected ?? "#22335a"))
      .when(dim, (el) => el.bg(t.raised ?? "#1b2a50"))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover ?? "#ffffff14"))
      .on_hover((h, c) => { this.hoverId = h ? name : null; c.notify(); })
      .on_click((_e, c) => this.chipClick(name, c))
      .tooltip(
        lit ? `Back to ${home}` :
        dim ? `Single view of ${name} — restore its configured columns` :
        `Show the ${name} split (its columns live in layouts/${name}.json)`,
      )
      .child(div().text_size(13).flex_none().text_color(on ? (t.foreground ?? "#e9ecee") : (t.muted ?? "#a7afb6")).child("⊞"))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(on ? (t.foreground ?? "#e9ecee") : (t.muted ?? "#a7afb6")).child(name))
      .child(div().text_size(10).text_color(dim ? (t.accent ?? "#fbb927") : (t.dim ?? "#8f989f")).child(dim ? "1" : lit ? "split" : ""))
      .when(hover, (el) => el.child(
        div()
          .id(`grid-row-x-${name}`)
          .flex_none()
          .px(4)
          .rounded(3)
          .text_size(11)
          .text_color(t.muted ?? "#a7afb6")
          .cursor_pointer()
          .hover((s) => s.bg(t.hover ?? "#ffffff26").text_color(t.foreground ?? "#e9ecee"))
          .on_click((_e, c) => { c.stop_propagation(); this.removeChild(name); })
          .tooltip(`Drop the ${name} grid (its terminals stay in their spaces)`)
          .child("✕"),
      ));
  }

  // One grid row of the stacked layout.
  gridRow(t, id) {
    const lit = this.active === id;
    const dim = this.active === SINGLE && this.origin === id;
    const home = (() => { try { return localStorage.getItem(HOME_KEY) || "main"; } catch { return "main"; } })();
    const on = lit || dim;
    const hover = this.hoverId === id;
    return h_flex()
      .id(`grid-row-${id}`)
      .px(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(9)
      .when(lit, (el) => el.bg(t.selected ?? "#22335a"))
      .when(dim, (el) => el.bg(t.raised ?? "#1b2a50"))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover ?? "#ffffff14"))
      .on_hover((h, c) => { this.hoverId = h ? id : null; c.notify(); })
      .on_click((_e, c) => { c.stop_propagation(); this.childClick(id); })
      .tooltip(
        lit ? `Back to ${home}` :
        dim ? `Single view of ${id} — bring ${id} back` :
        `Show ${id} (its cells live in layouts/${GRID_LAYOUT}.json)`,
      )
      .child(div().text_size(13).flex_none().text_color(on ? (t.foreground ?? "#e9ecee") : (t.muted ?? "#a7afb6")).child("⊞"))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(on ? (t.foreground ?? "#e9ecee") : (t.muted ?? "#a7afb6")).child(id))
      .child(div().text_size(10).text_color(dim ? (t.accent ?? "#fbb927") : (t.dim ?? "#8f989f")).child(dim ? "1" : lit ? "split" : ""))
      .when(hover, (el) => el.child(
        div()
          .id(`grid-row-x-${id}`)
          .flex_none()
          .px(4)
          .rounded(3)
          .text_size(11)
          .text_color(t.muted ?? "#a7afb6")
          .cursor_pointer()
          .hover((s) => s.bg(t.hover ?? "#ffffff26").text_color(t.foreground ?? "#e9ecee"))
          .on_click((_e, c) => { c.stop_propagation(); this.removeChild(id); })
          .tooltip(`Drop the ${id} grid (its terminals stay in their spaces)`)
          .child("✕"),
      ));
  }

  // The "+ NEW GRID" row of the stacked layout.
  addRow(t) {
    return h_flex()
      .id("grid-row-add")
      .px(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(9)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover ?? "#ffffff14"))
      .on_click((_e, c) => { c.stop_propagation(); run("anygrid-picker.add-grid"); })
      .tooltip("Add a new grid (it starts with one empty slot) and show it")
      .child(div().text_size(13).flex_none().text_color(t.dim ?? "#8f989f").child("+"))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.dim ?? "#8f989f").child("NEW GRID"));
  }

  render(cx) {
    const t = theme() ?? {};
    const name = shared("layout");
    if (name === GRID_LAYOUT) {
      if (narrow()) {
        const last = (() => { try { return localStorage.getItem(LAST_KEY) || this.children[0] || "g1"; } catch { return this.children[0] || "g1"; } })();
        return v_flex()
          .size_full()
          .min_h(0)
          .bg(t.chrome)
          .border_t(1)
          .border_color(t.border)
          .child(h_flex()
            .h(28)
            .mx(6)
            .px(2)
            .rounded(6)
            .flex_none()
            .items_center()
            .gap(4)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover ?? "#ffffff14"))
            .on_click((_e, c) => { c.stop_propagation(); this.childClick(last); })
            .tooltip(`Show the ${last} grid`)
            .child(div().flex_1())
            .child(h_flex().w(14).flex_none().items_center().justify_center().child(div().text_size(12).child("⊞"))));
      }
      return v_flex()
        .size_full()
        .min_h(0)
        .bg(t.chrome)
        .border_t(1)
        .border_color(t.border)
        .text_size(13)
        .child(h_flex()
          .px(16)
          .h(41)
          .pt(14)
          .pb(5)
          .flex_none()
          .items_center()
          .child(div().text_size(11.5).font_medium().text_color(t.dim ?? "#8f989f").child("Grids")))
        .child(v_flex()
          .id("grid-list")
          .flex_1()
          .min_h(0)
          .px(8)
          .overflow_y_scrollbar()
          .children(this.children.map((id) => this.gridRow(t, id)).concat([this.addRow(t)])));
    }
    const list = presets();
    if (narrow()) {
      const last = (() => { try { return localStorage.getItem(LAST_KEY) || list[0]; } catch { return list[0]; } })();
      return v_flex()
        .size_full()
        .min_h(0)
        .bg(t.chrome)
        .border_t(1)
        .border_color(t.border)
        .child(h_flex()
          .h(28)
          .mx(6)
          .px(2)
          .rounded(6)
          .flex_none()
          .items_center()
          .gap(4)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover ?? "#ffffff14"))
          .on_click((_e, c) => { c.stop_propagation(); this.chipClick(last, c); })
          .tooltip(`Show the ${last} split`)
          .child(div().flex_1())
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(div().text_size(12).child("⊞"))));
    }
    if (list.length === 0) return div();
    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .child(h_flex()
        .px(16)
        .h(41)
        .pt(14)
        .pb(5)
        .flex_none()
        .items_center()
        .child(div().text_size(11.5).font_medium().text_color(t.dim ?? "#8f989f").child("Grids")))
      .child(v_flex()
        .id("grid-list")
        .flex_1()
        .min_h(0)
        .px(8)
        .overflow_y_scrollbar()
        .children(list.map((name) => this.row(t, name, cx))));
  }
}
