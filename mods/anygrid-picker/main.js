// grid-picker: who owns the cells of the grid preset layouts (grid1, grid2, ...).
//
//   strip   the thin bar above the cells: the preset's name and the picker
//   dialog  a picker over every terminal on every machine (openOverlay)
//   menu    one cell's swap menu, from its header's ▾ or an empty slot
//           (openOverlay)
//
// The split shape is free-form: a cell's header (the grid-head mod) splits
// it, drops it and swaps it; this mod's commands (split-down, split-right,
// remove, menu, ...) do the same for the focused cell.
//
// Every preset is its own layout (layouts/gridN.json) with a "columns" row;
// the strip block's props ({ "layout": "gridN" }) name the file it serves.
// This mod is the only writer, and Herdr reloads the file live. The strip and
// the dialog share the same JS runtime, so one store (globalThis) keeps them
// in step.

import { View, div } from "gpui-kit";
import { props } from "herdr";
import Strip from "./strip.js";
import Dialog, { ColumnMenu } from "./dialog.js";

const ROLES = { strip: Strip, dialog: Dialog, menu: ColumnMenu };

export default class GridPicker extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    const R = ROLES[pr.role];
    this.role = R ? new R() : null;
    this.role?.init?.(pr, cx);
  }

  render(cx) {
    if (!this.role) return div().child(`anygrid-picker: no role "${props()?.role}"`);
    return this.role.render(cx);
  }
}
