// AnyGrid sidebar agents list: flat or grouped views, pinned always first,
// and optional session-name-first ordering via the top-right popup menu.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents, checking, closeOverlay, focused, hc, layout, layoutOptions,
  openOverlay, panes, props, run, setAgentOrder, setShared, shared,
  spaces, terminals, theme, window,
} from "herdr";

const SIDEBAR = { id: "sidebar" };
const DEFAULT_SIDEBAR_WIDTH = 268;
const expanded = width => typeof width === "number" && width >= 160;
const railWidth = () => window()?.platform === "macos" ? 76 : 44;
const sidebarMode = () => layoutOptions().sidebar_button === "hide" ? "hide" : "rail";
const sidebarWidthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);

const MODE_KEY = "anygrid.agents.mode";
const SESSION_FIRST_KEY = "anygrid.agents.sessionFirst";
const SHOW_SECONDARY_KEY = "anygrid.agents.showSecondary";
const SHOW_MACHINE_KEY = "anygrid.agents.showMachine";
const SHOW_AGE_KEY = "anygrid.agents.showAge";

const MODES = [
  { id: "flat-status", label: "Flat (by status)", icon: "clock" },
  { id: "flat-fixed", label: "Flat (fixed order)", icon: "layers" },
  { id: "grouped-status", label: "Grouped by status", icon: "clock" },
  { id: "grouped-space", label: "Grouped by space", icon: "layers" },
];

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const urgency = status => RANK[status] ?? 0;
const SECTIONS = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };

function viewMode() {
  const v = shared(MODE_KEY);
  return MODES.some(m => m.id === v) ? v : "flat-status";
}

function isSessionFirst() {
  return shared(SESSION_FIRST_KEY) !== false;
}

function showSecondary() {
  return shared(SHOW_SECONDARY_KEY) === true;
}

function showMachine() {
  return shared(SHOW_MACHINE_KEY) === true;
}

function showAge() {
  return shared(SHOW_AGE_KEY) === true;
}

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function toggleSidebar() {
  const root = layout();
  const sidebar = findNode(root, SIDEBAR.id);
  if (!sidebar) return;
  const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
  if (sidebar.hidden || !expanded(width)) {
    const remembered = shared(sidebarWidthKey());
    const target = expanded(width) ? width : expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH;
    run("layout.resize", { ...SIDEBAR, px: target });
    if (sidebar.hidden) {
      run("layout.show", SIDEBAR);
      run("layout.hide", { id: "sheet-left-margin" });
    }
    return;
  }
  setShared(sidebarWidthKey(), width);
  if (sidebarMode() === "hide") {
    run("layout.hide", SIDEBAR);
    run("layout.show", { id: "sheet-left-margin" });
  } else {
    run("layout.resize", { ...SIDEBAR, px: railWidth() });
  }
}

const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

const clean = s => (s ?? "").replace(
  /^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u,
  ""
).trim();

function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) {
      leads.set(pane.tab, pane);
    }
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live
      && live !== (lead?.terminal ?? lead?.address)
      && live !== program
      && !path
      && !live.includes("@")
      && live.toLowerCase() !== lead?.program?.key;
    const label = tab
      ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name)
      : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, detail, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

function age(ms) {
  const minutes = Math.floor(Math.max(0, ms) / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function mark(t, status, compact = false) {
  if (status === "blocked") {
    return h_flex().h(18).px(compact ? 4 : 6).flex_none().items_center().justify_center().rounded(5)
      .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold()
      .child(compact ? "!" : "Needs you");
  }
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900));
  const dot = div().size(7).rounded_full();
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return status === "done" ? slot.child(dot.bg(t.done)) : slot;
}

function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

