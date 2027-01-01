# Palette and Grid Transfer

Transfer is a request/commit protocol: the DOM interaction creates a typed request, the adapter rolls back temporary engine ownership, and the consumer accepts or rejects the operation by updating controlled React state.

## Palette to grid

```tsx
import {
  DashboardGrid,
  insertDashboardWidgetAtLayout,
  serializeDashboardState,
  useDashboardDragIn,
  useDashboardGrid,
} from "comins-grid-layout";

let sequence = 0;

export function TransferTarget() {
  const target = useDashboardGrid({ initialColumns: 12 });
  const paletteRef = useDashboardDragIn({
    sourceId: "metric-palette",
    previewLayout: { w: 2, h: 2 },
    createWidget: () => {
      const id = `metric-${++sequence}`;
      return { id, title: "Metric", layout: { id, x: 0, y: 0, w: 2, h: 2 } };
    },
    dragOptions: { scroll: true },
  });

  return (
    <>
      <button ref={paletteRef} type="button">Drag metric</button>
      <DashboardGrid
        gridId="target-grid"
        acceptExternalWidgets
        widgets={target.widgets}
        onLayoutCommit={target.commands.applyLayoutSnapshot}
        onWidgetDropRequest={(request) => {
          const result = insertDashboardWidgetAtLayout(
            target.state,
            request.widget,
            request.targetLayout,
            request.targetSnapshot,
          );
          if (result.accepted) {
            target.commands.restoreLayout(serializeDashboardState(result.state));
          }
        }}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

`useDashboardDragIn` returns a ref callback. Its `sourceId` identifies the palette, `previewLayout` defines drag geometry, and `createWidget` must return a fresh stable ID for every drag. `dragOptions` configures the source interaction; `disabled` disconnects it.

## Grid to grid

Give every source and target a unique `gridId`. Set the source `gridTransferMode` to `move` or `copy`; the default registered source mode is `move`. The target enables `acceptExternalWidgets` as `true` or a predicate and handles `onWidgetDropRequest`.

Copy mode leaves a source visual at the original position while only a + outline follows the pointer. This stationary preview is a visual snapshot taken at drag start, not a second React widget or engine node, and is removed on drop or cancellation. Dropping within the same grid still changes position; copying applies to cross-grid transfers.

When source and target grids use different column widths, the adapter preserves the pointer's normalized grab point and maps it into the target cell geometry. Column boundaries and collisions with existing widgets can still adjust the final placement.

For a grid source request, call `transferDashboardWidget` with the source state, target state, request layout/snapshot, widget ID, and mode. On acceptance, restore `serializeDashboardState(result.source)` and `serializeDashboardState(result.target)` into the corresponding hooks. `move` removes the source widget; `copy` retains it. Both preserve its ID, so a target containing the same ID rejects the transfer. Copy mode does not automatically generate a new ID.

The helper rejects `missing-widget`, `duplicate-id`, `not-transferable`, or `invalid-layout`. Same-state transfer, locked/non-movable widgets, minimized/maximized widgets, and invalid modes are not transferable. Rejection must leave both controlled states unchanged. Deduplicate requests by `operationId` if the application can replay external events.

`acceptExternalWidgets` requires a non-empty `gridId`; `gridTransferMode` also requires `gridId`. Invalid configuration throws `DashboardGridConfigurationError`.

Playground: `/examples/advanced/multi-grid/horizontal`. Use the in-page orientation control to compare horizontal and vertical Grid placement without changing the transfer contract. The keyboard-accessible transfer buttons use the same helper but place the widget at the target grid's bottom; dragging uses the drop position.

The React/Vue examples provide an `A → B transfer allowed/blocked` toggle to compare acceptance using the same widget. Blocking prevents A → B moves and copies through both dragging and buttons, preserving both lists. B → A and palette additions remain allowed. Dragging uses `acceptExternalWidgets`; buttons check the same condition before invoking the helper. New palette widgets use 6×2 cells, filling the six-column Grid A or half of the twelve-column Grid B.

Controlled deletion through an external DOM drop target is demonstrated separately at `/examples/advanced/external-drop-trash`.

## Transfer and external release

| Direction | Public surface | State responsibility |
| --- | --- | --- |
| Grid widget → ordinary HTML | `externalDropTargets`, `onWidgetExternalDrop` | The callback reports the release; the consumer decides whether to mutate state |
| Palette/Grid source → controlled grid | `useDashboardDragIn`, `gridId`, `acceptExternalWidgets`, `gridTransferMode`, `onWidgetDropRequest` | The adapter rolls temporary GridStack DOM back first; the consumer applies the returned request to controlled state |

Palette candidates always use `copy`. A rejecting predicate leaves both states unchanged. Transfer is fail-closed: setting `acceptExternalWidgets` without handling `onWidgetDropRequest` leaves controlled state unchanged after the adapter removes the temporary target node. For non-drag alternatives, invoke the same pure insertion or transfer helper from a button. `/examples/transfer` remains a `0.2.x` compatibility redirect.

Since 0.3.3, grid-to-grid transfer validates and drops with the `minW`/`maxW` applied at the source grid's column count. A widget whose authored `minW` exceeds the source column count can be transferred, and the target receives the clamped limits.

## Cancelled and interrupted drags

As of 0.3.2:

- When another grid's widget hovers over a grid and is then released elsewhere or cancelled with Escape, the hovered grid restores the widgets that the hover pushed aside. Its next move, resize, or programmatic change is kept.
- Removing a grid while one of its widgets is being dragged or resized ends that gesture. Another grid under the pointer, nested grids included, receives no drop. The renderer keeps its widget element, and touch dragging keeps working in the remaining grids.
- Removing a grid while another grid's widget hovers over it hands the widget back to its own grid, so that grid's next committed layout includes it. The same applies when the `acceptExternalWidgets` callback removes its own grid, including on release.

## Combined palette and grid example

```tsx
import {
  DashboardGrid,
  insertDashboardWidgetAtLayout,
  serializeDashboardState,
  transferDashboardWidget,
  useDashboardDragIn,
  useDashboardGrid,
  type DashboardWidget,
  type DashboardWidgetDropRequest,
} from "comins-grid-layout";

