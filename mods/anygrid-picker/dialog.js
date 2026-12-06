// The picker: every terminal Herdr knows, on every machine, with the ones that
// own a column already ticked. Ticks are held here and written once, so one
// APPLY is one reload of the layout instead of one per click.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, theme, terminals, spaces, panes, agents, closeOverlay, focused, run } from "herdr";
import {
  columns, save, failure, keyOf, label, layoutName, setStripVisible,
  swapCell, removeCell, stackMode, inSingleView, originOf, collapseToSingle, STACK,
} from "./columns.js";

const H = 30;

function slug(address) {
  return String(address).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Local terminals first, then by address, so a machine's group stays together. */
function order(a, b) {
  const ra = String(a.address).includes("/") ? 1 : 0;
  const rb = String(b.address).includes("/") ? 1 : 0;
  return ra - rb || String(a.address).localeCompare(String(b.address));
}

/** "space / tab" for a terminal: the layout blocks have no pane, so agents()
 *  is the first source and panes() the second. */
function places() {
  const tabs = new Map();
  for (const s of spaces()) for (const t of s.tabs) tabs.set(t.id, `${s.name} / ${t.name}`);
  const map = new Map();
  for (const a of agents()) if (a.address) map.set(a.address, `${a.space_name} / ${a.tab_name}`);
  for (const p of panes()) {
    const name = tabs.get(p.tab);
    if (p.terminal && name && !map.has(p.terminal)) map.set(p.terminal, name);
  }
  return map;
}

export default class Dialog {
  init(_p, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.pending = (columns() ?? []).map((s) => ({ ...s }));
    this.error = null;
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  has(spec) {
    return this.pending.some((s) => keyOf(s) === keyOf(spec));
  }

  toggle(spec, cx) {
    this.pending = this.has(spec) ? this.pending.filter((s) => keyOf(s) !== keyOf(spec)) : [...this.pending, spec];
    this.error = null;
    cx.notify();
  }

  async apply(cx) {
    if (!this.pending.length) {
      this.error = "Keep at least one column.";
      return cx.notify();
    }
    const ok = await save(this.pending);
    if (ok) {
      if (stackMode()) {
        // A picker opened from the single view edited the origin grid:
        // bring the view back to it.
        if (inSingleView() && originOf()) run("layout.select", { stack: STACK, child: originOf() });
        setStripVisible(true);
      } else if (this.pending.length > 1) setStripVisible(true); // the single view hid it
      this.close();
    }
    else {
      this.error = failure() ?? `Could not write layouts/${layoutName()}.json.`;
      cx.notify();
    }
  }

  key(e, cx) {
    if (e.key === "escape") this.close();
    else if (e.key === "enter") cx.spawn((c2) => this.apply(c2));
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  render(cx) {
    const u = (n) => n;
    const t = theme() ?? {};
    const c = {
      canvas: t.canvas ?? "#121518",
      chrome: t.chrome ?? "#1b1f23",
      surface: t.surface ?? "#15181b",
      raised: t.raised ?? "#2a3036",
      border: t.border ?? "#2a3036",
      hover: t.hover ?? "#ffffff14",
      muted: t.muted ?? "#a7afb6",
      dim: t.dim ?? "#8f989f",
      text: t.foreground ?? "#e9ecee",
      accent: t.accent ?? "#4f8cff",
      accentInk: t.accent_foreground ?? "#0b1020",
      working: t.working ?? "#9ece6a",
      blocked: t.blocked ?? "#d7332b",
    };
    const where = places();
    const rows = [{ spec: { active: true }, title: "THIS TAB", app: "the window's own tab", where: "", status: null }].concat(
      terminals()
        .slice()
        .sort(order)
        .map((x) => ({
          spec: { terminal: x.address },
          title: x.address,
          app: x.program?.name ?? x.agent ?? "shell",
          where: where.get(x.address) ?? "",
          status: x.status ?? null,
        })),
    );

    const tick = (on) =>
      div()
        .flex_none()
        .w(u(16))
        .h(u(16))
        .flex()
        .items_center()
        .justify_center()
        .rounded(u(2))
        .border_1()
        .border_color(on ? c.accent : c.border)
        .bg(on ? c.accent : c.canvas)
        .text_size(u(11))
        .text_color(c.accentInk)
        .child(on ? "✓" : "");

    const row = (item) => {
      const on = this.has(item.spec);
      return h_flex()
        .id(`grid-pick-${slug(item.title)}`)
        .flex_none()
        .h(u(H))
        .px(u(10))
        .gap(u(10))
        .items_center()
        .rounded(u(3))
        .when(on, (el) => el.bg(c.raised))
        .hover((s) => s.bg(c.hover))
        .cursor_pointer()
        .on_click((_e, cx) => this.toggle(item.spec, cx))
        .child(tick(on))
        .child(div().flex_1().min_w(0).truncate().text_size(u(12)).text_color(on ? c.text : c.muted).child(item.title))
        .child(div().flex_none().w(u(104)).truncate().text_size(u(11)).text_color(c.dim).child(item.app))
        .child(div().flex_none().w(u(196)).truncate().text_size(u(11)).text_color(c.dim).child(item.where))
        .child(
          div()
            .flex_none()
            .w(u(66))
            .text_size(u(11))
            .text_color(item.status === "blocked" ? c.blocked : item.status === "working" ? c.working : c.dim)
            .child(item.status ?? ""),
        );
    };

    const button = (id, text, onClick, primary) =>
      div()
        .id(id)
        .flex_none()
        .h(u(28))
        .px(u(14))
        .flex()
        .items_center()
        .rounded(u(4))
        .border_1()
        .border_color(primary ? c.accent : c.border)
        .bg(primary ? c.accent : c.chrome)
        .text_color(primary ? c.accentInk : c.muted)
        .text_size(u(11))
        .font_weight(700)
        .cursor_pointer()
        .hover((s) => (primary ? s.opacity(0.9) : s.bg(c.hover).text_color(c.text)))
        .on_click((e, cx) => {
          cx.stop_propagation();
          onClick(e, cx);
        })
        .child(text);

    return v_flex()
      .id("grid-picker")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .bg(c.surface)
      .p(u(12))
      .gap(u(8))
      .text_color(c.text)
      .child(
        h_flex()
          .flex_none()
          .justify_between()
          .items_center()
          .child(div().text_size(u(13)).font_weight(700).child("COLUMNS"))
          .child(
            div()
              .text_size(u(10))
              .text_color(c.dim)
              .child(`${this.pending.length} of ${rows.length} shown · APPLY rewrites layouts/${layoutName()}.json`),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .px(u(10))
          .gap(u(10))
          .text_size(u(10))
          .text_color(c.dim)
          .child(div().flex_1().child("TERMINAL"))
          .child(div().w(u(104)).child("APP"))
          .child(div().w(u(196)).child("SPACE / TAB"))
          .child(div().w(u(66)).child("STATUS")),
      )
      .child(v_flex().flex_1().min_h(0).gap(u(1)).overflow_y_scroll().children(rows.map(row)))
      .when(Boolean(this.error), (el) => el.child(div().flex_none().text_size(u(11)).text_color(c.blocked).child(this.error)))
      .child(
        h_flex()
          .flex_none()
          .gap(u(8))
          .justify_end()
          .child(button("grid-pick-cancel", "CANCEL  (ESC)", () => this.close(), false))
          .child(button("grid-pick-apply", "APPLY  (ENTER)", (_e, cx) => cx.spawn((c2) => this.apply(c2)), true)),
      );
  }
}

// A cell's menu (its header's ▾, or an empty slot's click): every terminal
// Herdr knows, on every machine — one click swaps the cell to it; the ✕ row
// drops the cell. Where the picker edits the whole grid at once, this changes
// one cell in place, the split shape untouched.
export class ColumnMenu {
  init(p, cx) {
    this.index = Number(p?.index ?? 0);
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.error = null;
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  key(e, cx) {
    if (e.key === "escape") this.close();
    cx.stop_propagation();
    cx.notify();
  }

  async pick(spec, cx) {
    const list = columns() ?? [];
    if (keyOf(list[this.index]) === keyOf(spec)) return this.close();
    const ok = await swapCell(this.index, spec); // in place: the split shape stays
    if (ok) {
      if (!stackMode()) {
        const now = (await columns()) ?? [];
        setStripVisible(!(now.length === 1 && now[0].active));
      }
      this.close();
    } else {
      this.error = failure() ?? `Could not write layouts/${layoutName()}.json.`;
      cx.notify();
    }
  }

  async remove(cx) {
    const list = columns() ?? [];
    if (list.length <= 1) return;
    const ok = await removeCell(this.index); // in place: its neighbour takes the space
    if (ok) this.close();
    else {
      this.error = failure() ?? `Could not write layouts/${layoutName()}.json.`;
      cx.notify();
    }
  }

  // Solo this cell: it alone, full window. The focus moves onto its terminal
  // (the single view is the window's own tab — that focus now), then the
  // grid parks and the stack moves to its "single" child. The view stays —
  // the watcher only restores a grid whose cells the focus left and came
  // back to, and this focus never left — so back to the grid is its row in
  // the sidebar (or, after the focus went elsewhere, one of its cells).
  async solo(cx) {
    const list = columns() ?? [];
    const cur = list[this.index];
    if (!cur) return this.close();
    if (cur.terminal) {
      const ps = panes().filter((p) => p.terminal === cur.terminal);
      const p = ps.find((p) => p.focused) ?? ps[0];
      if (p) run("pane.focus", { pane: p.pane });
    } else if (cur.active) {
      const tab = spaces().find((s) => s.active)?.tabs?.find((t) => t.active);
      const ps = panes().filter((p) => p.tab === tab?.id);
      const p = ps.find((p) => p.focused) ?? ps[0];
      if (p) run("pane.focus", { pane: p.pane });
    }
    // The focus lands before the view moves; poll for it (bounded), so a
    // slow pane.focus cannot leave the old focus in place when the single
    // view comes up — that would read as a collapse (focus outside) and the
    // re-entry watcher would bring the grid straight back.
    for (let i = 0; i < 12; i++) {
      const f = focused();
      if (cur.terminal ? f?.terminal === cur.terminal : Boolean(f?.agent)) break;
      try {
        await cx.sleep(100);
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    if (await collapseToSingle()) this.close();
  }

  render(cx) {
    const u = (n) => n;
    const t = theme() ?? {};
    const c = {
      canvas: t.canvas ?? "#121518",
      surface: t.surface ?? "#15181b",
      raised: t.raised ?? "#2a3036",
      border: t.border ?? "#2a3036",
      hover: t.hover ?? "#ffffff14",
      muted: t.muted ?? "#a7afb6",
      dim: t.dim ?? "#8f989f",
      text: t.foreground ?? "#e9ecee",
      accent: t.accent ?? "#4f8cff",
      working: t.working ?? "#9ece6a",
      blocked: t.blocked ?? "#d7332b",
    };
    const where = places();
    const list = columns() ?? [];
    const cur = list[this.index];
    const rows = [{ spec: { active: true }, title: "THIS TAB", app: "the window's own tab", where: "", status: null }].concat(
      terminals()
        .slice()
        .sort(order)
        .map((x) => ({
          spec: { terminal: x.address },
          title: x.address,
          app: x.program?.name ?? x.agent ?? "shell",
          where: where.get(x.address) ?? "",
          status: x.status ?? null,
        })),
    );

    const row = (item) => {
      const on = cur ? keyOf(cur) === keyOf(item.spec) : false;
      return h_flex()
        .id(`grid-menu-${slug(item.title)}`)
        .flex_none()
        .h(u(H))
        .px(u(10))
        .gap(u(10))
        .items_center()
        .rounded(u(3))
        .when(on, (el) => el.bg(c.raised))
        .hover((s) => s.bg(c.hover))
        .cursor_pointer()
        .on_click((_e, cx2) => cx2.spawn((c3) => this.pick(item.spec, c3)))
        .child(div().flex_none().w(u(16)).text_size(u(12)).text_color(c.accent).child(on ? "✓" : ""))
        .child(div().flex_1().min_w(0).truncate().text_size(u(12)).text_color(on ? c.text : c.muted).child(item.title))
        .child(div().flex_none().w(u(104)).truncate().text_size(u(11)).text_color(c.dim).child(item.app))
        .child(div().flex_none().w(u(150)).truncate().text_size(u(11)).text_color(c.dim).child(item.where))
        .child(
          div()
            .flex_none()
            .w(u(66))
            .text_size(u(11))
            .text_color(item.status === "blocked" ? c.blocked : item.status === "working" ? c.working : c.dim)
            .child(item.status ?? ""),
        );
    };

    return v_flex()
      .id("grid-column-menu")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .bg(c.surface)
      .p(u(12))
      .gap(u(8))
      .text_color(c.text)
      .child(
        h_flex()
          .flex_none()
          .justify_between()
          .items_center()
          .child(div().text_size(u(13)).font_weight(700).child(`CELL ${this.index + 1}${cur ? ` — ${label(cur)}` : ""}`))
          .child(div().text_size(u(10)).text_color(c.dim).child("pick one to swap it into this cell")),
      )
      .child(v_flex().flex_1().min_h(0).gap(u(1)).overflow_y_scroll().children(rows.map(row)))
      .when(Boolean(this.error), (el) => el.child(div().flex_none().text_size(u(11)).text_color(c.blocked).child(this.error)))
      .child(
        h_flex()
          .flex_none()
          .justify_end()
          .gap(u(8))
          // Solo has nothing to show for an empty slot, or for a terminal
          // with no pane behind it: the view would just be a collapse of
          // whatever was focused.
          .when(Boolean(cur) && !cur.empty && (cur.active || panes().some((p) => p.terminal === cur.terminal)), (el) => el
            .child(
              div()
                .id("grid-menu-solo")
                .flex_none()
                .h(u(28))
                .px(u(14))
                .rounded(u(4))
                .border_1()
                .border_color(c.border)
                .bg(c.canvas)
                .text_color(c.muted)
                .text_size(u(11))
                .font_weight(700)
                .cursor_pointer()
                .hover((s) => s.bg(c.hover).text_color(c.text))
                .on_click((_e, cx2) => cx2.spawn((c3) => this.solo(c3)))
                .child("⤢ THIS CELL ALONE"),
            ))
          .when((list ?? []).length > 1, (el) =>
            el.child(
              div()
                .id("grid-menu-remove")
                .flex_none()
                .h(u(28))
                .px(u(14))
                .rounded(u(4))
                .border_1()
                .border_color(c.border)
                .bg(c.canvas)
                .text_color(c.muted)
                .text_size(u(11))
                .font_weight(700)
                .cursor_pointer()
                .hover((s) => s.bg(c.hover).text_color(c.text))
                .on_click((_e, cx2) => cx2.spawn((c3) => this.remove(c3)))
                .child("✕ REMOVE THIS CELL"),
            )),
      );
  }
}
