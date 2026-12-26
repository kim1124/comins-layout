import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { useDashboardGrid } from "../../../src";
import type { DashboardWidget, UseDashboardGridResult } from "../../../src";

const widget = (id: string): DashboardWidget => ({ id, layout: { id, x: 0, y: 0, w: 2, h: 1 } });

/** Add and clear through the public hook before React renders again. */
export async function clearInAddBatch() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const events: { kind: string; widgetIds?: string[]; remaining: number }[] = [];
  let dashboard: UseDashboardGridResult | undefined;
  function Probe() {
    dashboard = useDashboardGrid({
      initialWidgets: [widget("a")],
      onLayoutMutation: ({ kind, widgetIds, snapshot }) => events.push({ kind, widgetIds, remaining: snapshot.widgets.length }),
    });
    return null;
  }
  try {
    flushSync(() => root.render(createElement(Probe)));
    flushSync(() => {
      dashboard!.commands.addWidget(widget("b"));
      dashboard!.commands.clearWidgets();
    });
    for (let i = 0; i < 60 && events.length < 2; i++) await new Promise(requestAnimationFrame);
    return events;
  } finally {
    root.unmount();
    container.remove();
  }
}