type Data = { kind: "metric" | "restricted" };

const sourceWidget: DashboardWidget<Data> = {
  id: "source-metric",
  title: "Metric",
  layout: { id: "source-metric", x: 0, y: 0, w: 2, h: 2 },
  data: { kind: "metric" },
};

export function TransferDashboard() {
  const source = useDashboardGrid<Data>({ initialColumns: 6, initialWidgets: [sourceWidget] });
  const target = useDashboardGrid<Data>({ initialColumns: 12 });
  const paletteRef = useDashboardDragIn<Data>({
    sourceId: "metric-palette",
    previewLayout: { w: 2, h: 2 },
    createWidget: () => {
      const id = crypto.randomUUID();
      return {
        id,
        title: "New metric",
        layout: { id, x: 0, y: 0, w: 2, h: 2 },
        data: { kind: "metric" },
      };
    },
  });

  const applyDrop = (request: DashboardWidgetDropRequest<Data>) => {
    if (request.source.kind === "palette") {
      const inserted = insertDashboardWidgetAtLayout(
        target.state,
        request.widget,
        request.targetLayout,
        request.targetSnapshot,
      );
      if (inserted.accepted) {
        target.commands.restoreLayout(serializeDashboardState(inserted.state));
      }
      return;
    }

    const transferred = transferDashboardWidget({
      source: source.state,
      target: target.state,
      widgetId: request.source.widgetId,
      targetLayout: request.targetLayout,
      targetSnapshot: request.targetSnapshot,
      mode: request.mode,
    });
    if (transferred.accepted) {
      source.commands.restoreLayout(serializeDashboardState(transferred.source));
      target.commands.restoreLayout(serializeDashboardState(transferred.target));
    }
  };

  return (
    <>
      <button ref={paletteRef} type="button">Drag metric</button>
      <DashboardGrid
        gridId="source-grid"
        gridTransferMode="move"
        columns={source.columns}
        widgets={source.widgets}
        onLayoutCommit={source.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
      <DashboardGrid
        gridId="target-grid"
        acceptExternalWidgets={(candidate) => candidate.widget.data?.kind !== "restricted"}
        columns={target.columns}
        widgets={target.widgets}
        onLayoutCommit={target.commands.applyLayoutSnapshot}
        onWidgetDropRequest={applyDrop}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

The animation shows palette insertion and grid movement. Select **Copy** in the Playground to compare the copy preview.

![Palette and grid transfer between controlled dashboards](../assets/comins-grid-layout-transfer.gif)
