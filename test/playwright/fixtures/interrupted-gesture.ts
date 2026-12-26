import { createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { createApp, h, KeepAlive, ref } from "vue";
import { DashboardGrid as ReactGrid } from "../../../src/components/DashboardGrid";
import type { DashboardColumnCount, DashboardLayoutSnapshot } from "../../../src";

type Controls = {
  commits: Record<string, DashboardLayoutSnapshot[]>;
  /** Hide grid a: React unmounts it, Vue deactivates it in KeepAlive. */
  show: (visible: boolean) => void;
  /** Remove a1 from the controlled widgets of grid a. */
  removeWidget: () => void;
};
declare global { interface Window { interrupted: Controls } }

/** Two real grids side by side, so one can disappear in the middle of a gesture. */
export async function mountInterrupted(framework: "react" | "vue") {
  const commits: Controls["commits"] = { a: [], b: [] };
  const props = (id: "a" | "b", empty = false) => ({
    columns: 6 as DashboardColumnCount,
    gridId: id,
    engineOptions: { cellHeight: 60, animate: false, float: true, alwaysShowResizeHandle: true },
    widgets: empty ? [] : [{ id: `${id}1`, title: id, layout: { id: `${id}1`, x: 0, y: 0, w: 2, h: 1 } }],
  });
  const container = document.createElement("div");
  document.body.append(container);
  const box = (id: string, left: number) => ({ id, style: { position: "absolute", top: "120px", left: `${left}px`, width: "300px" } as const });
  if (framework === "react") {
    function App() {
      const [visible, setVisible] = useState(true);
      const [empty, setEmpty] = useState(false);
      window.interrupted = { commits, show: setVisible, removeWidget: () => setEmpty(true) };
      const grid = (id: "a" | "b", isEmpty = false) => createElement(ReactGrid, {
        ...props(id, isEmpty), renderWidget: () => null, onLayoutCommit: (snapshot: DashboardLayoutSnapshot) => { commits[id]!.push(snapshot); },
      });
      return createElement("div", null,
        createElement("div", box("a", 10), visible ? grid("a", empty) : null),
        createElement("div", box("b", 340), grid("b")));
    }
    createRoot(container).render(createElement(App));
  } else {
    // Loaded by URL because the base tsconfig has no single-file component types.
    const { default: VueGrid } = await import(/* @vite-ignore */ new URL("../../../src/vue/DashboardGrid.vue", import.meta.url).href);
    const visible = ref(true);
    const empty = ref(false);
    window.interrupted = { commits, show: value => { visible.value = value; }, removeWidget: () => { empty.value = true; } };
    const grid = (id: "a" | "b", isEmpty = false) => h(VueGrid, {
      ...props(id, isEmpty), onLayoutCommit: (snapshot: DashboardLayoutSnapshot) => { commits[id]!.push(snapshot); },
    });
    createApp({ render: () => h("div", [
      h("div", box("a", 10), [h(KeepAlive, null, { default: () => visible.value ? grid("a", empty.value) : null })]),
      h("div", box("b", 340), [grid("b")]),
    ]) }).mount(container);
  }
}
