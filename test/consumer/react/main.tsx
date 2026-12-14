import { createRoot } from "react-dom/client";
import { useRef, useState } from "react";
import { DashboardGrid, useDashboardGrid, mapDashboardGridOptions, type DashboardGridHandle } from "comins-grid-layout";
import { DashboardGrid as ExplicitGrid } from "comins-grid-layout/react";
import "gridstack/dist/gridstack.min.css";
import "comins-grid-layout/styles.css";
if (DashboardGrid !== ExplicitGrid) throw new Error("React alias changed");
function App() {
  const grid = useRef<DashboardGridHandle>(null);
  const [legacy, setLegacy] = useState("");
  function checkLegacy() {
    const engine = grid.current?.getGridStack();
    if (!engine) throw new Error("Engine not ready");
    const options = Object.freeze(mapDashboardGridOptions({ engineOptions: { float: true } }));
    const before = grid.current!.getFloat();
    engine.margin(8).float(true).updateOptions(options);
    const saved = engine.save(false, true);
    if (options.float !== true || !engine.getFloat() || !engine.engine.float || engine.opts.float !== true
      || Array.isArray(saved) || saved.float !== true || saved.mode !== undefined) throw new Error("Legacy engine contract changed");
    engine.float(before ?? false);
    setLegacy("pass");
  }
  const { widgets, columns, commands } = useDashboardGrid<{ value: number }>({ initialWidgets: [{ id: "one", title: "One", layout: { id: "one", x: 0, y: 0, w: 6, h: 3 }, data: { value: 42 } }] });
  return <>
    <button onClick={checkLegacy}>Check legacy engine</button><output data-legacy>{legacy}</output>
    <button onClick={() => commands.resizeWidget('one', { w: 8, h: 4 })}>Resize One</button>
    <button onClick={() => commands.maximizeWidget('one')}>One 최대화</button>
    <button onClick={() => commands.minimizeWidget('one')}>One 최소화</button>
    <DashboardGrid ref={grid} widgets={widgets} columns={columns} onLayoutCommit={commands.applyLayoutSnapshot} onRestoreWidget={commands.restoreWidget} onRemoveWidget={commands.removeWidget}
      renderWidget={widget => <p data-value>{widget.data?.value.toFixed(0)}</p>} />
  </>;
}
createRoot(document.getElementById("app")!).render(<App />);
