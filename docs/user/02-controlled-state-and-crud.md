# Controlled State and CRUD

Use `useDashboardGrid` when the dashboard must remain serializable and React-controlled. The hook initializes once from `initialColumns` and `initialWidgets`; later changes should go through its commands or a restored snapshot.

```tsx
import { DashboardGrid, useDashboardGrid } from "comins-grid-layout";

export function EditableDashboard() {
  const dashboard = useDashboardGrid({
    initialColumns: 12,
    initialWidgets: [],
    onLayoutMutation: (event) => {
      console.log(event.kind, event.widgetIds, event.snapshot);
    },
  });

  const addMetric = () => {
    const id = crypto.randomUUID();
    dashboard.commands.addWidget({
      id,
      title: "Metric",
      layout: { id, x: 0, y: 0, w: 3, h: 2 },
    });
  };

  return (
    <>
      <button type="button" onClick={addMetric}>Add metric</button>
      <DashboardGrid
        columns={dashboard.columns}
        widgets={dashboard.widgets}
        onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

Reuse one ID for both `widget.id` and `widget.layout.id`. Duplicate IDs and invalid insertion layouts are rejected by the pure insertion helper.

The root exports also include pure state helpers for reducers or non-React code. `insertDashboardWidgetAtLayout` returns an accepted/rejected result without mutating either input. `serializeDashboardState` creates a complete serializable snapshot. `transferDashboardWidget` is described in the transfer guide.

Do not use raw GridStack add/remove methods for React content. Raw engine CRUD changes only engine/DOM state and can be replaced by the next controlled render.

Playground: `/examples/widget/manage`.

Since 0.2.3, the adapter applies controlled geometry as one layout while retaining widget DOM. Packing after removal or Float changes can correct the requested coordinates; connect `onLayoutCommit` to `applyLayoutSnapshot` so those corrections reach React state. The pure commands themselves do not measure browser geometry.

## Widget model

```ts
type DashboardWidget<TData = unknown> = {
  id: string;
  title?: string;
  layout: {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    minW?: number;
    minH?: number;
    maxW?: number;
    maxH?: number;
  };
  data?: TData;
  minimized?: boolean;
  maximized?: boolean;
  locked?: boolean;
  movable?: boolean;
  resizable?: boolean;
  lazyLoad?: boolean;
  sizeToContent?: boolean | number;
  resizeToContentParent?: string;
};
```

Widget IDs are preserved across CRUD, movement, resize, serialization, restore, maximize, and minimize flows.

`DashboardWidget.lazyLoad` is a per-widget override for `DashboardGrid.lazyRenderWidget`; it does not enable content lazy rendering by itself. With global lazy rendering enabled, `lazyLoad: false` renders that widget eagerly.

## DashboardGrid props

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `widgets` | `DashboardWidget<TData>[]` | required | Controlled widget models and layout geometry |
| `renderWidget` | `(widget) => ReactNode` | required | Consumer-owned widget content renderer |
| `renderWidgetActions` | `(widget) => ReactNode` | — | Replaces the built-in header controls with consumer-owned actions |
| `columns` | `DashboardColumnCount` | `12` | Runtime column count from 1 through 12 |
| `responsive` | `DashboardResponsiveOptions` | — | Lets GridStack select the active 1–12 column count from width or explicit breakpoints |
| `engineOptions` | `DashboardGridEngineOptions` | — | Configures the supported GridStack rendering, rows, handles, direction, and CSP options |
| `externalDropTargets` | `ReadonlyArray<DashboardExternalDropTarget>` | — | Maps target IDs to same-document CSS selectors |
| `gridId` | `string` | — | Identifies a grid that accepts palette or Grid transfer sources |
| `acceptExternalWidgets` | `boolean \| (candidate) => boolean` | `false` | Enables incoming transfer and optionally filters typed candidates |
| `gridTransferMode` | `"move" \| "copy"` | `"move"` | Selects the mode advertised when this grid is the transfer source |
| `editable` | `boolean` | `true` | Enables both movement and resize when their flags also allow it |
| `movable` | `boolean` | `true` | Enables grid-wide movement |
| `resizable` | `boolean` | `true` | Enables grid-wide resize |
| `className` | `string` | — | Additional class on the grid section |
| `refreshKey` | `number` | — | Requests an adapter refresh when the value changes |
| `showControls` | `boolean` | `true` | Shows widget header actions |
| `lazyRenderWidget` | `boolean` | `false` | Renders widget content once it first intersects the grid scroll boundary |
| `actionLabels` | `Partial<DashboardWidgetActionLabels>` | built-in labels | Overrides accessible action labels |
| `onColumnsChange` | `(columns) => void` | — | Receives an actual responsive engine column change once per animation frame |
| `onLayoutCommit` | `(snapshot) => void` | — | Receives a committed layout snapshot |
| `onWidgetLayoutChange` | `(id, layout) => void` | — | Receives each committed widget geometry update |
| `onWidgetResizeFrame` | `(event) => void` | — | Receives animation-frame-scheduled content dimensions during resize |
| `onWidgetExternalDrop` | `(event: DashboardWidgetExternalDropEvent) => void` | — | Reports a final pointer or touch release inside a configured target |
| `onWidgetDropRequest` | `(request: DashboardWidgetDropRequest<TData>) => void` | — | Receives an accepted incoming transfer after GridStack DOM rollback; the consumer applies controlled state |
| `onBeforeMove` / `onMove` / `onAfterMove` | `(event) => void` | — | Receives before, animation-frame-coalesced active, and committed move events |
| `onBeforeResize` / `onResize` / `onAfterResize` | `(event) => void` | — | Receives before, animation-frame-coalesced active, and committed layout-resize events |
| `titleDoubleClickAction` | `"fill" \| "none"` | `"fill"` | Enables the default title double-click fill action or leaves handling to the consumer |
| `onBeforeTitleDoubleClick` / `onTitleDoubleClick` / `onAfterTitleDoubleClick` | `(event) => void` | — | Receives the title-only double-click lifecycle in call order |
| `onMaximizeWidget` | `(id) => void` | — | Deprecated compatibility callback; no default button |
| `onMinimizeWidget` | `(id) => void` | — | Deprecated compatibility callback; no default button |
| `onRestoreWidget` | `(id) => void` | — | Handles restore action |
| `onRemoveWidget` | `(id) => void` | — | Handles remove action |

`renderWidgetActions` replaces the built-in action group only while `showControls=true`. When `showControls=false`, neither the default actions nor custom actions are rendered.

## useDashboardGrid commands

Pass `onLayoutMutation` to `useDashboardGrid` to observe successful controlled mutations. Events include a semantic `kind`, affected `widgetIds`, active `columns`, and the resulting full serializable `snapshot`. Widget-internal events such as title double-click and content resize frames are intentionally excluded.

| Command | Signature | Purpose |
| --- | --- | --- |
| `addWidget` | `(widget) => void` | Add a widget while preserving its ID |
| `insertWidgetAt` | `(widget, targetLayout, targetSnapshot) => void` | Apply an already validated single-grid insertion to reducer state; use the pure helper when rejection details are required |
| `updateWidget` | `(id, patch) => void` | Update widget data, title, state, or interaction flags |
| `updateWidgetLayout` | `(id, patch) => void` | Update serializable geometry |
| `removeWidget` | `(id) => void` | Remove one widget |
| `clearWidgets` | `() => void` | Remove every widget |
| `resizeWidget` | `(id, { w, h }) => void` | Set grid-unit dimensions within widget constraints and columns; save first pre-resize geometry |
| `maximizeWidget` | `(id) => void` | Deprecated: retain original full-width, x=0/y=0, at-least-3-row behavior |
| `minimizeWidget` | `(id) => void` | Deprecated: retain width and set height to 1 |
| `restoreWidget` | `(id) => void` | Restore geometry saved before the first API resize or legacy view change; not general undo |
| `autoArrangeWidgets` | `() => void` | Compact widgets with the package layout rule |
| `fitWidgetsToColumns` | `() => void` | Fit every widget into the current columns |
| `fitWidgetToColumns` | `(id) => void` | Fit one widget to the current columns |
| `setColumns` | `(columns) => void` | Clamp and apply a runtime column count from 1 through 12 |
| `applyLayoutSnapshot` | `(snapshot) => void` | Atomically apply active columns and all matching widget geometry |
| `resetLayout` | `(snapshot?) => void` | Reset to the initial state or a supplied layout/state snapshot |
| `restoreLayout` | `(snapshot) => void` | Restore a complete state snapshot |
| `refreshLayout` | `() => void` | Increment `refreshVersion` for adapter refresh |
| `serializeLayout` | `() => DashboardLayoutSnapshot` | Serialize the active columns and geometry only |
| `serializeState` | `() => DashboardStateSnapshot<TData>` | Serialize active state plus every cached column layout |

Since 0.3.3, an `updateWidgetLayout` patch that names only `minW` or only `maxW` keeps the other authored value. If the pair would invert while the other value is clamped at the current column count, that value is corrected: for example, `{ maxW: 6 }` on an authored `10`/`12` widget at 6 columns gives `6`/`6`. A patch that names both `minW` and `maxW` is applied as given.

See [Columns, Arrange, and Reset](./04-columns-arrange-and-reset.md) and [Persistence](./05-persistence.md) for the corresponding workflows.

## Layout validation in 0.3.1

Initial and restored state rejects duplicate widget IDs with `RangeError`; no widget is silently discarded. `addWidget` still replaces an existing ID, and explicit insertion still returns `duplicate-id`. Coordinates and dimensions (`x`, `y`, `w`, `h`) must be finite numbers: invalid values throw `RangeError` before state is changed. Finite decimals retain the existing rounding and column clamping. First-free placement checks existing bottom edges rather than scanning every row. IDs such as `constructor`, `toString`, and `__proto__` work with restore and serialization.

Only the public layout fields above are forwarded to the engine. Extra fields such as `content` do not replace framework-rendered content. In one column, saved `w` reflects the visible width of 1 while retaining the widget's `minW` constraint. With `engineOptions.maxRow`, the adapter prepares controlled geometry before engine registration or mutation, including column changes and ID additions/removals. It keeps locked positions and tries a bounded first-fit placement with taller widgets first. On failure it retries from the original geometry, first breaking height ties by width, then prioritizing width over height if necessary. The result preserves the original input order. This is not an exhaustive packing solver, so a layout may be rejected even if a different packing exists. Rejected changes leave the last accepted engine layout intact, issue a fixed warning, and report the prior snapshot through `onLayoutCommit` once per unchanged rejected input. An invalid initial layout remains unregistered and emits no empty commit, including refresh and resize notifications; a later valid input can initialize it. Responsive validation uses the effective container/window column count before applying the option change. The adapter never deletes caller-owned DOM to reject an addition. Unregistered rejected nodes are temporarily hidden, while accepted nodes retain engine geometry in their `gs-*` attributes. On a later valid sync or destroy, the original hidden/display styles are restored. The application must reconcile a rejected ID set: the standard `applyLayoutSnapshot` command updates geometry but does not delete widgets missing from the snapshot. During validated application only, the engine row bound is temporarily disabled to avoid GridStack 13 intermediate collision recursion, then restored before commit.