export default class AnyGridAgents extends View {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    this.persist = !checking();
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    this.hovered = null;
    this.lastOrderKey = "";
    this.helperFolded = helperChoices();
    try {
      const rawPins = JSON.parse(localStorage.getItem("agents.pendingPins") ?? "[]");
      this.storedPendingPins = Array.isArray(rawPins) ? rawPins : [];
    } catch { this.storedPendingPins = []; }
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    if (this.persist) {
      cx.timer.every(30000, cx => {
        if (window()?.visible && agents().length) cx.notify();
      });
    }
  }

  restorePins(all) {
    const pins = this.storedPendingPins;
    if (!pins || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) {
      this.storedPendingPins = pending;
      localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
    }
  }

  togglePin(agent, cx) {
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    cx.notify();
    cx.timer.after(4000, cx => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      cx.notify();
    });

    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async cx => {
      try {
        for (let next = this.pendingPins.get(address); next; next = this.pendingPins.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (this.pendingPins.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else this.pendingPins.delete(address);
          cx.notify();
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) {
        for (const a of stale) delete choices[a];
        saveHelperChoices(choices);
      }
      localStorage.setItem("agents.changed", JSON.stringify(this.changed));
    }
  }

  row(t, a, { label, detail }, members, now, mode, folded, forced) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      this.helperFolded = { ...this.helperFolded, [a.address]: !folded };
      if (this.persist) saveHelperChoices(this.helperFolded);
      cx.notify();
    };
    const duration = age(now - (this.changed[a.address]?.at ?? now));
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const pic = appIcon(a.program, 15, t);
    const bySpace = mode === "grouped-space";
    const isFlat = mode === "flat-status" || mode === "flat-fixed";
    const compactMark = mode === "grouped-status" && !a.pinned;
    const full = !bySpace || a.pinned;
    const sessFirst = isSessionFirst();
    const withSecondary = showSecondary();
    const withMachine = showMachine();
    const withAge = showAge();
    const fallback = /^\d+$/.test(label) ? a.program?.name || label : label;

    let primary;
    let secondary = null;
    if (full) {
      if (sessFirst) {
        primary = detail || a.space_name || fallback;
        if (withSecondary && detail && a.space_name && a.space_name !== detail) secondary = a.space_name;
      } else {
        primary = a.space_name || fallback;
        if (withSecondary && detail && detail !== primary) secondary = detail;
      }
    } else {
      primary = detail ?? fallback;
    }

    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    const tipParts = sessFirst ? [detail, a.space_name, machine] : [a.space_name, detail, machine];

    return h_flex().id(`agent-${a.address}`).h(30).px(6).gap(5).rounded(7).flex_none().items_center()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip(tipParts.filter(Boolean).join(" · "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().child(pic)
        .when(members.length > 0 && !forced, elIcon => elIcon.on_click(toggle))))
      .child(h_flex().flex_1().min_w(0).items_center().gap(4)
        .child(div().min_w(0).when(!secondary, el => el.flex_1()).when(Boolean(secondary), el => el.max_w(sessFirst ? 150 : 108)).truncate()
          .text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(primary))
        .when(Boolean(secondary), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${secondary}`))))
      .when(withMachine && Boolean(machine), el => el.child(div().flex_none().text_size(10).text_color(t.dim).child(machine)))
      .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
        .text_size(11.5).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
        .when(!forced, btn => btn.h(18).px(3).rounded(4).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .when(folded, btn => btn.child(String(members.length)))))
      .when(this.hovered === a.address, el => el.child(
        div().id(`pin-${a.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(a.pinned ? "Unpin" : "Pin to the top")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.togglePin(a, cx);
          })
          .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13))))
      .when(this.hovered !== a.address && isFlat && a.pinned, el => el.child(
        div().flex_none().text_color(t.dim).opacity(0.75).child(svg("mods/workspace-chrome/pin.svg").size(11))))
      .when(withAge && this.hovered !== a.address, el => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(duration)))
      .child(mark(t, a.status, compactMark));
  }

  subRow(t, parent, { terminal: k, status, lines }, shown, listed, compact) {
    const pic = appIcon(k.program, 14, t);
    return h_flex().id(`helper-${parent}-${k.address}`).h(26).pl(28).pr(8).rounded(7).flex_none().items_center()
      .when(k.address === shown, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(k.address === shown ? t.foreground : t.muted)
        .child(k.name || k.template || k.program?.name || k.address))
      .child(mark(t, status, compact));
  }

  rows(t, rail, mode) {
    const all = terminals();
    if (this.persist) this.restorePins(all);
    const list = agents().map(agent => {
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    });
    const listed = new Map(list.map(a => [a.address, a.status]));
    const families = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!families.has(k.parent)) families.set(k.parent, []);
      families.get(k.parent).push(k);
    }
    const tree = (parent, lead = []) => {
      const members = families.get(parent) ?? [];
      return members.flatMap((k, i) => {
        const last = i === members.length - 1;
        const status = listed.get(k.address) ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
        return [{ terminal: k, status, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
      });
    };
    const helpers = new Map(list.map(a => [a.address, tree(a.address)]));
    const nested = new Set([...helpers.values()].flatMap(ks => ks.map(k => k.terminal.address)));
    const statusOf = a => [a.status, ...helpers.get(a.address).map(k => k.status === "done" ? "idle" : k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.track(list, now);

    const top = list
      .filter(a => rail || a.pinned || !nested.has(a.address))
      .map(a => ({ agent: a, state: statusOf(a) }));

    if (mode === "flat-status" || mode === "grouped-status") {
      top.sort((a, b) => urgency(b.state) - urgency(a.state)
        || (this.changed[b.agent.address]?.at ?? 0) - (this.changed[a.agent.address]?.at ?? 0)
        || b.agent.seq - a.agent.seq);
    } else if (mode === "flat-fixed") {
      const spaceOrder = new Map(spaces().map((s, i) => [s.id, i]));
      top.sort((a, b) => (spaceOrder.get(a.agent.space) ?? 9999) - (spaceOrder.get(b.agent.space) ?? 9999)
        || a.agent.seq - b.agent.seq);
    }

    // Pinned agents always stay at the top in every mode.
    const pinned = top.filter(item => item.agent.pinned);
    const rest = top.filter(item => !item.agent.pinned);
    const ordered = [...pinned, ...rest];
    const orderAddrs = ordered.map(({ agent }) => agent.address);
    const orderKey = orderAddrs.join("\n");
    if (orderKey !== this.lastOrderKey) {
      this.lastOrderKey = orderKey;
      setAgentOrder(orderAddrs);
    }

    if (rail) {
      return ordered.map(({ agent: a }, i) => h_flex().flex_none().justify_center().child(
        h_flex().id(`agent-${a.address}`).w(36).h(26).px(1).gap(3)
          .rounded(6).flex_none().items_center().when(a.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
          .tooltip(`${a.space_name} · ${a.tab_name}`).on_click(() => run("pane.focus", { pane: a.pane }))
          .child(h_flex().flex_1().min_w(0).justify_end()
            .child(appIcon(a.program, 15, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
          .child(mark(t, a.status, true))
      ));
    }

    const titles = labelsFor(ordered.map(({ agent }) => agent));
    const shown = focused()?.agent;
    const choices = this.helperFolded ?? {};
    const defaultFolded = layoutOptions().helpers === "folded";
    const renderAgent = ({ agent: a }) => {
      const kids = helpers.get(a.address);
      const forced = kids.some(k => k.status === "blocked");
      const folded = (choices[a.address] ?? defaultFolded) && !forced;
      const compactSub = mode === "grouped-status";
      return [
        this.row(t, a, titles.get(a.address), kids, now, mode, folded, forced),
        ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, compactSub))),
      ];
    };

    if (mode === "flat-status" || mode === "flat-fixed") {
      const out = [];
      for (const item of pinned) out.push(...renderAgent(item));
      if (pinned.length > 0 && rest.length > 0) {
        out.push(div().id("agent-pinned-sep").h(1).mx(8).my(3).flex_none().bg(t.border));
      }
      for (const item of rest) out.push(...renderAgent(item));
      return out;
    }

    const byPriority = mode === "grouped-status";
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({
        id,
        label: byPriority ? SECTIONS[section] : agent.space_name,
        members: [item],
        state: byPriority ? section : null,
      });
    }
    return groups.flatMap(({ id, label, members, state }) => {
      const idle = state === "idle";
      const open = idle ? this.idleOpen : !this.folded.has(id);
      const topStatus = members.reduce((acc, { agent }) => urgency(agent.status) > urgency(acc) ? agent.status : acc, null);
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11.5)
        .text_color(idle ? t.muted : t[state] ?? t.dim).child(div().font_medium().truncate().child(label))
        .when(byPriority || !open, el => el.child(div().text_color(t.dim).child(String(members.length))))
        .rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => {
          if (idle) {
            this.idleOpen = !open;
            if (this.persist) localStorage.setItem("idle.open", String(this.idleOpen));
          } else if (open) this.folded.add(id);
          else this.folded.delete(id);
          cx.notify();
        })
        .child(div().flex_1())
        .when(!open && !byPriority && topStatus && topStatus !== "idle", el => el.child(mark(t, topStatus, true)))
        .when(!open || idle, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).text_color(t.dim)));
      return [header, ...(open ? members.flatMap(renderAgent) : [])];
    });
  }

  sortMenu(t) {
    const mode = viewMode();
    const sessFirst = isSessionFirst();
    const withSecondary = showSecondary();
    const withMachine = showMachine();
    const withAge = showAge();
    const toggleRow = (id, label, checked, onClick) => h_flex()
      .id(id).h(30).px(8).gap(9).rounded(7).items_center().cursor_pointer()
      .text_color(t.foreground).hover(el => el.bg(t.hover))
      .on_click(onClick)
      .child(div().flex_1().child(label))
      .when(checked, el => el.child(icon("check", 14).text_color(t.foreground)));

    return v_flex().w_full().p(5).bg(t.popover).text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Agents view"))
      .children(MODES.map(m => h_flex()
        .id(`mode-${m.id}`).h(30).px(8).gap(9).rounded(7).items_center().cursor_pointer()
        .text_color(t.foreground).hover(el => el.bg(t.hover))
        .on_click(() => {
          setShared(MODE_KEY, m.id);
          closeOverlay(props().overlay);
        })
        .child(icon(m.icon, 14).text_color(t.muted))
        .child(div().flex_1().child(m.label))
        .when(m.id === mode, el => el.child(icon("check", 14).text_color(t.foreground)))))
      .child(div().h(1).mx(8).my(4).bg(t.border))
      .child(div().px(8).pt(2).pb(4).text_size(11).text_color(t.dim).child("Display"))
      .child(toggleRow("toggle-session-first", "Session name first", sessFirst, () => setShared(SESSION_FIRST_KEY, !sessFirst)))
      .child(toggleRow("toggle-secondary", "Show secondary name", withSecondary, () => setShared(SHOW_SECONDARY_KEY, !withSecondary)))
      .child(toggleRow("toggle-machine", "Show machine", withMachine, () => setShared(SHOW_MACHINE_KEY, !withMachine)))
      .child(toggleRow("toggle-age", "Show age", withAge, () => setShared(SHOW_AGE_KEY, !withAge)));
  }

  agentsTitle(t, mode) {
    const list = agents();
    const needs = mode !== "grouped-status" ? list.filter(a => a.status === "blocked").length : 0;
    return h_flex().gap(6).items_center().child("Agents")
      .when(list.length > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(String(list.length))))
      .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`)));
  }

  render() {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    const mode = viewMode();
    const current = MODES.find(m => m.id === mode) ?? MODES[0];

    const sortBtn = h_flex().id("anygrid-agent-sort").size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip(`Agents view: ${current.label}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openOverlay({
        mod: "anygrid-agents",
        kind: "popup",
        width: 224,
        height: 312,
        props: { sortMenu: true },
      }))
      .child(icon(current.icon, 15));

    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, el => el.child(
        h_flex().h(30).flex_none().px(8).mx(8).mt(6).items_center().justify_between()
          .text_size(11.5).font_medium().text_color(t.dim)
          .child(this.agentsTitle(t, mode))
          .child(sortBtn)
      ))
      .when(!narrow && agents().length === 0, el => el.child(
        div().px(16).text_size(12).line_height("18px").text_color(t.dim)
          .tooltip("Older versions and agents inside tmux may not report it.")
          .child("Agents show up here once they report their status.")
      ))
      .child(v_flex().id("anygrid-agents-list").flex_1().min_h(0).px(narrow ? 0 : 4)
        .overflow_y_scrollbar().mode("hover").children(this.rows(t, narrow, mode)))
      .when(narrow, el => el.child(
        h_flex().h(28).flex_none().items_center().justify_center()
          .child(div().id("anygrid-agents-expand").text_color(t.dim).hover(s => s.text_color(t.foreground))
            .cursor_pointer().tooltip("Expand sidebar").on_click(toggleSidebar).child("»"))
      ));
  }
}
