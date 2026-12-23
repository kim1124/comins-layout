import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { createApp, h, ref } from "vue";
import { DashboardGrid as ReactGrid, type DashboardGridHandle } from "../../../src/components/DashboardGrid";

const props = {
  columns: 6 as const,
  engineOptions: { maxRow: 2 },
  widgets: [{ id: "a", title: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 1 } }],
};

/** Query through the public handle with an input the consumer has frozen. */
export async function checkWillItFit(framework: "react" | "vue") {
  const container = document.createElement("div");
  document.body.append(container);
  let handle: () => DashboardGridHandle | null;
  let unmount: () => void;
  if (framework === "react") {
    const gridRef = createRef<DashboardGridHandle>();
    const root = createRoot(container);
    root.render(createElement(ReactGrid, { ...props, ref: gridRef, renderWidget: () => null }));
    handle = () => gridRef.current;
    unmount = () => root.unmount();
  } else {
    // Loaded by URL because the base tsconfig has no single-file component types.
    const { default: VueGrid } = await import(/* @vite-ignore */ new URL("../../../src/vue/DashboardGrid.vue", import.meta.url).href);
    const gridRef = ref<DashboardGridHandle | null>(null);
    const app = createApp({ render: () => h(VueGrid, { ...props, ref: gridRef }) });
    app.mount(container);
    handle = () => gridRef.value;
    unmount = () => app.unmount();
  }
  try {
    for (let i = 0; i < 120 && !handle()?.getGridStack(); i++) await new Promise(requestAnimationFrame);
    const input = Object.freeze({ x: 0, y: 1, w: 6, h: 1 });
    return { fits: handle()!.willItFit(input), tooTall: handle()!.willItFit(Object.freeze({ ...input, h: 2 })), keys: Object.keys(input) };
  } finally {
    unmount();
    container.remove();
  }
}
