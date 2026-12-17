// Bound to a key in keys.json: show the changes panel, or hide it if it's already shown. Works in any layout with a "panel" column.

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
    if (panel && !panel.hidden && body?.active === "changes") run("layout.hide", { id: "panel" });
    else if (panel) { run("layout.select", { stack: "panel-body", child: "changes" }); run("layout.show", { id: "panel" }); }
    if (props()?.overlay) closeOverlay(props().overlay);
  }

  render() {
    return div();
  }
}
