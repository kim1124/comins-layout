# Advanced GridStack Access

Use a `DashboardGridHandle` ref for queries and engine operations that the controlled component does not expose declaratively. Query and snapshot-returning methods may return `null` before the client adapter is ready or after unmount. `refresh` has no return value.

```tsx
import { useRef } from "react";
import {
  DashboardGrid,
  useDashboardGrid,
  type DashboardGridHandle,
} from "comins-grid-layout";

export function AdvancedGrid() {
  const gridRef = useRef<DashboardGridHandle>(null);
  const dashboard = useDashboardGrid({
    initialWidgets: [
      { id: "metric", title: "Metric", layout: { id: "metric", x: 0, y: 0, w: 3, h: 2 } },
    ],
  });

  const inspect = () => ({
    columns: gridRef.current?.getColumnCount(),
    rows: gridRef.current?.getRowCount(),
    float: gridRef.current?.getFloat(),
    areaEmpty: gridRef.current?.isAreaEmpty({ x: 3, y: 0, w: 2, h: 2 }),
    fits: gridRef.current?.willItFit({ x: 0, y: 4, w: 3, h: 2 }),
  });

  return (
    <>
      <button type="button" onClick={() => console.log(inspect())}>Inspect</button>
      <button type="button" onClick={() => gridRef.current?.compact("compact", true)}>Compact</button>
      <button type="button" onClick={() => gridRef.current?.refresh()}>Refresh</button>
      <DashboardGrid
        ref={gridRef}
        widgets={dashboard.widgets}
        onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

## Safe handle surface

- `getColumnCount`, `getRowCount`, and `getFloat` query current engine state. `getRowCount` includes `minRow`; it is not the maximum capacity.
- `isAreaEmpty` checks whether an `x`, `y`, `w`, `h` area is free of existing widgets.
- `willItFit` checks whether an added widget can fit within the `maxRow` height limit after engine rearrangement. It is not an empty-area check and always returns `true` when no `maxRow` limit is set. Since 0.3.2 it leaves the layout object you pass unchanged, so frozen objects also work with `maxRow`.
- `refresh` remeasures content and refreshes handles, committing corrected geometry after active interaction finishes; hook users normally call `refreshLayout` and pass `refreshVersion` as `refreshKey`.
- `compact` invokes GridStack compaction, emits the controlled commit, and returns the resulting layout snapshot.
- `commitLayout` emits/deduplicates the current controlled snapshot and returns it.
- `getGridStack` returns the complete borrowed GridStack instance as the final escape hatch.

`compact` already uses the `onLayoutCommit` path shown above. React state is updated only when the consumer connects that callback, as in the example. After other raw operations that change geometry without emitting a GridStack change, call `commitLayout` to deliver the snapshot through the same callback. If using GridStack `batchUpdate()`, commit after `batchUpdate(false)`. Controlled updates wait for that batch to close and then apply the latest snapshot while retaining widget DOM.

Do not call raw add/remove methods for React widgets, call `destroy()`, or remove listeners from the borrowed instance. `DashboardGrid` owns engine and DOM lifecycle. Prefer `addWidget`, `removeWidget`, and other controlled commands.

Playground: `/examples/advanced/public-api` and API reference `/api`.

## Handle return types

| Handle method | Return type | Purpose |
| --- | --- | --- |
| `getGridStack` | `GridStack \| null` | Borrow the live engine instance while the grid is mounted |
| `getColumnCount` | `number \| null` | Read the engine's active column count |
| `getRowCount` | `number \| null` | Read the current engine row count |
| `getFloat` | `boolean \| null` | Read the active float mode |
| `isAreaEmpty` | `boolean \| null` | Query whether a layout rectangle is empty without mutating the grid |
| `willItFit` | `boolean \| null` | Query whether a layout rectangle fits the current constraints |
| `refresh` | `void` | Remeasure content and dynamic handles; commit resulting geometry after active interaction finishes |
| `compact` | `DashboardLayoutSnapshot \| null` | Run GridStack `compact()` explicitly, commit once, and return the snapshot |
| `commitLayout` | `DashboardLayoutSnapshot \| null` | Commit direct engine geometry changes to the controlled callback contract |

GridStack methods that emit a `change` event automatically reach the controlled commit path. `compact()` commits once and also returns the snapshot for inspection. Keep consumer-owned batches scoped to a single completed operation. Operations such as raw GridStack add/remove/destroy and `load` bypass the controlled React state path.

See [Events and Content Resize](./10-events-and-content-resize.md) for commit callback order.
