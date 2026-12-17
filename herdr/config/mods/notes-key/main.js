// Bound to ctrl-alt-n and the + menu's Annotations: where the right column has a notes panel, show or hide it
// like Files and Changes; elsewhere, show or hide the floating notes window.

import { View, div } from "gpui-kit";
import { run, layout, props, closeOverlay } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class Toggle extends View {
  init() {
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    if (panel && find(body, "notes")) {
      if (!panel.hidden && body.active === "notes") run("layout.hide", { id: "panel" });
      else { run("layout.select", { stack: "panel-body", child: "notes" }); run("layout.show", { id: "panel" }); }
    } else run("mod.open", { name: "notes" });
    if (props()?.overlay) closeOverlay(props().overlay);
  }

  render() {
    return div();
  }
}
